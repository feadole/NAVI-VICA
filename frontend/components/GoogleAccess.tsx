// The direct Google Identity Services button is web-only. Native builds use
// the system browser and the connected Supabase provider.
export type GoogleAccessProps = {
  clientId:string; prompt:number;
  onCredential:(token:string,nonce:string)=>void;
  beforePrompt:()=>void;
};
export function GoogleAccess(_props:GoogleAccessProps) {return null;}
