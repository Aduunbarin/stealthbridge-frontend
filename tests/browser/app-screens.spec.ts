import {expect,test,type Page} from "@playwright/test";
import {signIn} from "./instruction-auth-helper";

const horizon=(page:Page,reply:(route:import("@playwright/test").Route)=>Promise<void>)=>
 page.route("https://horizon-testnet.stellar.org/**",reply);

test("the Personal workspace holds only its own screens, with Settings at the bottom",async({page})=>{
 await signIn(page);
 await horizon(page,r=>r.fulfill({status:404,json:{}}));
 await page.goto("/app");
 const areas=page.getByRole("navigation",{name:"Product areas"});
 for(const [label,href] of [["Balance","/app"],["Send","/app/send"],["Receive","/app/receive"],["Activity","/app/activity"]])
  await expect(areas.getByRole("link",{name:label,exact:true})).toHaveAttribute("href",href);
 await expect(areas.getByRole("link",{name:/Accounts|routes|Privacy|Recipients/})).toHaveCount(0);
 await expect(page.getByRole("navigation",{name:"Account"}).getByRole("link",{name:"Settings"})).toHaveAttribute("href","/app/settings");
 await expect(page.getByRole("heading",{level:1})).toHaveCount(1);
 await expect(page.getByRole("navigation",{name:"Breadcrumb"})).toContainText("Personal");
});

