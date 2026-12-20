import {expect,test,type Page} from "@playwright/test";
import {readFile} from "node:fs/promises";
import {signIn} from "./instruction-auth-helper";
import {ORG,TEAMMATE,fixtures} from "./business-fixtures";

/** A stand-in private client (local test server only); the real one is exercised on Testnet. */
async function setup(page:Page,opts:{failFirst?:boolean}={}){
 await page.addInitScript((failFirst)=>{
  localStorage.setItem("@StellarWalletsKit/selectedModuleId","varial");
  const w=window as unknown as Record<string,unknown>&{__sends:number};w.__sends=0;
  const wait=(ms:number)=>new Promise(r=>setTimeout(r,ms));
  w.__stealthbridgePrivateClient={network:"testnet",
   async connectSigner(walletId:string,s:{address:string}){return {walletId,walletName:"Test",address:s.address,signMessage:true,signAuthEntry:true,keySource:"wallet-message",hardware:false};},
   async sync(){return {syncedThroughLedger:6100000,newReceipts:0};},
   async balances(){return {public:[],private:[{asset:"EURC",amount:"100"}],syncedThroughLedger:6100000};},
   async receipts(){return [];},async lastBackupAt(){return null;},
   async sendPrivately(to:string,asset:string,amount:string,o:{onProgress:(e:unknown)=>void}){
    w.__sends++;
    o.onProgress({stage:"proving",elapsedMs:2000});await wait(100);o.onProgress({stage:"submitting"});
    if(failFirst&&w.__sends===1)throw Object.assign(new Error("gone"),{code:"NETWORK"});
    const txHash="cd".repeat(32);o.onProgress({stage:"awaiting-confirmation",txHash});await wait(100);
    return {id:txHash,kind:"private-send",asset,amount,confirmedAt:new Date().toISOString(),ledger:6100000,txHash,rows:[{label:"Amount",value:`${amount} ${asset}`,visibility:"private"},{label:"To",value:to.slice(0,12),visibility:"private"}]};
   },
   async prepareDepositFrom(){return {contract:"C",fn:"transact",args:[]};},
  };
 },!!opts.failFirst);
 const address=await signIn(page);
 return {address,state:await fixtures(page,address)};
}

test("a maker asks for a payout and can't approve it; another request is approved and sent privately",async({page})=>{
 const {state}=await setup(page);
 await page.goto(`/app/business/${ORG}/payouts`);
 await page.getByRole("button",{name:"New payout"}).click();
 await page.getByLabel("Who should be paid?").fill("GNOPE");
 await page.getByLabel("Amount").fill("40");
 await page.getByRole("button",{name:"Ask for approval"}).click();
 await expect(page.locator("main").getByRole("alert")).toBeVisible();
 expect(state.payoutBodies).toHaveLength(0);
 await page.getByLabel("Who should be paid?").fill(TEAMMATE);
 await page.getByRole("button",{name:"Ask for approval"}).click();
 await expect(page.getByText(/Nothing is paid until a teammate approves it/)).toBeVisible();
 expect(state.payoutBodies[0]).toMatchObject({action:"create",items:[{recipient:TEAMMATE,asset:"EURC",amount:"400000000"}]});

 await page.goto(`/app/business/${ORG}/approvals`);
 const waiting=page.getByRole("list",{name:"Payouts waiting for approval"});
 await expect(waiting.getByText("You asked for this, so someone else has to approve it.")).toHaveCount(2);
 await expect(waiting.getByRole("checkbox")).toHaveCount(1);
 await waiting.getByRole("checkbox").check();
 await page.getByRole("button",{name:"Approve",exact:true}).click();
 await page.getByRole("button",{name:"Send…"}).click();
 const pay=page.getByTestId("pay-panel");
 await expect(pay).toContainText("your own private balance");
 await expect(pay.getByRole("button",{name:"Send privately"})).toBeDisabled();
 await pay.getByRole("button",{name:"Unlock private balance"}).click();
 await pay.getByRole("button",{name:"Send privately"}).click();
 await expect(page.getByTestId("confirmed-receipt")).toContainText("Confirmed on Stellar Testnet");
 expect(state.payoutBodies.at(-1)).toEqual({action:"submitted",organization_id:ORG,id:"00000000-0000-4000-8000-000000000001",tx_hash:"cd".repeat(32)});
 await page.goto(`/app/business/${ORG}/payouts`);
 await expect(page.getByRole("list",{name:"Payouts"}).getByText("Sent",{exact:true})).toBeVisible();
});

