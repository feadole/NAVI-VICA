# NAVI-VICA

NAVI-VICA is an assistive web app for Deaf and hard-of-hearing people, people with disabilities, older adults and anyone managing a health condition. Use text, speech, captions and visual cues in a browser to communicate, read, get directions and manage daily care. **NAVI-BI** is an optional drone accessory. VICA keeps one set of tools, whether or not an accessory is attached. See [camera input and display compatibility](frontend/docs/accessory.md).

## Try it on your phone

Open the web app in Safari or Chrome. Use a test profile while reviewing. On iPhone, use Safari’s Share menu and **Add to Home Screen** to keep VICA within reach. Install first if you intend to use a standalone window, as browser and installed storage can be separate.

1. VICA greets you on the same screen as the sign-in form. If your browser blocks automatic speech, tap the speaker beside the greeting. Choose **Chat** to type, or **Talk to VICA** and grant microphone access. Try “Hey”, “Hello there” or “I need help”. Select **Speech off** before signing in to silence automatic replies, button names and spoken alerts.
2. Type or say “Create my account” or “Sign me in”. VICA can collect the display name and start device verification where passkeys are supported. You approve the device prompt. Choose or type “Use email” for the password option. The mic switches off before password entry. Never dictate a password.
3. Once signed in, try “Open chat”, “Read this”, “Find the nearest pharmacy”, “Detect something”, “Open my care organizer” or “Open NAVI-BI”. The microphone pauses when VICA speaks and listens again after the reply. A quiet interval doesn’t require a wake word. Say “Stop listening” for privacy.
4. Home keeps four shortcuts visible, including **Navigate** and **Emergency**. Choose **All tools** for **My health**, **Care organizer**, and other tools grouped by task. Expand one section to see the actions inside. **My account** lets you personalize VICA or switch accounts.

## Sign in

Sign in directly or select **Create account** to add your name on this screen. Enter an email address or choose **Use phone**. Search by country or calling code, or paste a number starting with +. Check the formatted number. Use **Show** or **Hide** to check a password privately. **More sign-in options** includes available alternatives. You can also ask VICA for phone or Google sign-in. VICA turns off the microphone before private entry.

Device profiles use an email address or phone number as a local identifier. No messages are sent. Connected Google, email and SMS authentication need a [configured Supabase project](frontend/docs/sign-in.md). For [server-side delivery](supabase/README.md), configure the verified email and SMS senders and schedule the alert worker. After verification, the first session confirms account creation and sign-in in one notice. Later sign-ins get a security notice.

## Nearby places and objects

- Say or type “Find the nearest pharmacy”. With location permission, VICA uses a recent location fix to compare up to five mapped pharmacies within 5 km. Photon receives a rounded start location. The walking service receives route coordinates. You can enter a start address if GPS is unavailable. The suggested walk includes an estimated duration and distance. Opening hours are unverified.
- Try “Other pharmacies” or “First step” before leaving. Say “Take me there” for live guidance and “Stop guidance” to finish. A route preview does not start continuous tracking.
- While stationary, say “Detect something” or “Detect a chair”. Allow camera access, hold the camera steady and wait for the local detector. VICA describes objects that match across two frames, with left, center and right relative to the camera. Try “Keep describing”, “Scan again”, “All objects” or “Stop camera”. The camera cannot establish a safe direction to travel.

## Choose how to communicate

- **Speech off** keeps automatic audio off across sign-in, refreshes and account changes in this browser when local storage is available. You can dictate requests and read the answers. Type “text only” to stop command listening and silence automatic speech together. “Speech on” restores speech without starting the microphone. Screen readers have their own settings.
- Select **Live captions** on Home. **Start live captions** uses speech recognition with microphone permission. Ask the speaker first. Recognition may use an online service and can miss or misinterpret words. Captions do not operate the app.
- Change the language above **Start live captions** to request a different recognition language and voice for messages. Search by name or regional code. Device support varies. This setting does not translate speech or change VICA’s command language.
- Type a message and choose **Show message** to display large text without sound. **Speak** plays it aloud on request. **Emergency → Show a help message** offers a written way to ask someone nearby for help. Showing a message sends nothing.
- **Read text → View large text** enlarges a passage. **Settings** includes text size, voice speed, button feedback and vibration. Choose **Care organizer** for appointments, notes, symptoms and the health card, or **My health** for manually entered readings.

## What stays on the device

A device account needs the same browser storage and exact web address each time. Clearing site data can remove access. There is no email recovery for local accounts. Google and connected email accounts require a [configured sign-in provider](frontend/docs/sign-in.md).

The web app now uses one sign-in and one set of tools. Earlier bookmarks under `/classic/` redirect to the main app. On the original address, the same browser can offer **Import previous account** for eligible password-protected local profiles. Verification precedes import. The app copies supported records and leaves the originals in place. A separate review URL cannot read those records. The replaced web client remains in Git history.

## Accessibility and safety

- Browsers may send speech to a recognition service. Keep the page in front and the screen awake. If listening is unavailable, try the full browser, keyboard dictation or typing.
- The camera can miss hazards. Distances require consistent readings from a supported sensor. Steps require a measured step length. Directions use map providers and GPS and cannot establish that a path is clear. Keep using your mobility aids.
- Check-ins require an open foreground session. No one is contacted automatically. Browser reminders and appointments are saved entries. They do not guarantee an alarm. Vibration depends on the device and browser.
- See the [review guide](frontend/README.md) for testing, permissions, speech locales, optional native modules and data handling.

## Build the web app

Use Node.js 22.13 or later. Run these commands from the repository root.

```sh
RNLLAMA_SKIP_POSTINSTALL=1 npm ci --prefix frontend
npm --prefix frontend run typecheck
npm --prefix frontend run lint
npm --prefix frontend test
node --test tests/*.test.mjs
npm --prefix frontend run preview
```

[Vercel](vercel.json) serves `frontend/dist/web` over HTTPS. The installable web app caches static files for repeat visits. Speech recognition, map requests and initial model downloads may need an internet connection. The [optional FastAPI backend](backend/) is separate from this deployment.
