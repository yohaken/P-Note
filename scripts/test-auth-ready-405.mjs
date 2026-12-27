/**
 * Build 405 — Google sign-in readiness. PIN cloud fallback remains enabled.
 * Local static server + mocked Firebase only. Chromium + WebKit,
 * 390x844 and 430x932, light and dark.
 *
 *   node scripts/test-auth-ready-405.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, '.tmp-artifacts/auth-tests-405');
fs.mkdirSync(OUT, { recursive: true });
process.env.PNOTE_SHOTS_DIR = '.tmp-artifacts/auth-tests-405';
const F = await import('./muscle-376-fixture.mjs');

const results = {};
let group = 'static';
function check(cond, msg, detail = '') {
  results[group] ||= { pass: 0, fail: 0 };
  if (cond) {
    results[group].pass += 1;
    console.log(`ok: [${group}] ${msg}`);
  } else {
    results[group].fail += 1;
    console.log(`FAIL: [${group}] ${msg}${detail !== '' ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`);
  }
}

const FAKE_TOKEN = 'mock-token-405-never-display';
const TEST_PIN = '135790';
const GOOGLE = {
  uid: 'FQh2utGcJNTn8nTDQRmszEEtk503',
  email: 'yohaken@gmail.com',
  emailVerified: true,
  isAnonymous: false,
  providerId: 'google.com',
  providerData: [{ providerId: 'google.com', email: 'yohaken@gmail.com' }],
  accessToken: FAKE_TOKEN,
};
const PIN_USER = {
  uid: 'pnote-owner', email: '', emailVerified: false, isAnonymous: false,
  providerData: [], accessToken: FAKE_TOKEN,
};
const OTHER = {
  uid: 'other-user-405',
  email: 'a.very.long.account.name.for.mobile.testing@gmail.com',
  emailVerified: true,
  isAnonymous: false,
  providerId: 'google.com',
  providerData: [{ providerId: 'google.com', email: 'a.very.long.account.name.for.mobile.testing@gmail.com' }],
};

const FIREBASE_MOCK = `
export const auth = {
  get currentUser() { return window.__auth405.user; },
  set currentUser(v) { window.__auth405.user = v; },
};
export async function initFirebase() { return { auth, db: {} }; }
export function getDb() { return {}; }
export function isAuthStateSettled() { return true; }
`;

const AUTH_SDK_MOCK = `
const s = () => window.__auth405;
function setUser(u) { s().user = u; s().listeners.slice().forEach((fn) => fn(u)); }
export class GoogleAuthProvider { setCustomParameters(p) { this.params = p; } }
export async function getRedirectResult() { return null; }
export function onAuthStateChanged(_a, fn) {
  s().listeners.push(fn);
  Promise.resolve().then(() => fn(s().user));
  return () => { s().listeners = s().listeners.filter((x) => x !== fn); };
}
export async function signInWithCustomToken() { setUser(s().pinUser); return { user: s().user }; }
export function signInWithPopup() {
  s().calls.push({ kind: 'popup', active: navigator.userActivation ? navigator.userActivation.isActive : true });
  if (s().popupError) {
    const err = new Error('mock popup failure');
    err.code = s().popupError;
    return Promise.reject(err);
  }
  setUser(s().googleUser);
  return Promise.resolve({ user: s().user });
}
export async function signInWithRedirect() { s().calls.push({ kind: 'redirect' }); }
export async function signOut() { setUser(null); }
`;

const FIRESTORE_MOCK = `
const blocked = () => { window.__auth405.realDb += 1; throw new Error('real_firestore_blocked_in_test'); };
export const doc = blocked, getDoc = blocked, setDoc = blocked, onSnapshot = blocked,
  runTransaction = blocked, serverTimestamp = blocked;
export async function waitForPendingWrites() {}
`;

let baseUrl = '';
const forbidden = [];

async function openApp(browser, { width, height, scheme, mode = 'locked', accounts = [] }) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'th-TH',
    colorScheme: scheme,
    timezoneId: 'Asia/Bangkok',
    serviceWorkers: 'block',
  });
  await F.installSyncHook(context, F.exampleLocalData());
  await context.addInitScript((d) => {
    const h = window.__PNOTE_SYNC_TEST__;
    h.skipAuth = false;
    const s = {
      user: d.mode === 'google' ? d.google : d.mode === 'pin' ? d.pin : null,
      googleUser: d.google,
      pinUser: d.pin,
      listeners: [],
      calls: [],
      popupError: '',
      standalone: '',
      realDb: 0,
    };
    s.setUser = (u) => { s.user = u; s.listeners.slice().forEach((fn) => fn(u)); };
    window.__auth405 = s;
    h.getUser = () => s.user;
    h.verifyPin = async (v) => String(v) === d.testPin;
    h.exchangePinForSession = async () => { s.user = d.pin; return d.pin; };

    const originalMatch = window.matchMedia.bind(window);
    window.matchMedia = (q) => {
      if (q === '(display-mode: standalone)') {
        return { matches: s.standalone === 'display', media: q, onchange: null,
          addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {},
          dispatchEvent() { return false; } };
      }
      return originalMatch(q);
    };
    Object.defineProperty(navigator, 'standalone', {
      configurable: true,
      get: () => s.standalone === 'ios',
    });

    localStorage.setItem('pnote_accounts', JSON.stringify(d.accounts));
    sessionStorage.removeItem('pnote_google_redirect');
    if (d.mode === 'locked') {
      localStorage.removeItem('pnote_gate');
      localStorage.removeItem('pnote_auth_provider');
    } else {
      localStorage.setItem('pnote_gate', 'v2:ok');
      localStorage.setItem('pnote_auth_provider', d.mode === 'pin' ? 'pin' : 'google');
    }
  }, { mode, accounts, google: GOOGLE, pin: PIN_USER, testPin: TEST_PIN });

  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()} ${msg.location()?.url || ''}`);
  });
  await page.route('**/*', async (route) => {
    const req = route.request();
    const u = req.url();
    const url = new URL(u);
    const js = (body) => route.fulfill({
      status: 200, contentType: 'text/javascript; charset=utf-8',
      headers: { 'Access-Control-Allow-Origin': '*' }, body,
    });
    if (url.pathname.includes('/api/auth/pin') || /firestore\.googleapis|firebasestorage|storage\.googleapis|identitytoolkit|securetoken/.test(url.hostname)) {
      forbidden.push(`${req.method()} ${url.hostname}${url.pathname}`);
      return route.fulfill({ status: 204, body: '' });
    }
    if (u.startsWith(baseUrl)) {
      if (url.pathname === '/js/firebase.js') return js(FIREBASE_MOCK);
      if (url.pathname === '/__/firebase/init.json') {
        return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
      }
      if (url.pathname.startsWith('/api/')) {
        if (req.method() !== 'GET' && req.method() !== 'HEAD') forbidden.push(`${req.method()} local ${url.pathname}`);
        return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
      }
      if (url.pathname === '/favicon.ico') return route.fulfill({ status: 204, body: '' });
      return route.continue();
    }
    if (url.hostname === 'www.gstatic.com' && url.pathname.includes('/firebasejs/')) {
      if (url.pathname.endsWith('/firebase-auth.js')) return js(AUTH_SDK_MOCK);
      if (url.pathname.endsWith('/firebase-firestore.js')) return js(FIRESTORE_MOCK);
    }
    if (u.startsWith('data:') || u.startsWith('blob:')) return route.continue();
    if (req.method() !== 'GET' && req.method() !== 'HEAD') forbidden.push(`${req.method()} ${url.hostname}${url.pathname}`);
    return route.fulfill({ status: 204, body: '' });
  });
  if (page.routeWebSocket) {
    await page.routeWebSocket(/.*/, (ws) => {
      forbidden.push('websocket');
      ws.close();
    });
  }
  await page.goto(`${baseUrl}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => document.documentElement.dataset.pnoteHydrated === '1'
    && window.__PNOTE_SYNC_TEST__?.app, null, { timeout: 20000 });
  if (mode === 'google' || mode === 'pin') {
    await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__.app.cloudHydrated(), null, { timeout: 15000 });
  }
  await page.waitForTimeout(250);
  return { context, page, errors };
}

async function tap(page, selector) {
  const loc = page.locator(selector).first();
  await loc.scrollIntoViewIfNeeded();
  await loc.tap();
  await page.waitForTimeout(120);
}

async function theme(page, scheme) {
  await page.evaluate((s) => document.body.classList.toggle('light', s === 'light'), scheme);
  await page.waitForTimeout(80);
}

async function audit(page, label, name, selector, scheme) {
  await theme(page, scheme);
  const r = await page.evaluate((sel) => {
    const root = document.querySelector(sel);
    if (!root) return { missing: sel };
    const vw = innerWidth;
    const tiny = [], small = [], overflow = [], covered = [];
    for (const el of [root, ...root.querySelectorAll('*')]) {
      if (el.closest('[hidden], .sr-only')) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) continue;
      const rect = el.getBoundingClientRect();
      if (!rect.width && !rect.height) continue;
      if (el.checkVisibility && !el.checkVisibility({ checkVisibilityCSS: true })) continue;
      const id = `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}.${String(el.className?.baseVal ?? el.className).trim().replace(/\s+/g, '.')}`;
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if ((own || el.matches('input:not([type=hidden]),select,textarea')) && parseFloat(cs.fontSize) < 11.95) {
        tiny.push(`${id} ${cs.fontSize}`);
      }
      if (el.matches('button,input:not([type=hidden]),select,textarea,a,summary,[role=button]')) {
        if (rect.width < 43.95 || rect.height < 43.95) {
          small.push(`${id} ${Math.round(rect.width * 10) / 10}x${Math.round(rect.height * 10) / 10}`);
        }
        const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
        if (x >= 0 && x <= vw && y >= 0 && y <= innerHeight) {
          const top = document.elementFromPoint(x, y);
          if (top && top !== el && !el.contains(top) && !(top.closest('label') && top.closest('label').contains(el))) {
            covered.push(`${id} covered by ${top.tagName.toLowerCase()}#${top.id}`);
          }
        }
      }
      if (rect.right > vw + 0.5 || rect.left < -0.5) overflow.push(`${id} ${Math.round(rect.left)}..${Math.round(rect.right)}`);
    }
    const html = root.outerHTML;
    return {
      visible: root.getClientRects().length > 0,
      tiny: [...new Set(tiny)], small, overflow, covered,
      doc: document.documentElement.scrollWidth, body: document.body.scrollWidth, vw,
      root: root.scrollWidth - root.clientWidth,
      light: document.body.classList.contains('light'),
      leaked: /mock-token-405-never-display|ya29\.|Bearer\s|customToken|eyJ[A-Za-z0-9_-]{10,}\./.test(html),
    };
  }, selector);
  const p = `${label} ${name}`;
  if (r.missing) { check(false, `${p}: exists`, r.missing); return; }
  check(r.visible, `${p}: visible`);
  check(r.tiny.length === 0, `${p}: text >= 12px`, r.tiny);
  check(r.small.length === 0, `${p}: tap targets >= 44px`, r.small);
  check(r.overflow.length === 0 && r.doc <= r.vw && r.body <= r.vw && r.root <= 0,
    `${p}: no horizontal overflow`, { overflow: r.overflow, doc: r.doc, body: r.body, vw: r.vw, root: r.root });
  check(r.covered.length === 0, `${p}: controls are tappable`, r.covered);
  check(r.light === (scheme === 'light'), `${p}: ${scheme} theme active`);
  check(!r.leaked, `${p}: no tokens displayed`);
}

