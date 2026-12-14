// App shell: shared state and hash router.
import * as store from './store.js';
import { renderOnboarding } from './views/onboarding.js';
import { renderHome } from './views/home.js';
import { renderPractice } from './views/practice.js';
import { renderReview } from './views/review.js';
import { renderProgress } from './views/progress.js';
import { renderSettings } from './views/settings.js';

const main = document.getElementById('main');
let teardown = null;

const ctx = {
  profile: null,
  status: { realtime: false, engine: 'browser', models: null },
  sessions: [],
  pendingPractice: null,
  lastTranscript: null,
  async reloadSessions() { ctx.sessions = await store.listSessions(); },
  async reload() { ctx.profile = await store.getProfile(); await ctx.reloadSessions(); },
  persistProfile() { return store.saveProfile({ ...ctx.profile }); },
  startPractice(plan) {
    ctx.pendingPractice = plan;
    if (location.hash === '#/practice') route(); else location.hash = '#/practice';
  },
};

const TITLES = { welcome: 'Welcome', home: 'Practice', practice: 'Voice practice', review: 'Session review', progress: 'Progress', settings: 'Settings & privacy' };

async function route() {
  if (teardown) { try { teardown(); } catch (e) { console.error(e); } teardown = null; }
  let [name, arg] = location.hash.replace(/^#\/?/, '').split('/');
  if (!ctx.profile.onboarded && name !== 'welcome') { location.replace('#/welcome'); return; }
  if (!name) name = 'home';
  document.title = `${TITLES[name] || 'Clearspeak'} · Clearspeak`;
  document.querySelectorAll('[data-nav]').forEach((a) => {
    const active = a.dataset.nav === name || (name === 'review' && a.dataset.nav === 'progress');
    if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  document.getElementById('topbar').hidden = name === 'welcome';
  main.innerHTML = '';
  window.scrollTo(0, 0);
  try {
    switch (name) {
      case 'welcome': teardown = renderOnboarding(main, ctx); break;
      case 'home': renderHome(main, ctx); break;
      case 'practice': teardown = renderPractice(main, ctx); break;
      case 'review': await renderReview(main, ctx, arg); break;
      case 'progress': renderProgress(main, ctx); break;
      case 'settings': renderSettings(main, ctx); break;
      default: location.replace('#/home');
    }
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="card"><h1>Something went wrong</h1><p class="muted">${String(e.message || e).replace(/</g, '&lt;')}</p><a class="btn" href="#/home">Go home</a></div>`;
  }
}

async function boot() {
  try {
    const r = await fetch('/api/status');
    if (r.ok) ctx.status = await r.json();
  } catch { /* opened without the server: browser speech only */ }
  await ctx.reload();
  window.addEventListener('hashchange', route);
  route();
}

boot();
