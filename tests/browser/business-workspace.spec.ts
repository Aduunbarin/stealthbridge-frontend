import {expect,test} from "@playwright/test";
import {signIn} from "./instruction-auth-helper";
import {ORG,OTHER,TEAMMATE,flags,fixtures} from "./business-fixtures";
test("switching workspaces changes the navigation; viewers don't see owner areas",async({page})=>{
 const address=await signIn(page);
 await fixtures(page,address);
 await page.route("https://horizon-testnet.stellar.org/**",r=>r.fulfill({status:404,json:{}}));
 await page.goto("/app");
 const areas=page.getByRole("navigation",{name:"Product areas"});
 await expect(areas.getByRole("link",{name:"Activity"})).toBeVisible();
 await page.getByRole("button",{name:/Switch workspace/}).click();
 await page.getByRole("group",{name:"Workspaces"}).getByRole("link",{name:/Acme Testnet Ltd/}).click();
 await expect(page).toHaveURL(new RegExp(`/app/business/${ORG}$`));
 await expect(page.getByRole("heading",{level:1,name:"Acme Testnet Ltd"})).toBeVisible();
 for(const label of ["Overview","Payouts","Approvals","Team","Business profile","Developers"])
  await expect(areas.getByRole("link",{name:label,exact:true})).toBeVisible();
 await expect(page.getByText("2 members")).toBeVisible();
 await page.getByRole("button",{name:/Switch workspace/}).click();
 await page.getByRole("group",{name:"Workspaces"}).getByRole("link",{name:/Viewer Co/}).click();
 await expect(page.getByRole("heading",{level:1,name:"Viewer Co"})).toBeVisible();
 await expect(areas.getByRole("link",{name:"Team",exact:true})).toHaveCount(0);
 await expect(areas.getByRole("link",{name:"Developers",exact:true})).toHaveCount(0);
 await page.goto(`/app/business/${OTHER}/developers`);
 await expect(page.getByRole("heading",{name:"Owners and admins only"})).toBeVisible();
 await page.goto(`/app/business/${OTHER}/payouts`);
 await expect(page.getByRole("heading",{name:"No payouts yet"})).toBeVisible();
 await expect(page.getByRole("button",{name:"New payout"})).toHaveCount(0);
 await page.goto("/app/business/5c1a395f-249c-4907-b657-d48df4b38d28");
 await expect(page.getByRole("heading",{name:"You're not a member of this business"})).toBeVisible();
});

test("an owner invites a teammate, changes a role and makes an invitation link",async({page,context})=>{
 const address=await signIn(page);
 const state=await fixtures(page,address);
 await context.grantPermissions(["clipboard-read","clipboard-write"]);
 await page.goto(`/app/business/${ORG}/team`);
 await expect(page.getByRole("heading",{level:1,name:"Team"})).toBeVisible();
 await page.getByLabel("Their Stellar address").fill(TEAMMATE);
 await page.getByRole("button",{name:"Invite by address"}).click();
 await expect(page.getByText(/Invitation sent/)).toBeVisible();
 const invitations=page.getByRole("list",{name:"Invitations"});
 await expect(invitations.getByText("pending")).toBeVisible();
 await invitations.getByRole("button",{name:"Revoke"}).click();
 await expect(invitations.getByText("revoked")).toBeVisible();
 await page.getByLabel(/^Role for GAAACA/).selectOption("approver");
 await expect(page.getByText(/is now approver/)).toBeVisible();
 expect(state.roleChanges).toEqual([{action:"change_role",account_address:TEAMMATE,role:"approver"}]);
 await expect(page.getByRole("list",{name:"Team members"}).getByRole("listitem",{name:"You"}).getByRole("combobox")).toHaveCount(0);
 await page.getByRole("button",{name:"Create a link"}).click();
 await expect(page.getByText("Copy this link now. It won't be shown again.")).toBeVisible();
 await expect(page.getByText(new RegExp("/join#sbinv_"+"ab".repeat(32)))).toBeVisible();
});

test("an owner creates and revokes an API key and adds a webhook",async({page})=>{
 const address=await signIn(page);
 await fixtures(page,address);
 await page.goto(`/app/business/${ORG}/developers`);
 await expect(page.getByRole("heading",{level:1,name:"Developers"})).toBeVisible();
 await expect(page.getByText("No API keys yet")).toBeVisible();
 await page.getByLabel("Key name").fill("Payroll system");
 await page.getByRole("button",{name:"Create key"}).click();
 await expect(page.getByText("Copy your API key now. It won't be shown again.")).toBeVisible();
 await expect(page.getByText("sb_test_0123abcd"+"e".repeat(56))).toBeVisible();
 await page.getByRole("button",{name:"I've saved it"}).click();
 await expect(page.getByText("sb_test_0123abcd"+"e".repeat(56))).toHaveCount(0);
 const keys=page.getByRole("list",{name:"API keys"});
 await expect(keys.getByText("Payroll system")).toBeVisible();
 await keys.getByRole("button",{name:"Revoke…"}).click();
 await keys.getByRole("button",{name:"Revoke",exact:true}).click();
 await expect(keys.getByText(/Revoked/)).toBeVisible();

 await page.getByLabel("Endpoint URL").fill("http://127.0.0.1/hook");
 await expect(page.getByText(/Use an https:\/\/ address/)).toBeVisible();
 await expect(page.getByRole("button",{name:"Add endpoint"})).toBeDisabled();
 await page.getByLabel("Endpoint URL").fill("https://hooks.example.com/stealthbridge");
 await page.getByRole("button",{name:"Add endpoint"}).click();
 await expect(page.getByText("Copy your signing secret now. It won't be shown again.")).toBeVisible();
 const hooks=page.getByRole("list",{name:"Webhook endpoints"});
 await expect(hooks.getByText("https://hooks.example.com/stealthbridge")).toBeVisible();
 await hooks.getByRole("button",{name:"Send test event"}).click();
 await expect(page.getByText("Test event delivered (HTTP 200).")).toBeVisible();
});

test("creating a business lands in its workspace",async({page})=>{
 const address=await signIn(page);
 await fixtures(page,address);
 await page.unroute("**/api/account/business-onboarding");
 await page.route("**/api/account/business-onboarding",r=>r.fulfill({status:r.request().method()==="POST"?201:200,json:{schema_version:1,network:"testnet",
  source:"neon-pending-business-applications",account_address:address,applications:r.request().method()==="POST"?[{id:ORG,display_name:"Acme Testnet Ltd",status:"active",role:"owner"}]:[],
  has_more:false,organization_verified:false,...flags}}));
 await page.goto("/app/business/new");
 await page.getByLabel("Business name").fill("Acme Testnet Ltd");
 await page.getByRole("button",{name:"Create business"}).click();
 await expect(page).toHaveURL(new RegExp(`/app/business/${ORG}$`));
 await expect(page.getByRole("heading",{level:1,name:"Acme Testnet Ltd"})).toBeVisible();
});
