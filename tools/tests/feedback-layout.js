//   node tools/tests/feedback-layout.js [url]  every feedback screen: both courses, light and dark, 360 and 390 px, Medium and Large text
const {open,chromium}=require("./lib.js");const url=process.argv[2]||"http://localhost:8765/";
let ok=0,bad=0;const t=(n,c,x)=>{c?ok++:bad++;if(!c)console.log('FAIL '+n+'  '+JSON.stringify(x).slice(0,300));};
const API=JSON.stringify({content:[{text:JSON.stringify({uses_word:true,correct:false,fixed:'N ten un kaza grandi na Praia ku nha família.',natural:'N ten un kaza grandi na Praia, ku nha família tudu.',tip:'Put the adjective after the noun in Kriolu.',reply:'Ki bon! [How nice!]'})}]});
(async()=>{const b=await chromium.launch();
for(const w of [390,360])for(const dark of [false,true])for(const size of ['1rem','1.1rem']){
 const p=await open(b,url,{w,state:{themeMode:dark?'on':'off',fontSize:size}});
 for(const L of ['kriolu','portuguese']){
  if(L!=='kriolu'){await p.evaluate(()=>switchLanguage('portuguese'));await p.waitForFunction(()=>currentLang()!=='kriolu'&&LESSONS.length>0);await p.waitForTimeout(500);}
  await p.evaluate(()=>{window.getApiKey=()=>'x';window.claudeFetch=async()=>({json:async()=>JSON.parse(window.__api)});});await p.evaluate(a=>{window.__api=a},API);
  const cases=L==='kriolu'?['markerWrong','markerRight','about','dictWrong','dictClose','dictAlmost','dictRight','typeAlmost','typeKAlmost','typeWrong','fillAlmost','structure','listenWrong']:['about','dictWrong','dictClose','typeAlmost','typeKAlmost','structure','listenWrong'];
  for(const c of cases){
   const r=await p.evaluate(async c=>{
    const V=LESSONS.filter(l=>l.id!=='alphabet').flatMap(l=>l.vocab.map(v=>[l,v]));const go=(type,l,item,extra)=>{state.session={lessonId:l.id,questions:[Object.assign({type,item},extra||{})]};state.qIndex=0;state.awaitingNext=false;state.lives=5;showScreen('exercise');renderQuestion();};
    const type=v=>{const i=document.getElementById('type-input');i.value=v;};
    const sent=isPT()?V.find(([l,v])=>v.ex&&v.ex.split(' ').length>=5&&v.ex.split(' ').length<8&&exTranslation(v)&&PATH_LEVEL_OF[l.id]==='A1'):V.find(([l,v])=>/^Areia di praia/.test(v.ex))||V.find(([l,v])=>v.ex&&v.ex.split(' ').length>=5&&exTranslation(v));
    const word=V.find(([l,v])=>PATH_LEVEL_OF[l.id]==='A1'&&/^\p{L}{7,9}$/u.test(v.k)&&/^[A-Za-z]{7,9}$/.test(v.e));
    if(c.startsWith('marker')){const m=V.find(([l,v])=>/\bsta ta\b/.test(v.ex||'')&&(typeof anatomyDetails!=='function'||true));go('markerDrill',m[0],m[1]);const bs=[...document.querySelectorAll('.choice-btn')];bs.find(b=>/true/.test(b.getAttribute('onclick'))===(c==='markerRight')).click();}
    else if(c==='about'){go('aboutYou',word[0],word[1]);document.getElementById('about-input').value='N ten kaza grandi';await submitAboutYou();}
    else if(c.startsWith('dict')){go('dictation',sent[0],sent[1]);const q=state.session.questions[0];q._dictation=sent[1].ex;const W=sent[1].ex.split(' ');type(c==='dictClose'?W.slice(1).join(' '):c==='dictWrong'?'blabla xpto':c==='dictRight'?sent[1].ex.toLowerCase():(()=>{const j=W.findIndex(x=>x.replace(/\W/g,'').length>=5);return W.map((x,i)=>i===j?x.slice(0,2)+'w'+x.slice(3):x).join(' ')})());submitDictation();}
    else if(c==='typeAlmost'){go('typeAnswer',word[0],word[1]);type(word[1].e.slice(0,-2)+'x'+word[1].e.slice(-1));submitType();}
    else if(c==='typeKAlmost'){go('typeKriolu',word[0],word[1]);type(word[1].k.slice(0,-2)+'w'+word[1].k.slice(-1));submitTypeKriolu();}
    else if(c==='typeWrong'){go('typeAnswer',word[0],word[1]);type('zzzz');submitType();}
    else if(c==='fillAlmost'){const f=V.find(([l,v])=>/^\p{L}{7,9}$/u.test(v.k)&&findBlank(v.ex||'',v.k));go('fillBlank',f[0],f[1]);const a=state.fillAnswer;type(a.slice(0,-2)+'w'+a.slice(-1));submitFill();}
    else if(c==='structure'){const s=V.find(([l,v])=>{try{return !!(v.ex&&structureTopics().length&&structureTopics().some(x=>x.test(v.ex)))&&v.ex.split(' ').length>=4}catch(e){return false}});go('structureDrill',s[0],s[1]);const bt=[...document.querySelectorAll('.choice-btn')].find(x=>x.dataset.t);if(!bt)return{skip:1};const d=state.session.questions[0].drill;[...document.querySelectorAll('.choice-btn')].find(x=>x.dataset.t!==d.answer).click();}
    else if(c==='listenWrong'){go('listening',word[0],word[1]);[...document.querySelectorAll('.choice-btn')].find(x=>/false/.test(x.getAttribute('onclick'))).click();}
    await new Promise(r=>setTimeout(r,450));await Promise.race([Promise.all(document.getAnimations().filter(a=>a.effect&&a.effect.getComputedTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))),new Promise(r=>setTimeout(r,4000))]);
    const sh=document.querySelector('.fb-sheet');if(!sh)return{none:1,html:document.getElementById('feedback-area')?.innerHTML.slice(0,200)};
    const R=x=>x&&x.getBoundingClientRect(),bar=R(sh.querySelector('.feedback-bar')),btn=R(sh.querySelector('.next-btn')),box=sh.querySelector('.marker-key,.about-card,.skill-why'),B=R(box);
    const over=(a,b)=>a&&b&&a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1;
    return{bar:Math.round(bar.width),box:B&&Math.round(B.width),overlap:!!over(bar,B),btnIn:btn.bottom<=innerHeight+1&&btn.top>=R(sh).top,sheet:Math.round(R(sh).height),scroll:sh.scrollHeight-sh.clientHeight,wide:sh.scrollWidth>sh.clientWidth+1||document.documentElement.scrollWidth>innerWidth+1,text:sh.innerText.replace(/\s+/g,' ').slice(0,260),bads:[...sh.querySelectorAll('.dw-bad')].map(x=>x.innerText),reveal:document.querySelectorAll('.reveal-correct').length,marks:[...sh.querySelectorAll('.lt-diff')].map(x=>x.innerText)};
   },c);
   const n=[L,w,dark?'dark':'light',size,c].join(' ');
   if(r.skip)continue;if(r.none){t(n+' sheet',false,r);continue;}
   t(n+' message at least 60% wide',r.bar>=w*0.6-1||r.bar>=200,r);t(n+' no overlap',!r.overlap,r);t(n+' button in view',r.btnIn,r);t(n+' not wider than screen',!r.wide,r);
   if(r.box)t(n+' box full width',r.box>=w-60,r);
   if(/Almost$/.test(c))t(n+' says almost, marks letters',/Almost: check the spelling/.test(r.text)&&r.marks.length>=1,r);
   if(c==='dictClose')t(n+' only the missing word marked',r.bads.length===1&&/Close: check the words/.test(r.text),r);
   if(c==='dictWrong')t(n+' not called close',/Not quite/.test(r.text)&&!/Close/.test(r.text),r);
   if(c==='listenWrong')t(n+' right choice shown',r.reveal===1,r);
   if(w===390&&size==='1rem'&&!dark)console.log(n,'|',r.bar,r.box||'',r.sheet,r.scroll,'|',r.text.slice(0,170));
  }
  // the guide shows in Kriolu only
  const g=await p.evaluate(async()=>{const l=LESSONS.find(x=>PATH_LEVEL_OF[x.id]==='A1'&&x.id!=='alphabet');const n=[];state.session={lessonId:l.id,questions:[{type:'flashcard',item:l.vocab[0]},{type:'typeAnswer',item:l.vocab[0]},{type:'speaking',item:l.vocab[0]}]};for(let i=0;i<3;i++){state.qIndex=i;state.awaitingNext=false;showScreen('exercise');renderQuestion();n.push(document.querySelectorAll('#exercise-content .pronunciation-guide').length);}try{studyState={words:l.vocab,idx:0,lessonId:l.id};}catch(e){}showWordPopup(l.vocab[0].k,'x');n.push(document.querySelectorAll('.wp-pron').length);return n;});
  t(L+' guide '+w,L==='kriolu'?g.every(x=>x>0):g.every(x=>x===0),g);
 }
 t('page errors',!p.errs.length,p.errs);await p.context().close();}
console.log(ok+' passed, '+bad+' failed');await b.close();process.exit(bad?1:0)})()
