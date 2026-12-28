# NAVI-VICA

Adole Faith’s voice-first assistive companion brings conversation, reading and navigation together. The phone works independently. NAVI-BI is a companion concept with six communication setups you can try in the mobile app.

## Start with your own profile

Choose **Create account** on your first visit. Use a unique password and a test address for review. Tap **Listen** to hear instructions. VICA keeps the microphone off during sign-in. A link to a private screen opens sign-in first.

From Home, open **My account** to personalize VICA or **Switch account** to let someone else sign in. The spoken command “Switch account” opens the account controls and pauses the microphone. Each person unlocks their own profile.

| Review entry | Source | What you can try |
| --- | --- | --- |
| `/` | [Mobile app](frontend/README.md) | Voice and text in one conversation, reading a page aloud, scene descriptions, walking routes, reminders, emergency contacts and NAVI-BI |
| `/classic/index.html` | [Original web app](web/) | Email or phone sign-in, a language selector, AAC, appointments, health card, notes, care settings and the original web tools |
| Optional server | [Backend](backend/) | FastAPI endpoints for cloud processing when configured |

The two clients have separate account stores. Choose **Use the original web app** at mobile sign-in for the original tools. Existing web passwords work only where the corresponding record is available. The preview has its own address. It cannot see another deployment’s device records. Legacy accounts created with only a spoken name remain stored but require an ownership check before they can be migrated. A spoken name cannot unlock private records.

## Privacy and assistive limits

- Mobile device accounts encrypt their profiles on the device. Keep your password safe. Device accounts have no recovery email or cross-device sync. The original web client hashes passwords and keeps records in ordinary browser storage. Use fictional information for review.
- [Mobile Google and email sign-in](frontend/docs/sign-in.md) and [original web cloud setup](web/SETUP.md) require a configured Supabase project. Provider credentials and service keys do not belong in this repository.
- Tap the microphone to start speaking. Use the stop control to end a session. Speech services can require internet and process audio outside the phone. A powered-off phone cannot respond. Background operation depends on the native build and operating system.
- The camera can miss hazards. Scene descriptions use repeated detections. Walking directions use map data and GPS. Neither establishes safe passage. The mobile **Distance** view needs supported depth hardware and recent reliable samples. Step equivalents require the person’s measured step length. See [the review guide](frontend/README.md) for details.
- Browser support for vibration, alerts, location and speech varies. Native functionality must be checked on real devices before field use.

## Run and review

Use Node.js 22.13 or newer. From the repository root, run the following for a browser review.

```sh
RNLLAMA_SKIP_POSTINSTALL=1 npm ci --prefix frontend
npm --prefix frontend run typecheck
npm --prefix frontend run lint
npm --prefix frontend test
npm --prefix frontend run preview
node --test tests/*.test.mjs
```

[The Vercel configuration](vercel.json) builds the mobile client and copies only the original web client’s runtime assets under `classic/`. Preview builds serve `frontend/dist/web`. Direct navigation routes use the mobile sign-in gate. Both clients keep separate offline caches. For a standalone Classic build, serve `web/` at a secure origin. Use the [native instructions](frontend/README.md) for iOS and Android and install native dependencies without the web-only skip flag.

## Backend (`backend/`)

FastAPI + MongoDB. Endpoints under `/api`:
- `POST /api/analyze-scene` — server-side YOLOv9 detection + Gemini scene description (accepts `confidence` threshold, `user_profile`)
- `POST /api/process-voice` — Gemini-powered chat/voice replies (replies in the user's language)
- `POST/GET/DELETE /api/reminders`, `PUT /api/reminders/{id}/toggle` — medication reminders
- `GET/PUT /api/settings` — user settings
- `GET /api/health` — health check

Run:
```bash
cd backend
cp .env.example .env        # fill in GEMINI_API_KEY (and MONGO_URL if not local)
pip install -r requirements.txt
uvicorn server:app --reload
```
YOLOv9 weights (`yolov9c.pt`) download automatically on first scene analysis.
