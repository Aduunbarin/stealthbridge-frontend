import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
test("balance reads only real public data and invents no private balance; settings keep the display name only",async()=>{
 const home=await readFile("src/components/app/dashboard.tsx","utf8");
 const horizon=await readFile("src/lib/horizon.ts","utf8");
 const settings=await readFile("src/components/settings/settings.tsx","utf8");
 assert.match(home,/readPublicAccount\(address, ctl\.signal\)/);
 assert.match(horizon,/horizon-testnet\.stellar\.org/);
 assert.match(home,/Private balance unavailable/);
 assert.match(settings,/Not your legal name/);
 assert.doesNotMatch(home,/localStorage|fakeBalance|mockLedger|exampleTransaction|transferFunds/);
 assert.doesNotMatch(settings,/COUNTRIES|residence_country: e|What brings you/);
 assert.doesNotMatch(settings,/localStorage/);
});

test("production smoke exercises signed-in real account reads without financial writes",async()=>{
 const smoke=await readFile("scripts/smoke-customer-journey.mjs","utf8");
 assert.match(smoke,/generateKeyPairSync\("ed25519"\)/);
 assert.match(smoke,/Stellar Signed Message/);
 assert.match(smoke,/\/api\/account\/profile/);
 assert.match(smoke,/\/api\/account\/business-onboarding/);
 assert.match(smoke,/transactionsBroadcast:0/);
 assert.doesNotMatch(smoke,/method:"PATCH"|method:"DELETE"|\/v1\/settlements|\.sendTransaction\(/);
});
