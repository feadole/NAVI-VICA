import Constants, { ExecutionEnvironment } from "expo-constants";
import { getRandomValues } from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils";
import { failureCode, openProtectedProfile, PasskeyFailure, passkeyName, type PasskeyMode } from "./passkeyCore";

// One biometric profile per OS user. A second person's biometric cannot
// reliably be distinguished from the first on a shared device.
const index = "vica.biometric.current";
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const protectedOptions = {
  ...options,
  keychainService: "vica.biometric.v1",
  requireAuthentication: true,
  authenticationPrompt: "Unlock your NAVI-VICA profile",
};

export async function passkeyAvailable() {
  try {
    return Constants.executionEnvironment !== ExecutionEnvironment.StoreClient &&
      await SecureStore.isAvailableAsync() && SecureStore.canUseBiometricAuthentication();
  } catch { return false; }
}

export async function passkeyEnrolled() {
  try { return !!await SecureStore.getItemAsync(index,options); }
  catch { return false; }
}

async function verifiedSecret(slot: string) {
  const stored = await SecureStore.getItemAsync(slot,protectedOptions);
  if (!stored || !/^[0-9a-f]{64}$/.test(stored)) throw new PasskeyFailure("verification");
  return hexToBytes(stored);
}

export async function authenticatePasskey(mode: PasskeyMode, name?: string) {
  if (!await passkeyAvailable()) throw new PasskeyFailure("unavailable");
  const existing = await SecureStore.getItemAsync(index,options);
  if (mode === "signIn") {
    if (!existing) throw new PasskeyFailure("missing");
    if (!/^vica\.biometric\.[0-9a-f]{32}$/.test(existing)) throw new PasskeyFailure("storage");
    return openProtectedProfile(mode,await verifiedSecret(existing));
  }
  if (existing) throw new PasskeyFailure("exists");
  const label = passkeyName(name);
  const slot = "vica.biometric." + bytesToHex(getRandomValues(new Uint8Array(16)));
  const secret = getRandomValues(new Uint8Array(32));
  try {
    // Android prompts on write. iOS prompts only on read or update, so read
    // the new item back there before creating or unlocking any profile.
    await SecureStore.setItemAsync(slot,bytesToHex(secret),protectedOptions);
    const unlocked = Platform.OS === "ios" ? await verifiedSecret(slot) : secret;
    const profile = await openProtectedProfile(mode,unlocked,label);
    // Publish only the opaque slot, never the secret, after successful setup.
    await SecureStore.setItemAsync(index,slot,options);
    return profile;
  } catch (error) {
    await SecureStore.deleteItemAsync(slot,protectedOptions).catch(()=>{});
    throw error;
  } finally { secret.fill(0); }
}

export function passkeyError(error: unknown) {
  switch (failureCode(error)) {
    case "name": return "Tell me what to call you first.";
    case "missing": return "There’s no biometric profile on this device. Create one or use your email and password.";
    case "exists": return "This device already has a biometric profile. Sign in with biometrics, or use a password for a separate account.";
    case "unavailable": return "Device biometrics aren’t available. Use your email and password.";
    case "storage": return "Couldn’t open device storage. Check your device and try again.";
    case "cancelled": return "Biometric sign-in was cancelled. Try again when you’re ready.";
    default: return "Your device couldn’t verify this profile. Check your biometric settings and try again.";
  }
}
