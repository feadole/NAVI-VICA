import { forwardRef } from "react";

export type Lens = { frame: () => string };
export type LensProps = {
  zoom: number;
  onReady: () => void;
  onError: (message: string) => void;
};

// Native builds use the Expo CameraView directly.
export default forwardRef<Lens, LensProps>(function WebLens() { return null; });