test("a hung Stellar request ends in an error with a retry, never an endless spinner",async({page})=>{
 test.slow();
 await signIn(page);
 await horizon(page,()=>new Promise(()=>{}));
 await page.goto("/app");
 await expect(page.getByRole("status",{name:"Loading your public balance"})).toBeVisible();
 await expect(page.getByText("We couldn't read your balance from Stellar.")).toBeVisible({timeout:15_000});
 await expect(page.getByText(/didn't answer in time/)).toBeVisible();
 await expect(page.getByRole("button",{name:"Try again"})).toBeVisible();
});

test("balance separates private and public, with loading, empty, error and data states",async({page})=>{
 await signIn(page);
 let release:()=>void=()=>{};
 const hold=new Promise<void>(r=>{release=r;});
 await horizon(page,async r=>{await hold;await r.fulfill({status:503,json:{}});});
 await page.goto("/app");
 await expect(page.getByRole("heading",{name:"Private balance",exact:true})).toBeVisible();
 await expect(page.getByRole("status",{name:"Loading your public balance"})).toBeVisible();
 release();
 await expect(page.getByText("We couldn't read your balance from Stellar.")).toBeVisible();
 await page.unroute("https://horizon-testnet.stellar.org/**");
 await horizon(page,r=>r.fulfill({status:404,json:{}}));
 await page.locator('section[aria-labelledby="public-title"]').getByRole("button",{name:"Try again"}).click();
 await expect(page.getByRole("heading",{name:"This account isn't on Testnet yet"})).toBeVisible();
 await page.unroute("https://horizon-testnet.stellar.org/**");
 await horizon(page,r=>r.fulfill({json:{balances:[
  {asset_type:"credit_alphanum4",asset_code:"EURC",asset_issuer:"GB3Q6QDZYTHWT7E5PVS3W7FUT5GVAFC5KSZFFLPU25GO7VTC3NM2ZTVO",balance:"1250.5000000"},
  {asset_type:"native",balance:"9999.0000000"}]}}));
 await page.reload();
 await expect(page.getByText("1,250.50")).toBeVisible();
 await expect(page.getByText("9,999.00")).toBeVisible();
 // The private side stays locked until the wallet unlocks it on this device; no balance is invented.
 await expect(page.getByRole("button",{name:"Unlock private balance"})).toBeVisible();
 await expect(page.getByRole("heading",{name:"No private funds yet"})).toHaveCount(0);
 // Desktop: private and public side by side, private first.
 const privatePanel=await page.locator('section[aria-labelledby="private-title"]').boundingBox();
 const publicPanel=await page.locator('section[aria-labelledby="public-title"]').boundingBox();
 expect(privatePanel).not.toBeNull();
 expect(publicPanel).not.toBeNull();
 expect(Math.abs(privatePanel!.y-publicPanel!.y)).toBeLessThan(2);
 expect(publicPanel!.x).toBeGreaterThan(privatePanel!.x+privatePanel!.width-2);
});

test("send validates, reviews what is private and public, and needs an unlocked balance to approve",async({page})=>{
 const address=await signIn(page);
 await page.goto("/app/send");
 await page.getByRole("button",{name:"Continue"}).click();
 await expect(page.getByText("Enter the recipient's Stellar address or private address.")).toBeVisible();
 await page.getByRole("textbox",{name:"Who are you paying?"}).fill(address);
 await page.getByRole("button",{name:"Continue"}).click();
 await expect(page.getByText("That's your own address.")).toBeVisible();
 await page.getByRole("textbox",{name:"Who are you paying?"}).fill("GAAACAQDAQCQMBYIBEFAWDANBYHRAEISCMKBKFQXDAMRUGY4DUPB7JZX");
 await page.getByRole("button",{name:"Continue"}).click();
 await page.getByRole("textbox",{name:"How much?"}).fill("12.5");
 await page.getByRole("button",{name:"Continue"}).click();
 await expect(page.getByRole("heading",{name:"Review your private payment"})).toBeVisible();
 await expect(page.getByText("Only you and the recipient").first()).toBeVisible();
 await expect(page.getByText("Public on Stellar")).toBeVisible();
 await expect(page.getByRole("button",{name:"Unlock private balance"})).toBeVisible();
 await expect(page.getByRole("button",{name:"Approve and send privately"})).toBeDisabled();
});

test("receive, activity and receipt show real session data and honest empty states",async({page,context})=>{
 const address=await signIn(page);
 await context.grantPermissions(["clipboard-read","clipboard-write"]);
 await page.goto("/app/receive");
 await expect(page.locator("code[aria-label='Your Stellar address']")).toHaveText(address);
 await page.getByRole("button",{name:"Copy payment link"}).click();
 expect(await page.evaluate(()=>navigator.clipboard.readText())).toMatch(new RegExp("/app/send\\?to="+address+"$"));
 await expect(page.getByRole("region",{name:"Receiving privately"}).getByRole("button",{name:"Unlock private balance"})).toBeVisible();
 await page.goto("/app/activity");
 await expect(page.getByRole("button",{name:"Unlock private balance"})).toBeVisible();
 await page.goto("/app/activity/unknown");
 await expect(page.getByRole("button",{name:"Unlock private balance"})).toBeVisible();
 await page.goto("/app/shield");
 await page.getByRole("button",{name:"Continue"}).click();
 await expect(page.getByText("Enter an amount.")).toBeVisible();
 await expect(page.locator("main")).not.toContainText(/XLM payment|passkey account|Soroban|XDR|nullifier|Groth16/i);
});

test("settings: four short pages, each answering one question",async({page})=>{
 const address=await signIn(page);
 let saved:Record<string,unknown>|null=null;
 await page.route("**/api/account/profile",async route=>{
  if(route.request().method()==="PATCH")saved=route.request().postDataJSON();
  await route.fulfill({json:{schema_version:1,network:"testnet",source:"neon-customer-profiles",account_address:address,
   profile:{display_name:"Ada",use_case:"both",residence_country:"NG",updated_at_unix:1800000000,...(saved??{})},
   payment_execution_enabled:false,organization_payment_authorized:false}});
 });
 await page.route("**/api/account/sessions",r=>r.fulfill({json:{items:[]}}));
 await page.goto("/app/privacy");
 await expect(page).toHaveURL(/\/app\/settings\/privacy$/);
 await expect(page.getByRole("heading",{level:1,name:"Settings"})).toBeVisible();
 const tabs=page.getByRole("navigation",{name:"Settings sections"});
 for(const [name,href] of [["Account","/app/settings"],["Security and recovery","/app/settings/security"],["Privacy","/app/settings/privacy"],["Sessions","/app/settings/sessions"]])
  await expect(tabs.getByRole("link",{name,exact:true})).toHaveAttribute("href",href);
 await expect(tabs.getByRole("link",{name:"Privacy",exact:true})).toHaveAttribute("aria-current","page");
 // Privacy: only the choices, the relay note and the link out. No network or service text anywhere in Settings.
 await expect(page.getByLabel("Hide my address")).toBeChecked();
 await expect(page.getByTestId("relay-note")).toHaveText("The StealthBridge relay can see that your signed-in session submitted a transaction; it never sees your keys or amounts in the pool.");
 await expect(page.getByRole("link",{name:"How privacy works"})).toHaveAttribute("href","/privacy");
 await expect(page.locator("#privacy").getByRole("button",{name:"Unlock private balance"})).toBeVisible();
 await expect(page.locator("main")).not.toContainText(/Network|Fee sponsoring|history service|Open on Testnet/);
 // Account: inline display name, the wallet's address, switching and signing out.
 await tabs.getByRole("link",{name:"Account",exact:true}).click();
 await expect(page).toHaveURL(/\/app\/settings$/);
 await expect(page.locator("#account code")).toHaveText(address);
 await expect(page.getByText("Ada",{exact:true})).toBeVisible();
 await page.getByRole("button",{name:"Edit"}).click();
 await expect(page.getByLabel("Display name")).toHaveValue("Ada");
 await page.getByLabel("Display name").fill("Ada L");
 await page.getByRole("button",{name:"Save",exact:true}).click();
 await expect(page.getByText("Saved",{exact:true})).toBeVisible();
 expect(saved).toEqual({display_name:"Ada L",use_case:"both",residence_country:"NG"});
 await expect(page.getByRole("button",{name:"Switch wallet"})).toBeVisible();
 await expect(page.getByRole("button",{name:"Sign out",exact:true}).first()).toBeVisible();
 // Security and recovery: private keys exist only after the wallet unlocks them on this device.
 await tabs.getByRole("link",{name:"Security and recovery"}).click();
 await expect(page.locator("#keys").getByRole("button",{name:"Unlock private balance"})).toBeVisible();
 await expect(page.getByRole("button",{name:"Download backup"})).toHaveCount(0);
 await expect(page.locator("#passkey").getByRole("link",{name:/Create or open a passkey account/})).toHaveAttribute("href","/app/passkey/new");
 // Sessions.
 await tabs.getByRole("link",{name:"Sessions"}).click();
 await expect(page.getByRole("button",{name:"Sign out on this device"})).toBeVisible();
 await expect(page.getByRole("button",{name:"Sign out everywhere"})).toBeVisible();
 // System status lives in the sidebar footer, next to the Testnet badge.
 await expect(page.getByRole("complementary",{name:"Sidebar"}).getByRole("link",{name:"System status"})).toHaveAttribute("href","/status");
});

test("signed-in screens fit a phone and keep the tab bar",async({page})=>{
 await signIn(page);
 await horizon(page,r=>r.fulfill({status:404,json:{}}));
 await page.setViewportSize({width:390,height:844});
 for(const path of ["/app","/app/shield","/app/send","/app/receive","/app/activity","/app/settings","/app/business/new"]){
  await page.goto(path);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),path).toBeLessThanOrEqual(1);
 }
 await expect(page.getByRole("navigation",{name:"Quick navigation"}).getByRole("link",{name:"Send"})).toBeVisible();
 // With no business on the account the workspace is Personal only; the sheet holds Settings and the way to create a business.
 await page.getByRole("navigation",{name:"Quick navigation"}).getByRole("button",{name:"More"}).click();
 const sheet=page.getByRole("dialog",{name:"Account and workspaces"});
 await expect(sheet.getByRole("button",{name:/Switch workspace/})).toHaveCount(0);
 await expect(sheet.getByRole("link",{name:"Create a business"})).toBeVisible();
 await expect(sheet.getByRole("link",{name:"Recipients"})).toHaveCount(0);
 await expect(sheet.getByRole("link",{name:"Settings"})).toBeVisible();
});

