"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {spawnSync} = require("node:child_process");
const path = require("node:path");
const run = (...args)=>spawnSync(process.execPath,["decode.cjs",...args],{
  cwd:path.join(__dirname,".."),encoding:"utf8"
});

test("CLI: errors in capture do not hide the report",()=>{
  const result=run("examples/capture.csv","auto");
  assert.equal(result.status,2);
  assert.match(result.stderr,/baud=115200 events=8 valid=6 flagged=2/);
  assert.match(result.stdout,/375.400000,stop,0x21,10000100/);
});
test("CLI: valid file is clean, invalid options leave stdout empty",()=>{
  const clean=run("examples/zero.csv","115200");
  assert.equal(clean.status,0);
  assert.match(clean.stdout,/ok,0x00,00000000/);
  for(const args of [[],["examples/zero.csv","-1"],["examples/zero.csv","auto"],["README.md","9600"]]){
    const result=run(...args);
    assert.equal(result.status,1);
    assert.equal(result.stdout,"");
  }
});
