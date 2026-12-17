"use strict";
const $ = id => document.getElementById(id);
const PAGE_SIZE=24, SAVE_KEY="seedvault.v2.saved-styles";
let saved=readSaved(), savedOnly=false, previousFilters=null;
function readSaved(){
  try{
    const data=JSON.parse(localStorage.getItem(SAVE_KEY)||"[]");
    return new Set(Array.isArray(data)?data.filter(x=>typeof x==="string"&&/^\d{1,12}$/.test(x)):[]);
  }catch{return new Set()}
}
const exactIntents=new Set(["coloring book","children s book","eldritch","horror","cybernetic"]);
let items=[], filtered=[], picks=new Set(), limit=PAGE_SIZE, viewed=null, frame=0, opener=null, originCode=null, viewerList=[];
const params=new URLSearchParams(location.search);
const normalize=s=>s.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu,"").replace(/[^a-z0-9]+/g," ").trim();
const node=(tag,text,props={})=>Object.assign(document.createElement(tag),text===null?props:{textContent:text,...props});
const btn=(label,onclick,other={})=>node("button",label,{type:"button",onclick,...other});
const image=(o,i,alt)=>node("img",null,{src:"data/images/"+o.code+"/"+(i+1)+".webp",loading:"lazy",decoding:"async",alt});
const title=o=>o.title||"SREF "+o.code;
const pickText=o=>"--sref "+o.code;
function say(s){$("status").textContent=s}
function syncSaveButton(b){
  const active=saved.has(b.dataset.save);
  b.querySelector("span").textContent=active?"Saved":"Save";
  b.setAttribute("aria-pressed",String(active));
  b.setAttribute("aria-label",(active?"Unsave ":"Save ")+b.dataset.styleTitle);
}
function syncSaved(){
  $("saved-count").textContent=saved.size.toLocaleString();
  $("saved-view").setAttribute("aria-pressed",String(savedOnly));
  for(const b of document.querySelectorAll("button[data-save]"))syncSaveButton(b);
}
function saveButton(o){
  const b=btn(null,()=>toggleSaved(o,b),{className:"save"});
  b.dataset.save=o.code;b.dataset.styleTitle=title(o);
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("viewBox","0 0 16 16");svg.setAttribute("aria-hidden","true");
  const path=document.createElementNS(svg.namespaceURI,"path");
  path.setAttribute("d","M4 2h8v12l-4-3-4 3z");
  svg.append(path);b.append(svg,node("span","Save"));syncSaveButton(b);return b;
}
function toggleSaved(o,b){
  const adding=!saved.has(o.code);
  if(adding)saved.add(o.code);else saved.delete(o.code);
  let persisted=true;
  try{localStorage.setItem(SAVE_KEY,JSON.stringify([...saved]))}catch{persisted=false}
  const view=b.closest("dialog");
  if(savedOnly){
    const at=[...$("grid").children].findIndex(c=>c.dataset.code===o.code);
    render();
    if(!view&&!b.isConnected){
      const next=$("grid").children[Math.min(at,$("grid").children.length-1)]?.querySelector(".save");
      (next||$("saved-view")).focus({preventScroll:true});
    }
  }else syncSaved();
  const result=(adding?(persisted?"Saved ":"Saved for this visit: "):"Removed from saved styles: ")+title(o);
  if(view)view.querySelector(".viewer-feedback").textContent=result;else say(result);
}
$("saved-view").onclick=()=>{
  if(!items.length)return;
  if(!savedOnly){
    previousFilters={query:$("query").value,aesthetic:$("aesthetic").value,limit};
    $("query").value="";$("aesthetic").value="";limit=PAGE_SIZE;
    savedOnly=true;
  }else{
    savedOnly=false;
    $("query").value=previousFilters.query;$("aesthetic").value=previousFilters.aesthetic;limit=previousFilters.limit;
  }
  render();
};
window.addEventListener("storage",e=>{
  if(e.key===null||e.key===SAVE_KEY){
    saved=readSaved();
    if(savedOnly)render();else syncSaved();
  }
});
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
  $("viewer-position").textContent=title(viewed)+", example "+(frame+1)+" of 4";
  for(const [i,thumb] of [...$("viewer-thumbs").children].entries()){
    if(i===frame)thumb.setAttribute("aria-current","true");else thumb.removeAttribute("aria-current");
  }
}
function showStyle(o,i){
  viewed=o;
  $("viewer-title").textContent=title(o);
  $("viewer-tags").textContent=o.tags.join(" · ");
  $("viewer-tags").parentElement.scrollTop=0;
  $("viewer-copy").replaceChildren(copyButton(o));
  $("viewer-save").replaceChildren(saveButton(o));
  $("viewer-link").href="?card="+o.code;
  $("viewer-code").textContent=pickText(o);
  $("viewer").querySelector(".viewer-feedback").textContent="";
  $("viewer-thumbs").replaceChildren(...[0,1,2,3].map(j=>{
    const b=btn(null,()=>showFrame(j),{className:"viewer-thumb"});
    b.setAttribute("aria-label","Show example "+(j+1));
    b.append(image(o,j,""));return b;
  }));
  const at=viewerList.findIndex(x=>x.code===o.code);
  $("style-prev").setAttribute("aria-disabled",String(at<=0));
  $("style-next").setAttribute("aria-disabled",String(at<0||at===viewerList.length-1));
  showFrame(i);
}
function openViewer(o,i,trigger,inCompare){
  opener=trigger;originCode=o.code;
  viewerList=inCompare?[...picks].map(code=>items.find(x=>x.code===code)).filter(Boolean):filtered.slice();
  if(!viewerList.some(x=>x.code===o.code))viewerList=[o];
  $("viewer-descriptors").open=false;
  showStyle(o,i);
  $("viewer").showModal();
}
function moveStyle(step){
  const at=viewerList.findIndex(x=>x.code===viewed.code),next=viewerList[at+step];
  if(!next)return;
  showStyle(next,next.cover);
  $("viewer").querySelector(".viewer-feedback").textContent=title(next);
}
$("viewer-prev").onclick=()=>showFrame(frame-1);
$("viewer-next").onclick=()=>showFrame(frame+1);
$("style-prev").onclick=()=>moveStyle(-1);
$("style-next").onclick=()=>moveStyle(1);
$("viewer").addEventListener("keydown",e=>{
  if(e.key==="ArrowLeft"||e.key==="ArrowRight"){
    e.preventDefault();
    const step=e.key==="ArrowLeft"?-1:1;
    if(e.shiftKey)moveStyle(step);else showFrame(frame+step);
  }
});
$("viewer").addEventListener("close",()=>{
  const container=opener?.closest("#comparison")||$("grid");
  const next=viewed?.code!==originCode&&[...container.children].find(card=>card.dataset.code===viewed?.code)?.querySelector(".hero");
  (next||(opener?.isConnected?opener:$("saved-view")))?.focus({preventScroll:!next});
  opener=null;originCode=null;
});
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
  const hero=btn(null,()=>openViewer(o,cover,hero,inCompare),{className:"hero"});
  hero.setAttribute("aria-label","View cover for "+title(o));
  hero.append(image(o,cover,title(o)));
  const strip=node("div",null,{className:"strip"});
  if(!inCompare)for(const i of [0,1,2,3].filter(i=>i!==cover)){
    const mini=btn(null,()=>openViewer(o,i,mini,inCompare),{className:"mini"});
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
  const wrap=node("div",null,{className:"actions"});wrap.append(cp,saveButton(o),choose);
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
  const terms=findTerms($("query").value);
  const pin=params.get("card"), aesthetic=$("aesthetic").value;
  const savedOrder=new Map([...saved].map((code,i)=>[code,i]));
  const all=savedOnly?[...items].filter(o=>saved.has(o.code)).sort((a,b)=>savedOrder.get(b.code)-savedOrder.get(a.code)):items;
  filtered=all.filter(o=>(!aesthetic||o.aesthetics?.includes(aesthetic))&&terms.every(t=>exactIntents.has(t)?o.intents.has(t):o.hay.includes(t)));
  if(!savedOnly&&pin&&!terms.length)filtered.sort((a,b)=>(b.code===pin)-(a.code===pin));
  $("results-title").textContent=savedOnly?"Saved styles":"Styles";
  $("count").textContent=filtered.length.toLocaleString()+" of "+all.length.toLocaleString()+" styles";
  $("grid").replaceChildren(...(filtered.length?filtered.slice(0,limit).map(o=>card(o)):[node("p",savedOnly&&!all.length?"No saves yet. Go back and save a style you like.":"No matches. Try another search or clear your filters.",{className:"empty"})]));
  $("grid").setAttribute("aria-busy","false");
  watchMore();
  $("compare").hidden=picks.size===0;
  $("comparison").replaceChildren(...Array.from(picks,c=>card(items.find(i=>i.code===c),true)));
  syncSaved();
}
$("query").addEventListener("input",()=>{limit=PAGE_SIZE;render()});
$("aesthetic").addEventListener("change",()=>{limit=PAGE_SIZE;render()});
$("reset").onclick=()=>{$("query").value="";$("aesthetic").value="";limit=PAGE_SIZE;render();$("query").focus()};
more.onclick=()=>appendPage(true);
$("clear-compare").onclick=()=>{picks.clear();render();$("query").focus()};
fetch("data/catalog.json?v=fresh-dec16-01").then(response=>{if(!response.ok)throw Error("load");return response.json()}).then(data=>{
  items=data.items.map(o=>({...o,intents:new Set(o.tags.map(normalize).filter(t=>exactIntents.has(t))),hay:normalize([o.code,o.title||"",...o.tags,...(o.aesthetics||[]),...(o.searchAliases||[])].join(" "))}));
  const names=[...new Set(items.flatMap(o=>o.aesthetics||[]))].sort((a,b)=>a.localeCompare(b));
  $("aesthetic").append(...names.map(name=>node("option",name,{value:name})));
  if(names.includes(params.get("aesthetic")))$("aesthetic").value=params.get("aesthetic");
  if(params.has("q"))$("query").value=params.get("q");
  render()
}).catch(()=>{$("count").textContent="Could not load styles. Please reload."; $("grid").setAttribute("aria-busy","false")});
