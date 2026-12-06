/**
 * Meal wheel probe (build 390): frame gaps while spinning, quiet vs. a fake-remote snapshot storm,
 * plus Chromium layer / paint / layout counts. Fake remote only (no Firestore / Storage / PIN).
 * Clock via pin-page-clock (never page.clock). 180 generated days so a calorie re-render costs
 * what it does on a real account.
 *
 *   PNOTE_FRONTEND=/tmp/wheel-before/frontend PNOTE_PERF_TAG=before node scripts/wheel-perf-390.mjs
 *   PNOTE_PERF_TAG=after node scripts/wheel-perf-390.mjs
 *
 * JSON → .tmp-artifacts/wheel389/perf-<tag>.json
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinDateInit, repinPageDate } from './pin-page-clock.mjs';
import { chromium, webkit, devices, exampleLocalData, PINNED_ISO } from './muscle-376-fixture.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = process.env.PNOTE_FRONTEND ? path.resolve(process.env.PNOTE_FRONTEND) : path.join(ROOT, 'frontend');
const OUT = process.env.PNOTE_PERF_OUT
  ? path.resolve(process.env.PNOTE_PERF_OUT)
  : path.join(process.env.HOME || ROOT, 'p-note/.tmp-artifacts/wheel389');
fs.mkdirSync(OUT, { recursive: true });
const BUILD = (fs.readFileSync(path.join(FRONTEND, 'note.html'), 'utf8').match(/pnote-build" content="(\d+)"/) || [])[1] || '?';
const TAG = process.env.PNOTE_PERF_TAG || `b${BUILD}`;
const ENGINES = (process.env.ENGINES || 'webkit,chromium').split(',');

const FAKE_OWNER = {
  uid: 'google-owner',
  email: 'yohaken@gmail.com',
  emailVerified: true,
  isAnonymous: false,
  providerId: 'google.com',
  providerData: [{ providerId: 'google.com', email: 'yohaken@gmail.com' }],
};

function bigLocalData() {
  const d = exampleLocalData();
  const days = d.calorie.days;
  const base = Date.parse(`${days[0].date}T00:00:00.000Z`);
  for (let n = 1; n <= 178; n += 1) {
    const date = new Date(base - n * 86400000).toISOString().slice(0, 10);
    days.unshift({
      id: `day-${date}`,
      date,
      updatedAt: `${date}T04:00:00.000Z`,
      meals: [`${400 + (n % 7) * 30},${30 + (n % 5)}`, `${520 + (n % 3) * 40},40`, `${610 - (n % 4) * 25},45`],
      mealsAt: [`${date}T01:00:00.000Z`, `${date}T05:30:00.000Z`, `${date}T12:00:00.000Z`],
      weight: 86 - n * 0.01,
      weightAt: `${date}T00:15:00.000Z`,
      waist: 93 - n * 0.005,
      waistAt: `${date}T00:16:00.000Z`,
      mus: (n % 3) * 150,
    });
  }
  return d;
}

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let p = decodeURIComponent((req.url || '/').split('?')[0]);
      if (p === '/') p = '/note.html';
      const fp = path.join(FRONTEND, p.replace(/^\//, ''));
      if (!fp.startsWith(FRONTEND) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
        res.writeHead(404); res.end(); return;
      }
      const ct = fp.endsWith('.html') ? 'text/html; charset=utf-8' : fp.endsWith('.js') ? 'text/javascript'
        : fp.endsWith('.css') ? 'text/css' : fp.endsWith('.json') ? 'application/json' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct, 'Cache-Control': 'no-store' });
      fs.createReadStream(fp).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` }));
  });
}

async function installHook(context) {
  await context.addInitScript(pinDateInit, { pinnedIso: PINNED_ISO });
  await context.addInitScript((d) => {
    const remote = { payload: JSON.parse(JSON.stringify(d.localData)), listeners: new Set(), n: 0 };
    window.__fakeRemote = remote;
    /** Another device edits today's first meal: a content change that repaints the calorie table. */
    window.__emitSnap = () => {
      remote.n += 1;
      const p = remote.payload;
      const at = new Date(Date.now() + remote.n).toISOString();
      const day = p.calorie.days.find((x) => x.date === '2026-11-30');
      day.meals = [`${600 + remote.n},${10 + (remote.n % 50)}`, ...day.meals.slice(1)];
      day.mealsAt = [at, ...(day.mealsAt || []).slice(1)];
      day.updatedAt = at;
      p.calorie.updatedAt = at;
      p.updatedAt = at;
      window.__snapSent = (window.__snapSent || 0) + 1;
      remote.listeners.forEach((fn) => fn(JSON.parse(JSON.stringify(p))));
      return 600 + remote.n;
    };
    /** Own write coming back: same content again (no table change, still a full merge pass). */
    window.__emitEcho = () => {
      window.__snapSent = (window.__snapSent || 0) + 1;
      remote.listeners.forEach((fn) => fn(JSON.parse(JSON.stringify(remote.payload))));
      return null;
    };
    window.__PNOTE_SYNC_TEST__ = {
      skipAuth: true,
      online: true,
      getUser: () => d.user,
      getRemote: () => remote.payload,
      commitRemote: (_id, p) => { remote.payload = JSON.parse(JSON.stringify(p)); },
      setRemote: (p) => { remote.payload = JSON.parse(JSON.stringify(p)); },
      watchRemoteNotes: (_s, onData) => {
        remote.listeners.add(onData);
        const t = setTimeout(() => onData(JSON.parse(JSON.stringify(remote.payload))), 60);
        return () => { clearTimeout(t); remote.listeners.delete(onData); };
      },
      pushRemoteNotesMerged: async (spaceId, resolveMerged) => {
        const dec = resolveMerged(remote.payload);
        if (!dec || dec.write === false) return { written: false, data: dec?.data ?? remote.payload, remote: remote.payload, flushedIds: null };
        remote.payload = JSON.parse(JSON.stringify(dec.data));
        return { written: true, data: remote.payload, remote: remote.payload, flushedIds: null };
      },
      filesFetchJson: async () => { throw new Error('files_blocked_in_test'); },
    };
    try {
      localStorage.setItem('pnote_gate', 'v2:ok');
      localStorage.setItem('pnote_active_space', 'sp-pnote-shared');
      localStorage.setItem('pnote_auth_provider', 'google');
      localStorage.setItem('pnote_active_build', document.querySelector('meta[name="pnote-build"]')?.content || d.build);
      localStorage.setItem('pnote_local_data', JSON.stringify(d.localData));
      localStorage.removeItem('pnote_pending_writes');
      localStorage.removeItem('pnote_meal_batch');
      localStorage.setItem('pnote_mode', 'calorie');
      localStorage.setItem('pnote-entry-mode', 'slider');
    } catch { /* */ }
  }, { localData: bigLocalData(), build: BUILD, user: FAKE_OWNER });
}

