import {expect,test} from "@playwright/test";
import {signIn} from "./instruction-auth-helper";

const horizon=(page:import("@playwright/test").Page,reply:(route:import("@playwright/test").Route)=>Promise<void>)=>
 page.route("https://horizon-testnet.stellar.org/**",reply);

test("send and add funds offer EURC and USDC, and the review follows the choice",async({page})=>{
 await signIn(page);
 await page.goto("/app/send");
 await page.getByRole("textbox",{name:"Who are you paying?"}).fill("GAAACAQDAQCQMBYIBEFAWDANBYHRAEISCMKBKFQXDAMRUGY4DUPB7JZX");
 await page.getByRole("button",{name:"Continue"}).click();
 const group=page.getByRole("group",{name:"Currency"});
 await expect(group.locator("label")).toHaveText(["EURC","USDC"]);
 await expect(group.getByRole("radio",{name:"EURC"})).toBeChecked();
 await group.getByText("USDC",{exact:true}).click();
 await page.getByRole("textbox",{name:"How much?"}).fill("3");
 await page.getByRole("button",{name:"Continue"}).click();
 await expect(page.getByText("3 USDC").first()).toBeVisible();
 await page.goto("/app/shield");
 await expect(page.getByRole("group",{name:"Currency"}).getByRole("radio")).toHaveCount(2);
 await page.getByRole("group",{name:"Currency"}).getByText("USDC",{exact:true}).click();
 await expect(page.getByText("How much test USDC do you want to make private?")).toBeVisible();
});

test("public balances list EURC and USDC before XLM",async({page})=>{
 await signIn(page);
 await horizon(page,r=>r.fulfill({json:{balances:[
  {asset_type:"native",balance:"9.0000000"},
  {asset_type:"credit_alphanum4",asset_code:"USDC",asset_issuer:"GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",balance:"2.0000000"},
  {asset_type:"credit_alphanum4",asset_code:"EURC",asset_issuer:"GB3Q6QDZYTHWT7E5PVS3W7FUT5GVAFC5KSZFFLPU25GO7VTC3NM2ZTVO",balance:"1.0000000"}]}}));
 await page.goto("/app");
 await expect(page.locator("section[aria-labelledby='public-title'] li span:first-child")).toHaveText(["EURC","USDC","XLM"]);
});
