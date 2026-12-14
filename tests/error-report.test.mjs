import {test} from "node:test";
import assert from "node:assert/strict";
import {buildErrorReport,safeRoute,userAgentFamily} from "../src/lib/error-report.ts";

const ctx={pathname:"/app/send",userAgent:"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",appVersion:"0.1.0",sdkVersion:"0.4.0-next.5"};
const ADDR="G"+"ABCDEFGHIJKLMNOPQRSTUVWXYZ234567ABCDEFGHIJKLMNOPQRSTUVW".slice(0,55);

test("a nasty error cannot put an address, key, amount, query or raw message in the report",()=>{
 const nasty=Object.assign(new Error(`failed paying ${ADDR} 12.50 EURC secret S${ADDR.slice(1)} sbz1:${"a".repeat(64)} https://x.test/p?token=abc#frag ${"ab".repeat(32)}`),
  {code:`NETWORK ${ADDR}`,cause:{amount:"99.99"},stack:`at ${ADDR}`,toString(){return ADDR;}});
 const r=buildErrorReport(nasty,{...ctx,pathname:`/app/send/${ADDR}?to=${ADDR}&amount=12.50#top`});
 const json=JSON.stringify(r);
 assert.equal(r.code,"UNKNOWN");           // an unrecognised code is never forwarded
 assert.equal(r.route,"/app/send/:id");
 assert.doesNotMatch(json,/G[A-Z2-7]{20,}|S[A-Z2-7]{20,}|sbz1|12\.50|99\.99|token|frag|https?:|\?|[0-9a-f]{32}/);
 assert.deepEqual(Object.keys(r).sort(),["appVersion","code","message","route","sdkVersion","userAgentFamily"]);
});

test("the message is fixed per known code and never the error's own text",()=>{
 const a=buildErrorReport(Object.assign(new Error("one"),{code:"PROOF_FAILED"}),ctx);
 const b=buildErrorReport(Object.assign(new Error("something else entirely"),{code:"PROOF_FAILED"}),ctx);
 assert.equal(a.code,"PROOF_FAILED");
 assert.equal(a.message,b.message);
 assert.doesNotMatch(a.message,/one|else/);
});

test("odd inputs give UNKNOWN or nothing, never throw",()=>{
 for(const e of [null,undefined,"boom",42,{},{code:7},{code:"__proto__"},{code:"toString"},{code:"constructor"}])
  assert.equal(buildErrorReport(e,ctx).code,"UNKNOWN");
});

test("the user's own choices are not reported",()=>{
 assert.equal(buildErrorReport({code:"WALLET_REJECTED"},ctx),null);
 assert.equal(buildErrorReport({code:"INVALID_INPUT"},ctx),null);
});

test("route keeps plain path words only",()=>{
 assert.equal(safeRoute("/app/shield"),"/app/shield");
 assert.equal(safeRoute("/app/shield?amount=12.50#x"),"/app/shield");
 assert.equal(safeRoute("/app/r/"+"ab".repeat(32)),"/app/r/:id");
 assert.equal(safeRoute("/"),"/");
});

test("versions must look like versions, otherwise they are 'unknown'; the browser is a family only",()=>{
 assert.equal(buildErrorReport({},{...ctx,appVersion:"1.0.0 <script>",sdkVersion:undefined}).appVersion,"unknown");
 assert.equal(buildErrorReport({},{...ctx,sdkVersion:undefined}).sdkVersion,"unknown");
 assert.equal(userAgentFamily(ctx.userAgent),"Chrome");
 assert.equal(userAgentFamily("Mozilla/5.0 (Macintosh) AppleWebKit/605 Version/17 Safari/605"),"Safari");
 assert.equal(userAgentFamily("Mozilla/5.0 Gecko/20100101 Firefox/130.0"),"Firefox");
 assert.equal(userAgentFamily("Mozilla/5.0 Chrome/130 Safari/537 Edg/130"),"Edge");
 assert.equal(userAgentFamily("curl/8"),"Other");
 assert.match(buildErrorReport({},ctx).userAgentFamily,/^[A-Za-z][A-Za-z ]{0,23}$/);
});
