import React, { useId } from "react";
import Svg, { Circle, ClipPath, Defs, G, LinearGradient, Path, RadialGradient, Stop } from "react-native-svg";

/** White sound mark shared by the listening control and app branding. */
export function WaveMark({ size = 25, color = "white" }: { size?: number; color?: string }) {
  return (
    <Svg viewBox="0 0 64 64" width={size} height={size}>
      <Path d="M7 29v7M19.5 19v27M32 9v46M44.5 17v30M57 27v10"
        stroke={color} strokeLinecap="round" strokeWidth={7} fill="none" />
    </Svg>
  );
}

export function VoiceOrb({ size = 180 }: { size?: number }) {
  const id = "voice" + useId().replace(/[^a-z0-9]/gi, "");
  const paint = (key: string) => "url(#" + id + key + ")";
  return (
    <Svg width={size} height={size} viewBox="0 0 200 200">
      <Defs>
        <ClipPath id={id + "cut"}><Circle cx="100" cy="100" r="95" /></ClipPath>
        <RadialGradient id={id + "core"} cx="33%" cy="17%" r="86%" fx="33%" fy="17%">
          <Stop offset="0" stopColor="#ADF8FF" />
          <Stop offset=".32" stopColor="#56A6FF" />
          <Stop offset=".59" stopColor="#4A55F9" />
          <Stop offset=".86" stopColor="#4621CE" />
          <Stop offset="1" stopColor="#8C57FF" />
        </RadialGradient>
        <LinearGradient id={id + "veil"} x1="25%" y1="0%" x2="80%" y2="100%">
          <Stop offset="0" stopColor="#F4FFFF" stopOpacity=".9" />
          <Stop offset=".27" stopColor="#96E9FF" stopOpacity=".12" />
          <Stop offset=".72" stopColor="#6D49FF" stopOpacity=".25" />
          <Stop offset="1" stopColor="#DECEFF" stopOpacity=".85" />
        </LinearGradient>
        <LinearGradient id={id + "fold"} x1="0%" y1="0%" x2="90%" y2="50%">
          <Stop offset="0" stopColor="#6EE4FF" stopOpacity=".97" />
          <Stop offset=".42" stopColor="#4B6DFF" stopOpacity=".27" />
          <Stop offset="1" stopColor="#F697F8" stopOpacity=".98" />
        </LinearGradient>
        <LinearGradient id={id + "rim"} x1="20%" y1="100%" x2="80%" y2="0%">
          <Stop offset="0" stopColor="#ACF3FF" />
          <Stop offset=".47" stopColor="#6782FF" stopOpacity=".05" />
          <Stop offset="1" stopColor="#FFEFFF" />
        </LinearGradient>
      </Defs>
      <G clipPath={paint("cut")}>
        <Circle cx="100" cy="100" r="95" fill={paint("core")} />
        <Path d="M-5 76C37 165 146 139 175 11L211 53V207H-5Z" fill={paint("fold")} opacity=".73" />
        <Path d="M-3 85C45 182 109 197 212 54V221H-3Z" fill={paint("veil")} />
        <Path d="M11 148C71 189 192 155 160 6L230 10V208H15Z" fill={paint("fold")} opacity=".78" />
        <Path d="M0 160C26 202 189 213 193 30L210 204H-3Z" fill={paint("rim")} />
        <Path d="M-4 137C1 44 88 17 161 36C102 -18 13 3 -4 57Z" fill={paint("veil")} />
        <Circle cx="100" cy="100" r="93" fill="none" stroke={paint("rim")} strokeWidth="4" />
        <Path d="M64 96v9M82 81v38M100 68v64M118 79v42M136 94v12"
          stroke="white" strokeWidth="10" strokeLinecap="round" fill="none" />
      </G>
    </Svg>
  );
}

/** Flowing contour lines behind the voice button. */
export function VoiceWaves() {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 400 180" preserveAspectRatio="none">
      {Array.from({ length: 19 }, (_, i) => (
        <Path key={i} d={`M-8 ${54+i*4} C66 ${168-i*7} 115 ${-30+i*8} 202 91 S315 ${10+i*8} 410 ${100-i*3}`}
          stroke={i < 9 ? "#759AFF" : "#A494FD"} strokeOpacity=".27" strokeWidth=".85" fill="none" />
      ))}
    </Svg>
  );
}
