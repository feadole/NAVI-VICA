import { useCallback, useRef, useState } from "react";
import { AppState, Keyboard, Platform } from "react-native";
import { Camera, type CameraView } from "expo-camera";
import type { Lens } from "../components/WebLens";
import { randomUUID } from "expo-crypto";
import { launchImageLibraryAsync } from "expo-image-picker";
import { cacheDirectory, deleteAsync, writeAsStringAsync } from "expo-file-system/legacy";
import { canScan, scanText } from "./ocr";
import { getState } from "./store";
import { speak, stop } from "./speech";
import { setReadingActive } from "./reading";

type Phase = "idle" | "permission" | "starting" | "camera" | "picking" | "capture" | "processing";
const web = Platform.OS === "web";
const cameraError = "The camera couldn’t start. Try a photo or paste text instead.";

function release(uri: string) {
  if (web && uri.startsWith("blob:")) URL.revokeObjectURL(uri);
  // Delete only the temporary copy inside this app's cache, never a user's original.
  if (!web && cacheDirectory && uri.startsWith(cacheDirectory)) {
    void deleteAsync(uri, { idempotent: true }).catch(() => {});
  }
}

// An Android system picker temporarily backgrounds the activity. Its result
// can arrive before the foreground event. Never speak a scan from there.
function waitForForeground(signal: AbortSignal) {
  if (signal.aborted || AppState.currentState === "active") return;
  return new Promise<void>(resolve => {
    function done() {
      sub.remove();
      signal.removeEventListener("abort", done);
      resolve();
    }
    const sub = AppState.addEventListener("change", state => {
      if (state === "active") done();
    });
    signal.addEventListener("abort", done, { once: true });
  });
}

export function useReadingScan(onReady: (text: string) => void, report: (message: string) => void) {
  const camera = useRef<CameraView>(null);
  const lens = useRef<Lens>(null);
  const current = useRef<AbortController | null>(null);
  const auto = useRef(false);
  const pickerOpen = useRef(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [countdown, setCountdown] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const close = useCallback(() => {
    if (!current.current) return;
    current.current.abort();
    current.current = null;
    pickerOpen.current = false;
    clearTimeout(timer.current);
    setPhase("idle");
    setCountdown(0);
    stop();
    setReadingActive(false);
  }, []);

  function fail(id: AbortController, message: string) {
    if (id !== current.current) return;
    close();
    report(message);
  }

  function begin() {
    if (current.current) return;
    if (!canScan) {
      report("Photo reading is unavailable in this version. You can still paste text.");
      return;
    }
    Keyboard.dismiss();
    stop();
    setReadingActive(true);
    const id = new AbortController();
    current.current = id;
    return id;
  }

  async function extract(id: AbortController, uri: string) {
    const cleanup = () => release(uri);
    try {
      if (id.signal.aborted) return;
      clearTimeout(timer.current);
      setPhase("processing");
      speak("Looking for text.");
      timer.current = setTimeout(() => fail(id, "The scan timed out. Try again or paste text."), 45000);
      // The native extractor only accepts file paths. Leave web frames in memory.
      if (!web && uri.startsWith("data:image/")) {
        if (!cacheDirectory) return fail(id, "I couldn’t open this photo. Try scanning again.");
        const image = uri;
        const extension = image.startsWith("data:image/png") ? "png" : "jpg";
        uri = cacheDirectory + "reader-" + randomUUID() + "." + extension;
        await writeAsStringAsync(uri, image.slice(image.indexOf(",") + 1), { encoding: "base64" });
        if (id.signal.aborted) return;
        id.signal.addEventListener("abort", cleanup, { once: true });
      }
      const text = await scanText(uri, getState().profile.language, id.signal);
      if (id.signal.aborted) return;
      if (!text) return fail(id, "I couldn’t find text. Move closer and try again in brighter light.");
      clearTimeout(timer.current);
      current.current = null;
      setPhase("idle");
      onReady(text);
    } catch {
      fail(id, "I couldn’t read the image. Check your connection for the text recognition download, then try again.");
    } finally {
      id.signal.removeEventListener("abort", cleanup);
      cleanup();
    }
  }

  function fromCamera(image: string) {
    if (AppState.currentState !== "active") return;
    const id = begin();
    if (id) void extract(id, image);
  }

  async function photo() {
    const id = begin();
    if (!id) return;
    pickerOpen.current = true;
    setPhase("picking");
    try {
      const result = await launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: false, quality: 1 });
      if (result.canceled) {
        if (!id.signal.aborted) close();
        return;
      }
      await waitForForeground(id.signal);
      if (!id.signal.aborted) pickerOpen.current = false;
      await extract(id, result.assets[0].uri);
    } catch {
      fail(id, "I couldn’t open this photo. Choose an image saved on this device.");
    }
  }

  async function start(automatic = false) {
    const id = begin();
    if (!id) return;
    auto.current = automatic;
    if (web) {
      // WebLens requests only the chosen camera, avoiding a separate request
      // for the phone's default camera before the actual scan.
      setPhase("starting");
      timer.current=setTimeout(()=>fail(id,cameraError),45000);
      return;
    }
    setPhase("permission");
    try {
      const permission = await Camera.requestCameraPermissionsAsync();
      if (id.signal.aborted) return;
      if (!permission.granted) {
        return fail(id, "Camera access is off. Allow it in settings, choose a photo or paste text.");
      }
      setPhase("starting");
      timer.current = setTimeout(() => fail(id, cameraError), 12000);
    } catch {
      fail(id, cameraError);
    }
  }

  async function capture() {
    const id = current.current;
    if (!id || (phase !== "camera" && phase !== "starting")) return;
    clearTimeout(timer.current);
    setCountdown(0);
    setPhase("capture");
    setReadingActive(true);
    timer.current = setTimeout(() => fail(id, "Camera timed out. Try again."), 12000);
    try {
      const uri = web ? lens.current?.frame() : (await camera.current?.takePictureAsync({ quality: 0.94 }))?.uri;
      if (!uri) return fail(id, "I couldn’t take the photo. Try again.");
      await extract(id, uri);
    } catch {
      fail(id, "I couldn’t take the photo. Try again.");
    }
  }

  function ready() {
    const id = current.current;
    if (!id || phase !== "starting") return;
    clearTimeout(timer.current);
    setPhase("camera");
    if (!auto.current) {
      setReadingActive(false);
      speak("Point the camera at the page. Tap scan and read when ready.");
      return;
    }
    speak("Hold still. Scanning in three seconds.");
    function tick(seconds: number) {
      if (current.current !== id) return;
      if (!seconds) { void capture(); return; }
      setCountdown(seconds);
      timer.current = setTimeout(() => tick(seconds - 1), 1000);
    }
    tick(3);
  }

  function mountError(message = cameraError) {
    if (current.current) fail(current.current, message);
  }

  return { camera, lens, phase, countdown, start, photo, fromCamera, capture, ready, mountError, close, pickerOpen };
}
