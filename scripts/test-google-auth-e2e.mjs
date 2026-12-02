/**
 * BUILD 368 — Google login overlay / allowlist / PIN fallback (Playwright 390×844).
 * Hooks + mocks only. Never a real PIN, never spaces/sp-pnote-shared, never live PIN API.
 *
 * Usage: node scripts/test-google-auth-e2e.mjs
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = path.join(ROOT, 'frontend');
const OUT = path.join(ROOT, '.tmp-artifacts/b368');
const SHOTS = path.join(OUT, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

const require = createRequire(path.join(ROOT, 'package.json'));
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = await import(pathToFileURL(
    '/Users/peerapongyohaken/inews_local/node_modules/playwright/index.js',
  ).href));
}

const BUILD = (fs.readFileSync(path.join(FRONTEND, 'note.html'), 'utf8')
  .match(/pnote-build" content="(\d+)"/) || [])[1] || '368';

const DATE_KEY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Bangkok',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());

function exampleLocalData() {
  return {
    version: 9,
    updatedAt: `${DATE_KEY}T06:00:00.000Z`,
    tags: [],
    notes: [{ id: 'n-keep', title: 'keep-me', content: 'local stays', updatedAt: `${DATE_KEY}T06:00:00.000Z`, status: 'active' }],
    workspaces: [],
    notepads: [],
    homePins: [],
    homePinsAt: '',
    deletions: { notes: {}, notepads: {}, updatedAt: '' },
    calorie: {
      version: 1,
      updatedAt: `${DATE_KEY}T06:00:00.000Z`,
      goalMode: 'fixed',
      fixedKcal: 2450,
      fixedProtG: 150,
      defaultBase: 1800,
      days: [{
        id: `day-${DATE_KEY}`,
        date: DATE_KEY,
        updatedAt: `${DATE_KEY}T06:00:00.000Z`,
        meals: ['900,20'],
      }],
      logbook: { v: 1, types: {}, entries: {} },
    },
  };
}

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
        if (urlPath.includes('sp-pnote-shared')) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'shared_space_blocked_in_test' }));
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
      const { port } = server.address();
      resolve({ server, base: `http://127.0.0.1:${port}` });
    });
    server.on('error', reject);
  });
}

const ALLOWED_USER = {
  uid: 'google-allowed-test',
  email: 'yohaken@gmail.com',
  emailVerified: true,
  isAnonymous: false,
  providerId: 'google.com',
  providerData: [{ providerId: 'google.com', email: 'yohaken@gmail.com' }],
};
/** Non-Gmail Google account — must still be rejected (Workspace). */
const OTHER_USER = {
  uid: 'google-workspace-test',
  email: 'other.person@company.com',
  emailVerified: true,
  isAnonymous: false,
  providerId: 'google.com',
  providerData: [{ providerId: 'google.com', email: 'other.person@company.com' }],
};
const OWNER_USER = {
  uid: 'pnote-owner',
  email: '',
  emailVerified: false,
  isAnonymous: false,
};

