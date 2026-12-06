/**
 * Meal kcal / protein drum wheels — drag smoothness, values, save; photo add/view regression.
 * Fake remote + fake files API only (no Firestore / Storage / live PIN). Clock via
 * pin-page-clock (never page.clock). Touch drags go through CDP Input.dispatchTouchEvent.
 * Build 388/390 wheel: touch events (not pointer) drive it; flat list translate3d + 7 static rows.
 * WebKit / iPhone flows: scripts/test-wheel-388.mjs · frame cost: scripts/wheel-perf-388.mjs.
 *
 *   node scripts/test-drum-smooth.mjs
 *   PNOTE_FRONTEND=/tmp/base/frontend PNOTE_PERF_ONLY=1 node scripts/test-drum-smooth.mjs
 *
 * Shots + perf JSON → .tmp-artifacts/slider/
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinDateInit, repinPageDate } from './pin-page-clock.mjs';
import {
  chromium,
  exampleLocalData,
  PHOTO_INDEX,
  FAKE_PNG_DATA_URL,
  FOLDABLE_GROUP_IDS,
  PINNED_ISO,
  DATE_KEY,
  tapNameBtn,
  scrollTableIntoView,
} from './muscle-376-fixture.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = process.env.PNOTE_FRONTEND
  ? path.resolve(process.env.PNOTE_FRONTEND)
  : path.join(ROOT, 'frontend');
const OUT = path.join(ROOT, '.tmp-artifacts/slider');
const SHOTS = path.join(OUT, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });
const PERF_ONLY = process.env.PNOTE_PERF_ONLY === '1';
const BUILD = (fs.readFileSync(path.join(FRONTEND, 'note.html'), 'utf8')
  .match(/pnote-build" content="(\d+)"/) || [])[1] || '?';
const TAG = process.env.PNOTE_PERF_TAG || `b${BUILD}`;

let okCount = 0;
let failCount = 0;
function assert(cond, msg) {
  if (cond) { okCount += 1; console.log('ok:', msg); } else { failCount += 1; console.error('FAIL:', msg); }
}

function contentType(p) {
  if (p.endsWith('.html')) return 'text/html; charset=utf-8';
  if (p.endsWith('.js')) return 'text/javascript; charset=utf-8';
  if (p.endsWith('.css')) return 'text/css; charset=utf-8';
  if (p.endsWith('.json')) return 'application/json';
  if (p.endsWith('.png')) return 'image/png';
  if (p.endsWith('.svg')) return 'image/svg+xml';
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
    server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` }));
    server.on('error', reject);
  });
}

/** Same fake Google owner as test-multiacct-e2e (no real sign-in; remote is in-page only). */
const FAKE_OWNER = {
  uid: 'google-owner',
  email: 'yohaken@gmail.com',
  emailVerified: true,
  isAnonymous: false,
  providerId: 'google.com',
  providerData: [{ providerId: 'google.com', email: 'yohaken@gmail.com' }],
};

