import {useEffect, useRef, useState} from "react";
import { AppState, Platform } from "react-native";
import { announceButtons, isSpeaking, speak, spokenFeedback, stop } from "./speech";

const web = Platform.OS === "web";
export const openingLine = "Hello, I’m VICA. Sign in or create an account here. For help, choose Talk to VICA or Chat.";

// Announce once, only on the visible welcome screen. Requests for microphone
// access must always come from a separate explicit action.
export function useOpeningGreeting(skip:boolean) {
  const interacted=useRef(false);
  const completed=useRef(false);
  const playing=useRef(false);
  const [blocked,setBlocked]=useState(false);
  function interrupt(){
    interacted.current=true;
    if(playing.current)stop();
    playing.current=false;
    setBlocked(false);
  }
  useEffect(()=>{
    if(skip){interacted.current=true;return;}
    let current=true;
    let timer:ReturnType<typeof setTimeout>;
    function visible(){
      return web?!document.hidden:AppState.currentState!=="background";
    }
    function attempt(){
      if(!current || interacted.current || completed.current || !visible() || isSpeaking() || !announceButtons())return;
      playing.current=true;
      speak(openingLine,{force:true,private:true,
        onDone(){playing.current=false;completed.current=true;},
        onStopped(){playing.current=false;},
        onError(){playing.current=false;if(current && !interacted.current && spokenFeedback())setBlocked(true);},
      });
    }
    function schedule(){
      clearTimeout(timer);
      if(visible())timer=setTimeout(attempt,260);
      else if(playing.current)stop();
    }
    function dismiss(){
      interacted.current=true;
      if(playing.current)stop();
      if(current)setBlocked(false);
    }
    if(web){
      document.addEventListener("visibilitychange",schedule);
      document.addEventListener("pointerdown",dismiss,true);
      document.addEventListener("keydown",dismiss,true);
    }
    const sub=AppState.addEventListener("change",schedule);
    schedule();
    return ()=>{
      current=false;
      clearTimeout(timer);
      sub.remove();
      if(web){
        document.removeEventListener("visibilitychange",schedule);
        document.removeEventListener("pointerdown",dismiss,true);
        document.removeEventListener("keydown",dismiss,true);
      }
      if(playing.current)stop();
    };
  },[skip]);
  return {blocked,interrupt,completed};
}
