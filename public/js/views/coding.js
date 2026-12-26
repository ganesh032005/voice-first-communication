// The live coding round, like the coding part of an AI screening interview: explain your approach out loud,
// write the code while thinking aloud, run the examples, submit against hidden tests, then state the complexity.
import { PROBLEMS, LANGUAGES, LEVELS, testsOf, starterCode, callText, pickProblems } from '../coding/problems.js';
import { checkResults, scoreItem, buildCodingReport, codingWithoutWords, explanationScore, showValue } from '../coding/grade.js';
import { CodeRunner } from '../coding/runner.js';
import { Dictation, Speaker } from '../coding/voice.js';
import { INTERVIEWER } from '../interview/flow.js';
import { speechLangOf } from '../scenarios.js';
import { saveSession } from '../store.js';
import { esc, fmtClock, uid, confirmDialog, toast } from '../util.js';
import { ICONS } from '../icons.js';

export const DEFAULT_CODING = { language: 'python', level: 'easy', count: 1 };
export const codingSetupOf = (profile) => ({ ...DEFAULT_CODING, ...(profile.coding || {}) });
const COUNTS = [{ id: 1, label: 'One problem' }, { id: 2, label: 'Two problems' }];
const STEPS = [['explain', 'Explain'], ['code', 'Code'], ['complexity', 'Complexity']];

const seenProblems = (sessions) => sessions.filter((s) => s.kind === 'coding').flatMap((s) => s.items.map((i) => i.problemId));