test("an account with no business is Personal only; saved recipients are reached from Send",async({page})=>{
 await signIn(page);
 await horizon(page,r=>r.fulfill({status:404,json:{}}));
 await page.route("**/api/account/directory",r=>r.fulfill({json:{schema_version:1,network:"testnet",source:"neon-active-memberships",account_address:"x",organizations:[],has_more:false}}));
 await page.route("**/api/account/business-onboarding",r=>r.fulfill({json:{schema_version:1,network:"testnet",source:"neon-pending-business-applications",account_address:"x",applications:[],has_more:false,organization_verified:false}}));
 await page.goto("/app");
 await expect(page.getByRole("button",{name:/Switch workspace/})).toHaveCount(0);
 await expect(page.locator(".sb-sidebar").getByText("Personal",{exact:true})).toBeVisible();
 await expect(page.locator(".sb-sidebar").getByRole("link",{name:"Create a business"})).toHaveAttribute("href","/app/business/new");
 await page.goto("/app/send");
 await page.getByRole("link",{name:"Saved recipients"}).click();
 await expect(page).toHaveURL(/\/app\/recipients$/);
});

test("balance loading resolves into the loaded layout without a jump",async({page})=>{
 await signIn(page);
 let release:()=>void=()=>{};
 const hold=new Promise<void>(r=>{release=r;});
 await horizon(page,async r=>{await hold;await r.fulfill({json:{balances:[
  {asset_type:"credit_alphanum4",asset_code:"EURC",asset_issuer:"GB3Q6QDZYTHWT7E5PVS3W7FUT5GVAFC5KSZFFLPU25GO7VTC3NM2ZTVO",balance:"10.0000000"},
  {asset_type:"native",balance:"5.0000000"}]}});});
 await page.goto("/app");
 const panel=page.locator("section[aria-labelledby='public-title']");
 const skeleton=page.getByTestId("balance-skeleton");
 await expect(skeleton).toBeVisible();
 await expect(panel).toHaveAttribute("aria-busy","true");
 const loadingHeight=(await panel.boundingBox())!.height;
 release();
 await expect(skeleton).toHaveCount(0);
 await expect(panel).toHaveAttribute("aria-busy","false");
 await expect(panel.getByText("10.00")).toBeVisible();
 await expect(panel.getByText("5.00")).toBeVisible();
 expect(Math.abs((await panel.boundingBox())!.height-loadingHeight)).toBeLessThan(24);
});

