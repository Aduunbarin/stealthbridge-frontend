import {test} from "node:test";
import assert from "node:assert/strict";
import {checkRows,readPayoutCsv,splitCsv,totals} from "../src/lib/payout-csv.ts";

const to=`sbz1:${"ab".repeat(32)}:${"cd".repeat(64)}`,G="GAAACAQDAQCQMBYIBEFAWDANBYHRAEISCMKBKFQXDAMRUGY4DUPB7JZX";
const ids=()=>{let n=0;return ()=>`00000000-0000-4000-8000-${String(++n).padStart(12,"0")}`;};
const read=(text)=>readPayoutCsv(text,ids());

test("a spreadsheet's CSV is read: BOM, quotes, commas and line breaks in a reference, CRLF, semicolons",()=>{
 const rows=read(`\uFEFFRecipient,Asset,Amount,Reference\r\n${to},eurc,12.5,"Invoice 7, ""March"""\r\n\r\n${G},USDC,3,\r\n`);
 assert.deepEqual(rows.map(r=>[r.line,r.asset,r.amount,r.reference,r.problem]),[[2,"EURC","12.5",'Invoice 7, "March"',null],[4,"USDC","3","",null]]);
 assert.equal(read(`amount;asset;recipient\n1;EURC;${G}`)[0].problem,null);
 assert.deepEqual(splitCsv('a,b\n"x\ny",2\nz,3').map(r=>r.line),[1,2,4]);
 assert.throws(()=>read('recipient,asset,amount\n"x'),/never ends/);
 assert.throws(()=>read("name,amount\nx,1"),/name the columns/);
});

test("problems are explained per row and nothing bad counts towards the totals",()=>{
 const rows=read(["recipient,asset,amount,reference",`${G},EURC,0.1,a`,`${G},EURC,0.2,b`,`${G},EURC,0.10,c`,`${G},EURC,1.12345678,d`,`${G},EURC,"1,000",e`,
  `${G},BTC,1,f`,`G123,EURC,1,g`,`${G},USDC,0,h`,`${G},USDC,5,=HYPERLINK("x")`,`${G},USDC,-5,i`].join("\n"));
 assert.deepEqual(rows.map(r=>!!r.problem),[false,false,false,true,true,true,true,true,true,true]);
 assert.equal(rows[2].duplicateOf,2);
 assert.deepEqual(totals(rows),[{asset:"EURC",count:3,amount:"0.4"}]);
 const fixed=checkRows(rows.map((r,i)=>i===3?{...r,amount:"1.1234567"}:r));
 assert.deepEqual(totals(fixed),[{asset:"EURC",count:4,amount:"1.5234567"}]);
});

test("a file can't hold more than 500 payments",()=>{
 const lines=(n)=>["recipient,asset,amount",...Array.from({length:n},()=>`${G},EURC,1`)].join("\n");
 assert.equal(read(lines(500)).length,500);
 assert.throws(()=>read(lines(501)),/up to 500/);
});
