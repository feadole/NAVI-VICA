import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils";
import { deviceAuth } from "./deviceAccount";

export type PasskeyMode = "signIn" | "signUp";

type Failure = "missing" | "unavailable" | "exists" | "name" | "cancelled" | "verification" | "storage";

export class PasskeyFailure extends Error {
  code: Failure;
  constructor(code: Failure) {
    super(code);
    this.code = code;
  }
}

export function passkeyName(value?: string) {
  const name = value?.trim().slice(0,40);
  if (!name) throw new PasskeyFailure("name");
  return name;
}

// A hardware-protected 256-bit secret unlocks the existing encrypted account
// store. Derive a separate local lookup ID. No real address is required and
// neither the lookup ID nor the unlock secret is exposed to the UI or cloud.
export async function openProtectedProfile(mode: PasskeyMode, secret: Uint8Array, name = "") {
  if (secret.length !== 32) throw new PasskeyFailure("verification");
  try {
    const prefix = utf8ToBytes("NAVI-VICA device profile v1");
    const id = bytesToHex(sha256.create().update(prefix).update(secret).digest());
    const profile = await deviceAuth(mode, id + "@device.invalid", bytesToHex(secret), name);
    return { ...profile, email: "" };
  } finally { secret.fill(0); }
}

export function failureCode(e: unknown): Failure {
  if (e instanceof PasskeyFailure) return e.code;
  const code = e && typeof e === "object" && "code" in e ? e.code : "";
  if (code === "invalid_credentials") return "verification";
  if (code === "user_already_exists") return "exists";
  if (code === "storage_unavailable") return "storage";
  if (e instanceof Error && (e.name === "NotAllowedError" || e.name === "AbortError" ||
    /cancel|denied|authentication failed/i.test(e.message))) return "cancelled";
  if (e instanceof Error && (e.name === "NotSupportedError" || e.name === "SecurityError")) return "unavailable";
  return "verification";
}