/** Fake remote + fake muscle-photo API: listing, upload-url (same-origin PUT), download-url. */
async function installHook(context, localData) {
  await context.addInitScript(pinDateInit, { pinnedIso: PINNED_ISO });
  await context.addInitScript((defaults) => {
    const remoteStore = { payload: JSON.parse(JSON.stringify(defaults.localData)) };
    const watchers = [];
    const photos = JSON.parse(JSON.stringify(defaults.photos));
    const stats = { uploadUrls: 0, deletes: 0 };
    window.__PNOTE_SYNC_TEST__ = {
      skipAuth: true,
      online: true,
      filesStats: stats,
      getUser: () => defaults.user,
      getRemote: () => remoteStore.payload,
      commitRemote: (_id, payload) => { remoteStore.payload = JSON.parse(JSON.stringify(payload)); },
      setRemote: (payload) => { remoteStore.payload = JSON.parse(JSON.stringify(payload)); },
      watchRemoteNotes: (_spaceId, onData) => {
        watchers.push(onData);
        const t = setTimeout(() => onData(JSON.parse(JSON.stringify(remoteStore.payload))), 60);
        return () => clearTimeout(t);
      },
      pushRemoteNotesMerged: async (spaceId, resolveMerged) => {
        const remote = remoteStore.payload;
        const decision = resolveMerged(remote);
        if (!decision || decision.write === false) {
          return { written: false, data: decision?.data != null ? decision.data : remote, remote, flushedIds: null };
        }
        const payload = JSON.parse(JSON.stringify(decision.data));
        window.__PNOTE_SYNC_TEST__.commitRemote(spaceId, payload);
        return { written: true, data: payload, remote, flushedIds: null };
      },
      filesFetchJson: async (url, opts) => {
        const u = String(url || '');
        const method = String(opts?.method || 'GET').toUpperCase();
        if (u.includes('upload-url')) {
          stats.uploadUrls += 1;
          const body = JSON.parse(opts?.body || '{}');
          const storagePath = `spaces/test/mphoto/${body.rowId}/${body.date}-t${stats.uploadUrls}.jpg`;
          photos.unshift({ storagePath, rowId: body.rowId, date: body.date, at: Date.now(), size: body.size || 1 });
          return { uploadUrl: `${location.origin}/__fake-upload/${stats.uploadUrls}`, storagePath, at: Date.now(), maxBytes: 5000000 };
        }
        if (u.includes('files/delete') || method === 'DELETE') {
          stats.deletes += 1;
          throw new Error('delete_blocked_in_test');
        }
        if (u.includes('muscle-photos')) return { photos: JSON.parse(JSON.stringify(photos)) };
        if (u.includes('download-url')) return { downloadUrl: defaults.fakePng, expiresInSec: 600 };
        throw new Error(`files_blocked_in_test:${u.slice(0, 80)}`);
      },
    };
    try {
      Object.defineProperty(navigator, 'onLine', {
        configurable: true,
        get() { return window.__PNOTE_SYNC_TEST__?.online !== false; },
      });
    } catch { /* */ }
    try {
      localStorage.setItem('pnote_gate', 'v2:ok');
      localStorage.setItem('pnote_active_space', 'sp-pnote-shared');
      localStorage.setItem('pnote_auth_provider', 'google');
      localStorage.setItem('pnote_active_build',
        document.querySelector('meta[name="pnote-build"]')?.content || defaults.build);
      sessionStorage.removeItem('pnote_just_locked');
      localStorage.setItem('pnote_local_data', JSON.stringify(defaults.localData));
      localStorage.removeItem('pnote_pending_writes');
      localStorage.removeItem('pnote_meal_batch');
      localStorage.setItem('pnote_mode', 'calorie');
      localStorage.setItem('pnote_muscle_collapsed', JSON.stringify(defaults.collapsed));
      localStorage.setItem('pnote_mphoto_index', JSON.stringify(defaults.photos));
      localStorage.setItem('pnote-entry-mode', 'slider');
    } catch { /* */ }
  }, {
    localData, build: BUILD, photos: PHOTO_INDEX, collapsed: FOLDABLE_GROUP_IDS, fakePng: FAKE_PNG_DATA_URL, user: FAKE_OWNER,
  });
}

const external = { blocked: 0, puts: 0 };
const pageErrors = [];

async function newApp(browser, { width, height, scheme }) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    locale: 'th-TH',
    colorScheme: scheme,
    timezoneId: 'Asia/Bangkok',
  });
  await installHook(context, exampleLocalData());
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(`${width}x${height}-${scheme}: ${e?.message || e}`));
  await page.route(/firebasestorage|storage\.googleapis|firestore\.googleapis/, (route) => {
    external.blocked += 1;
    return route.abort();
  });
  await page.route('**/__fake-upload/**', (route) => {
    external.puts += 1;
    return route.fulfill({ status: 200, body: '' });
  });
  const base = await baseUrl;
  await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await repinPageDate(page, PINNED_ISO);
  await page.waitForFunction(
    () => document.documentElement.dataset.pnoteHydrated === '1' && window.__PNOTE_SYNC_TEST__?.app,
    null,
    { timeout: 20000 },
  );
  await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__.app.cloudHydrated(), null, { timeout: 15000 });
  if (scheme === 'dark') await page.evaluate(() => document.body.classList.remove('light'));
  const cdp = await context.newCDPSession(page);
  return { context, page, cdp };
}