async function screenshot(page, name, scheme, selector = null) {
  await theme(page, scheme);
  await F.hideToasts(page);
  if (selector) await page.evaluate((s) => document.querySelector(s)?.scrollIntoView({ block: 'center' }), selector);
  await page.screenshot({ path: path.join(OUT, name), animations: 'disabled' });
}

async function primaryOrder(page, label, name) {
  const r = await page.evaluate(() => {
    const g = document.getElementById('google-login-btn');
    const p = document.getElementById('pin-fallback-btn');
    return {
      google: g.textContent.trim(),
      primary: g.classList.contains('btn-primary'),
      enabled: !g.disabled,
      pin: p.textContent.trim(),
      pinVisible: !p.hidden && p.getClientRects().length > 0,
      before: g.getBoundingClientRect().top < p.getBoundingClientRect().top,
    };
  });
  check(r.google === 'เข้าด้วย Google' && r.primary && r.enabled && r.pinVisible && r.pin === 'ใช้รหัส PIN' && r.before,
    `${label} ${name}: primary Google button above secondary PIN`, r);
}

async function openSettings(page) {
  await tap(page, '#settings-btn');
  await page.waitForSelector('#settings-overlay .settings-panel', { state: 'visible' });
  await page.evaluate(() => {
    const g = document.getElementById('account-settings-group');
    g.open = true;
    g.scrollIntoView({ block: 'center' });
  });
  await page.waitForTimeout(120);
}

