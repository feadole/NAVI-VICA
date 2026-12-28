import React, { useEffect, useId, useRef, useState } from "react";
import { AccessibilityInfo, Animated, View } from "react-native";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { useIsFocused } from "@react-navigation/native";

// Several fine paths share an envelope, like the contours of a sound wave.
const contours = Array.from({length: 26}, (_, n) => {
  const u = n / 25;
  const points = [];
  for (let x = -4; x <= 404; x += 2) {
    const f = (x - 200) / 200;
    const envelope = Math.pow(Math.max(0, Math.cos(f * Math.PI * .5)), 1.6);
    const y = 72 + envelope * (41 * Math.sin(10*f - u * 3.3) + 17 * Math.sin(17*f + u*5.4) + 12*(u-.5));
    points.push(x + " " + y.toFixed(2));
  }
  return "M"+points.join("L");
});

export function VoiceWave({active,height}:{active:boolean;height:number}) {
  const spectrum = "wave" + useId().replace(/[^a-z0-9]/gi,"");
  const focused = useIsFocused();
  const [still,setStill] = useState(true);
  const scale = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setStill).catch(() => {});
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged",setStill);
    return () => sub.remove();
  },[]);
  useEffect(() => {
    if (!focused || still) { scale.setValue(1); return; }
    const sequence = active ? [.63,1.03,.82,1,.73,.98] : [.88,1];
    const loop = Animated.loop(Animated.sequence(sequence.map(toValue =>
      Animated.timing(scale,{toValue,duration:active ? 290 : 2200, useNativeDriver:true,isInteraction:false}))));
    loop.start();
    return () => loop.stop();
  },[active, focused, scale, still]);
  return (
    <View style={{height,width:"100%",justifyContent:"center"}} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={{ transform:[{scaleY:scale}] }}>
        <Svg viewBox="0 0 400 144" width="100%" height={height} preserveAspectRatio="none">
          <Defs>
            <LinearGradient id={spectrum} x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0" stopColor="#4889F8" stopOpacity=".05"/>
              <Stop offset=".2" stopColor="#458DFF"/>
              <Stop offset=".43" stopColor="#23D9FF"/>
              <Stop offset=".58" stopColor="#67FFEE"/>
              <Stop offset=".81" stopColor="#49C2FA"/>
              <Stop offset="1" stopColor="#1EA4BC" stopOpacity=".1"/>
            </LinearGradient>
          </Defs>
          {contours.map((d,i) => <Path key={i} d={d} stroke={"url(#"+spectrum+")"} strokeWidth={i%8===0?1.55:.92} fill="none" opacity={i%8===0?.96:.64} />)}
        </Svg>
      </Animated.View>
    </View>
  );
}
