//   node tools/tests/levels.js [url]   XP levels (each costs 100 XP more than the last), level-up notices, saved progress
//   left alone, and the CEFR grade beside the XP in Home's header
const {open,chromium}=require('./lib.js');const url=process.argv[2]||'http://localhost:8765/';
let ok=0,bad=0;const t=(n,c,x)=>{c?ok++:bad++;if(!c)console.log('FAIL '+n+'  '+JSON.stringify(x));};
(async()=>{const b=await chromium.launch();
let p=await open(b,url,{state:{xp:35138}});
const starts=[[0,1],[99,1],[100,2],[299,2],[300,3],[999,4],[1000,5],[4499,9],[4500,10],[18999,19],[19000,20],[35138,27]];
for(const [xp,l] of starts){const r=await p.evaluate(x=>xpLevel(x),xp);t(xp+' XP is level '+l,r.level===l,r);}
t('no gaps or repeats to level 400',await p.evaluate(()=>{for(let l=1;l<=400;l++){const s=levelStartXP(l);if(xpLevel(s).level!==l||xpLevel(s).toGo!==l*100||(l>1&&(xpLevel(s-1).level!==l-1||xpLevel(s-1).toGo!==1)))return false}return true}));
t('bad values are level 1',await p.evaluate(()=>[undefined,null,NaN,-50,'x'].every(v=>xpLevel(v).level===1)));
let r=await p.evaluate(()=>({xp:state.xp,label:document.getElementById('xp-label').textContent}));
t('re-ranked, XP unchanged',r.xp===35138&&r.label.replace(/\u00a0/g,' ')==='Level 27 · 2,662 to go',r);
r=await p.evaluate(()=>{const got=[];showLevelUpToast=n=>got.push(n);const go=(from,add)=>{state.xp=from;got.length=0;addXP(add);return got.join()};return[go(95,5),go(150,100),go(299,1),go(4490,9),go(4490,10),go(0,1000)]});
t('level-up only at the new boundaries',JSON.stringify(r)==='["2","","3","","10","5"]',r);
await p.reload();await p.waitForFunction(()=>typeof progressLoaded!=='undefined'&&progressLoaded&&LESSONS.length>0);await p.waitForTimeout(400);
r=await p.evaluate(()=>[state.xp,document.getElementById('xp-label').textContent]);t('survives a reload',r[0]===1000&&/^Level 5 /.test(r[1]),r);
// The grade: same source as the level card, for both courses
for(const L of ['kriolu','portuguese']){if(L!=='kriolu'){await p.evaluate(()=>switchLanguage('portuguese'));await p.waitForFunction(()=>currentLang()!=='kriolu'&&LESSONS.length>0);await p.waitForTimeout(600);}
 r=await p.evaluate(()=>{const a=document.getElementById('cefr-code').textContent,card=document.querySelector('#level-slot .level-code')?.textContent;return[a,computeLevel().current.code,card]});t(L+' grade matches the level card',r[0]===r[1]&&r[0]===r[2],r);}
r=await p.evaluate(()=>{const real=computeLevel;const out=CEFR_LEVELS.map(c=>{computeLevel=()=>({...real(),current:c});updateHomeStats();return document.getElementById('cefr-code').textContent});computeLevel=real;updateHomeStats();return out.join()});t('shows every grade',r==='A1,A2,B1,B2,C1',r);
t('no page errors',!p.errs.length,p.errs);await p.context().close();
// Layout: 360 and 390 px, light and dark, Medium and Large text
for(const w of [360,390])for(const dark of [false,true])for(const fs of ['medium','large'])for(const pt of [false,true]){p=await open(b,url,{w,state:{xp:35138,streak:128,themeMode:dark?'on':'off',fontSize:fs}});
 if(pt){await p.evaluate(()=>switchLanguage('portuguese'));await p.waitForFunction(()=>currentLang()!=='kriolu'&&LESSONS.length>0);await p.waitForTimeout(600);await p.evaluate(()=>showMainTab('home'));}
 r=await p.evaluate(()=>{document.querySelectorAll('.badge-toast,.xp-float').forEach(e=>e.remove());const R=i=>document.getElementById(i).getBoundingClientRect(),x=R('xp-count'),g=R('cefr-code'),n=document.getElementById('hd-name'),h=document.getElementById('greeting-text');return{seen:g.width>0,beside:g.left>x.right&&Math.abs((g.top+g.bottom-x.top-x.bottom)/2)<3,pos:[x.left,x.right,x.top,g.left,g.top].map(Math.round),inside:g.right<innerWidth-8,wide:document.documentElement.scrollWidth>innerWidth+1,name:[n.textContent,n.clientWidth,n.scrollWidth],hi:[h.textContent,Math.round(h.getBoundingClientRect().height),parseFloat(getComputedStyle(h).fontSize)]}});
 const n=[w,dark?'dark':'light',fs,pt?'pt':'kv'].join(' ');t(n+' grade beside XP',r.seen&&r.beside&&r.inside&&!r.wide,r);t(n+' name and greeting not cut or wrapped',r.name[2]<=r.name[1]&&r.hi[1]<r.hi[2]*2,r);
 if(process.env.SHOTS&&(w===360))await p.screenshot({path:process.env.SHOTS+'/'+n.replace(/ /g,'-')+'.png'});
 await p.evaluate(()=>showMainTab('me'));await p.waitForTimeout(250);r=await p.evaluate(()=>{const e=document.getElementById('xp-label'),q=e.parentElement;return[e.textContent,e.scrollWidth<=e.clientWidth+1||getComputedStyle(e).display==='inline',q.scrollWidth<=q.clientWidth+1]});t(n+' level line fits on Me',r[1]&&r[2],r);
 if(process.env.SHOTS&&(w===360))await p.screenshot({path:process.env.SHOTS+'/me-'+n.replace(/ /g,'-')+'.png'});
 await p.context().close();}
await b.close();console.log(`${ok} passed, ${bad} failed`);process.exit(bad?1:0);})();
