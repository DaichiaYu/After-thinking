/* After-thinking cited-source UI: safe DOM links, cited vs consulted kept separate. */
(function(root){
"use strict";
const pattern=/\[來源\s+(\d+(?:[、,]\s*\d+)*)\]/g;
const MISSING="[來源：未取得網址]";
function validUrl(raw){
  try{const u=new URL(String(raw||""));return (u.protocol==="https:"||u.protocol==="http:")?u.href:null}
  catch(_){return null}
}
function entries(message){
  const seen=new Set();
  return (Array.isArray(message?.sources)?message.sources:[]).filter(s=>{
    const n=Number(s?.n);
    if(!Number.isSafeInteger(n)||n<1||seen.has(n)||!validUrl(s.url))return false;
    seen.add(n);return true;
  }).map(s=>({n:Number(s.n),url:validUrl(s.url),title:typeof s.title==="string"?s.title.trim().slice(0,300):null}));
}
function element(tag,className,text){
  const n=document.createElement(tag);
  if(className)n.className=className;
  if(text!==undefined)n.textContent=String(text);
  return n;
}
function link(s,label){
  const a=element("a","at-source-link",label||s.title||new URL(s.url).hostname);
  a.href=s.url;a.target="_blank";a.rel="noopener noreferrer";
  a.title=(s.title?s.title+" · ":"")+new URL(s.url).hostname;
  return a;
}
function appendMarkers(parent,text,sources){
  const map=new Map((sources||[]).map(x=>[x.n,x]));
  const input=String(text||"");
  const re=new RegExp(pattern.source,"g");
  let last=0,match;
  while((match=re.exec(input))){
    if(match.index>last)parent.append(document.createTextNode(input.slice(last,match.index)));
    const ns=match[1].split(/[、,]/).map(x=>Number(x.trim()));
    const wrap=element("span","at-source-inline");
    wrap.append(document.createTextNode("["));
    ns.forEach((n,i)=>{
      if(i)wrap.append(document.createTextNode("、"));
      const s=map.get(n);
      if(s)wrap.append(link(s,"來源 "+n));
      else wrap.append(element("span","at-source-unresolved","來源 "+n+"（無網址）"));
    });
    wrap.append(document.createTextNode("]"));
    parent.append(wrap);
    last=re.lastIndex;
  }
  if(last<input.length)parent.append(document.createTextNode(input.slice(last)));
}
function badge(message){
  const sources=entries(message);
  const unresolved=(String(message?.content||"").split(MISSING).length-1)+
    (Array.from(String(message?.content||"").matchAll(new RegExp(pattern.source,"g")))
      .flatMap(m=>m[1].split(/[、,]/).map(x=>Number(x.trim())))
      .filter(n=>!sources.some(s=>s.n===n)).length);
  const el=element("span","at-source-badges");
  if(sources.length)el.append(element("span","at-source-count","🔗 "+sources.length));
  if(unresolved)el.append(element("span","at-source-warning","⚠ "+unresolved));
  if(Number(message?.consulted_sources)>0)el.append(element("span","at-source-consulted-count","參考 "+Math.floor(message.consulted_sources)));
  return el;
}
function listRows(parent,sources,consulted){
  for(const s of sources){
    const url=validUrl(s?.url);if(!url)continue;
    const row=element("div","at-source-row");
    if(!consulted)row.append(element("span","at-source-number",String(s.n)));
    const a=link({url,title:s.title},s.title||new URL(url).hostname);
    row.append(a,element("small","at-source-domain",new URL(url).hostname));
    parent.append(row);
  }
}
function panel(message,loadConsulted){
  const sources=entries(message),count=Number(message?.consulted_sources)||0;
  const text=String(message?.content||"");
  const unresolved=text.includes(MISSING)||Array.from(text.matchAll(new RegExp(pattern.source,"g")))
    .some(m=>m[1].split(/[、,]/).some(n=>!sources.some(s=>s.n===Number(n.trim()))));
  if(!sources.length&&!count&&!unresolved)return null;
  const section=element("section","at-source-panel");
  if(sources.length){
    const details=element("details","at-cited-details");
    details.append(element("summary","","引用來源（"+sources.length+"）"));
    const list=element("div","at-source-list");listRows(list,sources,false);details.append(list);section.append(details);
  }
  if(unresolved)section.append(element("p","at-source-warning","部分引用未取得網址；AT 不會猜測來源。"));
  if(count){
    const details=element("details","at-consulted-details");
    details.append(element("summary","","參考過的網頁（"+Math.floor(count)+"；不等同逐句引用）"));
    const box=element("div","at-source-list");details.append(box);
    let loaded=false;
    details.addEventListener("toggle",async()=>{
      if(!details.open||loaded)return;
      loaded=true;box.textContent="讀取參考清單中…";
      try{
        if(typeof loadConsulted!=="function")throw Error("此資料來源無法讀取參考清單");
        const result=await loadConsulted(message);
        const list=Array.isArray(result)?result:[];
        box.replaceChildren();listRows(box,list,true);
        if(!box.childNodes.length)box.textContent="沒有可讀取的參考網址";
      }catch(e){loaded=false;box.textContent="無法載入："+e.message}
    });
    section.append(details);
  }
  return section;
}
root.ATSourceLinks={validUrl,entries,appendMarkers,badge,panel};
})(typeof window!=="undefined"?window:globalThis);
