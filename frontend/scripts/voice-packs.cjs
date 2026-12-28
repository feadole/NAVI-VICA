// Compile the repository's speech strings into a self-contained app asset.
// Run in the full checkout when the shared language packs change.
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const web = path.resolve(__dirname, "./languages");
const context = vm.createContext({});
const read = name => fs.readFileSync(path.join(web, name), "utf8");
vm.runInContext(read("i18n.js") + "\nthis.catalog = I18N;", context);
for (const file of fs.readdirSync(path.join(web, "lang")).filter(x => x.endsWith(".js"))) {
  vm.runInContext(read("lang/" + file), context);
}
const take = (obj, keys) => Object.fromEntries(keys.split(" ").filter(k => obj?.[k]).map(k => [k, obj[k]]));
const result = {};
for (const [code, pack] of Object.entries(context.catalog)) {
  result[code] = {
    label: pack.label, tts: pack.tts,
    phrases: take(pack.kw, "stop_everything sos repeat_last speak_slower speak_faster text_bigger text_smaller read_document eyes_look navigate_home navigate_stop find_pharmacy open_all open_account open_health open_settings open_alarms open_chat open_nav go_home"),
    labels: take(pack.t, "tileRead tileChat tileDetect tileNav tileAlarms tileSos tileSettings barRepeat barHome yes greetHi daypartMorning daypartAfternoon daypartEvening statusListening statusSpeaking"),
    answers: take(pack.chat, "time date joke hello howareyou thanks"),
  };
}
fs.writeFileSync(path.resolve(__dirname, "../assets/voice-packs.json"), JSON.stringify(result, null, 2) + "\n");
