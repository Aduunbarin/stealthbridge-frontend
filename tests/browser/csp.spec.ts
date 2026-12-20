import {expect,test,type Page} from "@playwright/test";
import {createHash,sign,type KeyObject} from "node:crypto";
import {readFileSync} from "node:fs";
import {signIn} from "./instruction-auth-helper";

/**
 * The Content-Security-Policy (src/lib/csp.ts, set per request by src/proxy.ts):
 * it is sent on every page with a fresh nonce, it never allows inline or
 * eval'd scripts, and the main flows run without a single violation,
 * including the wallet picker and the pinned upstream client's WebAssembly
 * and workers on /app (Document-Isolation-Policy kept).
 */
async function watchViolations(page:Page){
 await page.addInitScript(()=>{
  const w=window as unknown as {__cspViolations:string[]};
  w.__cspViolations=[];
  document.addEventListener("securitypolicyviolation",(e)=>w.__cspViolations.push(`${e.violatedDirective} ${e.blockedURI} ${e.sourceFile}:${e.lineNumber}`));
 });
 const consoleErrors:string[]=[];
 page.on("console",(m)=>{if(m.type()==="error"&&/Content Security Policy|Content-Security-Policy/i.test(m.text()))consoleErrors.push(m.text());});
 return async()=>{
  const fromPage=await page.evaluate(()=>(window as unknown as {__cspViolations?:string[]}).__cspViolations??[]).catch(()=>[]);
  return [...fromPage,...consoleErrors];
 };
}

function directives(policy:string){
 return Object.fromEntries(policy.split(";").map((d)=>d.trim().split(/\s+/)).filter((p)=>p[0]).map(([k,...v])=>[k,v]));
}

test("every page sends a strict policy with a fresh nonce",async({page})=>{
 const nonces=new Set<string>();
 for(const path of ["/","/send","/business","/developers","/privacy","/status","/login"]){
  const res=await page.goto(path);
  const policy=res?.headers()["content-security-policy"]??"";
  const d=directives(policy);
  expect(d["script-src"],path).toEqual(expect.arrayContaining(["'self'","'wasm-unsafe-eval'"]));
  expect(d["script-src"],path).not.toContain("'unsafe-inline'");
  expect(d["script-src"],path).not.toContain("'unsafe-eval'");
  expect(d["object-src"],path).toEqual(["'none'"]);
  expect(d["base-uri"],path).toEqual(["'none'"]);
  expect(d["frame-ancestors"],path).toEqual(["'none'"]);
  expect(d["worker-src"],path).toEqual(["'self'","blob:"]);
  expect(d["connect-src"],path).not.toContain("*");
  const nonce=d["script-src"].find((s:string)=>s.startsWith("'nonce-"))??"";
  expect(nonce,path).toBeTruthy();
  nonces.add(nonce);
  // Next.js's own inline scripts carry the nonce (no inline script runs without it).
  const inline=await page.$$eval("script:not([src])",(els)=>els.map((e)=>e.nonce));
  expect(inline.length,path).toBeGreaterThan(0);
  for(const n of inline)expect(`'nonce-${n}'`,path).toBe(nonce);
 }
 expect(nonces.size).toBe(7);
});

test("the policy is enforced: an inline script without the nonce and an inline event handler are refused and reported",async({page})=>{
 const violations=await watchViolations(page);
 await page.goto("/");
 const ran=await page.evaluate(()=>{
  const w=window as unknown as {__injected?:boolean};
  const s=document.createElement("script");
  s.textContent="window.__injected=true";
  document.head.append(s);
  const img=document.createElement("img");
  img.setAttribute("onerror","window.__handler=true");
  img.src="data:,";
  document.body.append(img);
  return new Promise<{inline:boolean;handler:boolean}>((r)=>setTimeout(()=>r({inline:w.__injected===true,handler:(window as unknown as {__handler?:boolean}).__handler===true}),300));
 });
 // (eval can't be tested from here: DevTools evaluation is exempt. The header test checks 'unsafe-eval' is absent.)
 expect(ran).toEqual({inline:false,handler:false});
 await expect.poll(async()=>(await violations()).length).toBeGreaterThanOrEqual(2);
});

