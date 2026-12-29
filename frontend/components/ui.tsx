/* Shared controls and typography. */
import React, { useSyncExternalStore } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  View, Text, StyleSheet, ViewStyle, TextStyle, StyleProp,
} from "react-native";
import { getState, subscribe } from "../lib/store";
import { Pressable } from "./Pressable";
import { colors, font, radius, type } from "../theme";

const useScale=()=>useSyncExternalStore(subscribe,()=>getState().profile.textScale || 1);

export function Card({ children, style, border = true }: {
  children: React.ReactNode; style?: StyleProp<ViewStyle>; border?: boolean;
}) {
  return (
    <View style={[{
      backgroundColor: colors.card,
      borderRadius: radius.card,
      borderWidth: border ? 1 : 0,
      borderColor: colors.cardBorder,
    }, style]}>
      {children}
    </View>
  );
}


export function Row({ icon, iconBg, title, subtitle, right, onPress, style, selected }: {
  icon?: React.ReactNode; iconBg?: string; title: string; subtitle?: string;
  right?: React.ReactNode; onPress?: () => void; style?: StyleProp<ViewStyle>;
  selected?: boolean;
}) {
  const scale=useScale();
  const body = (
    <>
      {icon ? <IconChip size={iconBg?38:26} bg={iconBg ?? "transparent"}>{icon}</IconChip> : null}
      <View style={{ flexGrow: 1, flexShrink: 1 }}>
        <Text style={[type.bodyBold,{fontSize:17*scale,lineHeight:24*scale}]}>{title}</Text>
        {subtitle ? <Text style={[type.sub,{fontSize:15*scale,lineHeight:21*scale}]}>{subtitle}</Text> : null}
      </View>
      {right}
    </>
  );
  const rowStyle: StyleProp<ViewStyle> = [{
    flexDirection: "row", alignItems: "center", gap: 12,
    paddingVertical: 12, paddingHorizontal: 14, minHeight:58,
    borderRadius: radius.chip, backgroundColor: colors.card,
    borderWidth: selected ? 2 : 1,
    borderColor: selected ? colors.purple : colors.cardBorder,
  }, style];
  if (onPress) {
    return <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={subtitle} accessibilityState={{ selected }} onPress={onPress}
      style={({ pressed }) => [rowStyle, pressed && { opacity: 0.85 }]}>{body}</Pressable>;
  }
  return <View style={rowStyle}>{body}</View>;
}

export function IconChip({ children, bg, size = 40 }: {
  children: React.ReactNode; bg: string; size?: number;
}) {
  return (
    <View style={{
      width: size, height: size, borderRadius: 11, backgroundColor: bg,
      alignItems: "center", justifyContent: "center", flexShrink: 0,
    }}>
      {children}
    </View>
  );
}

/* ---------- controls ---------- */

export function PillButton({ label, spokenLabel, onPress, kind = "primary", icon, style, height = 58 }: {
  label: string; spokenLabel?: string | false; onPress?: () => void;
  kind?: "primary" | "outline" | "green" | "red" | "soft" | "lockLight" | "lockGhost";
  icon?: React.ReactNode; style?: StyleProp<ViewStyle>; height?: number;
}) {
  const scale=useScale();
  const bg: Record<string, ViewStyle> = {
    primary: { backgroundColor: colors.terra },
    green: { backgroundColor: colors.green },
    red: { backgroundColor: colors.red },
    outline: { backgroundColor: colors.card, borderWidth: 2, borderColor: colors.terra },
    soft: { backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.fieldBorder },
    lockLight: { backgroundColor: colors.amberSoft },
    lockGhost: { backgroundColor: "transparent", borderWidth: 2, borderColor: "rgba(255,255,255,0.4)" },
  };
  const fg: Record<string, TextStyle> = {
    primary: { color: colors.white }, green: { color: colors.white }, red: { color: colors.white },
    outline: { color: colors.terraDeep }, soft: { color: colors.ink },
    lockLight: { color: colors.ink }, lockGhost: { color: colors.white },
  };
  return (
    <Pressable accessibilityRole="button" spokenLabel={spokenLabel} onPress={onPress}
      style={({ pressed }) => [{
        minHeight: height, paddingVertical: 9, borderRadius: radius.pill, flexDirection: "row", gap: 10,
        alignItems: "center", justifyContent: "center", paddingHorizontal: 18,
      }, bg[kind], pressed && { opacity: 0.85 }, style]}>
      {icon}
      <Text style={[type.button, fg[kind], { fontSize:18*scale, textAlign: "center", flexShrink: 1 }]}>{label}</Text>
    </Pressable>
  );
}

export function Toggle({ value, onChange }: { value: boolean; onChange?: (v: boolean) => void }) {
  return (
    <Pressable accessibilityRole="switch" accessibilityState={{ checked: value }}
      onPress={() => onChange?.(!value)}
      style={{
        width: 52, height: 30, borderRadius: 15, flexShrink: 0,
        backgroundColor: value ? colors.green : colors.fieldBorder,
        justifyContent: "center",
      }}>
      <View style={{
        position: "absolute", top: 3, [value ? "right" : "left"]: 3,
        width: 24, height: 24, borderRadius: 12, backgroundColor: colors.white,
      } as ViewStyle} />
    </Pressable>
  );
}

/* ---------- text pieces ---------- */

export function SectionLabel({ children, style }: { children: string; style?: StyleProp<TextStyle> }) {
  return <Text style={[type.label, style]}>{children}</Text>;
}

export function StatusChip({ label, tone = "ok" }: { label: string; tone?: "ok" | "warn" | "bad" }) {
  const tones = {
    ok: { bg: colors.greenSoft, fg: colors.greenDeep },
    warn: { bg: colors.amberSoft, fg: colors.amberDeep },
    bad: { bg: colors.redSoft, fg: colors.red },
  }[tone];
  return (
    <View style={{ paddingVertical: 4, paddingHorizontal: 10, borderRadius: 12, backgroundColor: tones.bg }}>
      <Text style={{ fontFamily: font.bodyBold, fontSize: 14, color: tones.fg }}>{label}</Text>
    </View>
  );
}

/** Header used on inner screens: back chip + title (+ optional right). */
export function ScreenHeader({ title, onBack, right }: {
  title: string; onBack?: () => void; right?: React.ReactNode;
}) {
  return (
    <View style={styles.header}>
      {onBack ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack}
          style={({ pressed }) => [styles.backChip, pressed && { opacity: 0.8 }]}>
          <Ionicons name="arrow-back" size={23} color={colors.terraDeep} />
        </Pressable>
      ) : null}
      <Text accessibilityRole="header" style={[type.h3, { flex: 1 }]}>{title}</Text>
      {right}
    </View>
  );
}

export function Brand() {
  return (
    <Text style={{
      fontFamily: font.heading, fontSize: 22, letterSpacing: 1.8, color: colors.terraDeep,
    }}>
      NAVI·VICA
    </Text>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row", alignItems: "center", gap: 12,
    paddingHorizontal: 20, paddingTop: 10, paddingBottom: 8,
  },
  backChip: {
    width: 44, height: 44, borderRadius: 12, backgroundColor: colors.terraFaintBg,
    alignItems: "center", justifyContent: "center",
  },
});
