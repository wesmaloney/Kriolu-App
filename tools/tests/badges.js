//   node tools/tests/badges.js [url]   every badge: one even ring, the picture centered inside it, and no painted rim or cream background left in the pictures
const {open,chromium}=require('./lib.js');const {show}=require('./screens.js');const url=process.argv[2]||'http://localhost:8765/';
let ok=0,bad=0;const t=(n,c,x)=>{c?ok++:bad++;if(!c)console.log('FAIL '+n+'  '+JSON.stringify(x).slice(0,300));};
(async()=>{const b=await chromium.launch();
for(const w of [360,412])for(const dark of [false,true])for(const fs of ['medium','large']){const p=await open(b,url,{w,dpr:2.625,state:{xp:39200,streak:189,longestStreak:189,masteredWords:1200,themeMode:dark?'on':'off',fontSize:fs}});
 for(const s of ['me','achievements']){await show(p,s);
  const r=await p.evaluate(()=>[...document.querySelectorAll('.screen.active .medal')].filter(e=>e.offsetParent).map(e=>{const a=e.getBoundingClientRect(),i=e.firstElementChild.getBoundingClientRect();return[a.width-a.height,i.left-a.left,a.right-i.right,i.top-a.top,a.bottom-i.bottom,e.className]}));
  const n=[w,dark?'dark':'light',fs,s].join(' ');t(n+' has badges',r.length>0,r.length);const off=r.filter(x=>Math.abs(x[0])>.05||Math.max(...x.slice(1,5))-Math.min(...x.slice(1,5))>.05||x[1]<4||x[1]>6);t(n+' all '+r.length+' rings even',!off.length,off);
  if(process.env.SHOTS&&w===412&&fs==='medium')await p.screenshot({path:`${process.env.SHOTS}/badge-${s}-${dark?'dark':'light'}.png`});}
 if(w===412&&dark&&fs==='medium'){const r=await p.evaluate(async()=>{const out=[];for(const g of [...BADGE_GROUPS.map(x=>x[0]),'first']){const i=new Image();i.src=`img/badges/${g}.webp`;await i.decode();const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');x.drawImage(i,0,0);let cream=0;for(let a=0;a<360;a++){const d=x.getImageData(Math.round(127.5+125*Math.cos(a*Math.PI/180)),Math.round(127.5+125*Math.sin(a*Math.PI/180)),1,1).data;if(d[0]>245&&d[1]>235&&d[2]>220)cream++}out.push([g,i.naturalWidth,i.naturalHeight,cream])}return out});t('no background showing at the edge of any picture',r.length===8&&r.every(x=>x[1]===256&&x[2]===256&&x[3]<12),r);}
 t('no page errors',!p.errs.length,p.errs);await p.context().close();}
await b.close();console.log(`${ok} passed, ${bad} failed`);process.exit(bad?1:0);})();
