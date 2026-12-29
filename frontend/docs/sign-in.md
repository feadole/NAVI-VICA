# Account setup for NAVI-VICA

## First use

The first screen shows a greeting and the account form. Choose **Create account** to add a name field in place, or **Sign in** to return. The app attempts to read the greeting once when the page is visible and automatic speech is enabled. Some browsers require a tap on the speaker before audio can play. Opening the page never activates the web microphone.

Select **Chat** to type without microphone access or select **Talk to VICA** to start a voice session. **Speech off** silences automatic speech and spoken alerts across profiles in the same browser. The speaker button requests one spoken prompt. Use “text only” to stop listening and turn off automatic speech together. Say “Create my account” or “Sign me in”. Use **Create account** and **Sign in** for manual entry. A local password must have at least eight characters. Never say or type a password into chat. The microphone switches off for the password form. If voice assistance was active, it can resume on Home after successful verification. Choose **Keep voice off after sign-in** to opt out.

On compatible HTTPS sites, web passkeys use platform verification, WebAuthn and the PRF extension. The browser or device handles approval. A name or spoken phrase alone cannot unlock an account. If the browser requires a user gesture, choose **Try passkey again**. A passkey profile also needs the local encrypted records at this exact origin. A synced passkey alone cannot restore them on another device.

Use **My account → Switch account** to return to a blank sign-in form or choose **Sign out** at the end of a session. Switching clears the current conversation and pending tool requests. Switching also locks other active browser tabs using this device profile on the same web origin. Returning users unlock their own records. New accounts start separately. Where old browser records exist at this origin, **Import previous account** verifies the previous password and address or full phone number. Only unambiguous local profiles qualify. Choose a new password if the previous one was shorter than eight characters. The import leaves original storage in place and copies supported settings, contacts, care entries, reminder schedules and health history. It omits microphone and monitoring permissions, notification schedules, dose status and unverified guest records. Phone-only users can sign back in with their full number.

## Phone and password controls

Choose **Use phone** in either account form, or type or say “Sign me up with my phone”. The country selector uses the browser locale when it includes a region. A manual selection takes precedence. The picker supports names and calling codes. The app checks and formats numbers with libphonenumber-js. Pasting a complete number with + can change the region. Check the displayed international number before continuing. Format validation cannot verify ownership.

**Show** reveals a password until you choose **Hide**, switch methods, submit, leave the form or move focus away from the browser window. Use it where no one else can see your screen. The assistant does not read passwords or SMS codes. **More sign-in options** exposes alternative methods without crowding the form.

## Device accounts

Device sign-in works without a cloud service. An email address or full international phone number is a local identifier. The phone lookup uses the same internal identifier as imported phone profiles. Device accounts never send the identifier for verification and cannot deliver confirmation or security messages. Use the same installation or the same browser profile and exact web origin on the next visit. Reloading the page or restarting the app requires verifying the profile again. Private browsing, uninstalling, clearing storage, eviction of site data or loss of the device can remove access to these accounts. **There is no password recovery or cross-device sync for a device account.**

The registry uses IndexedDB in a secure browser context or SecureStore on native devices. Each account stores a random data key and name inside an encrypted envelope. A salted password derivation uses PBKDF2-HMAC-SHA256 with 600,000 iterations. The app encrypts the envelope and profile records with AES-256-GCM using independent keys and fresh nonces. Unlocked keys stay in memory. A failed read blocks profile access to prevent overwriting records with an empty state. A failed save shows an error and offers a retry before leaving.

## Google sign-in for a web-only deployment

Use this option if the deployment has no Supabase project. For a connected project, use the Supabase provider setup below. That configuration takes precedence so existing accounts keep their identities.

