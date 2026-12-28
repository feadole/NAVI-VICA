/* Shared mobile palette. Existing semantic tokens are also used by the
   reminder and SOS screens, which keep their own distinct action colors. */

export const colors = {
  bg: "#F6F7FC", card: "#FFFFFF", cardBorder: "#E5E8F2", fieldBorder: "#CDD3E4",
  ink: "#172040", muted: "#525E7C", faint: "#69738B",
  terra: "#4945D9", terraDeep: "#3432B7", terraSoft: "#E4E6FF", terraFaintBg: "#EDEEFF",
  green: "#007566", greenDeep: "#046159", greenSoft: "#D6F6EF",
  red: "#B62041", redSoft: "#FFE1E7", redFaint: "#FFF0F3",
  purple: "#7138BB", purpleSoft: "#F1E6FF", purpleFaint: "#F6F0FE",
  amber: "#99510B", amberDeep: "#79410D", amberSoft: "#FFEDD4",
  white: "#FFFFFF", lockBg: "#151B3B",
};

export const font = {
  heading: "Manrope_800ExtraBold", headingMedium: "Manrope_700Bold",
  body: "AtkinsonHyperlegible_400Regular", bodyBold: "AtkinsonHyperlegible_700Bold",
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
