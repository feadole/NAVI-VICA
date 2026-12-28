import React from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import paths from "../assets/web-icons.json";

// Some iPhone webviews can load the page but fail to load the icon font.
// Inline the original vector outlines so essential controls always have a shape.
// License and attribution are included in public/ionicons-license.txt.
type Props = {
  name: keyof typeof paths;
  size?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
};

function Ionicons({ name, size = 24, color = "currentColor", style }: Props) {
  return (
    <View aria-hidden style={[{ width: size, height: size, flexShrink: 0 }, style]}>
      <Svg width={size} height={size} viewBox="0 0 512 512" focusable={false}>
        <Path fill={color} d={paths[name] || paths.help} />
      </Svg>
    </View>
  );
}

// _layout also spreads this field into the native font registry.
Ionicons.font = {};
export default Ionicons;
