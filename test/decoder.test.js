"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const rx = require("../web/decoder.js");
const read = file => fs.readFileSync(path.join(__dirname, "..", file),"utf8").replaceAll("\r","");
const demo = read("examples/capture.csv");

test("bundled demo is the unmodified simulated trace",()=>{
  assert.equal(vm.runInNewContext(read("web/demo.js")+"\nDEMO"),demo);
});
test("real RTL trace and event outputs match the independent decoder",()=>{
  const source = process.env.UART_TRACE || "examples";
  const rows = rx.parse(read(source+"/capture.csv"));
  const events = rx.decode(rows,115200);
  assert.equal(rx.estimate(rows),115200);
  assert.deepEqual(events.map(f=>f.status),["ok","ok","ok","ok","glitch","stop","ok","ok"]);
  assert.deepEqual(events.map(f=>f.byte),[85,65,82,84,null,33,79,75]);
  let held=0;
  const actual = events.map(f=>{
    if (f.status==="ok") held=f.byte;
    return [+(f.status==="ok"),+(f.status==="stop"),+(f.status==="glitch"),held].join(",");
  });
  assert.deepEqual(actual,read(source+"/events.csv").trim().split("\n").slice(1));
});

test("all byte values, adjacent frames and ±2% transmit period",()=>{
  for(const bit of [9.8,10,10.2]) {
    const rows=[{t:0,v:1}];
    // Use uniform samples instead of the application's edge generator.
    for(let n=0;n<256;n++) {
      const bits="0"+n.toString(2).padStart(8,"0").split("").reverse().join("")+"1";
      for(const b of bits) rows.push({t:rows.length*bit,v:+b});
    }
    rows.push({t:rows.length*bit,v:1});
    const decoded=rx.decode(rows,100000);
    assert.equal(decoded.length,256);
    decoded.forEach((f,i)=>assert.deepEqual([f.status,f.byte],["ok",i]));
  }
});
test("bad stop recovers, export keeps wire order and suppresses raw text",()=>{
  const events=rx.decode(rx.generate("ABC",9600,true),9600);
  assert.deepEqual(events.map(f=>f.status),["ok","stop","ok"]);
  assert.match(rx.toCSV(events),/stop,0x42,01000010/);
  assert.match(rx.toCSV(events),/ok,0x43,11000010/);
});
test("UTF-8 generator, standard rates and manual estimate",()=>{
  for (const baud of rx.rates) {
    const r=rx.generate("UU串口",baud);
    assert.equal(rx.estimate(r),baud);
    assert.deepEqual(rx.decode(r,baud).map(f=>f.byte),Array.from(Buffer.from("UU串口")));
  }
});
test("idle, missing initial high, truncated stop, break, false start",()=>{
  const decode = s=>rx.decode(rx.parse("time_us,rx\n"+s),100000).map(f=>f.status);
  assert.deepEqual(decode("0,1\n1000,1"),[]);
  assert.deepEqual(decode("0,0\n10,1"),[]);
  assert.deepEqual(decode("0,1\n1,0\n95,1"),["short"]);
  assert.deepEqual(decode("0,1\n1,0\n96,1"),["ok"]);
  assert.deepEqual(decode("0,1\n1,0\n1000,0"),["stop"]);
  assert.deepEqual(decode("0,1\n1,0\n3,1\n200,1"),["glitch"]);
  assert.equal(rx.estimate([{t:0,v:1},{t:10,v:0}]),null);
});
test("units, BOM, CRLF and invalid input",()=>{
  for (const [unit,n] of [["ns",1e6],["us",1000],["ms",1],["s",.001]])
    assert.equal(rx.parse("\ufefftime_"+unit+",rx\r\n0,1\r\n"+n+",0")[1].t,1000);
  for(const s of ["","rx,time\n0,1","time_us,rx\n0,1","time_us,rx\n0,1\n0,0",
    "time_us,rx\n0,1\n2,X","time_us,rx\n0,1\n1e999,1","time_us,rx\n2,0\n1,0"])
    assert.throws(()=>rx.parse(s));
  for(const b of [NaN,0,1.5,Infinity,5000001]) assert.throws(()=>rx.decode([],b));
  assert.throws(()=>rx.generate("",9600));
});
