"use strict";
const $ = id => document.getElementById(id);
const statusText = {ok:"有效", stop:"停止位错误", glitch:"起始毛刺", short:"采样截断"};
const tone = s => s === "ok" ? "ok" : s === "stop" ? "bad" : "warn";
const printable = b => b >= 32 && b <= 126 ? String.fromCharCode(b) : "·";
const us = t => Number(t.toFixed(3)) + " μs";
const pageSize = 50;
let trace, frames, selected, visible, page, baud;

function notice(msg = "") {
  $("notice").textContent = msg;
  $("notice").hidden = !msg;
}
function attempt(fn) {
  try { fn(); }
  catch (e) { notice(e.message); }
}

function load(rows, title, rate) {
  const decoded = UART.decode(rows,rate);
  trace = rows;
  frames = decoded;
  baud = rate;
  $("baud").value = baud;
  $("name").textContent = title;
  $("source").textContent = us(rows.at(-1).t-rows[0].t) + "  /  " +
    rows.filter((r,i)=>i && r.v !== rows[i-1].v).length + " 个边沿";
  $("period").textContent = us(1e6/baud) + " / bit";
  const good = frames.filter(f=>f.status === "ok");
  $("buffer").textContent = good.map(f=>printable(f.byte)).join("") || "—";
  $("bytes").textContent = good.map(f=>UART.hex(f.byte).slice(2)).join(" ") || "—";
  $("stats").replaceChildren();
  for (const s in statusText) {
    const n = frames.filter(f=>f.status===s).length;
    if (!n && s!=="ok") continue;
    const el = document.createElement("span");
    el.className = tone(s);
    el.textContent = statusText[s]+" "+n;
    $("stats").append(el);
  }
  $("count").textContent = frames.length+" 个事件";
  $("export").disabled = !frames.length;
  $("errors").checked = false;
  selected = Math.max(0,frames.findIndex(f=>f.status==="stop"));
  filter();
  notice(rows[0].v===0 ? "采样从低电平开始。首个下降沿之前的内容已忽略。" : "");
}

function filter() {
  visible = frames.map((f,i)=>i).filter(i=>!$("errors").checked || frames[i].status!=="ok");
  if (!visible.includes(selected)) selected = visible[0];
  page = Math.floor(Math.max(0, visible.indexOf(selected))/pageSize);
  render();
}

function render() {
  const at = visible.indexOf(selected);
  $("prev").disabled = at<=0;
  $("next").disabled = at<0 || at===visible.length-1;
  $("pages").hidden = visible.length<=pageSize;
  $("back").disabled = !page;
  $("more").disabled = (page+1)*pageSize >= visible.length;
  $("pageInfo").textContent = (page+1)+" / "+Math.ceil(visible.length/pageSize);
  const table = $("rows");
  table.replaceChildren();
  for (const i of visible.slice(page*pageSize,(page+1)*pageSize)) {
    const f = frames[i], tr = table.insertRow();
    tr.dataset.id = i;
    if (selected===i) tr.className = "selected";
    const btn = document.createElement("button");
    btn.textContent = i+1;
    btn.setAttribute("aria-label","查看事件 "+(i+1));
    btn.setAttribute("aria-pressed",String(i===selected));
    tr.insertCell().append(btn);
    tr.insertCell().textContent = f.t.toFixed(3);
    tr.insertCell().textContent = f.byte===null ? "—" : UART.hex(f.byte);
    tr.insertCell().textContent = f.byte===null ? "—" : printable(f.byte);
    const state = tr.insertCell();
    state.textContent = statusText[f.status];
    state.className = tone(f.status);
  }
  if (!visible.length) {
    const cell = table.insertRow().insertCell();
    cell.colSpan=5;
    cell.textContent = frames.length ? "当前没有异常事件" : "未找到起始下降沿";
  }
  plot(frames[selected]);
}

function select(index) {
  if (index<0 || index>=visible.length) return;
  selected = visible[index];
  page = Math.floor(index/pageSize);
  render();
  const row = $("rows").querySelector(".selected");
  const list = document.querySelector(".list");
  const offset = row.getBoundingClientRect().top - list.getBoundingClientRect().top;
  if (offset < 36 || offset + row.offsetHeight > list.clientHeight)
    list.scrollTop += offset - list.clientHeight/2;
}

