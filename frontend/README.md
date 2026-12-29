# NAVI-VICA web 2.10

NAVI-VICA is an assistive web app for people with disabilities, Deaf and hard-of-hearing people, older adults and people living with health conditions. Type, use captions, show a written message, speak or combine these options. Reading, walking directions and daily care work without extra hardware. NAVI-BI is a drone accessory. The app can use an external camera exposed by the browser and send fixed signals to a compatible display. No flight controls are available. See [accessory requirements](docs/accessory.md).

## Review with sound off

VICA tries to speak the welcome on opening. Use **Speech off** or open **Chat** and enter “text only”. Reload the page to check that the browser remembers your choice. Create a profile using the on-screen prompts. Confirm that no microphone is requested and no automatic speech plays. On Home, open **Live captions** and type a message. **Show message** opens it in large text with the microphone off. **Speak** is optional. **Start live captions** needs permission to listen to a consenting speaker. Check written warnings, directions, medication status, and **Emergency → Show a help message**. Select **Read text → View large text** to review text without audio. **All tools** has direct links to **My health** and **Care organizer**. **Personalize** can pin either to Home. **Navigate**, **Detect** and **Emergency** always stay on Home.

The browser remembers automatic speech separately from private profile records. **Speech off** suppresses spoken alerts and button names too. It leaves screen-reader output to the operating system. Explicit playback remains available. Keep the screen in view for alerts. **Text only** also stops the assistant microphone. Use the separate stop control to end a live caption session.

Open the language button in **Live captions**. Search for a language by name or locale such as `en-GB` or `yo-NG`. Select **Use VICA’s language** to follow the assistant setting again. The separate communication preference requests the chosen language for caption recognition and spoken messages on this profile. It does not translate text. Support varies by device and online speech service. Use **Saved phrases** for one-tap communication.

## Review with speech on

Use fictional data and a full browser over HTTPS. Check that the greeting, email and password fields appear together. **Create account** adds a name field in place. **Use phone** shows the country selector. Tap the speaker if the browser blocks audio. Choose **Speech on**, then tap **Talk to VICA** once, grant access and say “Hello there”. Ask “Create an account” or type it. Confirm the name and approve the passkey prompt if supported. Say “Use email” for a password-based profile. VICA confirms the address and pauses listening before password entry. Use the speaker button for help. Sign back in at the same address using the same browser storage.

Use **My account → Personalize VICA** to change the greeting and first shortcut. Use **Accessibility settings** to set button announcements, vibration and speech. Say “Switch account” or open **My account**, then tap **Switch account** to lock the current profile. Each person verifies their own identity.

1. Start **Talk to VICA** if the microphone is off. Ask “What time is it?” and then “Repeat.” After a quiet interval say “Open chat.” Speak or type a request. Use **Listen** to replay a reply. Say “Stop listening” or press **Stop** to end the session.
2. Ask “Read this” and point the rear camera at a test page. Cancel the countdown or let it scan. Try a photo or paste a paragraph in **Read text**. Pause, skip, change speed and replay. Check important words against the original. OCR can misread names, amounts or medicine labels.
3. Say “Find a pharmacy”, “Plan a walk”, then “Start at Trafalgar Square, London” or “Use my location.” Listen to the matches, say “choose one” at each prompt and preview the steps. Say “start guidance” only when ready to share live GPS with this device. Try “how far”, “pause guidance”, “replan” and “stop guidance”. For public transport try “Bus to Victoria Station, London” and confirm the handoff in Maps.
4. Say “Remind me to take vitamins at 8 AM.” VICA reads the draft back. Say “save reminder” or “cancel reminder”. Browser review saves a list entry. Notification delivery needs an installed native build, OS permission and a successful schedule.
5. In Emergency, save a test contact with a relationship. Say “Call my daughter” and check the name. Say “cancel call” during tests. “Open dialer” hands a confirmed match to the system phone app. Emergency services and location sharing use separate controls.
6. Say “Open NAVI-BI.” Use **Camera input** to select a compatible camera or **Connect display** for the proposed Bluetooth display profile. Pairing requires an explicit browser action and compatible hardware. With a matching display, use **Test display**, then opt in to **Share activity signals** if desired. Choose **Use VICA** to continue on Home. Display previews and their six presets run on the phone only. They do not operate hardware or translate sign language.
7. Ask “What do you see?” or open **Detect → Start camera**. Hold still for the first spoken description. Try “zoom in”, “describe again”, “repeat” or **Listen**. Say “keep describing” to check every few seconds and hear changes, then “pause descriptions”. “Read this” sends the current view directly to the reader on this device. “Stop camera” releases the camera. **Stop voice** silences pending narration and turns the microphone off. In an in-app browser with restricted camera or speech access, open the URL in Safari or Chrome and allow the requested permissions.
8. Switch between Mobility, Vision, Cognitive and Health to change what VICA mentions first. Positions refer to the picture. A scan can miss an object, misidentify it or describe an earlier view. Never rely on it to move, cross a street or identify a medication.