export function renderCoding(main, ctx) {
  const off = [];
  const teardown = () => { off.splice(0).reverse().forEach((f) => { try { f(); } catch (e) { console.error(e); } }); };
  setup();
  return teardown;

  // ---------- Setup ----------
  function setup() {
    const s = codingSetupOf(ctx.profile);
    const radios = (name, options, value, label) => `<div class="chips" role="radiogroup" aria-label="${label}">${options.map((o) => `<button type="button" class="chip" role="radio" data-${name}="${o.id}" aria-checked="${String(o.id) === String(value)}">${o.html || esc(o.label)}</button>`).join('')}</div>`;
    const minutes = () => LEVELS[s.level].minutes * s.count;
    main.innerHTML = `
      <form class="narrow" data-form novalidate>
        <div><h1 tabindex="-1">Coding round</h1>
          <p class="lead" style="margin:0">Solve a problem the way screening interviews ask for it: explain your approach out loud, code while you think aloud, then state the complexity. ${INTERVIEWER} listens, and hidden tests check your code.</p></div>
        <section class="card stack" aria-label="Round settings">
          <div><h2 class="label">Language</h2>${radios('language', Object.entries(LANGUAGES).map(([id, l]) => ({ id, label: l.label })), s.language, 'Language')}</div>
          <div><h2 class="label">Difficulty</h2>${radios('level', Object.entries(LEVELS).map(([id, l]) => ({ id, html: `${esc(l.label)} <span class="sub">${l.minutes} min each</span>` })), s.level, 'Difficulty')}</div>
          <div><h2 class="label">Length</h2>${radios('count', COUNTS, s.count, 'Number of problems')}</div>
          <p class="small muted" data-summary style="margin:0"></p>
        </section>
        <section class="card flat">
          <h2 class="label">How it works</h2>
          <ol class="steps-list">
            <li><strong>Explain.</strong> Read the problem, then say how you would solve it before you type anything.</li>
            <li><strong>Code.</strong> Think aloud while you write. <b>Run</b> checks the examples; <b>Submit</b> adds hidden tests.</li>
            <li><strong>Complexity.</strong> Say the time and space complexity of your solution, and why.</li>
          </ol>
          <p class="small muted" style="margin:12px 0 0">Your code runs inside this browser and is never sent anywhere. What you say is turned into text by your browser's speech recognition. There are ${PROBLEMS.length} problems in the bank.</p>
        </section>
        <div class="row between">
          <a class="btn ghost" href="#/home">Back</a>
          <button class="btn primary large">${ICONS.mic}<span>Start coding round</span></button>
        </div>
      </form>`;
    main.querySelector('h1').focus();
    const form = main.querySelector('[data-form]');
    const summary = () => { form.querySelector('[data-summary]').textContent = `${s.count === 1 ? 'One' : 'Two'} ${LEVELS[s.level].label.toLowerCase()} problem${s.count === 1 ? '' : 's'} in ${LANGUAGES[s.language].label}, up to ${minutes()} minutes.${s.language === 'python' ? ' Python loads once, which takes a few seconds.' : ''}`; };
    for (const name of ['language', 'level', 'count']) {
      form.querySelectorAll(`[data-${name}]`).forEach((b, i, all) => {
        b.addEventListener('click', () => { s[name] = name === 'count' ? Number(b.dataset[name]) : b.dataset[name]; all.forEach((x) => x.setAttribute('aria-checked', String(x === b))); summary(); });
        b.addEventListener('keydown', (e) => {
          const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
          if (!step) return;
          e.preventDefault();
          const next = all[(i + step + all.length) % all.length];
          next.focus(); next.click();
        });
      });
    }
    summary();
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      ctx.profile.coding = { ...s };
      await ctx.persistProfile();
      live(s, pickProblems({ level: s.level, count: s.count, seen: seenProblems(ctx.sessions) }));
    });
  }

  // ---------- Live ----------
  function live(setup, problems) {
    const { language } = setup;
    const profile = ctx.profile;
    const runner = new CodeRunner();
    const dictation = new Dictation({ lang: speechLangOf(profile), local: profile.localSpeech });
    const speaker = new Speaker({ accent: profile.accent, rate: profile.speed, browserVoice: profile.browserVoice });
    const startedAt = Date.now();
    const items = [];
    let index = -1, phase = 'explain', item = null, problem = null, timerId = 0, busy = false, typing = !dictation.supported, muted = false, ended = false;

    off.push(() => { ended = true; clearInterval(timerId); dictation.stop(); speaker.cancel(); runner.dispose(); document.body.classList.remove('focus-mode'); });
    const leaving = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', leaving);
    off.push(() => window.removeEventListener('beforeunload', leaving));
    if (language === 'python') runner.warm('python');

    document.body.classList.add('focus-mode');
    main.innerHTML = `
      <section class="coderound" aria-label="Coding round">
        <div class="practice-head">
          <div class="qprogress" data-progress></div>
          <ol class="phase-steps" data-steps aria-label="Steps">${STEPS.map(([id, label], i) => `<li data-step="${id}"><span>${i + 1}</span>${label}</li>`).join('')}</ol>
          <div class="row">
            <div class="timer" data-timer role="timer" aria-label="Time left for this problem">0:00</div>
            <button class="btn small danger" data-end>${ICONS.end}<span>End</span></button>
          </div>
        </div>
        <div class="code-cols">
          <div class="code-left">
            <article class="card problem" data-problem aria-live="polite"></article>
            <section class="card interviewer" aria-label="${INTERVIEWER}, the interviewer">
              <div class="row between"><strong class="who-name">${INTERVIEWER}</strong><span class="small muted" data-listen></span></div>
              <p class="say" data-say></p>
              <div class="heard" data-heard-box><span class="small muted">You</span><p data-heard aria-live="off"></p></div>
              <label class="sr-only" for="typed-talk">Type what you would say</label>
              <textarea id="typed-talk" class="typed-talk" rows="3" data-typed hidden></textarea>
              <div class="row">
                <button class="btn primary" data-next></button>
                <button class="btn small" data-mute aria-pressed="false" title="M">${ICONS.mic}<span>Mute</span></button>
                <button class="btn small" data-type aria-pressed="false">${ICONS.kb}<span>Type</span></button>
                <button class="btn small ghost" data-repeat>${ICONS.repeat}<span>Repeat</span></button>
              </div>
              <p class="small notice wide" data-notice hidden></p>
            </section>
          </div>
          <div class="code-right">
            <div class="editor-bar">
              <span class="pill">${esc(LANGUAGES[language].label)}</span>
              <span class="small muted" data-editor-hint></span>
              <span class="grow"></span>
              <button class="btn small ghost" data-reset>Reset</button>
              <button class="btn small" data-run title="Ctrl+Enter">Run examples</button>
              <button class="btn small primary" data-submit title="Ctrl+Shift+Enter">Submit</button>
            </div>
            <div class="editor" data-editor>
              <pre class="gutter" aria-hidden="true" data-gutter></pre>
              <textarea spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="Code editor. Press Escape, then Tab, to leave it." data-code wrap="off"></textarea>
              <div class="editor-lock" data-lock><p><strong>Explain your approach first.</strong><br>Talk ${INTERVIEWER} through how you'd solve it, then press <b>Start coding</b>.</p></div>
            </div>
            <section class="output" aria-label="Results" data-output aria-live="polite"><p class="small muted">Run your code to see results here.</p></section>
          </div>
        </div>
      </section>`;

    const $ = (sel) => main.querySelector(sel);
    const code = $('[data-code]'), gutter = $('[data-gutter]'), typed = $('[data-typed]');
    const indentUnit = language === 'python' ? '    ' : '  ';

    // ---------- Speech ----------
    dictation.on('text', (t) => { $('[data-heard]').textContent = t || '…'; });
    dictation.on('lost', (msg) => { notice(msg); setTyping(true); });
    function say(text) {
      $('[data-say]').textContent = text;
      if (muted || !speaker.supported) return Promise.resolve();
      dictation.hold(true);
      $('[data-listen]').textContent = `${INTERVIEWER} is speaking`;
      return speaker.say(text).then(() => { if (!ended) { dictation.hold(false); listenLabel(); } });
    }
    function listenLabel() {
      $('[data-listen]').textContent = typing ? 'Typing' : muted ? 'Microphone muted' : dictation.active ? 'Listening' : '';
    }
    function notice(msg) { const n = $('[data-notice]'); n.textContent = msg; n.hidden = !msg; }
    function setTyping(on) {
      typing = on;
      typed.hidden = !on;
      $('[data-type]').setAttribute('aria-pressed', String(on));
      typed.placeholder = phase === 'complexity' ? 'For example: O(n) time, O(1) space, because…' : phase === 'code' ? 'Optional: notes on what you are doing' : 'Type how you would solve it';
      listenLabel();
    }
    // Everything said (and typed) for the current step, then a fresh start for the next one.
    function takeTalk() {
      const t = [dictation.take(), typed.value.trim()].filter(Boolean).join(' ');
      typed.value = '';
      return t;
    }

    // ---------- Editor ----------
    const lines = () => code.value.split('\n').length;
    const paintGutter = () => { gutter.textContent = Array.from({ length: lines() }, (_, i) => i + 1).join('\n'); gutter.scrollTop = code.scrollTop; };
    code.addEventListener('input', () => { paintGutter(); if (item) item.code = code.value; });
    code.addEventListener('scroll', () => { gutter.scrollTop = code.scrollTop; });
    let escaped = false;
    code.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { escaped = true; return; }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); (e.shiftKey ? submit : run)(); return; }
      if (code.readOnly) return;
      const { selectionStart: a, selectionEnd: b, value: v } = code;
      const lineStart = v.lastIndexOf('\n', a - 1) + 1;
      if (e.key === 'Tab' && !escaped) {
        e.preventDefault();
        if (e.shiftKey) {
          const cut = v.slice(lineStart).match(new RegExp(`^ {1,${indentUnit.length}}`))?.[0].length || 0;
          if (cut) edit(lineStart, lineStart + cut, '', Math.max(lineStart, a - cut));
        } else edit(a, b, indentUnit);
        return;
      }
      escaped = false;
      if (e.key === 'Enter' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        const line = v.slice(lineStart, a);
        let indent = line.match(/^\s*/)[0];
        if (/[:{[(]\s*$/.test(line)) indent += indentUnit;
        edit(a, b, `\n${indent}`);
      }
      if (e.key === '}' && /^\s+$/.test(v.slice(lineStart, a)) && v.slice(lineStart, a).length >= indentUnit.length) {
        e.preventDefault();
        edit(a - indentUnit.length, b, '}');
      }
    });
    // Keeps the browser's undo history, where it can.
    function edit(from, to, text, caret) {
      code.setSelectionRange(from, to);
      if (!document.execCommand?.('insertText', false, text)) code.setRangeText(text, from, to, 'end');
      if (caret != null) code.setSelectionRange(caret, caret);
      code.dispatchEvent(new Event('input'));
    }

    // ---------- Problems ----------
    function nextProblem() {
      index++;
      if (index >= problems.length) { finish(); return; }
      problem = problems[index];
      item = {
        problemId: problem.id, title: problem.title, level: problem.level, code: starterCode(problem, language), results: [], exampleCount: problem.examples.length,
        explanation: '', thinkAloud: '', complexityAnswer: '', hintUsed: false, submissions: 0, runs: 0, seconds: 0, limitSeconds: LEVELS[problem.level].minutes * 60,
      };
      items.push(item);
      code.value = item.code;
      paintGutter();
      showProblem();
      $('[data-output]').innerHTML = '<p class="small muted">Run your code to see results here.</p>';
      setPhase('explain');
      if (!typing) dictation.start();
      listenLabel();
      const opener = index === 0
        ? `Hi${profile.name ? ` ${profile.name}` : ''}, I'm ${INTERVIEWER}. Let's do a coding problem. ${problem.spoken} Before you write any code, talk me through how you would solve it.`
        : `Thanks. Here's the next one. ${problem.spoken} Again, tell me your approach first.`;
      say(opener);
      clearInterval(timerId);
      let last = Date.now();
      timerId = setInterval(() => { const now = Date.now(); if (phase !== 'complexity') item.seconds += (now - last) / 1000; last = now; tick(); }, 250);
      tick();
    }

    function showProblem() {
      const ex = problem.examples.map(([args, out]) => `<pre class="example"><code>${esc(callText(problem, language, args))}</code>\n<span class="muted">→</span> <code>${esc(showValue(out, language))}</code></pre>`).join('');
      $('[data-problem]').innerHTML = `
        <div class="row between"><h2 style="margin:0">${esc(problem.title)}</h2><span class="pill">${esc(LEVELS[problem.level].label)} · ${esc(problem.topic)}</span></div>
        <p>${esc(problem.statement)}</p>
        <h3 class="label">Examples</h3>${ex}
        <p class="small muted" style="margin:8px 0 0">Write a function called <code>${esc(problem.fn[language])}</code>. ${problem.unordered ? 'The order of the result doesn\'t matter.' : ''}</p>
        <details class="hint" data-hint-box><summary class="small">Stuck? Show a hint <span class="muted">(costs 10 points)</span></summary><p class="small" data-hint-text></p></details>`;
      const box = $('[data-hint-box]');
      box.addEventListener('toggle', () => { if (box.open && !item.hintUsed) { item.hintUsed = true; box.querySelector('[data-hint-text]').textContent = problem.hint; } });
      $('[data-progress]').innerHTML = `<strong>Problem ${index + 1} of ${problems.length}</strong><span class="small muted">${esc(LANGUAGES[language].label)}</span>`;
    }

    function setPhase(p) {
      phase = p;
      main.querySelectorAll('[data-step]').forEach((li) => {
        const i = STEPS.findIndex(([id]) => id === li.dataset.step), now = STEPS.findIndex(([id]) => id === p);
        li.className = i < now ? 'past' : i === now ? 'now' : '';
        if (i === now) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
      });
      const locked = p === 'explain';
      code.readOnly = p !== 'code';
      $('[data-lock]').hidden = !locked;
      $('[data-editor]').classList.toggle('locked', p !== 'code');
      for (const b of ['[data-run]', '[data-submit]', '[data-reset]']) $(b).disabled = p !== 'code' || busy;
      $('[data-next]').textContent = { explain: 'Start coding', code: 'Submit', complexity: index + 1 < problems.length ? 'Next problem' : 'Finish round' }[p];
      $('[data-next]').hidden = p === 'code';
      $('[data-editor-hint]').textContent = p === 'code' ? 'Think aloud as you code' : '';
      setTyping(typing);
    }

    function tick() {
      if (!item) return;
      const left = Math.max(0, item.limitSeconds - item.seconds);
      const t = $('[data-timer]');
      t.textContent = fmtClock(Math.ceil(left));
      t.classList.toggle('low', left < 120);
      if (left <= 0 && phase !== 'complexity' && !busy) timeUp();
    }

    async function timeUp() {
      say('That\'s time for this problem. I\'ll run your code against all the tests.');
      if (phase === 'explain') item.explanation = takeTalk();
      await submit({ final: true });
    }

    // ---------- Running ----------
    async function execute(all) {
      const tests = testsOf(problem, all);
      busy = true;
      setPhase(phase);
      const out = $('[data-output]');
      out.innerHTML = `<p class="small muted" role="status">${language === 'python' && !runner.ready.has('python') ? 'Starting Python, one moment…' : 'Running…'}</p>`;
      const started = Date.now();
      if (language === 'python') {
        const slow = setTimeout(() => { if (busy) out.innerHTML = '<p class="small muted" role="status">Starting Python. The first time takes a few seconds…</p>'; }, 600);
        await runner.warm('python');
        clearTimeout(slow);
      }
      const run = await runner.run({ language, code: code.value, fn: problem.fn[language], tests: tests.map((t) => t.args) });
      busy = false;
      if (ended) return null;
      const results = checkResults(problem, tests, run);
      showResults(tests, results, run, all, Date.now() - started);
      setPhase(phase);
      return results;
    }

    async function run() {
      if (phase !== 'code' || busy) return;
      item.runs++;
      await execute(false);
    }

    async function submit({ final = false } = {}) {
      if (busy || (phase !== 'code' && !final)) return;
      item.submissions++;
      const results = await execute(true);
      if (!results) return;
      item.results = results.map((r) => ({ pass: r.pass, ...(r.error ? { error: r.error.slice(0, 300) } : {}), ...(r.got !== undefined ? { got: clipValue(r.got) } : {}) }));
      item.code = code.value;
      const passed = results.filter((r) => r.pass).length;
      if (passed === results.length || final) { toComplexity(passed, results.length); return; }
      const out = $('[data-output]');
      out.insertAdjacentHTML('afterbegin', `<div class="submit-choice row between"><span><strong>${passed} of ${results.length} tests passed.</strong> You can fix it and submit again, or move on.</span><span class="row"><button class="btn small" data-fix>Keep working</button><button class="btn small primary" data-move>Move on</button></span></div>`);
      out.querySelector('[data-fix]').addEventListener('click', () => { out.querySelector('.submit-choice').remove(); code.focus(); });
      out.querySelector('[data-move]').addEventListener('click', () => toComplexity(passed, results.length));
    }

    function toComplexity(passed, total) {
      item.thinkAloud = [item.thinkAloud, takeTalk()].filter(Boolean).join(' ');
      setPhase('complexity');
      const lead = passed === total ? 'Nice, every test passes.' : passed ? `${passed} of ${total} tests pass.` : 'The tests aren\'t passing yet, and that\'s okay.';
      say(`${lead} Now, what is the time and space complexity of your solution, and why?`);
      $('[data-next]').focus();
    }

    function showResults(tests, results, run, all, ms) {
      const passed = results.filter((r) => r.pass).length;
      const hiddenFrom = problem.examples.length;
      const rows = results.map((r, i) => {
        const hidden = i >= hiddenFrom;
        const name = hidden ? `Hidden test ${i - hiddenFrom + 1}` : `Example ${i + 1}`;
        const detail = hidden
          ? (r.error ? `<div class="small bad">${esc(firstLine(r.error))}</div>` : '')
          : `<div class="small"><code>${esc(callText(problem, language, tests[i].args))}</code></div>
             <div class="small">Expected <code>${esc(showValue(tests[i].expected, language))}</code>${r.error ? '' : `, got <code>${esc(showValue(r.got, language))}</code>`}</div>
             ${r.error ? `<pre class="small bad err">${esc(r.error)}</pre>` : ''}`;
        return `<li class="${r.pass ? 'pass' : 'fail'}"><span class="mark" aria-hidden="true">${r.pass ? '✓' : '✗'}</span><div><strong>${name}</strong> <span class="sr-only">${r.pass ? 'passed' : 'failed'}</span>${detail}</div></li>`;
      }).join('');
      const logs = run.logs?.length ? `<details class="logs"${run.logs.length && passed < results.length ? ' open' : ''}><summary class="small">Printed output (${run.logs.length} line${run.logs.length === 1 ? '' : 's'})</summary><pre>${esc(run.logs.join('\n'))}</pre></details>` : '';
      const head = run.fatal ? `<p class="bad"><strong>Your code didn't run.</strong></p><pre class="small bad err">${esc(run.fatal)}</pre>`
        : run.timedOut ? '<p class="bad"><strong>Time limit exceeded.</strong> The code ran for more than 6 seconds. Look for a loop that never ends.</p>'
        : run.error ? `<p class="bad"><strong>${esc(run.error)}</strong></p>`
        : `<p><strong>${passed} of ${results.length} ${all ? 'tests' : 'examples'} passed</strong> <span class="small muted">in ${(ms / 1000).toFixed(1)} s</span></p>`;
      $('[data-output]').innerHTML = `${head}${run.fatal || run.timedOut || run.error ? '' : `<ul class="tests">${rows}</ul>`}${logs}`;
    }

    // ---------- Controls ----------
    $('[data-next]').addEventListener('click', async () => {
      if (phase === 'explain') {
        item.explanation = takeTalk();
        setPhase('code');
        code.focus();
        code.setSelectionRange(code.value.length, code.value.length);
        const e = explanationScore(problem, item.explanation);
        const edges = e.miss.includes('edge cases');
        say(e.words < 6 ? 'Okay. Go ahead and code it, and talk me through what you\'re doing as you go.'
          : e.hit.length >= (problem.need || 2) ? `That sounds like a solid plan. Go ahead${edges ? ', and keep edge cases in mind, like an empty input' : ''}. Think aloud as you code.`
          : `Okay, let's see it in code. Keep talking me through your thinking as you go${edges ? ', and think about edge cases' : ''}.`);
      } else if (phase === 'complexity') {
        item.complexityAnswer = takeTalk();
        nextProblem();
      }
    });
    $('[data-run]').addEventListener('click', run);
    $('[data-submit]').addEventListener('click', () => submit());
    $('[data-reset]').addEventListener('click', async () => {
      if (!await confirmDialog({ title: 'Start this problem\'s code again?', body: 'Your code for this problem goes back to the starting template.', confirm: 'Reset' })) return;
      code.value = starterCode(problem, language);
      code.dispatchEvent(new Event('input'));
    });
    $('[data-mute]').addEventListener('click', (e) => {
      muted = !muted;
      e.currentTarget.setAttribute('aria-pressed', String(muted));
      e.currentTarget.querySelector('span').textContent = muted ? 'Unmute' : 'Mute';
      if (muted) { dictation.hold(true); speaker.cancel(); } else dictation.hold(false);
      listenLabel();
    });
    $('[data-type]').addEventListener('click', () => { setTyping(!typing); if (typing) typed.focus(); });
    $('[data-repeat]').addEventListener('click', () => say($('[data-say]').textContent));
    $('[data-end]').addEventListener('click', async () => {
      if (!await confirmDialog({ title: 'End the coding round?', body: 'Problems you started are scored as they are now. Problems you haven\'t reached are left out.', confirm: 'End round', danger: false })) return;
      if (phase === 'explain') {
        item.explanation = takeTalk();
        // A problem that was only read, not answered, is left out. One that was explained is tested as it stands.
        if (!item.explanation) items.pop(); else await submit({ final: true });
      } else if (phase === 'code') { if (item.submissions) item.thinkAloud = [item.thinkAloud, takeTalk()].filter(Boolean).join(' '); else await submit({ final: true }); }
      else item.complexityAnswer = takeTalk();
      finish();
    });
    const keys = (e) => {
      if (e.target === code || e.target === typed || e.target.closest?.('dialog')) return;
      if (e.key === 'm' || e.key === 'M') $('[data-mute]').click();
    };
    document.addEventListener('keydown', keys);
    off.push(() => document.removeEventListener('keydown', keys));

    window.clearspeak = { say: (t) => { typed.value = [typed.value, t].filter(Boolean).join(' '); }, code: (t) => { code.value = t; code.dispatchEvent(new Event('input')); }, next: () => $('[data-next]').click(), run, submit };
    off.push(() => { delete window.clearspeak; });

    nextProblem();

    // ---------- Saving ----------
    async function finish() {
      if (ended) return;
      ended = true;
      clearInterval(timerId);
      dictation.stop();
      speaker.cancel();
      window.removeEventListener('beforeunload', leaving);
      if (!items.length) { toast('Nothing to score yet, so the round wasn\'t saved.'); location.hash = '#/home'; return; }
      for (const it of items) it.score = scoreItem(problems.find((p) => p.id === it.problemId), it);
      const session = {
        id: uid(), kind: 'coding', startedAt, endedAt: Date.now(), durationSeconds: Math.round(items.reduce((n, it) => n + it.seconds, 0)),
        scenarioTitle: `${LANGUAGES[language].label} coding round`, language, level: setup.level, items: items.map((it) => ({ ...it, seconds: Math.round(it.seconds) })),
      };
      session.report = buildCodingReport(session.items);
      ctx.lastCoding = session;
      await saveSession(profile.saveTranscripts ? session : codingWithoutWords(session));
      await ctx.reloadSessions();
      location.hash = `#/code-report/${session.id}`;
    }
  }
}

const firstLine = (s) => String(s).split('\n').filter(Boolean).pop() || '';
// Keeps saved results small: a wrong answer can be a huge array.
function clipValue(v) {
  const text = JSON.stringify(v);
  return text && text.length > 400 ? `${text.slice(0, 400)}…` : v;
}
