import React from "react";
import Svg, { Circle, Defs, G, LinearGradient, Path, Rect, Stop } from "react-native-svg";

// A small desk scene inside the same framing corners as the live camera.
export function SceneIllustration() {
  return (
    <Svg width={214} height={112} viewBox="0 0 214 112" aria-hidden>
      <Defs>
        <LinearGradient id="leaf" x1="0%" x2="90%" y1="0%" y2="90%">
          <Stop offset="0" stopColor="#83FCD1" /><Stop offset="1" stopColor="#159B93" />
        </LinearGradient>
        <LinearGradient id="pot" x1="0%" x2="100%">
          <Stop offset="0" stopColor="#ADEAFF" /><Stop offset="1" stopColor="#529EDA" />
        </LinearGradient>
      </Defs>
      <Circle cx="107" cy="56" r="55" fill="#17344C" />
      <G fill="none" stroke="#54EEFC" strokeWidth="3.5" strokeLinecap="round">
        <Path d="M41 14H29Q21 14 21 22V34M173 14H185Q193 14 193 22V34M21 78V90Q21 98 29 98H41M193 78V90Q193 98 185 98H173" />
      </G>
      <Path d="M38 92H176" stroke="#3F748F" strokeWidth="2.5" strokeLinecap="round" />
      <Path d="M84 70Q80 37 96 26M84 66Q76 46 62 43M84 66Q93 54 102 52" stroke="#46BEA9" strokeWidth="3" fill="none" />
      <Path fill="url(#leaf)" d="M85 45Q79 18 106 13Q111 35 85 45M81 59Q56 62 51 36Q76 34 81 59M88 63Q91 42 116 45Q109 66 88 63" />
      <Path d="M64 66H104L99 87Q98 92 93 92H75Q70 92 69 87Z" fill="url(#pot)" />
      <Rect x="61" y="64" width="46" height="6" fill="#CAF3FF" rx="3" />
      <Path d="M147 69H155C166 69 165 84 154 84H147" fill="none" stroke="#FBB261" strokeWidth="5" />
      <Path d="M118 63H151V81Q151 92 139 92H130Q118 92 118 81Z" fill="#FFCA72" />
      <Path d="M125 67V77" stroke="#FFE4A8" strokeLinecap="round" strokeWidth="4" />
      <Path d="M133 55Q138 51 134 46Q130 41 135 36" stroke="#83BDD0" strokeWidth="2.8" fill="none" strokeLinecap="round" />
    </Svg>
  );
}
