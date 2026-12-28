import { colors } from "../theme";
export const actions = [
  { path: "/detect", key:"tileDetect", label: "Detect", icon: "scan-outline", color: "#59E4F4", bg: "#113A49" },
  { path: "/navigate", key:"tileNav", label: "Navigate", icon: "navigate", color: "#96BCFF", bg: "#203557" },
  { path: "/meds", key:"tileAlarms", label: "Alarms", icon: "alarm-outline", color: "#FFCB77", bg: "#403020" },
  { path: "/sos", key:"tileSos", label: "Emergency", icon: "call", color: colors.rose, bg: colors.redSoft },
] as const;