async function hideToasts(page) {
  await page.evaluate(() => {
    const action = document.getElementById('action-toast');
    if (action) { action.hidden = true; action.classList.remove('visible'); }
    const sync = document.getElementById('sync-saved-overlay');
    if (sync) sync.hidden = true;
  });
}

async function shot(page, name) {
  await hideToasts(page);
  const dest = path.join(SHOTS, `${name}.png`);
  await page.screenshot({ path: dest, fullPage: false });
  console.log('shot:', dest);
}

async function openMealSheet(page) {
  await page.waitForSelector('#calorie-fab-meal', { state: 'visible', timeout: 10000 });
  await page.locator('#calorie-fab-meal').tap();
  await page.waitForSelector('#calorie-meal-drums:not([hidden])', { timeout: 5000 });
  await page.waitForTimeout(150);
}

async function closeSheet(page) {
  await page.locator('#calorie-quick-cancel').tap();
  await page.waitForFunction(() => document.getElementById('calorie-quick-overlay')?.hidden === true, null, { timeout: 5000 });
  await page.waitForTimeout(500); // FAB re-open guard (450ms)
}

/** Centre of a drum window, scrolled fully into view inside the sheet. */
async function drumCenter(page, hostId) {
  return page.evaluate((id) => {
    const win = document.querySelector(`#${id} .drum-window`);
    win.scrollIntoView({ block: 'center' });
    const r = win.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, hostId);
}

async function readDrum(page, hostId) {
  return page.evaluate((id) => {
    const win = document.querySelector(`#${id} .drum-window`);
    const wr = win.getBoundingClientRect();
    const sel = [...win.querySelectorAll('.drum-item.is-selected')];
    const cy = wr.top + wr.height / 2;
    const atCentre = [...win.querySelectorAll('.drum-item')].find((el) => {
      const r = el.getBoundingClientRect();
      return r.top <= cy && r.bottom > cy;
    });
    const list = win.querySelector('.drum-list');
    return {
      selCount: sel.length,
      sel: sel[0]?.firstChild?.textContent?.trim() ?? '',
      centre: atCentre?.firstChild?.textContent?.trim() ?? '',
      centreIsSel: !!atCentre?.classList.contains('is-selected'),
      items: win.querySelectorAll('.drum-item').length,
      listH: Math.round(list.getBoundingClientRect().height),
    };
  }, hostId);
}

const readout = (page) => page.evaluate(() => document.getElementById('cq-drum-readout-val')?.textContent || '');

/**
 * Touch drag by dy px. Ends with two 1px steps 70ms apart so release velocity ≈ 0 (no coast)
 * unless `flick` is set (then the last step is fast and the wheel coasts).
 */
async function touchDrag(cdp, page, { x, y }, dy, { steps = 12, stepMs = 16, flick = false } = {}) {
  const tp = (yy) => [{ x, y: yy, id: 1, radiusX: 4, radiusY: 4, force: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp(y) });
  const sign = Math.sign(dy);
  const main = flick ? dy : dy - 2 * sign;
  let cur = y;
  for (let i = 1; i <= steps; i += 1) {
    cur = y + (main * i) / steps;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp(cur) });
    await page.waitForTimeout(stepMs);
  }
  if (!flick) {
    for (let i = 0; i < 2; i += 1) {
      await page.waitForTimeout(70);
      cur += sign;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp(cur) });
    }
    await page.waitForTimeout(70);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** Quick drag, finger held still `holdMs`, then lift — must not fling (build 388 release velocity). */
async function touchHoldDrag(cdp, page, { x, y }, dy, holdMs) {
  const tp = (yy) => [{ x, y: yy, id: 1, radiusX: 4, radiusY: 4, force: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp(y) });
  for (let i = 1; i <= 4; i += 1) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp(y + (dy * i) / 4) });
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(holdMs);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

async function settle(page, ms = 700) {
  await page.waitForTimeout(ms);
}