9. Open **Distance** or ask “How far is this?” while stationary. On an iPhone this requires the native build and rear LiDAR. A compatible AR browser asks for a tap to start. Denying depth access or using an unsupported device must leave no distance displayed. Say “My step length is” followed by your measured number of centimeters. “Use meters only” clears the value.
10. In **Settings**, open **Voice and buttons** for **Announce buttons** or **Vibration and alerts** for **Test vibration** and **Strong jolt alerts**. Do not stage a collision or fall. Simulate motion during testing. The browser may not support vibration. VICA has separate spoken warnings.

11. Say “Open my care organizer”, “Add a note buy tea”, “Log a symptom sore throat”, or “Add appointment for dentist tomorrow at 3 PM”. Check the results. A saved appointment does not contact the provider or schedule an alert. The care summary excludes personal notes. Review before sharing.
12. Say “Open communication”. Start live captions or type and speak a custom phrase. Try “Check on me in five minutes” and “I’m OK”. Check-ins are local reminders. Keep VICA open. **Safety** can check for some common scam warning signs in English. A negative result cannot establish that a message is genuine.

## Try the new voice, directions and services

1. Play **Hear a sample** in **Settings → Voice and buttons**. Try “Hey Vee-ka” and “Hey Vai-ka”. The default English voice has 15 pre-generated prompts saved under `public/voice`. Custom voices and dynamic replies use available speech synthesis. Check that displayed messages keep the spelling VICA and recorded replies stop when you interrupt them. Speech recognition depends on browser permissions, connectivity and language support.
2. Ask “Find the nearest pharmacy on Google Maps” to review a Google place search or “Navigate to Central Station with Google Maps” to review a route. Try “Cancel”, then repeat and use “Confirm map”. Google chooses the current origin if no start was supplied. A selected walking route can share its reviewed endpoints. Google may plan a different route. The built-in walking comparison still uses OpenStreetMap services.
3. Choose **All tools → Rides and food** or say “Book a ride” and provide a destination. **Check addresses** submits typed places to Photon. Try “Choose one”, “Edit details” and “Discard draft”. Only a named handoff opens a provider. Review the final pickup, destination, fare and payment in Uber.
4. Type “Order food”, then a dish. Switch providers if needed. A food search can share your query with DoorDash, Uber Eats or Google Maps. Confirm the actual order with the provider. Test without making a purchase.
5. For [emergency call testing](docs/emergency-calls.md) use “I need an ambulance” then “Cancel call”. Check both signed-out chat and signed-in voice requests. Use a simulated dialer for confirmation tests. Never call a live emergency number to test the app.

## Getting around by voice

Pressing a control speaks its label by default. You can say “turn off button announcements”. On native devices, VoiceOver or TalkBack takes over the control labels when enabled. The microphone pauses for synthesized speech. Button feedback stays out of chat. The app can’t hear a command while speaking. Use the central button to interrupt and talk. Foreground stop and pause controls for the active tool continue to work after a quiet interval.

Open **Navigate** and enter a destination or expand **Quick places**. Open **Map options** to choose a provider. If location access fails, enter your starting address. If an online search fails, check the handoff details before opening the destination in a map app.

For a single request, ask “Find the nearest pharmacy”. VICA requests a recent location once, searches within 5 km and compares up to five mapped walks by estimated walking time. Unreachable results are excluded. Results depend on local coverage and routing. A five-minute walk is never guaranteed. The map can’t confirm the entrance, accessibility or opening hours. Use “Other pharmacies” for alternatives. With location denied or uncertain, specify a start by voice or keyboard. For a manual search, ask “Find a pharmacy”, “Plan a walk” and “Use my location”. Choose a result.

