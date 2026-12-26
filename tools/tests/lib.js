const {chromium}=require('playwright');
exports.open=async(b,url,o={})=>{const errs=[];const ctx=await b.newContext({viewport:{width:o.w||390,height:o.h||844},deviceScaleFactor:o.dpr||1,serviceWorkers:'block'});const p=await ctx.newPage();p.errs=errs;
 p.on('pageerror',e=>errs.push(e.message));
 const st=Object.assign({onboarded:true,xp:10,lang:'kriolu',soundOn:false},o.state||{});
 await p.addInitScript(([s,dark,size])=>{if(window.top!==window)return;if(!localStorage.getItem('kriolu_state_v3'))localStorage.setItem('kriolu_state_v3',s);},[JSON.stringify(st)]);
 await p.route('**/api/**',r=>r.fulfill({contentType:'application/json',body:o.api||'{"configured":false}'}));
 // NOFONT=1: as on a phone that is offline, where the web fonts can't load and wider letters take their place
 if(o.nofont||process.env.NOFONT)await p.route(/fonts\.(googleapis|gstatic)\.com/,r=>r.abort());
 await p.goto(url);await p.waitForFunction(()=>typeof progressLoaded!=='undefined'&&progressLoaded&&LESSONS.length>0,null,{timeout:60000});await p.waitForTimeout(400);
 if(o.pt){await p.evaluate(()=>setLang?setLang('portuguese'):0).catch(()=>{});}
 return p;};
exports.chromium=chromium;
