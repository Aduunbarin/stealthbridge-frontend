import {expect,test,type Page} from "@playwright/test";
import {signIn} from "./instruction-auth-helper";

/**
 * The screens against a stand-in for the SDK's private client, injected on
 * the local test server only (window.__stealthbridgePrivateClient). The real
 * client is exercised on Testnet by the SDK's browser harness and the
 * contracts' spp_e2e.sh; here we check what the app shows and when.
 */
async function withFakeClient(page:Page,opts:{sendFails?:boolean;relayFails?:boolean;connectFails?:string;syncFails?:string;shieldFails?:string}={}){
 await page.addInitScript(({sendFails,relayFails,connectFails,syncFails,shieldFails})=>{
  const receipts:unknown[]=[];
  const priv={EURC:"0"};
  const wait=(ms:number)=>new Promise(r=>setTimeout(r,ms));
  const receipt=(kind:string,asset:string,amount:string,txHash:string)=>({id:txHash,kind,asset,amount,confirmedAt:new Date().toISOString(),ledger:6100000,txHash,
   rows:[{label:"Amount",value:`${amount} ${asset}`,visibility:kind==="shield"||kind==="withdraw"?"public":"private"}]});
  // As after a real sign-in: the kit remembers the chosen wallet.
  localStorage.setItem("@StellarWalletsKit/selectedModuleId","varial");
  const w=window as unknown as {__stealthbridgePrivateClient:unknown;__calls:string[]};
  w.__calls=[];
  w.__stealthbridgePrivateClient={
   network:"testnet",
   async connectSigner(walletId:string,signer:{address:string}){w.__calls.push(`connect:${walletId}`);if(connectFails)throw Object.assign(new Error(connectFails),{code:connectFails});return {walletId,walletName:"Test wallet",address:signer.address,signMessage:true,signAuthEntry:true,keySource:"wallet-message",hardware:false};},
   async sync(){w.__calls.push("sync");if(syncFails&&w.__calls.filter(c=>c==="sync").length>1)throw Object.assign(new Error(syncFails),{code:syncFails});return {syncedThroughLedger:6100000,newReceipts:0};},
   async balances(){return {public:[],private:[{asset:"EURC",amount:priv.EURC}],syncedThroughLedger:6100000};},
   async receipts(){return [...receipts];},
   async shield(asset:string,amount:string,o:{onProgress?:(e:unknown)=>void}){
    // A nasty raw message on purpose: it must never reach an error report.
    if(shieldFails)throw Object.assign(new Error(`proof failed for GABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUVW sending 12.50 ${asset} to sbz1:abcd https://x.test/?k=secret#frag`),{code:shieldFails});
    o.onProgress?.({stage:"proving",elapsedMs:3000});await wait(300);
    o.onProgress?.({stage:"awaiting-signature"});await wait(300);
    o.onProgress?.({stage:"awaiting-confirmation",txHash:"ab".repeat(32)});await wait(300);
    priv.EURC=amount;const r=receipt("shield",asset,amount,"ab".repeat(32));receipts.unshift(r);return r;
   },
   async sendPrivately(_to:string,asset:string,amount:string,o:{hideSender?:boolean}={}){
    if(sendFails)throw Object.assign(new Error("not registered"),{code:"INVALID_INPUT",message:"That account has not published a private address. Ask for their private address (sbz1:…)."});
    w.__calls.push(o.hideSender?"send:hidden":"send:own");
    if(o.hideSender&&relayFails)throw Object.assign(new Error("relay down"),{code:"RELAY_UNAVAILABLE"});
    const r={...receipt("private-send",asset,amount,"cd".repeat(32)),...(o.hideSender?{senderHidden:{submittedBy:"GRELAY"}}:{})};
    receipts.unshift(r);return r;
   },
   async getShieldedAddress(){return {value:"sbz1:"+"a".repeat(64)+":"+"b".repeat(128),owner:"",registered:false};},
   async lastBackupAt(){return null;},
  };
 },{sendFails:!!opts.sendFails,relayFails:!!opts.relayFails,connectFails:opts.connectFails??"",syncFails:opts.syncFails??"",shieldFails:opts.shieldFails??""});
}

