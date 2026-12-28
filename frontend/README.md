# NAVI-VICA mobile 2.3

NAVI-VICA is a voice-first assistive companion for older adults and people with disabilities. VICA runs on the phone. Voice, chat, reading, walking directions and contacts are available without buying hardware. The optional NAVI-BI preview explores the communication modes of Adole Faith’s folding flying companion concept. It does not control physical hardware.

## A five-minute review

Use fictional data during testing. Open Home in a supported mobile browser over HTTPS or in the native development build.

1. Tap the cyan microphone and allow speech input. Ask “What time is it?” and then “Repeat.” After a quiet interval say “Hey VICA, open chat.” Speak a request or type it, then use **Listen** to replay a reply. Say “stop listening” to end the session. The Stop button is always available during an active session.
2. Ask “Read this” and point the rear camera at a test page. Cancel the countdown or let it scan. Try a photo or paste a paragraph in **Read text**. Pause, skip, change speed and replay. Check important words against the original. OCR can misread names, amounts or medicine labels.
3. Say “Find a pharmacy”, “Plan a walk”, then “Start at Trafalgar Square, London” or “Use my location.” Listen to the matches, say “choose one” at each prompt and preview the steps. Say “start guidance” only when ready to share live GPS with this device. Try “how far”, “pause guidance”, “replan” and “stop guidance”. For public transport try “Bus to Victoria Station, London” and confirm the handoff in Maps.
4. Say “Remind me to take vitamins at 8 AM.” VICA reads the draft back. Say “save reminder” or “cancel reminder”. Browser review saves a list entry. Notification delivery needs an installed native build, OS permission and a successful schedule.
5. In Emergency, save a test contact with a relationship. Say “Call my daughter” and check the name. Say “cancel call” during tests. “Open dialer” hands a confirmed match to the system phone app. Emergency services and location sharing use separate controls.
6. Say “Open NAVI-BI” and “list setups.” Try “choose three” for large text and phone vibration, then “try a check-in.” Change the channels individually. Say “show the model” to view the Fusion design. These are practice prompts. The hand symbols illustrate display concepts. There is no live signing, flight, paired wristband, video link or automatic caregiver alert.
7. Ask “What do you see?” or open **Detect → Start camera**. In the web preview, hold still for the first spoken description. Try “zoom in”, “describe again”, “repeat” or **Listen**. Say “keep describing” to check every few seconds and hear changes, then “pause descriptions”. “Read this” sends the current view directly to the reader on this device. “Stop camera” releases the camera. **Stop voice** silences pending narration and turns the microphone off. In an in-app browser with restricted camera or speech access, open the URL in Safari or Chrome and allow the requested permissions.
8. Switch between Mobility, Vision, Cognitive and Health to change what VICA mentions first. Positions refer to the picture. A scan can miss an object, misidentify it or describe an earlier view. Never rely on it to move, cross a street or identify a medication.

## Voice, reading and access

The native build greets the user on Home. A browser may require a tap on the speaker first. One speech recognizer handles the wake phrase, commands and replies. A final transcript submits immediately. During replies the microphone pauses, then resumes. Tapping the mic while VICA speaks interrupts the reply. While VICA waits for its name, the speech service still processes audio. Use **Stop** for privacy. Sign-in pauses the session. The voice service may use the internet.

**Settings** offers an opt-in native start after the opening greeting and an experimental screen-locked session. Start a session while unlocked. It requires on-device recognition. Android 13+ uses a foreground microphone service with a stop notification. iOS requests background audio. Interruptions and OS restrictions can end the session. Locked requests are limited to simple local questions such as time, date and a joke. Browsers pause in the background. Powered-off phones cannot listen. Walking, camera and fall checks require the foreground.

The 18 speech locales, greeting strings, common actions and sample replies come from the original web packs. Recognition and synthesis depend on installed voices. Detailed flows and many screens are in English. Regenerate the bundled data with `node scripts/voice-packs.cjs` in a full checkout.

Built-in commands and short exchanges work without an account. Open-ended chat is optional. Compatible browsers can use an already installed language model. Compatible native builds offer a verified 491 MB download of [Qwen2.5 0.5B Instruct](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF) via llama.rn. It needs a 64-bit runtime and, on iOS, compatible Metal support. Check memory and latency on the target phone. The model receives only the new question and the previous opted-in exchange. Generated answers can be wrong. They cannot execute commands.