async function badge(page) {
  return page.evaluate(() => {
    const el = document.getElementById('acct-auth-badge');
    return el ? {
      text: el.textContent.trim(),
      method: el.dataset.authMethod,
      visible: !el.hidden && el.getClientRects().length > 0,
      bg: getComputedStyle(el).backgroundColor,
    } : null;
  });
}

async function finish(env, label) {
  const realDb = await env.page.evaluate(() => window.__auth405?.realDb || 0).catch(() => 0);
  check(realDb === 0, `${label}: no real Firestore calls`, realDb);
  check(env.errors.length === 0, `${label}: zero console errors and page errors`, env.errors);
  await env.context.close();
}

async function runCase(browser, browserName, vp, scheme) {
  const label = `${vp.width}x${vp.height} ${scheme}`;
  const primary = browserName === 'chromium' && vp.width === 390;
  const opts = { ...vp, scheme };
  const envs = [];
  const open = async (extra = {}) => {
    const env = await openApp(browser, { ...opts, ...extra });
    envs.push(env);
    return env;
  };
  const step = async (name, fn) => {
    try { await fn(); } catch (err) {
      check(false, `${label} ${name}: unexpected error`, err.stack || String(err));
    }
  };
  let googleBadge = null;

  try {
    await step('login', async () => {
      const env = await open();
      const { page } = env;
      await page.waitForSelector('#auth-overlay', { state: 'visible' });
      await primaryOrder(page, label, 'login');
      await audit(page, label, 'login', '#auth-overlay', scheme);
      if (primary) await screenshot(page, `shot-405-auth-${scheme}.png`, scheme);

      const cfg = await page.evaluate(async (b) => {
        const { CONFIG } = await import(`/js/config.js?v=${b}`);
        const scope = await import(`/js/account-scope.js?v=${b}`);
        return {
          pin: CONFIG.PIN_CLOUD_FALLBACK_ENABLED,
          api: CONFIG.API_BASE_URL,
          owner: scope.spaceForUser(window.__auth405.googleUser),
        };
      }, F.BUILD);
      check(cfg.pin === true, `${label}: runtime PIN_CLOUD_FALLBACK_ENABLED is true`);
      check(cfg.api === 'http://localhost:8080', `${label}: localhost uses local API`);
      check(cfg.owner?.spaceId === 'sp-pnote-shared' && cfg.owner?.role === 'owner', `${label}: owner Google account maps to shared space`);

      // Cancelled popup: recover and keep PIN available.
      await page.evaluate(() => { window.__auth405.popupError = 'auth/popup-closed-by-user'; });
      await tap(page, '#google-login-btn');
      await page.waitForSelector('#auth-error', { state: 'visible' });
      await primaryOrder(page, label, 'cancelled popup');
      check(await page.evaluate(() => window.__auth405.calls.map((c) => c.kind).join(',')) === 'popup',
        `${label}: cancelled popup does not redirect`);
      await audit(page, label, 'login error', '#auth-overlay', scheme);

      // Standalone PWA (both detection methods): never redirect, reveal PIN.
      for (const standalone of ['display', 'ios']) {
        await page.evaluate((s) => {
          window.__auth405.standalone = s;
          window.__auth405.popupError = 'auth/popup-blocked';
          window.__auth405.calls = [];
        }, standalone);
        await tap(page, '#google-login-btn');
        await page.waitForSelector('#auth-pin-block', { state: 'visible' });
        const r = await page.evaluate(() => ({
          calls: window.__auth405.calls.map((c) => c.kind),
          flag: sessionStorage.getItem('pnote_google_redirect'),
          error: document.getElementById('auth-error').textContent,
        }));
        check(r.calls.join(',') === 'popup' && r.flag === null && r.error.includes('PIN'),
          `${label}: standalone (${standalone}) blocked popup offers PIN without redirect`, r);
      }
      await audit(page, label, 'standalone PIN fallback', '#auth-overlay', scheme);

      // Browser tab: popup first, redirect only after blocked popup.
      await page.evaluate(() => {
        window.__auth405.standalone = '';
        window.__auth405.popupError = 'auth/popup-blocked';
        window.__auth405.calls = [];
      });
      await tap(page, '#google-login-btn');
      await page.waitForFunction(() => window.__auth405.calls.some((c) => c.kind === 'redirect'));
      const redirect = await page.evaluate(() => ({
        calls: window.__auth405.calls.map((c) => c.kind),
        flag: sessionStorage.getItem('pnote_google_redirect'),
      }));
      check(redirect.calls.join(',') === 'popup,redirect' && redirect.flag === '1',
        `${label}: browser tab tries popup before redirect fallback`, redirect);

      await page.evaluate(() => {
        window.__auth405.popupError = '';
        window.__auth405.calls = [];
        sessionStorage.removeItem('pnote_google_redirect');
      });
      await tap(page, '#google-login-btn');
      await page.waitForSelector('#auth-overlay', { state: 'hidden' });
      check(await page.evaluate(() => window.__auth405.calls.map((c) => c.kind).join(',') === 'popup'
        && localStorage.getItem('pnote_auth_provider') === 'google'), `${label}: Google popup signs in`);
      await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__.app.cloudHydrated());
      await openSettings(page);
      googleBadge = await badge(page);
      check(googleBadge?.visible && googleBadge.method === 'google' && googleBadge.text.includes('Google'),
        `${label}: settings badge shows Google sign-in`, googleBadge);
      await audit(page, label, 'Google settings', '#account-settings-group', scheme);
      if (primary) await screenshot(page, `extra-405-settings-google-${scheme}.png`, scheme, '#account-settings-group');
    });

    await step('pin', async () => {
      const env = await open();
      const { page } = env;
      await page.waitForSelector('#auth-overlay', { state: 'visible' });
      await tap(page, '#pin-fallback-btn');
      await page.waitForSelector('#auth-pin-block', { state: 'visible' });
      await audit(page, label, 'PIN entry', '#auth-overlay', scheme);
      await page.locator('#auth-pin-input').fill(TEST_PIN);
      await tap(page, '#pin-login-btn');
      await page.waitForSelector('#auth-overlay', { state: 'hidden' });
      check(await page.evaluate(() => localStorage.getItem('pnote_auth_provider')) === 'pin', `${label}: PIN fallback signs in`);
    });

    await step('relink', async () => {
      const env = await open({ mode: 'pin', accounts: [
        { uid: OTHER.uid, email: OTHER.email, spaceId: `sp-u-${OTHER.uid}`, lastAt: F.PINNED_ISO },
      ] });
      const { page } = env;
      await openSettings(page);
      const pinBadge = await badge(page);
      check(pinBadge?.visible && pinBadge.method === 'pin' && pinBadge.text.includes('PIN'),
        `${label}: settings badge shows PIN fallback`, pinBadge);
      check(!!googleBadge && !!pinBadge && googleBadge.text !== pinBadge.text && googleBadge.bg !== pinBadge.bg,
        `${label}: Google and PIN badges are visually distinct`, { googleBadge, pinBadge });
      await audit(page, label, 'PIN settings', '#account-settings-group', scheme);
      if (primary) await screenshot(page, `extra-405-settings-pin-${scheme}.png`, scheme, '#account-settings-group');

      await tap(page, '#acct-relink-btn');
      await page.waitForSelector('#auth-overlay.is-relink', { state: 'visible' });
      await tap(page, '#auth-relink-cancel');
      await page.waitForSelector('#auth-overlay', { state: 'hidden' });
      check(await page.locator('#account-settings-group').isVisible()
        && await page.evaluate(() => localStorage.getItem('pnote_auth_provider')) === 'pin',
        `${label}: cancelling relink returns to settings and keeps PIN session`);
      await tap(page, '#acct-relink-btn');
      await page.waitForSelector('#auth-overlay.is-relink', { state: 'visible' });
      check((await page.locator('#auth-title').innerText()).trim() === 'เชื่อมคลาวด์อีกครั้ง', `${label}: cloud relink sheet opens`);
      await primaryOrder(page, label, 'relink');
      await audit(page, label, 'relink', '#auth-overlay', scheme);
      if (primary) await screenshot(page, `extra-405-relink-${scheme}.png`, scheme);
      await tap(page, '#pin-fallback-btn');
      check(await page.locator('#auth-pin-input').isVisible(), `${label}: relink PIN control opens PIN entry`);
      await audit(page, label, 'relink PIN', '#auth-overlay', scheme);
      await tap(page, '#google-login-btn');
      await page.waitForSelector('#auth-overlay', { state: 'hidden' });
      check(await page.evaluate(() => localStorage.getItem('pnote_auth_provider') === 'google'),
        `${label}: relink with Google signs in`);
    });

    await step('remembered', async () => {
      const env = await open({ accounts: [
        { uid: GOOGLE.uid, email: GOOGLE.email, spaceId: 'sp-pnote-shared', lastAt: F.PINNED_ISO },
        { uid: OTHER.uid, email: OTHER.email, spaceId: `sp-u-${OTHER.uid}`, lastAt: F.PINNED_ISO },
      ] });
      const { page } = env;
      await page.waitForSelector('#auth-account-list', { state: 'visible' });
      check(await page.locator('#auth-account-list .auth-acct-btn').count() === 2, `${label}: remembered accounts listed`);
      await audit(page, label, 'remembered accounts', '#auth-overlay', scheme);
      await tap(page, '#auth-account-list .auth-acct-btn');
      await page.waitForSelector('#auth-overlay', { state: 'hidden' });
      check(true, `${label}: remembered account signs in`);

      await openSettings(page);
      await tap(page, '#sign-out-btn');
      // Confirmation dialog: choose its confirm action.
      const confirm = page.getByRole('button', { name: 'ออกจากระบบ', exact: true }).filter({ visible: true });
      await page.waitForTimeout(150);
      const count = await confirm.count();
      let clicked = false;
      for (let i = count - 1; i >= 0; i -= 1) {
        const id = await confirm.nth(i).getAttribute('id');
        if (id !== 'sign-out-btn') { await confirm.nth(i).tap(); clicked = true; break; }
      }
      check(clicked, `${label}: sign-out confirmation is available`);
      await page.waitForSelector('#auth-overlay', { state: 'visible' });
      check(await page.evaluate(() => !!localStorage.getItem('pnote_local_data')), `${label}: sign-out keeps local data`);
    });
  } finally {
    for (let i = 0; i < envs.length; i += 1) await finish(envs[i], `${label} page ${i + 1}`);
  }
}

