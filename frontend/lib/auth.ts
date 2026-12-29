import "react-native-url-polyfill/auto";
import { AppState, Linking, Platform } from "react-native";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import { createClient, type Session } from "@supabase/supabase-js";
import { authConfiguration, googleWebClient, configuredProviders, readCallback, type SocialProvider } from "./authCore";
import { deviceAuth } from "./deviceAccount";
import { authenticatePasskey } from "./passkey";
import { importPrevious, loginAddress } from "./legacyImport";
import { sessionStorageAdapter } from "./authStorage";
export { legacyAvailable, legacyError } from "./legacyImport";
export { passkeyAvailable, passkeyEnrolled, passkeyError } from "./passkey";

const web = Platform.OS === "web";
const config = authConfiguration(
  (process.env.EXPO_PUBLIC_SUPABASE_URL || "").trim(),
  (process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || "").trim(),
);
export const authConfigured = !!config;
// A connected deployment always keeps its existing Supabase identities.
export const directGoogle = web && !config ? googleWebClient(process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID || "") : "";
export const smsConfigured = authConfigured && process.env.EXPO_PUBLIC_PHONE_AUTH === "sms";
export const socialProviders = configuredProviders(process.env.EXPO_PUBLIC_AUTH_PROVIDERS ?? "google");

export type Account = {
  id: string; email: string; name: string; phone?:string;
  vault?: { seal: (json: string) => Promise<string>; open: (sealed: string) => Promise<string> };
};
let account: Account | null = null;
let notice = "";
let client: ReturnType<typeof createClient> | undefined;
let initialization: Promise<void> | undefined;
let browserOpen = false;
const listeners = new Set<() => void>();
export function subscribeAuth(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export const getAccount = () => account;
export const getAuthNotice = () => notice;
export function dismissAuthNotice() {
  if (notice) announce("");
}

function announce(text: string) {
  notice = text;
  listeners.forEach(listener => listener());
}

function update(session: Session | null) {
  // A background cloud refresh must never replace a device-only profile.
  if (account?.vault) return;
  const user = session?.user;
  const name = user?.user_metadata?.full_name || user?.user_metadata?.name;
  const display = typeof name === "string" ? name.trim().slice(0, 60) : "";
  if (user?.id === account?.id && (user?.email || "") === (account?.email || "") && user?.phone === account?.phone && display === (account?.name || "")) return;
  account = user ? { id: user.id, email: user.email || "", phone:user.phone, name: display } : null;
  announce("");
}

const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const secureStorage = sessionStorageAdapter({
  read: key => SecureStore.getItemAsync(key, options),
  write: (key, value) => SecureStore.setItemAsync(key, value, options),
  remove: key => SecureStore.deleteItemAsync(key, options),
}, Crypto.randomUUID);

// Supabase uses Web Crypto for PKCE. Supply missing RN primitives from Expo
// instead of letting the SDK silently fall back to the plain challenge method.
function preparePKCE() {
  if (!web) {
    if (!globalThis.crypto) Object.defineProperty(globalThis, "crypto", { value: {}, configurable: true });
    if (!globalThis.crypto.getRandomValues) Object.assign(globalThis.crypto, { getRandomValues: Crypto.getRandomValues });
    if (!globalThis.crypto.subtle) {
      Object.assign(globalThis.crypto, {
        subtle: {
          digest(algorithm: string, data: BufferSource) {
            if (algorithm !== "SHA-256") throw new Error("Unsupported digest");
            return Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, data);
          },
        },
      });
    }
  }
  if (!globalThis.crypto?.getRandomValues || !globalThis.crypto.subtle?.digest || typeof TextEncoder === "undefined") {
    throw new Error("Secure sign-in unavailable");
  }
}

function redirectURL() {
  return web ? window.location.origin + "/account" : "navi-vica:///account";
}

