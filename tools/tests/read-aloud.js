// Reading line after line (passages, stories, long dialogues, role play, listening) and English, with and without the
// browser's own voices. The Android app's web view has none: there it is the site's voice, here a stand-in that costs nothing.
//   node tools/tests/read-aloud.js [url]
const { chromium } = require('./lib.js');
const fs = require('fs'), path = require('path');
const url = process.argv[2] || 'http://localhost:8765/';
const clip = fs.readFileSync(path.join(__dirname, '../../sounds/tap.mp3')).toString('base64');     // a real, short sound
let pass = 0, fail = 0;
const ok = (n, good, got) => { good ? pass++ : (fail++, console.log('FAIL', n, JSON.stringify(got))); };
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const open = async (lang, voices) => {
    const c = await b.newContext({ viewport: { width: 360, height: 780 }, serviceWorkers: 'block' }), p = await c.newPage();
    p.asked = []; p.errs = []; p.answer = 200; p.on('pageerror', e => p.errs.push(e.message));
    await p.route('**/api/**', r => {
      if (!/\/api\/tts/.test(r.request().url())) return r.fulfill({ contentType: 'application/json', body: '{"configured":false}' });
      p.asked.push(JSON.parse(r.request().postData()).text);
      return r.fulfill({ status: p.answer, contentType: 'application/json', body: p.answer === 200 ? JSON.stringify({ audio: clip }) : '{}' });
    });
    await p.addInitScript(([lang, voices]) => {
      if (window.top !== window) return;
      localStorage.setItem('kriolu_state_v3', JSON.stringify({ onboarded: true, xp: 120, lang, soundOn: false }));
      window.said = [];
      if (!voices) {
        delete Object.hasOwn;     // and an older web view, as on Android 11
        delete Window.prototype.speechSynthesis; delete window.speechSynthesis; delete window.SpeechSynthesisUtterance;
        localStorage.setItem('kriolu_tts_endpoint', '/api/tts');
      } else {     // the browser's voice: 60 ms a line, and cancel ends the line, as real ones do
        let now = null;
        const synth = { getVoices: () => [], speak(u) { window.said.push(u.text); now = u; setTimeout(() => { if (now === u) { now = null; u.onend && u.onend(); } }, 60); }, cancel() { const u = now; now = null; if (u) setTimeout(() => u.onerror && u.onerror(), 0); } };
        Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
        window.SpeechSynthesisUtterance = function (t) { this.text = t; };
      }
    }, [lang, voices]);
    await p.goto(url); await p.waitForFunction(() => typeof progressLoaded !== 'undefined' && progressLoaded && LESSONS.length > 0); await p.waitForTimeout(500);
    p.said = async () => voices ? p.evaluate(() => window.said) : p.asked;
    // Nothing new starts after a stop (the line after the current one may already have been asked for)
    p.quiet = async () => { const at = (await p.said()).length; await p.waitForTimeout(700); return (await p.said()).length <= at + 1; };
    p.clear = async () => { p.asked.length = 0; await p.evaluate(() => { window.said = []; }); };
    return p;
  };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  for (const voices of [false, true]) for (const lang of ['kriolu', 'portuguese']) {
    const n = `${lang}, ${voices ? 'browser voice' : 'no voices'}: `, p = await open(lang, voices);
    await p.evaluate(() => showTab('reading'));

    // a passage, every paragraph in order, then the button is itself again
    let want = await p.evaluate(() => { const z = READING_PASSAGES[0]; openPassage(z.id); return z.paras.map(x => voiceForm(x.k)); });
    await p.locator('#pz-readaloud-btn').click();
    ok(n + 'the button turns into Stop', /Stop/.test(await p.locator('#pz-readaloud-btn').innerText()));
    await p.waitForFunction(() => /Read aloud/.test(document.getElementById('pz-readaloud-btn').textContent), null, { timeout: 15000 }).catch(() => {});
    ok(n + 'a passage is read from start to end, each part once', same(await p.said(), want), [await p.said(), want.length]);
    ok(n + 'then the button is itself again', /Read aloud/.test(await p.locator('#pz-readaloud-btn').innerText()));
    ok(n + 'no paragraph stays marked', await p.locator('.story-line-active').count() === 0);
    if (!voices) {     // kept on the phone: free the second time
      await p.clear(); await p.locator('#pz-readaloud-btn').click(); await p.waitForTimeout(300);
      ok(n + 'a second time asks the site for nothing', p.asked.length === 0, p.asked);
      await p.locator('#pz-readaloud-btn').click(); await p.waitForTimeout(100);
    }
    // stop, and leaving the screen
    await p.evaluate(() => openPassage(READING_PASSAGES[1].id)); await p.clear();
    await p.locator('#pz-readaloud-btn').click(); await p.waitForTimeout(30); await p.locator('#pz-readaloud-btn').click();
    ok(n + 'Stop stops it', await p.quiet() && /Read aloud/.test(await p.locator('#pz-readaloud-btn').innerText()), await p.said());
    await p.evaluate(() => openPassage(READING_PASSAGES[2].id)); await p.clear();
    await p.locator('#pz-readaloud-btn').click(); await p.waitForTimeout(30); await p.evaluate(() => showTab('home'));
    ok(n + 'leaving the screen stops it', await p.quiet() && await p.evaluate(() => pzReading === null), await p.said());

    // a story, with a skip on the way: no second reading beside the first
    await p.evaluate(() => showTab('reading')); await p.clear();
    want = await p.evaluate(() => { const s = STORIES[0]; openStory(s.id); return s.lines.map(l => voiceForm(l.k)); });
    await p.locator('#story-play-btn').click();
    await p.waitForFunction(() => !storyPlayer.playing, null, { timeout: 15000 }).catch(() => {});
    ok(n + 'a story is read line by line', same(await p.said(), want), [await p.said(), want]);
    await p.evaluate(() => openStory(STORIES[1].id)); await p.clear();
    await p.locator('#story-play-btn').click(); await p.waitForTimeout(20); await p.evaluate(() => { storySkip(1); }); await p.waitForFunction(() => !storyPlayer.playing, null, { timeout: 15000 }).catch(() => {});
    const said = await p.said(), lines = await p.evaluate(() => STORIES[1].lines.map(l => voiceForm(l.k)));
    ok(n + 'skipping a line reads the rest once', same(said.slice(-(lines.length - 1)), lines.slice(1)) && said.length <= lines.length, [said, lines]);

    // a long dialogue
    const long = await p.evaluate(() => Object.keys(LONGFORM_META).find(id => DIALOGUES.some(d => d.id === id)));
    if (long) {
      await p.evaluate(id => { showTab('reading'); lfCurrent = { id, from: 'reading', listId: 'reading-list', detailId: 'reading-detail', view: 'reader' }; lfState[id] = lfState[id] || { at: 0 }; }, long); await p.clear();
      want = await p.evaluate(id => DIALOGUES.find(d => d.id === id).lines.map(l => voiceForm(l.k)), long);
      const done = await p.evaluate(() => { const r = renderLongform; renderLongform = () => {}; return Promise.race([lfTogglePlay().then(() => true), new Promise(x => setTimeout(() => x(false), 20000))]).finally(() => { renderLongform = r; }); });
      ok(n + 'a long dialogue is read to the end', done && same(await p.said(), want), [done, (await p.said()).length, want.length]);
    }

    // role play: only the other person's lines
    await p.evaluate(() => { showTab('dialogues'); document.getElementById('dlg-role-box')?.remove(); const x = document.createElement('div'); x.id = 'dlg-role-box'; document.getElementById('screen-dialogues').appendChild(x); }); await p.clear();
    const role = await p.evaluate(async () => { const d = DIALOGUES.find(d => !LONGFORM_META[d.id] && new Set(d.lines.map(l => l.sp)).size > 1), me = d.lines[0].sp; const t = setInterval(() => dlgRoleContinue(), 30); await Promise.race([dlgRunRolePlay(d.id, me), new Promise(r => setTimeout(r, 15000))]); clearInterval(t); return [d.lines.filter(l => l.sp !== me).map(l => voiceForm(l.k)), document.getElementById('dlg-role-box').innerText]; });
    ok(n + 'role play reads the other lines', same([...new Set(await p.said())], [...new Set(role[0])]) && /complete/.test(role[1]), [await p.said(), role]);

    // listening
    await p.evaluate(() => showTab('reading')); await p.clear();
    want = await p.evaluate(() => { const l = LISTENING[0]; openListening(l.id); playListening(l.id); return l.script.map(x => voiceForm(x.k)); });
    await p.waitForFunction(() => /Finished/.test(document.getElementById('listening-status').textContent), null, { timeout: 15000 }).catch(() => {});
    ok(n + 'a listening exercise plays to the end', same([...new Set(await p.said())], [...new Set(want)]) && /Finished/.test(await p.locator('#listening-status').innerText()), [await p.said(), want]);
    await p.evaluate(() => { openListening(LISTENING[1].id); }); await p.clear(); await p.evaluate(() => playListening(LISTENING[1].id)); await p.waitForTimeout(20); await p.evaluate(() => stopListeningExercise());
    ok(n + 'and its Stop stops it', await p.quiet(), await p.said());

    // English
    await p.clear(); await p.evaluate(() => speakTextInLang('Good morning, my friend', 'en-US')); await p.waitForTimeout(200);
    ok(n + 'English is spoken', (await p.said()).some(x => /Good morning/.test(x)), await p.said());
    if (voices) ok(n + 'the free voice only: the site is not asked', p.asked.length === 0, p.asked);

    // something else takes the sound: a Listen button during a passage
    if (!voices) {
      await p.evaluate(() => { showTab('reading'); openPassage(READING_PASSAGES[3].id); }); await p.clear();
      await p.evaluate(() => { const P = HTMLMediaElement.prototype, o = P.play; P.play = function () { this.loop = true; return o.call(this); }; });     // clips that do not end by themselves
      await p.locator('#pz-readaloud-btn').click(); await p.waitForTimeout(400); await p.locator('#pz-line-2 .speak-btn').first().click(); await p.waitForTimeout(400);
      ok(n + 'a Listen button takes over', await p.evaluate(() => pzReading === null && !ttsAudio.paused) && /Read aloud/.test(await p.locator('#pz-readaloud-btn').innerText()));
      // no voice to be had: it stops and says so
      await p.evaluate(() => { ttsAudio.pause(); openPassage(READING_PASSAGES[4].id); appNoteAt = 0; }); p.answer = 402; await p.clear();
      await p.locator('#pz-readaloud-btn').click(); await p.waitForTimeout(500);
      ok(n + 'out of voice: stops and says so', /Read aloud/.test(await p.locator('#pz-readaloud-btn').innerText()) && await p.locator('.xp-toast', { hasText: "can't be reached" }).count() === 1 && p.asked.length === 1, p.asked);
    }
    ok(n + 'no page errors', !p.errs.length, p.errs);
    await p.context().close();
  }
  await b.close(); console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.log(e); process.exit(1); });