test("balance stays locked until the wallet unlocks it, then shows the pool balance",async({page})=>{
 await withFakeClient(page);
 await signIn(page);
 await page.goto("/app");
 await expect(page.getByTestId("unlock-private").first()).toBeVisible();
 await expect(page.getByText("No private funds yet")).toHaveCount(0);
 await page.getByRole("button",{name:"Unlock private balance"}).first().click();
 await expect(page.getByText("No private funds yet")).toBeVisible();
 await expect(page.getByText("Up to date with ledger 6,100,000.")).toBeVisible();
 expect(await page.evaluate(()=>(window as unknown as {__calls:string[]}).__calls)).toEqual(["connect:varial","sync"]);
});

test("when the history service is missing, balance and activity say private payments are unavailable here",async({page})=>{
 await withFakeClient(page,{connectFails:"HISTORY_UNAVAILABLE"});
 await signIn(page);
 await page.goto("/app");
 await page.getByRole("button",{name:"Unlock private balance"}).first().click();
 const priv=page.locator('section[aria-labelledby="private-title"]');
 await expect(priv.getByRole("heading",{name:"Private balance unavailable"})).toBeVisible();
 await expect(priv).toContainText("the history service isn't available");
 await expect(page.getByRole("heading",{name:"Activity unavailable"})).toBeVisible();
 // No Unlock button that would only fail again, and no invented balance.
 await expect(page.getByRole("button",{name:"Unlock private balance"})).toHaveCount(0);
 await expect(page.getByText("No private funds yet")).toHaveCount(0);
 await page.getByRole("navigation",{name:"Product areas"}).getByRole("link",{name:"Activity"}).click();
 await expect(page).toHaveURL(/\/app\/activity$/);
 await expect(page.getByRole("heading",{name:"Activity",level:1})).toBeVisible();
 await expect(page.getByRole("heading",{name:"Activity unavailable"})).toBeVisible();
 // Wait until only the Activity page's Try again is on screen (the Balance page can linger during the transition).
 const retry=page.getByRole("button",{name:"Try again"});
 await expect(retry).toHaveCount(1);
 // Try again re-runs the unlock (still failing here).
 await retry.click();
 await expect(page.getByRole("heading",{name:"Activity unavailable"})).toBeVisible();
 expect((await page.evaluate(()=>(window as unknown as {__calls:string[]}).__calls)).filter(c=>c.startsWith("connect"))).toHaveLength(2);
});

test("history that doesn't match the pool's on-chain record hides the balance it had shown",async({page})=>{
 await withFakeClient(page,{syncFails:"HISTORY_MISMATCH"});
 await signIn(page);
 await page.goto("/app");
 await page.getByRole("button",{name:"Unlock private balance"}).first().click();
 await expect(page.getByText("No private funds yet")).toBeVisible();
 // The next check finds the synced history doesn't match the chain.
 await page.getByRole("button",{name:"Check for new payments"}).click();
 const priv=page.locator('section[aria-labelledby="private-title"]');
 await expect(priv.getByRole("heading",{name:"Private balance unavailable"})).toBeVisible();
 await expect(priv).toContainText("doesn't match what the private pool published");
 await expect(page.getByText("No private funds yet")).toHaveCount(0);
 await expect(page.getByText(/Up to date with ledger/)).toHaveCount(0);
});

