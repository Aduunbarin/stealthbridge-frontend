import {createHash,createHmac,createPublicKey,randomBytes,randomUUID,timingSafeEqual,verify as ed25519Verify} from "node:crypto";
import {Account,FeeBumpTransaction,Keypair,Operation,TransactionBuilder} from "@stellar/stellar-sdk";
import {canonicalStellarAccountAddress} from "./stellar-address";

export const TESTNET_PASSPHRASE="Test SDF Network ; September 2015";
export const CHALLENGE_COOKIE="sb_auth_challenge";
export const SESSION_COOKIE="sb_user_session";
const MESSAGE_PREFIX="Stellar Signed Message:\n";
const CHALLENGE_SECONDS=300;
const SESSION_SECONDS=7200;
type Challenge={type:"challenge";address:string;origin:string;nonce:string;expires:number;message:string};
type Session={type:"session";address:string;issued:number;expires:number;nonce:string;sid:string};
export type WalletIdentity={address:string;expires:number;sessionId:string};
const SESSION_ID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function authSecret():string|null{
 const value=process.env.STEALTHBRIDGE_WEB_SESSION_SECRET;
 return value&&Buffer.byteLength(value,"utf8")>=32?value:null;
}
export function isWalletSignInAvailable(){return authSecret()!==null;}
function signPayload(payload:Challenge|Session,secret:string):string{
 const body=Buffer.from(JSON.stringify(payload)).toString("base64url");
 const signature=createHmac("sha256",secret).update(body).digest("base64url");
 return body+"."+signature;
}
function readPayload(input:string|undefined,secret:string):unknown{
 if(!input||input.length>3072||input.split(".").length!==2)return null;
 const [body,tag]=input.split(".");
 if(!/^[A-Za-z0-9_-]+$/.test(body)||!/^[A-Za-z0-9_-]+$/.test(tag))return null;
 const expected=createHmac("sha256",secret).update(body).digest();
 const actual=Buffer.from(tag,"base64url");
 if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return null;
 try{return JSON.parse(Buffer.from(body,"base64url").toString("utf8")) as unknown;}catch{return null;}
}
function isRecord(input:unknown):input is Record<string,unknown>{
 return !!input&&typeof input==="object"&&!Array.isArray(input);
}
function validExpiry(expires:unknown,now:number,windowSeconds:number):expires is number{
 return Number.isSafeInteger(expires)&&Number(expires)>now&&Number(expires)<=now+windowSeconds;
}
export function createChallenge(address:string,origin:string,now=Math.floor(Date.now()/1000)){
 const secret=authSecret();
 const canonical=canonicalStellarAccountAddress(address);
 if(!secret||!canonical||!/^https?:\/\/[^/]+$/.test(origin))return null;
 const nonce=randomBytes(24).toString("base64url");
 const expires=now+CHALLENGE_SECONDS;
 const message=[
  "Sign in to StealthBridge",
  "Origin: "+origin,
  "Network: "+TESTNET_PASSPHRASE,
  "Account: "+canonical,
  "Nonce: "+nonce,
  "Expires: "+new Date(expires*1000).toISOString(),
  "Purpose: Access your workspace, manage preferences, save encrypted payment instructions and register pending business applications.",
  "No transaction, payment, approval or transfer is authorized."
 ].join("\n");
 const challenge:Challenge={type:"challenge",address:canonical,origin,nonce,expires,message};
 return {message,token:signPayload(challenge,secret),expires};
}
export function validatedChallenge(token:string|undefined,address:string,origin:string,now=Math.floor(Date.now()/1000)):Challenge|null{
 const secret=authSecret();
 if(!secret)return null;
 const item=readPayload(token,secret);
 if(!isRecord(item)||item.type!=="challenge"||item.origin!==origin||
  item.address!==canonicalStellarAccountAddress(address)||!validExpiry(item.expires,now,CHALLENGE_SECONDS)||
  typeof item.nonce!=="string"||!/^[A-Za-z0-9_-]{32}$/.test(item.nonce)||
  typeof item.message!=="string"||item.message.length>750||
  !item.message.includes("Nonce: "+item.nonce+"\n")||
  !item.message.includes("Account: "+item.address+"\n")||
  !item.message.includes("Origin: "+origin+"\n")||
  !item.message.includes("Network: "+TESTNET_PASSPHRASE+"\n")
 )return null;
 return item as Challenge;
}
function rawStellarPublicKey(address:string):Buffer|null{
 if(!canonicalStellarAccountAddress(address))return null;
 const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
 const bytes:number[]=[];
 let accumulator=0,bits=0;
 for(const letter of address){
  accumulator=(accumulator<<5)|alphabet.indexOf(letter);bits+=5;
  if(bits>=8){bits-=8;bytes.push((accumulator>>bits)&255);accumulator&=(1<<bits)-1;}
 }
 return bytes.length===35&&bytes[0]===48?Buffer.from(bytes.slice(1,33)):null;
}
function signedBytes(signature:string):Buffer|null{
 if(signature.length>200)return null;
 if(/^[a-fA-F0-9]{128}$/.test(signature))return Buffer.from(signature,"hex");
 if(/^[A-Za-z0-9+/]{86}==$/.test(signature)){
  const bytes=Buffer.from(signature,"base64");
  return bytes.length===64?bytes:null;
 }
 return null;
}
/** SEP-53 signing: Ed25519 over SHA-256("Stellar Signed Message:\\n"+message). */
export function verifyWalletMessage(address:string,message:string,signature:string):boolean{
 const key=rawStellarPublicKey(address);
 const bytes=signedBytes(signature);
 if(!key||!bytes||message.length>750)return false;
 const spki=Buffer.concat([Buffer.from("302a300506032b6570032100","hex"),key]);
 const digest=createHash("sha256").update(MESSAGE_PREFIX).update(message,"utf8").digest();
 try{return ed25519Verify(null,digest,createPublicKey({key:spki,format:"der",type:"spki"}),bytes);}catch{return false;}
}
/** A signed session cookie plus its random server-side session id (registered with the backend). */
export function createSession(challenge:Challenge,now=Math.floor(Date.now()/1000)):{token:string;sessionId:string;expires:number}|null{
 const secret=authSecret();
 if(!secret||!validExpiry(challenge.expires,now,CHALLENGE_SECONDS))return null;
 const sid=randomUUID();
 const expires=now+SESSION_SECONDS;
 return {token:signPayload({type:"session",address:challenge.address,issued:now,expires,
  nonce:randomBytes(16).toString("base64url"),sid},secret),sessionId:sid,expires};
}
export function readWalletSession(value:string|undefined,now=Math.floor(Date.now()/1000)):WalletIdentity|null{
 const secret=authSecret();
 if(!secret)return null;
 const item=readPayload(value,secret);
 if(!isRecord(item)||item.type!=="session"||typeof item.address!=="string"||
  !canonicalStellarAccountAddress(item.address)||!Number.isSafeInteger(item.issued)||
  Number(item.issued)>now+30||Number(item.issued)<now-SESSION_SECONDS-30||
  !validExpiry(item.expires,now,SESSION_SECONDS+30)||Number(item.expires)-Number(item.issued)!==SESSION_SECONDS||
  typeof item.nonce!=="string"||!/^[A-Za-z0-9_-]{22}$/.test(item.nonce)||
  typeof item.sid!=="string"||!SESSION_ID.test(item.sid))return null;
 return {address:item.address,expires:item.expires as number,sessionId:item.sid};
}
export const AUTH_COOKIE_OPTIONS={
 httpOnly:true as const,sameSite:"strict" as const,secure:process.env.NODE_ENV==="production",
 path:"/" as const,
};
export function validSameOrigin(request:Request){
 const supplied=request.headers.get("origin");
 const host=request.headers.get("host");
 if(!supplied||!host)return false;
 try{
  const from=new URL(supplied),destination=new URL(request.url);
  // Next/Vercel may normalize the internal Request URL to localhost while
  // preserving the public Host. Never trust caller-controlled forwarded hosts.
  if(from.protocol!=="http:"&&from.protocol!=="https:")return false;
  if(from.host!==host)return false;
  return destination.protocol===from.protocol||
   destination.hostname==="localhost"||destination.hostname==="127.0.0.1";
 }catch{return false;}
}

