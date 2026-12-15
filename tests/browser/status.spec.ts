import {expect,test,type Page} from "@playwright/test";

const API="https://stealthbridge-backend.vercel.app";
const RPC="https://soroban-testnet.stellar.org/";
type Mode={api?:number|"abort";features?:string|"abort";history?:object|"abort";relay?:object|"abort";rpc?:string|"abort"};

const healthy={
 features:"testnet",
 history:{ready:true,archivedTip:6232457,rpcOldest:6111654,lagLedgers:156},
 relay:{configured:true,network:"testnet",channels:4,channelsBelowThreshold:0,lowBalanceThresholdXlm:50,lowestChannelBalanceXlm:90,spentLast24hXlm:250,dailyBudgetXlm:1000,observedAtUnix:1},
};
async function mock(page:Page,m:Mode={}){
 const json=(route:import("@playwright/test").Route,body:unknown,status=200)=>route.fulfill({status,contentType:"application/json",headers:{"access-control-allow-origin":"*"},body:JSON.stringify(body)});
 await page.route(`${API}/ready`,r=>m.api==="abort"?r.abort():json(r,{status:"ready"},m.api??200));
 await page.route(`${API}/v1/diagnostics/features`,r=>m.features==="abort"?r.abort():json(r,{network:"testnet",observed_at_unix:1,features:{relay:"active",private_payments:m.features??healthy.features}}));
 await page.route(`${API}/v1/history/health`,r=>m.history==="abort"?r.abort():json(r,m.history??healthy.history));
 await page.route(`${API}/v1/relay/private/status`,r=>m.relay==="abort"?r.abort():json(r,m.relay??healthy.relay));
 await page.route(RPC,async r=>{
  if(r.request().method()==="OPTIONS")return r.fulfill({status:204,headers:{"access-control-allow-origin":"*","access-control-allow-headers":"*"}});
  return m.rpc==="abort"?r.abort():json(r,{jsonrpc:"2.0",id:1,result:{status:m.rpc??"healthy"}});
 });
}
const state=(page:Page,id:string)=>page.getByTestId(`check-${id}`);

test("everything operational: five named checks with a state and a check time, no sign-in",async({page})=>{
 await mock(page);
 await page.goto("/status");
 await expect(page).toHaveTitle(/System status/);
 await expect(page.getByRole("heading",{level:1})).toHaveText("System status.");
 await expect(page.getByTestId("overall")).toHaveText("Everything is working");
 for(const [id,name] of [["api","StealthBridge API"],["private-payments","Private payments on Testnet"],["history","History service"],["relay","Hide-my-address relay"],["rpc","Stellar Testnet RPC"]]){
  await expect(state(page,id)).toHaveAttribute("data-state","operational");
  await expect(state(page,id).getByRole("heading",{name})).toBeVisible();
  await expect(state(page,id).getByText("Operational")).toBeVisible();
  await expect(state(page,id).locator("time")).toHaveAttribute("datetime",/^\d{4}-\d\d-\d\dT/);
 }
 await expect(state(page,"history")).toContainText("about 13 minutes behind");
 const meter=state(page,"relay").getByRole("meter");
 await expect(meter).toHaveAttribute("aria-valuenow","250");
 await expect(meter).toHaveAttribute("aria-valuemax","1000");
 await expect(state(page,"relay")).not.toContainText(/\bG[A-Z2-7]{55}\b/);
 await expect(page.getByRole("link",{name:/Incident history/})).toHaveAttribute("href",/stealthbridge-backend\/issues\?q=.*label%3Aincident/);
 await expect(page.getByText(/Testnet with test assets only/)).toBeVisible();
});

test("degraded: slow history and a low relay channel",async({page})=>{
 await mock(page,{history:{ready:true,archivedTip:1,rpcOldest:1,lagLedgers:20000},relay:{...healthy.relay,channelsBelowThreshold:1}});
 await page.goto("/status");
 await expect(state(page,"history")).toHaveAttribute("data-state","degraded");
 await expect(state(page,"history")).toContainText("about 28 hours behind");
 await expect(state(page,"relay")).toHaveAttribute("data-state","degraded");
 await expect(state(page,"api")).toHaveAttribute("data-state","operational");
 await expect(page.getByTestId("overall")).toHaveText("Some parts are slower than usual");
});

test("down: API error, private payments off, history not ready, relay unconfigured",async({page})=>{
 await mock(page,{api:500,features:"unavailable",history:{ready:false,archivedTip:null,rpcOldest:null,lagLedgers:null},relay:{...healthy.relay,configured:false}});
 await page.goto("/status");
 for(const id of ["api","private-payments","history","relay"]){
  await expect(state(page,id)).toHaveAttribute("data-state","down");
  await expect(state(page,id).getByText("Down",{exact:true})).toBeVisible();
 }
 await expect(state(page,"rpc")).toHaveAttribute("data-state","operational");
 await expect(page.getByTestId("overall")).toHaveText("Some parts are down");
});

test("unreachable: nothing is invented, every check says Unknown",async({page})=>{
 await mock(page,{api:"abort",features:"abort",history:"abort",relay:"abort",rpc:"abort"});
 await page.goto("/status");
 await expect(page.getByTestId("overall")).toHaveText("We couldn't read the status right now");
 for(const id of ["api","private-payments","history","relay","rpc"]){
  await expect(state(page,id)).toHaveAttribute("data-state","unknown");
  await expect(state(page,id).getByText("Unknown",{exact:true})).toBeVisible();
 }
});

test("one unreadable check is Unknown while the rest keep their own state",async({page})=>{
 await mock(page,{rpc:"abort"});
 await page.goto("/status");
 await expect(state(page,"rpc")).toHaveAttribute("data-state","unknown");
 await expect(state(page,"api")).toHaveAttribute("data-state","operational");
 await expect(page.getByTestId("overall")).toHaveText("Everything we could read is working");
});

test("Check again re-reads and updates the states",async({page})=>{
 let down=true;
 await mock(page);
 await page.route(`${API}/ready`,r=>r.fulfill({status:down?503:200,contentType:"application/json",headers:{"access-control-allow-origin":"*"},body:"{}"}));
 await page.goto("/status");
 await expect(state(page,"api")).toHaveAttribute("data-state","down");
 down=false;
 await page.getByRole("button",{name:"Check again"}).click();
 await expect(state(page,"api")).toHaveAttribute("data-state","operational");
});

test("keyboard reaches Check again and the incident link; footer lists Status",async({page})=>{
 await mock(page);
 await page.goto("/status");
 await expect(page.getByTestId("overall")).toHaveText("Everything is working");
 const again=page.getByRole("button",{name:"Check again"});
 await again.focus();
 await expect(again).toBeFocused();
 await page.getByRole("link",{name:/Incident history/}).focus();
 await expect(page.getByRole("link",{name:/Incident history/})).toBeFocused();
 await expect(page.getByRole("navigation",{name:"Product"}).getByRole("link",{name:"Status"})).toHaveAttribute("href","/status");
});

test("no horizontal overflow at 390 px in every state",async({page})=>{
 await page.setViewportSize({width:390,height:844});
 for(const m of [{},{api:500 as const,relay:{...healthy.relay,channelsBelowThreshold:2}},{api:"abort" as const,features:"abort" as const,history:"abort" as const,relay:"abort" as const,rpc:"abort" as const}]){
  await mock(page,m);
  await page.goto("/status");
  await expect(page.getByTestId("overall")).not.toHaveText("Checking…");
  const over=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(0);
 }
});