test("/app keeps Document-Isolation-Policy alongside the policy; /spp/ files get their own tight policy",async({page})=>{
 await signIn(page);
 const res=await page.goto("/app");
 expect(res?.headers()["document-isolation-policy"]).toBe("isolate-and-credentialless");
 expect(res?.headers()["content-security-policy"]).toContain("'wasm-unsafe-eval'");
 const asset=await page.request.get("/spp/js/index.js");
 const d=directives(asset.headers()["content-security-policy"]??"");
 expect(d["default-src"]).toEqual(["'none'"]);
 // Same connections as the page: the client's WebAssembly in a worker reads Stellar RPC and the history service.
 expect(d["connect-src"]).toEqual(directives(res?.headers()["content-security-policy"]??"")["connect-src"]);
 expect(d["script-src"]).not.toContain("'unsafe-eval'");
});

test("no violation on the public pages, /status and the sign-in page with the wallet picker open",async({page})=>{
 const violations=await watchViolations(page);
 for(const path of ["/","/send","/business","/developers","/privacy"]){
  await page.goto(path);
  await page.waitForLoadState("networkidle");
 }
 await page.goto("/status");
 await expect(page.getByTestId("overall")).toBeVisible();
 await page.goto("/login");
 await page.getByRole("button",{name:/Connect a Stellar wallet/}).click();
 // Stellar Wallets Kit's modal with every wallet the app offers (icons from the wallets' hosts).
 await expect(page.getByText(/xBull/).first()).toBeVisible({timeout:15_000});
 await page.waitForLoadState("networkidle");
 expect(await violations()).toEqual([]);
});

test("no violation on the app screens with the stand-in client",async({page})=>{
 test.setTimeout(90_000);
 await page.addInitScript(()=>{
  localStorage.setItem("@StellarWalletsKit/selectedModuleId","varial");
  const w=window as unknown as {__stealthbridgePrivateClient:unknown};
  w.__stealthbridgePrivateClient={
   network:"testnet",
   async connectSigner(walletId:string,signer:{address:string}){return {walletId,walletName:"Test wallet",address:signer.address,signMessage:true,signAuthEntry:true,keySource:"wallet-message",hardware:false};},
   async sync(){return {syncedThroughLedger:6100000,newReceipts:0};},
   async balances(){return {public:[],private:[{asset:"EURC",amount:"0"}],syncedThroughLedger:6100000};},
   async receipts(){return [];},
   async getShieldedAddress(){return {value:"sbz1:"+"a".repeat(64)+":"+"b".repeat(128),owner:"",registered:false};},
   async lastBackupAt(){return null;},
  };
 });
 const violations=await watchViolations(page);
 await signIn(page);
 for(const path of ["/app","/app/shield","/app/send","/app/receive","/app/withdraw","/app/activity","/app/settings","/app/business","/app/passkey/new"]){
  await page.goto(path);
  // Some screens poll, so wait for the page and its lazy chunks rather than an idle network.
  await page.waitForLoadState("load");
  await page.waitForTimeout(750);
 }
 await page.goto("/app");
 await page.getByRole("button",{name:"Unlock private balance"}).first().click();
 await expect(page.getByText("No private funds yet")).toBeVisible();
 expect(await violations()).toEqual([]);
});

