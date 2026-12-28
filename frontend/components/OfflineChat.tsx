import React, { useState, useSyncExternalStore } from "react";
import { Linking, Platform, Text, View } from "react-native";
import { Pressable } from "./Pressable";
import { Card, PillButton, SectionLabel } from "./ui";
import { colors, type } from "../theme";
import { getState, subscribe } from "../lib/store";
import {
  cancelDownload, disableOffline, enableOffline, getOfflineStatus, removeOffline, subscribeOffline, supportsOffline,
} from "../lib/localChat";

const native = Platform.OS !== "web";
const modelInfo = "https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF";

export function OfflineChat() {
  const enabled = useSyncExternalStore(subscribe, () => !!getState().profile.offlineChatEnabled);
  const status = useSyncExternalStore(subscribeOffline, getOfflineStatus);
  const [removing, setRemoving] = useState(false);
  const supported = supportsOffline();
  const working = status.phase !== "idle";
  const start = native ? status.installed ? "Use downloaded model" : "Download and enable · 491 MB" : "Enable browser model";
  const progress = status.phase === "checking" ? "Checking this device…"
    : (status.phase === "verifying" ? "Verifying file" : "Downloading") + " · " + status.progress + "%";

  return (
    <Card style={{ padding: 16, gap: 12 }}>
      <SectionLabel>On-device chat</SectionLabel>
      <Text style={type.bodyBold}>{enabled ? "On for this profile" : "Off"}</Text>
      <Text style={type.body}>
        {native
          ? "Optional Qwen2.5 0.5B Instruct. Downloads once from Hugging Face. Chats run on this phone and can be slow."
          : "Use a model already available in your browser. VICA won’t download one here."}
      </Text>
      <Text style={type.sub}>Only your current message and the previous on-device exchange are used. Answers can be wrong. Never rely on them for medicine, navigation or emergencies.</Text>
      {!supported && <Text style={type.body}>{native
        ? "Local chat needs a compatible native build and a 64-bit phone."
        : "This browser has no built-in language model. Voice commands still work."}</Text>}
      {working ? (
        <>
          <Text style={type.bodyBold} accessibilityLiveRegion="polite">{progress}</Text>
          <PillButton label="Cancel" kind="soft" onPress={cancelDownload} />
        </>
      ) : (
        <>
          {!!status.note && <Text style={type.bodyBold} accessibilityLiveRegion="polite">{status.note}</Text>}
          {enabled ? <PillButton label="Turn off on-device chat" kind="soft" onPress={disableOffline} />
            : supported && !removing && <PillButton label={start} onPress={enableOffline} />}
          {native && status.installed && (
            removing ? (
              <View style={{ gap: 10 }}>
                <Text style={type.body}>Remove the model file for all profiles on this device?</Text>
                <PillButton label="Remove model" kind="red" onPress={() => { removeOffline(); setRemoving(false); }} />
                <PillButton label="Keep model" kind="soft" onPress={() => setRemoving(false)} />
              </View>
            ) : <PillButton label="Remove downloaded model" kind="soft" onPress={() => setRemoving(true)} />
          )}
        </>
      )}
      {native && <Pressable accessibilityRole="link" style={{ minHeight: 44, justifyContent: "center" }}
        onPress={() => Linking.openURL(modelInfo).catch(() => {})}>
        <Text style={[type.bodyBold, { color: colors.terraDeep }]}>Qwen model details · Apache 2.0</Text>
      </Pressable>}
    </Card>
  );
}

export default OfflineChat;
