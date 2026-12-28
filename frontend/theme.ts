import { Platform } from "react-native";

export const colors = {
  bg: "#F7F6F1", card: "#FFFEFB", cardBorder: "#D6DBD6", fieldBorder: "#808D90",
  ink: "#1B2F36", muted: "#495F64", faint: "#536568",
  cyan: "#245778", rose: "#992F3E", mint: "#176153",
  terra: "#285876", terraDeep: "#1E4964", terraSoft: "#D5E4E9", terraFaintBg: "#E5EEF0",
  green: "#216251", greenDeep: "#1A5549", greenSoft: "#DFEEE7",
  red: "#A43640", redSoft: "#F8E4E0", redFaint: "#FAEDEA",
  purple: "#524977", purpleSoft: "#E7E4F2", purpleFaint: "#EFEEF7",
  amber: "#774D18", amberDeep: "#644112", amberSoft: "#F6E9D1",
  white: "#FFFFFF", lockBg: "#193540", rail:"#1B3541", deep:"#1B3A4B", sage:"#29594F",

};

const family = (name: string) => Platform.OS === "web" ? name + ", system-ui, Arial, sans-serif" : name;
export const font = {
  heading: family("Manrope_800ExtraBold"), headingMedium: family("Manrope_700Bold"),
  body: family("AtkinsonHyperlegible_400Regular"), bodyBold: family("AtkinsonHyperlegible_700Bold"),
};

export const radius = {
  card: 14, tile: 12, chip: 11, pill: 11, round: 999,
};

export const space = {
  screen: 20, gap: 12, gapSm: 8, gapLg: 16,
};

export const type = {
  h1: { fontFamily: font.heading, fontSize: 30, lineHeight: 36, color: colors.ink },
  h2: { fontFamily: font.heading, fontSize: 26, lineHeight: 31, color: colors.ink },
  h3: { fontFamily: font.heading, fontSize: 24, lineHeight: 29, color: colors.ink },
  big: { fontFamily: font.heading, fontSize: 34, lineHeight: 39, color: colors.ink },
  label: {
    fontFamily: font.bodyBold, fontSize: 15, letterSpacing: 1.2,
    textTransform: "uppercase" as const, color: colors.terraDeep,
  },
  body: { fontFamily: font.body, fontSize: 17, lineHeight: 24, color: colors.ink },
  bodyBold: { fontFamily: font.bodyBold, fontSize: 17, lineHeight: 24, color: colors.ink },
  sub: { fontFamily: font.body, fontSize: 15, lineHeight: 21, color: colors.muted },
  button: { fontFamily: font.bodyBold, fontSize: 19, color: colors.white },
};
