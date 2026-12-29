-- Only new accounts can receive a welcome alert. Do not send to an address
-- merely supplied at registration. Wait for the first verified session.
begin;

create table navi_private.awaiting_first_session (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table navi_private.awaiting_first_session enable row level security;
revoke all on navi_private.awaiting_first_session from public, anon, authenticated, service_role;
alter table navi_private.sign_in_alerts add column account_created boolean not null default false;

create function navi_private.remember_new_account() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.is_anonymous is not true and new.deleted_at is null then
    insert into navi_private.awaiting_first_session (user_id) values (new.id)
      on conflict (user_id) do nothing;
  end if;
  return new;
exception when others then
  -- A failed marker degrades to a regular sign-in notice, without blocking Auth.
  raise warning 'NAVI-VICA could not mark a new account';
  return new;
end;
$$;
revoke all on function navi_private.remember_new_account() from public, anon, authenticated, service_role;

create trigger navi_remember_new_account after insert on auth.users
for each row execute function navi_private.remember_new_account();

-- The existing session trigger enqueues verified, non-anonymous users only.
-- DELETE serializes simultaneous first logins. Its effect rolls back with the
-- event insert. Retrying a delivery reads the same event kind and message.
create function navi_private.classify_account_alert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from navi_private.awaiting_first_session where user_id = new.user_id;
  new.account_created := found;
  return new;
end;
$$;
revoke all on function navi_private.classify_account_alert() from public, anon, authenticated, service_role;

create trigger navi_classify_account_alert before insert on navi_private.sign_in_alerts
for each row execute function navi_private.classify_account_alert();

-- Keep the existing recipient checks, leases and bounded retries in one place.
-- Only the public worker RPC can access the original claim implementation.
alter function public.navi_claim_sign_in_alerts() set schema navi_private;
revoke all on function navi_private.navi_claim_sign_in_alerts() from public, anon, authenticated, service_role;

create function public.navi_claim_sign_in_alerts()
returns table (event_id uuid, lease uuid, occurred_at timestamptz, channel text, recipient text,
               account_created boolean)
language sql volatile security definer set search_path = '' as $$
  select claim.event_id, claim.lease, claim.occurred_at, claim.channel, claim.recipient, a.account_created
  from navi_private.navi_claim_sign_in_alerts() as claim
  join navi_private.sign_in_alerts a on a.event_id = claim.event_id;
$$;
revoke all on function public.navi_claim_sign_in_alerts() from public, anon, authenticated;
grant execute on function public.navi_claim_sign_in_alerts() to service_role;
commit;
