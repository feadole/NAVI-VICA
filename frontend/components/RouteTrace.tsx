import React, { useMemo } from "react";
import { View, Text } from "react-native";
import Svg, { Circle, Path, Polyline } from "react-native-svg";
import { colors, font } from "../theme";
import type { Point } from "../lib/walking";

// Local equirectangular projection. Preserve aspect ratio, with north up.
// A position marker is shown only during a live walk with a reliable GPS match.
export function RouteTrace({ path, step, position }: { path: Point[]; step: Point; position?: Point }) {
  const { project, points } = useMemo(() => {
    const first = path[0];
    const scaleX = Math.cos(first.lat * Math.PI / 180);
    const x = (p: Point) => ((p.lon - first.lon + 540) % 360 - 180) * scaleX;
    const y = (p: Point) => first.lat - p.lat;
    let left = 0, right = 0, top = 0, bottom = 0;
    for (const p of path) {
      left = Math.min(left, x(p)); right = Math.max(right, x(p));
      top = Math.min(top, y(p)); bottom = Math.max(bottom, y(p));
    }
    const factor = Math.min(252 / Math.max(.00001, right - left), 124 / Math.max(.00001, bottom - top));
    const project = (p: Point) => ({
      cx: 160 + (x(p) - (left + right) / 2) * factor,
      cy: 82 + (y(p) - (top + bottom) / 2) * factor,
    });
    return { project, points: path.map(p => {
      const { cx, cy } = project(p);
      return cx.toFixed(1) + "," + cy.toFixed(1);
    }).join(" ") };
  }, [path]);
  return (
    <View style={{ backgroundColor: colors.terraFaintBg, borderRadius: 18, overflow: "hidden" }}>
      <Svg width="100%" height={158} viewBox="0 0 320 164" accessible={false}>
        <Path d="M14 10V154M46 10V154M78 10V154M110 10V154M142 10V154M174 10V154M206 10V154M238 10V154M270 10V154M302 10V154M6 18H314M6 50H314M6 82H314M6 114H314M6 146H314" stroke="#C9D7D7" />
        <Polyline points={points} stroke="#FFFFFF" strokeWidth={10} strokeLinejoin="round" fill="none" />
        <Polyline points={points} stroke={colors.terraDeep} strokeWidth={5} strokeLinejoin="round" fill="none" />
        <Circle {...project(path[0])} r={7} fill="white" stroke={colors.terraDeep} strokeWidth={4} />
        <Circle {...project(path[path.length - 1])} r={9} fill={colors.red} stroke="white" strokeWidth={3} />
        <Circle {...project(step)} r={15} fill={colors.green} opacity={.22} />
        <Circle {...project(step)} r={7} fill={colors.green} stroke="white" strokeWidth={2} />
        {position && <Circle {...project(position)} r={8} fill="#1764DD" stroke="white" strokeWidth={3} />}
      </Svg>
      <Text style={{ color: colors.terraDeep, fontFamily: font.bodyBold, position: "absolute", top: 8, right: 10 }}>N ↑</Text>
    </View>
  );
}
