import { createResponder, enableWith, type ModelMessage } from "./localChatSession";
export {
  clearLocalChat, disableOffline, disableOffline as removeOffline, cancelDownload, getOfflineStatus, subscribeOffline,
} from "./localChatSession";

type ModelSession = { prompt(text: string, options: { signal: AbortSignal }): Promise<string>; destroy(): void };
type Model = {
  availability(): Promise<"available" | "unavailable" | "downloadable" | "downloading">;
  create(options: { signal: AbortSignal; initialPrompts: ModelMessage[] }): Promise<ModelSession>;
};
const builtIn = () => (globalThis as typeof globalThis & { LanguageModel?: Model }).LanguageModel;
export const supportsOffline = () => !!builtIn();

export function enableOffline() {
  return enableWith(async () => await builtIn()?.availability() === "available"
    ? null : "A ready-to-use model isn’t available in this browser. No download started.");
}

export const localReply = createResponder(async (messages, signal) => {
  const model = builtIn();
  if (!model || await model.availability() !== "available" || signal.aborted) return null;
  const question = messages[messages.length - 1].content;
  const session = await model.create({ initialPrompts: messages.slice(0, -1), signal });
  try {
    if (signal.aborted) return null;
    return await session.prompt(question, { signal });
  } finally {
    session.destroy();
  }
});
