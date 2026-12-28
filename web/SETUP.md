# Original NAVI-VICA web accounts

In a combined build, choose **Use the original web app** or open `/classic/index.html`. This client requires a password before opening any tools. It has its own account store, separate from [mobile sign-in](../frontend/docs/sign-in.md). Sign in or create a device account here without a cloud connection. Switch accounts or sign out using **My account**. Use the same device, browser and exact web origin to return.

The steps below are optional. They configure cloud accounts and syncing for the original web app.
## 1. Create the project

1. Go to **supabase.com** → *Start your project* → sign in with GitHub.
2. **New project**. Pick a name (`navi-vica`), a strong database password, and the
   region closest to your users. Wait about two minutes for it to build.

## 2. Create the table

Open **SQL Editor** → *New query*, paste all of this, and press **Run**:

```sql
create table if not exists public.profiles (
  id          uuid primary key references auth.users on delete cascade,
  name        text,
  phone       text,
  conditions  jsonb default '[]'::jsonb,
  details     jsonb default '{}'::jsonb,
  emergency   jsonb default '{}'::jsonb,
  data        jsonb default '{}'::jsonb,
  updated_at  timestamptz default now()
);

alter table public.profiles enable row level security;

create policy "read own profile"   on public.profiles
  for select using (auth.uid() = id);
create policy "insert own profile" on public.profiles
  for insert with check (auth.uid() = id);
create policy "update own profile" on public.profiles
  for update using (auth.uid() = id);
```

Row Level Security means each person can only ever read or write **their own row**,
even though the anon key is public. This is the standard, safe Supabase pattern.

## 3. Copy your keys into the app

In Supabase: **Project Settings → API**. Copy *Project URL* and the *anon public* key.

Open `config.js` in the app folder and fill it in:

```js
window.VICA_CONFIG = {
  SUPABASE_URL: "https://YOURPROJECT.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOi...",
  SITE_URL: "https://YOUR_DOMAIN/classic/index.html"
};
```

`SITE_URL` is where the password-reset email sends people back to. Use your real
Vercel address.

## 4. Set the redirect URL

Supabase → **Authentication → URL Configuration**.
Set *Site URL* to your Vercel address and add it under *Redirect URLs* too.
Without this, reset links will bounce.

## 5. Confirm sign-in and recovery

Enable email confirmation and configure the allowed return address for this deployment. A user waiting for confirmation returns to sign-in. Use the provider’s configured phone authentication only when available. Ensure that each confirmation and recovery link returns to the original client, including the `/classic/index.html` path for the combined deployment.

## 6. Check a review deployment

1. Use test accounts. Sign out, reload, and confirm the screen contains no account names or records. A previous remembered session must not start listening.
2. Sign in, enter a note, set up a reminder and change a preference. Switch to a different account. Confirm that none of the first person’s data appears. Returning to the first profile should restore its own settings.
3. Test password changes, recovery, simultaneous tabs and loss of connectivity. Online cloud sign-in requires valid provider credentials. A cached password may work offline for a previously used profile. An online rejection must never unlock the cached profile.

## Privacy

The original web client hashes device passwords and security answers. Its profile and care records use ordinary local storage. A transfer code can contain personal details and authentication data. Treat it as sensitive. Automatic access by a spoken name has been retired. Records from those earlier profiles remain on the device.

Camera recognition runs locally. Voice recognition may send audio to the browser’s speech provider. Map providers receive route searches and locations. If configured, cloud sync sends selected account details and changes to Supabase. An optional backend can receive chat requests. Use fictional test data until the configuration and access policies have been reviewed.
