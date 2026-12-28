import React, { forwardRef } from "react";
import {
  Pressable as Base, Switch as BaseSwitch, type PressableProps, type SwitchProps,
  type View, type GestureResponderEvent,
} from "react-native";
import { activateControl } from "../lib/speech";
import { cue } from "../lib/haptics";

function labelOf(children: React.ReactNode): string {
  for (const child of React.Children.toArray(children)) {
    if (typeof child === "string" && child.trim()) return child.trim();
    if (React.isValidElement<{ children?: React.ReactNode }>(child)) {
      const nested = labelOf(child.props.children);
      if (nested) return nested;
    }
  }
  return "";
}

type Props = PressableProps & { spokenLabel?: string | false };
export const Pressable = forwardRef<View, Props>(function Pressable(props, ref) {
  const { spokenLabel, onPress, children, ...rest } = props;
  const label = rest.accessibilityLabel || (typeof children === "function" ? "" : labelOf(children));
  const checked = rest.accessibilityState?.checked;
  const suffix = rest.accessibilityRole === "switch" ? (checked ? " off" : " on") : "";
  function activate(event: GestureResponderEvent) {
    if (rest.disabled || !onPress) return;
    cue("tap");
    const line = spokenLabel === false ? "" : spokenLabel || (label ? label + suffix : "");
    activateControl(line, () => onPress(event));
  }
  return <Base {...rest} ref={ref} accessibilityLabel={label || undefined} onPress={onPress ? activate : undefined}
    aria-checked={rest["aria-checked"] ?? checked} aria-selected={rest["aria-selected"] ?? rest.accessibilityState?.selected}>
    {children}
  </Base>;
});

export function Switch({ onValueChange, ...props }: SwitchProps) {
  return <BaseSwitch {...props} onValueChange={value => {
    if (props.disabled) return;
    cue("tap");
    const label = props.accessibilityLabel;
    activateControl(label ? label + (value ? " on" : " off") : "", () => onValueChange?.(value));
  }} />;
}
