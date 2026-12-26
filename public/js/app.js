// App shell: shared state and hash router.
import * as store from './store.js';
import { renderOnboarding } from './views/onboarding.js';
import { renderHome } from './views/home.js';
import { renderInterviewSetup } from './views/interview-setup.js';
import { renderInterviewLive } from './views/interview-live.js';
import { renderInterviewReport } from './views/interview-report.js';
import { renderQuestions } from './views/questions.js';
import { renderPractice } from './views/practice.js';
import { renderReview } from './views/review.js';
import { renderProgress } from './views/progress.js';
import { renderSettings } from './views/settings.js';
import { renderCoding } from './views/coding.js';
import { renderCodingReport } from './views/coding-report.js';

const main = document.getElementById('main');
let teardown = null;
let routeSeq = 0;
let current = '';
let statusReady = null;     // resolves once we know which AI is available, null afterwards
// These pages decide what to do from the AI that is available. The others can be shown before we know.
const NEEDS_STATUS = new Set(['interview', 'live', 'report', 'practice', 'settings', 'code-report']);

const decode = (part) => { try { return decodeURIComponent(part); } catch { return part; } };
const go = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };

const ctx = {
  profile: null,
  status: { realtime: false, engine: 'browser', models: null, ai: null },
  sessions: [],
  pendingPractice: null,
  pendingInterview: null,  // { setup, questions, drill, retry }
  lastTranscript: null,
  lastInterview: null,     // the full last interview, kept in memory even if transcripts aren't stored
  lastCoding: null,        // the same for the last coding round
  reviews: null,           // coaching notes still being written: { sessionId, queue, rename }
  async reloadStatus() {
    try {
      const r = await fetch('/api/status');
      if (r.ok) ctx.status = await r.json();
    } catch { /* server not reachable: browser speech and the built-in coach still work */ }
  },
  async reloadSessions() { ctx.sessions = await store.listSessions(); },
  async reload() { ctx.profile = await store.getProfile(); await ctx.reloadSessions(); },
  persistProfile() { return store.saveProfile({ ...ctx.profile }); },
  startPractice(plan) { ctx.pendingPractice = plan; go('#/practice'); },
  startInterview(plan) { ctx.pendingInterview = plan; go('#/live'); },
};

const TITLES = {
  welcome: 'Welcome', home: 'Home', interview: 'Set up an interview', live: 'Interview', report: 'Interview report',
  questions: 'Question bank', coding: 'Coding round', 'code-report': 'Coding report', practice: 'Voice practice', review: 'Session review', progress: 'Progress', settings: 'Settings and privacy',
};
const SECTION = { interview: 'home', live: 'home', practice: 'home', review: 'progress', report: 'progress', 'code-report': 'progress' };

async function route() {
  const seq = ++routeSeq;
  if (teardown) { try { teardown(); } catch (e) { console.error(e); } teardown = null; }
  let [name, arg, arg2] = location.hash.replace(/^#\/?/, '').split('/').map(decode);
  if (!ctx.profile.onboarded && name !== 'welcome') { location.replace('#/welcome'); return; }
  if (!name) name = 'home';
  document.title = `${TITLES[name] || 'Clearspeak'} · Clearspeak`;
  document.querySelectorAll('[data-nav]').forEach((a) => {
    if (a.dataset.nav === (SECTION[name] || name)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  document.getElementById('topbar').hidden = name === 'welcome';
  main.innerHTML = '';
  window.scrollTo(0, 0);
  current = name;
  // Notes on an earlier interview pause while the user is speaking again, and carry on afterwards.
  if (name === 'live' || name === 'practice' || name === 'coding') ctx.reviews?.queue.hold(); else ctx.reviews?.queue.resume();
  if (statusReady && NEEDS_STATUS.has(name)) {
    main.innerHTML = '<p class="muted" role="status">Getting ready…</p>';
    await statusReady;
    if (seq !== routeSeq) return;
    main.innerHTML = '';
  }
  try {
    let off;
    switch (name) {
      case 'welcome': off = renderOnboarding(main, ctx); break;
      case 'home': renderHome(main, ctx); break;
      case 'interview': renderInterviewSetup(main, ctx); break;
      case 'live': off = renderInterviewLive(main, ctx); break;
      case 'report': off = await renderInterviewReport(main, ctx, arg, arg2); break;
      case 'questions': renderQuestions(main, ctx); break;
      case 'coding': off = renderCoding(main, ctx); break;
      case 'code-report': off = await renderCodingReport(main, ctx, arg); break;
      case 'practice': off = renderPractice(main, ctx); break;
      case 'review': await renderReview(main, ctx, arg); break;
      case 'progress': renderProgress(main, ctx); break;
      case 'settings': renderSettings(main, ctx); break;
      default: location.replace('#/home');
    }
    if (seq === routeSeq) teardown = off || null; else off?.(); // the user moved on while this view was loading
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="card"><h1>Something went wrong</h1><p class="muted">${String(e.message || e).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p><a class="btn" href="#/home">Go home</a></div>`;
  }
}

async function boot() {
  // Finding the AI on a busy computer can take a few seconds, so the first page doesn't wait for it.
  statusReady = ctx.reloadStatus().then(() => { statusReady = null; });
  try { await ctx.reload(); } catch (e) {
    // Private windows in some browsers block storage. The app still works, but nothing is kept.
    console.error(e);
    ctx.profile ||= { ...store.DEFAULT_PROFILE };
  }
  await Promise.race([statusReady, new Promise((r) => setTimeout(r, 400))]);
  window.addEventListener('hashchange', route);
  route();
  if (statusReady) {
    await statusReady;
    if (current === 'home' && !main.contains(document.activeElement)) route(); // now it can say which AI is in use
  }
}

boot();
