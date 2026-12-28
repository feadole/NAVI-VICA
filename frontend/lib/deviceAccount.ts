import * as SecureStore from "expo-secure-store";
import { getRandomValues } from "expo-crypto";
import { gcm } from "@noble/ciphers/aes";
import { pbkdf2Async } from "@noble/hashes/pbkdf2";
import { sha256 } from "@noble/hashes/sha2";
import { createDeviceAuth, type Registry } from "./deviceAccountCore";

const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const creating = new Set<string>();
const registry: Registry = {
  read: key => SecureStore.getItemAsync(key, options),
  async add(key, value) {
    // SecureStore has no insert-only operation. Serialize double taps inside
    // this runtime and check the stored record again after key derivation.
    if (creating.has(key)) return false;
    creating.add(key);
    try {
      if (await SecureStore.getItemAsync(key, options) !== null) return false;
      await SecureStore.setItemAsync(key, value, options);
      return true;
    } finally { creating.delete(key); }
  },
};

export const deviceAuth = createDeviceAuth(registry, {
  random: length => getRandomValues(new Uint8Array(length)),
  derive: (password, salt, c) => pbkdf2Async(sha256, password, salt, { c, dkLen: 32, asyncTick: 8 }),
  encrypt: async (key, iv, aad, data) => gcm(key, iv, aad).encrypt(data),
  decrypt: async (key, iv, aad, data) => gcm(key, iv, aad).decrypt(data),
});
