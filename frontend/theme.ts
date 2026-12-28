import { Platform } from "react-native";

export const colors = {
  bg: "#F4F7FC", card: "#FFFFFF", cardBorder: "#D3DFED", fieldBorder: "#859CB5",
  ink: "#112A47", muted: "#455C75", faint: "#526680",
  cyan: "#1455AE", rose: "#A42539", mint: "#096250",
  terra: "#1657AD", terraDeep: "#123F87", terraSoft: "#CDE1FB", terraFaintBg: "#E3EEFE",
  green: "#146248", greenDeep: "#15593E", greenSoft: "#DDF2E8",
  red: "#AF273A", redSoft: "#FBE7EA", redFaint: "#FCEEF0",
  purple: "#355479", purpleSoft: "#DFEAF4", purpleFaint: "#EBF2F9",
  amber: "#75490F", amberDeep: "#673C08", amberSoft: "#FAECD1",
  white: "#FFFFFF", lockBg: "#132F3E",
};

const family = (name: string) => Platform.OS === "web" ? name + ", system-ui, Arial, sans-serif" : name;
export const font = {
  heading: family("Manrope_800ExtraBold"), headingMedium: family("Manrope_700Bold"),
  body: family("AtkinsonHyperlegible_400Regular"), bodyBold: family("AtkinsonHyperlegible_700Bold"),
};

export const radius = {
  card: 15, tile: 14, chip: 12, pill: 13, round: 999,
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
