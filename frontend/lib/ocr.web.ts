export const canScan = typeof Worker !== "undefined" && typeof WebAssembly !== "undefined";

const models: Record<string, string> = {
  en: "eng", ru: "rus", tr: "tur", ar: "ara", fr: "fra", de: "deu", es: "spa", pt: "por",
  zh: "chi_sim", ja: "jpn", ko: "kor", hi: "hin", it: "ita", nl: "nld", sv: "swe", pl: "pol", uk: "ukr", fa: "fas",
};

export async function scanText(uri: string, language: string, signal: AbortSignal): Promise<string> {
  if (signal.aborted) return "";
  if (!canScan || !/^(blob:|data:image\/)/.test(uri)) throw new Error("Local image required");
  // Resolve the browser-only build on demand. Do not let Metro import the
  // Node.js worker implementation or load OCR models at app startup.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createWorker }: typeof import("tesseract.js") = require("tesseract.js/dist/tesseract.min.js");
  const model = models[language] || "eng";
  const worker = await createWorker(model === "eng" ? model : [model, "eng"], undefined, {
    errorHandler: () => {}, // The rejected worker promise is handled by the reader.
  });
  if (signal.aborted) {
    await worker.terminate();
    return "";
  }
  // A terminated engine will not resolve its in-flight recognize promise.
  let cancel: () => void;
  const cancelled = new Promise<string>(resolve => {
    cancel = () => resolve("");
    signal.addEventListener("abort", cancel, { once: true });
  });
  try {
    const result = worker.recognize(uri, { rotateAuto: true }).then(({ data }) => data.text.trim());
    return await Promise.race([cancelled, result]);
  } finally {
    signal.removeEventListener("abort", cancel!);
    await worker.terminate();
  }
}
