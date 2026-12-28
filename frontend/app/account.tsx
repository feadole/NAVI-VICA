import React, { useCallback, useState, useSyncExternalStore } from "react";
import {
  ActivityIndicator, Keyboard, ScrollView, StyleSheet, Text, TextInput, View,
} from "react-native";
import { Pressable } from "../components/Pressable";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, useFocusEffect } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Card, PillButton, Row, ScreenHeader } from "../components/ui";
import { colors, font, space, type } from "../theme";
import {
  authConfigured, emailAuth, getAccount, getAuthNotice, signOut, socialAuth, socialProviders, subscribeAuth,
} from "../lib/auth";
import { authError, providers, type SocialProvider } from "../lib/authCore";

const brandIcons = {
  google: "logo-google", github: "logo-github", apple: "logo-apple", azure: "logo-microsoft",
} as const satisfies Record<SocialProvider, keyof typeof Ionicons.glyphMap>;

const home = () => router.dismissTo("/home");

export default function Account() {
  const account = useSyncExternalStore(subscribeAuth, getAccount);
  const notice = useSyncExternalStore(subscribeAuth, getAuthNotice);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  useFocusEffect(useCallback(() => () => {
    setPassword("");
    setEmail("");
    setError("");
  }, []));

  async function run(action: () => Promise<void>) {
    if (busy) return;
    Keyboard.dismiss();
    setError("");
    setBusy(true);
    setPassword("");
    try {
      await action();
    } catch (err) {
      setError(account ? "Couldn’t sign out. Check your connection and try again." : authError(err));
    } finally {
      setBusy(false);
    }
  }

  function submit(link = false) {
    const address = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return setError("Enter your email address.");
    if (!link && !password) return setError("Enter your password.");
    if (!link && creating && password.length < 8) return setError("Use at least eight characters for your password.");
    void run(() => emailAuth(link ? "link" : creating ? "signUp" : "signIn", address, password));
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["top"]}>
      <ScreenHeader title="Account" onBack={() => router.canGoBack() ? router.back() : home()} />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <Card style={styles.card}>
          <View style={styles.icon}>
            <Ionicons name={account ? "person-circle" : "person-outline"} color={colors.terraDeep} size={30} />
          </View>
          <Text accessibilityRole="header" style={type.h2}>
            {account ? "You’re signed in" : authConfigured ? "Your VICA account" : "Guest profile"}
          </Text>
          {account && <Text style={type.bodyBold}>{account.email || account.name}</Text>}
          <Text style={type.body}>
            {account
              ? "Your profile on this device is separate from the guest profile. Sign out before lending your phone to someone else."
              : authConfigured
                ? "Sign in for your own profile on this device, or use VICA as a guest. Enter your password privately."
                : "Google and email sign-in aren’t connected in this build. You can talk to VICA and use the tools as a guest."}
          </Text>
          <Text style={type.sub}>Your local history and health entries stay on this device. Signing in does not move them to another phone.</Text>
        </Card>

        {busy && <ActivityIndicator accessibilityLabel="Working" size="large" color={colors.terraDeep} />}
        {!!error && <Text accessibilityRole="alert" style={[type.bodyBold, { color: colors.rose }]}>{error}</Text>}
        {notice && !error ? <Text accessibilityLiveRegion="polite" style={type.bodyBold}>{notice}</Text> : null}
        {account ? (
          <>
            <PillButton label="Open VICA" onPress={home} />
            {!busy && <PillButton label="Sign out on this device" kind="soft" onPress={() => run(signOut)} />}
          </>
        ) : (
          <>
            {authConfigured && !busy && <>
              {socialProviders.map(provider => (
                <PillButton key={provider} label={"Continue with " + providers[provider]} kind="soft"
                  icon={<Ionicons name={brandIcons[provider]} size={22} color={colors.ink} />}
                  onPress={() => run(() => socialAuth(provider))} />
              ))}
              <Card style={styles.card}>
                <Text style={type.h3}>{creating ? "Create an account" : "Sign in with email"}</Text>
                <Text style={type.bodyBold}>Email address</Text>
                <TextInput value={email} onChangeText={setEmail} accessibilityLabel="Email address"
                  autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address"
                  placeholder="name@example.com" placeholderTextColor={colors.muted} style={styles.input} />
                <Text style={type.bodyBold}>Password</Text>
                <TextInput value={password} onChangeText={setPassword} accessibilityLabel="Password"
                  secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete={creating ? "new-password" : "current-password"}
                  placeholder={creating ? "At least 8 characters" : "Your password"} placeholderTextColor={colors.muted}
                  returnKeyType="go" onSubmitEditing={() => submit()} style={styles.input} />
                <PillButton label={creating ? "Create account" : "Sign in"} onPress={() => submit()} />
                {!creating && <Pressable accessibilityRole="button" style={styles.link} onPress={() => submit(true)}>
                  <Text style={styles.linkText}>Email me a sign-in link</Text>
                </Pressable>}
                <Pressable accessibilityRole="button" style={styles.link} onPress={() => {
                  setCreating(!creating);
                  setPassword("");
                  setError("");
                }}>
                  <Text style={styles.linkText}>{creating ? "I already have an account" : "Create an account"}</Text>
                </Pressable>
              </Card>
            </>}
            {!busy && <PillButton label="Continue as guest" kind={authConfigured ? "outline" : "primary"} onPress={home} />}
            {!authConfigured && <Row title="Personalize this device" subtitle="Set your name and first shortcut"
              icon={<Ionicons name="options-outline" color={colors.terraDeep} size={22} />}
              right={<Ionicons name="chevron-forward" color={colors.muted} size={18} />}
              onPress={() => router.push("/setup")} />}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  body: { padding: space.screen, paddingTop: 8, paddingBottom: 40, gap: 14 },
  card: { padding: 18, gap: 12 },
  icon: { backgroundColor: colors.terraFaintBg, width: 52, height: 52, borderRadius: 18,
    alignItems: "center", justifyContent: "center" },
  input: { minHeight: 54, backgroundColor: colors.bg, color: colors.ink, fontFamily: font.body,
    fontSize: 17, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.fieldBorder, borderRadius: 15 },
  link: { minHeight: 46, justifyContent: "center" },
  linkText: { ...type.bodyBold, color: colors.terraDeep, textAlign: "center" },
});
