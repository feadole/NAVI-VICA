# Account setup for NAVI-VICA

The mobile client uses the same Supabase account service described in the repository’s web/SETUP.md. Existing local-only website accounts remain on their original device. A user can continue as a guest without any sign-in service. The app stores guest and signed-in profiles separately on each device. Signing in on another phone does not transfer local history, contacts, medicines or readings.

## Connect an existing project

1. Set these client variables in frontend/.env.local or the build service. Replace the example values with the intended project’s public settings. Never place a service-role key, a secret key or an OAuth client secret in Expo configuration.

   ```dotenv
   EXPO_PUBLIC_SUPABASE_URL=https://PROJECT_REF.supabase.co
   EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_REPLACE_ME
   EXPO_PUBLIC_AUTH_PROVIDERS=google
   ```

   A legacy Supabase anon key can use EXPO_PUBLIC_SUPABASE_ANON_KEY instead. Leave both key variables empty to disable cloud sign-in. Use a blank EXPO_PUBLIC_AUTH_PROVIDERS for email only. Other supported provider names are apple, github and azure. Add only names enabled for this Supabase project.

2. In [Google Cloud](https://console.cloud.google.com/auth/clients), configure a web OAuth client with the exact callback shown by the [Supabase Google provider](https://supabase.com/docs/guides/auth/social-sign-in/auth-google), usually `https://PROJECT_REF.supabase.co/auth/v1/callback`. Keep the OAuth client ID and secret in Supabase’s Google provider settings. Request only basic identity scopes. Use registered test users for Google apps in testing.
3. In [Supabase redirect settings](https://supabase.com/docs/guides/auth/redirect-urls), allow `navi-vica:///account` for native builds and the exact trusted HTTPS origin plus `/account` for each browser deployment. Keep the mobile preview separate from the production website. The SDK can append a temporary `sb_flow_id` query parameter to identify a specific PKCE exchange. Avoid broad wildcard hosts.
4. Enable email sign-up and confirmation. For a password-free return visit, existing users can request a one-time sign-in link. Open the link in the app or browser that initiated the request. Confirming an email elsewhere may require returning to the original device and signing in manually.
5. Rebuild the native app and browser export after changing variables. Use a device build with the registered scheme for return links. Test account switching, cancellation, expired links, loss of connectivity, app restart and local sign-out. Do not test with personal medical information.

## Security and access

The app opens Google through the system browser or a browser redirect. A compatible website can link to the hosted app’s `/account` page, and the app handles its own sign-in there. Never request another website’s password or redirect a login to an arbitrary caller-provided URL. See [Google OAuth policy](https://developers.google.com/identity/protocols/oauth2/policies) and [Expo browser authentication](https://docs.expo.dev/versions/latest/sdk/webbrowser/).

The client uses [PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow) with SHA-256 and accepts a single authorization code on the expected return route. Implicit tokens in untrusted links are rejected. Native sessions use [Expo SecureStore](https://docs.expo.dev/versions/latest/sdk/securestore/), with large authentication records stored in smaller blocks. Browser sessions use Supabase’s storage on the app’s origin. Sign out on shared devices. Local profile records are separate from tokens and are not a secure medical vault. Existing device notifications may remain scheduled when a profile changes. New notifications do not show a medicine name on the lock screen.

The app offers provider sign-in only with configured project credentials. Local automated tests exercise callback parsing, interrupted writes, profile isolation and voice confirmation. Live authentication requires the account owner’s provider setup and a registered device or browser origin.
