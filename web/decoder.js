// Time is in microseconds. A row holds its value up to the next row.
// The last timestamp is a hard boundary: never extrapolate a missing stop.
const UART = (() => {
  "use strict";
  const rates = [1200,2400,4800,9600,19200,38400,57600,115200,230400,460800,921600,1000000];
  const units = {time_ns: .001, time_us: 1, time_ms: 1000, time_s: 1e6, "time [s]": 1e6};
  const number = /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

  function parse(csv) {
    if (csv.length > 4 * 1024 * 1024) throw Error("文件过大，请先截取不超过 4 MiB 的片段。");
    const lines = csv.trim().split(/\r?\n/);
    const header = lines[0].toLowerCase().split(",").map(x => x.trim());
    if (header.length !== 2 || !Object.hasOwn(units, header[0]) || !header[1])
      throw Error("需要两列，例如 time_us,rx。允许时间单位 ns、us、ms 或 s。");
    const rows = [];
    let last = -1;
    for (let i = 1; i < lines.length; i++) {
      if (!lines[i].trim()) continue;
      const pair = lines[i].split(",").map(x => x.trim());
      if (pair.length !== 2 || !number.test(pair[0]) || !/^[01]$/.test(pair[1]))
        throw Error("第 " + (i+1) + " 行应为非负时间和 0 或 1。");
      const t = Number(pair[0]) * units[header[0]];
      if (!Number.isFinite(t) || t <= last || t > 1e12)
        throw Error("第 " + (i+1) + " 行时间须严格递增，且不超过 10⁶ 秒。");
      last = t;
      if (!rows.length || rows.at(-1).v !== +pair[1]) rows.push({t, v:+pair[1]});
    }
    if (!rows.length || rows[0].t === last) throw Error("请至少提供两个不同的时间点。");
    if (rows.at(-1).t < last) rows.push({t:last, v:rows.at(-1).v});
    return rows;
  }

  function indexAt(rows, t) {
    let lo = 0, hi = rows.length;
    while (lo < hi) {
      const m = (lo + hi) >>> 1;
      if (rows[m].t <= t) lo = m+1;
      else hi = m;
    }
    return lo - 1;
  }

  function decode(rows, baud) {
    if (!Number.isInteger(baud) || baud < 50 || baud > 5000000)
      throw Error("波特率须为 50 到 5,000,000 之间的整数。");
    const bit = 1e6 / baud, end = rows.at(-1).t;
    let ready = -1;
    const frames = [];
    for (let i=1; i<rows.length; i++) {
      const {t,v} = rows[i];
      if (t <= ready || v !== 0 || rows[i-1].v !== 1) continue;
      if (frames.length >= 10000) throw Error("超过 10000 个事件，请分段导入。");
      const samples = [];
      let status = "ok", byte = 0;
      for (let j=0; j<10; j++) {
        ready = t + (j + .5) * bit;
        if (ready > end) { status = "short"; break; }
        const value = rows[indexAt(rows,ready)].v;
        samples.push({t:ready, v:value});
        if (j === 0 && value) { status = "glitch"; break; }
        if (j > 0 && j < 9) byte |= value << (j-1);
        if (j === 9 && !value) status = "stop";
      }
      frames.push({t,status,samples,byte:samples.length === 10 ? byte : null});
    }
    return frames;
  }

  // Rank standard rates by quantization error. Reward observed single-bit
  // intervals to break harmonic ties. No confident match => no suggestion.
  function estimate(rows) {
    const gaps = [];
    for (let i=2; i<rows.length && gaps.length<2048; i++)
      if (rows[i].v !== rows[i-1].v) gaps.push(rows[i].t-rows[i-1].t);
    if (gaps.length < 5) return null;
    let best = .65, answer = null;
    for (const rate of rates) {
      let matches=0, singles=0;
      for (const dt of gaps) {
        const bits = dt*rate/1e6, n = Math.round(bits);
        if (n>=1 && n<=10 && Math.abs(bits-n) < .13) {
          matches++;
          if (n===1) singles++;
        }
      }
      const score = (matches + .25*singles) / gaps.length;
      if (singles >= 2 && score > best) {best=score;answer=rate;}
    }
    return answer;
  }

  function generate(text, baud, fault = false) {
    const bytes = new TextEncoder().encode(text);
    if (bytes.length < 1 || bytes.length > 128) throw Error("请输入 1 至 128 个 UTF-8 字节。");
    const rows = [{t:0,v:1}];
    let n = 1;
    for (const [i,b] of bytes.entries()) {
      const bad = fault && i===Math.floor(bytes.length/2);
      const bits = [0, ...Array.from({length:8},(_,j)=>(b>>j)&1), bad ? 0 : 1];
      if (bad) bits.push(1);
      for (const v of bits) {
        if (v !== rows.at(-1).v) rows.push({t:n*1e6/baud,v});
        n++;
      }
    }
    rows.push({t:(n+1)*1e6/baud,v:1});
    return rows;
  }

  function toCSV(frames) {
    return ["time_us,status,hex,bits_lsb_first", ...frames.map(f=>
      [f.t.toFixed(6), f.status, f.byte===null?"":hex(f.byte),
        f.samples.slice(1,9).map(s=>s.v).join("")].join(","))].join("\r\n");
  }
  function hex(b) {return "0x"+b.toString(16).padStart(2,"0").toUpperCase();}
  return {parse,decode,generate,estimate,indexAt,toCSV,hex,rates};
})();
if (typeof module !== "undefined") module.exports = UART;
