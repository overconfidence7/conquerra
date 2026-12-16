/** QA round 1: on a phone, three turns of plan, one tap on the seal, then the state (found QA1-25). */
import puppeteer from "puppeteer-core";
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const b=await puppeteer.launch({executablePath:"/usr/bin/google-chrome",headless:true,protocolTimeout:600000,args:["--use-angle=swiftshader","--enable-unsafe-swiftshader","--no-sandbox"]});
const p=await b.newPage();
await p.emulate({viewport:{width:412,height:915,deviceScaleFactor:2,isMobile:true,hasTouch:true},userAgent:"Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile"});
await p.goto("http://127.0.0.1:8787/?debug",{waitUntil:"networkidle0"});
await p.evaluate(()=>window.__conquerraStore.getState().setLobby({mapId:"wyrmland",bots:5,botLevel:"marshal",turnSeconds:null}));
await p.evaluate(()=>[...document.querySelectorAll("button")].find(x=>x.textContent?.trim()==="Start")?.click());
await p.waitForFunction(()=>window.__conquerraMap?.stats && window.__conquerraMap.stats().tilesBaked===window.__conquerraMap.stats().tileCount,{timeout:180000});
await sleep(800);
await p.evaluate(()=>[...document.querySelectorAll("button")].find(b=>/Skip the guide/i.test(b.textContent??""))?.click());
const st=()=>p.evaluate(()=>{const s=window.__conquerraStore.getState();return {turn:s.view?.turn,replay:!!s.replay,report:s.showReport,locked:s.locked??s.lockedIn,screen:s.screen, btns:[...document.querySelectorAll("button")].filter(b=>b.getBoundingClientRect().width>0).map(b=>b.textContent.trim().slice(0,18)).slice(0,30)}});
for(let t=0;t<3;t++){
  await p.evaluate(()=>{window.__planned=false;void window.__conquerraStore.getState().autoPlan().then(()=>window.__planned=true)});
  await p.waitForFunction(()=>window.__planned,{timeout:60000});
  const seal=await p.$(".seal"); console.log("turn",(await st()).turn,"seal",!!seal);
  if(seal){ const box=await seal.boundingBox(); console.log("seal box",JSON.stringify(box)); await seal.tap(); }
  await sleep(6000);
  console.log(JSON.stringify(await st()));
  await p.screenshot({path:`/home/claude/conquerra/qa/round-1/out/phone-probe-${t}.png`});
  for(let i=0;i<40;i++){ const s=await st(); if(!s.replay) break; await p.evaluate(()=>[...document.querySelectorAll("button")].find(x=>/^(Skip|Done|Close|Continue)$/i.test(x.textContent?.trim()??""))?.click()); await sleep(400);}
  console.log("after replay", JSON.stringify(await st()));
}
await b.close();
