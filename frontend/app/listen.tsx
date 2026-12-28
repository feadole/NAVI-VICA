import { Redirect } from "expo-router";

// Preserve older deep links while keeping one conversation and one recognizer.
export default function Listen() { return <Redirect href="/chat" />; }
