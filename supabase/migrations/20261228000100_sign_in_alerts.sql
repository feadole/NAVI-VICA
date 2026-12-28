-- Only server-created Auth sessions can enqueue alerts. Never put bearer tokens,
-- email addresses, phone numbers, request headers or provider responses here.
begin;

create schema if not exists navi_private;
revoke all on schema navi_private from public, anon, authenticated, service_role;

create table navi_private.sign_in_alerts (
  event_id uuid primary key default gen_random_uuid(),
  session_id uuid not null unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  occurred_at timestamptz not null default clock_timestamp(),
  email_verified timestamptz,
  phone_verified timestamptz,
  channel text check (channel in ('email', 'sms')),
  status text not null default 'pending' check (
    status in ('pending','sending','accepted','failed','skipped','uncertain','unconfigured','expired')
  ),
  attempts integer not null default 0,
  due_at timestamptz not null default now(),
  lease uuid
);
alter table navi_private.sign_in_alerts enable row level security;
revoke all on navi_private.sign_in_alerts from public, anon, authenticated, service_role;
create index sign_in_alerts_due on navi_private.sign_in_alerts (status, due_at);
create index sign_in_alerts_time on navi_private.sign_in_alerts (occurred_at);
create index sign_in_alerts_user on navi_private.sign_in_alerts (user_id);

create function navi_private.queue_sign_in_alert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into navi_private.sign_in_alerts (session_id, user_id, email_verified, phone_verified)
  select new.id, u.id, u.email_confirmed_at, u.phone_confirmed_at
  from auth.users u
  where u.id = new.user_id and u.is_anonymous is not true and u.deleted_at is null
    and (u.email_confirmed_at is not null or u.phone_confirmed_at is not null)
  on conflict (session_id) do nothing;
  return new;
exception when others then
  -- A notification failure must not lock someone out of an assistive app.
  raise warning 'NAVI-VICA could not queue a sign-in alert';
  return new;
end;
$$;
revoke all on function navi_private.queue_sign_in_alert() from public, anon, authenticated, service_role;

create trigger navi_queue_sign_in_alert after insert on auth.sessions
for each row execute function navi_private.queue_sign_in_alert();

-- Only the server worker can call these RPCs. The caller cannot select a user
-- or provide a destination. Resolve addresses from verified Auth data at dispatch.
create function public.navi_claim_sign_in_alerts()
returns table (event_id uuid, lease uuid, occurred_at timestamptz, channel text, recipient text)
language plpgsql security definer set search_path = '' as $$
declare
  item record;
begin
  delete from navi_private.sign_in_alerts a where a.occurred_at < now() - interval '24 hours';
  update navi_private.sign_in_alerts a set status = 'expired'
    where a.status = 'pending' and a.occurred_at < now() - interval '20 minutes';
  -- A crashed worker may already have sent an SMS. Never blindly resend it.
  update navi_private.sign_in_alerts a set status = 'uncertain', lease = null
    where a.status = 'sending' and a.due_at <= now();

  for item in
    select a.*, u.email, u.phone, u.email_confirmed_at, u.phone_confirmed_at,
           u.deleted_at, u.is_anonymous,
           exists(select 1 from auth.amr_claims m
                  where m.session_id = a.session_id and m.authentication_method = 'otp') as used_otp
    from navi_private.sign_in_alerts a
    join auth.users u on u.id = a.user_id
    where a.status = 'pending' and a.due_at <= now()
    order by a.due_at, a.occurred_at
    limit 10 for update of a skip locked
  loop
    event_id := item.event_id;
    occurred_at := item.occurred_at;
    -- The app uses SMS OTP and email password, magic link or Google.
    -- Preserve the initial selection on retry, even after the session ends.
    channel := coalesce(item.channel,
      case when item.phone_verified is not null and (item.email_verified is null or item.used_otp)
           then 'sms' else 'email' end);
    recipient := case
      when channel = 'sms' and item.phone_confirmed_at = item.phone_verified then item.phone
      when channel = 'email' and item.email_confirmed_at = item.email_verified then item.email
    end;
    if item.deleted_at is not null or item.is_anonymous is true or nullif(recipient, '') is null then
      update navi_private.sign_in_alerts a set status = 'skipped' where a.event_id = item.event_id;
      continue;
    end if;
    lease := gen_random_uuid();
    update navi_private.sign_in_alerts a set status = 'sending', attempts = a.attempts + 1,
      lease = navi_claim_sign_in_alerts.lease, channel = navi_claim_sign_in_alerts.channel,
      due_at = now() + interval '5 minutes'
    where a.event_id = item.event_id;
    return next;
  end loop;
end;
$$;

create function public.navi_complete_sign_in_alert(p_event_id uuid, p_lease uuid, p_outcome text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_outcome is null or p_outcome not in ('accepted','failed','skipped','uncertain','unconfigured','retry') then
    return false;
  end if;
  update navi_private.sign_in_alerts a
  set status = case when p_outcome <> 'retry' then p_outcome
                    when a.attempts < 3 then 'pending' else 'failed' end,
      due_at = now() + make_interval(mins => a.attempts), lease = null
  where a.event_id = p_event_id and a.lease = p_lease and a.status = 'sending';
  return found;
end;
$$;

revoke all on function public.navi_claim_sign_in_alerts() from public, anon, authenticated;
revoke all on function public.navi_complete_sign_in_alert(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.navi_claim_sign_in_alerts() to service_role;
grant execute on function public.navi_complete_sign_in_alert(uuid, uuid, text) to service_role;
commit;
