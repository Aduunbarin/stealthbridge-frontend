import {expect,test,type Page} from "@playwright/test";
import {signIn} from "./instruction-auth-helper";
import {ORG,TEAMMATE,fixtures} from "./business-fixtures";

/**
 * CLAUDE.md UX rules: no ledger numbers, contract IDs, XDR, nullifiers and the
 * like on customer screens; engineering detail lives behind a closed Details
 * row. This renders every /app page in its normal states and fails when any
 * of those terms is visible outside a closed <details>. /status and
 * /developers are public engineering pages and are not scanned.
 */

/** Text a person can see: no closed <details> content (its summary stays), nothing hidden. */
async function visibleText(page:Page):Promise<string>{
 return page.evaluate(()=>{
  const out:string[]=[];
  const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  for(let n=walker.nextNode();n;n=walker.nextNode()){
   const el=n.parentElement;
   if(!el||!n.textContent?.trim()||["SCRIPT","STYLE","NOSCRIPT"].includes(el.tagName))continue;
   let closed=false;
   for(let a:Element|null=el;a;a=a.parentElement){
    if(a.tagName==="DETAILS"&&!(a as HTMLDetailsElement).open&&!a.querySelector(":scope > summary")?.contains(el)){closed=true;break;}
   }
   if(closed||!el.checkVisibility({checkVisibilityCSS:true}))continue;
   out.push(n.textContent);
  }
  return out.join("\n");
 });
}

