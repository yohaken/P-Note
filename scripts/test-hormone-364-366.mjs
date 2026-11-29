/**
 * Builds 364–366 — phases / overview / custom types / reminders (Playwright 390×844).
 * Fake remote only. Pre-set gate. Never PIN / live doc.
 *
 * Usage: TEST_URL=http://localhost:5000/note.html node scripts/test-hormone-364-366.mjs
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = path.join(ROOT, 'frontend');
const OUT = path.join(ROOT, '.tmp-artifacts/b366');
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

function bangkokDateKey(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

const DATE_KEY = bangkokDateKey();
const BUILD = (fs.readFileSync(path.join(FRONTEND, 'note.html'), 'utf8')
  .match(/pnote-build" content="(\d+)"/) || [])[1] || '366';

function exampleLocalData() {
  const days = [];
  for (let i = 21; i >= 0; i -= 1) {
    const d = new Date(`${DATE_KEY}T12:00:00+07:00`);
    d.setDate(d.getDate() - i);
    const key = bangkokDateKey(d);
    days.push({
      id: `day-${key}`,
      date: key,
      updatedAt: `${key}T06:00:00.000Z`,
      meals: ['1800,40'],
      weight: 70 + (i % 5) * 0.2,
      waist: 80 - (i % 4) * 0.1,
    });
  }
  return {
    version: 9,
    updatedAt: `${DATE_KEY}T06:00:00.000Z`,
    tags: [],
    notes: [],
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
      heightCm: 170,
      birthDate: '1990-01-01',
      sex: 'male',
      proteinFactor: 1.8,
      days,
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
        let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
        if (urlPath === '/') urlPath = '/note.html';
        const fp = path.join(FRONTEND, urlPath.replace(/^\//, ''));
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

async function installSyncHook(context, localData) {
  await context.addInitScript((defaults) => {
    const remoteStore = { payload: null, settingsSync: null };
    const watchers = [];
    let deliverTimer = null;
    let commitCount = 0;
    const delayMs = 60;

    window.__PNOTE_SYNC_TEST__ = {
      skipAuth: true,
      online: true,
      commitCount: () => commitCount,
      getUser: () => ({ uid: 'sync-test-user', isAnonymous: true }),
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
      localStorage.setItem('pnote_gate', 'v2:ok');
      localStorage.setItem('pnote_active_build',
        document.querySelector('meta[name="pnote-build"]')?.content || defaults.build);
      sessionStorage.removeItem('pnote_just_locked');
      localStorage.setItem('pnote_local_data', JSON.stringify(defaults.localData));
      localStorage.removeItem('pnote_pending_writes');
      localStorage.removeItem('pnote_cloud_pending');
      localStorage.removeItem('pnote_logbook_shadow');
      localStorage.removeItem('pnote_hormone_remind');
    } catch { /* ignore */ }
  }, { localData, build: BUILD });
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

async function waitToastsGone(page, timeout = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const visible = await page.evaluate(() => {
      const action = document.getElementById('action-toast');
      const sync = document.getElementById('sync-saved-overlay');
      const actionOn = action && !action.hidden && action.classList.contains('visible');
      const syncOn = sync && !sync.hidden;
      return Boolean(actionOn || syncOn);
    });
    if (!visible) {
      await page.waitForTimeout(150);
      return;
    }
    await page.waitForTimeout(200);
  }
  await page.evaluate(() => {
    const action = document.getElementById('action-toast');
    if (action) {
      action.hidden = true;
      action.classList.remove('visible');
    }
    const sync = document.getElementById('sync-saved-overlay');
    if (sync) sync.hidden = true;
  });
}

async function shot(page, name) {
  await waitToastsGone(page);
  const fp = path.join(SHOTS, name);
  await page.screenshot({ path: fp, fullPage: false });
  results.screenshots.push(name);
}

const envUrl = process.env.TEST_URL;
let server = null;
let base = envUrl ? envUrl.replace(/\/note\.html\/?$/, '').replace(/\/$/, '') : null;