/* ───────── perf probe: style / layout / script time during a long protein drag ───────── */
async function perfProbe(browser) {
  const { context, page, cdp } = await newApp(browser, { width: 390, height: 844, scheme: 'light' });
  try {
    await openMealSheet(page);
    const c = await drumCenter(page, 'cq-drum-prot');
    const dom = await readDrum(page, 'cq-drum-prot');
    await cdp.send('Performance.enable');
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.evaluate(() => {
      window.__frames = [];
      let last = performance.now();
      const loop = (t) => {
        window.__frames.push(t - last);
        last = t;
        if (window.__frameRec) requestAnimationFrame(loop);
      };
      window.__frameRec = true;
      requestAnimationFrame(loop);
    });
    const m0 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
    // 3 passes of 60 × 4px (≈ 6 rows per pass) up and back down.
    for (const dir of [-1, 1, -1]) {
      await touchDrag(cdp, page, c, dir * 240, { steps: 60, stepMs: 8 });
      await page.waitForTimeout(400);
    }
    const m1 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
    const frames = await page.evaluate(() => { window.__frameRec = false; return window.__frames.slice(2); });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    const d = (k) => +(((m1[k] || 0) - (m0[k] || 0)) * (k.endsWith('Duration') ? 1000 : 1)).toFixed(1);
    const sorted = [...frames].sort((a, b) => a - b);
    const result = {
      tag: TAG,
      build: BUILD,
      cpuThrottle: 4,
      protItems: dom.items,
      protListH: dom.listH,
      recalcStyleMs: d('RecalcStyleDuration'),
      recalcStyleCount: d('RecalcStyleCount'),
      layoutMs: d('LayoutDuration'),
      layoutCount: d('LayoutCount'),
      scriptMs: d('ScriptDuration'),
      taskMs: d('TaskDuration'),
      frames: frames.length,
      frameP95: +sorted[Math.floor(sorted.length * 0.95)]?.toFixed(1),
      frameMax: +Math.max(...frames).toFixed(1),
      framesOver50: frames.filter((f) => f > 50).length,
    };
    console.log('perf:', JSON.stringify(result));
    fs.writeFileSync(path.join(OUT, `perf-${TAG}.json`), JSON.stringify(result, null, 2));
    return result;
  } finally {
    await context.close();
  }
}