test("adding funds shows honest progress and a receipt only after confirmation",async({page})=>{
 await withFakeClient(page);
 await signIn(page);
 await page.goto("/app/shield");
 await page.getByRole("textbox",{name:/How much test EURC/}).fill("2");
 await page.getByRole("button",{name:"Continue"}).click();
 const approve=page.getByRole("button",{name:"Approve in your wallet"});
 await expect(approve).toBeDisabled();
 await page.getByRole("button",{name:"Unlock private balance"}).click();
 await expect(approve).toBeEnabled();
 await approve.click();
 const progress=page.getByTestId("operation-progress");
 await expect(progress).toContainText(/Building the privacy proof on this device… \d+ s|Approve in your wallet|Waiting for Stellar to confirm/);
 await expect(page.getByTestId("confirmed-receipt")).toContainText("Confirmed on Stellar Testnet in ledger 6,100,000.");
 await expect(page.getByRole("link",{name:/Stellar Expert/})).toHaveAttribute("href",/abab/);
 // In-app navigation keeps the unlocked balance; the receipt is listed in Activity.
 await page.getByRole("navigation",{name:"Product areas"}).getByRole("link",{name:"Activity"}).click();
 await expect(page.getByTestId("receipt-list")).toContainText("Added to private balance");
});

test("a send the pool can't route shows the reason and sends nothing",async({page})=>{
 await withFakeClient(page,{sendFails:true});
 await signIn(page);
 await page.goto("/app/send");
 await page.getByRole("textbox",{name:"Who are you paying?"}).fill("GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5");
 await page.getByRole("button",{name:"Continue"}).click();
 await page.getByRole("textbox",{name:"How much?"}).fill("1");
 await page.getByRole("button",{name:"Continue"}).click();
 await page.getByRole("button",{name:"Unlock private balance"}).click();
 await page.getByRole("button",{name:"Approve and send privately"}).click();
 await expect(page.getByRole("alert").filter({hasText:"has not published a private address"})).toBeVisible();
 await expect(page.getByTestId("confirmed-receipt")).toHaveCount(0);
});

test("receive shows the private address and offers the public registration step",async({page})=>{
 await withFakeClient(page);
 await signIn(page);
 await page.goto("/app/receive");
 await page.getByRole("button",{name:"Unlock private balance"}).click();
 await expect(page.getByTestId("shielded-address")).toContainText("sbz1:aaaa");
 await expect(page.getByRole("button",{name:"Turn on private receiving"})).toBeVisible();
 await expect(page.getByText("This is a public step")).toBeVisible();
});

test("app pages send the prover isolation header, public pages don't",async({page})=>{
 await signIn(page);
 const app=await page.request.get("/app/send");
 expect(app.headers()["document-isolation-policy"]).toBe("isolate-and-credentialless");
 expect(app.headers()["cross-origin-opener-policy"]).toBeUndefined();
 const home=await page.request.get("/");
 expect(home.headers()["document-isolation-policy"]).toBeUndefined();
});

async function toReview(page:Page){
 await page.goto("/app/send");
 await page.getByRole("textbox",{name:"Who are you paying?"}).fill("GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5");
 await page.getByRole("button",{name:"Continue"}).click();
 await page.getByRole("textbox",{name:"How much?"}).fill("1");
 await page.getByRole("button",{name:"Continue"}).click();
 await page.getByRole("button",{name:"Unlock private balance"}).click();
}
const calls=(page:Page)=>page.evaluate(()=>(window as unknown as {__calls:string[]}).__calls.filter((c)=>c.startsWith("send:")));

test("Hide my address is on by default and the review says plainly who is visible",async({page})=>{
 await withFakeClient(page);
 await signIn(page);
 await toReview(page);
 await expect(page.getByRole("checkbox",{name:/Hide my address/})).toBeChecked();
 await expect(page.getByTestId("send-visibility")).toContainText("A shared StealthBridge relay address will appear on Stellar, not yours.");
 await page.getByRole("checkbox",{name:/Hide my address/}).uncheck();
 await expect(page.getByTestId("send-visibility")).toContainText("Anyone can see that your address made a private payment");
});

test("a hidden send gives a receipt marked sender hidden",async({page})=>{
 await withFakeClient(page);
 await signIn(page);
 await toReview(page);
 await page.getByRole("button",{name:"Approve and send privately"}).click();
 await expect(page.getByTestId("confirmed-receipt")).toBeVisible();
 expect(await calls(page)).toEqual(["send:hidden"]);
 await page.getByRole("navigation",{name:"Product areas"}).getByRole("link",{name:"Activity"}).click();
 await expect(page.getByTestId("receipt-list")).toContainText("Sender hidden");
});