/*
 * SEP-10 style challenge transaction, for wallets that sign transactions but
 * not SEP-53 messages (e.g. Albedo, Rabet, hardware wallets, WalletConnect).
 *
 * The transaction is rebuilt deterministically from the HMAC-protected
 * challenge, so nothing is stored. Its source is the user's own account with
 * sequence number 0, which the network always rejects (txBAD_SEQ): it cannot
 * execute or charge a fee even if submitted. Its only operation is a SEP-10
 * style `manage_data "<host> auth" = nonce`, valid only inside the challenge's
 * five-minute time bounds.
 */
export function challengeTransactionXdr(challenge:Challenge):string|null{
 const tx=buildChallengeTransaction(challenge);
 return tx?tx.toXDR():null;
}
function buildChallengeTransaction(challenge:Challenge){
 try{
  const host=new URL(challenge.origin).host.slice(0,59);
  return new TransactionBuilder(new Account(challenge.address,"-1"),{
   fee:"100",networkPassphrase:TESTNET_PASSPHRASE,
   timebounds:{minTime:challenge.expires-CHALLENGE_SECONDS,maxTime:challenge.expires}
  }).addOperation(Operation.manageData({
   source:challenge.address,name:host+" auth",value:Buffer.from(challenge.nonce,"utf8")
  })).build();
 }catch{return null;}
}
/** Accepts a wallet-signed envelope only if it is exactly the challenge and the account key signed it. */
export function verifyChallengeTransaction(challenge:Challenge,signedXdr:string):boolean{
 if(typeof signedXdr!=="string"||signedXdr.length>4096||!/^[A-Za-z0-9+/]+={0,2}$/.test(signedXdr))return false;
 const expected=buildChallengeTransaction(challenge);
 if(!expected)return false;
 try{
  const signed=TransactionBuilder.fromXDR(signedXdr,TESTNET_PASSPHRASE);
  if(signed instanceof FeeBumpTransaction)return false;
  const hash=Buffer.from(signed.hash());
  if(!hash.equals(Buffer.from(expected.hash())))return false;
  const key=Keypair.fromPublicKey(challenge.address);
  const hint=Buffer.from(key.signatureHint());
  return signed.signatures.length>=1&&signed.signatures.length<=4&&signed.signatures.some(s=>
   Buffer.from(s.hint.toBytes()).equals(hint)&&key.verify(hash,s.signature.toBytes()));
 }catch{return false;}
}
