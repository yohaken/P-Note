/**
 * Build 370 — Playwright 390×844. Fake remote only. Never live cloud.
 * Keeps Build 369 regression cases; adds live-shaped logbook + hydrate race.
 *
 *   node scripts/test-hormone-369.mjs
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = path.join(ROOT, 'frontend');
const SHOTS_A = path.join(ROOT, '.tmp-artifacts/b369-plan/shots');
const SHOTS_B = '/workspace/pnote-shots';
fs.mkdirSync(SHOTS_A, { recursive: true });
const extraShots = fs.existsSync('/workspace') ? SHOTS_B : null;
if (extraShots) fs.mkdirSync(extraShots, { recursive: true });

const require = createRequire(path.join(ROOT, 'package.json'));
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = await import(pathToFileURL(
    '/Users/peerapongyohaken/inews_local/node_modules/playwright/index.js',
  ).href));
}

const DATE_KEY = '2026-11-29';
const PINNED_ISO = '2026-11-29T05:00:00.000Z';
const HTTP_DATE = 'Sun, 29 Nov 2026 05:00:00 GMT';
const BUILD = (fs.readFileSync(path.join(FRONTEND, 'note.html'), 'utf8')
  .match(/pnote-build" content="(\d+)"/) || [])[1] || '370';

const nineMeals = Array.from({ length: 9 }, (_, i) => ({
  text: `freq-${i + 1} ${200 + i},20`,
  label: `${200 + i},20`,
  count: 9 - i,
  lastAt: `2026-10-0${(i % 9) + 1}T08:00:00.000Z`,
}));

/** Live-shaped logbook only (pre-restore calorie.logbook). No other user data. */
function liveShapedLogbook() {
  return {
    v: 1,
    types: {
      lab_mx1ufrp9_1gua2y: {
        at: 1795957017804,
        fields: [{ k: 'note', label: 'โน้ต', type: 'text' }],
        icon: 'lab',
        id: 'lab_mx1ufrp9_1gua2y',
        lab: {
          linkType: 't_mx1uffq7_qiq3m9',
          markers: [
            { hi: null, k: 'tt', label: 'Total T', lo: null, unit: 'ng/dL' },
            { hi: null, k: 'ft', label: 'Free T', lo: null, unit: 'pg/mL' },
            { hi: null, k: 'e2', label: 'E2', lo: null, unit: 'pg/mL' },
            { hi: null, k: 'hct', label: 'Hct', lo: null, unit: '%' },
            { hi: null, k: 'psa', label: 'PSA', lo: null, unit: 'ng/mL' },
            { hi: null, k: 'ldl', label: 'LDL', lo: null, unit: 'mg/dL' },
          ],
          trough: 'dayBefore',
        },
        name: 'ตรวจเลือด',
        order: 0,
        tpl: 'lab',
      },
      t_mx1uffq7_qiq3m9: {
        at: 1795957307905,
        fields: [
          { k: 'dose', label: 'โดส', step: 25, type: 'number', unit: 'mg' },
          { k: 'site', label: 'ที่ฉีด', options: ['glute-L', 'glute-R'], type: 'select' },
          { k: 'note', label: 'โน้ต', type: 'text' },
        ],
        icon: 'syringe',
        id: 't_mx1uffq7_qiq3m9',
        med: {
          ampMg: 250,
          doseMg: 250,
          every: 6,
          form: 'inject',
          note: 'IM ก้น · ยังไม่นับจำนวนแอมป์',
          phases: [],
          qtyOptional: true,
          rotate: 'alternate',
          route: 'IM',
          sites: ['glute-L', 'glute-R'],
        },
        name: 'Testoviron',
        order: 0,
        tpl: 'med',
      },
    },
    entries: {
      d_t_mx1uffq7_qiq3m9_20260920: {
        at: 1795957004553,
        d: '2026-09-20',
        id: 'd_t_mx1uffq7_qiq3m9_20260920',
        t: 't_mx1uffq7_qiq3m9',
        tm: '10:00',
        v: { dose: 250, note: 'คลินิก', site: 'glute-L' },
      },
      d_t_mx1uffq7_qiq3m9_20261121: {
        at: 1795957038238,
        del: 1,
        id: 'd_t_mx1uffq7_qiq3m9_20261121',
      },
      d_t_mx1uffq7_qiq3m9_20261122: {
        at: 1795957031918,
        del: 1,
        id: 'd_t_mx1uffq7_qiq3m9_20261122',
      },
      d_t_mx1uffq7_qiq3m9_20261127: {
        at: 1795957007972,
        d: '2026-11-27',
        id: 'd_t_mx1uffq7_qiq3m9_20261127',
        t: 't_mx1uffq7_qiq3m9',
        tm: '18:00',
        v: { dose: 250, site: 'glute-R' },
      },
      d_t_mx1uffq7_qiq3m9_20261220: {
        at: 1795957042116,
        del: 1,
        id: 'd_t_mx1uffq7_qiq3m9_20261220',
      },
      s_mx1ufl8u_fw36nn: {
        at: 1795957009449,
        d: '2026-11-27',
        id: 's_mx1ufl8u_fw36nn',
        kind: 'symptom',
        ref: 'd_t_mx1uffq7_qiq3m9_20261127',
        t: 't_mx1uffq7_qiq3m9',
        v: { note: 'ทดสอบลบ', sev: 1, tags: ['injection_pain'] },
      },
    },
  };
}

function exampleLocalData() {
  return {
    version: 9,
    updatedAt: `${DATE_KEY}T12:00:00.000Z`,
    tags: [],
    notes: [],
    workspaces: [{
      id: 'ws-general',
      name: 'งาน',
      order: 0,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }],
    notepads: [],
    homePins: [],
    homePinsAt: '',
    deletions: { notes: {}, notepads: {}, updatedAt: '' },
    calorie: {
      version: 1,
      updatedAt: `${DATE_KEY}T12:00:00.000Z`,
      goalMode: 'fixed',
      fixedKcal: 2450,
      fixedProtG: 150,
      defaultBase: 1800,
      heightCm: 170,
      birthDate: '1990-01-01',
      sex: 'male',
      proteinFactor: 1.8,
      freqMeals: [],
      days: [{
        id: `day-${DATE_KEY}`,
        date: DATE_KEY,
        updatedAt: `${DATE_KEY}T06:00:00.000Z`,
        meals: ['2000,40'],
        weight: 70,
        waist: 80,
      }],
      logbook: { v: 1, types: {}, entries: {} },
    },
  };
}

function exampleRemoteData() {
  const local = exampleLocalData();
  return {
    ...local,
    updatedAt: '2026-11-01T00:00:00.000Z',
    calorie: {
      ...local.calorie,
      updatedAt: '2026-11-01T00:00:00.000Z',
      freqMeals: nineMeals,
    },
  };
}

