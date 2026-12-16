/** QA round 1: where the top bar puts Settings and chat on a phone, in a real game (QA1-09). */
import puppeteer from "puppeteer-core";
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:"/usr/bin/google-chrome",headless:true,protocolTimeout:600000,args:["--use-angle=swiftshader","--enable-unsafe-swiftshader","--no-sandbox"]});
for (const w of [412, 384, 360]) {
const p=await b.newPage();
await p.emulate({viewport:{width:w,height:915,deviceScaleFactor:2,isMobile:true,hasTouch:true},userAgent:"Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile"});
await p.goto("http://127.0.0.1:8787/?debug",{waitUntil:"networkidle0"});
await p.evaluate(()=>window.__conquerraStore.getState().setLobby({mapId:"wyrmland",bots:5,botLevel:"marshal",turnSeconds:300}));
await p.evaluate(()=>[...document.querySelectorAll("button")].find(x=>x.textContent?.trim()==="Start")?.click());
await p.waitForFunction(()=>window.__conquerraMap?.stats && window.__conquerraMap.stats().tilesBaked===window.__conquerraMap.stats().tileCount,{timeout:180000});
await sleep(800);
await p.evaluate(()=>[...document.querySelectorAll("button")].find(b=>/Skip the guide/i.test(b.textContent??""))?.click());
await p.evaluate(()=>{window.__planned=false;void window.__conquerraStore.getState().autoPlan().then(()=>window.__planned=true)});
await p.waitForFunction(()=>window.__planned,{timeout:60000});
const r=await p.evaluate(()=>{
  const set=[...document.querySelectorAll("button")].find(b=>/settings/i.test((b.getAttribute("aria-label")??"")+(b.title??"")+b.textContent));
  const chat=[...document.querySelectorAll("button")].find(b=>b.textContent.includes("💬"));
  const box=(e)=>e?(({left,right,top,bottom})=>({left:Math.round(left),right:Math.round(right)}))(e.getBoundingClientRect()):null;
  let anc=set; let scroller=null; while(anc){const cs=getComputedStyle(anc); if(/auto|scroll/.test(cs.overflowX)&&anc.scrollWidth>anc.clientWidth){scroller=anc.className;break;} anc=anc.parentElement;}
  return {w:innerWidth, settings:box(set), chat:box(chat), scroller};
});
console.log(JSON.stringify(r));
await p.screenshot({path:`/home/claude/conquerra/qa/round-1/out/bar-${w}.png`, clip:{x:0,y:0,width:w,height:120}});
await p.close();
}
await b.close();