1. In [Google Auth Platform](https://console.cloud.google.com/auth/clients), set up the app branding and audience. Create an OAuth client of type **Web application**. If the project is in testing, allow the intended testers. Follow the [Google Identity Services setup](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid).
2. In **Authorized JavaScript origins**, add the exact HTTPS origin of the trusted site, such as `https://your-preview.example`. Include the port for local development. Omit paths, wildcards and trailing slashes. Different deployment URLs need separate entries. For Vercel, use the stable review branch alias and restrict who can update that branch.
3. In the Preview environment, scope `EXPO_PUBLIC_GOOGLE_CLIENT_ID` to that branch and set it to the public ID ending in `.apps.googleusercontent.com`. Redeploy. For local testing, use the same variable in `frontend/.env.local` and restart the bundler. Never put a client secret in the web build.
4. Use **Continue with Google** on the account screen, or say or type “Sign in with Google”. The browser may require the Google button instead of One Tap. Choose and approve the account in Google's interface. Voice commands cannot approve the prompt. The button appears only with a configured client.

This mode loads Google's sign-in script and verifies the returned identity token using Google's public keys, the client ID, issuer, expiration, issue time, verified email and a fresh nonce for the current attempt. The app keeps the session in memory and discards the token. Sign in again after a reload. Google may retain its own browser session. **Switch account** locks the VICA profile.

Google profiles use separate local app storage keyed by Google's subject ID. They do not inherit device-account encryption, share data across devices, unlock matching email profiles, authorize server access or trigger the Supabase notification worker. Avoid storing sensitive records on a shared browser. For protected server resources, verify credentials server-side with the connected identity provider.

Google Maps links work independently of Google sign-in.

## Connect an existing project

The web and native clients can use Supabase Auth. When configured, the app offers connected sign-in and a separate device account option. An existing connected session can be restored. Contacts, medicines, settings and readings remain local even for connected accounts. A verified identity does not transfer records between devices or merge local accounts. Cloud account profile records use ordinary app storage and do not use the device account password encryption.


1. Set these client variables in frontend/.env.local or the build service. Replace the example values with the intended project’s public settings. Never place a service-role key, a secret key or an OAuth client secret in Expo configuration.

   ```dotenv
   EXPO_PUBLIC_SUPABASE_URL=https://PROJECT_REF.supabase.co
   EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_REPLACE_ME
   EXPO_PUBLIC_AUTH_PROVIDERS=google
   EXPO_PUBLIC_PHONE_AUTH=sms
   ```

   A legacy Supabase anon key can use EXPO_PUBLIC_SUPABASE_ANON_KEY instead. Leave both key variables empty to disable cloud sign-in. Use a blank EXPO_PUBLIC_AUTH_PROVIDERS for email only. Other supported provider names are apple, github and azure. Add only names enabled for this Supabase project.

2. In [Google Cloud](https://console.cloud.google.com/auth/clients), configure a web OAuth client with the exact callback shown by the [Supabase Google provider](https://supabase.com/docs/guides/auth/social-sign-in/auth-google), usually `https://PROJECT_REF.supabase.co/auth/v1/callback`. Keep the OAuth client ID and secret in Supabase’s Google provider settings. Request only basic identity scopes. Use registered test users for Google apps in testing.
3. In [Supabase redirect settings](https://supabase.com/docs/guides/auth/redirect-urls), allow `navi-vica:///account` for native builds and the exact trusted HTTPS origin plus `/account` for each browser deployment. Register the review and production addresses separately. The SDK can append a temporary `sb_flow_id` query parameter to identify a specific PKCE exchange. Avoid broad wildcard hosts.
4. Enable email sign-up and confirmation. For a password-free return visit, existing users can request a one-time sign-in link. Open the link in the app or browser that initiated the request. Confirming an email elsewhere may require returning to the original device and signing in manually.
5. For [SMS verification](https://supabase.com/docs/guides/auth/phone-login), enable the Supabase phone provider, require verification and configure an SMS sender, rate limits and regional delivery restrictions. Set `EXPO_PUBLIC_PHONE_AUTH=sms` only after a test phone works. Account creation sends the name and international number. Sign-in sets `shouldCreateUser` to false. Both use a private one-time code field. The device-only phone option stays available on the web when SMS is disabled. Supabase controls abuse limits. Configure anti-abuse controls before exposing this to public traffic.
6. For account confirmation and subsequent sign-in notifications, [deploy both migrations and the scheduled worker](../../supabase/README.md) on a dedicated project. Set up verified email and SMS senders there. The first verified session for a new account combines the account confirmation and sign-in alert. Later sessions get a sign-in alert. A verification link or one-time code is a separate authentication step. Test delivery, wrong codes, rate limits and failure recovery with authorized test accounts. The connected app never has delivery secrets or the ability to specify arbitrary alert recipients.
7. Rebuild the native app and browser export after changing variables. Use a device build with the registered scheme for return links. Test account switching, cancellation, expired links, loss of connectivity, app restart and local sign-out. Do not test with personal medical information.

## Security and access

The app opens Google through the system browser or a browser redirect. A compatible website can link to the hosted app’s `/account` page, and the app handles its own sign-in there. Never request another website’s password or redirect a login to an arbitrary caller-provided URL. See [Google OAuth policy](https://developers.google.com/identity/protocols/oauth2/policies) and [Expo browser authentication](https://docs.expo.dev/versions/latest/sdk/webbrowser/).

The client uses [PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow) with SHA-256 and accepts a single authorization code on the expected return route. Implicit tokens in untrusted links are rejected. Native sessions use [Expo SecureStore](https://docs.expo.dev/versions/latest/sdk/securestore/), with large authentication records stored in smaller blocks. Browser sessions use Supabase’s storage on the app’s origin. Sign out on shared devices. Local profile records are separate from tokens and are not a secure medical vault. Existing device notifications may remain scheduled when a profile changes. New notifications do not show a medicine name on the lock screen.

The app offers provider sign-in only with configured project credentials. Local automated tests exercise callback parsing, interrupted writes, profile isolation and voice confirmation. Live authentication requires the account owner’s provider setup and a registered device or browser origin.