test("the pinned upstream client runs under the policy on /app: WebAssembly, storage worker and prover worker",async({page})=>{
 test.setTimeout(90_000);
 const deployment=JSON.parse(readFileSync("src/lib/spp/deployments.testnet.json","utf8"));
 const violations=await watchViolations(page);
 await signIn(page);
 await page.goto("/app");
 const result=await page.evaluate(async(deployment)=>{
  const m=await import(/* webpackIgnore: true */ "/spp/js/index.js" as string);
  await m.default();
  const storage=await m.Storage.open({keyProvider:()=>new Uint8Array(32).fill(9),createNew:true,directory:".opfs-sahpool-encrypted-00000000-0000-0000-0000-00000000c5b0"});
  const lock=await (await fetch("/spp/dist/circuits/circuits.json")).json();
  const rpcUrl="https://soroban-testnet.stellar.org";
  const client=await m.Client.new({rpcUrl,storage,contractConfig:{...deployment,rpcUrl,networkPassphrase:"Test SDF Network ; September 2015"},
   circuitsBaseUrl:new URL("/spp/dist/circuits/",location.href).href,circuitLock:lock});
  const info=client.proverInfo();
  client.dispose();await storage.close();
  return {info,isolated:crossOriginIsolated};
 },deployment);
 // Document-Isolation-Policy makes /app isolated in Chromium, so the threaded prover starts too.
 expect(result.isolated).toBe(true);
 expect(result.info.mode).toBe("threaded");
 expect(await violations()).toEqual([]);
});

test("Unlock starts the real client from checked copies in memory, with no policy violation",async({page})=>{
 test.setTimeout(90_000);
 // Stellar stays out of it: this checks that the client starts, not that it syncs.
 await page.route("https://*.stellar.org/**",(r)=>r.abort());
 const violations=await watchViolations(page);
 let key!:KeyObject;
 const address=await signIn(page,"",(k)=>{key=k;});
 await page.exposeFunction("__walletSign",(m:string)=>sign(null,createHash("sha256").update("Stellar Signed Message:\n"+m).digest(),key).toString("base64"));
 await page.addInitScript((address)=>{
  const w=window as unknown as Record<string,unknown>&{__walletSign:(m:string)=>Promise<string>};
  w.__stealthbridgeTestSigner={address,signMessage:(m:string)=>w.__walletSign(m),signTransaction:async()=>{throw Error("not used");},signAuthEntry:async()=>{throw Error("not used");}};
 },address);
 const fromServer:string[]=[];
 page.on("worker",(w)=>{if(!w.url().startsWith("blob:"))fromServer.push(w.url());});
 await page.goto("/app");
 const worker=page.waitForEvent("worker",{predicate:(w)=>w.url().startsWith("blob:"),timeout:60_000});
 await page.getByRole("button",{name:"Unlock private balance"}).first().click();
 await worker;
 // With Stellar unreachable, the app says so once the client has started.
 await expect(page.getByText(/Stellar Testnet didn't answer|Something went wrong/).first()).toBeVisible({timeout:60_000});
 expect(fromServer).toEqual([]);
 expect(await violations()).toEqual([]);
});

test("a mismatched engine stops before wallet approval and offers a clean reload",async({page})=>{
 const violations=await watchViolations(page);
 const address=await signIn(page);
 let prompts=0, downloads=0;
 await page.exposeFunction("__unexpectedApproval",()=>{prompts++;});
 await page.addInitScript((address)=>{
  const w=window as unknown as Record<string,unknown>&{__unexpectedApproval:()=>Promise<void>};
  const refuse=async()=>{await w.__unexpectedApproval();throw Error("unexpected approval");};
  w.__stealthbridgeTestSigner={address,signMessage:refuse,signTransaction:refuse,signAuthEntry:refuse};
 },address);
 await page.route("**/spp/js/index.js",async route=>{
  downloads++;
  await route.fulfill({status:200,contentType:"application/javascript",body:"// unexpected file"});
 });
 await page.goto("/app");
 await page.getByRole("button",{name:"Unlock private balance"}).first().click();
 const panel=page.getByTestId("unlock-private").first();
 await expect(panel.getByRole("alert")).toContainText("Nothing was signed or sent");
 await expect(panel.getByRole("alert")).toContainText("Reload the page");
 await expect(panel.getByRole("button",{name:"Unlock private balance"})).toHaveCount(0);
 expect(downloads).toBeGreaterThan(0);
 expect(prompts).toBe(0);
 expect(await violations()).toEqual([]);
 await Promise.all([page.waitForEvent("load"),panel.getByRole("button",{name:"Reload page"}).click()]);
 await expect(page.getByRole("button",{name:"Unlock private balance"}).first()).toBeVisible();
 expect(prompts).toBe(0);
});
