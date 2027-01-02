const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const root = path.resolve(__dirname, "../v2");
const out = process.argv[2];
const catalog = require(root + "/data/catalog.json").items;
const index = require(root + "/data/medium_neighbors_v2.json");
const suggestions = require(root + "/data/style_suggestions.json");
const facets = require(root + "/data/facets_v25.json").styles;
const errors = [], report = {errors};
const server = http.createServer((req,res) => {
  const file = req.url.split("?")[0].slice(1) || "index.html";
  if (!/^[\w./-]+$/.test(file) || file.includes("..")) return res.writeHead(400).end();
  fs.readFile(path.join(root,file),(err,bytes) => {
    if (err) { errors.push(file); return res.writeHead(404).end(); }
    res.writeHead(200, {"Content-Type":{html:"text/html;charset=utf-8",js:"text/javascript",json:"application/json",css:"text/css",webp:"image/webp"}[file.split(".").pop()],"Cache-Control":"public,max-age=600"}).end(bytes);
  });
});
async function test(browser) {
  await new Promise(resolve => server.listen(0,"127.0.0.1",resolve));
  const url = "http://127.0.0.1:" + server.address().port + "/";
  const page = async (width,height,dpr=1) => {
    const p = await browser.newPage({viewport:{width,height},deviceScaleFactor:dpr});
    p.on("pageerror", e => errors.push(e.message));
    p.on("console", m => {if(m.type()==="error") errors.push(m.text());});
    p.on("response",r=>{if(r.status()>=400)errors.push(r.url());});
    return p;
  };
  async function visit(p,query="") {
    await p.goto(url+query);
    await p.waitForSelector(".card");
    await p.evaluate(()=>Promise.all([...document.querySelectorAll(".card img")].filter(i=>i.getBoundingClientRect().top<innerHeight).map(i=>i.decode())));
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  for(const [width,height] of [[1440,1000],[390,844]]) {
    const p=await page(width,height,2);
    await visit(p,"?lighting=neon_glow&clean=1");
    await p.screenshot({path:path.join(out,width===1440?"seedvault_v25_live_proof.png":"seedvault_v25_mobile.png")});
    if (process.argv.includes("--preview")) {await p.close();continue;}
    assert.deepEqual(await p.evaluate(()=>filtered.map(o=>o.code)),catalog.filter(o=>facets[o.code].l.includes("neon_glow")&&!facets[o.code].nr).map(o=>o.code));
    await p.click("#reset");
    assert.equal(p.url(),url);
    await p.selectOption("#medium-filter","fine_ink");
    await p.selectOption("#lighting-filter","silhouette_contrast");
    await p.selectOption("#mood-filter","playful");
    await p.selectOption("#era-filter","antique_engraving");
    await p.click("#anti-nay-toggle");
    await p.fill("#query","2869737071");
    assert.deepEqual(await p.evaluate(()=>filtered.map(o=>o.code)),["2869737071"]);
    const shared=p.url();
    await p.reload();
    await p.waitForSelector(".card");
    assert.equal(await p.locator(".card").count(),1);
    await p.locator(".card [data-save]").first().evaluate(b => b.click());
    await p.click("#saved-view");
    assert.equal(await p.locator(".card").count(),1);
    await p.click("#saved-view");
    assert.equal(p.url(),shared);
    report["filterMs"+width]=await p.evaluate(()=>{
      const times=[];
      for(let k=0;k<110;k++){
        const start=performance.now();
        for(let j=0;j<50;j++) filterStyles(items);
        if(k>=10)times.push((performance.now()-start)/50);
      }
      times.sort((a,b)=>a-b);
      return {median:times[50],p95:times[94],max:times[99]};
    });
    assert(report["filterMs"+width].p95<1.2);
    await p.click("#reset");
    await p.click("#roll-mix");
    assert.match(await p.inputValue("#mix-output"),/^--sref \d+::2 \d+::1/);
    await p.keyboard.press("Escape");
    await p.click("#clear-mix");
    await visit(p,"?aesthetic=Cyberpunk");
    assert(await p.evaluate(()=>filtered.length>0&&filtered.every(x=>x.aesthetics.includes("Cyberpunk"))));
    await visit(p,"?plotter=1&card=1666824567");
    await p.waitForSelector("#viewer[open]");
    assert(await p.evaluate(()=>$("viewer").scrollWidth<=$("viewer").clientWidth+1));
    assert.match(await p.innerText("#plotter-formulas"),/Penrose.*Burning Ship.*Farey/);
    await p.click("#viewer-next");
    await p.evaluate(()=>Object.defineProperty(navigator,"clipboard",{value:{writeText:t=>window.copied=t}}));
    await p.click("#plotter-copy");
    assert.match(await p.evaluate(()=>window.copied),/--sref 1666824567 --frame 4 --formulas auto/);
    await p.click(".similar-item");
    assert.match(await p.getAttribute("#viewer-link","href"),/card=4019512645&plotter=1/);
    await p.keyboard.press("Escape");
    await p.waitForFunction(()=>location.search==="?plotter=1");
    await p.close();
  }
  if(process.argv.includes("--preview"))return;
  const p=await page(1366,900);
  await visit(p);
  assert.deepEqual(await p.evaluate(()=>filtered.map(x=>x.code)),catalog.map(x=>x.code));
  assert(!await p.evaluate(()=>items.find(x=>x.code==="2034715544").hay.includes("vaporwave")));
  const graph=await p.evaluate(async()=>{
    const graph={};
    for(const o of items){
      openViewer(o,o.cover,null);
      if(!$("viewer").open || !$("viewer-link").href.endsWith("card="+o.code) || !$("plotter-match").hidden)throw Error(o.code);
      const ids=[...document.querySelectorAll(".similar-item span")].map(x=>x.textContent);
      graph[o.code]={ids,suggested:document.querySelector(".similar-label").textContent==="Similar styles · unverified"};
      $("viewer").close();
    }
    return graph;
  });
  for (const {code} of catalog){
    const ids=index.neighbors[code].similar.map(x=>x.code);
    assert.deepEqual(graph[code],{ids:ids.length?ids:suggestions[code]||[],suggested:!!suggestions[code]});
  }
  report.modals=Object.keys(graph).length;
  report.covered=Object.values(graph).filter(g=>g.ids.length).length;
  report.images=await p.evaluate(async()=>{
    const urls=items.flatMap(o=>[0,1,2,3].map(i=>image(o,i,"").src));
    for(let i=0;i<urls.length;i+=12) await Promise.all(urls.slice(i,i+12).map(async src=>{
      const img=new Image();img.src=src;await img.decode();if(!img.naturalWidth||img.naturalHeight!==img.naturalWidth)throw Error(src);
    }));
    return new Set(urls).size;
  });
  assert.equal(report.images,5576);
  await p.close();
  const fallback=await page(390,844);
  await fallback.route(/(facets|plotter_bridge)_v25\.json/,r=>r.fulfill({body:"{}",contentType:"application/json"}));
  await visit(fallback,"?clean=1&lighting=neon_glow");
  assert.equal(await fallback.evaluate(()=>filtered.length),1394);
  assert(await fallback.isHidden("#lighting-filter"));
  await fallback.close();
  assert.deepEqual(errors,[]);
}
(async()=>{
  const browser=await chromium.launch({executablePath:"/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",headless:true,args:["--disable-background-networking"]});
  try { await test(browser); } finally {console.log(JSON.stringify(report));await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
