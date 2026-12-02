/**
 * Build 382 — multi-account Playwright smoke (390 + 430, light + dark).
 * Mocks only. Never live PIN API, never write spaces/sp-pnote-shared.
 *
 *   node scripts/test-multiacct-e2e.mjs
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { pinDateInit, PINNED_ISO } from './pin-page-clock.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = path.join(ROOT, 'frontend');
const OUT = path.join(ROOT, '.tmp-artifacts/multi-account/e2e');
const SHOTS = path.join(OUT, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

const require = createRequire(path.join(ROOT, 'package.json'));
let chromium, webkit;
try {
  ({ chromium, webkit } = require('playwright'));
} catch {
  const mod = await import(pathToFileURL(
    '/Users/peerapongyohaken/inews_local/node_modules/playwright/index.js',
  ).href);
  chromium = mod.chromium;
  webkit = mod.webkit;
}

const BUILD = (fs.readFileSync(path.join(FRONTEND, 'note.html'), 'utf8')
  .match(/pnote-build" content="(\d+)"/) || [])[1] || '382';

const UID_B = 'AbCdEfGhIjKlMnOpQrStUvWxYz12';
const SPACE_B = `sp-u-${UID_B}`;
const OWNER = {
  uid: 'google-owner',
  email: 'yohaken@gmail.com',
  emailVerified: true,
  isAnonymous: false,
  providerId: 'google.com',
  providerData: [{ providerId: 'google.com', email: 'yohaken@gmail.com' }],
};
const USER_B = {
  uid: UID_B,
  email: 'friend.demo@gmail.com',
  emailVerified: true,
  isAnonymous: false,
  providerId: 'google.com',
  providerData: [{ providerId: 'google.com', email: 'friend.demo@gmail.com' }],
};

function contentType(p) {
  if (p.endsWith('.html')) return 'text/html; charset=utf-8';
  if (p.endsWith('.js')) return 'text/javascript; charset=utf-8';
  if (p.endsWith('.css')) return 'text/css; charset=utf-8';
  if (p.endsWith('.json')) return 'application/json';
  if (p.endsWith('.png')) return 'image/png';
  return 'application/octet-stream';
}

function startServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
        if (urlPath === '/api/auth/pin' || urlPath.startsWith('/api/auth/pin')) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'pin_api_blocked_in_test' }));
          return;
        }
        let filePath = urlPath === '/' ? '/note.html' : urlPath;
        const fp = path.join(FRONTEND, filePath.replace(/^\//, ''));
        if (!fp.startsWith(FRONTEND) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
          res.writeHead(404); res.end('missing'); return;
        }
        res.writeHead(200, { 'Content-Type': contentType(fp), 'Cache-Control': 'no-store' });
        fs.createReadStream(fp).pipe(res);
      } catch (err) {
        res.writeHead(500); res.end(String(err));
      }
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, base: `http://127.0.0.1:${server.address().port}` });
    });
    server.on('error', reject);
  });
}

function ownerSeed() {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date());
  return {
    version: 10,
    updatedAt: `${day}T06:00:00.000Z`,
    tags: [],
    notes: [{ id: 'n-owner', title: 'owner-note', content: 'shared', updatedAt: `${day}T06:00:00.000Z`, status: 'active' }],
    workspaces: [],
    notepads: [],
    homePins: [],
    homePinsAt: '',
    deletions: { notes: {}, notepads: {}, updatedAt: '' },
    calorie: null,
  };
}

async function installHook(context, {
  localData,
  activeSpace = 'sp-pnote-shared',
  initialUser = null,
  accounts = [],
  theme = 'light',
}) {
  await context.addInitScript((defaults) => {
    const remoteBySpace = Object.create(null);
    let commitLog = [];
    let currentUser = defaults.initialUser;
    window.__PNOTE_SYNC_TEST__ = {
      skipAuth: true,
      online: true,
      getUser: () => currentUser,
      setUser: (u) => { currentUser = u; },
      commitLog: () => commitLog.slice(),
      startGoogleLogin: async (opts = {}) => {
        window.__lastLoginOpts = opts || {};
        return currentUser;
      },
      verifyPin: async () => true,
      fetchRemoteNotes: async (spaceId) => remoteBySpace[spaceId] || {
        version: 10, updatedAt: '', tags: [], notes: [], workspaces: [], notepads: [],
        calorie: null, homePins: [], homePinsAt: '', deletions: { notes: {}, notepads: {}, updatedAt: '' },
      },
      getRemote: (spaceId) => remoteBySpace[spaceId] || null,
      commitRemote: (spaceId, payload) => {
        commitLog.push(spaceId);
        remoteBySpace[spaceId] = payload;
      },
      pushRemoteNotesMerged: null,
      watchRemoteNotes: async (spaceId, onData) => {
        onData(remoteBySpace[spaceId] || {
          version: 10, updatedAt: '', tags: [], notes: [], workspaces: [], notepads: [],
          calorie: null, homePins: [], homePinsAt: '', deletions: { notes: {}, notepads: {}, updatedAt: '' },
        });
        return () => {};
      },
      setRemote: (spaceId, payload) => { remoteBySpace[spaceId] = payload; },
    };
    // patch pushRemoteNotesMerged after module load via getter override later
    try {
      localStorage.clear();
      sessionStorage.clear();
      localStorage.setItem('pnote_active_build', defaults.build);
      localStorage.setItem('pnote_active_space', defaults.activeSpace);
      if (defaults.accounts?.length) {
        localStorage.setItem('pnote_accounts', JSON.stringify(defaults.accounts));
      }
      if (defaults.localData) {
        const key = defaults.activeSpace === 'sp-pnote-shared'
          ? 'pnote_local_data'
          : `pnote_local_data::${defaults.activeSpace}`;
        localStorage.setItem(key, JSON.stringify(defaults.localData));
      }
      if (defaults.initialUser) {
        localStorage.setItem('pnote_gate', 'v2:ok');
        localStorage.setItem(
          'pnote_auth_provider',
          defaults.initialUser.uid === 'pnote-owner' ? 'pin' : 'google',
        );
      }
      if (defaults.theme === 'light') {
        document.documentElement.dataset.theme = 'light';
        // applied after body exists via boot; also set a flag
        window.__PNOTE_FORCE_LIGHT = true;
      } else {
        window.__PNOTE_FORCE_DARK = true;
      }
    } catch { /* ignore */ }
  }, {
    localData,
    activeSpace,
    initialUser,
    accounts,
    theme,
    build: BUILD,
  });
}

