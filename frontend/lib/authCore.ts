// Only public Supabase credentials belong in an Expo client bundle.
export function authConfiguration(url: string, key: string) {
  try {
    const project = new URL(url);
    if (project.protocol !== "https:" || project.pathname !== "/" || project.search ||
      project.hash || project.username || project.password || project.port) return null;
    if (!/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key)) {
      const parts = key.split(".");
      if (parts.length !== 3) return null;
      const payload = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
      if (payload.role !== "anon") return null;
    }
    return { url: project.origin, key, storageKey: "navi-vica.auth." + project.hostname };
  } catch {
    return null;
  }
}

export function googleWebClient(value:string) {
  const id=value.trim();
  return /^\d{4,32}-[a-zA-Z0-9_-]{8,180}\.apps\.googleusercontent\.com$/.test(id) ? id : "";
}

export type SocialProvider = "google" | "apple" | "github" | "azure";
export const providers: Record<SocialProvider, string> = {
  google: "Google", apple: "Apple", github: "GitHub", azure: "Microsoft",
};

export function configuredProviders(list: string) {
  const enabled = new Set(list.toLowerCase().split(",").map(part => part.trim()));
  return (Object.keys(providers) as SocialProvider[]).filter(key => enabled.has(key));
}

type Reply = { code: string; flowId?: string } | { error: true };

// Accept only a single authorization code returned to the configured path.
// Never establish a session using bearer tokens received in an untrusted link.
export function readCallback(url: string, expected: string): Reply | null {
  try {
    const parsed = new URL(url);
    if (parsed.href.split(/[?#]/)[0] !== expected) return null;
    const params = parsed.searchParams;
    if (parsed.hash || params.has("error") || params.has("error_description") ||
        params.has("access_token") || params.has("refresh_token")) return { error: true };
    if (!params.has("code")) return null;
    const code = params.get("code") || "";
    const flowId = params.get("sb_flow_id") || undefined;
    if (!code || code.length > 2048 || params.getAll("code").length !== 1 ||
        params.getAll("sb_flow_id").length > 1 ||
        (flowId && !/^[a-zA-Z0-9_-]{8,64}$/.test(flowId))) return { error: true };
    return { code, flowId };
  } catch {
    return null;
  }
}

export function authError(error: unknown) {
  const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
  switch (code) {
    case "storage_unavailable": return "This device couldn’t save or open your account. Allow site storage and use a secure browser.";
    case "email_not_confirmed": return "Open the confirmation email first, then sign in.";
    case "invalid_credentials": return "Check your email and password or request a sign-in link.";
    case "weak_password": return "Try a longer password with a mix of letters, numbers and symbols.";
    case "otp_expired": return "That code is incorrect or expired. Check it or request a new code.";
    case "sms_send_failed": return "The text message couldn’t be sent. Check the number and try again.";
    case "phone_provider_disabled": return "Text verification is unavailable. Try email instead.";
    case "over_sms_send_rate_limit":
    case "over_request_rate_limit":
    case "over_email_send_rate_limit": return "Please wait before trying again.";
    case "user_already_exists": return "Try signing in or request a sign-in link.";
    case "provider_disabled":
    case "oauth_provider_not_supported": return "This sign-in method is unavailable. Try email instead.";
    default: return "Couldn’t finish signing in. Check your connection and try again.";
  }
}