Say “Take me there” or “Let’s go together” after reviewing the route. Ask “How far to the next turn?” or say “Repeat directions”, “Pause guidance”, “Resume guidance”, “Replan” or “Stop guidance”. A turn, a lost GPS fix and arrival have distinct feedback. If location is too uncertain, the route overlaps, or the phone is moving away from the destination, VICA asks you to check your position. The app releases location tracking when you leave the walk. Map instructions cannot identify obstacles or confirm safe crossings.

## Distance and motion

“Detect something” opens **Look around** and starts a scan with camera permission. Use “Detect a chair” or “Detect my phone” to look for an object from the [supported categories](lib/sceneLabels.js). The local detector checks two frames and describes image positions. Hold still and pan slowly between scans. Use “Keep describing” for changes, “All objects” to clear a target and “Stop camera” to release the camera. The model can miss obstacles and cannot establish which way to walk. The first web scan needs an internet connection to download the model and runtime.

**Distance** uses a separate sensor view. It reports the surface under the center marker, measured from the phone. The app never assigns a distance to an object based on its class, apparent size, GPS or a chat prediction. Three recent, consistent depth samples are required. The sample area is 5 by 5 pixels. Unsupported, missing, mixed, stale and out-of-range data clear the reading. The acceptance range of 0.25 to 5 meters is a software filter, not an accuracy guarantee.

The optional step comparison divides the measured camera distance by the user's entered step length, rounded to the nearest half step. It describes a length, never a direction to move. A close surface at one meter or less triggers a warning. A single point can miss stairs, drop-offs, glass, low and overhead obstacles. Keep using established mobility aids. Verify any readings in a controlled stationary test with a sighted assistant before field evaluation.