/** In-page driver: one input event per animation frame (how iOS delivers touches). */
function driverInit() {
  const raf = () => new Promise((r) => requestAnimationFrame(r));
  const winOf = (id) => document.querySelector(`#${id} .drum-window`);
  let touchOk = null;
  function send(win, type, x, y) {
    const pType = { start: 'pointerdown', move: 'pointermove', end: 'pointerup', cancel: 'pointercancel' }[type];
    const tType = { start: 'touchstart', move: 'touchmove', end: 'touchend', cancel: 'touchcancel' }[type];
    win.dispatchEvent(new PointerEvent(pType, {
      pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: type === 'end' ? 0 : 1,
      clientX: x, clientY: y, bubbles: true, cancelable: true, composed: true,
    }));
    if (touchOk === false) return;
    const ended = type === 'end' || type === 'cancel';
    try {
      const t = new Touch({ identifier: 7, target: win, clientX: x, clientY: y, pageX: x, pageY: y, screenX: x, screenY: y });
      const live = ended ? [] : [t];
      win.dispatchEvent(new TouchEvent(tType, {
        touches: live, targetTouches: live, changedTouches: [t], bubbles: true, cancelable: true, composed: true,
      }));
      touchOk = 'Touch';
      return;
    } catch { /* WebKit: no Touch constructor */ }
    try {
      const t = document.createTouch(window, win, 7, x + scrollX, y + scrollY, x, y);
      const live = ended ? document.createTouchList() : document.createTouchList(t);
      win.dispatchEvent(new TouchEvent(tType, {
        touches: live, targetTouches: live, changedTouches: document.createTouchList(t), bubbles: true, cancelable: true, composed: true,
      }));
      touchOk = 'createTouch';
    } catch (err) { touchOk = false; window.__touchErr = String(err); }
  }
  async function settled(win, maxMs = 3500) {
    const list = win.querySelector('.drum-list');
    let last = '';
    let still = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < maxMs) {
      await raf();
      const cur = list.style.transform + [...list.querySelectorAll('.drum-item')].map((c) => c.style.transform + c.textContent).join();
      still = cur === last ? still + 1 : 0;
      last = cur;
      if (still >= 8) return true;
    }
    return false;
  }
  async function gesture(id, dy, frames, { holdFrames = 0 } = {}) {
    const win = winOf(id);
    const r = win.getBoundingClientRect();
    const x = r.left + r.width / 2;
    let y = r.top + r.height / 2;
    const w = { start: performance.now(), end: 0 };
    window.__gestures.push(w);
    send(win, 'start', x, y);
    await raf();
    for (let i = 0; i < frames; i += 1) {
      y += dy / frames;
      send(win, 'move', x, y);
      await raf();
    }
    for (let i = 0; i < holdFrames; i += 1) await raf();
    send(win, 'end', x, y);
    await settled(win);
    w.end = performance.now();
  }
  window.__gestures = [];
  window.__wheelDrive = { gesture, touchOk: () => touchOk };
}

