import { createDeviceAuth, type Encryption, type Registry } from "./deviceAccountCore";

function accountRecord(key: string, value?: string, importedFrom?: string): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("navivica-device-accounts", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("accounts");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      try {
        const tx = db.transaction("accounts", value === undefined ? "readonly" : "readwrite");
        const records = tx.objectStore("accounts");
        // add() is atomic across tabs. Resolve only after the commit succeeds.
        const operation = value === undefined ? records.get(key) : records.add(value, key);
        // A legacy profile can be imported at most once, even if its email
        // later changes or another tab starts the same operation.
        if (importedFrom) records.add(key, importedFrom);
        tx.oncomplete = () => resolve(operation.result ?? null);
        tx.onabort = () => reject(tx.error);
      } catch (error) { reject(error); }
      finally { db.close(); }
    };
  });
}

export const registry: Registry = {
  read: key => accountRecord(key),
  async add(key, value) {
    try {
      await accountRecord(key, value);
      return true;
    } catch (error) {
      if (error instanceof DOMException && error.name === "ConstraintError") return false;
      throw error;
    }
  },
};

const bytes = (data: Uint8Array) => Uint8Array.from(data);
const aesKey = (key: Uint8Array) =>
  crypto.subtle.importKey("raw", bytes(key), "AES-GCM", false, ["encrypt", "decrypt"]);
const params = (iv: Uint8Array, aad: Uint8Array) =>
  ({ name: "AES-GCM", iv: bytes(iv), additionalData: bytes(aad), tagLength: 128 });

export const encryption: Encryption = {
  random: length => crypto.getRandomValues(new Uint8Array(length)),
  async derive(password, salt, iterations) {
    const input = new TextEncoder().encode(password);
    const key = await crypto.subtle.importKey("raw", input, "PBKDF2", false, ["deriveBits"]);
    return new Uint8Array(await crypto.subtle.deriveBits({
      name: "PBKDF2", hash: "SHA-256", salt: bytes(salt), iterations,
    }, key, 256));
  },
  async encrypt(key, iv, aad, data) {
    return new Uint8Array(await crypto.subtle.encrypt(params(iv, aad), await aesKey(key), bytes(data)));
  },
  async decrypt(key, iv, aad, data) {
    return new Uint8Array(await crypto.subtle.decrypt(params(iv, aad), await aesKey(key), bytes(data)));
  },
};

export async function publishImport(key: string, envelope: string, source: string) {
  await accountRecord(key,envelope,source);
}

export const deviceAuth = createDeviceAuth(registry, encryption);
