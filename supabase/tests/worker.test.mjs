import assert from "node:assert/strict";
import test from "node:test";
import { handle } from "../functions/sign-in-alerts/worker.ts";

const env = {
  ALERT_WORKER_TOKEN: "a".repeat(64),
  SUPABASE_URL: "https://project.example.org",
  SUPABASE_SERVICE_ROLE_KEY: "test-server-key",
  RESEND_API_KEY: "test-email-key",
  ALERT_FROM_EMAIL: "security@example.org",
  TWILIO_ACCOUNT_SID: "AC" + "0".repeat(32),
  TWILIO_API_KEY_SID: "SK" + "1".repeat(32),
  TWILIO_API_KEY_SECRET: "test-sms-key",
  TWILIO_FROM: "+12025550109",
};
const email = {
  event_id: "event1", lease: "claim1", occurred_at: "2026-07-02T18:52:11.256Z",
  channel: "email", recipient: "review@example.org",
};
const sms = { ...email, event_id: "event2", lease: "claim2", channel: "sms", recipient: "12025550110" };
const request = (token = env.ALERT_WORKER_TOKEN) => new Request("https://worker.example.org", {
  method: "POST", headers: { "x-navi-worker-token": token },
  body: JSON.stringify({ recipient: "intruder@example.org", message: "ignore this" }),
});

async function run(items, { vars = {}, status = 200, complete = true, req = request() } = {}) {
  const values = { ...env, ...vars };
  const writes = [], providers = [], reads = [];
  const reply = await handle(req, k => values[k], async (url, opts) => {
    const call = { url, ...opts };
    if (url === env.SUPABASE_URL + "/rest/v1/rpc/navi_claim_sign_in_alerts") {
      reads.push(call);
      return Response.json(items);
    }
    if (url === env.SUPABASE_URL + "/rest/v1/rpc/navi_complete_sign_in_alert") {
      writes.push(JSON.parse(opts.body));
      return Response.json(complete);
    }
    providers.push(call);
    if (!status) throw new Error("never expose this");
    return Response.json({ secret: "never expose this" }, { status });
  });
  assert.equal(await reply.text(), "");
  return { status: reply.status, providers, writes, reads };
}

test("worker denies calls without its dedicated server token before reading the outbox", async () => {
  for (const token of ["", "b".repeat(64), "test-server-key"]) {
    const result = await run([email], { req: request(token) });
    assert.equal(result.status, 401);
    assert.deepEqual(result.reads, []);
    assert.deepEqual(result.providers, []);
  }
  assert.equal((await run([], { vars: { ALERT_WORKER_TOKEN: "" } })).status, 401);
  assert.equal((await run([], { req: new Request(env.SUPABASE_URL) })).status, 405);
});

test("email and SMS requests use verified queue recipients only and contain no session data", async () => {
  const { status, providers, writes, reads } = await run([email, sms]);
  assert.equal(status, 204);
  assert.equal(reads[0].body, "{}");
  assert.equal(reads[0].headers.Authorization, "Bearer test-server-key");
  const [resend, twilio] = providers;
  assert.equal(resend.url, "https://api.resend.com/emails");
  assert.equal(resend.headers["Idempotency-Key"], "navi-sign-in-event1");
  assert.deepEqual(JSON.parse(resend.body).to, [email.recipient]);
  assert.match(JSON.parse(resend.body).text, /2026-07-02 18:52 UTC/);
  assert.equal(twilio.url, "https://api.twilio.com/2010-04-01/Accounts/" + env.TWILIO_ACCOUNT_SID + "/Messages.json");
  const form = new URLSearchParams(twilio.body);
  assert.equal(form.get("To"), "+" + sms.recipient);
  assert.equal(form.get("From"), env.TWILIO_FROM);
  assert.equal(form.get("Body"), JSON.parse(resend.body).text);
  for (const call of providers) {
    assert.equal(call.redirect, "error");
    assert.doesNotMatch(JSON.stringify(call.headers), /test-server-key/);
    assert.doesNotMatch(call.body, /event[12]|claim[12]|intruder|ignore this/);
  }
  for (const item of [email, sms]) {
    assert.deepEqual(writes.find(w => w.p_event_id === item.event_id),
      { p_event_id: item.event_id, p_lease: item.lease, p_outcome: "accepted" });
  }
});

test("invalid addresses, missing secrets and unrecognized channels cannot trigger delivery", async () => {
  const result = await run([
    { ...sms, recipient: "call me" }, { ...email, recipient: "a@example.org,b@example.org" },
    { ...email, recipient: "a@example.org\r\n" }, { ...sms, channel: "unknown" },
  ]);
  assert.equal(result.providers.length, 0);
  assert.deepEqual(result.writes.map(w => w.p_outcome), Array(4).fill("skipped"));
  const absent = await run([email, sms], { vars: { RESEND_API_KEY: "", TWILIO_API_KEY_SECRET: "" } });
  assert.equal(absent.providers.length, 0);
  assert.deepEqual(absent.writes.map(w => w.p_outcome), ["unconfigured","unconfigured"]);
});

test("provider failures are bounded and ambiguous SMS attempts are never retried", async () => {
  for (const [status, a, b] of [[429,"retry","retry"],[400,"failed","failed"],[503,"retry","uncertain"],[0,"retry","uncertain"]]) {
    const result = await run([email, sms], { status });
    assert.equal(result.writes.find(w => w.p_event_id === email.event_id).p_outcome, a);
    assert.equal(result.writes.find(w => w.p_event_id === sms.event_id).p_outcome, b);
  }
  assert.equal((await run([email], { complete: false })).status, 503);
  assert.equal((await run([], { vars: { SUPABASE_SERVICE_ROLE_KEY: "" } })).status, 503);
  const modern = await run([], { vars: { SUPABASE_SERVICE_ROLE_KEY: "", SUPABASE_SECRET_KEYS: '{"default":"sb_secret_test"}' } });
  assert.equal(modern.status, 204);
  assert.equal(modern.reads[0].headers.apikey, "sb_secret_test");
  assert.equal(modern.reads[0].headers.Authorization, undefined);
});

test("the first verified session confirms creation and sign-in in a single fixed message per channel", async () => {
  const results = await run([email, sms].map(item => ({ ...item, account_created: true })));
  assert.equal(results.providers.length, 2);
  const [mail, text] = results.providers;
  const message = JSON.parse(mail.body);
  assert.equal(message.subject, "Your NAVI-VICA account is confirmed");
  assert.match(message.text, /account confirmed.*signed in for the first time at 2026-07-02 18:52 UTC/);
  assert.equal(new URLSearchParams(text.body).get("Body"), message.text);
  assert.ok(message.text.length <= 160);
  assert.doesNotMatch(message.text, /review@example.org|12025550110|event[12]|claim[12]|intruder/);
  assert.equal(mail.headers["Idempotency-Key"], "navi-sign-in-event1");
  const later = await run([{ ...email, account_created: false }, { ...sms, account_created: false }]);
  assert.equal(JSON.parse(later.providers[0].body).subject, "New sign-in to NAVI-VICA");
  assert.doesNotMatch(new URLSearchParams(later.providers[1].body).get("Body"), /confirmed|first time/);
  assert.equal((await run([email])).providers[0].body, later.providers[0].body);
});