## Accounts and links

See [account setup](docs/sign-in.md) for Google, email links, passwords and additional approved providers. Cloud login is disabled until Supabase and the provider callbacks are configured. A site can link directly to the hosted /chat, /read, /navi-bi or /account path. Use the exact trusted deployment origin. A website cannot hand VICA someone’s password or initiate a voice session by passing URL parameters.

## Build and check

Use Node.js 22.13 or later and npm. Run these commands in frontend, or in the extracted source folder.

```sh
npm ci
npm run typecheck
npm run lint
npm test
npm run preview
npm run export:native
```

The native chat dependency downloads its runtime during installation. For web-only work, use `RNLLAMA_SKIP_POSTINSTALL=1 npm ci` if the native downloads are unavailable. The browser export in dist/web and dist/vercel.json forms a separate preview. Serve it over HTTPS with unknown page paths rewritten to index.html. The service worker caches only the static shell. Voice recognition, routing and initial OCR language downloads may require connectivity.

Use a custom native build for speech recognition, OCR, lock-screen sessions, alarms and inference. Expo Go lacks the required modules. Run `npx expo run:android` with the Android SDK or `npx expo run:ios` on a Mac with Xcode. For an authorized Expo project with signing configured, use the internal build profiles.

```sh
npx eas-cli build --platform android --profile preview
npx eas-cli build --platform ios --profile preview
npx eas-cli build --platform ios --profile simulator
```

Confirm the proposed identifier `com.feadole.navivica` against the intended accounts. Source and Hermes exports contain no signing keys and cannot be installed by themselves.

## Data and limitations

- Contact details, settings, home, medicines and manual records use per-profile local storage. Records are accessible to someone using that phone profile. Authentication tokens use native SecureStore or the browser's origin storage. The last 80 chat entries stay in memory until cleared, a profile change or restart. Reader text and images stay outside the thread unless typed as messages. Device speech services may process spoken material remotely.
- Camera OCR runs with Apple Vision or Android ML Kit in native builds and Tesseract.js on the web. Test script coverage on each device. A photo used for OCR stays on the device. The one-time camera handoff expires after five seconds if the reader never opens.
- In the browser, object recognition runs on this device using [YOLOv9t](https://huggingface.co/Kalray/yolov9) and [ONNX Runtime Web](https://onnxruntime.ai/docs/get-started/with-javascript/web.html). The first use needs about 20 MB from Hugging Face and jsDelivr. The worker verifies the files before use and caches them when the browser allows. Images stay out of the cache and off the network. Detection covers 80 general categories, with a 50% score threshold for spoken results. There is no distance, hazard or clear-path detection. Browser storage can be evicted. Native camera descriptions require a separately configured service and the explicit **Send photo to describe** action.
- Web icons use inline Ionicons paths. After adding icons, run `python3 scripts/web-icons.py` with FontTools installed. The preview script embeds heading and body fonts so protected previews remain legible even when asset requests fail.
- If configured, a trusted HTTPS origin in EXPO_PUBLIC_BACKEND_URL handles confirmed scene uploads and unmatched requests when local AI is off. Check authentication, data retention and consent before enabling the server. This review ships without a cloud AI connection.
- Photon receives submitted place names and an approximate center when used. The OpenStreetMap.de walking service receives route endpoints. External map apps receive the selected destination or route. The [OpenStreetMap](https://www.openstreetmap.org/copyright) demo services are for low-volume review. Live guidance runs only with the route visible. GPS cannot guarantee safe crossings or obstacle clearance.
- Notifications depend on device settings. Alerts created by a previous profile may still fire. The family view summarizes this device. The wearable demonstration uses simulated values. Motion checks can miss a fall or raise a false alarm. The app cannot provide clinical monitoring or emergency dispatch.

Before any field pilot, test VoiceOver and TalkBack, text scaling, denial and revocation of permissions, incoming calls, battery saver, screen lock, sensor and GPS loss, camera shutdown, notification delivery, account changes and loss of connectivity on real phones. Never make a test call to emergency services.