The native iOS module uses [ARKit scene depth](https://developer.apple.com/documentation/arkit/arframe/scenedepth) and rejects low-confidence pixels at the center. Safari does not expose this ARKit session. On compatible browsers, [WebXR depth sensing](https://www.w3.org/TR/webxr-depth-sensing-1/) requires CPU depth access, immersive AR and a screen overlay. AR depth can be software-derived. WebXR does not expose a confidence mask. This project has no native Android depth module.

The strong jolt alert checks for rapid changes in phone acceleration only while the app is in use, with a five-second cooldown. Alerts are opt-in. A missed impact or false alarm is possible. No contacts or emergency services are notified. Vibration on iOS needs the installed native build and supported hardware.

## Voice, reading and access

On the web, choose **Talk to VICA** to start a session. The microphone pauses while VICA speaks, then resumes. Tap the microphone to interrupt the reply. No wake word is required while listening in the foreground. Partial speech cannot authorize sign-in, save a note or complete an action. If recognition cuts off after a greeting or request for help, VICA can still acknowledge it. The browser’s speech service may require a network connection. Selecting **Live captions** switches away from command listening. Caption text stays out of chat and clears on leaving.

**Settings** offers an opt-in native start after the opening greeting and an experimental screen-locked session. Start a session while unlocked. It requires on-device recognition. Android 13+ uses a foreground microphone service with a stop notification. iOS requests background audio. Interruptions and OS restrictions can end the session. Locked requests are limited to simple local questions such as time, date and a joke. Browsers pause in the background. Powered-off phones cannot listen. Walking, camera and fall checks require the foreground.

The 18 speech locales, greeting strings, common actions and sample replies come from the original web packs. Recognition and synthesis depend on installed voices. Detailed flows and many screens are in English. Regenerate the bundled data with `node scripts/voice-packs.cjs` in a full checkout.

Built-in commands and short exchanges work after sign-in without a cloud connection. Open-ended chat is optional. Compatible browsers can use an already installed language model. Compatible native builds offer a verified 491 MB download of [Qwen2.5 0.5B Instruct](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF) via llama.rn. It needs a 64-bit runtime and, on iOS, compatible Metal support. Check memory and latency on the target phone. The model receives only the new question and the previous opted-in exchange. Generated answers can be wrong. They cannot execute commands.

## Accounts and links

Every tool requires an unlocked account. In an unconfigured build, create a device account. Keep the password safe. There is no email reset for these accounts. Return to the same installation or the same browser and exact web address. Clearing site or app data can remove all local records. The address identifies the profile locally and is not verified. Each new preview domain has separate storage.

See [account setup](docs/sign-in.md) for Google, email links, passwords and additional approved providers. Browser-only Google sign-in needs an authorized Google Web client. Connected cloud accounts need a Supabase project and approved provider callbacks. A site can link directly to the hosted /chat, /read, /navi-bi or /account path. Signed-out visits open sign-in first. Use the exact trusted deployment origin. A website cannot hand VICA someone’s password or initiate a voice session by passing URL parameters.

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

The native chat dependency downloads its runtime during installation. For web-only work, use `RNLLAMA_SKIP_POSTINSTALL=1 npm ci` if the native downloads are unavailable. The browser export includes dist/web and dist/vercel.json. Serve it over HTTPS with unknown page paths rewritten to index.html. The service worker caches only the static shell. Voice recognition, routing and initial OCR language downloads may require connectivity.

Use a custom native build for speech recognition, OCR, lock-screen sessions, alarms and inference. Expo Go lacks the required modules. Run `npx expo run:android` with the Android SDK or `npx expo run:ios` on a Mac with Xcode. For an authorized Expo project with signing configured, use the internal build profiles.

```sh
npx eas-cli build --platform android --profile preview
npx eas-cli build --platform ios --profile preview
npx eas-cli build --platform ios --profile simulator
```

Confirm the proposed identifier `com.feadole.navivica` against the intended accounts. Source and Hermes exports contain no signing keys and cannot be installed by themselves.

## Data and limitations

- Contact details, settings, home, medicines and manual records use per-profile local storage. Device accounts encrypt these records with a per-profile key. Connected accounts rely on the phone or browser’s own local storage protections. Use fictional records in this preview. Authentication tokens use native SecureStore or the browser's origin storage. The last 80 chat entries stay in memory until cleared, a profile change or restart. Reader text and images stay outside the thread unless typed as messages. Device speech services may process spoken material remotely.
- Camera OCR runs with Apple Vision or Android ML Kit in native builds and Tesseract.js on the web. Test script coverage on each device. A photo used for OCR stays on the device. The one-time camera handoff expires after five seconds if the reader never opens.
- In the browser, object recognition runs on this device using [YOLOv9t](https://huggingface.co/Kalray/yolov9) and [ONNX Runtime Web](https://onnxruntime.ai/docs/get-started/with-javascript/web.html). The first use needs about 20 MB from Hugging Face and jsDelivr. The worker verifies the files before use and caches them when the browser allows. Images stay out of the cache and off the network. The detector covers 80 general categories. Each match needs a score of at least 0.50 in both views and overlapping regions. A score is not a calibrated probability. Browser storage can be evicted. On iOS and Android the VicaObjects Expo module runs the same detector through ONNX Runtime. The initial weights download is about 9 MB. Native detection requires a rebuilt, linked app. An optional server fallback in builds without VicaObjects requires the explicit **Send photo to describe** action.
- Web icons use inline Ionicons paths. After adding icons, run `python3 scripts/web-icons.py` with FontTools installed. The preview script embeds heading and body fonts so protected previews remain legible even when asset requests fail.
- If configured, a trusted HTTPS origin in EXPO_PUBLIC_BACKEND_URL handles confirmed scene uploads and unmatched requests when local AI is off. Check authentication, data retention and consent before enabling the server. This review ships without a cloud AI connection.
- Photon receives submitted place names and an approximate center when used. The OpenStreetMap.de walking service receives route endpoints. External map apps receive the selected destination or route. The [OpenStreetMap](https://www.openstreetmap.org/copyright) demo services are for low-volume review. Live guidance runs only with the route visible. GPS cannot guarantee safe crossings or obstacle clearance.
- Notifications depend on device settings. Alerts created by a previous profile may still fire. The family view summarizes this device. Reading history shows only user-entered measurements. Automatic device pairing is unavailable. Motion checks can miss a fall or raise a false alarm. The app cannot provide clinical monitoring or emergency dispatch.

Before any field pilot, test VoiceOver and TalkBack, text scaling, denial and revocation of permissions, incoming calls, battery saver, screen lock, sensor and GPS loss, camera shutdown, notification delivery, account changes and loss of connectivity on real phones. Never make a test call to emergency services.
