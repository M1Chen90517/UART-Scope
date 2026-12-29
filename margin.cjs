'use strict';
// Scale by 2 * TX * RX to keep boundary comparisons exact.
function analyze(tx,rx){
  if(![tx,rx].every(n=>Number.isInteger(n)&&n>=1&&n<=10000000))
    throw RangeError('波特率应为 1 至 10000000 的整数');
  return Array.from({length:10},(_,i)=>{
    const instant=(2*i+1)*tx, center=(2*i+1)*rx;
    const drift=instant-center, margin=rx-Math.abs(drift);
    const us=n=>n*500000/(tx*rx);
    return {bit:i===0?'START':i===9?'STOP':'D'+(i-1),
      center_us:us(center),sample_us:us(instant),drift_us:us(drift),
      margin_us:us(margin),status:margin>0?'inside':margin===0?'edge':drift<0?'early':'late'};
  });
}
function csv(rows){
  return [Object.keys(rows[0]).join(','),...rows.map(r=>Object.values(r).join(','))].join('\n');
}
if(require.main===module){
  try{
    const args=process.argv.slice(2);
    if(args.length!==2)throw Error('用法 node margin.cjs 发送波特率 接收波特率');
    const rows=analyze(...args.map(Number));
    console.log(csv(rows));
    if(rows.some(r=>r.status!=='inside'))process.exitCode=2;
  }catch(e){console.error(e.message);process.exitCode=1}
}
module.exports={analyze,csv};