async function finish(url: string) {
  const reply = readCallback(url, redirectURL());
  if (!reply || !client) return;
  if (web) window.history.replaceState(window.history.state, "", "/account");
  if ("error" in reply) {
    announce("Sign-in was cancelled or unavailable. Try signing in again.");
    return;
  }
  try {
    const result = await client.auth.exchangeCodeForSession(reply.code, reply.flowId ? { flowId: reply.flowId } : undefined);
    if (result.error || !result.data.session) throw new Error();
    update(result.data.session);
  } catch {
    announce("That link could not complete sign-in. Try again on the same device and browser.");
  }
}

async function start() {
  if (!config) return;
  client = createClient(config.url, config.key, {
    auth: {
      storageKey: config.storageKey, flowType: "pkce", detectSessionInUrl: false,
      storage: web ? undefined : secureStorage, persistSession: true, autoRefreshToken: true,
      experimental: { appendPkceFlowIdToRedirects: true },
    },
  });
  client.auth.onAuthStateChange((_event, session) => update(session));
  if (!web) {
    AppState.addEventListener("change", state => {
      if (state === "active") void client?.auth.startAutoRefresh();
      else void client?.auth.stopAutoRefresh();
    });
    // Email links can arrive when no browser authentication sheet is open.
    Linking.addEventListener("url", ({ url }) => { if (!browserOpen) void finish(url); });
  }
  const url = web ? window.location.href : await Linking.getInitialURL();
  const { data } = await client.auth.getSession();
  update(data.session);
  if (url) await finish(url);
}

export function initializeAuth(): Promise<void> {
  if (!initialization) {
    const ready = start().catch(() => announce("Couldn’t restore your session. Please sign in again."));
    // Show the locked sign-in screen if restoration is slow or offline.
    initialization = Promise.race([ready, new Promise<void>(resolve => setTimeout(resolve, 3500))]);
  }
  return initialization;
}

let revision = 0;
// In a shared browser, locking a device account also locks other tabs for
// that account. Recheck on restoration from the browser's back/forward cache.
// Only an opaque ID and a change marker go into the storage event.
let stopWatching: (() => void) | undefined;
const lockKey = (id: string) => "navi-vica.lock." + id;
function watchDeviceLock(id: string) {
  const key = lockKey(id);
  const marker = localStorage.getItem(key) ?? "initial";
  localStorage.setItem(key, marker);
  function check() {
    if (account?.id !== id) return;
    try { if (localStorage.getItem(key) === marker) return; } catch { /* lock on storage loss */ }
    ++revision;
    stopWatching?.();
    account = null;
    announce("You’ve signed out in another tab.");
  }
  function changed(event: StorageEvent) {
    if (event.key === key || event.key === null) check();
  }
  window.addEventListener("storage", changed);
  window.addEventListener("pageshow", check);
  document.addEventListener("visibilitychange", check);
  stopWatching = () => {
    window.removeEventListener("storage", changed);
    window.removeEventListener("pageshow", check);
    document.removeEventListener("visibilitychange", check);
    stopWatching = undefined;
  };
}

// Device credentials and decrypted profile keys are never sent to Supabase.
// No unlocked device session is restored from browser or native storage.
export async function deviceSignIn(mode: "signIn" | "signUp", email:string, password:string, name = "") {
  const request = ++revision;
  announce("");
  // Verify the profile store is available before creating an account record.
  if (web) void localStorage.length;
  const address = loginAddress(email);
  const profile = await deviceAuth(mode,address,password,name);
  if (address !== email) profile.email = email.trim();
  if (request !== revision || account) return;
  if (web) watchDeviceLock(profile.id);
  account = profile;
  announce("");
}

export async function importLegacy(identifier: string, password: string, newPassword?: string) {
  if (account) throw new Error("Sign out before importing another account.");
  const request = ++revision;
  announce("");
  const profile = await importPrevious(identifier,password,newPassword);
  if (request !== revision || account) return;
  if (web) watchDeviceLock(profile.id);
  account = profile;
  announce("");
}