test("if the relay is unavailable the app asks before sending from your own address",async({page})=>{
 await withFakeClient(page,{relayFails:true});
 await signIn(page);
 await toReview(page);
 await page.getByRole("button",{name:"Approve and send privately"}).click();
 const prompt=page.getByTestId("relay-fallback");
 await expect(prompt).toContainText("Send from your own address instead (visible on Stellar)?");
 await expect(page.getByTestId("confirmed-receipt")).toHaveCount(0);
 expect(await calls(page)).toEqual(["send:hidden"]); // nothing retried silently
 await prompt.getByRole("button",{name:"Send from my address"}).click();
 await expect(page.getByTestId("confirmed-receipt")).toBeVisible();
 expect(await calls(page)).toEqual(["send:hidden","send:own"]);
});

test("a failing operation sends exactly one scrubbed report, once per code, and the UI doesn't wait for it",async({page})=>{
 const reports:Record<string,unknown>[]=[];
 await page.addInitScript(()=>{(window as unknown as {__stealthbridgeReportErrors:boolean}).__stealthbridgeReportErrors=true;});
 await page.route("https://stealthbridge-backend.vercel.app/v1/client-errors",async r=>{
  if(r.request().method()==="OPTIONS")return r.fulfill({status:204,headers:{"access-control-allow-origin":"*","access-control-allow-methods":"POST, OPTIONS","access-control-allow-headers":"content-type"}});
  reports.push(r.request().postDataJSON());
  await new Promise(done=>setTimeout(done,1500)); // a slow backend must not hold the screen
  return r.fulfill({status:204,headers:{"access-control-allow-origin":"*"}});
 });
 await withFakeClient(page,{shieldFails:"PROOF_FAILED"});
 await signIn(page);
 await page.goto("/app/shield");
 await page.getByRole("textbox",{name:/How much test EURC/}).fill("2");
 await page.getByRole("button",{name:"Continue"}).click();
 await page.getByRole("button",{name:"Unlock private balance"}).click();
 const approve=page.getByRole("button",{name:"Approve in your wallet"});
 await expect(approve).toBeEnabled();
 await approve.click();
 await expect(page.getByText("Building the privacy proof failed on this device. Nothing was sent.")).toBeVisible({timeout:1000});
 await expect.poll(()=>reports.length).toBe(1);
 // The same failure again in this page load: still one report.
 await page.getByRole("button",{name:/Try again|Start over|Back/}).first().click().catch(()=>{});
 await page.waitForTimeout(500);
 expect(reports).toHaveLength(1);
 const r=reports[0];
 expect(Object.keys(r).sort()).toEqual(["appVersion","code","message","route","sdkVersion","userAgentFamily"]);
 expect(r).toMatchObject({code:"PROOF_FAILED",message:"Building the privacy proof failed on this device.",route:"/app/shield",userAgentFamily:"Chrome"});
 expect(String(r.sdkVersion)).toMatch(/^\d+\.\d+\.\d+/);
 expect(String(r.appVersion)).toMatch(/^\d+\.\d+\.\d+/);
 expect(JSON.stringify(r)).not.toMatch(/GABCDEFG|12\.50|sbz1|secret|frag|https?:|\?/);
});

test("a failing unlock reports its code only, and nothing is sent unless reporting is on (local server)",async({page})=>{
 const reports:unknown[]=[];
 await page.route("https://stealthbridge-backend.vercel.app/v1/client-errors",r=>{reports.push(r.request().postDataJSON());return r.fulfill({status:204,headers:{"access-control-allow-origin":"*"}});});
 await withFakeClient(page,{connectFails:"NETWORK"});
 await signIn(page);
 await page.goto("/app");
 await page.getByRole("button",{name:"Unlock private balance"}).first().click();
 await expect(page.getByTestId("unlock-private").first().getByRole("alert")).toContainText("Stellar Testnet didn't answer");
 await page.waitForTimeout(500);
 expect(reports).toHaveLength(0); // localhost never reports by default
});
