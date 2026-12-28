import { colors } from "../theme";
export const actions = [
  { path: "/detect", key:"tileDetect", label: "Detect", icon: "scan-outline", color: colors.terra, bg: colors.terraFaintBg },
  { path: "/navigate", key:"tileNav", label: "Navigate", icon: "navigate-outline", color: colors.terra, bg: colors.terraFaintBg },
  { path: "/meds", key:"tileAlarms", label: "Alarms", icon: "alarm-outline", color: colors.terra, bg: colors.terraFaintBg },
  { path: "/sos", key:"tileSos", label: "Emergency", icon: "call-outline", color: colors.rose, bg: colors.redSoft },
] as const;