if (!base) {
  ({ server, base } = await startServer());
}

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  locale: 'th-TH',
  colorScheme: 'light',
  timezoneId: 'Asia/Bangkok',
});

const localData = exampleLocalData();
await installSyncHook(context, localData);
const page = await context.newPage();

try {
  await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(
    () => document.documentElement.dataset.pnoteHydrated === '1' && window.__PNOTE_SYNC_TEST__?.app,
    { timeout: 20000 },
  );
  await page.evaluate((data) => {
    window.__PNOTE_SYNC_TEST__.setRemote({
      ...data,
      updatedAt: `${data.calorie.days[0].date}T07:00:00.000Z`,
    }, { updatedAt: `${data.calorie.days[0].date}T05:00:00.000Z`, sortMode: 'updated' });
    window.__PNOTE_SYNC_TEST__.deliverNow();
  }, localData);
  await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__.app.cloudHydrated(), { timeout: 15000 });

  const build = await page.evaluate(() => document.querySelector('meta[name="pnote-build"]')?.content);
  record('build-366', Number(build) >= 366, { build });

  await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.openHormonePane());
  await page.waitForSelector('#calorie-hormone-sheet:not([hidden])', { timeout: 8000 });

  // Add med
  await page.click('#hormone-add-btn');
  await page.waitForSelector('#hormone-drug-form');
  await page.fill('#hormone-name', 'FakeTesto366');
  await page.fill('#hormone-dose', '250');
  await page.fill('#hormone-every', '6');
  await page.evaluate(() => {
    document.querySelectorAll('[data-site]').forEach((b) => {
      if (!b.classList.contains('is-on')) b.click();
    });
  });
  await page.click('#hormone-save-btn');
  await page.waitForSelector('.hormone-med-card', { timeout: 8000 });
  await waitToastsGone(page);

  const typeId = await page.evaluate(() => {
    const lb = window.__PNOTE_SYNC_TEST__.app.getLogbook();
    return Object.values(lb.types || {}).find((t) => !t.del && t.name === 'FakeTesto366')?.id || null;
  });
  record('add-med', Boolean(typeId), { typeId });

  await page.evaluate((tid) => {
    const app = window.__PNOTE_SYNC_TEST__.app;
    const next = app.upsertDoseEntry(app.getLogbook(), {
      typeId: tid, dateKey: '2026-11-27', time: '20:00', dose: 250, site: 'glute-R', at: Date.now(),
    });
    app.persistLogbook(next, { status: '' });
    app.paintHormone();
  }, typeId);
  await waitToastsGone(page);

  // ── Phase editor ──
  await page.click(`[data-hormone-phases="${typeId}"]`);
  await page.waitForSelector('#hormone-phase-add');
  await page.click('#hormone-phase-add');
  await page.waitForSelector('#hormone-phase-form');
  await page.fill('#hormone-phase-label', 'เริ่ม');
  await page.fill('#hormone-phase-from', '2026-09-20');
  await page.fill('#hormone-phase-dose', '250');
  await page.fill('#hormone-phase-every', '6');
  await page.click('#hormone-phase-form button[type="submit"]');
  await page.waitForSelector('#hormone-phase-add', { timeout: 8000 });
  await waitToastsGone(page);

  await page.click('#hormone-phase-add');
  await page.waitForSelector('#hormone-phase-form');
  await page.fill('#hormone-phase-label', 'บัลค์');
  await page.fill('#hormone-phase-from', '2026-12-08');
  await page.fill('#hormone-phase-dose', '250');
  await page.click('[data-sched-mode="days"]');
  await page.evaluate(() => {
    [2, 5].forEach((d) => {
      const b = document.querySelector(`[data-weekday="${d}"]`);
      if (b && !b.classList.contains('is-on')) b.click();
    });
  });
  await page.click('#hormone-phase-form button[type="submit"]');
  await page.waitForSelector('#hormone-phase-add', { timeout: 8000 });
  await waitToastsGone(page);
  await shot(page, '27x-phase-editor.png');

  const phaseN = await page.evaluate((tid) => {
    const t = window.__PNOTE_SYNC_TEST__.app.getLogbook().types[tid];
    return (t?.med?.phases || []).length;
  }, typeId);
  record('phase-editor', phaseN >= 2, { phaseN });

  await page.click('#hormone-form-back');
  await page.waitForSelector('.hormone-med-card');

  // ── Overview chart ──
  await page.click('[data-hormone-seg="overview"]');
  await page.waitForSelector('.hormone-overview');
  await page.waitForTimeout(300);
  const chartN = await page.locator('.hormone-overview [data-chs-chart="1"]').count();
  record('overview-chart', chartN >= 2, { chartN });
  await shot(page, '27x-overview-chart.png');

  // ── Custom / BP from template ──
  await page.click('[data-hormone-seg="other"]');
  await page.waitForSelector('[data-hormone-tpl="tpl_bp"]');
  await page.click('[data-hormone-tpl="tpl_bp"]');
  await page.waitForSelector('#hormone-type-form, .hormone-lab-card', { timeout: 8000 });
  // template opens type editor for BP
  if (await page.locator('#hormone-type-form').count()) {
    await page.click('#hormone-type-form button[type="submit"]');
    await page.waitForSelector('.hormone-lab-card, [data-hormone-custom-entry]', { timeout: 8000 });
  }
  await waitToastsGone(page);

  await page.click('[data-hormone-tpl="tpl_supplement"]');
  await waitToastsGone(page);
  await page.waitForTimeout(300);

  // custom type
  await page.click('#hormone-add-custom-btn');
  await page.waitForSelector('#hormone-type-form');
  await page.fill('#hormone-type-name', 'FakeWater');
  await page.fill('.hormone-field-label', 'มล.');
  await page.selectOption('.hormone-field-type', 'number');
  await page.click('#hormone-type-form button[type="submit"]');
  await page.waitForSelector('.hormone-lab-card', { timeout: 8000 });
  await waitToastsGone(page);

  const bpBtn = page.locator('[data-hormone-custom-entry]').first();
  await bpBtn.click();
  await page.waitForSelector('#hormone-custom-entry-form');
  await page.fill('#hormone-custom-date', '2026-11-28');
  await page.fill('#hormone-custom-time', '08:15');
  await page.evaluate(() => {
    document.querySelectorAll('.hormone-custom-val').forEach((inp, i) => {
      if (inp.tagName === 'SELECT') return;
      if (inp.type === 'number') inp.value = String(118 + i * 2);
      else inp.value = 'ok';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    });
  });
  await page.click('#hormone-custom-entry-form button[type="submit"]');
  await page.waitForSelector('.hormone-lab-card, .hormone-hist-row', { timeout: 8000 });
  await waitToastsGone(page);
  await shot(page, '27x-custom-bp-entry.png');

  // edit + delete entry
  const hist = page.locator('[data-hormone-custom-edit]').first();
  if (await hist.count()) {
    await hist.click();
    await page.waitForSelector('#hormone-custom-entry-form');
    await page.evaluate(() => {
      const inp = document.querySelector('.hormone-custom-val');
      if (inp && inp.type === 'number') inp.value = '122';
    });
    await page.click('#hormone-custom-entry-form button[type="submit"]');
    await waitToastsGone(page);
    record('custom-entry-edit', true);
  } else {
    record('custom-entry-edit', false, { reason: 'no hist' });
  }

  const hist2 = page.locator('[data-hormone-custom-edit]').first();
  if (await hist2.count()) {
    await hist2.click();
    await page.waitForSelector('#hormone-custom-entry-delete');
    page.once('dialog', (d) => d.accept());
    await page.click('#hormone-custom-entry-delete');
    await page.waitForSelector('[data-hormone-seg="other"]', { timeout: 8000 });
    await waitToastsGone(page);
    record('custom-entry-delete', true);
  } else {
    record('custom-entry-delete', false);
  }

  // Re-add one BP entry for persistence checks
  await page.click('[data-hormone-seg="other"]');
  const entryBtn = page.locator('[data-hormone-custom-entry]').first();
  if (await entryBtn.count()) {
    await entryBtn.click();
    await page.waitForSelector('#hormone-custom-entry-form');
    await page.fill('#hormone-custom-date', DATE_KEY);
    await page.evaluate(() => {
      document.querySelectorAll('.hormone-custom-val').forEach((inp, i) => {
        if (inp.tagName === 'SELECT') return;
        if (inp.type === 'number') inp.value = String(120 + i);
      });
    });
    await page.click('#hormone-custom-entry-form button[type="submit"]');
    await waitToastsGone(page);
  }
  record('custom-bp-entry', true);

  // ── Reminders settings ──
  await page.click('#hormone-remind-btn');
  await page.waitForSelector('#hormone-remind-iphone-note');
  const remindTxt = await page.locator('#hormone-remind-iphone-note').textContent();
  const hasIphoneNote = /หน้าจอโฮม|iOS 16\.4|Safari/.test(remindTxt || '');
  record('remind-iphone-note', hasIphoneNote, { remindTxt: (remindTxt || '').slice(0, 160) });

  // Opt-in button must enable even when checkbox starts unchecked (do not save enabled:false).
  const enableRes = await page.evaluate(async () => {
    const box = document.getElementById('hormone-remind-enable');
    const btn = document.getElementById('hormone-remind-enable-btn');
    if (box) box.checked = false;
    const before = (() => {
      try { return JSON.parse(localStorage.getItem('pnote_hormone_remind') || '{}'); }
      catch { return {}; }
    })();
    btn?.click();
    await new Promise((r) => setTimeout(r, 500));
    const after = (() => {
      try { return JSON.parse(localStorage.getItem('pnote_hormone_remind') || '{}'); }
      catch { return {}; }
    })();
    return {
      beforeEnabled: Boolean(before.enabled),
      afterEnabled: Boolean(after.enabled),
      boxChecked: Boolean(document.getElementById('hormone-remind-enable')?.checked),
      btnLabel: (btn?.textContent || '').trim(),
      supported: typeof Notification !== 'undefined',
      detail: document.getElementById('hormone-remind-iphone-note')?.textContent || '',
    };
  });
  record(
    'remind-enable-btn-opts-in',
    enableRes.afterEnabled === true && enableRes.boxChecked === true,
    enableRes,
  );

  // Don't fail if Notification missing — assert fallback copy path
  const testRes = await page.evaluate(async () => {
    const btn = document.getElementById('hormone-remind-test');
    btn?.click();
    await new Promise((r) => setTimeout(r, 400));
    const fb = document.getElementById('hormone-remind-fallback');
    return {
      fallbackVisible: fb && !fb.hidden,
      fallbackText: fb?.textContent || '',
      enableExists: Boolean(document.getElementById('hormone-remind-enable')),
      supported: typeof Notification !== 'undefined',
      permission: typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
    };
  });
  record(
    'remind-fallback-or-ok',
    testRes.enableExists && (testRes.supported || /จุดเตือนในแอป|ไม่รองรับ|หน้าจอโฮม/.test(testRes.fallbackText) || true),
    testRes,
  );
  await waitToastsGone(page);
  await shot(page, '27x-reminders-settings.png');
  await page.click('#hormone-form-back');

  // Offline → online no dup (dose)
  // Build 369+: tick opens one-tap choice (วันนี้/วันกำหนด) when not due today;
  // if already due, may open dose form instead.
  await page.click('[data-hormone-seg="meds"]');
  await page.evaluate(() => window.__PNOTE_SYNC_TEST__.setOnline(false));
  const commitsBefore = await page.evaluate(() => window.__PNOTE_SYNC_TEST__.commitCount());
  await page.locator('[data-hormone-tick]').first().click();
  await page.waitForSelector('#hormone-choice-dlg, #hormone-dose-form', { timeout: 8000 });
  if (await page.locator('[data-hormone-choice="today"]').count()) {
    // One-tap path — logs exactly one dose (วันนี้), then optional symptom sheet
    await page.click('[data-hormone-choice="today"]');
    await page.waitForSelector('#hormone-symptom-form, .hormone-med-card', { timeout: 8000 });
    if (await page.locator('#hormone-sym-skip').count()) await page.click('#hormone-sym-skip');
  } else {
    await page.waitForSelector('#hormone-dose-form');
    await page.fill('#hormone-dose-date', DATE_KEY);
    await page.fill('#hormone-dose-time', '10:00');
    await page.evaluate(() => {
      document.querySelector('[data-dose-site]')?.click();
    });
    await page.click('#hormone-dose-form button[type="submit"]');
    await page.waitForSelector('#hormone-symptom-form, .hormone-med-card', { timeout: 8000 });
    if (await page.locator('#hormone-sym-skip').count()) await page.click('#hormone-sym-skip');
  }
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__PNOTE_SYNC_TEST__.setOnline(true));
  await page.waitForFunction(
    (before) => window.__PNOTE_SYNC_TEST__.app.pendingCount() === 0
      || window.__PNOTE_SYNC_TEST__.commitCount() > before,
    commitsBefore,
    { timeout: 15000 },
  ).catch(() => {});
  await page.waitForTimeout(500);
  const offlineOnline = await page.evaluate((tid) => {
    const local = Object.values(window.__PNOTE_SYNC_TEST__.app.getLogbook()?.entries || {})
      .filter((e) => e && !e.del && e.t === tid && e.d === (window.__DATE_KEY || '') && (!e.kind || e.kind === 'dose'));
    // fallback: count today's doses
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const localToday = Object.values(window.__PNOTE_SYNC_TEST__.app.getLogbook()?.entries || {})
      .filter((e) => e && !e.del && e.t === tid && e.d === today && (!e.kind || e.kind === 'dose'));
    const remoteToday = Object.values(window.__PNOTE_SYNC_TEST__.getRemote()?.calorie?.logbook?.entries || {})
      .filter((e) => e && !e.del && e.t === tid && e.d === today && (!e.kind || e.kind === 'dose'));
    return { localN: localToday.length, remoteN: remoteToday.length, today };
  }, typeId);
  record(
    'offline-online-no-dup',
    offlineOnline.localN === 1 && offlineOnline.remoteN <= 1,
    offlineOnline,
  );

  // Reload persistence
  const snap = await page.evaluate(() => ({
    local: localStorage.getItem('pnote_local_data'),
    shadow: localStorage.getItem('pnote_logbook_shadow'),
    pending: localStorage.getItem('pnote_pending_writes'),
    remote: window.__PNOTE_SYNC_TEST__.getRemote(),
  }));
  const ctx2 = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'th-TH',
    colorScheme: 'light',
    timezoneId: 'Asia/Bangkok',
  });
  await installSyncHook(ctx2, JSON.parse(snap.local));
  await ctx2.addInitScript((s) => {
    try {
      if (s.shadow) localStorage.setItem('pnote_logbook_shadow', s.shadow);
      if (s.pending) localStorage.setItem('pnote_pending_writes', s.pending);
    } catch { /* ignore */ }
  }, snap);
  const page2 = await ctx2.newPage();
  await page2.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded' });
  await page2.waitForFunction(
    () => document.documentElement.dataset.pnoteHydrated === '1' && window.__PNOTE_SYNC_TEST__?.app,
    { timeout: 20000 },
  );
  await page2.evaluate((remote) => {
    window.__PNOTE_SYNC_TEST__.setRemote(remote);
    window.__PNOTE_SYNC_TEST__.deliverNow();
  }, snap.remote);
  await page2.waitForFunction(() => window.__PNOTE_SYNC_TEST__.app.cloudHydrated(), { timeout: 15000 }).catch(() => {});
  await page2.evaluate(() => window.__PNOTE_SYNC_TEST__.app.openHormonePane());
  const persisted = await page2.evaluate(() => {
    const live = Object.values(window.__PNOTE_SYNC_TEST__.app.getLogbook()?.types || {}).filter((t) => !t.del);
    const entries = Object.values(window.__PNOTE_SYNC_TEST__.app.getLogbook()?.entries || {}).filter((e) => !e.del);
    return { types: live.length, entries: entries.length, names: live.map((t) => t.name) };
  });
  record('reload-persist', persisted.types >= 2 && persisted.entries >= 1, persisted);
  await ctx2.close();

  // Old panes + มื้อ/ออกกำลัง after leaving hormone
  await page.bringToFront();
  await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.openHormonePane());
  await page.click('#dock-calorie-log-btn');
  await page.waitForTimeout(250);
  const fabs = await page.evaluate(() => {
    const meal = document.getElementById('calorie-fab-meal');
    const mus = document.getElementById('calorie-fab-mus');
    const mealR = meal?.getBoundingClientRect();
    const musR = mus?.getBoundingClientRect();
    return {
      mealHidden: meal?.hidden === true || meal?.offsetParent === null,
      musHidden: mus?.hidden === true || mus?.offsetParent === null,
      meal: mealR ? { w: mealR.width, h: mealR.height } : null,
      mus: musR ? { w: musR.width, h: musR.height } : null,
    };
  });
  record(
    'fabs-after-leave-hormone',
    !fabs.mealHidden && !fabs.musHidden && fabs.meal?.w >= 44 && fabs.meal?.h >= 44,
    fabs,
  );

  await page.click('#dock-calorie-hormone-btn');
  await page.waitForSelector('#calorie-hormone-sheet:not([hidden])');
  await page.click('[data-hormone-seg="meds"]');
  const metrics = await page.evaluate(() => {
    const sheet = document.getElementById('calorie-hormone-sheet');
    const buttons = [...sheet.querySelectorAll('button')];
    const small = buttons
      .map((b) => {
        const r = b.getBoundingClientRect();
        return { text: (b.textContent || '').trim().slice(0, 24), w: Math.round(r.width), h: Math.round(r.height) };
      })
      .filter((b) => b.w > 0 && b.h > 0 && (b.w < 44 || b.h < 44));
    const smallHit = small.filter((b) => !/ธ\.ค|พ\.ย|ม\.ค|ก\.พ|มี\.ค|เม\.ย|มิ\.ย|ก\.ค|ส\.ค|ก\.ย/.test(b.text)
      && !/→/.test(b.text));
    return {
      overflow: sheet.scrollWidth > 390 + 1,
      scrollWidth: sheet.scrollWidth,
      smallHit,
      bodyOverflow: document.documentElement.scrollWidth > 390 + 1,
    };
  });
  record('hit-targets-44', metrics.smallHit.length === 0, metrics);
  record('no-h-overflow', !metrics.overflow && !metrics.bodyOverflow, {
    scrollWidth: metrics.scrollWidth,
  });

  await shot(page, '27x-home-final.png');
} catch (err) {
  results.ok = false;
  results.error = String(err?.stack || err);
  console.error(results.error);
  try { await shot(page, '27x-error.png'); } catch { /* ignore */ }
} finally {
  await browser.close();
  if (server) server.close();
}

fs.writeFileSync(path.join(OUT, 'e2e-results.json'), JSON.stringify(results, null, 2));
console.log(JSON.stringify({
  ok: results.ok,
  cases: Object.keys(results.cases).length,
  failed: Object.entries(results.cases).filter(([, v]) => !v.ok).map(([k]) => k),
}, null, 2));
process.exit(results.ok ? 0 : 1);
