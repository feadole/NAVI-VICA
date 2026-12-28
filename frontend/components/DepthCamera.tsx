import React, { useEffect, useRef } from "react";
import { Platform, StyleSheet, View, type NativeSyntheticEvent, type StyleProp, type ViewStyle } from "react-native";
import { requireNativeView, requireOptionalNativeModule } from "expo";
import { readCenterDepth, type DepthEvent, type DepthReading } from "../lib/depthReading";

export type { DepthReading } from "../lib/depthReading";

type Props = { style?: StyleProp<ViewStyle>; onReading: (reading: DepthReading) => void };
type NativeProps = { style: StyleProp<ViewStyle>; onReading: (event: NativeSyntheticEvent<DepthEvent>) => void };

// The module and Apple's camera are both optional. Do not mount a camera
// or report a measurement from a plain browser, Expo Go or another platform.
const sensor = Platform.OS === "ios" && requireOptionalNativeModule<{ supported: boolean }>("VicaDepth");
const NativeDepthView = sensor && sensor.supported === true ? requireNativeView<NativeProps>("VicaDepth") : null;

export function depthAvailable() { return NativeDepthView !== null; }

export function DepthCamera({ style, onReading }: Props) {
  const handler = useRef(onReading);
  handler.current = onReading;
  const watchdog = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    if (!NativeDepthView) handler.current({ status: "unavailable", timestampMs: Date.now() });
    return () => clearTimeout(watchdog.current);
  }, []);

  if (!NativeDepthView) return null;
  function receive(event: NativeSyntheticEvent<DepthEvent>) {
    clearTimeout(watchdog.current);
    const reading = readCenterDepth(event.nativeEvent, Date.now());
    if (reading.status === "measured") {
      watchdog.current = setTimeout(() => {
        handler.current({ status: "uncertain", timestampMs: Date.now() });
      }, Math.max(0, reading.timestampMs + 750 - Date.now()));
    }
    handler.current(reading);
  }
  return (
    <View pointerEvents="none" style={[styles.preview, style]}>
      <NativeDepthView style={StyleSheet.absoluteFill} onReading={receive} />
      <View style={styles.ring}>
        <View style={styles.reticle}>
          <View style={styles.point} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  preview: { alignItems: "center", justifyContent: "center", overflow: "hidden", backgroundColor: "#0B1120" },
  ring: { width: 36, height: 36, borderRadius: 18, borderWidth: 3, borderColor: "#071120" },
  reticle: { flex: 1, borderWidth: 3, borderColor: "white", borderRadius: 15, alignItems: "center", justifyContent: "center" },
  point: { width: 10, height: 10, borderColor: "#071120", borderWidth: 2, borderRadius: 5, backgroundColor: "#4BE8FE" },
});