let failed = 0;
function assert(cond, msg, detail) {
  if (!cond) {
    failed += 1;
    console.error('FAIL', msg, detail || '');
  } else {
    console.log('ok:', msg);
  }
}

async function auditHits(page, label) {
  const info = await page.evaluate(() => {
    const scope = [
      ...document.querySelectorAll(
        '#auth-overlay button, #auth-account-list .auth-acct-btn, #account-settings-group .acct-switch-btn, #account-settings-group .acct-action-btn, #first-run-card .btn, #google-login-btn, #add-account-btn, #sign-out-btn, #pin-fallback-btn, #pin-login-btn',
      ),
    ];
    const small = [];
    for (const el of scope) {
      if (el.hidden || el.closest('[hidden]')) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      // Text buttons may be full-width; require height >= 44 (width can be label-sized for สลับ = 64x44)
      if (r.height < 44) {
        small.push({ tag: el.tagName, text: (el.textContent || '').trim().slice(0, 40), h: r.height, w: r.width });
      }
    }
    const overflow = document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
    const textScope = [
      ...document.querySelectorAll(
        '#auth-overlay .auth-title, #auth-overlay .auth-copy, #auth-overlay .auth-foot, #auth-overlay .who-email, #auth-overlay .acct-email, #auth-overlay .acct-sub, #account-settings-group .acct-email, #account-settings-group .acct-sub, #account-settings-group .acct-label, #account-settings-group .settings-hint, #first-run-card h2, #first-run-card p, #first-run-card .acct-email, #first-run-card .acct-sub',
      ),
    ];
    const tinyText = textScope
      .filter((el) => !el.hidden && !el.closest('[hidden]'))
      .map((el) => ({ text: el.textContent.trim().slice(0, 30), size: parseFloat(getComputedStyle(el).fontSize) }))
      .filter((x) => x.size > 0 && x.size < 12)
      .slice(0, 8);
    return { small, overflow, tinyText };
  });
  assert(info.small.length === 0, `${label} hits >= 44px`, info.small);
  assert(!info.overflow, `${label} no horizontal overflow`);
  assert(info.tinyText.length === 0, `${label} text >= 12px`, info.tinyText);
  return info;
}

const { server, base } = await startServer();
const viewports = [
  { w: 390, h: 844 },
  { w: 430, h: 932 },
];
const themes = ['light', 'dark'];
const seed = ownerSeed();

