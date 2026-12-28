import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex, hexToBytes, utf8ToBytes } from "@noble/hashes/utils";
import { failureCode, openProtectedProfile, PasskeyFailure, passkeyName, type PasskeyMode } from "./passkeyCore";

// Only public verification material is kept alongside local profile storage.
// The passkey's PRF output stays inside the authentication operation.
const prefix = "navi-vica.passkey.v1.";
const random = () => crypto.getRandomValues(new Uint8Array(32));
const credentialKey = (id: ArrayBuffer) => prefix + bytesToHex(sha256(new Uint8Array(id)));
const prfInput = () => Uint8Array.from(sha256(utf8ToBytes("NAVI-VICA local profile v1 " + location.origin)));

type PublicRecord = { handle: string; key: string };

export async function passkeyAvailable() {
  try {
    if (!window.isSecureContext || window.top !== window || !crypto.subtle || !navigator.credentials ||
        typeof PublicKeyCredential === "undefined" || typeof AuthenticatorAttestationResponse === "undefined" ||
        !AuthenticatorAttestationResponse.prototype.getPublicKey || !AuthenticatorAttestationResponse.prototype.getPublicKeyAlgorithm ||
        !AuthenticatorAttestationResponse.prototype.getAuthenticatorData ||
        !window.indexedDB || !window.localStorage) return false;
    if (!await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()) return false;
    // Some browsers support PRF but don't implement the capability query yet.
    const options = await PublicKeyCredential.getClientCapabilities?.();
    return options?.["extension:prf"] !== false;
  } catch { return false; }
}

export async function passkeyEnrolled() {
  try { return Object.keys(localStorage).some(key=>key.startsWith(prefix)); }
  catch { return false; }
}

function credential(value: Credential | null): PublicKeyCredential {
  if (!value) throw new PasskeyFailure("cancelled");
  if (!(value instanceof PublicKeyCredential) || value.type !== "public-key" || !value.rawId.byteLength)
    throw new PasskeyFailure("verification");
  return value;
}

