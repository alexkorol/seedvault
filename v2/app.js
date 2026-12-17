"use strict";
const $ = id => document.getElementById(id);
const PAGE_SIZE=24;
const exactIntents=new Set(["coloring book","children s book","eldritch","horror","cybernetic"]);
let items=[], filtered=[], picks=new Set(), limit=PAGE_SIZE, viewed=null, frame=0, opener=null;
const params=new URLSearchParams(location.search);
const normalize=s=>s.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu,"").replace(/[^a-z0-9]+/g," ").trim();
const node=(tag,text,props={})=>Object.assign(document.createElement(tag),text===null?props:{textContent:text,...props});
const btn=(label,onclick,other={})=>node("button",label,{type:"button",onclick,...other});
const image=(o,i,alt)=>node("img",null,{src:"data/images/"+o.code+"/"+(i+1)+".webp",loading:"lazy",decoding:"async",alt});
const title=o=>o.title||"SREF "+o.code;
const pickText=o=>"--sref "+o.code;
function say(s){$("status").textContent=s}
function copyButton(o){
  let timeout;
  const b=btn("Copy SREF",async()=>{
    const s=pickText(o);
    try{
      await navigator.clipboard.writeText(s);
    }catch{
      const fallback=$("copy-dialog");
      $("copy-text").value=s;fallback.showModal();$("copy-text").select();
      return;
    }
    b.textContent="Copied";b.setAttribute("aria-label","Copied SREF "+o.code);
    b.closest("dialog")?.querySelector(".viewer-feedback")?.replaceChildren("Copied "+s);
    if(!b.closest("dialog"))say("Copied "+s);
    clearTimeout(timeout);
    timeout=setTimeout(()=>{b.textContent="Copy SREF";b.setAttribute("aria-label","Copy SREF "+o.code)},1800);
  },{className:"copy"});
  b.setAttribute("aria-label","Copy SREF "+o.code);return b;
}
function showFrame(next){
  frame=(next+4)%4;
  const img=image(viewed,frame,title(viewed)+" · example "+(frame+1));
  img.loading="eager";img.draggable=false;
  $("viewer-stage").replaceChildren(img);
  $("viewer-position").textContent=(frame+1)+" / 4";
}
function openViewer(o,i,trigger){
  viewed=o;opener=trigger;
  $("viewer-title").textContent=title(o);
  $("viewer-tags").textContent=o.tags.join(" · ");
  $("viewer-copy").replaceChildren(copyButton(o));
  $("viewer-link").href="?card="+o.code;
  $("viewer-code").textContent=pickText(o);
  $("viewer").querySelector(".viewer-feedback").textContent="";
  showFrame(i);
  $("viewer").showModal();
}
$("viewer-prev").onclick=()=>showFrame(frame-1);
$("viewer-next").onclick=()=>showFrame(frame+1);
$("viewer").addEventListener("keydown",e=>{
  if(e.key==="ArrowLeft"||e.key==="ArrowRight"){
    e.preventDefault();showFrame(frame+(e.key==="ArrowLeft"?-1:1));
  }
});
$("viewer").addEventListener("close",()=>{opener?.focus({preventScroll:true});opener=null});
let swipe;
$("viewer-stage").addEventListener("touchstart",e=>{swipe=e.touches.length===1?e.touches[0]:null},{passive:true});
$("viewer-stage").addEventListener("touchend",e=>{
  if(!swipe||e.touches.length)return;
  const touch=e.changedTouches[0],dx=touch.clientX-swipe.clientX,dy=touch.clientY-swipe.clientY;
  swipe=null;if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy)*1.5)showFrame(frame+(dx<0?1:-1));
},{passive:true});
$("viewer-stage").addEventListener("touchcancel",()=>{swipe=null},{passive:true});
function card(o,inCompare=false){
  const cover=o.cover;
  const art=node("article",null,{className:"card"});
  art.dataset.code=o.code;
  const hero=btn(null,()=>openViewer(o,cover,hero),{className:"hero"});
  hero.setAttribute("aria-label","View cover for "+title(o));
  hero.append(image(o,cover,title(o)));
  const strip=node("div",null,{className:"strip"});
  if(!inCompare)for(const i of [0,1,2,3].filter(i=>i!==cover)){
    const mini=btn(null,()=>openViewer(o,i,mini),{className:"mini"});
    mini.setAttribute("aria-label","View example "+(i+1)+" for "+title(o));
    mini.dataset.frame=i;mini.append(image(o,i,""));strip.append(mini);
  }
  let h=node("h3",title(o)),t=node("p",(o.headlineTags||o.tags.slice(0,7)).join(" · "),{className:"tags"});
  const cp=copyButton(o);
  const choose=btn(picks.has(o.code)?"Remove":"Compare",()=>{
    if(picks.has(o.code))picks.delete(o.code);
    else if(picks.size===3){say("Three styles are selected. Remove one to compare another.");return}
    else picks.add(o.code);
    render()
  });
  choose.setAttribute("aria-pressed",picks.has(o.code));choose.setAttribute("aria-label",(picks.has(o.code)?"Remove ":"Compare ")+o.code);
  const wrap=node("div",null,{className:"actions"});wrap.append(cp,choose);
  art.append(hero);if(!inCompare)art.append(strip);
  art.append(h,t);
  if(o.aesthetics?.length)art.append(node("p",o.aesthetics.join(" · "),{className:"aesthetic-tags"}));
  art.append(node("p","SREF "+o.code,{className:"code"}));
  if(inCompare)art.append(node("p",o.weight===70?"v9 · weight 70":"v9 · default weight",{className:"tags"}));
  art.append(wrap);return art
}
const sentinel=$("more-sentinel"), more=$("more");
const observer="IntersectionObserver" in window
  ? new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting))appendPage();
    },{rootMargin:"0px 0px 560px 0px"})
  : null;
