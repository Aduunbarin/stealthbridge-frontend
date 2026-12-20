#!/usr/bin/env node
// Self-contained public marketing verification. No backend, wallet or real funds.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {setTimeout as delay} from "node:timers/promises";
const PORT=3198,BASE="http://127.0.0.1:"+PORT;
const server=spawn(process.execPath,
 ["./node_modules/next/dist/bin/next","start","-p",String(PORT),"-H","127.0.0.1"],
 {env:{...process.env,STEALTHBRIDGE_API_URL:""},stdio:["ignore","pipe","pipe"]});
let logs="";
for(const stream of [server.stdout,server.stderr])stream.on("data",chunk=>{logs+=chunk.toString().slice(-2500);});
async function expectPage(path,words){
 const response=await fetch(BASE+path,{redirect:"manual",signal:AbortSignal.timeout(10000)});
 assert.equal(response.status,200,path+" must be publicly available");
 const html=await response.text();
 for(const phrase of words)assert.ok(html.toLowerCase().includes(phrase.toLowerCase()),path+" missing "+phrase);
 assert.match(html,/href="https:\/\/github\.com\/stealthbridge-labs"/,path+" links to GitHub");
 assert.match(html,/<link rel="canonical" href="https:\/\/stealthbridge\.vercel\.app[^"]*"/,path+" has a canonical URL");
 assert.match(html,/<meta property="og:image"/,path+" has an Open Graph image");
 assert.doesNotMatch(html,/\b(concept|imagining|research)\b/i,path+" uses concept/research copy");
 assert.doesNotMatch(html,/href="[^"]*ROADMAP\.md"/i,path+" sends visitors to developer roadmap");
 assert.doesNotMatch(html,/href="\/preview\//i,path+" links to internal previews");
 console.log("PASS product page "+path+" (200; content; canonical; og:image; GitHub link)");
}
try{
 let ready=false;
 for(let attempt=0;attempt<70;attempt++){
  if(server.exitCode!==null)throw new Error("Next.js exited before readiness");
  try{const res=await fetch(BASE+"/",{signal:AbortSignal.timeout(800)});if(res.ok){ready=true;break;}}catch{}
  await delay(300);
 }
 assert.ok(ready,"Server failed to start: "+logs);
 await expectPage("/",["StealthBridge","Move value.","Not exposure.","Hidden by the shielded pool","Public on Stellar","Live on Stellar Testnet. No real money.","href=\"/app\"","href=\"/send\"","href=\"/business\"","href=\"/developers\"","href=\"/privacy\""]);
 await expectPage("/send",["StealthBridge Send","Close to home.","Across borders.","Recipient hidden","Amount hidden","Varial (formerly Freighter)","Coming next","EURC","USDC"]);
 await expectPage("/business",["StealthBridge Business","Create a business workspace","Live on Testnet","Coming next","Team and roles","API keys and webhooks","Private payouts and approvals"]);
 await expectPage("/developers",["Build private","stablecoin payments.","npm i @stealthbridge/sdk","canonicalStellarAccountAddress","stealthbridge-contracts","Apache-2.0","https://www.npmjs.com/package/@stealthbridge/sdk"]);
 await expectPage("/privacy",["What the ledger sees.","Stellar Private Payments","unaudited developer preview","Deposit","Withdraw"]);
 await expectPage("/docs",["Payment guides","Getting started","Deposits and withdrawals are public","Recovery","Business basics","npm i @stealthbridge/sdk","Webhook delivery","stealthbridge-sdk/tree/main/examples/nextjs-starter","stealthbridge-sdk/tree/main/examples/node"]);
 const login=await (await fetch(BASE+"/login")).text();
 for(const phrase of ["Connect your wallet","Stellar Testnet","Connect a Stellar wallet"])assert.ok(login.includes(phrase),"/login missing "+phrase);
 console.log("PASS /login");
 const sitemap=await (await fetch(BASE+"/sitemap.xml")).text();
 for(const path of ["/send","/business","/developers","/privacy","/status","/docs"])assert.ok(sitemap.includes("https://stealthbridge.vercel.app"+path+"<"),"sitemap missing "+path);
 console.log("PASS sitemap lists every public page");
 const platform=await fetch(BASE+"/platform",{redirect:"manual"});
 assert.equal(platform.status,308,"/platform redirects permanently");
 assert.equal(new URL(platform.headers.get("location"),BASE).pathname,"/developers");
 console.log("PASS /platform -> /developers");
 const logo=await fetch(BASE+"/brand/stealthbridge-symbol.svg");
 assert.equal(logo.status,200,"Logo asset must exist");
 for(const path of ["/routes","/explorer","/wallet","/preview","/preview/send","/api/bridge/v1/network"]){
  const response=await fetch(BASE+path,{redirect:"manual"});
  assert.equal(response.status,404,path+" was removed in the confidential reset");
  console.log("PASS removed route "+path);
 }
 console.log("PASS public site ready");
}catch(e){
 console.error("Marketing verification FAILED",e);
 console.error(logs.slice(-5000));
 process.exitCode=1;
}finally{
 server.kill("SIGTERM");await delay(300);if(server.exitCode===null)server.kill("SIGKILL");
}
