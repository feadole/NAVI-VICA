import { requireOptionalNativeModule } from "expo";
import type { ExpoSpeechRecognitionModule } from "expo-speech-recognition";

// The package's native entry point throws in Expo Go, which lacks this module.
export const recognizer =
  requireOptionalNativeModule<typeof ExpoSpeechRecognitionModule>("ExpoSpeechRecognition");

// Native speech recognition is managed by the OS. The web implementation
// creates an isolated event target for each turn instead.
export function createRecognizer() { return recognizer; }
