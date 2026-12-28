// ISO 639-1 identifiers. Locale names come from the user's browser.
// A locale requests a voice or recognizer, it never translates the message.
const codes="aa ab ae af ak am an ar as av ay az ba be bg bh bi bm bn bo br bs ca ce ch co cr cs cu cv cy da de dv dz ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht hu hy hz ia id ie ig ii ik io is it iu ja jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my na nb nd ne ng nl nn no nr nv ny oc oj om or os pa pi pl ps pt qu rm rn ro ru rw sa sc sd se sg si sk sl sm sn so sq sr ss st su sv sw ta te tg th ti tk tl tn to tr ts tt tw ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zu".split(" ");
export function localeTag(input:string) {
  const clean=input.trim().replaceAll("_","-");
  if(!/^[a-z]{2,3}(?:-[a-z]{4})?(?:-[a-z]{2}|-\d{3})?$/i.test(clean))return;
  try {
    const tag=new Intl.Locale(clean);
    const name=new Intl.DisplayNames("en",{type:"language",fallback:"none"}).of(tag.language);
    if(!name)return;
    const region=tag.region || tag.maximize().region;
    return region && !tag.region ? tag.baseName+"-"+region : tag.baseName;
  } catch {return;}
}

export function localeLabel(code:string) {
  try {
    return new Intl.DisplayNames(["en"],{type:"language"}).of(code)||code;
  } catch {return code;}
}

export const searchKey=(s:string)=>s.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"").trim();
export function communicationLanguages(extra:string[]) {
  const options=new Map<string,{tag:string,label:string,search:string}>();
  for (const code of [...codes,...extra]) {
    const tag=localeTag(code);
    if(!tag || options.has(tag))continue;
    const label=localeLabel(tag);
    let nativeName="";
    try {nativeName=new Intl.DisplayNames([tag],{type:"language"}).of(tag) || "";}catch{}
    options.set(tag,{tag,label,search:searchKey([label,tag,nativeName].join(" "))});
  }
  return [...options.values()].sort((a,b)=>a.label.localeCompare(b.label));
}