async function openSheet(page) {
  await page.waitForSelector('#calorie-fab-meal', { state: 'visible', timeout: 15000 });
  await page.locator('#calorie-fab-meal').tap();
  await page.waitForSelector('#calorie-meal-drums:not([hidden])', { timeout: 5000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector('#cq-drum-prot .drum-window').scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(200);
}

function stats(arr) {
  if (!arr.length) return { n: 0 };
  const s = [...arr].sort((a, b) => a - b);
  const q = (p) => +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(2);
  return { n: s.length, p50: q(0.5), p95: q(0.95), max: +s[s.length - 1].toFixed(2) };
}

async function chromiumLayerCount(cdp, page) {
  let latest = null;
  const onTree = (e) => { if (e.layers) latest = e.layers; };
  cdp.on('LayerTree.layerTreeDidChange', onTree);
  await cdp.send('LayerTree.enable');
  await page.evaluate(() => window.__wheelDrive.gesture('cq-drum-prot', -80, 8));
  await new Promise((r) => setTimeout(r, 600));
  await cdp.send('LayerTree.disable');
  cdp.off('LayerTree.layerTreeDidChange', onTree);
  if (!latest) return null;
  const drawn = latest.filter((l) => l.drawsContent);
  return { total: latest.length, drawsContent: drawn.length };
}

const FLINGS = [-200, -260, 200, -240];

async function spinPhase(page, { storm, echo = false }) {
  await page.evaluate((s) => {
    window.__gestures = [];
    window.__tbodyMut = [];
    window.__mo?.disconnect();
    const tb = document.getElementById('calorie-tbody') || document.querySelector('.calorie-table tbody');
    window.__mo = new MutationObserver(() => window.__tbodyMut.push(performance.now()));
    if (tb) window.__mo.observe(tb, { subtree: true, childList: true, characterData: true });
    window.__gaps = [];
    let last = performance.now();
    window.__gapOn = true;
    window.__gapAt = [];
    const loop = (t) => { window.__gaps.push(t - last); window.__gapAt.push(t); last = t; if (window.__gapOn) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    window.__snapSent = 0;
    window.__lastSnapVal = null;
    if (s) window.__storm = setInterval(() => { window.__lastSnapVal = window.__emitSnap(); }, 200);
  }, storm);
  if (echo) await page.evaluate(() => { window.__storm = setInterval(() => window.__emitEcho(), 200); });
  for (const id of ['cq-drum-kcal', 'cq-drum-prot']) {
    for (const dy of FLINGS) {
      await page.evaluate(([i, d]) => window.__wheelDrive.gesture(i, d, 9), [id, dy]);
    }
    await page.evaluate((i) => window.__wheelDrive.gesture(i, -400, 50, { holdFrames: 4 }), id);
  }
  return page.evaluate(async () => {
    clearInterval(window.__storm);
    window.__gapOn = false;
    const gaps = window.__gaps.slice(3);
    const inGesture = (t) => window.__gestures.some((w) => t >= w.start && t <= (w.end || Infinity));
    const mutDuring = window.__tbodyMut.filter(inGesture).length;
    const gIn = window.__gaps.filter((g, i) => i >= 3 && inGesture(window.__gapAt[i]));
    await new Promise((r) => setTimeout(r, 700));
    const want = window.__lastSnapVal;
    const tb = document.getElementById('calorie-tbody') || document.querySelector('.calorie-table tbody');
    const cal = window.__PNOTE_SYNC_TEST__?.app?.getCalorie?.();
    const today = cal?.days?.find((x) => x.date === '2026-11-30');
    const flushed = want == null ? null : {
      state: String(today?.meals?.[0] || '').startsWith(`${want},`),
      view: (document.getElementById('calorie-view')?.textContent || '').includes(String(want)),
    };
    window.__mo.disconnect();
    return {
      gestures: window.__gestures.length,
      snapshotsSent: window.__snapSent,
      tbodyMutationsDuringGesture: mutDuring,
      tbodyMutationsTotal: window.__tbodyMut.length,
      latestSnapshotOnTableAfterSettle: flushed,
      frameGapMs: (() => {
        const s = [...gaps].sort((a, b) => a - b);
        const q = (p) => +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(2);
        return { n: s.length, p50: q(0.5), p95: q(0.95), max: +s[s.length - 1].toFixed(2) };
      })(),
      inGestureGapMs: (() => {
        const s = [...gIn].sort((a, b) => a - b);
        if (!s.length) return { n: 0 };
        const q = (p) => +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(2);
        return { n: s.length, p50: q(0.5), p95: q(0.95), max: +s[s.length - 1].toFixed(2), over34: gIn.filter((g) => g > 34).length, over50: gIn.filter((g) => g > 50).length };
      })(),
      gapsOver20: gaps.filter((g) => g > 20).length,
      gapsOver34: gaps.filter((g) => g > 34).length,
      gapsOver50: gaps.filter((g) => g > 50).length,
      readout: document.getElementById('cq-drum-readout-val')?.textContent || '',
    };
  });
}

async function runEngine(engineName, base, size) {
  const engine = engineName === 'webkit' ? webkit : chromium;
  const browser = await engine.launch({ headless: true });
  const dev = size === 'pro-max' ? devices['iPhone 14 Pro Max'] : devices['iPhone 14'];
  const ctxOpts = engineName === 'webkit'
    ? { ...dev, locale: 'th-TH', timezoneId: 'Asia/Bangkok' }
    : { viewport: dev.viewport, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: 'th-TH', timezoneId: 'Asia/Bangkok' };
  const context = await browser.newContext(ctxOpts);
  await installHook(context);
  await context.addInitScript(driverInit);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e?.message || e)));
  await page.route(/firebasestorage|storage\.googleapis|firestore\.googleapis/, (r) => r.abort());
  await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded' });
  await repinPageDate(page, PINNED_ISO);
  await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__?.app?.cloudHydrated?.(), null, { timeout: 25000 });
  await openSheet(page);

  const res = { engine: engineName, tag: TAG, build: BUILD, viewport: dev.viewport };
  let cdp = null;
  const trace = [];
  if (engineName === 'chromium') {
    cdp = await context.newCDPSession(page);
    res.layers = await chromiumLayerCount(cdp, page);
    res.wheelLayerHints = await page.evaluate(() => {
      const els = [...document.querySelectorAll('#calorie-meal-drums *')];
      return els.filter((el) => {
        const cs = getComputedStyle(el);
        return cs.willChange !== 'auto' || cs.transform !== 'none';
      }).length;
    });
    await cdp.send('Performance.enable');
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  }

  for (const [phase, storm, echo] of [['quiet', false, false], ['echo', false, true], ['storm', true, false]]) {
    let m0 = null;
    if (cdp) {
      trace.length = 0;
      cdp.on('Tracing.dataCollected', (e) => trace.push(...e.value));
      await cdp.send('Tracing.start', { categories: 'devtools.timeline', transferMode: 'ReportEvents' });
      m0 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
      await page.evaluate(() => {
        window.__longTasks = [];
        window.__lto?.disconnect();
        try {
          window.__lto = new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__longTasks.push(e.duration)));
          window.__lto.observe({ type: 'longtask', buffered: false });
        } catch { /* */ }
      });
    }
    const r = await spinPhase(page, { storm, echo });
    if (cdp) {
      const m1 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
      const done = new Promise((ok) => cdp.once('Tracing.tracingComplete', ok));
      await cdp.send('Tracing.end');
      await done;
      cdp.removeAllListeners('Tracing.dataCollected');
      const long = await page.evaluate(() => window.__longTasks || []);
      r.chromium = {
        layoutCount: m1.LayoutCount - m0.LayoutCount,
        styleRecalcCount: m1.RecalcStyleCount - m0.RecalcStyleCount,
        paintEvents: trace.filter((e) => e.name === 'Paint').length,
        layoutMs: +((m1.LayoutDuration - m0.LayoutDuration) * 1000).toFixed(1),
        scriptMs: +((m1.ScriptDuration - m0.ScriptDuration) * 1000).toFixed(1),
        longTasks: { count: long.length, ...stats(long) },
      };
    }
    res[phase] = r;
  }
  if (cdp) await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  res.pageErrors = errors;
  await browser.close();
  return res;
}

const { server, base } = await startServer();
const results = [];
try {
  for (const size of (process.env.SIZES || 'iphone14').split(',')) {
    for (const e of ENGINES) {
      const r = await runEngine(e, base, size);
      r.size = size;
      console.log(JSON.stringify(r, null, 1));
      results.push(r);
    }
  }
} finally {
  server.close();
}
fs.writeFileSync(path.join(OUT, `perf-${TAG}.json`), JSON.stringify(results, null, 2));
console.log('wrote', path.join(OUT, `perf-${TAG}.json`));
