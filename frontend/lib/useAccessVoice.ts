import { useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import { allowSpeech, available, listen } from "./recognition";
import { safeInterimReply } from "./voiceCommands";
import { announceButtons, isSpeaking, onSpeech, speak, stop } from "./speech";

type Phase = "off" | "connecting" | "listening" | "speaking";

// This listener can only reach the signed-out command handler. No partials,
// transcript, speech history, profile data or credentials leave this screen.
export function useAccessVoice(command:(value:string)=>void, display:(value:string)=>void) {
  const [phase,setPhase] = useState<Phase>("off");
  const [audioProblem,setAudioProblem] = useState("");
  const input = useRef(command);
  const output = useRef(display);
  input.current = command;
  output.current = display;
  const active = useRef(false);
  const generation = useRef(0);
  const failures = useRef(0);
  const announceStart = useRef("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const abort = useRef<(() => void) | undefined>(undefined);

  function detach(){
    generation.current++;
    clearTimeout(timer.current);
    const close = abort.current;
    abort.current = undefined;
    close?.();
  }
  function end(){
    active.current = false;
    detach();
    stop();
    setPhase("off");
  }
  function say(message:string,intentional=false) {
    output.current(message);
    setAudioProblem("");
    speak(message,{private:true,force:true,intentional,onError:()=>{
      setAudioProblem("Audio didn’t play. Check your volume or use the message box.");
    }});
  }
  function blocked(message:string){
    end();
    say(message);
  }
  function retry(delay:number) {
    clearTimeout(timer.current);
    if (!active.current || isSpeaking() || abort.current) return;
    setPhase("connecting");
    const id = generation.current;
    timer.current = setTimeout(()=>{if (generation.current===id) begin();},delay);
  }
  function lost(code:string){
    detach();
    if (["not-allowed","permission-denied","service-not-allowed"].includes(code)) {
      blocked(Platform.OS==="web" ? "Microphone access is blocked. Open this page in Safari or Chrome and allow microphone access, or type here." :
        "Allow microphone and speech recognition in your phone settings, or type here.");
    } else if (code==="audio-capture") blocked("The microphone is busy. Close other recording apps and try again, or type here.");
    else if (code==="no-speech" || code==="speech-timeout") retry(550);
    else if (++failures.current<3) retry(780*failures.current);
    else blocked("I can’t connect to speech recognition. Check your connection, then try again or type here.");
  }
  function begin(){
    if(!active.current || isSpeaking() || abort.current) return;
    const id = ++generation.current;
    try {
      const close = listen({
        ready(){
          if (id!==generation.current) return;
          setPhase("listening");
          if (announceStart.current) {
            const ready = announceStart.current;
            announceStart.current = "";
            speak(ready,{force:true,private:true,control:true});
          }
        },
        partial(){ /* Never display a potentially private dictation. */ },
        interrupted(value){
          if (id!==generation.current) return;
          detach();
          const safe = safeInterimReply(value);
          // Never advance enrollment or verification using a partial turn.
          if (safe) input.current(safe);
          else say("I only caught part of that. Could you say it again?");
        },
        final(value){
          if (id!==generation.current) return;
          detach();
          failures.current = 0;
          input.current(value);
        },
        error(reason){ if(id===generation.current) lost(reason); },
      });
      if(id===generation.current) abort.current = close;
      else close();
    } catch { if(id===generation.current) lost("unavailable"); }
  }
  async function start(welcome=false){
    end();
    setAudioProblem("");
    if(!available()) {
      blocked(Platform.OS==="web" ? "This browser can’t listen. Open VICA in Safari or Chrome, or use your keyboard’s dictation button to send a message." :
        "Speech recognition is unavailable on this phone. Type your request here.");
      return;
    }
    active.current = true;
    announceStart.current = announceButtons() ? welcome ? "Hi, I’m VICA. I’m here, and I’m listening." : "I’m listening." : "";
    failures.current = 0;
    setPhase("connecting");
    const id = generation.current;
    try {
      // WebKit needs the first recognition call in the button gesture.
      if(Platform.OS!=="web"){
        const granted = await allowSpeech();
        if(id!==generation.current) return;
        if(!granted) return lost("permission-denied");
      }
      begin();
    } catch { if(id===generation.current) lost("unavailable"); }
  }
  useEffect(()=>{
    const off = onSpeech(event=>{
      if(!active.current) return;
      if(event.text) { detach(); setPhase("speaking"); }
      else retry(330);
    });
    function pause(){
      if(active.current) {
        end();
        output.current("The microphone is paused. Tap Talk to VICA to continue.");
      }
    }
    const sub = AppState.addEventListener("change",state=>{ if(state==="background") pause(); });
    const onHidden = ()=>{if(document.hidden) pause();};
    if(Platform.OS==="web") document.addEventListener("visibilitychange",onHidden);
    return ()=>{
      off(); sub.remove();
      if(Platform.OS==="web") document.removeEventListener("visibilitychange",onHidden);
      active.current = false;
      detach();
      stop();
    };
  },[]);
  return { phase, enabled:phase!=="off", active, start, end, say, audioProblem };
}
