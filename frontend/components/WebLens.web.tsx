import React, { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import type { Lens, LensProps } from "./WebLens";
import { cameraConstraints, getCameraInput, matchesCamera } from "../lib/cameraInput";
import { cropFrame } from "../lib/cameraVoice";

const unavailable = "Camera unavailable. Close other camera apps, then try again.";

// A video can report loaded metadata before the first camera frame arrives.
// Only start scanning after it can actually provide pixels.
const WebLens = forwardRef<Lens, LensProps>(function WebLens({ zoom, onReady, onError }, ref) {
  const video = useRef<HTMLVideoElement>(null);
  const callbacks = useRef({ onReady, onError });
  callbacks.current = { onReady, onError };
  useImperativeHandle(ref, () => ({
    frame() {
      const v = video.current;
      if (!v || v.readyState < 2 || v.paused) throw new Error("Wait for the camera, then try again.");
      const { x, y, w, h } = cropFrame(v.videoWidth, v.videoHeight, v.clientWidth, v.clientHeight, zoom);
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 1600 / Math.max(w,h));
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error(unavailable);
      try {
        ctx.drawImage(v, x, y, w, h, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL("image/jpeg", .93);
      } finally {
        canvas.width = canvas.height = 0;
      }
    },
  }), [zoom]);

  useEffect(() => {
    const v = video.current!;
    let alive = true;
    let ready = false;
    let stream: MediaStream | undefined;
    function checkFrame() {
      if (!alive || ready || v.readyState < 2 || v.paused || !v.videoWidth) return;
      ready = true;
      callbacks.current.onReady();
    }
    function end() {
      alive = false;
      stream?.getTracks().forEach(track => track.stop());
      v.srcObject = null;
    }
    function fail(message: string) {
      if (!alive) return;
      end();
      callbacks.current.onError(message);
    }
    function interrupted() { fail("Camera stopped. Tap Start camera to reconnect."); }
    async function open() {
      if (!navigator.mediaDevices?.getUserMedia) return fail("Open the link in Safari or Chrome to use the camera.");
      const selected=getCameraInput();
      const missing="Selected camera unavailable. Reconnect it or choose the default camera in NAVI-BI.";
      try {
        stream = await navigator.mediaDevices.getUserMedia(cameraConstraints(selected));
        if (!alive) return end();
        const track = stream.getVideoTracks()[0];
        if (!track || track.readyState === "ended") return interrupted();
        if (!matchesCamera(selected,track)) return fail(missing);
        track.addEventListener("ended", interrupted, { once: true });
        v.muted = true;
        v.playsInline = true;
        v.srcObject = stream;
        await v.play();
        checkFrame();
      } catch (error) {
        fail((error as Error).name === "NotAllowedError"
          ? "Allow camera access in website settings, then tap Start camera. On iPhone, try opening this link in Safari."
          : selected ? missing : unavailable);
      }
    }
    v.addEventListener("playing", checkFrame);
    v.addEventListener("loadeddata", checkFrame);
    window.addEventListener("pagehide", interrupted);
    void open();
    return () => {
      v.removeEventListener("playing", checkFrame);
      v.removeEventListener("loadeddata", checkFrame);
      window.removeEventListener("pagehide", interrupted);
      end();
    };
  }, []);

  return <video ref={video} muted autoPlay playsInline aria-label="Camera view"
    style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", transform: "scale(" + zoom + ")" }} />;
});
export default WebLens;
