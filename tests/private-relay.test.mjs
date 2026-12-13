// Hidden-sender relay BFF: bodies are rebuilt from validated fields only, and
// the route forwards the session's account with the client IP, never keys.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {relayBody} from "../src/lib/private-relay.ts";

const CH="GBRURB5LGEXTBWC2YA72KP2UOHLJKLFRVSBT4CIFLBVDGCVH3JE3MS3W";
const sign={channel:CH,leaseToken:"0123abcd",idempotencyKey:"a".repeat(64),transaction:"AAAAAgAAAAA="};

test("lease takes an empty body only",()=>{
 assert.equal(relayBody("lease",{}),"{}");
 assert.equal(relayBody("lease",{channel:CH}),null);
 assert.equal(relayBody("lease",[]),null);
});

test("sign takes exactly channel, lease, idempotency key and a base64 transaction",()=>{
 assert.deepEqual(JSON.parse(relayBody("sign",sign)),sign);
 assert.equal(relayBody("sign",{...sign,secret:"S..."}),null,"no extra fields");
 assert.equal(relayBody("sign",{...sign,channel:"CPOOL"}),null);
 assert.equal(relayBody("sign",{...sign,idempotencyKey:"short"}),null);
 assert.equal(relayBody("sign",{...sign,transaction:"<script>"}),null);
 assert.equal(relayBody("sign",{...sign,transaction:"A".repeat(120_001)}),null);
});

test("release takes exactly channel and lease",()=>{
 assert.deepEqual(JSON.parse(relayBody("release",{channel:CH,leaseToken:"x-1"})),{channel:CH,leaseToken:"x-1"});
 assert.equal(relayBody("release",{channel:CH,leaseToken:"x-1",extra:1}),null);
});

test("the route needs a session and same origin, and the app points the SDK at it",async()=>{
 const route=await readFile(new URL("../src/app/api/relay/private/[action]/route.ts",import.meta.url),"utf8");
 assert.match(route,/currentWalletIdentity\(\)/);
 assert.match(route,/validSameOrigin\(request\)/);
 assert.match(route,/x-stealthbridge-client-ip/);
 assert.match(route,/stealthbridge-private-relay-v1/);
 const lib=await readFile(new URL("../src/lib/private-payments.ts",import.meta.url),"utf8");
 assert.match(lib,/relayUrl: RELAY_URL/);
 assert.match(lib,/RELAY_URL = "\/api\/relay\/private"/);
});