test("balance loading ends in an error that can be retried into the loaded state",async({page})=>{
 await signIn(page);
 let calls=0;
 await horizon(page,r=>{calls++;return calls===1?r.abort("failed"):r.fulfill({json:{balances:[{asset_type:"native",balance:"7.0000000"}]}});});
 await page.goto("/app");
 await expect(page.getByText("We couldn't read your balance from Stellar.")).toBeVisible();
 await expect(page.getByTestId("balance-skeleton")).toHaveCount(0);
 await page.getByRole("button",{name:"Try again"}).click();
 await expect(page.getByText("7.00")).toBeVisible();
 await expect(page.getByText("We couldn't read your balance from Stellar.")).toHaveCount(0);
});

const rpcHealth=(page:Page,oldestLedger:number|null)=>page.route("https://soroban-testnet.stellar.org/**",async r=>{
 const body=r.request().postDataJSON() as {method?:string}|null;
 if(body?.method!=="getHealth")return r.continue();
 if(oldestLedger===null)return r.fulfill({status:503,json:{}});
 return r.fulfill({json:{jsonrpc:"2.0",id:1,result:{status:"healthy",latestLedger:6230590,oldestLedger,ledgerRetentionWindow:120960}}});
});

test("the first screen says private payments are paused on new devices when history is past the RPC window",async({page})=>{
 await signIn(page);
 await horizon(page,r=>r.fulfill({status:404,json:{}}));
 await rpcHealth(page,6109631); // upstream pools were deployed at 6,008,353
 await page.goto("/app");
 const notice=page.getByTestId("history-notice");
 await expect(notice.getByRole("heading",{name:"Private payments are paused on new devices"})).toBeVisible();
 await expect(notice).toContainText("Funds already in the pool are safe");
 await expect(notice).not.toContainText("used private payments before, so unlocking");
 // Shown before any unlock attempt, above the balances.
 const noticeBox=await notice.boundingBox();
 const privateBox=await page.locator('section[aria-labelledby="private-title"]').boundingBox();
 expect(noticeBox!.y).toBeLessThan(privateBox!.y);
});

