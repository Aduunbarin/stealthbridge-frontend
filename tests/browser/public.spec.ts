import {expect,test,type Locator} from "@playwright/test";

// Sections below the fold reveal once on scroll; scroll like a reader so the reveal fires.
const reveal=async(target:Locator)=>{await target.evaluate(e=>e.scrollIntoView({block:"center"}));await target.page().waitForTimeout(900);};
const PAGES=[
 ["/",/Move value\.\s*Not exposure\./],
 ["/send",/Close to home\.\s*Across borders\./],
 ["/business",/Pay suppliers abroad\.\s*Keep your margins yours\./],
 ["/developers",/Build private\s*stablecoin payments\./],
 ["/privacy",/What the ledger sees\.\s*And what it doesn't\./],
] as const;

test("the home page explains private payments and their public edges",async({page})=>{
 await page.goto("/");
 await expect(page).toHaveTitle(/Private stablecoin payments on Stellar/);
 await expect(page.getByRole("heading",{level:1})).toHaveText(PAGES[0][1]);
 await expect(page.getByText("Live on Stellar Testnet. No real money.").first()).toBeVisible();
 const privacy=page.locator("#privacy");
 await reveal(privacy.getByRole("heading",{name:"Public on Stellar",includeHidden:true}));
 await expect(privacy.getByRole("heading",{name:"Hidden by the shielded pool"})).toBeVisible();
 await expect(privacy.getByText("That your address made one, and when")).toBeVisible();
 await expect(page.locator("main")).not.toContainText(/Not available yet|passkey|Groth16|nullifier|Soroban|XDR/i);
 await expect(page.getByRole("main").getByRole("link",{name:/Open the app/}).first()).toHaveAttribute("href","/app");
});

test("every public page has its own hero, title and a working header",async({page})=>{
 for(const [path,headline] of PAGES){
  await page.goto(path);
  await expect(page.getByRole("heading",{level:1})).toHaveText(headline);
  await expect(page.locator("main")).not.toContainText(/\b(concept|imagining|research)\b/i);
  await expect(page.locator("main")).not.toContainText(/Groth16|nullifier|Soroban|XDR/);
 }
 await page.goto("/");
 const menu=page.getByRole("button",{name:"Open menu"});
 if(await menu.isVisible())await menu.click();
 const nav=page.getByRole("navigation",{name:"Main navigation"});
 for(const [label,href] of [["Personal","/send"],["Business","/business"],["Developers","/developers"],["Privacy","/privacy"]])
  await expect(nav.getByRole("link",{name:label,exact:true})).toHaveAttribute("href",href);
 await expect(nav.getByRole("link",{name:/GitHub/})).toHaveAttribute("href","https://github.com/stealthbridge-labs");
 await nav.getByRole("link",{name:"Business",exact:true}).click();
 await expect(page).toHaveURL(/\/business$/);
 await expect(page.getByRole("heading",{level:1})).toHaveText(PAGES[2][1]);
});

test("each public page publishes its own metadata and Open Graph image",async({page})=>{
 const images=new Set<string>();
 for(const [path] of PAGES){
  await page.goto(path);
  const canonical=await page.locator('link[rel="canonical"]').getAttribute("href");
  expect(new URL(canonical!).origin).toBe("https://stealthbridge.vercel.app");
  expect(new URL(canonical!).pathname).toBe(path);
  const description=await page.locator('meta[name="description"]').getAttribute("content");
  expect(description?.length,path).toBeGreaterThan(40);
  const image=await page.locator('meta[property="og:image"]').getAttribute("content");
  expect(image,path).toBeTruthy();
  const imageUrl=new URL(image!);
  expect(imageUrl.origin).toBe("https://stealthbridge.vercel.app");
  images.add(imageUrl.pathname);
  const response=await page.request.get(imageUrl.pathname+imageUrl.search);
  expect(response.ok(),path).toBe(true);
  expect(response.headers()["content-type"],path).toMatch(/^image\//);
 }
 expect(images.size).toBe(PAGES.length);
 const sitemap=await (await page.request.get("/sitemap.xml")).text();
 for(const [path] of PAGES)
  expect(sitemap).toContain(`<loc>https://stealthbridge.vercel.app${path}</loc>`);
});

test("the footer links the code, roadmap, package and security contact",async({page})=>{
 await page.goto("/privacy");
 const footer=page.getByRole("contentinfo");
 await expect(footer.getByText("Testnet only, no real money.")).toBeVisible();
 for(const [label,href] of [["GitHub","https://github.com/stealthbridge-labs"],["Roadmap","https://github.com/orgs/stealthbridge-labs/projects/1"],
  ["npm package","https://www.npmjs.com/package/@stealthbridge/sdk"],["Report a security issue",/security\/advisories\/new$/]] as const)
  await expect(footer.getByRole("link",{name:label})).toHaveAttribute("href",href);
});

test("business page shows live API access and opens workspace setup",async({page})=>{
 await page.goto("/business");
 const apiRow=page.locator("tr").filter({hasText:"API keys and webhooks"});
 await reveal(apiRow);
 await expect(apiRow.getByText("Live on Testnet")).toBeVisible();
 await expect(page.getByRole("main").getByRole("link",{name:/Create a business workspace/}).first()).toHaveAttribute("href","/app/business/new");
});

test("audience tabs and questions work from the keyboard",async({page})=>{
 await page.goto("/");
 await reveal(page.getByRole("tab",{name:"For people",includeHidden:true}));
 await page.getByRole("tab",{name:"For people"}).focus();
 await page.keyboard.press("ArrowRight");
 await expect(page.getByRole("tab",{name:"For business"})).toHaveAttribute("aria-selected","true");
 await expect(page.getByRole("tabpanel").getByRole("link",{name:/StealthBridge Business/})).toHaveAttribute("href","/business");
 await reveal(page.locator("#faq summary").first());
 await page.locator("#faq summary").first().focus();
 await page.keyboard.press("Enter");
 await expect(page.getByText(/StealthBridge runs on Stellar Testnet with test assets/)).toBeVisible();
});

test("Developers: the payment figure says where each step runs and what is public",async({page})=>{
 await page.goto("/developers");
 const steps=page.getByTestId("payment-flow").locator("li");
 await expect(steps).toHaveCount(6);
 for(const [i,title,where] of [[0,"Add funds","On the user's device"],[1,"Prove","On the user's device"],[2,"Hide the sender","StealthBridge server"],[3,"Settle","Public on Stellar"],[4,"Receive","On the user's device"],[5,"Withdraw","Public on Stellar"]] as const){
  await expect(steps.nth(i)).toContainText(title);
  await expect(steps.nth(i)).toContainText(where);
 }
 for(const i of [0,5])await expect(steps.nth(i)).toContainText(/Public: the (depositing|receiving) account and the amount/);
});

test("/platform moves to /developers and removed pages stay gone",async({page})=>{
 await page.goto("/platform");
 await expect(page).toHaveURL(/\/developers$/);
 for(const path of ["/routes","/discover/send","/explorer","/wallet","/preview"]){
  const response=await page.goto(path);
  expect(response?.status(),path).toBe(404);
 }
});

test("every hero is readable without JavaScript",async({browser})=>{
 const ctx=await browser.newContext({javaScriptEnabled:false});
 const page=await ctx.newPage();
 for(const [path] of PAGES){
  await page.goto(path);
  await expect(page.getByRole("heading",{level:1})).toBeVisible();
  for(const node of await page.locator("[data-intro],[data-m]").all())
   expect(await node.evaluate(n=>Number(getComputedStyle(n).opacity)),path).toBeGreaterThanOrEqual(0.99);
 }
 await ctx.close();
});

test("public pages fit a phone and use no text under 12px",async({page})=>{
 await page.setViewportSize({width:390,height:844});
 for(const [path] of PAGES){
  await page.goto(path);
  await expect(page.getByRole("heading",{level:1})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),path).toBeLessThanOrEqual(1);
  const tiny=await page.evaluate(()=>[...document.querySelectorAll("body *")].filter(e=>{const s=getComputedStyle(e);return [...e.childNodes].some(n=>n.nodeType===3&&n.textContent!.trim())&&s.display!=="none"&&s.visibility!=="hidden"&&parseFloat(s.fontSize)<12;}).map(e=>e.textContent!.trim().slice(0,30)));
  expect(tiny,path).toEqual([]);
 }
});

test("the public guides are reachable by keyboard and fit the viewport",async({page})=>{
 for(const [path,name,section] of [["/privacy","Read the payment guides","privacy"],["/developers","Developer guides","developers"]]){
  await page.goto(path);
  const link=page.getByRole("link",{name,exact:true});
  await link.focus();
  await link.press("Enter");
  await expect(page).toHaveURL(new RegExp("/docs#"+section+"$"));
  await expect(page.locator("#"+section+" h2")).toBeVisible();
 }
 const topics=page.getByRole("navigation",{name:"Guide topics"});
 await expect(topics.getByRole("link")).toHaveCount(5);
 for(const link of await topics.getByRole("link").all()){
  await link.focus();
  await expect(link).toBeFocused();
  await link.press("Enter");
  await expect(page.locator("section:target h2")).toHaveText((await link.innerText()).replace(/^0\d\s*/, ""));
 }
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