function watchMore(){
  const remaining=limit<filtered.length;
  if(observer){
    observer.disconnect();
    observer.takeRecords();
    sentinel.hidden=!remaining;
    if(remaining)observer.observe(sentinel);
  }
  more.hidden=!remaining||!!observer;
}
function appendPage(manual=false){
  const start=limit;
  if(start>=filtered.length)return;
  limit=Math.min(start+PAGE_SIZE,filtered.length);
  const grid=$("grid");
  grid.append(...filtered.slice(start,limit).map(o=>card(o)));
  watchMore();
  if(manual)grid.children[start]?.querySelector("button")?.focus();
}
function findTerms(input){
  return normalize(input)
    .replace(/\b(?:greyscale|black and white|black white|b w)\b/g,"grayscale")
    .replace(/\beldrich\b/g,"eldritch")
    .replace(/\b(?:children s|childrens|children|picture) books?\b/g,"children s book")
    .replace(/\b(?:coloring|colouring) books?\b/g,"coloring book")
    .match(/\b(?:children s book|coloring book)\b|[a-z0-9]+/g)||[]
}
function render(){
  const terms=findTerms($("query").value),weight=$("weight").value;
  const pin=params.get("card"), aesthetic=$("aesthetic").value;
  const all=items.filter(o=>weight==="all"||(weight==="70") === (o.weight===70));
  filtered=all.filter(o=>(!aesthetic||o.aesthetics?.includes(aesthetic))&&terms.every(t=>exactIntents.has(t)?o.intents.has(t):o.hay.includes(t)));
  if(pin&&!terms.length)filtered.sort((a,b)=>(b.code===pin)-(a.code===pin));
  $("count").textContent=filtered.length.toLocaleString()+" of "+items.length.toLocaleString()+" styles";
  $("grid").replaceChildren(...(filtered.length?filtered.slice(0,limit).map(o=>card(o)):[node("p","No matches. Try another search or clear your filters.",{className:"empty"})]));
  $("grid").setAttribute("aria-busy","false");
  watchMore();
  $("compare").hidden=picks.size===0;
  $("comparison").replaceChildren(...Array.from(picks,c=>card(items.find(i=>i.code===c),true)));
}
$("query").addEventListener("input",()=>{limit=PAGE_SIZE;render()});
$("aesthetic").addEventListener("change",()=>{limit=PAGE_SIZE;render()});
$("weight").addEventListener("change",()=>{limit=PAGE_SIZE;render()});
$("reset").onclick=()=>{$("query").value="";$("weight").value="all";$("aesthetic").value="";limit=PAGE_SIZE;render();$("query").focus()};
more.onclick=()=>appendPage(true);
$("clear-compare").onclick=()=>{picks.clear();render();$("query").focus()};
fetch("data/catalog.json?v=specific1").then(response=>{if(!response.ok)throw Error("load");return response.json()}).then(data=>{
  items=data.items.map(o=>({...o,intents:new Set(o.tags.map(normalize).filter(t=>exactIntents.has(t))),hay:normalize([o.code,o.title||"",...o.tags,...(o.aesthetics||[]),...(o.searchAliases||[])].join(" "))}));
  const names=[...new Set(items.flatMap(o=>o.aesthetics||[]))].sort((a,b)=>a.localeCompare(b));
  $("aesthetic").append(...names.map(name=>node("option",name,{value:name})));
  if(names.includes(params.get("aesthetic")))$("aesthetic").value=params.get("aesthetic");
  if(params.has("q"))$("query").value=params.get("q");
  render()
}).catch(()=>{$("count").textContent="Could not load styles. Please reload."; $("grid").setAttribute("aria-busy","false")});
