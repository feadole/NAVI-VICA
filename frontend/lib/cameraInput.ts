// Device ids are browser-scoped. Keep the choice in memory only for this account.
export type CameraInput = { id:string; label:string };
let chosen: CameraInput | null = null;
const listeners = new Set<()=>void>();
export const getCameraInput = () => chosen;
export function subscribeCameraInput(listener:()=>void) {
  listeners.add(listener);
  return ()=>{ listeners.delete(listener); };
}
export function selectCameraInput(camera:CameraInput | null) {
  chosen = camera;
  listeners.forEach(callback=>callback());
}
export const resetCameraInput = ()=>selectCameraInput(null);

export function cameraConstraints(camera:CameraInput | null): MediaStreamConstraints {
  return {
    audio:false,
    video:{
      ...(camera ? {deviceId:{exact:camera.id}} : {facingMode:{ideal:"environment"}}),
      width:{ideal:1440}, height:{ideal:1080},
    },
  };
}

export function matchesCamera(camera:CameraInput | null, track:MediaStreamTrack) {
  // If the browser ignored the exact constraint or omitted the source id,
  // don't show a different feed as if it were the user's chosen camera.
  return !camera || track.getSettings?.().deviceId === camera.id;
}

export async function listCameras(devices:MediaDevices, signal:AbortSignal) {
  // Only an explicit button press reaches this function. Ask for temporary
  // video permission if the browser hides camera labels until access is granted.
  let list = await devices.enumerateDevices();
  if (signal.aborted) return [];
  if (!list.some(d=>d.kind==="videoinput" && d.deviceId && d.label)) {
    const stream = await devices.getUserMedia(cameraConstraints(chosen));
    if (signal.aborted) {
      stream.getTracks().forEach(track=>track.stop());
      return [];
    }
    const stop = ()=>stream.getTracks().forEach(track=>track.stop());
    signal.addEventListener("abort",stop,{once:true});
    try {
      list = await devices.enumerateDevices();
    } finally {
      signal.removeEventListener("abort",stop);
      if (!signal.aborted) stop();
    }
  }
  if (signal.aborted) return [];
  const cameras:CameraInput[]=[];
  for(const device of list) {
    if(device.kind!=="videoinput" || !device.deviceId || cameras.some(c=>c.id===device.deviceId)) continue;
    const label=device.label.trim() || "Camera "+(cameras.length+1);
    cameras.push({id:device.deviceId,label:cameras.some(c=>c.label===label) ? label+" ("+(cameras.length+1)+")" : label});
  }
  return cameras;
}