let passkeyBusy = false;
export async function passkeySignIn(mode: "signIn" | "signUp", name?: string) {
  if (passkeyBusy || account) throw new Error("Cannot start another sign-in.");
  const request = ++revision;
  passkeyBusy = true;
  announce("");
  try {
    const profile = await authenticatePasskey(mode,name);
    if (request !== revision || account) return;
    if (web) watchDeviceLock(profile.id);
    account = profile;
    announce("");
  } finally { passkeyBusy = false; }
}

export type EmailAction = "signIn" | "signUp" | "link";
export async function emailAuth(mode: EmailAction, email: string, password: string, name = "") {
  if (!client) throw new Error();
  announce("");
  if (mode !== "signIn") preparePKCE();
  const options = { emailRedirectTo: redirectURL() };
  const result = mode === "signIn" ? await client.auth.signInWithPassword({ email, password })
    : mode === "signUp" ? await client.auth.signUp({ email, password, options: { ...options, data: { full_name:name } } })
      : await client.auth.signInWithOtp({ email, options: { ...options, shouldCreateUser: false } });
  if (result.error) throw result.error;
  if (result.data.session) update(result.data.session);
  else announce(mode === "signUp"
    ? "Check your email to confirm your new account. Open the link in this browser."
    : "Check your email for a sign-in link. Open it in this browser.");
}

// Only the provider can create a connected session. Never send local passwords,
// add a password fallback to SMS, or auto-enroll a user from the sign-in form.
export async function requestPhoneCode(phone:string, creating:boolean, name:string) {
  if (!client || !smsConfigured || !/^\+[1-9]\d{6,14}$/.test(phone)) throw new Error();
  announce("");
  const {error} = await client.auth.signInWithOtp({phone,options:{
    channel:"sms", shouldCreateUser:creating,
    ...(creating ? {data:{full_name:name.trim()}} : {}),
  }});
  if (error) throw error;
}

export async function verifyPhoneCode(phone:string,token:string) {
  if (!client || !smsConfigured || !/^\d{6,10}$/.test(token)) throw new Error();
  announce("");
  const {data,error} = await client.auth.verifyOtp({phone,token,type:"sms"});
  if (error) throw error;
  if (!data.session) throw new Error();
  update(data.session);
}

export async function googleIdentity(credential:string, nonce:string) {
  if(!directGoogle || account || !web)throw new Error();
  const request = ++revision;
  announce("");
  const {googleProfile}=await import("./verifiedGoogle");
  const profile=await googleProfile(credential,directGoogle,nonce);
  if(request!==revision || getAccount())return;
  watchDeviceLock(profile.id);
  account=profile;
  announce("");
}

export async function socialAuth(provider: SocialProvider) {
  if (!client || !socialProviders.includes(provider) || browserOpen) throw new Error();
  announce("");
  preparePKCE();
  const redirectTo = redirectURL();
  const { data, error } = await client.auth.signInWithOAuth({
    provider, options: { redirectTo, skipBrowserRedirect: true, scopes: provider === "azure" ? "email" : undefined },
  });
  if (error) throw error;
  const target = new URL(data.url);
  if (target.origin !== config?.url || target.searchParams.get("code_challenge_method")?.toLowerCase() !== "s256") {
    throw new Error("Expected PKCE");
  }
  if (web) {
    window.location.assign(data.url);
    return;
  }
  browserOpen = true;
  try {
    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (result.type === "success") await finish(result.url);
    else announce("Sign-in cancelled.");
  } finally {
    browserOpen = false;
  }
}

export async function signOut(switching = false) {
  ++revision;
  if (account?.vault || account?.id.startsWith("google-web:")) {
    stopWatching?.();
    if (web) {
      try { localStorage.setItem(lockKey(account.id), String(Date.now())); }
      catch { /* Loss of site storage must never prevent this tab from locking. */ }
    }
    account = null;
    announce(switching ? "Sign in with another account." : "You’ve signed out.");
    return;
  }
  if (!client) throw new Error();
  const { error } = await client.auth.signOut({ scope: "local" });
  if (error) throw error;
  update(null);
  announce(switching ? "Sign in with another account." : "You’ve signed out.");
}
