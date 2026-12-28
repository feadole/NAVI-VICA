# NAVI-VICA

Adole Faith designed NAVI-VICA to help people read, communicate and find their way using their voice. VICA works in the browser. The optional **NAVI-BI** experience shows how the proposed flying companion could present speech, captions and vibration in different combinations. It does not control hardware.

## Try it on your phone

Open the web app in Safari or Chrome. Use a test profile while reviewing. On iPhone, use Safari’s Share menu and **Add to Home Screen** to keep VICA within reach. Install first if you intend to use a standalone window, as browser and installed storage can be separate.

1. Choose **Talk to VICA** and grant microphone access. Try “Hey”, “Hello there” or “I need help”. You can also type in the message field. **Listen** reads the instructions aloud.
2. Say “Create my account” or “Sign me in”. VICA can collect the display name and start device verification where passkeys are supported. You approve the device prompt. Say “Use email” for the password option. The mic switches off before password entry. Never dictate a password.
3. Once signed in, try “Open chat”, “Read this”, “Find a pharmacy”, “Open my care organizer” or “Open NAVI-BI”. The microphone pauses when VICA speaks and listens again after the reply. A quiet interval doesn’t require a wake word. Say “Stop listening” for privacy.
4. Choose **All tools** for captions, personalized spoken phrases, notes, a health card, symptoms, appointments, check-ins and a local check for common scam wording. **My account** lets you personalize VICA or switch accounts.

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
