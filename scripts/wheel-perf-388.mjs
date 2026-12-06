/**
 * Meal kcal / protein wheel — frame-cost probe (before / after build 388).
 * WebKit (iPhone 14 profile) + Chromium (4× CPU throttle, trace Layout scope, longtask observer).
 * Fake remote only (no Firestore / Storage / PIN). Clock via pin-page-clock (never page.clock).
 *
 * Flings are dispatched in-page, one move per animation frame (how iOS delivers touches), as
 * both pointer and touch events, so the old (pointer) and new (touch) wheels see the same input.
 *
 *   PNOTE_FRONTEND=/tmp/wheel-before/frontend PNOTE_PERF_TAG=before node scripts/wheel-perf-388.mjs
 *   PNOTE_PERF_TAG=after node scripts/wheel-perf-388.mjs
 *
 * JSON → .tmp-artifacts/wheel387/perf-<tag>.json
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinDateInit, repinPageDate } from './pin-page-clock.mjs';
import { chromium, webkit, devices, exampleLocalData, PINNED_ISO } from './muscle-376-fixture.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = process.env.PNOTE_FRONTEND ? path.resolve(process.env.PNOTE_FRONTEND) : path.join(ROOT, 'frontend');
const OUT = path.join(ROOT, '.tmp-artifacts/wheel387');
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
    const remote = { payload: JSON.parse(JSON.stringify(d.localData)) };
    window.__PNOTE_SYNC_TEST__ = {
      skipAuth: true,
      online: true,
      getUser: () => d.user,
      getRemote: () => remote.payload,
      commitRemote: (_id, p) => { remote.payload = JSON.parse(JSON.stringify(p)); },
      setRemote: (p) => { remote.payload = JSON.parse(JSON.stringify(p)); },
      watchRemoteNotes: (_s, onData) => {
        const t = setTimeout(() => onData(JSON.parse(JSON.stringify(remote.payload))), 60);
        return () => clearTimeout(t);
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

    // Per rAF callback: script time, then the style + layout its DOM writes cost (forced flush).
    const rec = { on: false, cb: [] };
    window.__wheelPerf = rec;
    const orig = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (fn) => orig((t) => {
      if (!rec.on) { fn(t); return; }
      const s = performance.now();
      fn(t);
      const m = performance.now();
      void document.documentElement.offsetWidth;
      const e = performance.now();
      rec.cb.push([t, m - s, e - m]);
    });
  }, { localData: exampleLocalData(), build: BUILD, user: FAKE_OWNER });
}

/** In-page driver: flings / drags on a wheel, one input event per frame. */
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
      const px = x + scrollX;
      const py = y + scrollY;
      const t = document.createTouch(window, win, 7, px, py, x, y);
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
      const cur = list.style.transform + [...list.children].map((c) => c.style.transform).join();
      still = cur === last ? still + 1 : 0;
      last = cur;
      if (still >= 12) return true;
    }
    return false;
  }
  /** Drag dy px over `frames` frames; `holdFrames` still frames before lift; `burst` = last 2 moves in one task. */
  async function gesture(id, dy, frames, { holdFrames = 0, burst = false } = {}) {
    const win = winOf(id);
    const r = win.getBoundingClientRect();
    const x = r.left + r.width / 2;
    let y = r.top + r.height / 2;
    send(win, 'start', x, y);
    await raf();
    for (let i = 0; i < frames; i += 1) {
      y += dy / frames;
      send(win, 'move', x, y);
      if (burst && i === frames - 2) { i += 1; y += dy / frames; send(win, 'move', x, y); }
      await raf();
    }
    for (let i = 0; i < holdFrames; i += 1) await raf();
    send(win, 'end', x, y);
    await settled(win);
  }
  /**
   * Main-thread cost of one drag frame without timer quantisation (WebKit clamps performance.now
   * to 1ms): rAF callbacks are queued and run right after each move, then style + layout is
   * forced; `steps` frames are timed as one block.
   */
  async function syncBench(id, steps, dyPerStep) {
    const win = winOf(id);
    const r = win.getBoundingClientRect();
    const x = r.left + r.width / 2;
    let y = r.top + r.height / 2;
    const q = [];
    const realRaf = window.requestAnimationFrame;
    const realCaf = window.cancelAnimationFrame;
    window.requestAnimationFrame = (cb) => { q.push(cb); return q.length; };
    window.cancelAnimationFrame = () => {};
    const drain = () => { while (q.length) q.shift()(performance.now()); };
    send(win, 'start', x, y);
    drain();
    const t0 = performance.now();
    for (let i = 0; i < steps; i += 1) {
      y += dyPerStep;
      send(win, 'move', x, y);
      drain();
      void document.documentElement.offsetWidth;
    }
    const ms = performance.now() - t0;
    for (let i = 0; i < 8; i += 1) { send(win, 'move', x, y); drain(); }
    window.requestAnimationFrame = realRaf;
    window.cancelAnimationFrame = realCaf;
    await raf(); await raf(); await raf(); await raf(); await raf(); await raf();
    send(win, 'end', x, y);
    await settled(win);
    return ms / steps;
  }
  window.__wheelDrive = { gesture, syncBench, touchOk: () => touchOk };
}

