import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex, bytesToUtf8, hexToBytes, utf8ToBytes } from "@noble/hashes/utils";

export type ProfileVault = {
  seal(json: string): Promise<string>;
  open(sealed: string): Promise<string>;
};

export type DeviceAccount = {
  id: string;
  email: string;
  name: string;
  vault: ProfileVault;
};

export type Registry = {
  read(id: string): Promise<string | null>;
  // Insert only. An existing row must never be overwritten by a second signup.
  add(id: string, value: string): Promise<boolean>;
};

export type Encryption = {
  random(length: number): Uint8Array;
  derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array>;
  encrypt(key: Uint8Array, iv: Uint8Array, aad: Uint8Array, data: Uint8Array): Promise<Uint8Array>;
  decrypt(key: Uint8Array, iv: Uint8Array, aad: Uint8Array, data: Uint8Array): Promise<Uint8Array>;
};

type Failure = "invalid_credentials" | "weak_password" | "user_already_exists" | "storage_unavailable";

class AccountError extends Error {
  code: Failure;
  constructor(code: Failure) {
    super(code);
    this.code = code;
  }
}

// Version 1 uses PBKDF2-HMAC-SHA256 with a fresh 128-bit salt per profile.
// The password unlocks only an encrypted account envelope. The profile uses
// its own random data key. Nothing that unlocks it survives an app restart.
const iterations = 600_000;

function vault(crypto: Encryption, key: Uint8Array, context: string): ProfileVault {
  const aad = utf8ToBytes(context);
  return {
    async seal(json) {
      const iv = crypto.random(12);
      const encrypted = await crypto.encrypt(key, iv, aad, utf8ToBytes(json));
      return bytesToHex(iv) + "." + bytesToHex(encrypted);
    },
    async open(sealed) {
      const [iv, encrypted, extra] = sealed.split(".");
      if (iv.length !== 24 || !encrypted || encrypted.length < 32 || extra !== undefined)
        throw new AccountError("storage_unavailable");
      const data = await crypto.decrypt(key, hexToBytes(iv), aad, hexToBytes(encrypted));
      return bytesToUtf8(data);
    },
  };
}

export function createDeviceAuth(storage: Registry, crypto: Encryption) {
  return async function deviceAuth(
    mode: "signIn" | "signUp", email: string, password: string, name = "",
  ): Promise<DeviceAccount> {
    email = email.trim().toLowerCase();
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      throw new AccountError("invalid_credentials");
    if (mode === "signUp" && password.trim().length < 8) throw new AccountError("weak_password");
    if (!password) throw new AccountError("invalid_credentials");

    try {
      const index = "vica.device.1." + bytesToHex(sha256(utf8ToBytes(email)));
      const stored = await storage.read(index);
      if (mode === "signUp" && stored !== null) throw new AccountError("user_already_exists");
      if (mode === "signIn" && stored === null) throw new AccountError("invalid_credentials");
      const salt = stored === null ? crypto.random(16) : hexToBytes(stored.slice(0, 32));
      if (salt.length !== 16) throw new AccountError("storage_unavailable");
      const wrappingKey = await crypto.derive(password, salt, iterations);
      try {
        const envelope = vault(crypto, wrappingKey, index);
        let record: { id: string; name: string; key: string };
        if (stored === null) {
          record = {
            id: "device:" + bytesToHex(crypto.random(16)),
            name: name.trim().slice(0, 60),
            key: bytesToHex(crypto.random(32)),
          };
          const sealed = await envelope.seal(JSON.stringify(record));
          if (!await storage.add(index, bytesToHex(salt) + sealed)) throw new AccountError("user_already_exists");
        } else {
          try {
            record = JSON.parse(await envelope.open(stored.slice(32)));
          } catch {
            throw new AccountError("invalid_credentials");
          }
        }
        if (!/^device:[0-9a-f]{32}$/.test(record.id) || !/^[0-9a-f]{64}$/.test(record.key) || typeof record.name !== "string")
          throw new AccountError("storage_unavailable");
        const profile = vault(crypto, hexToBytes(record.key), "vica.profile.1." + record.id);
        return { id: record.id, name: record.name, email, vault: profile };
      } finally {
        wrappingKey.fill(0);
      }
    } catch (error) {
      if (error instanceof AccountError) throw error;
      throw new AccountError("storage_unavailable");
    }
  };
}
