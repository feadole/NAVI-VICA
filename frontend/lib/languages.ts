import catalog from "../assets/voice-packs.json";
import { getState } from "./store";

type Pack = {
  label:string; tts:string; phrases:Record<string,string[]>;
  labels: typeof catalog.en.labels; answers: typeof catalog.en.answers;
};
export const languages: Record<string, Pack> = catalog;
export function language() {
  return languages[getState().profile.language] || languages.en;
}

// Keep the greeting specific to what the phone can do without a cloud account.
const introductions:Record<string,string> = {
  en:"I’m VICA. Type or speak to me. I can show captions, help you read, plan a route or organize your care.",
  ru:"Я ВИКА, ваш помощник. Я могу прочитать текст, помочь с маршрутом или просто поговорить. Чем помочь?",
  tr:"Ben VICA. Size bir metin okuyabilir, yol tarifi verebilir veya sohbet edebilirim. Nasıl yardımcı olayım?",
  ar:"أنا فيكا. يمكنني قراءة النص لك أو مساعدتك في العثور على الطريق أو التحدث معك. كيف أساعدك؟",
  fr:"Je suis VICA. Je peux vous lire un texte, vous guider ou discuter avec vous. Comment puis-je vous aider ?",
  de:"Ich bin VICA. Ich kann vorlesen, den Weg zeigen oder mit Ihnen sprechen. Wie kann ich helfen?",
  es:"Soy VICA. Puedo leerte un texto, guiarte o conversar contigo. ¿Cómo puedo ayudarte?",
  pt:"Sou a VICA. Posso ler um texto para você, ajudar com o caminho ou conversar. Como posso ajudar?",
  zh:"我是维卡。我可以为您朗读、指路，或者陪您聊天。需要什么帮助？",
  ja:"ヴィカです。文章を読み上げたり、道案内をしたり、お話ししたりできます。何をお手伝いしましょうか？",
  ko:"저는 비카입니다. 글을 읽어 드리거나 길을 안내하고 대화할 수 있어요. 무엇을 도와드릴까요?",
  hi:"मैं विका हूँ। मैं आपको पढ़कर सुना सकती हूँ, रास्ता बता सकती हूँ या आपसे बात कर सकती हूँ। कैसे मदद करूँ?",
  it:"Sono VICA. Posso leggerti un testo, indicarti la strada o fare due chiacchiere. Come posso aiutarti?",
  nl:"Ik ben VICA. Ik kan voorlezen, de weg wijzen of een praatje maken. Hoe kan ik helpen?",
  sv:"Jag är VICA. Jag kan läsa högt, visa vägen eller prata med dig. Hur kan jag hjälpa dig?",
  pl:"Jestem VICA. Mogę przeczytać tekst, wskazać drogę lub porozmawiać. Jak mogę pomóc?",
  uk:"Я ВІКА. Можу прочитати текст, підказати дорогу або просто поговорити. Чим можу допомогти?",
  fa:"من ویکا هستم. می‌توانم متن را برایتان بخوانم، راه را نشان بدهم یا با شما گفتگو کنم. چطور کمک کنم؟",
};
export const introduction = () => introductions[getState().profile.language] || introductions.en;
