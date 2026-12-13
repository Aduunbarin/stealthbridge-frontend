import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const get=p=>readFile(p,"utf8");

test("every session cookie carries a random server-side session id",async()=>{
 const auth=await get("src/lib/wallet-auth.ts");
 assert.match(auth,/const sid=randomUUID\(\)/);
 assert.match(auth,/typeof item\.sid!=="string"\|\|!SESSION_ID\.test\(item\.sid\)/);
});

test("sign-in registers the session and a revoked session counts as signed out",async()=>{
 const verify=await get("src/app/api/auth/verify/route.ts");
 assert.match(verify,/registerSession\(challenge\.address,session\.sessionId,session\.expires/);
 const server=await get("src/lib/auth-server.ts");
 assert.match(server,/checkSession\(session\.address,session\.sessionId\)\)==="revoked"\?null:session/);
 const lib=await get("src/lib/account-sessions.ts");
 // Only an explicit backend "active: false" revokes; an unreachable backend keeps the signed cookie.
 assert.match(lib,/data\.active \? "active" : "revoked"\) : "unavailable"/);
 assert.match(lib,/SESSIONS_DOMAIN = "stealthbridge-account-sessions-v1"/);
});

test("logout ends the server-side session and sign out everywhere clears this cookie",async()=>{
 assert.match(await get("src/app/api/auth/logout/route.ts"),/revokeSessions\(session\.address,\{sessionId:session\.sessionId\}\)/);
 const route=await get("src/app/api/account/sessions/route.ts");
 assert.match(route,/revokeSessions\(identity\.address,"all"\)/);
 assert.match(route,/response\.cookies\.delete\(SESSION_COOKIE\)/);
 assert.match(route,/validSameOrigin\(request\)/);
});

test("businesses show they are unverified on Testnet",async()=>{
 for(const f of ["src/components/business/overview.tsx","src/components/business/profile.tsx"])
  assert.match(await get(f),/Unverified \(Testnet\)/,f);
});
