import { timingSafeEqual } from "node:crypto";

type Secret = (key: string) => string | undefined;
type Send = (url: string, options: RequestInit) => Promise<Response>;
type Alert = {
  event_id: string;
  lease: string;
  occurred_at: string;
  channel: "email" | "sms";
  account_created?: boolean;
  recipient: string;
};
type Outcome = "accepted" | "failed" | "skipped" | "unconfigured" | "uncertain" | "retry";

const number = /^\+[1-9]\d{6,14}$/;
const email = /^[^\s@,;<>\x00-\x1f]+@[^\s@,;<>\x00-\x1f]+\.[^\s@,;<>\x00-\x1f]+$/u;
const validEmail = (s?: string) => !!s && s.length <= 254 && email.test(s);

async function deliver(item: Alert, secret: Secret, send: Send): Promise<Outcome> {
  const time = new Date(item.occurred_at);
  if (!Number.isFinite(time.getTime()) || !item.recipient) return "skipped";
  const stamp = time.toISOString().slice(0, 16).replace("T", " ");
  // An older queue has no account_created field. Keep its original sign-in
  // content unchanged so any email retry reuses exactly the same payload.
  const created = item.account_created === true;
  const subject = created ? "Your NAVI-VICA account is confirmed" : "New sign-in to NAVI-VICA";
  const text = created
    ? `NAVI-VICA account confirmed. You signed in for the first time at ${stamp} UTC. If this wasn't you, secure your account. Never share a sign-in code.`
    : `NAVI-VICA sign-in at ${stamp} UTC. If this wasn't you, secure your account immediately. Never share a sign-in code.`;
  let url: string;
  let headers: Record<string, string>;
  let body: string;

  if (item.channel === "email") {
    const key = secret("RESEND_API_KEY");
    const from = secret("ALERT_FROM_EMAIL");
    if (!key || !validEmail(from)) return "unconfigured";
    if (!validEmail(item.recipient)) return "skipped";
    url = "https://api.resend.com/emails";
    headers = {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "Idempotency-Key": "navi-sign-in-" + item.event_id,
    };
    body = JSON.stringify({ from, to: [item.recipient], subject, text });
  } else if (item.channel === "sms") {
    const account = secret("TWILIO_ACCOUNT_SID") || "";
    const key = secret("TWILIO_API_KEY_SID") || "";
    const token = secret("TWILIO_API_KEY_SECRET");
    const sender = secret("TWILIO_FROM") || "";
    if (!/^AC[\da-f]{32}$/i.test(account) || !/^SK[\da-f]{32}$/i.test(key) ||
        !token || !number.test(sender)) return "unconfigured";
    // Supabase Auth can store verified numbers without the leading plus.
    const to = item.recipient.startsWith("+") ? item.recipient : "+" + item.recipient;
    if (!number.test(to)) return "skipped";
    url = `https://api.twilio.com/2010-04-01/Accounts/${account}/Messages.json`;
    headers = {
      Authorization: "Basic " + btoa(key + ":" + token),
      "Content-Type": "application/x-www-form-urlencoded",
    };
    body = new URLSearchParams({ From: sender, To: to, Body: text }).toString();
  } else {
    return "skipped";
  }

  try {
    const response = await send(url, {
      method: "POST", headers, body, redirect: "error", signal: AbortSignal.timeout(8000),
    });
    // Do not store or log responses, which may contain personal information.
    await response.body?.cancel().catch(() => {});
    if (response.ok) return "accepted";
    if (response.status === 429) return "retry";
    if (response.status < 500 && response.status !== 408) return "failed";
  } catch {
    // An ambiguous outcome may already have reached the carrier. Only email
    // supports provider-side idempotency with this exact request.
  }
  return item.channel === "email" ? "retry" : "uncertain";
}

function authorized(req: Request, token?: string) {
  const given = req.headers.get("x-navi-worker-token") || "";
  const format = /^[0-9a-f]{64}$/;
  if (!token || !format.test(token) || !format.test(given)) return false;
  const encoder = new TextEncoder();
  return timingSafeEqual(encoder.encode(given), encoder.encode(token));
}

// The cron job supplies only a worker secret. No recipient, user ID, session,
// subject or message can be supplied by a caller.
export async function handle(request: Request, secret: Secret, send: Send) {
  const reply = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });
  if (request.method !== "POST") return reply(405);
  if (!authorized(request, secret("ALERT_WORKER_TOKEN"))) return reply(401);
  try {
    const root = new URL(secret("SUPABASE_URL") || "");
    const key = secret("SUPABASE_SERVICE_ROLE_KEY") || JSON.parse(secret("SUPABASE_SECRET_KEYS") || "{}").default;
    if (root.protocol !== "https:" || !key || typeof key !== "string") return reply(503);
    const headers: Record<string, string> = { apikey: key, "Content-Type": "application/json" };
    if (!key.startsWith("sb_secret_")) headers.Authorization = "Bearer " + key;

    async function rpc(name: string, data: object) {
      const result = await send(root.origin + "/rest/v1/rpc/" + name, {
        method: "POST", headers, body: JSON.stringify(data), redirect: "error", signal: AbortSignal.timeout(8000),
      });
      if (!result.ok) throw new Error("Alert queue unavailable");
      return result.json();
    }

    const items: Alert[] = await rpc("navi_claim_sign_in_alerts", {});
    const settled = await Promise.allSettled(items.map(async item => {
      const outcome = await deliver(item, secret, send);
      return rpc("navi_complete_sign_in_alert", {
        p_event_id: item.event_id, p_lease: item.lease, p_outcome: outcome,
      });
    }));
    return reply(settled.every(r => r.status === "fulfilled" && r.value === true) ? 204 : 503);
  } catch {
    return reply(503);
  }
}