async function main() {
  const src = fs.readFileSync(path.join(ROOT, 'frontend/js/config.js'), 'utf8');
  check(/^\s*PIN_CLOUD_FALLBACK_ENABLED:\s*true\s*,/m.test(src), 'config.js source keeps PIN_CLOUD_FALLBACK_ENABLED: true');
  const firebase = fs.readFileSync(path.join(ROOT, 'frontend/js/firebase.js'), 'utf8');
  check(firebase.includes("authDomain: 'mynote-f1bbc.firebaseapp.com'"), 'Firebase authDomain is unchanged');

  const { server, base } = await F.startServer();
  baseUrl = base.replace('127.0.0.1', 'localhost');
  try {
    for (const [name, engine] of [['chromium', F.chromium], ['webkit', F.webkit]]) {
      if (process.env.ONLY && process.env.ONLY !== name) continue;
      group = name;
      const browser = await engine.launch({ headless: true });
      try {
        for (const vp of [{ width: 390, height: 844 }, { width: 430, height: 932 }]) {
          for (const scheme of ['light', 'dark']) {
            if (process.env.QUICK && (vp.width !== 390 || scheme !== 'light')) continue;
            await runCase(browser, name, vp, scheme);
          }
        }
      } finally {
        await browser.close();
      }
    }
  } finally {
    server.close();
  }
  group = 'static';
  check(forbidden.length === 0, 'no live PIN, Firestore, Storage or external write requests', forbidden);
  if ((!process.env.ONLY || process.env.ONLY === 'chromium') && !process.env.QUICK) {
    for (const scheme of ['light', 'dark']) {
      const fp = path.join(OUT, `shot-405-auth-${scheme}.png`);
      check(fs.existsSync(fp) && fs.statSync(fp).size > 0, `${scheme} 390px screenshot saved`);
    }
  }
  console.log('\nResults:', JSON.stringify(results));
  fs.writeFileSync(path.join(OUT, 'auth-ready-405-results.json'), JSON.stringify(results, null, 2));
  if (Object.values(results).some((r) => r.fail)) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