const FORBIDDEN:[string,RegExp][]=[
 ["a ledger number",/ledgers?\s*#?\s*\d/i],
 ["a sequence number",/sequence/i],
 ["a contract ID",/\bC[A-Z2-7]{55}\b/],
 ["RPC",/\bRPC\b/i],
 ["bootnode",/bootnode/i],
 ["schema",/schema/i],
 ["configured",/configured/i],
 ["XDR",/\bXDR\b/i],
 ["nullifier",/nullifier/i],
 ["commitment",/commitment/i],
];

/** `own` is the signed-in user's address: it may be shown (Receive, Account). Any other G… key (a relay channel, say) may not. */
async function clean(page:Page,own:string,where:string){
 await expect(page.getByRole("heading",{level:1}).first(),`${where}: no page heading`).toBeVisible();
 await page.waitForTimeout(500);
 const text=(await visibleText(page)).split(own).join("");
 for(const [name,re] of FORBIDDEN)expect(text.match(re)?.[0]??null,`${where}: visible text contains ${name}`).toBeNull();
 expect(text.match(/\bG[A-Z2-7]{55}\b/)?.[0]??null,`${where}: visible text contains another account's full address`).toBeNull();
}

async function fakeClient(page:Page){
 await page.addInitScript(()=>{
  localStorage.setItem("@StellarWalletsKit/selectedModuleId","varial");
  const receipts:unknown[]=[];
  const wait=(ms:number)=>new Promise(r=>setTimeout(r,ms));
  const priv={EURC:"125.50"};
  let registered=false;
  const receipt=(kind:string,asset:string,amount:string,hash:string,extra:object={})=>({id:hash,kind,asset,amount,confirmedAt:new Date().toISOString(),ledger:6100000,txHash:hash,
   rows:[{label:"Amount",value:`${amount} ${asset}`,visibility:kind==="shield"||kind==="withdraw"?"public":"private"}],...extra});
  receipts.push(receipt("shield","EURC","200.00","aa".repeat(32)),receipt("private-send","EURC","74.50","bb".repeat(32),{senderHidden:{submittedBy:"GRELAYCHANNEL"}}));
  const done=async(r:unknown,o:{onProgress?:(e:unknown)=>void}={})=>{o.onProgress?.({stage:"awaiting-signature"});await wait(150);receipts.unshift(r);return r;};
  (window as unknown as {__stealthbridgePrivateClient:unknown}).__stealthbridgePrivateClient={
   network:"testnet",
   async connectSigner(walletId:string,signer:{address:string}){return {walletId,walletName:"Varial",address:signer.address,signMessage:true,signAuthEntry:true,keySource:"wallet-message",hardware:false};},
   async sync(){return {syncedThroughLedger:6100100,newReceipts:0};},
   async balances(){return {public:[],private:[{asset:"EURC",amount:priv.EURC}],syncedThroughLedger:6100100,
    previous:{private:[{asset:"EURC",amount:"5"},{asset:"USDC",amount:"0"}]}};},
   async receipts(){return [...receipts];},
   shield:(a:string,amt:string,o:object)=>done(receipt("shield",a,amt,"cc".repeat(32)),o),
   sendPrivately:(_t:string,a:string,amt:string,o:object)=>done(receipt("private-send",a,amt,"dd".repeat(32),{senderHidden:{submittedBy:"GRELAYCHANNEL"}}),o),
   withdraw:(_t:string,a:string,amt:string,o:object)=>done(receipt("withdraw",a,amt,"ee".repeat(32)),o),
   async register(o:{onProgress?:(e:unknown)=>void}={}){registered=true;return done(receipt("register","EURC","0","ff".repeat(32)),o);},
   async getShieldedAddress(){return {value:"sbz1:"+"a".repeat(64)+":"+"b".repeat(128),owner:"",registered};},
   async lastBackupAt(){return new Date(Date.now()-9*86400e3).toISOString();},
  };
 });
}

async function setup(page:Page){
 await fakeClient(page);
 const address=await signIn(page);
 await fixtures(page,address);
 await page.route("https://horizon-testnet.stellar.org/**",r=>r.fulfill({json:{balances:[
  {asset_type:"credit_alphanum4",asset_code:"EURC",asset_issuer:"GB3Q6QDZYTHWT7E5PVS3W7FUT5GVAFC5KSZFFLPU25GO7VTC3NM2ZTVO",balance:"40.0000000"},
  {asset_type:"native",balance:"9998.0000000"}]}}));
 await page.route("https://soroban-testnet.stellar.org/**",async r=>{
  const b=r.request().postDataJSON() as {method?:string}|null;
  if(b?.method!=="getHealth")return r.continue();
  return r.fulfill({json:{jsonrpc:"2.0",id:1,result:{status:"healthy",latestLedger:6230590,oldestLedger:6000000,ledgerRetentionWindow:120960}}});
 });
 await page.route("**/api/account/profile",r=>r.fulfill({json:{schema_version:1,network:"testnet",source:"neon-customer-profiles",account_address:address,
  profile:{display_name:"Ada",use_case:"personal",residence_country:null,updated_at_unix:1800000000},payment_execution_enabled:false,organization_payment_authorized:false}}));
 const now=Math.floor(Date.now()/1000);
 await page.route("**/api/account/sessions",r=>r.fulfill({json:{items:[{session_id:"6f1c3b5e-2d4a-4c8e-9b7a-1f2e3d4c5b6a",label:"Chrome on Linux",created_at_unix:now-600,last_seen_unix:now-60,expires_at_unix:now+6600,current:true}]}}));
 return address;
}

const unlock=async(page:Page)=>{
 await page.getByRole("button",{name:/Unlock private balance/}).first().click();
 await expect(page.getByRole("button",{name:/Unlock private balance/})).toHaveCount(0);
};

test("locked: every personal screen is free of engineering detail",async({page})=>{
 test.setTimeout(120_000);
 const address=await setup(page);
 for(const path of ["/app","/app/send","/app/shield","/app/withdraw","/app/receive","/app/activity","/app/recipients","/app/move",
  "/app/settings","/app/settings/security","/app/settings/privacy","/app/settings/sessions","/app/passkey/new","/app/business/new"]){
  await page.goto(path);
  await clean(page,address,path);
 }
});

test("unlocked: balance, activity, receipts, move and settings pages are free of engineering detail",async({page})=>{
 const address=await setup(page);
 await page.goto("/app");
 await unlock(page);
 await expect(page.getByTestId("private-balances")).toContainText("125.50");
 await clean(page,address,"/app (unlocked)");
 // In-app navigation keeps the unlocked balance.
 const go=async(name:string)=>page.getByRole("navigation",{name:"Product areas"}).getByRole("link",{name,exact:true}).click();
 await go("Activity");
 await expect(page.getByTestId("receipt-list")).toBeVisible();
 await clean(page,address,"/app/activity (unlocked)");
 await page.getByTestId("receipt-list").getByRole("link").first().click();
 await expect(page.getByTestId("confirmed-receipt")).toBeVisible();
 await clean(page,address,"a receipt");
 await go("Receive");
 await expect(page.getByTestId("shielded-address")).toBeVisible();
 await clean(page,address,"/app/receive (unlocked)");
 for(const tab of ["Security and recovery","Privacy","Sessions","Account"]){
  await page.getByRole("link",{name:"Settings",exact:true}).first().click();
  await page.getByRole("navigation",{name:"Settings sections"}).getByRole("link",{name:tab,exact:true}).click();
  await clean(page,address,`settings: ${tab} (unlocked)`);
 }
 await page.getByRole("navigation",{name:"Settings sections"}).getByRole("link",{name:"Security and recovery"}).click();
 await expect(page.getByRole("button",{name:"Download backup"})).toBeVisible();
 await clean(page,address,"settings: keys (unlocked)");
 await page.goto("/app/move");
 await unlock(page);
 await expect(page.getByRole("heading",{name:"Review the move"})).toBeVisible();
 await clean(page,address,"/app/move (unlocked)");
});

test("after a confirmed payment, each receipt shows a time and keeps ledger and hash behind Details",async({page})=>{
 const address=await setup(page);
 await page.goto("/app/shield");
 await page.getByRole("textbox",{name:/How much test EURC/}).fill("2");
 await page.getByRole("button",{name:"Continue"}).click();
 await unlock(page);
 await page.getByRole("button",{name:"Approve in your wallet"}).click();
 await expect(page.getByTestId("confirmed-receipt")).toContainText(/Confirmed on Stellar Testnet at \d{1,2}[:.]\d{2}/);
 await clean(page,address,"shield receipt");

 await page.goto("/app/send");
 await page.getByRole("textbox",{name:"Who are you paying?"}).fill(TEAMMATE);
 await page.getByRole("button",{name:"Continue"}).click();
 await page.getByRole("textbox",{name:"How much?"}).fill("3");
 await page.getByRole("button",{name:"Continue"}).click();
 await unlock(page);
 await page.getByRole("button",{name:"Approve and send privately"}).click();
 await expect(page.getByTestId("confirmed-receipt")).toContainText(/Confirmed on Stellar Testnet at/);
 await clean(page,address,"send receipt");

 await page.goto("/app/withdraw");
 await unlock(page);
 await page.getByRole("textbox",{name:/How much EURC/}).fill("1");
 await page.getByRole("button",{name:"Approve in your wallet"}).click();
 await expect(page.getByTestId("confirmed-receipt")).toContainText(/Confirmed on Stellar Testnet at/);
 await clean(page,address,"withdraw receipt");

 await page.goto("/app/receive");
 await unlock(page);
 await page.getByRole("button",{name:"Turn on private receiving"}).click();
 await expect(page.getByText("Anyone can pay your Stellar address privately.")).toBeVisible();
 await clean(page,address,"after turning on private receiving");
});

test("business pages are free of engineering detail",async({page})=>{
 const address=await setup(page);
 for(const path of ["","/payouts","/payouts/auditor","/approvals","/team","/profile","/developers"]){
  await page.goto(`/app/business/${ORG}${path}`);
  await clean(page,address,`/app/business/…${path}`);
 }
});

test("the scan itself catches what it should",async({page})=>{
 await page.setContent(`<h1>Test</h1><p>Updated just now</p><details><summary>Details</summary><p>Ledger 6,100,000 CDS6HBE6YJSZTRG3VR2HLCNHWJZMKB43BLFFEHEH3Z76WXAF46LW7JOB</p></details>`);
 expect(await visibleText(page)).not.toMatch(/Ledger|CDS6/);
 await page.setContent(`<h1>Test</h1><p>Up to date with ledger 6,100,000</p>`);
 expect(await visibleText(page)).toMatch(FORBIDDEN[0][1]);
 await page.setContent(`<h1>Test</h1><details open><summary>Details</summary><p>RPC bootnode</p></details>`);
 expect(await visibleText(page)).toMatch(/RPC/);
});
