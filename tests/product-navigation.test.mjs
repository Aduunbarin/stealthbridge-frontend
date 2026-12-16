import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {access} from "node:fs/promises";
const get=path=>readFile(path,"utf8");
const exists=path=>access(path).then(()=>true,()=>false);

test("each workspace's navigation holds only its own screens (CLAUDE.md UX rules)",async()=>{
 const shell=await get("src/components/app-shell.tsx");
 const personal=shell.slice(shell.indexOf("const PERSONAL"),shell.indexOf("function businessItems"));
 assert.deepEqual([...personal.matchAll(/href: "([^"]+)"/g)].map(m=>m[1]),["/app","/app/send","/app/receive","/app/activity"]);
 const business=shell.slice(shell.indexOf("function businessItems"),shell.indexOf("const SETTINGS"));
 for(const label of ["Overview","Payouts","Approvals","Team","Business profile","Developers"])assert.match(business,new RegExp(`label: "${label}"`));
 // Team and Developers are for owners and admins only.
 assert.match(business,/manage \? \[\{ href: `\$\{base\}\/team`/);
 assert.match(business,/manage \? \[\{ href: `\$\{base\}\/developers`/);
 assert.match(shell,/Create a business/);
 assert.doesNotMatch(shell,/\/app\/privacy/);
 assert.match(shell,/id="main-content"/);
 assert.match(await get("src/app/layout.tsx"),/className="skip-link" href="#main-content"/);
});

test("public XLM payment and off-vision screens are gone",async()=>{
 for(const removed of ["src/app/app/accounts","src/app/app/routes","src/app/app/instructions",
  "src/app/app/business/payments","src/app/app/business/batch","src/app/preview","src/app/explorer",
  "src/app/wallet","src/app/routes","src/app/platform","src/app/discover",
  "src/components/smart-account-payment.tsx","src/lib/smart-account-payments.ts",
  "src/app/api/account/smart-accounts/payments","src/app/api/account/smart-accounts/deployments"])
  assert.equal(await exists(removed),false,removed);
 const send=await get("src/app/app/send/page.tsx");
 assert.doesNotMatch(send,/SmartAccountPayment|XLM/);
});

test("customer copy never says private payments are permanently unavailable, and states the public edges",async()=>{
 for(const file of ["src/components/home.tsx","src/components/settings/account.tsx","src/components/settings/security.tsx","src/components/settings/privacy.tsx","src/components/app/dashboard.tsx","src/components/app/send-flow.tsx","src/components/app/shield-flow.tsx","src/components/app/receive.tsx"]){
  const src=await get(file);
  assert.doesNotMatch(src,/Not available yet|payments are public on Stellar|not confidential/i,file);
 }
 const send=await get("src/components/app/send-flow.tsx");
 assert.match(send,/your address made a private payment/);
 assert.match(await get("src/components/app/shield-flow.tsx"),/Adding funds is a public Stellar transaction/);
 // No simulated success: the final step needs an unlocked private balance, and a receipt only comes from the SDK after confirmation.
 assert.match(send,/Approve and send privately/);
 assert.match(send,/disabled=\{status\.state !== "ready" \|\| op\.busy\}/);
 assert.match(send,/op\.receipt \? <ConfirmedReceipt/);
});
