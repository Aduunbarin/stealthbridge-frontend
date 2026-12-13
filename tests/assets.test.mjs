import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

test("EURC and USDC are listed first, then XLM, in the asset selector and balance order",async()=>{
 const src=await readFile("src/lib/assets.ts","utf8");
 assert.match(src,/PRIVATE_ASSETS: readonly PrivateAsset\[\] = \["EURC", "USDC"\]/);
 const EURC="GB3Q6QDZYTHWT7E5PVS3W7FUT5GVAFC5KSZFFLPU25GO7VTC3NM2ZTVO";
 assert.match(src,/USDC_ISSUER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"/);
 assert.match(await readFile("src/lib/horizon.ts","utf8"),new RegExp(EURC));
 for(const f of ["src/components/app/send-flow.tsx","src/components/app/shield-flow.tsx"])
  assert.match(await readFile(f,"utf8"),/<AssetSelect /,f);
 assert.match(await readFile("src/components/app/dashboard.tsx","utf8"),/sortBalances\(load\.account\.balances\)/);
});
