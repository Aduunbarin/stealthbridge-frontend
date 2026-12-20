import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {mayChange,validTeamChange,validTeamChangeResult} from "../src/lib/organization-team.ts";
import {
 validApiCredentialList,validIssuedCredential,validIssueCredentialInput,validWebhookInput,validWebhookUrl,validEventList,
 validSavedWebhook,validTestDelivery,validDeliveryList
} from "../src/lib/business-api.ts";

const org="9a1a395f-249c-4907-b657-d48df4b38d28";
const member="GC3YRVLB7IN7SNUYVWFUC6OD3QWJXCUZ4HOBNIPVGY7BZDVOYMDNX5TN";

test("team changes mirror the backend's who-may-change-whom rule",()=>{
 assert.equal(mayChange("owner","admin","viewer"),true);
 assert.equal(mayChange("admin","operator","approver"),true);
 assert.equal(mayChange("admin","admin","viewer"),false);
 assert.equal(mayChange("admin","viewer","admin"),false);
 assert.equal(mayChange("operator","viewer","approver"),false);
 assert.equal(validTeamChange({action:"change_role",account_address:member,role:"approver"}),true);
 assert.equal(validTeamChange({action:"remove",account_address:member}),true);
 assert.equal(validTeamChange({action:"change_role",account_address:member,role:"member"}),false);
 assert.equal(validTeamChange({action:"remove",account_address:member,role:"viewer"}),false);
 const result={schema_version:1,organization_id:org,account_address:member,action:"role_changed",from_role:"viewer",role:"approver",event_id:"1b1a395f-249c-4907-b657-d48df4b38d28"};
 assert.equal(validTeamChangeResult(result,org),true);
 assert.equal(validTeamChangeResult({...result,organization_id:"0abf7c9e-249c-4907-b657-d48df4b38d29"},org),false);
 assert.equal(validTeamChangeResult({...result,action:"removed",role:null},org),true);
});

test("API keys are shown once and listed without secrets",()=>{
 const issued={issued:true,id:org,key_prefix:"sb_test_0123abcd",token_once:"sb_test_0123abcd"+"e".repeat(56),created_at_unix:1800000000};
 assert.equal(validIssuedCredential(issued),true);
 assert.equal(validIssuedCredential({...issued,token_once:"sk_live_x"}),false);
 const item={id:org,label:"Payroll",scopes:"api:testnet",key_prefix:"sb_test_0123abcd",created_by:member,created_at_unix:1800000000,revoked_at_unix:null};
 assert.equal(validApiCredentialList({schema_version:1,organization_id:org,items:[item]},org),true);
 assert.equal(validApiCredentialList({schema_version:1,organization_id:"0abf7c9e-249c-4907-b657-d48df4b38d29",items:[item]},org),false);
 assert.equal(validIssueCredentialInput({organization_id:org,id:org,label:"Payroll",scopes:"api:testnet"}),true);
 assert.equal(validIssueCredentialInput({organization_id:org,id:org,label:"<x>",scopes:"api:testnet"}),false);
});

test("webhook endpoints are HTTPS DNS names with known events",()=>{
 assert.equal(validWebhookUrl("https://hooks.example.com/sb"),true);
 for(const bad of ["http://hooks.example.com/sb","https://127.0.0.1/sb","https://localhost/sb","https://hooks.example.com:8443/sb","https://user:pw@hooks.example.com/"])
  assert.equal(validWebhookUrl(bad),false,bad);
 assert.equal(validEventList("*"),true);
 assert.equal(validEventList("webhook.test,team.member_joined"),true);
 assert.equal(validEventList("payment.sent"),false);
 assert.equal(validWebhookInput({organization_id:org,id:org,endpoint_url:"https://hooks.example.com/sb",subscribed_events:"*",enabled:true}),true);
 assert.equal(validSavedWebhook({saved:true,id:org,secret_prefix:"sbwh_test_0123",signing_secret_once:"sbwh_test_"+"a".repeat(64),updated_at_unix:1800000000}),true);
 const delivery={id:org,webhook_id:org,event_id:org,event_type:"webhook.test",status:"failed",http_status:null,failure:"dns",duration_ms:12,attempted_at_unix:1800000000};
 assert.equal(validTestDelivery({schema_version:1,delivery,recorded:true}),true);
 assert.equal(validDeliveryList({deliveries_available:true,items:[delivery]}),true);
 assert.equal(validTestDelivery({delivery:{...delivery,status:"sent"},recorded:true}),false);
});

test("business screens read memberships from the backend and never pay",async()=>{
 const workspaces=await readFile("src/lib/workspaces.ts","utf8");
 assert.match(workspaces,/getAccountDirectory\(address, ctl\.signal\)/);
 assert.match(workspaces,/loadBusinessOnboarding\(address, ctl\.signal\)/);
 assert.match(workspaces,/Promise\.allSettled\(/);
 for(const f of ["overview","team","profile","developers","create","payouts","payout-parts","payout-import","approvals","gate"]){
  const src=await readFile(`src/components/business/${f}.tsx`,"utf8");
  assert.doesNotMatch(src,/localStorage|mockOrganization|fakeBalance|sendTransaction|approveTransfer/i,f);
 }
 const dev=await readFile("src/components/business/developers.tsx","utf8");
 assert.match(dev,/A key can&apos;t move money/);
 assert.match(dev,/won&apos;t be shown again/);
});
