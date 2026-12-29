import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import test from "node:test";

const { PGlite } = createRequire(import.meta.url)("@electric-sql/pglite");

test("verified Auth sessions only, server-only access, leased delivery and bounded retries", async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create role auth_writer;
    create schema auth;
    create table auth.users(id uuid primary key, email text, phone text, email_confirmed_at timestamptz,
      phone_confirmed_at timestamptz, is_anonymous boolean, deleted_at timestamptz);
    create table auth.sessions(id uuid primary key, user_id uuid);
    create table auth.amr_claims(session_id uuid, authentication_method text);
    grant usage on schema auth to auth_writer;
    grant insert on auth.sessions to auth_writer;
  `);
  await db.exec(await readFile(new URL("../migrations/20261228000100_sign_in_alerts.sql", import.meta.url), "utf8"));
  const user = async (email, phone, anonymous = false) => {
    const id = randomUUID();
    await db.query(`insert into auth.users values ($1,'review@example.org','12025550123',
      case when $2 then now() end, case when $3 then now() end, $4, null)`, [id, email, phone, anonymous]);
    return id;
  };
  const signIn = async (id, method) => {
    const session = randomUUID();
    await db.exec("set role auth_writer");
    await db.query("insert into auth.sessions values ($1, $2)", [session, id]);
    await db.exec("reset role");
    await db.query("insert into auth.amr_claims values ($1, $2)", [session, method]);
    return session;
  };
  async function rpc(sql, params = []) {
    await db.exec("set role service_role");
    try { return (await db.query(sql, params)).rows; }
    finally { await db.exec("reset role"); }
  }
  const claim = () => rpc("select * from public.navi_claim_sign_in_alerts()");
  const finish = async (e, outcome) =>
    (await rpc("select public.navi_complete_sign_in_alert($1,$2,$3) as ok", [e.event_id, e.lease, outcome]))[0].ok;
  const existing = await user(true, false);
  await signIn(existing, "password");
  await db.exec(await readFile(new URL("../migrations/20261228000200_account_confirmations.sql", import.meta.url), "utf8"));
  for (const role of ["anon", "authenticated"]) {
    await db.exec("set role " + role);
    await assert.rejects(db.query("select * from navi_private.sign_in_alerts"), /permission denied/);
    await assert.rejects(db.query("select * from navi_private.awaiting_first_session"), /permission denied/);
    await assert.rejects(db.query("select * from navi_private.navi_claim_sign_in_alerts()"), /permission denied/);
    await assert.rejects(db.query("select * from public.navi_claim_sign_in_alerts()"), /permission denied/);
    await assert.rejects(db.query("select public.navi_complete_sign_in_alert(null,null,null)"), /permission denied/);
    await db.exec("reset role");
  }
  await assert.rejects(rpc("select * from navi_private.navi_claim_sign_in_alerts()"), /permission denied/);
  await signIn(existing, "password");
  const prior = await claim();
  assert.equal(prior.length, 2);
  assert.ok(prior.every(item => item.account_created === false));
  await db.query("delete from auth.users where id = $1", [existing]);

  const unconfirmed = await user(false, false);
  await signIn(unconfirmed, "password");
  await signIn(await user(true, false, true), "password");
  const email = await user(true, false);
  const sessionId = await signIn(email, "password");
  await db.query("delete from auth.sessions where id = $1", [sessionId]);
  await db.query("insert into auth.sessions values ($1, $2)", [sessionId, email]);
  const [event, ...extra] = await claim();
  assert.equal(extra.length, 0);
  assert.equal(event.channel, "email");
  assert.equal(event.account_created, true);
  assert.equal(event.recipient, "review@example.org");
  assert.notEqual(event.event_id, sessionId);
  assert.deepEqual(await claim(), []);
  assert.equal(await finish({ ...event, lease: randomUUID() }, "accepted"), false);
  assert.equal(await finish(event, "unrecognized"), false);
  assert.equal(await finish(event, "accepted"), true);
  assert.equal(await finish(event, "retry"), false);

  const phone = await user(false, true);
  await signIn(phone, "otp");
  const both = await user(true, true);
  await signIn(both, "otp");
  await signIn(both, "oauth");
  const batch = await claim();
  assert.deepEqual(batch.map(a => a.channel).sort(), ["email","sms","sms"]);
  assert.equal(batch.find(a => a.channel === "sms").recipient, "12025550123");
  assert.deepEqual(batch.filter(a => a.account_created).map(a => a.channel), ["sms","sms"]);
  assert.equal(batch.find(a => a.channel === "email").account_created, false);
  await finish(batch[0], "retry");
  assert.deepEqual(await claim(), []);
  for (let attempt = 2; attempt <= 3; attempt++) {
    await db.exec("update navi_private.sign_in_alerts set due_at = now() where status = 'pending'");
    const [again] = await claim();
    assert.equal(again.event_id, batch[0].event_id);
    assert.equal(again.account_created, batch[0].account_created);
    assert.notEqual(again.lease, batch[0].lease);
    assert.equal(await finish(again, "retry"), true);
  }
  await signIn(phone, "otp");
  await db.exec("update auth.users set phone_confirmed_at = null");
  await db.exec("update navi_private.sign_in_alerts set due_at = now() where status = 'sending'");
  assert.deepEqual(await claim(), []);
  const statuses = await db.query("select status from navi_private.sign_in_alerts");
  assert.deepEqual(statuses.rows.map(r => r.status).sort(), ["accepted","failed","skipped","uncertain","uncertain"]);
  await signIn(email, "password");
  await db.exec("update navi_private.sign_in_alerts set occurred_at = now() - interval '21 minutes' where status = 'pending'");
  assert.deepEqual(await claim(), []);
  assert.equal((await db.query("select * from navi_private.sign_in_alerts where status = 'expired'")).rows.length, 1);

  await signIn(email, "password");
  await db.exec("update auth.users set email = 'new@example.org', email_confirmed_at = now() + interval '1 minute'");
  assert.deepEqual(await claim(), []);
  await db.exec("update navi_private.sign_in_alerts set occurred_at = now() - interval '25 hours'");
  await claim();
  assert.equal((await db.query("select * from navi_private.sign_in_alerts")).rows.length, 0);

  // The initial verification link is separate from the first valid session.
  // Refreshes, retries and later sessions never create a second welcome notice.
  await db.query("update auth.users set email_confirmed_at = now() where id = $1", [unconfirmed]);
  assert.deepEqual(await claim(), []);
  const first = await signIn(unconfirmed, "password");
  await db.query("update auth.sessions set user_id = $1 where id = $2", [unconfirmed, first]);
  await signIn(unconfirmed, "password");
  await signIn(email, "password");
  const notices = await claim();
  assert.equal(notices.length, 3);
  assert.equal(notices.filter(n => n.account_created).length, 1);
  assert.equal(notices.find(n => n.account_created).channel, "email");
  assert.deepEqual(await claim(), []);
  const abandoned = await user(false, false);
  await db.query("delete from auth.users where id = $1", [abandoned]);
  assert.deepEqual((await db.query("select * from navi_private.awaiting_first_session")).rows, []);
  const google = await user(true, false);
  await signIn(google, "oauth");
  const [welcome] = await claim();
  assert.ok(welcome.account_created && welcome.channel === "email");
});