/* ───────── meal wheels: drag, tap, flick, edit, save, layout ───────── */
async function mealSuite(browser, { width, height, scheme }) {
  const L = `${width}x${height}-${scheme}`;
  console.log(`\n=== meal wheels ${L} ===`);
  const { context, page, cdp } = await newApp(browser, { width, height, scheme });
  try {
    // Flick: coasts, lands on a step, readout = centred row.
    await openMealSheet(page);
    let k = await readDrum(page, 'cq-drum-kcal');
    let p = await readDrum(page, 'cq-drum-prot');
    assert(k.items <= 8 && p.items <= 8, `${L}: pooled rows (kcal ${k.items}, prot ${p.items})`);
    assert(k.sel === '0' && p.sel === '0' && k.centreIsSel && p.centreIsSel, `${L}: opens at 0 / 0 centred`);
    assert((await readout(page)) === '0 kcal · โปรตีน 0 ก', `${L}: readout 0 / 0`);
    const kc = await drumCenter(page, 'cq-drum-kcal');
    await touchDrag(cdp, page, kc, -150, { steps: 3, stepMs: 16, flick: true });
    await settle(page, 2200);
    k = await readDrum(page, 'cq-drum-kcal');
    const flickVal = Number(k.sel);
    assert(flickVal >= 200 && flickVal % 10 === 0 && flickVal <= 1000, `${L}: flick coasts past drag distance to a step (${flickVal})`);
    assert(k.selCount === 1 && k.centreIsSel && k.centre === k.sel, `${L}: flick lands centred (${k.centre} / ${k.sel})`);
    assert((await readout(page)).startsWith(`${flickVal} kcal`), `${L}: readout follows flick (${await readout(page)})`);
    await closeSheet(page);

    // Deterministic drags + tap.
    await openMealSheet(page);
    k = await readDrum(page, 'cq-drum-kcal');
    assert(k.sel === '0', `${L}: reopen resets kcal to 0 (${k.sel})`);
    await touchDrag(cdp, page, await drumCenter(page, 'cq-drum-kcal'), -240);
    await settle(page);
    await touchDrag(cdp, page, await drumCenter(page, 'cq-drum-kcal'), -240);
    await settle(page);
    k = await readDrum(page, 'cq-drum-kcal');
    assert(k.sel === '120' && k.centreIsSel, `${L}: kcal drag 2 × 6 rows → 120 (${k.sel})`);
    await touchDrag(cdp, page, await drumCenter(page, 'cq-drum-prot'), -360);
    await settle(page);
    p = await readDrum(page, 'cq-drum-prot');
    assert(p.sel === '9' && p.centreIsSel, `${L}: protein drag 9 rows → 9 (${p.sel})`);
    await touchDrag(cdp, page, await drumCenter(page, 'cq-drum-prot'), 80);
    await settle(page);
    p = await readDrum(page, 'cq-drum-prot');
    assert(p.sel === '7', `${L}: protein drag back 2 rows → 7 (${p.sel})`);
    await touchHoldDrag(cdp, page, await drumCenter(page, 'cq-drum-prot'), -120, 300);
    await settle(page);
    p = await readDrum(page, 'cq-drum-prot');
    assert(p.sel === '10', `${L}: fast drag, hold 300ms, lift → no fling (7 + 3 → ${p.sel})`);
    await touchDrag(cdp, page, await drumCenter(page, 'cq-drum-prot'), 120);
    await settle(page);
    p = await readDrum(page, 'cq-drum-prot');
    assert(p.sel === '7', `${L}: back to 7 (${p.sel})`);
    const pc = await drumCenter(page, 'cq-drum-prot');
    await page.touchscreen.tap(pc.x, pc.y + 40);
    await settle(page, 600);
    p = await readDrum(page, 'cq-drum-prot');
    assert(p.sel === '8' && p.centreIsSel, `${L}: tap row below → 8 (${p.sel})`);
    assert((await readout(page)) === '120 kcal · โปรตีน 8 ก', `${L}: readout 120 / 8 (${await readout(page)})`);

    // Layout audit with the sheet open.
    const a = await page.evaluate(() => {
      const sheet = document.querySelector('.calorie-quick-sheet');
      const sr = sheet.getBoundingClientRect();
      const tiny = [];
      document.querySelectorAll('#calorie-meal-drums *, #cq-drum-readout *').forEach((el) => {
        const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        if (!hasText) return;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return;
        const fs = parseFloat(getComputedStyle(el).fontSize);
        if (fs < 12) tiny.push(`${el.className || el.tagName}:${fs}`);
      });
      const wins = [...document.querySelectorAll('#calorie-meal-drums .drum-window')].map((w) => {
        const r = w.getBoundingClientRect();
        return { w: r.width, h: r.height, inSheet: r.left >= sr.left - 0.5 && r.right <= sr.right + 0.5 };
      });
      return {
        docSW: document.documentElement.scrollWidth,
        iw: window.innerWidth,
        sheetSW: sheet.scrollWidth,
        sheetCW: sheet.clientWidth,
        tiny,
        wins,
        okBtn: (() => { const r = document.getElementById('calorie-quick-ok').getBoundingClientRect(); return { w: r.width, h: r.height }; })(),
      };
    });
    assert(a.docSW <= a.iw, `${L}: no page overflow (${a.docSW} ≤ ${a.iw})`);
    assert(a.sheetSW <= a.sheetCW, `${L}: no sheet overflow (${a.sheetSW} ≤ ${a.sheetCW})`);
    assert(a.tiny.length === 0, `${L}: wheel text ≥ 12px (${a.tiny.slice(0, 4).join(', ')})`);
    assert(a.wins.length === 2 && a.wins.every((w) => w.w >= 44 && w.h >= 44 && w.inSheet), `${L}: wheels ≥ 44px and inside sheet (${JSON.stringify(a.wins)})`);
    await shot(page, `${L}-meal-wheels`);

    // Save on lift → stored.
    await page.locator('#calorie-quick-ok').tap();
    await page.waitForFunction(() => document.getElementById('calorie-quick-overlay')?.hidden === true, null, { timeout: 5000 });
    const saved = await page.waitForFunction((dk) => {
      const day = window.__PNOTE_SYNC_TEST__.app.getDay(dk);
      const remote = (window.__PNOTE_SYNC_TEST__.getRemote()?.calorie?.days || []).find((d) => d.date === dk);
      const has = (meals) => (meals || []).some((m) => /^120,8$/.test(String(m).trim()));
      return has(day?.meals) && has(remote?.meals) ? { local: day.meals, remote: remote.meals } : null;
    }, DATE_KEY, { timeout: 8000 }).then((h) => h.jsonValue()).catch(() => null);
    assert(!!saved, `${L}: meal 120,8 saved locally + remote (${JSON.stringify(saved)})`);
    await page.waitForTimeout(500);

    // Edit existing 580,3 → wheels open on the saved value.
    await page.evaluate(() => document.querySelector('input[data-ctc-meal="0"]')?.focus());
    await page.waitForSelector('#calorie-meal-drums:not([hidden])', { timeout: 5000 });
    await page.waitForTimeout(200);
    k = await readDrum(page, 'cq-drum-kcal');
    p = await readDrum(page, 'cq-drum-prot');
    assert(k.sel === '580' && p.sel === '3' && k.centreIsSel && p.centreIsSel, `${L}: edit opens on 580 / 3 (${k.sel} / ${p.sel})`);
    assert((await readout(page)) === '580 kcal · โปรตีน 3 ก', `${L}: edit readout (${await readout(page)})`);
    await shot(page, `${L}-meal-edit`);
    await closeSheet(page);

    // Exercise text wheels still render + turn.
    await page.locator('#calorie-fab-mus').tap();
    await page.waitForSelector('#calorie-ex-drums:not([hidden])', { timeout: 5000 });
    await page.waitForTimeout(200);
    const g0 = await readDrum(page, 'cq-drum-group');
    const m0 = await readDrum(page, 'cq-drum-move');
    const b0 = await readDrum(page, 'cq-drum-burn');
    assert(g0.sel && m0.sel && b0.sel && g0.items <= 8 && m0.items <= 8, `${L}: exercise wheels render (${g0.sel} / ${m0.sel} / ${b0.sel})`);
    await touchDrag(cdp, page, await drumCenter(page, 'cq-drum-group'), -40);
    await settle(page);
    const g1 = await readDrum(page, 'cq-drum-group');
    const m1 = await readDrum(page, 'cq-drum-move');
    assert(g1.sel && g1.sel !== g0.sel && g1.centreIsSel && m1.sel, `${L}: group wheel turns (${g0.sel} → ${g1.sel}, move ${m1.sel})`);
    await shot(page, `${L}-ex-wheels`);
    await closeSheet(page);
  } finally {
    await context.close();
  }
}