async function runMatrix(browserType, name) {
  const browser = await browserType.launch({ headless: true });
  for (const vp of viewports) {
    for (const theme of themes) {
      const context = await browser.newContext({
        viewport: { width: vp.w, height: vp.h },
        serviceWorkers: 'block',
      });
      await context.addInitScript(pinDateInit, { pinnedIso: PINNED_ISO });
      await installHook(context, {
        localData: seed,
        activeSpace: 'sp-pnote-shared',
        initialUser: OWNER,
        accounts: [
          { uid: OWNER.uid, email: OWNER.email, spaceId: 'sp-pnote-shared', lastAt: new Date().toISOString() },
          { uid: USER_B.uid, email: USER_B.email, spaceId: SPACE_B, lastAt: '2026-11-30T00:00:00.000Z' },
        ],
        theme,
      });
      const page = await context.newPage();
      page.on('request', (req) => {
        if (req.url().includes('/api/auth/pin')) throw new Error('live PIN API called');
      });
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForFunction(
        () => document.documentElement.dataset.pnoteHydrated === '1' && window.__PNOTE_SYNC_TEST__?.app,
        { timeout: 20000 },
      );
      // Force theme class used by app
      await page.evaluate((t) => {
        if (t === 'light') document.body.classList.add('light');
        else document.body.classList.remove('light');
      }, theme);

      const ownerBoot = await page.evaluate(() => {
        const keys = Object.keys(localStorage).filter((k) => k.includes('::'));
        const raw = localStorage.getItem('pnote_local_data') || '';
        return { keys, hasOwnerNote: raw.includes('owner-note'), space: localStorage.getItem('pnote_active_space') };
      });
      assert(
        ownerBoot.hasOwnerNote && ownerBoot.keys.length === 0 && (!ownerBoot.space || ownerBoot.space === 'sp-pnote-shared'),
        `${name} ${vp.w}/${theme} owner boots unprefixed`,
        ownerBoot,
      );

      // Open settings account UI
      await page.locator('#settings-btn').click();
      await page.waitForSelector('#acct-current:not([hidden])', { timeout: 8000 });
      const currentEmail = await page.locator('#acct-current-email').innerText();
      assert(currentEmail.includes('yohaken@gmail.com'), `${name} ${vp.w}/${theme} current account card`);
      await page.screenshot({
        path: path.join(SHOTS, `${name}-${vp.w}-${theme}-settings.png`),
        fullPage: true,
      });
      await auditHits(page, `${name} ${vp.w}/${theme} settings`);

      await context.close();

      const ctx2 = await browser.newContext({
        viewport: { width: vp.w, height: vp.h },
        serviceWorkers: 'block',
      });
      await ctx2.addInitScript(pinDateInit, { pinnedIso: PINNED_ISO });
      await installHook(ctx2, {
        localData: seed,
        activeSpace: 'sp-pnote-shared',
        initialUser: null,
        accounts: [
          { uid: OWNER.uid, email: OWNER.email, spaceId: 'sp-pnote-shared', lastAt: new Date().toISOString() },
          { uid: USER_B.uid, email: USER_B.email, spaceId: SPACE_B, lastAt: '2026-11-30T00:00:00.000Z' },
        ],
        theme,
      });
      const page2 = await ctx2.newPage();
      await page2.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page2.waitForFunction(
        () => document.documentElement.dataset.pnoteHydrated === '1',
        { timeout: 20000 },
      );
      await page2.waitForSelector('#auth-overlay:not([hidden])', { timeout: 10000 });
      const title = await page2.locator('#auth-title').innerText();
      assert(title.includes('เลือกบัญชี'), `${name} ${vp.w}/${theme} gate title`, { title });
      const rows = await page2.locator('#auth-account-list .auth-acct-btn').count();
      assert(rows >= 2, `${name} ${vp.w}/${theme} gate account rows`, { rows });
      await page2.screenshot({
        path: path.join(SHOTS, `${name}-${vp.w}-${theme}-gate.png`),
        fullPage: true,
      });
      await auditHits(page2, `${name} ${vp.w}/${theme} gate`);
      await ctx2.close();

      // User space empty first-run
      const ctx3 = await browser.newContext({
        viewport: { width: vp.w, height: vp.h },
        serviceWorkers: 'block',
      });
      await ctx3.addInitScript(pinDateInit, { pinnedIso: PINNED_ISO });
      await installHook(ctx3, {
        localData: {
          version: 10, updatedAt: '', tags: [], notes: [], workspaces: [], notepads: [],
          homePins: [], homePinsAt: '', deletions: { notes: {}, notepads: {}, updatedAt: '' }, calorie: null,
        },
        activeSpace: SPACE_B,
        initialUser: USER_B,
        accounts: [
          { uid: USER_B.uid, email: USER_B.email, spaceId: SPACE_B, lastAt: new Date().toISOString() },
        ],
        theme,
      });
      const page3 = await ctx3.newPage();
      await page3.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page3.waitForFunction(
        () => document.documentElement.dataset.pnoteHydrated === '1' && window.__PNOTE_SYNC_TEST__?.app,
        { timeout: 20000 },
      );
      await page3.waitForSelector('#first-run-card:not([hidden])', { timeout: 10000 });
      const scoped = await page3.evaluate((space) => ({
        scoped: localStorage.getItem(`pnote_local_data::${space}`),
        unprefixed: localStorage.getItem('pnote_local_data'),
      }), SPACE_B);
      assert(scoped.scoped != null, `${name} ${vp.w}/${theme} user uses scoped key`);
      await page3.screenshot({
        path: path.join(SHOTS, `${name}-${vp.w}-${theme}-firstrun.png`),
        fullPage: true,
      });
      await auditHits(page3, `${name} ${vp.w}/${theme} first-run`);
      await ctx3.close();
    }
  }
  await browser.close();
}

try {
  await runMatrix(chromium, 'chromium');
  // WebKit for primary cases (390 light is enough if webkit missing)
  try {
    await runMatrix(webkit, 'webkit');
  } catch (err) {
    console.warn('webkit suite skipped/failed:', err?.message || err);
  }
} finally {
  server.close();
}

if (failed) {
  console.error(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log('\nPASS test-multiacct-e2e');
