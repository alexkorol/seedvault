"use strict";
const $ = id => document.getElementById(id);
let items=[], filtered=[], picks=new Set(), covers=new Map(), limit=24;
const params=new URLSearchParams(location.search);
const normalize=s=>s.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu,"").replace(/[^a-z0-9]+/g," ").trim();
const node=(tag,text,props={})=>Object.assign(document.createElement(tag),text===null?props:{textContent:text,...props});
const btn=(label,onclick,other={})=>node("button",label,{type:"button",onclick,...other});
const image=(o,i,alt)=>node("img",null,{src:"data/images/"+o.code+"/"+(i+1)+".webp",loading:"lazy",decoding:"async",alt});
const title=o=>o.title||"SREF "+o.code;
const pickText=o=>"--sref "+o.code+(o.weight===70?" --sw 70":"")+" --v 9";
function say(s){$("status").textContent=s}
async function copy(s,b){
  try{await navigator.clipboard.writeText(s);b.textContent="Copied";say("Copied "+s);return}
  catch{
    $("copy-text").value=s;
    $("copy-dialog").showModal();$("copy-text").focus();$("copy-text").select()
  }
}
function details(o){
  $("detail-title").textContent=title(o);
  const imgs=node("div",null,{className:"detail-grid"});
  for(let i=0;i<4;i++)imgs.append(image(o,i,"Example "+(i+1)+" for SREF "+o.code));
  const line=node("p",pickText(o));const cp=btn("Copy example settings",()=>copy(pickText(o),cp),{className:"copy"});
  const link=node("a","Link to this style",{href:"?card="+o.code});
  $("detail-body").replaceChildren(imgs,node("p",o.tags.join(" · "),{className:"tags"}),line,cp,document.createTextNode(" "),link);
  $("detail").showModal();
}
function card(o,inCompare=false){
  let cover=covers.get(o.code)??o.cover;
  const art=node("article",null,{className:"card"});
  art.dataset.code=o.code;
  const hero=btn(null,()=>details(o),{className:"hero"});hero.setAttribute("aria-label","View all examples for "+title(o));
  const strip=node("div",null,{className:"strip"});
  function fill(){
    hero.replaceChildren(image(o,cover,title(o)));
    strip.replaceChildren(...[0,1,2,3].filter(i=>i!==cover).map(i=>{
      const mini=btn(null,()=>{const prev=cover;cover=i;covers.set(o.code,i);fill();strip.querySelector('[data-frame="'+prev+'"]')?.focus()},{className:"mini"});
      mini.setAttribute("aria-label","Preview image "+(i+1)+" for "+o.code);mini.dataset.frame=i;mini.append(image(o,i,""));return mini
    }));
  }
  fill();
  let h=node("h3",title(o)),t=node("p",(o.headlineTags||o.tags.slice(0,7)).join(" · "),{className:"tags"});
  const cp=btn("Copy SREF",()=>copy("--sref "+o.code,cp),{className:"copy"});cp.setAttribute("aria-label","Copy SREF "+o.code);
  const choose=btn(picks.has(o.code)?"Remove":"Compare",()=>{
    if(picks.has(o.code))picks.delete(o.code);
    else if(picks.size===3){say("Three styles are selected. Remove one to compare another.");return}
    else picks.add(o.code);
    render()
  });
  choose.setAttribute("aria-pressed",picks.has(o.code));choose.setAttribute("aria-label",(picks.has(o.code)?"Remove ":"Compare ")+o.code);
  const wrap=node("div",null,{className:"actions"});wrap.append(cp,btn("Details",()=>details(o)),choose);
  art.append(hero,strip,h,t,node("p","SREF "+o.code,{className:"code"}));
  if(inCompare)art.append(node("p",o.weight===70?"v9 · weight 70":"v9 · default weight",{className:"tags"}));
  art.append(wrap);return art
}
function render(){
  const terms=normalize($("query").value).split(" ").filter(Boolean),weight=$("weight").value;
  const pin=params.get("card");
  const all=items.filter(o=>weight==="all"||(weight==="70") === (o.weight===70));
  filtered=all.filter(o=>terms.every(t=>o.hay.includes(t)));
  if(pin&&!terms.length)filtered.sort((a,b)=>(b.code===pin)-(a.code===pin));
  $("count").textContent=filtered.length.toLocaleString()+" of "+items.length.toLocaleString()+" styles";
  $("grid").replaceChildren(...(filtered.length?filtered.slice(0,limit).map(o=>card(o)):[node("p","No matches. Try another term or clear the style weight filter.",{className:"empty"})]));
  $("grid").setAttribute("aria-busy","false");
  $("more").hidden=limit>=filtered.length;
  $("compare").hidden=picks.size===0;
  $("comparison").replaceChildren(...Array.from(picks,c=>card(items.find(i=>i.code===c),true)));
}
$("query").addEventListener("input",()=>{limit=24;render()});
$("weight").addEventListener("change",()=>{limit=24;render()});
$("reset").onclick=()=>{$("query").value="";$("weight").value="all";limit=24;render();$("query").focus()};
$("more").onclick=()=>{const n=limit;limit+=24;render();$("grid").children[n]?.querySelector("button")?.focus()};
$("clear-compare").onclick=()=>{picks.clear();render();$("query").focus()};
fetch("data/catalog.json").then(response=>{if(!response.ok)throw Error("load");return response.json()}).then(data=>{
  items=data.items.map(o=>({...o,hay:normalize([o.code,o.title||"",...o.tags].join(" "))}));
  if(params.has("q"))$("query").value=params.get("q");
  render()
}).catch(()=>{$("count").textContent="Could not load styles. Please reload."; $("grid").setAttribute("aria-busy","false")});