test("a browser that used private payments before is told unlocking should still work",async({page})=>{
 await signIn(page);
 await horizon(page,r=>r.fulfill({status:404,json:{}}));
 await rpcHealth(page,6109631);
 await page.goto("/app/settings");
 await page.evaluate(()=>new Promise<void>((res,rej)=>{const q=indexedDB.open("stealthbridge-private",1);q.onupgradeneeded=()=>q.result.createObjectStore("kv");q.onsuccess=()=>{q.result.close();res();};q.onerror=()=>rej(q.error);}));
 await page.goto("/app");
 await expect(page.getByTestId("history-notice")).toContainText("This browser has used private payments before");
});

test("no pause notice when the RPC still holds the pools' history, or when it can't be checked",async({page})=>{
 await signIn(page);
 await horizon(page,r=>r.fulfill({status:404,json:{}}));
 await rpcHealth(page,6000000);
 await page.goto("/app");
 await expect(page.getByRole("heading",{name:"Private balance",exact:true})).toBeVisible();
 await expect(page.getByTestId("history-notice")).toHaveCount(0);
 await page.unroute("https://soroban-testnet.stellar.org/**");
 await rpcHealth(page,null);
 await page.reload();
 await expect(page.getByRole("heading",{name:"Private balance",exact:true})).toBeVisible();
 await expect(page.getByTestId("history-notice")).toHaveCount(0);
});

test("on a wide screen, app pages sit centred in the main area, not against the sidebar",async({page})=>{
 // Regression (owner, 2026-12-15): at 1920 px the passkey wizard and other pages hugged the left edge.
 await page.setViewportSize({width:1920,height:1080});
 await signIn(page);
 await horizon(page,r=>r.fulfill({status:404,json:{}}));
 for(const path of ["/app","/app/send","/app/passkey/new","/app/settings"]){
  await page.goto(path);
  const content=page.locator("main .sb-page").first();
  await expect(content).toBeVisible();
  const main=await page.locator("main").first().boundingBox();
  const box=await content.boundingBox();
  const left=box!.x-main!.x, right=(main!.x+main!.width)-(box!.x+box!.width);
  expect(Math.abs(left-right),`${path}: left ${left}, right ${right}`).toBeLessThan(80);
 }
});

test("a form on a slow connection waits for the page, then keeps what is typed",async({page})=>{
 await signIn(page);
 await page.route(/\/_next\/static\/.*\.js/,async(r)=>{await new Promise((f)=>setTimeout(f,1500));await r.continue();});
 const loads:string[]=[];
 page.on("request",(r)=>{if(r.isNavigationRequest())loads.push(r.url());});
 await page.goto("/app/send",{waitUntil:"commit"});
 const to=page.getByRole("textbox",{name:"Who are you paying?"});
 await expect(to).toBeDisabled();
 // fill and click wait until the field and button can be used.
 await to.fill("GAAACAQDAQCQMBYIBEFAWDANBYHRAEISCMKBKFQXDAMRUGY4DUPB7JZX");
 await page.getByRole("button",{name:"Continue"}).click();
 await expect(page.getByRole("textbox",{name:"How much?"})).toBeVisible();
 expect(loads).toHaveLength(1);
});