/* ───────── photos: view existing, add from album, view again ───────── */
async function photoSuite(browser, { width, height, scheme }) {
  const L = `${width}x${height}-${scheme} photo`;
  console.log(`\n=== ${L} ===`);
  const { context, page } = await newApp(browser, { width, height, scheme });
  try {
    await page.click('#dock-calorie-muscle-btn');
    await page.waitForSelector('#muscle-table tbody tr.mt-row', { timeout: 10000 });
    await scrollTableIntoView(page);
    await tapNameBtn(page, 'bg-chest');
    await page.waitForTimeout(150);
    const pt = await page.evaluate(() => {
      const btn = document.querySelector('.mt-photo-btn[data-photo-row="r-chest-upper"]');
      if (!btn) return null;
      btn.scrollIntoView({ block: 'center', inline: 'nearest' });
      const r = btn.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    assert(!!pt, `${L}: 📷 button on อกบน`);
    await page.touchscreen.tap(pt.x, pt.y);
    await page.waitForSelector('#mphoto-overlay:not([hidden])', { timeout: 5000 });
    const loaded = await page.waitForSelector('.mphoto-frame.is-loaded', { timeout: 4000 }).then(() => true).catch(() => false);
    const v1 = await page.evaluate(() => ({
      src: document.getElementById('mphoto-img')?.getAttribute('src') || '',
      cap: document.getElementById('mphoto-body')?.textContent || '',
    }));
    assert(loaded && v1.src.startsWith('data:image/png'), `${L}: tap 📷 → photo viewer loads image`);
    assert(/1\s*\/\s*2/.test(v1.cap), `${L}: viewer shows 1 / 2`);

    const png = Buffer.from(FAKE_PNG_DATA_URL.split(',')[1], 'base64');
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 5000 }),
      page.locator('#mphoto-overlay [data-mphoto-take][data-src="album"]').first().tap(),
    ]);
    await chooser.setFiles({ name: 'plate.png', mimeType: 'image/png', buffer: png });
    await page.waitForSelector('#mphoto-up-overlay:not([hidden]) [data-mphoto-up="upload"]', { timeout: 8000 });
    await page.locator('#mphoto-up-overlay [data-mphoto-up="upload"]').tap();
    const done = await page.waitForSelector('#mphoto-up-overlay [data-mphoto-up="view"]', { timeout: 10000 }).then(() => true).catch(() => false);
    const upText = await page.evaluate(() => document.getElementById('mphoto-up-body')?.textContent?.replace(/\s+/g, ' ').trim() || '');
    assert(done, `${L}: add photo → upload done (${upText.slice(0, 80)})`);
    const stats = await page.evaluate(() => window.__PNOTE_SYNC_TEST__.filesStats);
    assert(stats.uploadUrls === 1, `${L}: 1 upload-url call (${stats.uploadUrls})`);
    await shot(page, `${L.replace(/ /g, '-')}-added`);
    await page.locator('#mphoto-up-overlay [data-mphoto-up="view"]').tap();
    await page.waitForSelector('#mphoto-overlay:not([hidden])', { timeout: 5000 });
    await page.waitForTimeout(300);
    const v2 = await page.evaluate(() => ({
      src: document.getElementById('mphoto-img')?.getAttribute('src') || '',
      cap: document.getElementById('mphoto-body')?.textContent || '',
    }));
    assert(/\/\s*3/.test(v2.cap) && v2.src.length > 0, `${L}: viewer now has 3 photos (${(v2.cap.match(/\d+\s*\/\s*\d+/) || [''])[0]})`);
    await shot(page, `${L.replace(/ /g, '-')}-viewer`);
  } finally {
    await context.close();
  }
}

