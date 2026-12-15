import {test} from "node:test";
import assert from "node:assert/strict";
import {readApi,readPrivatePayments,readHistory,readRelay,readRpc,lagMinutes,overallState,runChecks} from "../src/lib/status.ts";

const relay=(o={})=>({configured:true,network:"testnet",channels:4,channelsBelowThreshold:0,lowBalanceThresholdXlm:50,lowestChannelBalanceXlm:90,spentLast24hXlm:12.5,dailyBudgetXlm:1000,observedAtUnix:1,...o});

test("API: 200 is operational, a degraded readiness is degraded, other errors are down",()=>{
 assert.equal(readApi(200,{}).state,"operational");
 assert.equal(readApi(503,{details:{status:"degraded"}}).state,"degraded");
 assert.equal(readApi(500,null).state,"down");
 assert.equal(readApi(503,null).state,"down");
});

test("private payments are operational only when the server says testnet",()=>{
 assert.equal(readPrivatePayments({features:{private_payments:"testnet"}}).state,"operational");
 assert.equal(readPrivatePayments({features:{private_payments:"unavailable"}}).state,"down");
 assert.equal(readPrivatePayments({features:{}}).state,"unknown");
 assert.equal(readPrivatePayments(null).state,"unknown");
});

test("history: lag is ledgers x 5 s, degraded only past a day (hours of lag affect no one), down when not ready",()=>{
 assert.equal(lagMinutes(156),13);
 const ok=readHistory({ready:true,archivedTip:1,rpcOldest:1,lagLedgers:156});
 assert.equal(ok.state,"operational");
 assert.match(ok.detail,/about 13 minutes behind/);
 // Regression: 2 h of lag (an hourly archiver plus scheduling delay) showed as degraded on the live site.
 const hours=readHistory({ready:true,lagLedgers:1500});                          // 125 min
 assert.equal(hours.state,"operational");
 assert.match(hours.detail,/about 2 hours behind.*doesn't affect you/);
 assert.equal(readHistory({ready:true,lagLedgers:17280}).state,"operational");   // exactly 24 h
 const slow=readHistory({ready:true,lagLedgers:20000});                          // ~28 h
 assert.equal(slow.state,"degraded");
 assert.match(slow.detail,/about 28 hours behind/);
 assert.equal(readHistory({ready:false,lagLedgers:0}).state,"down");
 assert.equal(readHistory({ready:true,lagLedgers:null}).state,"operational");
 assert.doesNotMatch(readHistory({ready:true,lagLedgers:null}).detail,/behind/);
 assert.equal(readHistory({}).state,"unknown");
});

test("relay: funded is operational, some low is degraded, all low, unconfigured or over budget is down",()=>{
 const ok=readRelay(relay());
 assert.equal(ok.state,"operational");
 assert.deepEqual([ok.meter.value,ok.meter.max],[12.5,1000]);
 assert.equal(readRelay(relay({channelsBelowThreshold:1})).state,"degraded");
 assert.equal(readRelay(relay({channelsBelowThreshold:4})).state,"down");
 assert.equal(readRelay(relay({configured:false})).state,"down");
 assert.equal(readRelay(relay({spentLast24hXlm:1000})).state,"down");
 assert.equal(readRelay({configured:true}).state,"unknown");
 assert.equal(readRelay("x").state,"unknown");
});

test("relay output never carries an address",()=>{
 const r=readRelay(relay({address:"G"+"A".repeat(55)}));
 assert.doesNotMatch(JSON.stringify(r),/G[A-Z2-7]{55}/);
});

test("RPC: healthy, other statuses, errors",()=>{
 assert.equal(readRpc(200,{result:{status:"healthy"}}).state,"operational");
 assert.equal(readRpc(200,{result:{status:"unhealthy"}}).state,"degraded");
 assert.equal(readRpc(500,null).state,"down");
 assert.equal(readRpc(200,{}).state,"unknown");
});

test("overall state: worst known wins; all unknown says so; unknown never reads as healthy",()=>{
 const mk=(...s)=>s.map((state,i)=>({id:String(i),name:"x",state,detail:"",checkedAt:0}));
 assert.equal(overallState(mk("operational","operational")).state,"operational");
 assert.equal(overallState(mk("operational","degraded","unknown")).state,"degraded");
 assert.equal(overallState(mk("operational","down","degraded")).state,"down");
 assert.equal(overallState(mk("operational","unknown")).state,"unknown");
 assert.match(overallState(mk("unknown","unknown")).headline,/couldn't read/);
});

test("runChecks: unreachable endpoints are unknown, each check carries its own time, and only public GETs and getHealth are sent",async()=>{
 const seen=[];
 const down=async(url,init)=>{seen.push([String(url),init?.method??"GET"]);throw new TypeError("offline");};
 let t=1000;
 const results=await runChecks(down,()=>t++);
 assert.deepEqual(results.map(r=>r.id),["api","private-payments","history","relay","rpc"]);
 assert.ok(results.every(r=>r.state==="unknown"));
 assert.equal(new Set(results.map(r=>r.checkedAt)).size,5);
 assert.deepEqual(seen.map(([u,m])=>m+" "+new URL(u).pathname).sort(),["GET /ready","GET /v1/diagnostics/features","GET /v1/history/health","GET /v1/relay/private/status","POST /"]);
});
