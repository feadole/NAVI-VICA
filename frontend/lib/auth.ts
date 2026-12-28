import "react-native-url-polyfill/auto";
import { AppState, Linking, Platform } from "react-native";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import { createClient, type Session } from "@supabase/supabase-js";
import { authConfiguration, configuredProviders, readCallback, type SocialProvider } from "./authCore";
import { sessionStorageAdapter } from "./authStorage";

const web = Platform.OS === "web";
const config = authConfiguration(
  (process.env.EXPO_PUBLIC_SUPABASE_URL || "").trim(),
  (process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || "").trim(),
);
export const authConfigured = !!config;
export const socialProviders = configuredProviders(process.env.EXPO_PUBLIC_AUTH_PROVIDERS ?? "google");

export type Account = { id: string; email: string; name: string };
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

function announce(text: string) {
  notice = text;
  listeners.forEach(listener => listener());
}

function update(session: Session | null) {
  const user = session?.user;
  const name = user?.user_metadata?.full_name || user?.user_metadata?.name;
  const display = typeof name === "string" ? name.trim().slice(0, 60) : "";
  if (user?.id === account?.id && user?.email === account?.email && display === (account?.name || "")) return;
  account = user ? { id: user.id, email: user.email || "", name: display } : null;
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
    announce("Sign-in was cancelled or unavailable. You can still use VICA as a guest.");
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
    const ready = start().catch(() => announce("Couldn’t restore your session. Sign in again or continue as a guest."));
    // Slow or offline account restoration must not block access to VICA.
    initialization = Promise.race([ready, new Promise<void>(resolve => setTimeout(resolve, 3500))]);
  }
  return initialization;
}

export type EmailAction = "signIn" | "signUp" | "link";
export async function emailAuth(mode: EmailAction, email: string, password: string) {
  if (!client) throw new Error();
  announce("");
  if (mode !== "signIn") preparePKCE();
  const options = { emailRedirectTo: redirectURL() };
  const result = mode === "signIn" ? await client.auth.signInWithPassword({ email, password })
    : mode === "signUp" ? await client.auth.signUp({ email, password, options })
      : await client.auth.signInWithOtp({ email, options: { ...options, shouldCreateUser: false } });
  if (result.error) throw result.error;
  if (result.data.session) update(result.data.session);
  else announce("Check your email for a link. Open it here on the same device and browser.");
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

export async function signOut() {
  if (!client) throw new Error();
  const { error } = await client.auth.signOut({ scope: "local" });
  if (error) throw error;
  update(null);
}