const started = startServer();
const baseUrl = started.then((s) => s.base);
const { server } = await started;
const browser = await chromium.launch({ headless: true });
console.log('FRONTEND', FRONTEND, 'BUILD', BUILD);

try {
  const wrap = async (label, fn) => {
    try { await fn(); } catch (err) { assert(false, `${label} threw ${String(err?.message || err).split('\n')[0]}`); }
  };
  await wrap('perf', () => perfProbe(browser));
  if (!PERF_ONLY) {
    for (const [width, height] of [[390, 844], [430, 932]]) {
      for (const scheme of ['light', 'dark']) {
        await wrap(`meal ${width}x${height}-${scheme}`, () => mealSuite(browser, { width, height, scheme }));
      }
    }
    await wrap('photo light', () => photoSuite(browser, { width: 390, height: 844, scheme: 'light' }));
    await wrap('photo dark', () => photoSuite(browser, { width: 430, height: 932, scheme: 'dark' }));
    assert(pageErrors.length === 0, `no page errors (${pageErrors.slice(0, 3).join(' | ')})`);
    assert(external.blocked === 0, `0 live Storage / Firestore requests (${external.blocked})`);
    assert(external.puts === 2, `fake photo PUTs only (${external.puts})`);
  }
} finally {
  await browser.close();
  server.close();
}

console.log(`\n${okCount} ok / ${failCount} fail`);
process.exit(failCount ? 1 : 0);