// Render physical edges, not an idealized reconstruction of decoded bits.
function plot(f) {
  const wave = $("wave"), detail = $("detail");
  wave.replaceChildren();
  detail.replaceChildren();
  $("frameId").textContent = f ? "事件 "+String(selected+1).padStart(2,"0") : "—";
  if (!f) {
    wave.setAttribute("aria-label","无选中事件");
    detail.textContent = frames.length ? "取消「仅异常」可查看有效帧。" : "请检查 RX 极性、时间单位与采集范围。";
    return;
  }
  const bit = 1e6/baud;
  const x = t => 60 + (t-f.t)*98/bit;
  const y = v => v ? 71 : 149;
  const start = Math.max(f.t-bit*.38,trace[0].t);
  const end = Math.min(f.t+bit*10.38,trace.at(-1).t);
  const ink="#a6ed86", muted="#a1b1c8", alarm="#ff957f";
  const text = (u,v,s,color=muted,size=14)=>
    '<text x="'+u+'" y="'+v+'" font-size="'+size+'" text-anchor="middle" fill="'+color+'">'+s+'</text>';
  let svg = text(10,76,1)+text(10,154,0), background = "";
  const labels = ["START","D0","D1","D2","D3","D4","D5","D6","D7","STOP"];
  for (let i=0; i<10; i++) {
    const sample = f.samples[i], mid = 109+98*i;
    const bad = (i===9 && f.status==="stop") || (i===0 && f.status==="glitch");
    const color = bad ? alarm : ink;
    if (bad) background += '<rect x="'+(mid-49)+'" y="8" width="98" height="171" rx="4" fill="#462a2b"/>';
    if (f.status!=="glitch" || !i) {
      svg += text(mid,29,labels[i],bad?alarm:muted);
      svg += text(mid,118,sample?sample.v:"–",sample?color:muted,23);
    }
    if (sample) {
      svg += '<path d="M'+mid+' 41V91 M'+mid+' 128V174" stroke="'+color+'" stroke-dasharray="2 5" opacity=".5"/>';
      svg += '<circle cx="'+mid+'" cy="'+y(sample.v)+'" r="5.5" fill="'+color+'" stroke="#101720" stroke-width="2"/>';
    }
  }
  for (let i=0; i<=10; i++) {
    const u=60+98*i;
    background += '<path d="M'+u+' 39V178" stroke="#2c3948"/>';
    svg += text(u,201,Number((i*bit).toPrecision(4)),muted,13);
  }
  svg+=text(1084,201,"μs");
  let j=UART.indexAt(trace,start);
  let path="M"+x(start)+" "+y(trace[j].v);
  // At very low decoding rates there can be thousands of edges per pixel.
  // Collapse same-pixel changes, preserving the high/low excursion.
  let prev=-1, last=trace[j].v;
  for (j++; j<trace.length && trace[j].t<=end; j++) {
    const u=Math.round(x(trace[j].t)*2)/2;
    if (u!==prev) path+="V"+y(last)+"H"+u+"V"+y(trace[j].v);
    last=trace[j].v;
    prev=u;
  }
  path+="V"+y(last)+"H"+x(end);
  // Only internally generated numbers and fixed labels enter the SVG.
  wave.innerHTML=background+'<path d="M23 71H1077M23 149H1077" stroke="#2c3948" stroke-dasharray="4 4"/><path d="'+path+'" stroke="'+ink+'" fill="none" stroke-width="3"/>'+svg;
  const badge=document.createElement("strong");
  badge.className=tone(f.status);
  badge.textContent=statusText[f.status]+(f.byte===null?"":"  "+UART.hex(f.byte));
  const notes = {
    ok:"停止位为 1，字节已接收。数据从 D0 到 D7 传输。",
    stop:"停止位应为 1，实际为 0。该字节已丢弃，请检查波特率与线路电平。",
    glitch:"半位后线路已回高，忽略本次下降沿。后续波形不属于本事件。",
    short:"采样在帧结束前中断。请补充采集末尾的时间点。"
  };
  detail.append(badge,document.createTextNode(notes[f.status]+" 起点 "+us(f.t)+"，横轴为相对时间。"));
  wave.setAttribute("aria-label",badge.textContent+"，采样值 "+f.samples.map(s=>s.v).join(" "));
  wave.parentElement.scrollLeft=f.status==="stop" ? wave.parentElement.scrollWidth : 0;
}

window.addEventListener('resize',()=>{if(frames) plot(frames[selected]);});

function save(filename,csv) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
  link.download = filename;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}
$("open").onclick=()=>$("file").click();
$("file").onchange=async e=>{
  const file=e.target.files[0];
  if (!file) return;
  e.target.value="";
  try {
    if (file.size>4194304) throw Error("文件过大，请先截取不超过 4 MiB 的片段。");
    load(UART.parse(await file.text()),file.name,baud);
  } catch(err) {notice("未导入，保留原波形。"+err.message);}
};
$("compose").onclick=()=>{ $("generator").hidden=!$("generator").hidden; };
$("generate").onsubmit=e=>{
  e.preventDefault();
  attempt(()=>load(UART.generate($("payload").value,+$("tx").value,$("fault").checked),
    "TX "+$("tx").value+" baud",baud));
};
$("download").onclick=()=>save("rx.csv",["time_us,rx",...trace.map(r=>r.t+","+r.v)].join("\r\n"));
$("export").onclick=()=>save("decoded.csv",UART.toCSV(visible.map(i=>frames[i])));
$("errors").onchange=filter;
$("prev").onclick=()=>select(visible.indexOf(selected)-1);
$("next").onclick=()=>select(visible.indexOf(selected)+1);
$("back").onclick=()=>select((page-1)*pageSize);
$("more").onclick=()=>select((page+1)*pageSize);
$("rows").onclick=e=>{
  const row=e.target.closest("tr[data-id]");
  if (!row) return;
  select(visible.indexOf(+row.dataset.id));
  if (e.detail===0) $("rows").querySelector(".selected button").focus();
};
$("baud").onchange=()=>{
  attempt(()=>load(trace,$("name").textContent,+$("baud").value));
  $("baud").value=baud;
};
$("estimate").onclick=()=>attempt(()=>{
  const guess=UART.estimate(trace);
  if (!guess) return notice("缺少稳定的单个位宽，请手动指定接收波特率。");
  load(trace,$("name").textContent,guess);
  notice("已按估算值 "+guess+" baud 重解码。重复位可能产生倍频歧义，请核对发送端设置。");
});
for (const n of UART.rates) $("rates").append(new Option(n,n));
$("reset").onclick=()=>{
  $("generator").hidden=true;
  load(UART.parse(DEMO),"ModelSim / capture.csv",115200);
};
$("reset").click();
