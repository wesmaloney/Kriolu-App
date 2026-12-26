// Presses the phone's own Back button, and has a passage read aloud, in the real app on an Android emulator or a phone plugged in with USB debugging.
//   node scripts/back-test.js kriolu-test.apk [folder for screenshots]
// Needs adb and Node 22. The debug build lets adb look inside the page, which is how this reads the open screen.
const { execFileSync } = require('child_process');
const http = require('http'), fs = require('fs'), path = require('path');
const apk = process.argv[2], out = process.argv[3] || '.', APP = 'app.kriolu.learn';
fs.mkdirSync(out, { recursive: true });
const adb = (...a) => { try { return execFileSync('adb', a, { timeout: 120000, maxBuffer: 1e8 }).toString().trim(); } catch (e) { return ((e.stdout || '') + ' ' + (e.stderr || e.message)).trim(); } };
const sh = c => adb('shell', c), wait = ms => new Promise(r => setTimeout(r, ms));
let shots = 0, passed = 0, failed = 0;
const shot = n => { try { fs.writeFileSync(path.join(out, String(++shots).padStart(2, '0') + '-' + n + '.png'), execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1e8 })); } catch (e) {} };
const ok = (name, good, got) => { good ? passed++ : failed++; console.log((good ? 'ok    ' : 'FAIL  ') + name + (got === undefined ? '' : '  → ' + JSON.stringify(got))); };
const getJson = u => new Promise((res, rej) => http.get(u, r => { let s = ''; r.on('data', d => s += d); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej));
// Run something inside the app's page
async function page(expression) {
  const pid = sh('pidof ' + APP);
  if (!/^\d+$/.test(pid)) throw new Error('the app is not running');
  adb('forward', 'tcp:9333', 'localabstract:webview_devtools_remote_' + pid);
  const t = (await getJson('http://127.0.0.1:9333/json')).find(x => x.type === 'page');
  return new Promise((res, rej) => {
    const w = new WebSocket(t.webSocketDebuggerUrl), late = setTimeout(() => rej(new Error('no answer')), 20000);
    w.onopen = () => w.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise: true } }));
    w.onmessage = m => { const d = JSON.parse(m.data); if (d.id !== 1) return; clearTimeout(late); w.close(); d.result.exceptionDetails ? rej(new Error(d.result.exceptionDetails.exception.description)) : res(d.result.result.value); };
    w.onerror = () => rej(new Error('cannot reach the page'));
  });
}
const front = () => new RegExp(APP.replace(/\./g, '\\.')).test(sh('dumpsys window | grep -E "mCurrentFocus|mFocusedApp"'));
const screen = () => page(`(document.querySelector('#main .screen.active')||{}).id`).catch(e => 'error: ' + e.message);
async function ready() {
  for (let i = 0; i < 60; i++) { await wait(1000); if (await page(`typeof progressLoaded!=='undefined'&&progressLoaded&&LESSONS.length>0&&!document.documentElement.classList.contains('splash-on')`).catch(() => false)) { await wait(1500); return true; } }
  return false;
}
const start = () => sh(`am start -W -n ${APP}/.MainActivity`);
async function visit(tab) { await page(`document.querySelector('.bottom-nav-btn[data-tab=${tab}]').click()`); await wait(500); }
// The Back button drawn on the phone's bottom bar, touched where it is; and the same thing sent as a key press
const size = () => sh('wm size').match(/(\d+)x(\d+)/).slice(1).map(Number);
let barBack = null;
function findBarBack() {
  const xml = sh('uiautomator dump --windows /sdcard/w.xml >/dev/null 2>&1; cat /sdcard/w.xml');
  const m = xml.match(/resource-id="com\.android\.systemui:id\/back"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
  barBack = m && +m[3] ? [(+m[1] + +m[3]) >> 1, (+m[2] + +m[4]) >> 1] : null;
}
async function back(how) {
  if (how === 'bar') sh(`input tap ${barBack[0]} ${barBack[1]}`); else sh('input keyevent 4');
  await wait(900);
}
// Two presses inside the 2.5 seconds the page allows, however slow the emulator is to answer
const twice = async () => { sh('input keyevent 4; sleep 0.7; input keyevent 4'); await wait(1500); };
(async () => {
  console.log('Android', sh('getprop ro.build.version.release'), '| WebView', sh('dumpsys package com.google.android.webview com.android.webview | grep -m1 versionName'), '| size', size().join('x'));
  sh('cmd overlay enable-exclusive --category com.android.internal.systemui.navbar.threebutton');
  sh('settings put global hide_error_dialogs 1');
  adb('uninstall', APP);
  console.log('install:', adb('install', apk).split('\n').pop(), sh(`dumpsys package ${APP} | grep -m1 versionName`));
  start(); ok('the app opens', await ready());
  // The first-run welcome: Back stays once, with a message, and the second press leaves
  await wait(1500); ok('the welcome shows', await page(`!!document.getElementById('onboard-overlay')`));
  sh('input keyevent 4'); await wait(400); shot('welcome-back'); await wait(3000);
  ok('Back on the welcome stays', front() && await page(`!!document.getElementById('onboard-overlay')`));
  await twice(); ok('pressed twice, Back leaves the welcome', !front());
  start(); await ready();
  // Past the welcome, with some progress. Leaving the app saves it (writeAppBackup), so it is there after a full stop
  await page(`(()=>{state.onboarded=true;state.xp=120;saveState();document.getElementById('onboard-overlay')?.remove()})()`);
  sh('input keyevent 3'); await wait(5000);
  sh('am force-stop ' + APP); sh('logcat -c'); start(); ok('it opens again', await ready()); await wait(1000);
  ok('past the welcome, progress kept', await page(`!document.getElementById('onboard-overlay')&&state.xp`) === 120);
  const trouble = await page(`JSON.stringify(window.__bootErrors)`); ok('starting up skipped nothing', trouble === '[]', trouble);
  const threw = sh('logcat -d | grep "Capacitor/Console" | grep "https://localhost/" | grep -i "uncaught"'); ok('no page errors', !threw, threw || undefined);
  findBarBack(); console.log('Back on the bottom bar at', barBack);
  shot('home');
  for (const how of barBack ? ['bar', 'key'] : ['key']) {
    for (const t of ['learn', 'words', 'me']) await visit(t);
    ok(how + ': starts on Me', await screen() === 'screen-me', await screen());
    for (const want of ['screen-phrasebook', 'screen-path', 'screen-home']) {
      await back(how); const got = await screen(); ok(`${how}: Back goes to ${want}`, got === want && front(), got); shot(how + '-back');
    }
  }
  // Away from the app and back in, then Back
  await visit('learn'); sh('input keyevent 3'); await wait(1500); start(); await wait(1500);
  await back('key'); ok('after leaving the app and coming back: Back goes home', await screen() === 'screen-home' && front(), await screen());
  // The first press on Home warns, the second leaves
  sh('input keyevent 4'); await wait(400); shot('home-back'); await wait(3000); ok('Back on Home stays', front() && await screen() === 'screen-home');
  await twice(); ok('pressed twice, Back leaves', !front()); shot('left');
  // Opened again after leaving that way
  start(); ok('opens again', await ready()); await visit('learn'); await back('key');
  ok('opened again: Back goes home', await screen() === 'screen-home' && front(), await screen());
  // Reading a passage aloud. The voice is a stand-in (one of the app's own sounds), so this costs nothing
  await page(`(async()=>{const b=await (await fetch('sounds/tap.mp3')).blob();const clip=await new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result.split(',')[1]);f.readAsDataURL(b)});
    const real=window.fetch;window.__asked=[];window.fetch=(u,o)=>/api\\/tts/.test(String(u))?(window.__asked.push(String(u)),Promise.resolve(new Response(JSON.stringify({audio:clip})))):real(u,o);
    showTab('reading');openPassage(READING_PASSAGES[0].id);document.getElementById('pz-readaloud-btn').click()})()`);
  let read = false; for (let i = 0; i < 30 && !read; i++) { await wait(1000); read = await page(`!pzReading`); }
  const got = await page(`[window.__asked.length,READING_PASSAGES[0].paras.length,document.querySelectorAll('.xp-toast').length]`);
  ok('a passage is read aloud to its end', read && got[0] === got[1] && !got[2], got);
  console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
})().catch(e => { shot('error'); console.log('FAIL  ' + e.stack); // why it stopped: a crash in the app, or Android or the emulator closing it
  console.log(sh('logcat -d -b main,system,crash,events | grep -E "AndroidRuntime|F DEBUG|Fatal signal|has died|am_kill|am_proc_died|Force stopping|Killing [0-9]+|WebViewUpdate|RenderProcessGone|lowmemory" | grep -iE "kriolu|webview|AndroidRuntime|DEBUG|libc|chrom" | cut -c1-240 | tail -45')); process.exit(1); });
