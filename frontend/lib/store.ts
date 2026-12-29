/* Scoped storage for cloud and encrypted device profiles. Old guest records stay separate. */
import AsyncStorage from "@react-native-async-storage/async-storage";

export type Contact = { id: string; name: string; phone: string; relation?: string };
export type Medicine = {
  id: string; name: string; hour: number; minute: number;
  takenToday?: boolean; lastTaken?: number; notificationId?: string;
};
export type Vitals = { pulse: number | null; sys: number | null; dia: number | null; at: number | null; source: "bracelet" | "manual" | null };
export type Profile = {
  care?: import("./care").CareData;
  phrases?: string[];
  communicationLocale?: string;
  checkInAt?: number;
  name: string; conditions: string[]; language: string;
  textScale: number; voiceRate: number; setupDone: boolean;
  permissions: Record<string, boolean>;
  braceletName?: string | null;
  homeAddress?: string;
  firstTool?: string;
  fallDetectionEnabled?: boolean;
  voiceReplies?: boolean;
  voiceName?: "Veeka" | "Vaika";
  webVoice?: string;
  announceButtons?: boolean;
  hapticFeedback?: boolean;
  impactAlerts?: boolean;
  stepLengthCm?: number;
  listenOnLaunch?: boolean;
  allowLockScreen?: boolean;
  offlineChatEnabled?: boolean;
  careProfile?: "mobility" | "vision" | "cognitive" | "health";
  companionSetup?: string;
  faceMode?: "face" | "text" | "hands" | "both";
  companionVoice?: boolean;
  companionBuzz?: boolean;
};

export type AppState = {
  profile: Profile;
  medicines: Medicine[];
  contacts: Contact[];
  vitals: Vitals;
  vitalsLog: { at: number; source?: "manual"; pulse?: number; sys?: number; dia?: number }[];
  events: { at: number; kind: string; detail?: string }[];
};

const KEY = "navi-vica-state-v1";

export const defaultState: AppState = {
  profile: {
    name: "", conditions: [], language: "en",
    textScale: 1, voiceRate: 1, setupDone: false, permissions: {},
    braceletName: null,
  },
  medicines: [],
  contacts: [],
  vitals: { pulse: null, sys: null, dia: null, at: null, source: null },
  vitalsLog: [],
  events: [],
};

// Hermes versions without structuredClone must also boot offline.
const freshState = (): AppState => JSON.parse(JSON.stringify(defaultState));
let state = freshState();
let activeKey = KEY;
let generation = 0;
let loading: Promise<AppState> | undefined;
let loaded = false;
type Vault = { seal: (json:string) => Promise<string>; open: (sealed:string) => Promise<string> };
let activeVault: Vault | undefined;
let saveWarning = false;
export const getSaveWarning = () => saveWarning;
export function lockProfile() {
  generation++;
  activeKey = "";
  activeVault = undefined;
  loaded = false;
  loading = undefined;
  state = freshState();
  saveWarning = false;
  listeners.forEach(listener => listener(state));
}
const writes = new Map<string, Promise<void>>();
const listeners = new Set<(s: AppState) => void>();

// Capture before asking for permissions, awaiting an alarm or starting a
// device operation. Signing out and back in also invalidates the old work.
export function captureProfile() {
  const start = generation;
  return () => start === generation && !loading && !!activeKey;
}

export function loadState(account?: { id: string; name: string; vault?: Vault } | null): Promise<AppState> {
  const key = account?.id ? KEY + ".account." + encodeURIComponent(account.id) : KEY;
  if (activeKey === key) {
    if (loading) return loading;
    if (loaded) return Promise.resolve(state);
  }
  const revision = ++generation;
  activeKey = key;
  saveWarning = false;
  const vault = activeVault = account?.vault;
  loaded = false;
  state = freshState();
  state.profile.name = account?.name || "";

  loading = (async () => {
    await writes.get(key);
    try {
      const raw = await AsyncStorage.getItem(key);
      if (revision !== generation) return state;
      if (raw) {
        const saved = JSON.parse(vault ? await vault.open(raw) : raw);
        if (revision !== generation) return state;
        state = { ...state, ...saved, profile: { ...state.profile, ...saved.profile } };
      }
    } catch {
      if (revision !== generation) return state;
      // Do not replace encrypted records with defaults on a failed read.
      loading = undefined;
      activeKey = "";
      activeVault = undefined;
      throw new Error("Couldn’t open the saved profile.");
    }
    if (revision !== generation) return state;
    loaded = true;
    loading = undefined;
    listeners.forEach(listener => listener(state));
    return state;
  })();
  listeners.forEach(listener => listener(state));
  return loading;
}

export function getState(): AppState { return state; }

export function setState(patch: Partial<AppState> | ((s: AppState) => Partial<AppState>)) {
  if (loading || !activeKey) return;
  const key = activeKey;
  const vault = activeVault;
  const revision = generation;
  const p = typeof patch === "function" ? patch(state) : patch;
  state = { ...state, ...p };
  const json = JSON.stringify(state);
  // Keep rapid edits in order and finish writes before this profile reloads.
  const saved = (writes.get(key) ?? Promise.resolve())
    .then(async () => {
      const encoded = vault ? await vault.seal(json) : json;
      await AsyncStorage.setItem(key, encoded);
      if (generation === revision && saveWarning) {
        saveWarning = false;
        listeners.forEach(listener => listener(state));
      }
    }).catch(() => {
      if (generation !== revision) return;
      saveWarning = true;
      listeners.forEach(listener => listener(state));
    });
  writes.set(key, saved);
  void saved.then(() => { if (writes.get(key) === saved) writes.delete(key); });
  listeners.forEach(listener => listener(state));
}

export async function flushProfile() {
  const key = activeKey;
  await writes.get(key);
  return key === activeKey && !saveWarning;
}

export function subscribe(fn: (s: AppState) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function logEvent(kind: string, detail?: string) {
  setState((s) => ({ events: [...s.events.slice(-199), { at: Date.now(), kind, detail }] }));
}

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// A medicine checked off yesterday becomes available again on the next local day.
export function refreshMedicines() {
  const today = new Date().toDateString();
  const stale = (m: Medicine) => m.takenToday && (!m.lastTaken || new Date(m.lastTaken).toDateString() !== today);
  if (state.medicines.some(stale)) {
    setState({ medicines: state.medicines.map(m => stale(m) ? { ...m, takenToday: false } : m) });
  }
}