test("a payment cut off while submitting isn't repeated until the person has checked",async({page})=>{
 const {state,address}=await setup(page,{failFirst:true});
 Object.assign(state.payouts[0]!,{status:"approved",decided_by:address,decided_at_unix:1800000100});
 await page.goto(`/app/business/${ORG}/approvals`);
 await page.getByRole("button",{name:"Send…"}).click();
 const pay=page.getByTestId("pay-panel");
 await pay.getByRole("button",{name:"Unlock private balance"}).click();
 await pay.getByRole("button",{name:"Send privately"}).click();
 await expect(pay.getByRole("alert")).toContainText("may have gone through");
 await expect(pay.getByRole("button",{name:"Send privately"})).toHaveCount(0);
 await pay.getByRole("button",{name:/it wasn't sent/}).click();
 await expect(page.getByTestId("confirmed-receipt")).toBeVisible();
});

test("a 200-row file is previewed here and asked for only after the problems are gone",async({page})=>{
 const {state}=await setup(page);
 await page.goto(`/app/business/${ORG}/payouts`);
 await page.getByRole("button",{name:"Import a file"}).click();
 const rows=Array.from({length:200},(_,i)=>`${TEAMMATE},EURC,${i===4?"1.123456789":i+1},Pay ${i+1}`);
 await page.getByLabel("CSV file").setInputFiles({name:"pay.csv",mimeType:"text/csv",buffer:Buffer.from(["recipient,asset,amount,reference",...rows].join("\r\n"))});
 await expect(page.getByTestId("import-summary")).toContainText("199 ready · 1 with a problem");
 await expect(page.getByTestId("import-summary")).toContainText("20095 EURC");
 await expect(page.getByRole("button",{name:/Fix or leave out/})).toBeDisabled();
 expect(state.payoutBodies).toHaveLength(0);
 await page.getByRole("button",{name:"Leave out the 1 with a problem"}).click();
 await page.getByRole("button",{name:"Ask for approval of 199 payouts"}).click();
 await expect(page.getByText("199 payouts sent for approval. Nothing is paid yet.")).toBeVisible();
 expect(state.payoutBodies.map(b=>(b.items as unknown[]).length)).toEqual([50,50,50,49]);
 expect(new Set(state.payoutBodies.map(b=>b.batch_id)).size).toBe(1);
});

test("an owner saves a file with one payment and an auditor reads only that one",async({page})=>{
 const {state,address}=await setup(page);
 for(const p of state.payouts)Object.assign(p,{status:"sent",requested_by:TEAMMATE,decided_by:address,decided_at_unix:1800000100,tx_hash:"ef".repeat(32),ledger:6100000});
 await page.goto(`/app/business/${ORG}/payouts/auditor`);
 await expect(page.getByText("You can't take a file back.")).toBeVisible();
 await page.getByRole("textbox",{name:"Auditor"}).fill("Example Audit Ltd");
 await page.getByLabel("Purpose").fill("2026 audit");
 await page.getByRole("group",{name:"Sent payments"}).getByRole("checkbox").first().check();
 const download=page.waitForEvent("download");
 await page.getByRole("button",{name:"Save a file with 1 payment"}).click();
 const path=await (await download).path();
 expect(await readFile(path,"utf8")).not.toContain("Invoice 2");
 await expect(page.getByRole("list",{name:"Files made"})).toContainText("Example Audit Ltd");
 await page.goto("/disclosure");
 await page.getByLabel("Payments file").setInputFiles(path);
 await expect(page.getByRole("heading",{name:"From Acme Testnet Ltd"})).toBeVisible();
 await expect(page.getByRole("list",{name:"Payments"}).getByRole("listitem")).toHaveCount(1);
 await expect(page.getByText("Invoice 1")).toBeVisible();
 await page.getByLabel("Payments file").setInputFiles({name:"x.json",mimeType:"application/json",buffer:Buffer.from("{}")});
 await expect(page.locator("main").last().getByRole("alert")).toContainText("isn't a StealthBridge disclosure file");
});

test("a treasury request: threshold not met, met, confirmed, expired, and a removed signer refused",async({page})=>{
 const {address}=await setup(page);
 const T="CBLYX7LNLRSZVJKFTSIUZBNCMVY44GBTUKAC7ZJMKZBLWBEL57FBCYLS";
 await page.addInitScript(({address,TEAMMATE,T})=>{
  type P={nonce:bigint;by:string[]};
  const w=window as unknown as Record<string,unknown>&{__member:boolean;__done:boolean;__expired:boolean};w.__member=true;
  const read=(t:string):P=>{const o=JSON.parse(atob(t.slice(5)));return {nonce:BigInt(o.n),by:o.by};};
  const text=(p:P)=>"sbt1."+btoa(JSON.stringify({n:p.nonce.toString(),by:p.by})).replace(/=/g,"");
  w.__stealthbridgeTreasury={
   async readTreasury(_r:unknown,a:string){if(a!==T)throw Object.assign(new Error("no"),{code:"ACCOUNT_MISMATCH"});
    const signers=[...(w.__member?[{kind:"wallet",address}]:[]),{kind:"wallet",address:TEAMMATE}];
    return {address:a,pools:[],adminRule:6,periodLedgers:17280,approvers:{signers,threshold:2},admins:{signers,threshold:2}};},
   async decodeProposal(t:string){return read(t);},encodeProposal:text,
   mergeProposals(a:P,b:P){return {nonce:a.nonce,by:[...new Set([...a.by,...b.by])]};},
   async proposalStatus(_r:unknown,p:P,s:{approvers:{signers:{address:string}[]}}){
    const signers=s.approvers.signers.map(signer=>({signer,approved:p.by.includes(signer.address)})),missing=2-signers.filter(x=>x.approved).length;
    return {state:w.__done?"done":w.__expired?"expired":missing>0?"collecting":"ready",summary:{kind:"deposit",pool:"CPOOL",token:"C",amount:BigInt(250000000)},signers,missing,expirationLedger:2000,latestLedger:1000};},
   async approveProposal(p:P,_s:unknown,who:{signer:{address:string}}){return {nonce:p.nonce,by:[...p.by,who.signer.address]};},
   async executeProposal(){w.__done=true;return {txHash:"aa".repeat(32),ledger:1};},
  };
 },{address,TEAMMATE,T});
 const link=(by:string[])=>`/app/business/${ORG}/approvals#request=sbt1.${Buffer.from(JSON.stringify({n:"7",by})).toString("base64url")}`;
 await page.goto(link([TEAMMATE]));
 await page.getByLabel(/enter the treasury's address/).fill(T);
 await page.getByRole("button",{name:"Open",exact:true}).click();
 const requests=page.getByRole("list",{name:"Treasury requests"});
 await expect(requests.getByText("1 more needed")).toBeVisible();
 await expect(requests).toContainText("approve it only if you got it straight from them");
 expect(page.url()).not.toContain("sbt1");
 const flag=(k:string,v:boolean)=>page.evaluate(([k,v])=>{(window as unknown as Record<string,unknown>)[k as string]=v;},[k,v] as const);
 await flag("__member",false);
 await page.getByRole("button",{name:"Refresh"}).last().click();
 await requests.getByRole("button",{name:"Approve",exact:true}).click();
 await expect(requests.getByRole("alert")).toContainText("If you were removed, ask an admin");
 await flag("__member",true);
 await page.getByRole("button",{name:"Refresh"}).last().click();
 await requests.getByRole("button",{name:"Approve",exact:true}).click();
 await expect(requests.getByText("Ready to carry out")).toBeVisible();
 await requests.getByRole("button",{name:"Carry out"}).click();
 await expect(requests.getByText("Confirmed on Stellar",{exact:true})).toBeVisible();
 await flag("__done",false);await flag("__expired",true);
 await page.getByRole("button",{name:"Refresh"}).last().click();
 await expect(requests.getByText("Expired",{exact:true})).toBeVisible();
 await expect(requests.getByRole("button",{name:"Approve",exact:true})).toHaveCount(0);
});
