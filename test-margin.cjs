const assert=require('node:assert/strict');
const {analyze,csv}=require('./margin.cjs');
const {spawnSync}=require('node:child_process');
const path=require('node:path');
for(const rx of [90000,95000,100000,110000,115200,120000,125000]){
  const rows=analyze(100000,rx);
  assert.equal(rows[9].status,rx===95000?'edge':rx<95000?'late':rx*18>1900000?'early':'inside');
  for(let byte=0;byte<256;byte++){
    const bits=[0,...Array.from({length:8},(_,i)=>(byte>>i)&1),1,0,1];
    rows.forEach((r,i)=>{
      const t=(i+.5)*100000/rx;
      assert.equal(r.status==='inside',t>i&&t<i+1);
      if(r.status==='inside')assert.equal(bits[Math.floor(r.sample_us/10)],bits[i]);
      assert(Math.abs(r.drift_us-(t-i-.5)*10)<1e-9);
    });
  }
}
assert.equal(analyze(18000,19000)[9].status,'edge');
assert.equal(analyze(115200,115200)[9].drift_us,0);
assert.equal(csv(analyze(9600,9600)).split('\n').length,11);
for(const [tx,rx,status] of [[115200,115200,0],[115200,108000,2],[0,9600,1]]){
  const r=spawnSync(process.execPath,[path.join(__dirname,'margin.cjs'),tx,rx]);
  assert.equal(r.status,status);
}
console.log('PASS 7 rates x 256 bytes, boundaries, CSV and exit codes');