async function installHook(context, { localData, startLocked, initialUser, googleUser }) {
  await context.addInitScript((defaults) => {
    const remoteStore = { payload: null, settingsSync: null };
    const watchers = [];
    let deliverTimer = null;
    let commitCount = 0;
    const delayMs = 60;
    let currentUser = defaults.initialUser;
    const pinHits = { pinApi: 0, sharedSpace: 0 };

    window.__PNOTE_SYNC_TEST__ = {
      skipAuth: true,
      online: true,
      pinHits,
      commitCount: () => commitCount,
      getUser: () => currentUser,
      setUser: (u) => { currentUser = u; },
      startGoogleLogin: async () => defaults.googleUser,
      verifyPin: async (pin) => String(pin) === '2468',
      exchangePinForSession: async () => {
        currentUser = defaults.ownerUser;
        return currentUser;
      },
      filesFetchJson: async (url) => {
        const u = String(url || '');
        if (u.includes('sp-pnote-shared')) {
          pinHits.sharedSpace += 1;
          throw new Error('shared_space_blocked_in_test');
        }
        if (u.includes('muscle-photos') && !u.includes('upload')) {
          return {
            photos: [{
              storagePath: 'spaces/test/mphoto/fake.jpg',
              rowId: 'row-test',
              date: defaults.dateKey,
              at: Date.now(),
              size: 12,
            }],
          };
        }
        if (u.includes('download-url')) {
          return { downloadUrl: 'https://example.invalid/pnote-fake.jpg', expiresInSec: 120 };
        }
        throw new Error('files_blocked_in_test');
      },
      getRemote: () => {
        const base = remoteStore.payload || {
          version: 9, updatedAt: '', tags: [], notes: [], workspaces: [], notepads: [],
          calorie: null, homePins: [], homePinsAt: '',
          deletions: { notes: {}, notepads: {}, updatedAt: '' },
        };
        if (remoteStore.settingsSync) return { ...base, settingsSync: remoteStore.settingsSync };
        return base;
      },
      commitRemote: (_id, payload, settingsSync) => {
        commitCount += 1;
        remoteStore.payload = JSON.parse(JSON.stringify(payload));
        if (settingsSync) remoteStore.settingsSync = JSON.parse(JSON.stringify(settingsSync));
      },
      setRemote: (payload, settingsSync) => {
        remoteStore.payload = JSON.parse(JSON.stringify(payload));
        if (settingsSync !== undefined) {
          remoteStore.settingsSync = settingsSync ? JSON.parse(JSON.stringify(settingsSync)) : null;
        }
      },
      setOnline: (value) => {
        window.__PNOTE_SYNC_TEST__.online = Boolean(value);
        window.dispatchEvent(new Event(value ? 'online' : 'offline'));
      },
      deliverNow: () => {
        if (deliverTimer) clearTimeout(deliverTimer);
        const payload = window.__PNOTE_SYNC_TEST__.getRemote();
        watchers.slice().forEach((fn) => {
          try { fn(JSON.parse(JSON.stringify(payload))); } catch { /* ignore */ }
        });
        return true;
      },
      watchRemoteNotes: (_spaceId, onData) => {
        watchers.push(onData);
        if (window.__PNOTE_SYNC_TEST__.online === false) return () => {};
        deliverTimer = setTimeout(() => {
          onData(JSON.parse(JSON.stringify(window.__PNOTE_SYNC_TEST__.getRemote())));
        }, delayMs);
        return () => { if (deliverTimer) clearTimeout(deliverTimer); };
      },
      pushRemoteNotesMerged: async (spaceId, resolveMerged) => {
        const remote = window.__PNOTE_SYNC_TEST__.getRemote(spaceId);
        const decision = resolveMerged(remote);
        if (!decision || decision.write === false) {
          return {
            written: false,
            data: decision?.data != null ? decision.data : remote,
            remote,
            flushedIds: null,
          };
        }
        const payload = JSON.parse(JSON.stringify(decision.data));
        window.__PNOTE_SYNC_TEST__.commitRemote(spaceId, payload, decision.settingsSync);
        return {
          written: true,
          data: payload,
          remote,
          flushedIds: Array.isArray(decision._flushedIds) ? decision._flushedIds.slice() : null,
        };
      },
    };

    try {
      Object.defineProperty(navigator, 'onLine', {
        configurable: true,
        get() { return window.__PNOTE_SYNC_TEST__?.online !== false; },
      });
    } catch { /* ignore */ }

    try {
      const build = document.querySelector('meta[name="pnote-build"]')?.content || defaults.build;
      localStorage.setItem('pnote_active_build', build);
      localStorage.setItem('pnote_local_data', JSON.stringify(defaults.localData));
      localStorage.removeItem('pnote_pending_writes');
      localStorage.removeItem('pnote_cloud_pending');
      if (defaults.startLocked) {
        localStorage.removeItem('pnote_gate');
        localStorage.removeItem('pnote_auth_provider');
        sessionStorage.removeItem('pnote_just_locked');
      } else {
        localStorage.setItem('pnote_gate', 'v2:ok');
        if (defaults.initialUser?.uid === 'pnote-owner') {
          localStorage.setItem('pnote_auth_provider', 'pin');
        } else if (defaults.initialUser?.email === 'yohaken@gmail.com') {
          localStorage.setItem('pnote_auth_provider', 'google');
        }
        sessionStorage.removeItem('pnote_just_locked');
      }
    } catch { /* ignore */ }
  }, {
    localData,
    build: BUILD,
    startLocked,
    initialUser,
    googleUser,
    ownerUser: OWNER_USER,
    dateKey: DATE_KEY,
  });
}

