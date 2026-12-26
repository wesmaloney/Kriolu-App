// The phone's own Back button on the website and in the app added to the home screen from it: one step at a time, and it only
// leaves from Home. (The Android app itself: android-app/scripts/back-test.js, on an emulated phone.)
//   node tools/tests/back.js [url]
const { open, chromium } = require('./lib.js');
const url = process.argv[2] || 'http://localhost:8765/';
let pass = 0, fail = 0;
const ok = (n, good, got) => { good ? pass++ : (fail++, console.log('FAIL', n, JSON.stringify(got))); };
(async () => {
  const b = await chromium.launch();
  // A Netlify preview lays its own toolbar over the page's buttons
  const noToolbar = p => p.addStyleTag({ content: '[data-netlify-deploy-id],iframe[title="Netlify Drawer"]{display:none!important}' }).catch(() => {});
  const fresh = async o => { const p = await open(b, url, { w: 360, h: 780, ...o }); await noToolbar(p); return p; };
  const at = p => p.evaluate(() => (document.querySelector('#main .screen.active') || {}).id.replace('screen-', '')).catch(() => 'left');
  const back = async p => { await p.evaluate(() => history.back()).catch(() => {}); await p.waitForTimeout(450); };
  const tab = async (p, t) => { await p.locator(`.bottom-nav-btn[data-tab=${t}]`).click(); await p.waitForTimeout(150); };
  const left = p => !p.url().startsWith(url.replace(/\/$/, ''));
  for (const lang of ['kriolu', 'portuguese']) {
    let p = await fresh({ state: { lang } });
    // tab by tab, all the way back, then out
    for (const t of ['learn', 'words', 'talk', 'me']) await tab(p, t);
    for (const want of ['conversation', 'phrasebook', 'path', 'home']) { await back(p); ok(`${lang}: back to ${want}`, await at(p) === want, await at(p)); }
    await back(p); ok(`${lang}: Home stays the first time`, !left(p) && await at(p) === 'home', p.url());
    ok(`${lang}: and says so`, await p.locator('.xp-toast', { hasText: 'Press Back again' }).count() > 0);
    await back(p); ok(`${lang}: the second Back leaves`, left(p), p.url());
    await p.context().close();

    // staying after the message, and going on, starts again
    p = await fresh({ state: { lang } });
    await tab(p, 'learn'); await back(p); await back(p); await p.waitForTimeout(2600);
    await tab(p, 'words'); await back(p); ok(`${lang}: used again after the message`, !left(p) && await at(p) === 'home', await at(p));
    // a lesson: the plan, then back to the path
    await tab(p, 'learn'); await p.locator('#screen-path .trail-stop').first().click(); await p.waitForTimeout(500);
    const plan = await at(p); ok(`${lang}: a lesson opens`, plan !== 'path', plan);
    await back(p); ok(`${lang}: Back leaves the lesson for the path`, await at(p) === 'path', await at(p));
    // a detail view inside a screen: a grammar topic (Kriolu; the Portuguese page has its own drills), or a verb
    await p.locator('#nav-tabs .nav-tab', { hasText: 'Grammar' }).click(); await p.waitForTimeout(300);
    if (lang === 'kriolu') await p.locator('#screen-grammar [onclick^="openGrammar("]').first().click();
    else { await p.locator('#screen-grammar [onclick*="showLearnTab(\'verbs\')"]').click(); await p.waitForTimeout(200); await p.locator('#screen-grammar .verb-chip, #screen-grammar [onclick*="erb("]').first().click(); }
    await p.waitForTimeout(300);
    const arrow = p.locator('#screen-grammar .back-btn:visible'); ok(`${lang}: a grammar topic opens`, await arrow.count() === 1);
    await back(p); ok(`${lang}: Back closes the grammar topic`, await at(p) === 'grammar' && await arrow.count() === 0, await at(p));
    await back(p); ok(`${lang}: then to the path`, await at(p) === 'path', await at(p));
    // the page's own arrow and the phone's Back together
    await tab(p, 'home'); await p.locator('#screen-home [onclick*="community"]').first().click(); await p.waitForTimeout(300); await p.locator('#screen-community .back-btn').first().click(); await p.waitForTimeout(200);
    ok(`${lang}: the page's own arrow still works`, await at(p) === 'home', await at(p));
    // reloading keeps Back inside the app
    await tab(p, 'words'); await p.reload(); await p.waitForFunction(() => typeof progressLoaded !== 'undefined' && progressLoaded && LESSONS.length > 0); await noToolbar(p); await p.waitForTimeout(500);
    await tab(p, 'learn'); await back(p); ok(`${lang}: after a reload`, !left(p) && await at(p) === 'home', await at(p));
    ok(`${lang}: no page errors`, !p.errs.length, p.errs);
    // Forward does nothing odd
    await tab(p, 'talk'); await back(p); const s = await at(p); await p.evaluate(() => history.forward()); await p.waitForTimeout(400); ok(`${lang}: Forward stays put`, await at(p) === s, await at(p));
    await p.context().close();
    // signing in by email link: the sign-in code clears the address while the page is in use, which is not a Back press
    p = await fresh({ state: { lang } });
    await tab(p, 'learn'); await tab(p, 'words'); await p.evaluate(() => { location.hash = 'x'; }); await p.waitForTimeout(300);
    ok(`${lang}: a changed address is not Back`, await at(p) === 'phrasebook', await at(p));
    for (const want of ['path', 'home']) { await back(p); ok(`${lang}: after it, back to ${want}`, await at(p) === want, await at(p)); }
    await p.context().close();
    // something open on top closes first
    p = await fresh({ state: { lang } });
    await tab(p, 'learn'); await tab(p, 'words');
    await p.evaluate(() => { const o = document.createElement('div'); o.id = 'test-overlay'; o.setAttribute('role', 'dialog'); document.body.appendChild(o); });
    await back(p); ok(`${lang}: a sheet closes first`, await at(p) === 'phrasebook' && !await p.locator('#test-overlay').count());
    await back(p); ok(`${lang}: then the screen before`, await at(p) === 'path', await at(p));
    await p.context().close();
  }
  // As in the Android app's web view, which has no speech voices: starting up must not stop half way
  const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, serviceWorkers: 'block' }), p = await ctx.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => { if (window.top !== window) return; delete Window.prototype.speechSynthesis; delete window.speechSynthesis; delete window.SpeechSynthesisUtterance;
    localStorage.setItem('kriolu_state_v3', JSON.stringify({ onboarded: true, xp: 120, lang: 'kriolu', autoSpeak: true, weeklyGoal: 200 })); });
  await p.route('**/api/**', r => r.fulfill({ contentType: 'application/json', body: '{"configured":false}' }));
  await p.goto(url); await p.waitForFunction(() => typeof progressLoaded !== 'undefined' && progressLoaded && LESSONS.length > 0); await p.waitForTimeout(1500);
  ok('no voices: really without them', await p.evaluate(() => !('speechSynthesis' in window)));
  ok('no voices: nothing thrown', !errs.length, errs);
  const boot = await p.evaluate(() => window.__bootErrors); ok('no voices: starting up skipped nothing', !boot.length, boot);
  ok('no voices: auto-speak comes back', await p.evaluate(() => autoSpeak === true));
  ok('no voices: settings come back', await p.evaluate(() => document.getElementById('weekly-goal-select').value) === '200');
  ok('no voices: tapped boxes are buttons (the last part of starting up)', await p.locator('.lesson-card[role=button]').count() > 0);
  // The first-run welcome: Back stays once with a message, then leaves
  const w = await b.newContext({ viewport: { width: 360, height: 780 }, serviceWorkers: 'block' }), q = await w.newPage();
  await q.route('**/api/**', r => r.fulfill({ contentType: 'application/json', body: '{"configured":false}' }));
  await q.goto(url); await q.waitForSelector('#onboard-overlay'); await noToolbar(q); await q.waitForTimeout(400);
  await q.mouse.click(5, 5); await q.waitForTimeout(200);
  await back(q); ok('welcome: Back stays, with a message', !left(q) && await q.locator('#onboard-overlay').count() === 1 && await q.locator('.xp-toast', { hasText: 'Press Back again' }).count() > 0);
  await back(q); ok('welcome: the second leaves', left(q), q.url());
  await b.close(); console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.log(e); process.exit(1); });
