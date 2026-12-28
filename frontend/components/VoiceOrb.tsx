import React from "react";
import Svg, { Path } from "react-native-svg";

export function WaveMark({ size = 25, color = "white" }: { size?: number; color?: string }) {
  return (
    <Svg viewBox="0 0 64 64" width={size} height={size}>
      <Path d="M7 29v7M19.5 19v27M32 9v46M44.5 17v30M57 27v10"
        stroke={color} strokeLinecap="round" strokeWidth={7} fill="none" />
    </Svg>
  );
}