async function openSheet(page) {
  await page.waitForSelector('#calorie-fab-meal', { state: 'visible', timeout: 15000 });
  await page.locator('#calorie-fab-meal').tap();
  await page.waitForSelector('#calorie-meal-drums:not([hidden])', { timeout: 5000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector('#cq-drum-prot .drum-window').scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(200);
}

const readVals = (page) => page.evaluate(() => document.getElementById('cq-drum-readout-val')?.textContent || '');

function stats(arr) {
  if (!arr.length) return { n: 0 };
  const s = [...arr].sort((a, b) => a - b);
  const q = (p) => +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(3);
  return { n: s.length, p50: q(0.5), p95: q(0.95), max: +s[s.length - 1].toFixed(3), sum: +s.reduce((a, b) => a + b, 0).toFixed(1) };
}

async function runEngine(engineName, base) {
  const engine = engineName === 'webkit' ? webkit : chromium;
  const browser = await engine.launch({ headless: true });
  const dev = devices['iPhone 14'];
  const ctxOpts = engineName === 'webkit'
    ? { ...dev, locale: 'th-TH', timezoneId: 'Asia/Bangkok' }
    : { viewport: dev.viewport, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: 'th-TH', timezoneId: 'Asia/Bangkok' };
  const context = await browser.newContext(ctxOpts);
  await installHook(context);
  await context.addInitScript(driverInit);
  if (process.env.PERF_CSS) {
    await context.addInitScript((css) => {
      document.addEventListener('DOMContentLoaded', () => {
        const s = document.createElement('style');
        s.textContent = css;
        document.head.append(s);
      });
    }, process.env.PERF_CSS);
  }
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e?.message || e)));
  await page.route(/firebasestorage|storage\.googleapis|firestore\.googleapis/, (r) => r.abort());
  await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded' });
  await repinPageDate(page, PINNED_ISO);
  await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__?.app?.cloudHydrated?.(), null, { timeout: 25000 });
  await openSheet(page);

  let cdp = null;
  const trace = [];
  if (engineName === 'chromium') {
    cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    cdp.on('Tracing.dataCollected', (e) => trace.push(...e.value));
    await cdp.send('Tracing.start', {
      categories: 'devtools.timeline,disabled-by-default-devtools.timeline',
      transferMode: 'ReportEvents',
    });
    await page.evaluate(() => {
      window.__longTasks = [];
      try {
        new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__longTasks.push(e.duration)))
          .observe({ type: 'longtask', buffered: false });
      } catch { /* */ }
    });
  }

  await page.evaluate(() => {
    window.__mut = 0;
    window.__mutContent = 0;
    window.__mo = new MutationObserver((rs) => {
      window.__mut += rs.length;
      rs.forEach((m) => { if (!(m.type === 'attributes' && m.attributeName === 'style')) window.__mutContent += 1; });
    });
    window.__mo.observe(document.getElementById('calorie-meal-drums'), { subtree: true, childList: true, attributes: true, characterData: true });
    window.__gaps = [];
    let last = performance.now();
    window.__gapOn = true;
    const loop = (t) => { window.__gaps.push(t - last); last = t; if (window.__gapOn) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    window.__wheelPerf.on = true;
  });

  // 6 fast flings + 2 slow drags per wheel (≈ iOS flick 1.3–2 px/ms released at speed).
  const t0 = Date.now();
  for (const id of ['cq-drum-kcal', 'cq-drum-prot']) {
    for (const dy of [-200, -260, 200, -240, 260, -220]) {
      await page.evaluate(([i, d]) => window.__wheelDrive.gesture(i, d, 9), [id, dy]);
    }
    await page.evaluate((i) => window.__wheelDrive.gesture(i, -400, 60, { holdFrames: 6 }), id);
    await page.evaluate((i) => window.__wheelDrive.gesture(i, 400, 60, { holdFrames: 6 }), id);
  }
  const wallMs = Date.now() - t0;

  const raw = await page.evaluate(() => {
    window.__wheelPerf.on = false;
    window.__gapOn = false;
    window.__mo.disconnect();
    return { cb: window.__wheelPerf.cb, gaps: window.__gaps.slice(3), mut: window.__mut, mutContent: window.__mutContent, long: window.__longTasks || null, touch: window.__wheelDrive.touchOk() };
  });

  let layoutScope = null;
  if (cdp) {
    const done = new Promise((r) => cdp.once('Tracing.tracingComplete', r));
    await cdp.send('Tracing.end');
    await done;
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    const layouts = trace.filter((e) => e.name === 'Layout' && e.ph === 'X');
    const dirty = layouts.map((e) => e.args?.beginData?.dirtyObjects || 0);
    const total = layouts.map((e) => e.args?.beginData?.totalObjects || 0);
    const paints = trace.filter((e) => e.name === 'Paint');
    const styles = trace.filter((e) => e.name === 'UpdateLayoutTree' && e.ph === 'X');
    layoutScope = {
      layouts: layouts.length,
      layoutMs: stats(layouts.map((e) => e.dur / 1000)),
      dirtyObjects: stats(dirty),
      totalObjects: stats(total),
      paints: paints.length,
      styleRecalcs: styles.length,
      styleElements: stats(styles.map((e) => e.args?.elementCount || 0)),
    };
  }

  // Group rAF callbacks by frame timestamp → per-frame script + style/layout cost.
  const frames = new Map();
  raw.cb.forEach(([t, s, l]) => {
    const f = frames.get(t) || { s: 0, l: 0 };
    f.s += s; f.l += l;
    frames.set(t, f);
  });
  const fr = [...frames.values()];
  const res = {
    engine: engineName,
    tag: TAG,
    build: BUILD,
    touchEventsDispatched: raw.touch,
    wallMs,
    frames: fr.length,
    scriptMsPerFrame: stats(fr.map((f) => f.s)),
    styleLayoutMsPerFrame: stats(fr.map((f) => f.l)),
    framesLayoutOver1ms: fr.filter((f) => f.l > 1).length,
    frameGapMs: stats(raw.gaps),
    gapsOver20: raw.gaps.filter((g) => g > 20).length,
    gapsOver34: raw.gaps.filter((g) => g > 34).length,
    gapsOver50: raw.gaps.filter((g) => g > 50).length,
    domMutations: raw.mut,
    domMutationsNonStyle: raw.mutContent,
    longTasks: raw.long ? { count: raw.long.length, ...stats(raw.long) } : 'n/a (WebKit has no Long Tasks API; see gapsOver50)',
    layoutScope,
    finalReadout: await readVals(page),
    pageErrors: errors,
  };

  // Release-velocity checks: hold still then lift must not coast; a 2-event burst must not launch.
  const vel = {};
  for (const [name, opts] of [['normalLift', {}], ['holdThenLift', { holdFrames: 18 }], ['burstLift', { burst: true }]]) {
    await page.evaluate(() => {
      const w = document.querySelector('#cq-drum-prot .drum-window');
      w.scrollIntoView({ block: 'center' });
    });
    await page.locator('#calorie-quick-cancel').tap();
    await page.waitForTimeout(600);
    await openSheet(page);
    // 12 frames × 10px = 120px = 3 rows up → protein 3 if no coast.
    await page.evaluate(([o]) => window.__wheelDrive.gesture('cq-drum-prot', -120, 12, o), [opts]);
    vel[name] = await page.evaluate(() => document.querySelector('#cq-drum-prot .drum-item.is-selected')?.firstChild?.textContent?.trim());
  }
  res.velocityChecks = vel;

  // Per-frame drag cost (ms, median of 3 runs) — kcal 100 rows / protein 150 rows at 4px per frame.
  const bench = {};
  for (const [id, steps] of [['cq-drum-kcal', 1000], ['cq-drum-prot', 1500]]) {
    const runs = [];
    for (let k = 0; k < 3; k += 1) {
      await page.locator('#calorie-quick-cancel').tap();
      await page.waitForTimeout(600);
      await openSheet(page);
      runs.push(await page.evaluate(([i, n]) => window.__wheelDrive.syncBench(i, n, -4), [id, steps]));
    }
    runs.sort((a, b) => a - b);
    bench[id] = { msPerFrame: +runs[1].toFixed(4), runs: runs.map((v) => +v.toFixed(4)), readout: await readVals(page) };
  }
  res.syncDragBench = bench;
  await browser.close();
  return res;
}

const { server, base } = await startServer();
const results = [];
try {
  for (const e of ENGINES) {
    const r = await runEngine(e, base);
    console.log(JSON.stringify(r, null, 1));
    results.push(r);
  }
} finally {
  server.close();
}
fs.writeFileSync(path.join(OUT, `perf-${TAG}.json`), JSON.stringify(results, null, 2));
console.log('wrote', path.join(OUT, `perf-${TAG}.json`));
