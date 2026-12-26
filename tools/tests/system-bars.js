//   node tools/tests/system-bars.js [url]   the status bar colour follows the screen, theme and course (website and Android app)
const {open,chromium}=require('./lib.js');const {screens,show}=require('./screens.js');const url=process.argv[2]||'http://localhost:8765/';
let ok=0,bad=0;const t=(n,c,x)=>{c?ok++:bad++;if(!c)console.log('FAIL '+n+'  '+JSON.stringify(x));};
const lum=h=>{const v=[1,3,5].map(i=>parseInt(h.substr(i,2),16)/255).map(x=>x<=.03928?x/12.92:((x+.055)/1.055)**2.4);return .2126*v[0]+.7152*v[1]+.0722*v[2]};
const readable=h=>Math.max(1.05/(lum(h)+.05),(lum(h)+.05)/.05);   // the better of white and black icons, as the plugin picks
(async()=>{const b=await chromium.launch();
for(const app of [false,true])for(const dark of [false,true]){
 const real=b.newContext.bind(b);b.newContext=async o=>{const c=await real(o);if(app)await c.addInitScript(()=>{window.__bars=[];const P={KrioluBars:{set:c=>{window.__bars.push(c);return Promise.resolve()}}};window.Capacitor={isNativePlatform:()=>true,getPlatform:()=>'android',Plugins:P,isPluginAvailable:n=>!!P[n]}});return c};
 const p=await open(b,url,{state:{themeMode:dark?'on':'off'}});b.newContext=real;await p.waitForFunction(()=>!document.documentElement.classList.contains('splash-on'),null,{timeout:9000});await p.waitForTimeout(100);
 for(const L of ['kriolu','portuguese']){if(L!=='kriolu'){await p.evaluate(()=>switchLanguage('portuguese'));await p.waitForFunction(()=>currentLang()!=='kriolu'&&LESSONS.length>0);await p.waitForTimeout(600);await p.evaluate(()=>{window.startLesson0=startLesson;window.startLesson=id=>startLesson0(LESSONS.some(l=>l.id===id)?id:PATH_ORDER[3])});}
  for(const s of screens){if(/^onboard/.test(s)||L!=='kriolu'&&s==='music')continue;await show(p,s);
   const r=await p.evaluate(()=>({meta:document.querySelector('meta[name="theme-color"]').content,bar:window.__bars&&__bars.at(-1),bg:getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(),id:currentScreen()}));
   const n=[app?'app':'web',dark?'dark':'light',L,s].join(' '),want=['home','me'].includes(r.id)?(L==='kriolu'?'#0A4D68':'#1B3A6B'):r.bg;
   t(n+' top colour',r.meta===want,[r,want]);t(n+' is readable',/^#[0-9A-F]{6}$/i.test(r.meta)&&readable(r.meta)>=4.5,r);
   if(app)t(n+' sent to Android',r.bar&&r.bar.top===want&&r.bar.bottom===r.bg&&/^#[0-9A-F]{6}$/i.test(r.bg),r);}}
 if(app){const r=await p.evaluate(()=>{showTab('path');const a=__bars.length;setThemeMode('off');const x=__bars.at(-1).top;setThemeMode('on');const y=__bars.at(-1).top;const c=__bars.length;syncSystemBars();return[x,y,x!==y,c===__bars.length]});t('theme change recolours, no repeats',r[2]&&r[3],r);}
 t('no page errors',!p.errs.length,p.errs);await p.context().close();}
await b.close();console.log(`${ok} passed, ${bad} failed`);process.exit(bad?1:0);})();
