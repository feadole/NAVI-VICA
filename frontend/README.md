# NAVI-VICA for iOS and Android

NAVI-VICA is a voice and touch assistant for people who want a simpler way to plan a walk, read small print, keep a medicine list and reach someone they trust. This project uses Expo SDK 54, React Native and Expo Router. It works without a sign-in or an AI key. The separate website in the repository’s web directory has its own release process.

## Try it

Use fictional information during review. Start at **Home**, tap **Talk to VICA**, then choose **Find a pharmacy**. On **Navigate**, tap **Plan a walk**. To try it without sharing GPS, enter a public starting point such as Trafalgar Square, London. Select the correct start and pharmacy, review the step list and try **Read step aloud**. Each request needs an internet connection. You can also search directly in a map app.

In **Settings**, choose a name, first shortcut, home text size or speech voice. Text entry works even when voice capture is unavailable. Menus and local command matching are in English. Selecting Russian changes the speech locale.

## Run the source

Use Node.js 22.13 or newer and npm. In the repository, change into frontend. In the standalone ZIP, open the folder containing package.json.

```sh
npm ci
npm start
```

A matching Expo Go client can exercise a subset of the app. Use an internal build for speech recognition and a physical phone for final permissions, sensors and notification checks. With Android Studio or Xcode installed, use `npx expo run:android` or `npx expo run:ios`. iOS builds on a local computer require macOS.

## Build for review

The proposed package and bundle identifier is `com.feadole.navivica`. Confirm it against the owner’s store accounts before distributing. No credentials or signing keys are included. Use a signed-in Expo account and the intended project when building with EAS. An iOS device build needs Apple signing credentials and registered devices.

```sh
npx eas-cli build --platform android --profile preview
npx eas-cli build --platform ios --profile preview
npx eas-cli build --platform ios --profile simulator
```

The preview profile produces an Android APK or an internally distributed iOS build. The simulator profile targets the iOS Simulator. `npm run export:native` produces Hermes bundles and assets only. These files need a matching native runtime.

## Checks and browser preview

```sh
npm run typecheck
npm run lint
npm test
npm run preview
```

The tests use fixture data for walking routes, map links, command parsing and recovery from bad responses. The preview command prepares the Expo web export in dist/web with a dedicated dist/vercel.json. Serve dist/web over HTTPS with unknown paths rewritten to index.html. The browser preview can be added to a phone’s home screen. The app shell and local tools can work offline after the first successful load. Web dictation and camera access depend on browser support. Native reminders, motion and flashlight controls need a device build.

## What stays on the device

- Preferences, the saved home address, medicines, contacts and manual readings use local AsyncStorage. Data is accessible to someone using the same device profile. There is no cloud backup feature or remote family monitoring. Android system app backup is disabled. Avoid real medical data in a review build.
- A spoken request goes through the phone or browser speech service, which may use a network connection. Edit the transcript and tap Send. A request can open a tool. Calling, sharing a location and marking a medicine taken each require a separate tap.
- To search for a route, Photon receives submitted place names and an approximate search center when available. The OpenStreetMap.de walking service receives both coordinates. Map handoff passes the selected locations to the selected map provider. Route requests stay out of the app’s URLs and persistent preferences. Use public routing services for low-volume review only. See [OpenStreetMap attribution](https://www.openstreetmap.org/copyright).
- The camera can magnify text locally. Optional remote photo analysis and fallback chat require `EXPO_PUBLIC_BACKEND_URL` in .env.local pointing to a trusted HTTPS backend origin without the /api suffix. Restart Expo after changing it. Never include secret keys in the app. A requested photo analysis sends a still image to the server. An unmatched chat request can send the message there. The server may pass these inputs to Gemini.

## Safety and device checks

- Walking directions are a route preview. They cannot account for current obstacles, crossings or accessible entrances. Confirm the route and use your usual mobility aids.
- Reminder delivery depends on device permissions and operating system settings. New lock-screen reminders use generic wording. Previously scheduled reminders may keep older wording until recreated. Check delivery, cold start, snooze and dismissal on both platforms.
- The wearable demo uses simulated values separate from the health log. Older records with unknown origins stay stored but are excluded from manual readings. The family view summarizes this device only.
- Optional motion check-ins use a foreground accelerometer. They may miss falls and can trigger by mistake. Check-ins and health alerts never automatically call or message anyone. The app is a prototype and cannot diagnose illness or provide emergency monitoring.
- Test microphone denial and cancellation, GPS denial, offline startup, camera stop on backgrounding, text scaling, VoiceOver and TalkBack. Never place a test emergency call. In an emergency, use the local emergency number.
