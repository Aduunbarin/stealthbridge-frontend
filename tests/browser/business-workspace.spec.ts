import {expect,test,type Page,type Route} from "@playwright/test";
import {signIn} from "./instruction-auth-helper";

// Browser fixtures only: every /api/* business call is answered here, so the
// test never writes to Neon or the live backend.
const ORG="9a1a395f-249c-4907-b657-d48df4b38d28";
const OTHER="0abf7c9e-249c-4907-b657-d48df4b38d29";
const TEAMMATE="GAAACAQDAQCQMBYIBEFAWDANBYHRAEISCMKBKFQXDAMRUGY4DUPB7JZX";
const flags={payment_execution_enabled:false,organization_payment_authorized:false};

async function fixtures(page:Page,address:string){
 const state={invites:[] as Record<string,unknown>[],keys:[] as Record<string,unknown>[],hooks:[] as Record<string,unknown>[],
  roleChanges:[] as unknown[],links:[] as Record<string,unknown>[]};
 await page.route("**/api/account/directory",r=>r.fulfill({json:{schema_version:1,network:"testnet",source:"neon-active-memberships",
  account_address:address,organizations:[{id:ORG,display_name:"Acme Testnet Ltd",role:"owner"},{id:OTHER,display_name:"Viewer Co",role:"viewer"}],has_more:false,...flags}}));
 await page.route("**/api/account/business-onboarding",r=>r.fulfill({json:{schema_version:1,network:"testnet",source:"neon-pending-business-applications",
  account_address:address,applications:[{id:ORG,display_name:"Acme Testnet Ltd",status:"active",role:"owner"}],has_more:false,organization_verified:false,...flags}}));
 await page.route("**/api/account/organizations/*/team",async(r:Route)=>{
  if(r.request().method()==="POST"){
   const body=r.request().postDataJSON() as {action:string;account_address:string;role?:string};
   state.roleChanges.push(body);
   return r.fulfill({json:{schema_version:1,organization_id:ORG,account_address:body.account_address,action:body.action==="remove"?"removed":"role_changed",
    from_role:"viewer",role:body.role??null,event_id:"1b1a395f-249c-4907-b657-d48df4b38d28"}});
  }
  const members=[{account_address:address,role:"owner",joined_at_unix:1800000000},{account_address:TEAMMATE,role:state.roleChanges.length?"approver":"viewer",joined_at_unix:1800000100}]
   .sort((a,b)=>a.account_address<b.account_address?-1:1);
  await r.fulfill({json:{schema_version:1,network:"testnet",source:"neon-organization-team",account_address:address,
   organization:{id:ORG,display_name:"Acme Testnet Ltd",status:"active",your_role:"owner"},members,next_cursor:null,
   business_verified:false,invitation_issuance_enabled:true,...flags}});
 });
 await page.route("**/api/account/team-invites*",async(r:Route)=>{
  if(r.request().method()==="POST"){
   const body=r.request().postDataJSON() as {action:string;invited_account?:string;invitation_id?:string};
   if(body.action==="create")state.invites.push({id:"2b1a395f-249c-4907-b657-d48df4b38d28",organization_id:ORG,organization_name:"Acme Testnet Ltd",
    peer_address:body.invited_account,role:"viewer",status:"pending",created_at_unix:1800000000,expires_at_unix:1800604800});
   if(body.action==="revoke")state.invites=state.invites.map(i=>i.id===body.invitation_id?{...i,status:"revoked"}:i);
   if(body.action==="create_link"){
    state.links.push({id:"3b1a395f-249c-4907-b657-d48df4b38d28",organization_id:ORG,organization_name:"Acme Testnet Ltd",role:"viewer",status:"pending",
     accepted_by:null,created_at_unix:1800000000,expires_at_unix:1800604800});
    return r.fulfill({status:201,json:{schema_version:1,invitation_id:"3b1a395f-249c-4907-b657-d48df4b38d28",organization_id:ORG,role:"viewer",
     token_once:"sbinv_"+"ab".repeat(32),expires_at_unix:1800604800}});
   }
   return r.fulfill({status:204,body:""});
  }
  await r.fulfill({json:{schema_version:1,network:"testnet",source:"neon-team-invitations",account_address:address,received:[],
   sent:state.invites,received_more:false,sent_more:false,business_verified:false,...flags,links:state.links,links_available:true}});
 });
 await page.route("**/api/business/api-credentials*",async(r:Route)=>{
  const m=r.request().method();
  if(m==="POST"){
   const b=r.request().postDataJSON() as {id:string;label:string;scopes:string};
   state.keys.unshift({id:b.id,label:b.label,scopes:b.scopes,key_prefix:"sb_test_0123abcd",created_by:address,created_at_unix:1800000000,revoked_at_unix:null});
   return r.fulfill({json:{issued:true,id:b.id,key_prefix:"sb_test_0123abcd",token_once:"sb_test_0123abcd"+"e".repeat(56),created_at_unix:1800000000}});
  }
  if(m==="DELETE"){
   const b=r.request().postDataJSON() as {id:string};
   state.keys=state.keys.map(k=>k.id===b.id?{...k,revoked_at_unix:1800000500}:k);
   return r.fulfill({json:{revoked:true,id:b.id,revoked_at_unix:1800000500}});
  }
  await r.fulfill({json:{schema_version:1,organization_id:ORG,items:state.keys}});
 });
 await page.route("**/api/business/webhooks/test",r=>r.fulfill({json:{schema_version:1,recorded:true,delivery:{id:ORG,webhook_id:ORG,event_id:ORG,
  event_type:"webhook.test",status:"delivered",http_status:200,failure:null,duration_ms:84,attempted_at_unix:1800000600}}}));
 await page.route("**/api/business/webhooks/deliveries*",r=>r.fulfill({json:{schema_version:1,deliveries_available:true,items:[]}}));
 await page.route("**/api/business/webhooks?*",r=>r.fulfill({json:{schema_version:1,organization_id:ORG,items:state.hooks,supported_events:["webhook.test","team.member_joined"]}}));
 await page.route("**/api/business/webhooks",async(r:Route)=>{
  const b=r.request().postDataJSON() as {id:string;endpoint_url:string;subscribed_events:string;enabled:boolean};
  state.hooks=[{...b,secret_prefix:"sbwh_test_0123",created_by:address,created_at_unix:1800000000,updated_at_unix:1800000000}];
  delete (state.hooks[0] as Record<string,unknown>).organization_id;
  await r.fulfill({json:{saved:true,id:b.id,secret_prefix:"sbwh_test_0123",signing_secret_once:"sbwh_test_"+"c".repeat(64),updated_at_unix:1800000000}});
 });
 return state;
}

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
 await expect(page.getByText("Coming next")).toBeVisible();
 await expect(page.locator("main form")).toHaveCount(0);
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
