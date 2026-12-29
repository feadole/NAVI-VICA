import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

const issuer = "https://accounts.google.com";
const googleKeys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"), {timeoutDuration:8000});

// The account lives in this browser. Never use a locally verified profile
// as authorization for a server resource or to merge an email/password vault.
export async function googleProfile(credential:string, clientId:string, nonce:string, keys:JWTVerifyGetKey=googleKeys) {
  if (!clientId || !nonce || typeof credential!=="string" || credential.length>16384) throw new Error("Missing Google sign-in");
  const {payload:p} = await jwtVerify(credential, keys, {
    algorithms:["RS256"], issuer:[issuer,"accounts.google.com"], audience:clientId,
    maxTokenAge:"10m", clockTolerance:10, requiredClaims:["sub","exp","iat","nonce"],
  });
  if (p.nonce!==nonce || p.aud!==clientId || (p.azp!==undefined && p.azp!==clientId) ||
      p.email_verified!==true || typeof p.email!=="string" || !p.email.includes("@") ||
      typeof p.sub!=="string" || !/^[a-zA-Z0-9._-]{1,255}$/.test(p.sub)) {
    throw new Error("Invalid Google sign-in");
  }
  return {id:"google-web:"+p.sub, email:p.email,
    name:typeof p.given_name==="string"?p.given_name.trim().slice(0,40):""};
}