const results = {
  build: Number(BUILD),
  viewport: '390x844',
  cases: {},
  screenshots: [],
  ok: true,
};

function record(id, ok, detail = {}) {
  results.cases[id] = { ok, ...detail };
  if (!ok) results.ok = false;
  console.log(ok ? 'PASS' : 'FAIL', id, detail);
}

async function shot(page, name) {
  const fp = path.join(SHOTS, name);
  await page.screenshot({ path: fp, fullPage: true });
  results.screenshots.push(fp);
  return fp;
}

async function waitHydrated(page) {
  await page.waitForFunction(
    () => document.documentElement.dataset.pnoteHydrated === '1' && window.__PNOTE_SYNC_TEST__?.app,
    { timeout: 20000 },
  );
}

const forbiddenHits = [];

async function withPage(browser, opts, fn) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    serviceWorkers: 'block',
  });
  await installHook(context, opts);
  const page = await context.newPage();
  page.on('request', (req) => {
    const u = req.url();
    if (u.includes('/api/auth/pin')) forbiddenHits.push(u);
    if (u.includes('sp-pnote-shared')) forbiddenHits.push(u);
  });
  try {
    await page.goto(`${opts.base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    return await fn(page);
  } finally {
    await context.close();
  }
}

const { server, base } = await startServer();
const browser = await chromium.launch({ headless: true });
const localData = exampleLocalData();

try {
  await withPage(browser, {
    base, localData, startLocked: true, initialUser: null, googleUser: ALLOWED_USER,
  }, async (page) => {
    await waitHydrated(page);
    const overlay = page.locator('#auth-overlay');
    await overlay.waitFor({ state: 'visible', timeout: 10000 });
    const googleBtn = page.locator('#google-login-btn');
    const pinText = page.locator('#pin-fallback-btn');
    const box = await googleBtn.boundingBox();
    const pinBox = await pinText.boundingBox();
    record('login-google-primary', await googleBtn.isVisible() && (await googleBtn.innerText()).includes('เข้าด้วย Google'), {
      pinVisible: await pinText.isVisible(),
    });
    record('login-btn-44px', Boolean(box && box.height >= 44 && pinBox && pinBox.height >= 44), {
      googleH: box?.height, pinH: pinBox?.height,
    });
    await shot(page, '301-login-google-primary.png');
  });

  await withPage(browser, {
    base, localData, startLocked: true, initialUser: null, googleUser: OTHER_USER,
  }, async (page) => {
    await waitHydrated(page);
    await page.locator('#google-login-btn').click();
    await page.waitForFunction(() => {
      const err = document.getElementById('auth-error');
      const toast = document.getElementById('action-toast-msg');
      const t = `${err?.textContent || ''} ${toast?.textContent || ''}`;
      return t.includes('บัญชีนี้ไม่ได้รับอนุญาต');
    }, { timeout: 10000 });
    const kept = await page.evaluate(() => {
      const raw = localStorage.getItem('pnote_local_data');
      const pending = localStorage.getItem('pnote_pending_writes');
      const overlayOn = document.getElementById('auth-overlay')?.hidden === false;
      return {
        overlayOn,
        hasNote: Boolean(raw && raw.includes('keep-me')),
        pendingCleared: pending == null || pending === '[]',
        provider: localStorage.getItem('pnote_auth_provider'),
      };
    });
    record('reject-other-google', kept.overlayOn && kept.hasNote, kept);
    await shot(page, '302-rejected-account.png');
  });

  // Other verified @gmail.com is allowed (own space) — overlay should clear after adopt.
  await withPage(browser, {
    base, localData, startLocked: true, initialUser: null, googleUser: {
      uid: 'AbCdEfGhIjKlMnOpQrStUvWxYz12',
      email: 'friend.demo@gmail.com',
      emailVerified: true,
      isAnonymous: false,
      providerId: 'google.com',
      providerData: [{ providerId: 'google.com', email: 'friend.demo@gmail.com' }],
    },
  }, async (page) => {
    await waitHydrated(page);
    // Pre-pin active space so adopt does not need a mid-test reload for this smoke check.
    await page.evaluate(() => {
      localStorage.setItem('pnote_active_space', 'sp-u-AbCdEfGhIjKlMnOpQrStUvWxYz12');
    });
    // Reload so ACTIVE_SPACE module picks up the pointer.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitHydrated(page);
    await page.locator('#google-login-btn').click();
    await page.waitForFunction(() => {
      const overlay = document.getElementById('auth-overlay');
      const err = document.getElementById('auth-error');
      const t = err?.textContent || '';
      return (overlay && overlay.hidden === true) || t.includes('บัญชีนี้ไม่ได้รับอนุญาต');
    }, { timeout: 12000 }).catch(() => {});
    const out = await page.evaluate(() => ({
      overlayHidden: document.getElementById('auth-overlay')?.hidden === true,
      provider: localStorage.getItem('pnote_auth_provider'),
      accounts: localStorage.getItem('pnote_accounts'),
      err: document.getElementById('auth-error')?.textContent || '',
      space: localStorage.getItem('pnote_active_space'),
    }));
    record(
      'other-gmail-allowed',
      out.overlayHidden === true
        && out.provider === 'google'
        && String(out.space || '').startsWith('sp-u-')
        && !out.err.includes('ไม่ได้รับอนุญาต'),
      out,
    );
  });

  await withPage(browser, {
    base, localData, startLocked: true, initialUser: null, googleUser: ALLOWED_USER,
  }, async (page) => {
    await waitHydrated(page);
    await page.evaluate(() => {
      window.__PNOTE_SYNC_TEST__.startGoogleLogin = async () => {
        window.__PNOTE_SYNC_TEST__.setUser({
          uid: 'google-allowed-test',
          email: 'yohaken@gmail.com',
          emailVerified: true,
          isAnonymous: false,
          providerId: 'google.com',
          providerData: [{ providerId: 'google.com', email: 'yohaken@gmail.com' }],
        });
        return window.__PNOTE_SYNC_TEST__.getUser();
      };
    });
    await page.locator('#google-login-btn').click();
    await page.waitForFunction(() => document.getElementById('auth-overlay')?.hidden === true, { timeout: 10000 });
    await page.evaluate((payload) => {
      window.__PNOTE_SYNC_TEST__.setRemote(payload);
      window.__PNOTE_SYNC_TEST__.deliverNow();
    }, localData);
    await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__.app.cloudHydrated(), { timeout: 15000 });
    const ui = await page.evaluate(() => ({
      overlayHidden: document.getElementById('auth-overlay')?.hidden === true,
      provider: localStorage.getItem('pnote_auth_provider'),
      tabs: [...document.querySelectorAll('#calorie-topnav .ctn-pane')].map((b) => b.textContent.trim()),
      hormone: Boolean(document.getElementById('dock-calorie-hormone-btn')),
      muscle: Boolean(document.getElementById('dock-calorie-muscle-btn')),
    }));
    record('allowed-google-loads', ui.overlayHidden && ui.provider === 'google' && ui.tabs.length >= 4, ui);
    const listed = await page.evaluate(async () => {
      await window.__PNOTE_SYNC_TEST__.app.refreshMusclePhotos({ minAgeMs: 0 });
      return true;
    });
    record('photos-list-mock', listed === true, {});
    await shot(page, '303-signed-in-tabs.png');
  });

  await withPage(browser, {
    base, localData, startLocked: false, initialUser: OWNER_USER, googleUser: ALLOWED_USER,
  }, async (page) => {
    await waitHydrated(page);
    await page.evaluate((payload) => {
      window.__PNOTE_SYNC_TEST__.setRemote(payload);
      window.__PNOTE_SYNC_TEST__.deliverNow();
    }, localData);
    await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__.app.cloudHydrated(), { timeout: 15000 });
    await page.evaluate(() => window.__PNOTE_SYNC_TEST__.setOnline(false));
    await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.addMeal(window.__PNOTE_SYNC_TEST__.app.todayKey(), 111, 7, 'flush-once'));
    const pendingBefore = await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.pendingCount());
    const commitsBefore = await page.evaluate(() => window.__PNOTE_SYNC_TEST__.commitCount());
    await page.evaluate(() => {
      window.__PNOTE_SYNC_TEST__.startGoogleLogin = async () => {
        window.__PNOTE_SYNC_TEST__.setUser({
          uid: 'google-allowed-test',
          email: 'yohaken@gmail.com',
          emailVerified: true,
          isAnonymous: false,
          providerId: 'google.com',
          providerData: [{ providerId: 'google.com', email: 'yohaken@gmail.com' }],
        });
        return window.__PNOTE_SYNC_TEST__.getUser();
      };
    });
    await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.startGoogleLogin());
    await page.evaluate(() => window.__PNOTE_SYNC_TEST__.setOnline(true));
    await page.waitForFunction(
      (before) => window.__PNOTE_SYNC_TEST__.app.pendingCount() === 0
        || window.__PNOTE_SYNC_TEST__.commitCount() > before,
      commitsBefore,
      { timeout: 15000 },
    );
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => ({
      pending: window.__PNOTE_SYNC_TEST__.app.pendingCount(),
      commits: window.__PNOTE_SYNC_TEST__.commitCount(),
      uid: window.__PNOTE_SYNC_TEST__.getUser()?.uid,
      provider: localStorage.getItem('pnote_auth_provider'),
      localKept: (localStorage.getItem('pnote_local_data') || '').includes('keep-me'),
    }));
    record('uid-switch-flush-once', after.pending === 0 && (after.commits - commitsBefore) === 1 && after.uid === 'google-allowed-test' && pendingBefore >= 1, {
      pendingBefore, commitsBefore, ...after,
    });
  });

  await withPage(browser, {
    base, localData, startLocked: true, initialUser: null, googleUser: ALLOWED_USER,
  }, async (page) => {
    await waitHydrated(page);
    await page.locator('#pin-fallback-btn').click();
    const pinUi = await page.evaluate(() => ({
      blockOn: document.getElementById('auth-pin-block')?.hidden === false,
      fallbackOn: document.getElementById('pin-fallback-btn')?.hidden === false,
    }));
    await page.fill('#auth-pin-input', '2468');
    await page.locator('#pin-login-btn').click();
    await page.waitForFunction(() => document.getElementById('auth-overlay')?.hidden === true, { timeout: 10000 });
    const after = await page.evaluate(() => ({
      overlayHidden: document.getElementById('auth-overlay')?.hidden === true,
      provider: localStorage.getItem('pnote_auth_provider'),
    }));
    record('pin-fallback-ui', pinUi.blockOn && pinUi.fallbackOn && after.overlayHidden, { pinUi, after });
  });

  await withPage(browser, {
    base, localData, startLocked: false, initialUser: ALLOWED_USER, googleUser: ALLOWED_USER,
  }, async (page) => {
    await waitHydrated(page);
    const persist = await page.evaluate(() => ({
      overlayHidden: document.getElementById('auth-overlay')?.hidden === true,
      provider: localStorage.getItem('pnote_auth_provider'),
      unlocked: window.__PNOTE_SYNC_TEST__.app.isPinUnlocked(),
    }));
    record('google-reload-persist', persist.overlayHidden && persist.provider === 'google' && persist.unlocked, persist);
  });

  record('no-live-pin-or-shared-space', forbiddenHits.length === 0, { forbiddenHits: forbiddenHits.slice(0, 5) });
} finally {
  await browser.close();
  await new Promise((r) => server.close(r));
}

fs.writeFileSync(path.join(OUT, 'google-auth-e2e.json'), JSON.stringify(results, null, 2));
if (!results.ok) {
  console.error('\nFAIL test-google-auth-e2e');
  process.exit(1);
}
console.log('\nPASS test-google-auth-e2e');
console.log('shots', results.screenshots);
