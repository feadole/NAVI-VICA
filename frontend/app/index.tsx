import { Redirect } from "expo-router";

// The first screen is useful before a profile or permissions exist.
export default function Start() {
  return <Redirect href="/home" />;
}