function checkCeremony(response: AuthenticatorResponse, authData: ArrayBuffer, challenge: Uint8Array, type: string) {
  const client = JSON.parse(new TextDecoder().decode(response.clientDataJSON));
  const nonce = btoa(String.fromCharCode(...challenge)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
  const bytes = new Uint8Array(authData);
  const rp = sha256(utf8ToBytes(location.hostname));
  // UP and UV must both be set. A recognized name or a credential ID alone
  // is never enough to unlock a profile.
  if (client.type !== type || client.origin !== location.origin || client.crossOrigin ||
      client.challenge !== nonce || bytes.length < 37 || (bytes[32] & 5) !== 5 ||
      !rp.every((v,i)=>bytes[i]===v)) throw new PasskeyFailure("verification");
}

// WebAuthn ES256 signatures are DER sequences. Web Crypto expects the two
// 32-byte integers concatenated. All signature verification uses SubtleCrypto.
function signatureBytes(signature: ArrayBuffer) {
  const der = new Uint8Array(signature);
  const raw = new Uint8Array(64);
  const invalid = () => new PasskeyFailure("verification");
  if (der[0] !== 0x30 || der[1] !== der.length - 2 || der.length > 72) throw invalid();
  let i = 2;
  for (const end of [32,64]) {
    if (der[i++] !== 2) throw invalid();
    const length = der[i++];
    if (!length || length > 33 || i+length > der.length || der[i] >= 128) throw invalid();
    let part = der.subarray(i,i+length);
    if (part[0] === 0 && length > 1) {
      if (part[1] < 128) throw invalid();
      part = part.subarray(1);
    }
    if (part.length > 32) throw invalid();
    raw.set(part,end-part.length);
    i += length;
  }
  if (i !== der.length) throw invalid();
  return raw;
}

function secretOf(passkey: PublicKeyCredential) {
  const first = passkey.getClientExtensionResults().prf?.results?.first;
  if (!first || first.byteLength !== 32) return null;
  return ArrayBuffer.isView(first)
    ? new Uint8Array(first.buffer,first.byteOffset,first.byteLength) : new Uint8Array(first);
}

async function assertCredential(enrolling?: {rawId: ArrayBuffer; record: PublicRecord}) {
  const challenge = random();
  const passkey = credential(await navigator.credentials.get({ publicKey: {
    rpId:location.hostname, challenge, timeout:60000, userVerification:"required",
    ...(enrolling ? { allowCredentials:[{type:"public-key" as const,id:enrolling.rawId}] } : {}),
    extensions:{ prf:{eval:{first:prfInput()}} },
  }}));
  const response = passkey.response as AuthenticatorAssertionResponse;
  checkCeremony(response,response.authenticatorData,challenge,"webauthn.get");
  const index = credentialKey(passkey.rawId);
  if (enrolling && index !== credentialKey(enrolling.rawId)) throw new PasskeyFailure("verification");
  const record: PublicRecord = enrolling?.record ?? JSON.parse(localStorage.getItem(index) || "null");
  if (!record) throw new PasskeyFailure("missing");
  if (!/^[0-9a-f]{64}$/.test(record.handle) || !/^[0-9a-f]{182}$/.test(record.key) ||
      (!response.userHandle && !enrolling) ||
      (response.userHandle && bytesToHex(new Uint8Array(response.userHandle)) !== record.handle))
    throw new PasskeyFailure("verification");
  const publicKey = await crypto.subtle.importKey("spki",Uint8Array.from(hexToBytes(record.key)),
    {name:"ECDSA",namedCurve:"P-256"},false,["verify"]);
  const signed = new Uint8Array(response.authenticatorData.byteLength+32);
  signed.set(new Uint8Array(response.authenticatorData));
  signed.set(sha256(new Uint8Array(response.clientDataJSON)),response.authenticatorData.byteLength);
  if (!await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"},publicKey,signatureBytes(response.signature),signed))
    throw new PasskeyFailure("verification");
  const secret = secretOf(passkey);
  if (!secret) throw new PasskeyFailure("unavailable");
  return secret;
}

export async function authenticatePasskey(mode: PasskeyMode, name?: string) {
  if (!window.isSecureContext || window.top !== window || !navigator.credentials || !crypto.subtle)
    throw new PasskeyFailure("unavailable");
  // Call the browser directly from the user gesture. Awaiting a separate
  // availability probe first can cause Safari to drop transient activation.
  if (mode === "signIn") {
    if (!Object.keys(localStorage).some(key=>key.startsWith(prefix))) throw new PasskeyFailure("missing");
    return openProtectedProfile(mode,await assertCredential());
  }
  const label = passkeyName(name);
  const handle = random();
  const challenge = random();
  const passkey = credential(await navigator.credentials.create({publicKey:{
    rp:{name:"NAVI-VICA",id:location.hostname},
    user:{id:handle,name:label,displayName:label},
    challenge, pubKeyCredParams:[{type:"public-key",alg:-7}],
    authenticatorSelection:{authenticatorAttachment:"platform",residentKey:"required",
      requireResidentKey:true,userVerification:"required"},
    timeout:60000, attestation:"none", extensions:{credProps:true,prf:{eval:{first:prfInput()}}},
  }}));
  const response = passkey.response as AuthenticatorAttestationResponse;
  checkCeremony(response,response.getAuthenticatorData(),challenge,"webauthn.create");
  const info = passkey.getClientExtensionResults();
  const key = response.getPublicKey();
  if (info.credProps?.rk === false || !key || key.byteLength !== 91 || response.getPublicKeyAlgorithm() !== -7)
    throw new PasskeyFailure("unavailable");
  const index = credentialKey(passkey.rawId);
  if (localStorage.getItem(index)) throw new PasskeyFailure("exists");
  const record: PublicRecord = {handle:bytesToHex(handle),key:bytesToHex(new Uint8Array(key))};
  // Certain passkey providers support PRF only on assertions. Require a second
  // system check there. Never substitute a public credential ID for a secret.
  let secret = secretOf(passkey);
  if (!secret && info.prf?.enabled) secret = await assertCredential({rawId:passkey.rawId,record});
  if (!secret) throw new PasskeyFailure("unavailable");
  const profile = await openProtectedProfile(mode,secret,label);
  try { localStorage.setItem(index,JSON.stringify(record)); }
  catch { throw new PasskeyFailure("storage"); }
  return profile;
}

export function passkeyError(error: unknown) {
  switch (failureCode(error)) {
    case "name": return "Tell me what to call you first.";
    case "missing": return "No matching profile here. Use the same browser and web address where you created it, or create a new profile.";
    case "unavailable": return "This browser or passkey provider can’t unlock encrypted profiles. Try your email and password.";
    case "exists": return "This passkey already has a profile. Choose Sign in.";
    case "storage": return "Couldn’t open your profile. Check that site storage is allowed.";
    case "cancelled": return "Passkey verification didn’t finish. Tap the passkey button to try again.";
    default: return "I couldn’t verify that passkey. Try again with the same browser and web address.";
  }
}
