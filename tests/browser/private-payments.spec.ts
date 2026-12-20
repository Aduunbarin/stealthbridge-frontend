import { RELAY_NOTE } from "../../src/lib/relay-note";
import {expect,test,type Page} from "@playwright/test";
import {signIn} from "./instruction-auth-helper";

/**
 * The screens against a stand-in for the SDK's private client, injected on
 * the local test server only (window.__stealthbridgePrivateClient). The real
 * client is exercised on Testnet by the SDK's browser harness and the
 * contracts' spp_e2e.sh; here we check what the app shows and when.
 */
async function withFakeClient(page:Page,opts:{sendFails?:boolean;relayFails?:boolean;connectFails?:string;syncFails?:string;shieldFails?:string;previous?:string;moveFails?:boolean;connectTimesOut?:boolean}={}){
 await page.addInitScript(({sendFails,relayFails,connectFails,syncFails,shieldFails,previous,moveFails,connectTimesOut})=>{
  const receipts:unknown[]=[];
  const priv={EURC:"0"};
  const prev={EURC:previous||"0"};
  const wait=(ms:number)=>new Promise(r=>setTimeout(r,ms));
  const receipt=(kind:string,asset:string,amount:string,txHash:string)=>({id:txHash,kind,asset,amount,confirmedAt:new Date().toISOString(),ledger:6100000,txHash,
   rows:[{label:"Amount",value:`${amount} ${asset}`,visibility:kind==="shield"||kind==="withdraw"?"public":"private"}]});
  // As after a real sign-in: the kit remembers the chosen wallet.
  localStorage.setItem("@StellarWalletsKit/selectedModuleId","varial");
  const w=window as unknown as {__stealthbridgePrivateClient:unknown;__calls:string[]};
  w.__calls=[];
  w.__stealthbridgePrivateClient={
   network:"testnet",
   async connectSigner(walletId:string,signer:{address:string}){w.__calls.push(`connect:${walletId}`);if(connectFails)throw Object.assign(new Error(connectFails),{code:connectFails});if(connectTimesOut)throw new Error("operation timed out after 15000 ms");return {walletId,walletName:"Test wallet",address:signer.address,signMessage:true,signAuthEntry:true,keySource:"wallet-message",hardware:false};},
   async sync(){w.__calls.push("sync");if(syncFails&&w.__calls.filter(c=>c==="sync").length>1)throw Object.assign(new Error(syncFails),{code:syncFails});return {syncedThroughLedger:6100000,newReceipts:0};},
   // `previous` only when the app's client has a previous deployment, as in the SDK.
   async balances(){return {public:[],private:[{asset:"EURC",amount:priv.EURC}],syncedThroughLedger:6100000,
    ...(previous?{previous:{private:[{asset:"EURC",amount:prev.EURC},{asset:"USDC",amount:"0"}]}}:{})};},
   async moveToCurrentPool(asset:string,o:{onProgress?:(e:unknown)=>void}={}){
    w.__calls.push(`move:${asset}`);
    const amount=prev.EURC;
    const step=async(s:string,stages:unknown[])=>{for(const e of stages){o.onProgress?.({...(e as object),step:s});await wait(250);}};
    await step("withdraw",[{stage:"preparing"},{stage:"proving",elapsedMs:2000},{stage:"awaiting-signature"},{stage:"awaiting-confirmation",txHash:"aa".repeat(32)},{stage:"confirmed",txHash:"aa".repeat(32),ledger:6100001}]);
    const withdrawal={...receipt("withdraw",asset,amount,"aa".repeat(32)),ledger:6100001,counterparty:"GTESTACCOUNT"};
    prev.EURC="0";receipts.unshift(withdrawal);
    if(moveFails){
     await step("deposit",[{stage:"preparing"},{stage:"proving",elapsedMs:1000},{stage:"awaiting-signature"}]);
     throw Object.assign(new Error(`${amount} ${asset} left the previous pool and is in the public balance of GTESTACCOUNT`),{code:"MOVE_INCOMPLETE",deposit:"not-sent",depositError:"WALLET_REJECTED",withdrawal});
    }
    await step("deposit",[{stage:"preparing"},{stage:"proving",elapsedMs:1000},{stage:"awaiting-signature"},{stage:"awaiting-confirmation",txHash:"dd".repeat(32)},{stage:"confirmed",txHash:"dd".repeat(32),ledger:6100002}]);
    const deposit={...receipt("shield",asset,amount,"dd".repeat(32)),ledger:6100002};
    priv.EURC=amount;receipts.unshift(deposit);
    return {asset,amount,withdrawal,deposit,rows:[
     {label:"Amount moved out of the previous pool to your Stellar account",value:`${amount} ${asset}`,visibility:"public"},
     {label:"Link between your old and new private balances",value:"Visible",visibility:"public"},
     {label:"Your earlier private payments",value:"Still private",visibility:"private"}]};
   },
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
 },{sendFails:!!opts.sendFails,relayFails:!!opts.relayFails,connectFails:opts.connectFails??"",syncFails:opts.syncFails??"",shieldFails:opts.shieldFails??"",previous:opts.previous??"",moveFails:!!opts.moveFails,connectTimesOut:!!opts.connectTimesOut});
}

test("balance stays locked until the wallet unlocks it, then shows the pool balance",async({page})=>{
 await withFakeClient(page);
 await signIn(page);
 await page.goto("/app");
 await expect(page.getByTestId("unlock-private").first()).toBeVisible();
 await expect(page.getByText("No private funds yet")).toHaveCount(0);
 await page.getByRole("button",{name:"Unlock private balance"}).first().click();
 await expect(page.getByText("No private funds yet")).toBeVisible();
 // No ledger number on the balance: freshness is relative time, and nothing while fresh.
 await expect(page.getByText(/ledger/i).filter({hasText:/\d/})).toHaveCount(0);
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

test("unlock downloads the private payment engine first and says so (slow connections)",async({page})=>{
 // Regression (owner, 2026-12-15): on a slow connection upstream's storage worker ran out of its
 // fixed 15 s while still downloading its WASM, and Unlock said "Something went wrong".
 await withFakeClient(page);
 await page.route("**/spp/dist/workers/storage-worker-module_bg.wasm",async r=>{await new Promise(ok=>setTimeout(ok,1500));await r.continue();});
 await signIn(page);
 await page.goto("/app");
 await page.getByRole("button",{name:"Unlock private balance"}).first().click();
 await expect(page.getByText(/Downloading the private payment engine \(\d+ of \d+\)/).first()).toBeVisible();
 await expect(page.getByText("No private funds yet")).toBeVisible();
});

test("an upstream worker timeout says the connection was too slow, not 'Something went wrong'",async({page})=>{
 await withFakeClient(page,{connectTimesOut:true});
 await signIn(page);
 await page.goto("/app");
 await page.getByRole("button",{name:"Unlock private balance"}).first().click();
 const alert=page.getByTestId("unlock-private").first().getByRole("alert");
 await expect(alert).toContainText("too slow for the private payment engine to start in time");
 await expect(alert).toContainText("Nothing was sent");
});

test("an engine file that fails to download is a clear network error, and Unlock can be retried",async({page})=>{
 await withFakeClient(page);
 let fail=true;
 const wasm:string[]=[];
 page.on("request",r=>{if(r.url().endsWith(".wasm")&&r.url().includes("/spp/"))wasm.push(r.url());});
 // Still arriving when Unlock is pressed again: the retry must join it, not start over.
 await page.route("**/spp/dist/workers/prover-worker-module_bg.wasm",async r=>{await new Promise(ok=>setTimeout(ok,3000));await r.continue();});
 await page.route("**/spp/dist/workers/storage-worker-module.js",async r=>{if(fail){fail=false;await r.fulfill({status:503,body:""});}else await r.continue();});
 await signIn(page);
 await page.goto("/app");
 await page.getByRole("button",{name:"Unlock private balance"}).first().click();
 await expect(page.getByTestId("unlock-private").first().getByRole("alert")).toContainText("Stellar Testnet didn't answer");
 await page.getByRole("button",{name:"Unlock private balance"}).first().click();
 await expect(page.getByText("No private funds yet")).toBeVisible();
 expect(wasm.filter(u=>u.includes("/prover-worker-module_bg.wasm"))).toHaveLength(1);
});

test("one stale engine response recovers without a page reload or a second unlock",async({page})=>{
 await withFakeClient(page);
 let attempts=0;
 await page.route("**/spp/js/index.js",async route=>{
  if(++attempts===1)await route.fulfill({status:200,contentType:"application/javascript",body:"// stale release"});
  else await route.continue();
 });
 await signIn(page);
 await page.goto("/app");
 await page.getByRole("button",{name:"Unlock private balance"}).first().click();
 await expect(page.getByText("No private funds yet")).toBeVisible();
 expect(attempts).toBe(2);
 await expect(page.getByRole("button",{name:"Reload page"})).toHaveCount(0);
 const calls=await page.evaluate(()=>(window as unknown as {__calls:string[]}).__calls);
 expect(calls.filter(c=>c.startsWith("connect:"))).toHaveLength(1);
});

test("a changed engine file is refused before the wallet is asked for anything",async({page})=>{
 await withFakeClient(page);
 await page.route("**/spp/dist/workers/prover-worker-module.js",async r=>{const res=await r.fetch();await r.fulfill({response:res,body:await res.text()+"\n//"});});
 await signIn(page);
 await page.goto("/app");
 await page.getByRole("button",{name:"Unlock private balance"}).first().click();
 const alert=page.getByTestId("unlock-private").first().getByRole("alert");
 await expect(alert).toContainText("isn't the version we checked, so it wasn't started. Nothing was signed or sent.");
 await expect(page.getByText("No private funds yet")).toHaveCount(0);
});

test("a second visit downloads no engine file again",async({page})=>{
 await withFakeClient(page);
 await signIn(page);
 const unlock=async()=>{
  await page.goto("/app");
  await page.getByRole("button",{name:"Unlock private balance"}).first().click();
  await expect(page.getByText("No private funds yet")).toBeVisible();
 };
 await unlock();
 const again:string[]=[];
 page.on("request",r=>{if(r.url().includes("/spp/"))again.push(r.url());});
 await unlock();
 expect(again).toEqual([]);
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
 const receipt=page.getByTestId("confirmed-receipt");
 await expect(receipt).toContainText(/Confirmed on Stellar Testnet at \d{1,2}[:.]\d{2}/);
 // The ledger number, hash and explorer link sit in a collapsed Details row.
 await expect(receipt.getByText("Ledger 6,100,000")).toBeHidden();
 await receipt.getByText("Details",{exact:true}).click();
 await expect(receipt.getByText("Ledger 6,100,000")).toBeVisible();
 await expect(receipt.getByRole("link",{name:/Stellar Expert/})).toHaveAttribute("href",/abab/);
 // In-app navigation keeps the unlocked balance; the receipt is listed in Activity.
 await page.getByRole("navigation",{name:"Product areas"}).getByRole("link",{name:"Activity"}).click();
 await expect(page.getByTestId("receipt-list")).toContainText("Added to private balance");
});

test("moving to public an amount close to a recent deposit shows privacy guidance, never a block",async({page})=>{
 await withFakeClient(page);
 await signIn(page);
 await page.goto("/app/shield");
 await page.getByRole("textbox",{name:/How much test EURC/}).fill("2");
 await page.getByRole("button",{name:"Continue"}).click();
 await page.getByRole("button",{name:"Unlock private balance"}).click();
 await page.getByRole("button",{name:"Approve in your wallet"}).click();
 await expect(page.getByTestId("confirmed-receipt")).toBeVisible();
 // In-app navigation keeps the unlocked client and its receipts.
 await page.getByRole("navigation",{name:"Product areas"}).getByRole("link",{name:"Balance"}).click();
 await page.getByRole("link",{name:/Move to public/}).first().click();
 const amount=page.getByRole("textbox",{name:/How much EURC/});
 const warning=page.getByTestId("withdraw-edge-warning");
 await amount.fill("1.95");
 await expect(warning).toBeVisible();
 await expect(warning).toContainText("similar to a recent deposit");
 await expect(warning).toContainText("None of these guarantees");
 await amount.fill("1");
 await expect(warning).toHaveCount(0);
 await amount.fill("2");
 await expect(warning).toBeVisible();
 // Guidance only: the action stays available.
 await expect(page.getByRole("button",{name:/Approve in your wallet|Move to public balance/})).toBeEnabled();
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
 await expect(page.getByTestId("relay-note")).toHaveText(RELAY_NOTE);
 await page.getByRole("checkbox",{name:/Hide my address/}).uncheck();
 await expect(page.getByTestId("send-visibility")).toContainText("Anyone can see that your address made a private payment");
 await expect(page.getByTestId("relay-note")).toHaveCount(0);
});

test("a hidden send gives a receipt marked sender hidden",async({page})=>{
 await withFakeClient(page);
 await signIn(page);
 await toReview(page);
 await page.getByRole("button",{name:"Approve and send privately"}).click();
 await expect(page.getByTestId("confirmed-receipt").getByTestId("relay-note")).toHaveText(RELAY_NOTE);
 await expect(page.getByTestId("relay-note")).toHaveCount(1);
 expect(await calls(page)).toEqual(["send:hidden"]);
 await page.getByRole("navigation",{name:"Product areas"}).getByRole("link",{name:"Activity"}).click();
 await expect(page.getByTestId("receipt-list")).toContainText("Sender hidden");
});

test("the relay sentence is the same on Move to public and the Privacy page",async({page})=>{
 await withFakeClient(page);
 await page.goto("/privacy");
 await expect(page.getByTestId("relay-note")).toHaveText(RELAY_NOTE);
 await signIn(page);
 await page.goto("/app/withdraw");
 await expect(page.getByTestId("relay-note").last()).toHaveText(RELAY_NOTE);
 await page.getByRole("checkbox",{name:/Hide my address/}).last().uncheck();
 await expect(page.getByTestId("relay-note")).toHaveCount(0);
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

test("without a previous pool deployment the balance shows nothing about moving funds",async({page})=>{
 await withFakeClient(page);
 await signIn(page);
 await page.goto("/app");
 await page.getByRole("button",{name:"Unlock private balance"}).first().click();
 await expect(page.getByText("No private funds yet")).toBeVisible();
 await expect(page.getByTestId("previous-pool")).toHaveCount(0);
 await expect(page.getByText("Funds in the previous pool")).toHaveCount(0);
 await expect(page.getByRole("link",{name:/Move your private funds/})).toHaveCount(0);
});

test("funds in the previous pool: review what is public, move with honest progress, receipt after both confirm",async({page})=>{
 await withFakeClient(page,{previous:"12.5"});
 await signIn(page);
 await page.goto("/app");
 await page.getByRole("button",{name:"Unlock private balance"}).first().click();
 const prev=page.getByTestId("previous-pool");
 await expect(prev.getByRole("heading",{name:"Funds in the previous pool"})).toBeVisible();
 await expect(prev).toContainText("12.5");
 await prev.getByRole("link",{name:"Move your private funds to the updated pool"}).click();
 await expect(page).toHaveURL(/\/app\/move$/);
 await expect(page.getByRole("heading",{name:"Review the move"})).toBeVisible();
 // The review says what is public at both steps, and why the move is needed, before the wallet is asked.
 const note=page.getByTestId("move-public-note");
 await expect(note).toContainText("the amount, your account and the time at both steps");
 await expect(note).toContainText("can link your balance in the previous pool to your balance in the updated pool");
 await expect(page.getByText(/were updated.*both are public/)).toBeVisible();
 await expect(page.getByText("Step 1: out of the previous pool to your Stellar account")).toBeVisible();
 await expect(page.getByText("Step 2: from your account into the updated pool")).toBeVisible();
 expect((await page.evaluate(()=>(window as unknown as {__calls:string[]}).__calls)).filter(c=>c.startsWith("move"))).toEqual([]);
 await page.getByRole("button",{name:"Approve in your wallet"}).click();
 const progress=page.getByTestId("move-progress");
 await expect(progress).toContainText(/Step 1 of 2, out of the previous pool: /);
 await expect(progress).toContainText(/Step 2 of 2, into the updated pool: /);
 const done=page.getByTestId("move-receipt");
 await expect(done).toContainText(/Both steps confirmed on Stellar Testnet at \d{1,2}[:.]\d{2}/);
 await done.getByText("Details",{exact:true}).click();
 await expect(done).toContainText("Ledger 6,100,001");
 await expect(done).toContainText("Ledger 6,100,002");
 await expect(done).toContainText("Link between your old and new private balances");
 await expect(done.getByRole("link",{name:/Stellar Expert/}).first()).toHaveAttribute("href",/aaaa/);
 await expect(done.getByRole("link",{name:/Stellar Expert/}).nth(1)).toHaveAttribute("href",/dddd/);
 expect((await page.evaluate(()=>(window as unknown as {__calls:string[]}).__calls)).filter(c=>c.startsWith("move"))).toEqual(["move:EURC"]);
 await done.getByRole("link",{name:"Back to Balance"}).click();
 await expect(page.getByTestId("previous-pool")).toHaveCount(0);
 await expect(page.getByTestId("private-balances")).toContainText("12.5");
});

test("a move that fails after the withdrawal says the funds are in the public balance and nothing was lost",async({page})=>{
 await withFakeClient(page,{previous:"5",moveFails:true});
 await signIn(page);
 await page.goto("/app/move");
 await page.getByRole("button",{name:"Unlock private balance"}).click();
 await page.getByRole("button",{name:"Approve in your wallet"}).click();
 const alert=page.getByTestId("move-incomplete");
 await expect(alert).toContainText("5 EURC is now in your public balance. Nothing was lost.");
 await expect(alert).toContainText("Step 1 is confirmed");
 await expect(alert).toContainText("didn't go through");
 await expect(alert.getByRole("link",{name:"Add funds privately"})).toHaveAttribute("href","/app/shield");
 await alert.getByText("Details",{exact:true}).click();
 await expect(alert.getByRole("link",{name:/Stellar Expert/})).toHaveAttribute("href",/aaaa/);
 await expect(page.getByTestId("move-receipt")).toHaveCount(0);
 await expect(page.getByText(/Moved to the updated pool/)).toHaveCount(0);
});

test("back up, remove and restore private keys: the restored keys are the ones in use, and the funds are found again",async({page})=>{
 await signIn(page);
 // Stand-in with the SDK's behaviour for wallets that can't sign messages: a device key that a connection picks up
 // only when it starts, so a restore that doesn't reconnect would keep showing the new key's empty balance.
 await page.addInitScript(()=>{
  localStorage.setItem("@StellarWalletsKit/selectedModuleId","albedo");
  let stored=localStorage.getItem("test-key")??"old",open="",backedUp:string|null=null;
  const save=(k:string)=>{stored=k;localStorage.setItem("test-key",k);};
  (window as unknown as {__stealthbridgePrivateClient:unknown}).__stealthbridgePrivateClient={
   network:"testnet",
   async connectSigner(walletId:string,signer:{address:string}){if(!stored)save("new");open=stored;return {walletId,walletName:"Albedo",address:signer.address,signMessage:false,signAuthEntry:true,keySource:"device-key",hardware:false};},
   async sync(){return {syncedThroughLedger:6100000,newReceipts:0};},
   async balances(){return {public:[],private:[{asset:"EURC",amount:open==="old"?"7.5":"0"}],syncedThroughLedger:6100000};},
   async receipts(){return [];},
   async lastBackupAt(){return backedUp;},
   async backupKeys(){backedUp=new Date().toISOString();return new Blob([JSON.stringify({key:stored})],{type:"application/json"});},
   async restoreKeys(file:Blob,passphrase:string){if(passphrase!=="a long passphrase 123")throw Object.assign(new Error("wrong"),{code:"INVALID_INPUT",message:"Wrong passphrase, or the backup file is damaged."});save(JSON.parse(await file.text()).key);},
   async forgetKeys(){save("");open="";},
  };
 });
 await page.goto("/app/settings/security");
 const keys=page.locator("#keys").last();
 await keys.getByRole("button",{name:"Unlock private balance"}).click();
 await keys.getByRole("button",{name:"Download backup"}).click();
 const dl=page.waitForEvent("download");
 await keys.getByLabel("Passphrase").fill("a long passphrase 123");
 await keys.getByRole("button",{name:"Encrypt and download"}).click();
 const backup=await (await dl).path();
 await keys.getByRole("button",{name:"Remove private keys from this device"}).click();
 await keys.getByRole("button",{name:"Remove from this device"}).click();
 await expect(keys.getByRole("status")).toContainText("were removed from this device");
 // A new device: unlocking makes a new, empty key until the backup is restored.
 await page.reload();
 await keys.getByRole("button",{name:"Unlock private balance"}).click();
 await keys.getByRole("button",{name:"Restore from backup"}).click();
 await keys.getByLabel("Backup file").setInputFiles(backup);
 await keys.getByLabel("Passphrase").fill("a long passphrase 123");
 await keys.getByRole("button",{name:"Restore",exact:true}).click();
 await expect(keys.getByTestId("restored-balance")).toContainText("Your private balance: 7.5 EURC");
 await expect(keys.getByRole("link",{name:"How to recover your account"})).toHaveAttribute("href","/recovery");
});

test("the recovery page says what to do for each kind of account and what can't be recovered",async({page})=>{
 await page.goto("/login");
 await page.getByRole("link",{name:"Recover your account"}).click();
 await expect(page.getByRole("heading",{name:"Recover your account",level:1})).toBeVisible();
 for(const name of ["I use a wallet that signs messages","My wallet can't sign messages","I use a passkey"])await expect(page.getByRole("heading",{name})).toBeVisible();
 await expect(page.getByText("Without the backup file and the old device, those private funds can't be recovered.")).toBeVisible();
 await expect(page.locator("main").last()).not.toContainText(/soroban|xdr|groth16|nullifier/i);
});