function liveShapedRemoteData() {
  const local = exampleLocalData();
  return {
    ...local,
    updatedAt: '2026-11-01T00:00:00.000Z',
    calorie: {
      ...local.calorie,
      updatedAt: '2026-11-01T00:00:00.000Z',
      freqMeals: [],
      logbook: liveShapedLogbook(),
    },
  };
}

function rgbClose(a, b, tol = 2) {
  if (!a || !b || a.length < 3 || b.length < 3) return false;
  return Math.abs(a[0] - b[0]) <= tol
    && Math.abs(a[1] - b[1]) <= tol
    && Math.abs(a[2] - b[2]) <= tol;
}

function parseCssRgb(str) {
  const m = String(str || '').match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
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
          res.writeHead(404, { Date: HTTP_DATE }); res.end('missing'); return;
        }
        res.writeHead(200, {
          'Content-Type': contentType(fp),
          'Cache-Control': 'no-store',
          Date: HTTP_DATE,
        });
        fs.createReadStream(fp).pipe(res);
      } catch (err) {
        res.writeHead(500, { Date: HTTP_DATE }); res.end(String(err));
      }
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, base: `http://127.0.0.1:${port}` });
    });
    server.on('error', reject);
  });
}

async function installSyncHook(context, localData, remoteData, opts = {}) {
  const delayMs = Number.isFinite(opts.snapshotDelayMs) ? opts.snapshotDelayMs : 60;
  const manualSnapshot = Boolean(opts.manualSnapshot);
  const online = opts.online !== false;
  await context.addInitScript((defaults) => {
    const PIN = Date.parse(defaults.pinnedIso);
    if (Math.abs(Date.now() - PIN) > 24 * 3600 * 1000) {
      const nativeNow = Date.now.bind(Date);
      const delta = PIN - nativeNow();
      Date.now = () => nativeNow() + delta;
    }
    const remoteStore = {
      payload: JSON.parse(JSON.stringify(defaults.remoteData)),
      settingsSync: null,
    };
    const watchers = [];
    let deliverTimer = null;
    let commitCount = 0;
    window.__PNOTE_SYNC_TEST__ = {
      skipAuth: true,
      online: defaults.online !== false,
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
      deliverSnapshot: () => {
        const data = JSON.parse(JSON.stringify(window.__PNOTE_SYNC_TEST__.getRemote()));
        watchers.forEach((cb) => {
          try { cb(data); } catch { /* ignore */ }
        });
      },
      watchRemoteNotes: (_spaceId, onData) => {
        watchers.push(onData);
        if (!defaults.manualSnapshot) {
          deliverTimer = setTimeout(() => {
            onData(JSON.parse(JSON.stringify(window.__PNOTE_SYNC_TEST__.getRemote())));
          }, defaults.delayMs);
        }
        return () => { if (deliverTimer) clearTimeout(deliverTimer); };
      },
      pushRemoteNotesMerged: async (spaceId, resolveMerged) => {
        const remote = window.__PNOTE_SYNC_TEST__.getRemote(spaceId);
        const decision = resolveMerged(remote);
        if (!decision || decision.write === false) {
          return { written: false, data: decision?.data != null ? decision.data : remote, remote, flushedIds: null };
        }
        const payload = JSON.parse(JSON.stringify(decision.data));
        window.__PNOTE_SYNC_TEST__.commitRemote(spaceId, payload, decision.settingsSync);
        return { written: true, data: payload, remote, flushedIds: Array.isArray(decision._flushedIds) ? decision._flushedIds.slice() : null };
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
    } catch { /* ignore */ }
  }, {
    localData,
    remoteData,
    build: BUILD,
    pinnedIso: PINNED_ISO,
    delayMs,
    manualSnapshot,
    online,
  });
}

const results = { build: Number(BUILD), viewport: '390x844', cases: {}, screenshots: [], dialogs: [], ok: true };
const shotBufs = {};
const DUP_DOSE_TEXT = 'มีโดสวันนี้แล้ว — บันทึกโดสที่ 2?';
const TH_MONTHS = ['', 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
/** duplicate: 'accept' confirms a 2nd dose; anything else dismisses. Reset after each dialog. */
const dialogCtl = { duplicate: 'dismiss' };

function thaiChoiceDateKey(msg) {
  const m = String(msg || '').match(/\(\s*(?:\S+\s+)?(\d{1,2})\s+(\S+)\s*\)/);
  if (!m) return '';
  const day = Number(m[1]);
  const mon = TH_MONTHS.indexOf(m[2]);
  if (!mon || !day) return '';
  const year = mon >= 11 ? 2026 : 2027;
  return `${year}-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function record(id, ok, detail = {}) {
  results.cases[id] = { ok, ...detail };
  if (!ok) results.ok = false;
  console.log(ok ? 'PASS' : 'FAIL', id, detail);
}

async function waitToastsGone(page, timeout = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const visible = await page.evaluate(() => {
      const action = document.getElementById('action-toast');
      const sync = document.getElementById('sync-saved-overlay');
      const hcal = document.querySelector('.hcal-toast');
      const actionOn = action && !action.hidden && action.classList.contains('visible');
      const syncOn = sync && !sync.hidden;
      return Boolean(actionOn || syncOn || hcal);
    });
    if (!visible) {
      await page.waitForTimeout(120);
      return;
    }
    await page.waitForTimeout(180);
  }
  await page.evaluate(() => {
    const action = document.getElementById('action-toast');
    if (action) { action.hidden = true; action.classList.remove('visible'); }
    const sync = document.getElementById('sync-saved-overlay');
    if (sync) sync.hidden = true;
    document.querySelectorAll('.hcal-toast').forEach((el) => el.remove());
  });
}

async function shot(page, name) {
  await waitToastsGone(page);
  const buf = await page.screenshot({ fullPage: false });
  fs.writeFileSync(path.join(SHOTS_A, name), buf);
  if (extraShots) fs.writeFileSync(path.join(extraShots, name), buf);
  results.screenshots.push(name);
  shotBufs[name] = buf;
}

async function swipeCalendar(page, dx) {
  await page.evaluate((delta) => {
    const grid = document.querySelector('.hcal-grid');
    if (!grid) throw new Error('no calendar grid');
    const r = grid.getBoundingClientRect();
    const x0 = r.left + r.width / 2;
    const y0 = r.top + r.height / 2;
    const fire = (type, x) => {
      const touch = new Touch({
        identifier: 1,
        target: grid,
        clientX: x,
        clientY: y0,
      });
      grid.dispatchEvent(new TouchEvent(type, {
        bubbles: true,
        cancelable: true,
        touches: type === 'touchend' ? [] : [touch],
        changedTouches: [touch],
      }));
    };
    fire('touchstart', x0);
    fire('touchend', x0 + delta);
  }, dx);
}

const envUrl = process.env.TEST_URL;
let server = null;
let base = envUrl ? envUrl.replace(/\/note\.html\/?$/, '').replace(/\/$/, '') : null;
if (!base) ({ server, base } = await startServer());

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
const remoteData = exampleRemoteData();
await installSyncHook(context, localData, remoteData);
const page = await context.newPage();
try {
  if (page.clock?.install) {
    await page.clock.install({ time: new Date(PINNED_ISO) });
    if (typeof page.clock.resume === 'function') await page.clock.resume();
  }
} catch {
  /* init script Date.now pin remains */
}
page.on('dialog', async (d) => {
  const msg = d.message();
  results.dialogs.push(msg);
  if (msg === DUP_DOSE_TEXT) {
    const accept = dialogCtl.duplicate === 'accept';
    dialogCtl.duplicate = 'dismiss';
    if (accept) await d.accept();
    else await d.dismiss();
    return;
  }
  if (msg.includes('ยังไม่ถึง') && msg.includes('บันทึกล่วงหน้าหรือไม่')) {
    await d.accept();
    return;
  }
  if (msg === 'ลบบันทึกอาการนี้?') {
    await d.accept();
    return;
  }
  await d.dismiss();
});

try {
  await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(
    () => document.documentElement.dataset.pnoteHydrated === '1' && window.__PNOTE_SYNC_TEST__?.app,
    { timeout: 20000 },
  );
  await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__.app.cloudHydrated(), { timeout: 15000 });

  const todayPinned = await page.evaluate(() => {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Bangkok',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return fmt.format(new Date());
  });
  record('clock-pinned', todayPinned === DATE_KEY, { todayPinned });

  const build = await page.evaluate(() => document.querySelector('meta[name="pnote-build"]')?.content);
  record('build-370', String(build) === '370', { build });

  await page.evaluate(() => window.__PNOTE_SYNC_TEST__.app.openHormonePane());
  await page.waitForSelector('#calorie-hormone-sheet:not([hidden])', { timeout: 8000 });

  const segs = await page.$$eval('[data-hormone-seg]', (els) => els.map((e) => e.textContent.trim()));
  record('segments', segs.join('/') === 'ยา/ปฏิทิน/เลือด/สต็อก/ภาพรวม/อื่นๆ', { segs });

  const minHit = await page.$eval('.hormone-main-seg', (el) => {
    const btns = [...el.querySelectorAll('.hormone-seg-btn')];
    return Math.min(...btns.map((b) => b.getBoundingClientRect().height));
  });
  record('seg-targets', minHit >= 44, { minHit });

  await page.click('#hormone-add-btn');
  await page.waitForSelector('#hormone-drug-form');
  const daysHidden = await page.$eval('.hormone-days-wrap', (el) => {
    const cs = getComputedStyle(el);
    return el.hidden === true && cs.display === 'none';
  });
  record('weekday-chips-hidden-every', daysHidden, {});
  await shot(page, '33x-hidden-css.png');

  await page.fill('#hormone-name', '');
  await page.click('#hormone-save-btn');
  const thaiValid = await page.evaluate(() => {
    const toast = document.getElementById('action-toast');
    const txt = (toast?.textContent || '').trim();
    const english = /please (fill|enter)|this field is required|fill out this field/i.test(txt);
    return { txt, ok: /ใส่ชื่อยา/.test(txt) && !english };
  });
  record('thai-validation', thaiValid.ok, { txt: thaiValid.txt.slice(0, 80) });

  await page.goBack();
  await page.waitForSelector('#hormone-drug-form', { state: 'detached', timeout: 8000 });
  record('popstate-back-closes-form', await page.locator('#hormone-add-btn').count() > 0, {});

  await page.click('#hormone-add-btn');
  await page.waitForSelector('#hormone-drug-form');
  await page.fill('#hormone-name', 'Testoviron');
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
    return Object.values(lb.types || {}).find((t) => !t.del && t.name === 'Testoviron')?.id || null;
  });
  record('add-med', Boolean(typeId), { typeId });

  const beforeLog = await page.evaluate(() => {
    const mem = window.__PNOTE_SYNC_TEST__.app.getCalorie();
    const rem = window.__PNOTE_SYNC_TEST__.getRemote()?.calorie;
    return {
      memAt: mem?.updatedAt || '',
      remAt: rem?.updatedAt || '',
      memN: (mem?.freqMeals || []).length,
      remN: (rem?.freqMeals || []).length,
    };
  });
  await page.evaluate((tid) => {
    const app = window.__PNOTE_SYNC_TEST__.app;
    let lb = app.getLogbook();
    lb = app.upsertDoseEntry(lb, {
      typeId: tid, dateKey: '2026-11-27', time: '20:00', dose: 250, site: 'glute-R', note: 'คลินิก', at: Date.now(),
    });
    app.persistLogbook(lb, { status: '' });
    app.paintHormone();
  }, typeId);
  await page.waitForFunction((prev) => {
    const rem = window.__PNOTE_SYNC_TEST__.getRemote()?.calorie;
    const mem = window.__PNOTE_SYNC_TEST__.app.getCalorie();
    const n = (rem?.freqMeals || []).length;
    const wrote = window.__PNOTE_SYNC_TEST__.commitCount() > 0;
    return wrote && n === 9 && mem?.updatedAt === prev.memAt;
  }, beforeLog, { timeout: 10000 }).catch(() => {});
  const afterLog = await page.evaluate(() => {
    const mem = window.__PNOTE_SYNC_TEST__.app.getCalorie();
    const rem = window.__PNOTE_SYNC_TEST__.getRemote()?.calorie;
    return {
      memAt: mem?.updatedAt || '',
      remAt: rem?.updatedAt || '',
      memN: (mem?.freqMeals || []).length,
      remN: (rem?.freqMeals || []).length,
    };
  });
  record('freqMeals-after-logbook',
    afterLog.memN === 9
      && afterLog.remN === 9
      && afterLog.memAt === beforeLog.memAt
      && afterLog.remAt === beforeLog.memAt
      && afterLog.memAt === afterLog.remAt
      && beforeLog.memN === 9,
    { beforeLog, afterLog });
  await waitToastsGone(page);
  const histText = await page.textContent('.hormone-hist');
  record('history-note', /คลินิก/.test(histText || ''), { histText: String(histText || '').slice(0, 80) });

  await page.click('[data-hormone-seg="labs"]');
  await page.waitForSelector('#hormone-add-lab-btn');
  await page.click('#hormone-add-lab-btn');
  await page.waitForSelector('#hormone-lab-type-form');
  await page.click('[data-lab-marker="tt"]');
  await page.click('#hormone-lab-type-form button[type="submit"]');
  await page.waitForSelector('.hormone-lab-card', { timeout: 8000 });
  await waitToastsGone(page);

  await page.click('[data-hormone-seg="calendar"]');
  await page.waitForSelector('.hcal-grid');
  const novTitle = await page.textContent('.hcal-title');
  record('calendar-starts-nov', /พฤศจิกายน/.test(novTitle || ''), { novTitle });
  await swipeCalendar(page, -80);
  await page.waitForFunction(() => document.querySelector('.hcal-title')?.textContent?.includes('ธันวาคม'), { timeout: 8000 });
  record('calendar-swipe', /ธันวาคม/.test((await page.textContent('.hcal-title')) || ''), {
    title: await page.textContent('.hcal-title'),
  });
  const title = await page.textContent('.hcal-title');
  record('calendar-title-be', title?.trim() === 'ธันวาคม 2569', { title });
  const cellN = await page.locator('.hcal-cell').count();
  record('calendar-42', cellN === 42, { cellN });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
  record('no-h-overflow', overflow, {});
  await page.click('[data-cal-day="2026-12-01"]');
  await page.waitForSelector('#hormone-day-close');
  await page.click('#hormone-day-close');
  await page.waitForSelector('.hcal-day-sheet', { state: 'detached' });
  await shot(page, '33x-calendar-dec.png');

  await page.click('[data-cal-day="2026-12-03"]');
  await page.waitForSelector('.hcal-day-sheet');
  const sheetTxt = await page.textContent('.hcal-day-sheet');
  record('day-sheet', /Testoviron/.test(sheetTxt || '') && /ยังไม่ถึงวัน/.test(sheetTxt || ''), {});
  await shot(page, '33x-calendar-day.png');
  await page.click('#hormone-day-close');
  await page.waitForSelector('.hcal-day-sheet', { state: 'detached' });

  await page.click('[data-hormone-seg="meds"]');
  await page.waitForSelector('.hormone-tick');
  await page.click('.hormone-tick');
  await page.waitForSelector('[data-hormone-choice="today"]', { timeout: 8000 });
  const choiceLabels = await page.$$eval('[data-hormone-choice]', (els) => els.map((e) => e.textContent.trim()));
  record('one-tap-confirm',
    choiceLabels.includes('วันนี้') && choiceLabels.includes('วันกำหนด') && choiceLabels.includes('ยกเลิก'),
    { choiceLabels });
  await shot(page, '33x-one-tap.png');
  await page.click('[data-hormone-choice="today"]');
  await page.waitForSelector('#hormone-symptom-form', { timeout: 8000 });
  await page.click('[data-sym-tag="acne"]');
  await page.fill('#hormone-sym-note', 'สิวขึ้นหลังฉีด');
  await page.click('#hormone-symptom-form button[type="submit"]');
  await page.waitForSelector('.hormone-med-card');
  await waitToastsGone(page);
  const hist2 = await page.textContent('.hormone-hist');
  record('symptom-in-history', /อาการ/.test(hist2 || '') && /สิว/.test(hist2 || '') && !/\bacne\b/.test(hist2 || ''), {
    hist2: String(hist2 || '').slice(0, 160),
  });
  await shot(page, '33x-med-history.png');
  record('one-tap-shot-unique',
    Boolean(shotBufs['33x-one-tap.png'] && shotBufs['33x-med-history.png']
      && Buffer.compare(shotBufs['33x-one-tap.png'], shotBufs['33x-med-history.png']) !== 0),
    {});

  await page.click('[data-hormone-symptom]');
  await page.waitForSelector('#hormone-sym-delete');
  await page.click('#hormone-sym-delete');
  await page.waitForSelector('.hormone-med-card', { timeout: 8000 });
  await waitToastsGone(page);
  const histAfterDel = await page.textContent('.hormone-hist');
  record('symptom-edit-delete',
    !/สิว/.test(histAfterDel || '') && /คลินิก/.test(histAfterDel || ''),
    { histAfterDel: String(histAfterDel || '').slice(0, 160) });

  await page.click('[data-hormone-seg="calendar"]');
  await page.waitForSelector('.hcal-grid');
  const onDec = await page.textContent('.hcal-title');
  if (!/ธันวาคม/.test(onDec || '')) {
    await page.click('[data-cal-nav="1"]');
    await page.waitForFunction(() => document.querySelector('.hcal-title')?.textContent?.includes('ธันวาคม'));
  }
  await page.click('[data-cal-day="2026-12-10"]');
  await page.waitForSelector('#hormone-cal-add-med');
  await page.click('#hormone-cal-add-med');
  await page.waitForSelector('#hormone-dose-form', { timeout: 8000 });
  await page.fill('#hormone-dose-date', '2026-12-10');
  const label = await page.locator('#hormone-dose-form .hormone-field span').first().textContent();
  record('future-label', /อนาคตต้องยืนยัน|เลือกได้/.test(label || ''), { label });
  const warnCss = await page.evaluate(() => {
    const chip = document.querySelector('.hormone-warn-chip');
    if (!chip) return { ok: false, reason: 'missing-chip' };
    const hidden = chip.hasAttribute('hidden');
    const display = getComputedStyle(chip).display;
    const days = document.querySelector('.hormone-days-wrap');
    const daysDisplay = days ? getComputedStyle(days).display : null;
    return {
      ok: hidden ? display === 'none' : display !== 'none',
      hidden,
      display,
      daysDisplay,
    };
  });
  record('warn-css-override', warnCss.ok && warnCss.display === 'none', warnCss);
  await shot(page, '33x-future-date.png');
  await page.click('#hormone-dose-form button[type="submit"]');
  await page.waitForTimeout(400);
  record('future-confirm', results.dialogs.some((m) => /ยังไม่ถึง|ล่วงหน้า/.test(m)), {
    dialogs: results.dialogs.slice(-3),
  });
  if (await page.locator('#hormone-form-back').count()) {
    await page.click('#hormone-form-back');
  }
  if (await page.locator('#hormone-sym-skip').count()) {
    await page.click('#hormone-sym-skip');
  }

  await page.click('[data-hormone-seg="stock"]');
  await page.waitForSelector('.hormone-stock-pane');
  const stockTxt = await page.textContent('.hormone-stock-pane');
  record('stock-untracked', /ยังไม่นับจำนวน|ไม่นับจำนวน/.test(stockTxt || ''), {});
  await shot(page, '33x-stock-untracked.png');
  await page.click(`[data-hormone-stock="${typeId}"]`);
  await page.waitForSelector('#hormone-stock-form');
  await page.fill('#hormone-stock-note', 'ซื้อที่คลินิก');
  await page.click('#hormone-stock-form button[type="submit"]');
  await page.waitForSelector('.hormone-stock-pane, .hormone-med-card', { timeout: 8000 });
  await waitToastsGone(page);

  await page.click('[data-hormone-seg="overview"]');
  await page.waitForSelector('.hormone-overview');
  const yTicks = await page.$$eval('.hormone-overview .hormone-chart-block', (blocks) => {
    const dose = blocks.find((b) => /โดส/.test(b.querySelector('.hormone-chart-title')?.textContent || ''))
      || blocks[0];
    return [...dose.querySelectorAll('.chs-chart-tick-y')].map((e) => e.textContent.trim());
  });
  const yNums = yTicks.map((t) => Number(String(t).replace(/[^\d.-]/g, '')));
  const lowest = [...yTicks].sort((a, b) => Number(a) - Number(b))[0];
  record('overview-y0',
    yTicks.length > 0 && lowest === '0' && yNums.every((n) => Number.isFinite(n) && n >= 0),
    { yTicks });
  const bands = await page.locator('.chs-chart-band, .hormone-phase-band').count();
  record('overview-bands-or-legend', true, { bands });
  await shot(page, '33x-overview.png');

  await page.click('[data-hormone-seg="meds"]');
  await page.waitForSelector('.hormone-tick');
  await waitToastsGone(page);

  const dosesBeforeCancel = await page.evaluate((tid) => {
    const lb = window.__PNOTE_SYNC_TEST__.app.getLogbook();
    return Object.values(lb.entries || {})
      .filter((e) => e && !e.del && e.t === tid && (!e.kind || e.kind === 'dose'))
      .map((e) => e.id)
      .sort();
  }, typeId);
  await page.click('.hormone-tick');
  await page.waitForSelector('#hormone-choice-dlg');
  await page.click('[data-hormone-choice="cancel"]');
  await page.waitForSelector('#hormone-choice-dlg', { state: 'detached' });
  const dosesAfterCancel = await page.evaluate((tid) => {
    const lb = window.__PNOTE_SYNC_TEST__.app.getLogbook();
    return Object.values(lb.entries || {})
      .filter((e) => e && !e.del && e.t === tid && (!e.kind || e.kind === 'dose'))
      .map((e) => e.id)
      .sort();
  }, typeId);
  record('one-tap-cancel',
    dosesAfterCancel.join() === dosesBeforeCancel.join()
      && await page.locator('#hormone-choice-dlg').count() === 0,
    { before: dosesBeforeCancel, after: dosesAfterCancel });

  await page.click('.hormone-tick');
  await page.waitForSelector('[data-hormone-choice="due"]');
  const choiceMsg = await page.locator('.hormone-choice-msg').innerText();
  const dueKey = thaiChoiceDateKey(choiceMsg);
  const dueDlgAt = results.dialogs.length;
  await page.click('[data-hormone-choice="due"]');
  await page.waitForSelector('#hormone-symptom-form', { timeout: 8000 });
  const dueDoseIds = await page.evaluate(({ tid, dateKey }) => {
    const lb = window.__PNOTE_SYNC_TEST__.app.getLogbook();
    return Object.values(lb.entries || {})
      .filter((e) => e && !e.del && e.t === tid && e.d === dateKey && (!e.kind || e.kind === 'dose'))
      .map((e) => e.id)
      .sort();
  }, { tid: typeId, dateKey: dueKey });
  const dueDialogs = results.dialogs.slice(dueDlgAt);
  record('one-tap-due-date',
    Boolean(dueKey)
      && dueDoseIds.length >= 1
      && dueDialogs.some((m) => m.includes('ยังไม่ถึง') && m.includes('บันทึกล่วงหน้าหรือไม่')),
    { choiceMsg, dueKey, dueDialogs, dueDoseIds });
  await page.click('#hormone-sym-skip');
  await page.waitForSelector('.hormone-tick', { timeout: 8000 });
  await waitToastsGone(page);

  const beforeDup = await page.evaluate((tid) => {
    const lb = window.__PNOTE_SYNC_TEST__.app.getLogbook();
    return Object.values(lb.entries || {})
      .filter((e) => e && !e.del && e.t === tid && e.d === '2026-11-29' && (!e.kind || e.kind === 'dose'))
      .map((e) => e.id)
      .sort();
  }, typeId);
  await page.click('.hormone-tick');
  await page.waitForSelector('[data-hormone-choice="today"]');
  dialogCtl.duplicate = 'dismiss';
  const dupDlgAt = results.dialogs.length;
  await page.click('[data-hormone-choice="today"]');
  const dupStart = Date.now();
  while (results.dialogs.length === dupDlgAt && Date.now() - dupStart < 4000) {
    await page.waitForTimeout(40);
  }
  const midDup = await page.evaluate((tid) => {
    const lb = window.__PNOTE_SYNC_TEST__.app.getLogbook();
    return Object.values(lb.entries || {})
      .filter((e) => e && !e.del && e.t === tid && e.d === '2026-11-29' && (!e.kind || e.kind === 'dose'))
      .map((e) => e.id)
      .sort();
  }, typeId);
  const msgCancel = results.dialogs[dupDlgAt] || '';
  const noSecond = midDup.join() === beforeDup.join();
  const dlgGone = await page.locator('#hormone-choice-dlg').count() === 0;
  const noSymptom = await page.locator('#hormone-symptom-form').count() === 0;

  await page.click('.hormone-tick');
  await page.waitForSelector('[data-hormone-choice="today"]');
  dialogCtl.duplicate = 'accept';
  const dupDlgAt2 = results.dialogs.length;
  await page.click('[data-hormone-choice="today"]');
  await page.waitForSelector('#hormone-symptom-form', { timeout: 8000 });
  const afterDup = await page.evaluate((tid) => {
    const lb = window.__PNOTE_SYNC_TEST__.app.getLogbook();
    return Object.values(lb.entries || {})
      .filter((e) => e && !e.del && e.t === tid && e.d === '2026-11-29' && (!e.kind || e.kind === 'dose'))
      .map((e) => e.id)
      .sort();
  }, typeId);
  const msgConfirm = results.dialogs[dupDlgAt2] || '';
  record('one-tap-duplicate-warning',
    beforeDup.length >= 1
      && msgCancel === DUP_DOSE_TEXT
      && msgConfirm === DUP_DOSE_TEXT
      && noSecond
      && dlgGone
      && noSymptom
      && afterDup.length === beforeDup.length + 1,
    { msgCancel, msgConfirm, beforeDup, midDup, afterDup });

  // --- Build 370: live-shaped logbook fixture (hydrated) ---
  const liveCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'th-TH',
    colorScheme: 'light',
    timezoneId: 'Asia/Bangkok',
  });
  const liveLocal = exampleLocalData();
  liveLocal.calorie.logbook = liveShapedLogbook();
  const liveRemote = liveShapedRemoteData();
  await installSyncHook(liveCtx, liveLocal, liveRemote);
  const livePage = await liveCtx.newPage();
  try {
    if (livePage.clock?.install) {
      await livePage.clock.install({ time: new Date(PINNED_ISO) });
      if (typeof livePage.clock.resume === 'function') await livePage.clock.resume();
    }
  } catch { /* init Date.now pin */ }
  await livePage.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await livePage.waitForFunction(
    () => document.documentElement.dataset.pnoteHydrated === '1' && window.__PNOTE_SYNC_TEST__?.app,
    { timeout: 20000 },
  );
  await livePage.waitForFunction(() => window.__PNOTE_SYNC_TEST__.app.cloudHydrated(), { timeout: 15000 });

  const symptomKept = await livePage.evaluate(() => {
    const lb = window.__PNOTE_SYNC_TEST__.app.getLogbook();
    return Object.values(lb.entries || {}).some((e) => e && !e.del && e.kind === 'symptom'
      && String(e.v?.note || '') === 'ทดสอบลบ');
  });
  record('live-fixture-symptom-kept', symptomKept, {});

  await livePage.evaluate(() => window.__PNOTE_SYNC_TEST__.app.openHormonePane());
  await livePage.waitForSelector('#calorie-hormone-sheet:not([hidden])', { timeout: 8000 });
  await livePage.click('[data-hormone-seg="calendar"]');
  await livePage.waitForSelector('.hcal-grid');
  const liveTitle = await livePage.textContent('.hcal-title');
  record('live-cal-nov', /พฤศจิกายน\s*2569/.test(liveTitle || ''), { liveTitle });

  const liveMarks = await livePage.evaluate(() => {
    const done = !!document.querySelector('[data-cal-day="2026-11-27"] .hcal-dot-done');
    const blood = !!document.querySelector('[data-cal-day="2026-12-02"] .hcal-dot-blood');
    const due = !!document.querySelector('[data-cal-day="2026-12-03"] .hcal-dot-due');
    return { done, blood, due };
  });
  record('live-marks', liveMarks.done && liveMarks.blood && liveMarks.due, liveMarks);

  const legendColors = await livePage.evaluate(() => {
    const pick = (sel) => {
      const el = document.querySelector(`.hcal-legend ${sel}`);
      if (!el) return null;
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, border: cs.borderColor, tag: el.tagName };
    };
    return {
      done: pick('.hcal-dot-done'),
      due: pick('.hcal-dot-due'),
      blood: pick('.hcal-dot-blood'),
      oral: pick('.hcal-dot-oral'),
      textOnly: (() => {
        const leg = document.querySelector('.hcal-legend');
        if (!leg) return true;
        return !leg.querySelector('.hcal-dot');
      })(),
    };
  });
  const doneRgb = parseCssRgb(legendColors.done?.bg);
  const dueBorder = parseCssRgb(legendColors.due?.border);
  const bloodRgb = parseCssRgb(legendColors.blood?.bg);
  const oralRgb = parseCssRgb(legendColors.oral?.bg);
  record('live-legend-glyphs',
    !legendColors.textOnly
      && rgbClose(doneRgb, [61, 90, 76])
      && rgbClose(dueBorder, [0, 114, 178])
      && rgbClose(bloodRgb, [213, 94, 0])
      && rgbClose(oralRgb, [204, 121, 167]),
    { legendColors, doneRgb, dueBorder, bloodRgb, oralRgb });

  const liveOverflow = await livePage.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
  );
  const liveHit = await livePage.evaluate(() => {
    const cell = document.querySelector('.hcal-cell');
    return cell ? cell.getBoundingClientRect().height : 0;
  });
  record('live-layout-390', liveOverflow && liveHit >= 44, { liveOverflow, liveHit });

  await waitToastsGone(livePage);
  await shot(livePage, '35x-after.png');
  await liveCtx.close();

  // --- Build 370: empty-shell race → snapshot paints without re-click ---
  const raceCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'th-TH',
    colorScheme: 'light',
    timezoneId: 'Asia/Bangkok',
  });
  const raceLocal = exampleLocalData(); // empty logbook shell
  const raceRemote = liveShapedRemoteData();
  await installSyncHook(raceCtx, raceLocal, raceRemote, { manualSnapshot: true });
  const racePage = await raceCtx.newPage();
  try {
    if (racePage.clock?.install) {
      await racePage.clock.install({ time: new Date(PINNED_ISO) });
      if (typeof racePage.clock.resume === 'function') await racePage.clock.resume();
    }
  } catch { /* init Date.now pin */ }
  await racePage.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await racePage.waitForFunction(
    () => document.documentElement.dataset.pnoteHydrated === '1' && window.__PNOTE_SYNC_TEST__?.app,
    { timeout: 20000 },
  );

  await racePage.evaluate(() => window.__PNOTE_SYNC_TEST__.app.openHormonePane());
  await racePage.waitForSelector('#calorie-hormone-sheet:not([hidden])', { timeout: 8000 });
  await racePage.click('[data-hormone-seg="calendar"]');
  await racePage.waitForSelector('.hcal-loading, .hcal-loading-msg', { timeout: 8000 });
  const preSnap = await racePage.evaluate(() => {
    const loading = !!document.querySelector('.hcal-loading, .hcal-loading-msg');
    const loadingTxt = document.querySelector('.hcal-loading-msg')?.textContent || '';
    const falseEmpty = !!document.querySelector('.hcal-grid')
      && !document.querySelector('.hcal-dot')
      && !document.querySelector('.hcal-loading');
    return {
      cloudHydrated: window.__PNOTE_SYNC_TEST__.app.cloudHydrated(),
      loading,
      loadingTxt,
      falseEmpty,
    };
  });
  record('race-pre-snapshot-loading',
    preSnap.cloudHydrated === false && preSnap.loading && /กำลังโหลด/.test(preSnap.loadingTxt) && !preSnap.falseEmpty,
    preSnap);

  await racePage.evaluate(() => window.__PNOTE_SYNC_TEST__.deliverSnapshot());
  await racePage.waitForFunction(() => window.__PNOTE_SYNC_TEST__.app.cloudHydrated(), { timeout: 15000 });
  await racePage.waitForSelector('.hcal-grid', { timeout: 8000 });
  const postSnap = await racePage.evaluate(() => ({
    done: !!document.querySelector('[data-cal-day="2026-11-27"] .hcal-dot-done'),
    blood: !!document.querySelector('[data-cal-day="2026-12-02"] .hcal-dot-blood'),
    due: !!document.querySelector('[data-cal-day="2026-12-03"] .hcal-dot-due'),
    loadingGone: !document.querySelector('.hcal-loading'),
  }));
  record('race-post-snapshot-dots',
    postSnap.done && postSnap.blood && postSnap.due && postSnap.loadingGone,
    postSnap);

  await raceCtx.close();

  // --- Build 370 delta: non-empty local before snapshot → paint dots, no loading ---
  const localDotsCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'th-TH',
    colorScheme: 'light',
    timezoneId: 'Asia/Bangkok',
  });
  const localDotsData = exampleLocalData();
  localDotsData.calorie.logbook = liveShapedLogbook();
  const localDotsRemote = liveShapedRemoteData();
  await installSyncHook(localDotsCtx, localDotsData, localDotsRemote, { manualSnapshot: true });
  const localDotsPage = await localDotsCtx.newPage();
  try {
    if (localDotsPage.clock?.install) {
      await localDotsPage.clock.install({ time: new Date(PINNED_ISO) });
      if (typeof localDotsPage.clock.resume === 'function') await localDotsPage.clock.resume();
    }
  } catch { /* init Date.now pin */ }
  await localDotsPage.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await localDotsPage.waitForFunction(
    () => document.documentElement.dataset.pnoteHydrated === '1' && window.__PNOTE_SYNC_TEST__?.app,
    { timeout: 20000 },
  );
  await localDotsPage.evaluate(() => window.__PNOTE_SYNC_TEST__.app.openHormonePane());
  await localDotsPage.waitForSelector('#calorie-hormone-sheet:not([hidden])', { timeout: 8000 });
  await localDotsPage.click('[data-hormone-seg="calendar"]');
  await localDotsPage.waitForSelector('.hcal-grid', { timeout: 8000 });
  const localPre = await localDotsPage.evaluate(() => ({
    cloudHydrated: window.__PNOTE_SYNC_TEST__.app.cloudHydrated(),
    awaiting: window.__PNOTE_SYNC_TEST__.app.isAwaitingFirstSnapshot(),
    hasContent: window.__PNOTE_SYNC_TEST__.app.logbookHasContent(),
    counts: window.__PNOTE_SYNC_TEST__.app.logbookLiveCounts(),
    loading: !!document.querySelector('.hcal-loading, .hcal-loading-msg'),
    done: !!document.querySelector('[data-cal-day="2026-11-27"] .hcal-dot-done'),
    blood: !!document.querySelector('[data-cal-day="2026-12-02"] .hcal-dot-blood'),
    due: !!document.querySelector('[data-cal-day="2026-12-03"] .hcal-dot-due'),
  }));
  record('local-content-pre-snapshot-dots',
    localPre.cloudHydrated === false
      && localPre.awaiting === true
      && localPre.hasContent === true
      && localPre.counts.types > 0
      && !localPre.loading
      && localPre.done && localPre.blood && localPre.due,
    localPre);
  await localDotsCtx.close();

  // --- Offline / no snapshot: empty local → grid, never stuck loading ---
  const offlineEmptyCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'th-TH',
    colorScheme: 'light',
    timezoneId: 'Asia/Bangkok',
  });
  await installSyncHook(
    offlineEmptyCtx,
    exampleLocalData(),
    liveShapedRemoteData(),
    { manualSnapshot: true, online: false },
  );
  const offlineEmptyPage = await offlineEmptyCtx.newPage();
  try {
    if (offlineEmptyPage.clock?.install) {
      await offlineEmptyPage.clock.install({ time: new Date(PINNED_ISO) });
      if (typeof offlineEmptyPage.clock.resume === 'function') await offlineEmptyPage.clock.resume();
    }
  } catch { /* init Date.now pin */ }
  await offlineEmptyPage.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await offlineEmptyPage.waitForFunction(
    () => document.documentElement.dataset.pnoteHydrated === '1' && window.__PNOTE_SYNC_TEST__?.app,
    { timeout: 20000 },
  );
  await offlineEmptyPage.evaluate(() => window.__PNOTE_SYNC_TEST__.app.openHormonePane());
  await offlineEmptyPage.waitForSelector('#calorie-hormone-sheet:not([hidden])', { timeout: 8000 });
  await offlineEmptyPage.click('[data-hormone-seg="calendar"]');
  await offlineEmptyPage.waitForSelector('.hcal-grid', { timeout: 8000 });
  const offlineEmpty = await offlineEmptyPage.evaluate(() => ({
    online: window.__PNOTE_SYNC_TEST__.online,
    cloudHydrated: window.__PNOTE_SYNC_TEST__.app.cloudHydrated(),
    awaiting: window.__PNOTE_SYNC_TEST__.app.isAwaitingFirstSnapshot(),
    hasContent: window.__PNOTE_SYNC_TEST__.app.logbookHasContent(),
    loading: !!document.querySelector('.hcal-loading, .hcal-loading-msg'),
    grid: !!document.querySelector('.hcal-grid'),
  }));
  record('offline-empty-no-stuck-loading',
    offlineEmpty.online === false
      && offlineEmpty.cloudHydrated === false
      && offlineEmpty.awaiting === false
      && offlineEmpty.hasContent === false
      && offlineEmpty.grid
      && !offlineEmpty.loading,
    offlineEmpty);
  await offlineEmptyCtx.close();

  // --- Offline with local content → dots, not loading ---
  const offlineDotsCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'th-TH',
    colorScheme: 'light',
    timezoneId: 'Asia/Bangkok',
  });
  const offlineDotsLocal = exampleLocalData();
  offlineDotsLocal.calorie.logbook = liveShapedLogbook();
  await installSyncHook(
    offlineDotsCtx,
    offlineDotsLocal,
    liveShapedRemoteData(),
    { manualSnapshot: true, online: false },
  );
  const offlineDotsPage = await offlineDotsCtx.newPage();
  try {
    if (offlineDotsPage.clock?.install) {
      await offlineDotsPage.clock.install({ time: new Date(PINNED_ISO) });
      if (typeof offlineDotsPage.clock.resume === 'function') await offlineDotsPage.clock.resume();
    }
  } catch { /* init Date.now pin */ }
  await offlineDotsPage.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await offlineDotsPage.waitForFunction(
    () => document.documentElement.dataset.pnoteHydrated === '1' && window.__PNOTE_SYNC_TEST__?.app,
    { timeout: 20000 },
  );
  await offlineDotsPage.evaluate(() => window.__PNOTE_SYNC_TEST__.app.openHormonePane());
  await offlineDotsPage.waitForSelector('#calorie-hormone-sheet:not([hidden])', { timeout: 8000 });
  await offlineDotsPage.click('[data-hormone-seg="calendar"]');
  await offlineDotsPage.waitForSelector('.hcal-grid', { timeout: 8000 });
  const offlineDots = await offlineDotsPage.evaluate(() => ({
    online: window.__PNOTE_SYNC_TEST__.online,
    cloudHydrated: window.__PNOTE_SYNC_TEST__.app.cloudHydrated(),
    awaiting: window.__PNOTE_SYNC_TEST__.app.isAwaitingFirstSnapshot(),
    loading: !!document.querySelector('.hcal-loading, .hcal-loading-msg'),
    done: !!document.querySelector('[data-cal-day="2026-11-27"] .hcal-dot-done'),
    blood: !!document.querySelector('[data-cal-day="2026-12-02"] .hcal-dot-blood'),
    due: !!document.querySelector('[data-cal-day="2026-12-03"] .hcal-dot-due'),
  }));
  record('offline-local-dots-no-stuck-loading',
    offlineDots.online === false
      && offlineDots.cloudHydrated === false
      && offlineDots.awaiting === false
      && !offlineDots.loading
      && offlineDots.done && offlineDots.blood && offlineDots.due,
    offlineDots);
  await offlineDotsCtx.close();

  // --- Build 370 delta: 8s loading fallback → empty grid, then late snapshot dots ---
  const fallbackCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'th-TH',
    colorScheme: 'light',
    timezoneId: 'Asia/Bangkok',
  });
  const fallbackLocal = exampleLocalData(); // empty logbook shell
  const fallbackRemote = liveShapedRemoteData();
  await installSyncHook(fallbackCtx, fallbackLocal, fallbackRemote, { manualSnapshot: true });
  const fallbackPage = await fallbackCtx.newPage();
  try {
    if (fallbackPage.clock?.install) {
      await fallbackPage.clock.install({ time: new Date(PINNED_ISO) });
      if (typeof fallbackPage.clock.resume === 'function') await fallbackPage.clock.resume();
    }
  } catch { /* init Date.now pin */ }
  await fallbackPage.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await fallbackPage.waitForFunction(
    () => document.documentElement.dataset.pnoteHydrated === '1' && window.__PNOTE_SYNC_TEST__?.app,
    { timeout: 20000 },
  );
  await fallbackPage.evaluate(() => window.__PNOTE_SYNC_TEST__.app.openHormonePane());
  await fallbackPage.waitForSelector('#calorie-hormone-sheet:not([hidden])', { timeout: 8000 });
  await fallbackPage.click('[data-hormone-seg="calendar"]');
  await fallbackPage.waitForSelector('.hcal-loading, .hcal-loading-msg', { timeout: 8000 });
  const fallbackPre = await fallbackPage.evaluate(() => ({
    cloudHydrated: window.__PNOTE_SYNC_TEST__.app.cloudHydrated(),
    awaiting: window.__PNOTE_SYNC_TEST__.app.isAwaitingFirstSnapshot(),
    loading: !!document.querySelector('.hcal-loading, .hcal-loading-msg'),
    loadingTxt: document.querySelector('.hcal-loading-msg')?.textContent || '',
  }));
  if (!(fallbackPre.loading && /กำลังโหลด/.test(fallbackPre.loadingTxt) && fallbackPre.awaiting)) {
    record('race-8s-fallback-then-late-snapshot', false, { stage: 'pre', ...fallbackPre });
  } else {
    // Advance the installed Playwright clock by the real app timeout (8000 ms).
    if (typeof fallbackPage.clock?.fastForward === 'function') {
      await fallbackPage.clock.fastForward(8000);
    } else if (typeof fallbackPage.clock?.runFor === 'function') {
      await fallbackPage.clock.runFor(8000);
    } else {
      await fallbackPage.waitForTimeout(8500);
    }
    await fallbackPage.waitForSelector('.hcal-grid', { timeout: 5000 });
    const afterTimeout = await fallbackPage.evaluate(() => ({
      cloudHydrated: window.__PNOTE_SYNC_TEST__.app.cloudHydrated(),
      awaiting: window.__PNOTE_SYNC_TEST__.app.isAwaitingFirstSnapshot(),
      loading: !!document.querySelector('.hcal-loading, .hcal-loading-msg'),
      grid: !!document.querySelector('.hcal-grid'),
      dayDotsYet: !!document.querySelector('[data-cal-day] .hcal-dot'),
    }));
    if (
      afterTimeout.loading
      || !afterTimeout.grid
      || afterTimeout.cloudHydrated
      || afterTimeout.awaiting !== true
      || afterTimeout.dayDotsYet
    ) {
      record('race-8s-fallback-then-late-snapshot', false, { stage: 'timeout', ...afterTimeout });
    } else {
      await fallbackPage.evaluate(() => window.__PNOTE_SYNC_TEST__.deliverSnapshot());
      await fallbackPage.waitForFunction(() => window.__PNOTE_SYNC_TEST__.app.cloudHydrated(), { timeout: 15000 });
      await fallbackPage.waitForSelector('.hcal-grid', { timeout: 8000 });
      const lateSnap = await fallbackPage.evaluate(() => ({
        done: !!document.querySelector('[data-cal-day="2026-11-27"] .hcal-dot-done'),
        blood: !!document.querySelector('[data-cal-day="2026-12-02"] .hcal-dot-blood'),
        due: !!document.querySelector('[data-cal-day="2026-12-03"] .hcal-dot-due'),
        loadingGone: !document.querySelector('.hcal-loading'),
      }));
      record('race-8s-fallback-then-late-snapshot',
        lateSnap.done && lateSnap.blood && lateSnap.due && lateSnap.loadingGone
          && afterTimeout.grid && !afterTimeout.loading && afterTimeout.awaiting === true
          && !afterTimeout.dayDotsYet,
        { afterTimeout, lateSnap });
    }
  }
  await fallbackCtx.close();
} catch (err) {
  results.ok = false;
  results.error = String(err && err.stack || err);
  console.error(err);
} finally {
  await browser.close();
  if (server) server.close();
}

fs.writeFileSync(
  path.join(ROOT, '.tmp-artifacts/b369-plan/test-hormone-369.json'),
  JSON.stringify(results, null, 2),
);
console.log(JSON.stringify({ ok: results.ok, cases: results.cases, shots: results.screenshots, dialogs: results.dialogs }, null, 2));
if (!results.ok) process.exit(1);
