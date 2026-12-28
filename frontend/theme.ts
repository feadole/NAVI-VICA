import { Platform } from "react-native";

export const colors = {
  bg: "#0B1120", card: "#141F33", cardBorder: "#293955", fieldBorder: "#465978",
  ink: "#F5F9FF", muted: "#BAC9E1", faint: "#A4B6D0",
  cyan: "#4BE8FE", rose: "#FF91A9", mint: "#6BF2BE",
  terra: "#096985", terraDeep: "#60E6F9", terraSoft: "#173C50", terraFaintBg: "#102F41",
  green: "#087062", greenDeep: "#70EBC7", greenSoft: "#103932",
  red: "#BE2148", redSoft: "#472237", redFaint: "#301929",
  purple: "#CEA5FF", purpleSoft: "#34264D", purpleFaint: "#271D38",
  amber: "#FFCA72", amberDeep: "#FFDC99", amberSoft: "#392F23",
  white: "#FFFFFF", lockBg: "#0B1120",
};

const family = (name: string) => Platform.OS === "web" ? name + ", system-ui, Arial, sans-serif" : name;
export const font = {
  heading: family("Manrope_800ExtraBold"), headingMedium: family("Manrope_700Bold"),
  body: family("AtkinsonHyperlegible_400Regular"), bodyBold: family("AtkinsonHyperlegible_700Bold"),
};

export const radius = {
  card: 22, tile: 24, chip: 18, pill: 29, round: 999,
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
  sub: { fontFamily: font.body, fontSize: 14, lineHeight: 19, color: colors.muted },
  button: { fontFamily: font.bodyBold, fontSize: 19, color: colors.white },
};
