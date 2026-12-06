/**
 * Build 390 interaction gate — defer remote snapshots / calorie re-renders / autosave
 * while a meal wheel is dragging or animating. Fake remote only (no Firestore / Storage /
 * live PIN). Clock via pin-page-clock (never page.clock). WebKit · iPhone 14 · light.
 *
 *   node scripts/test-wheel-gate-390.mjs
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinDateInit, repinPageDate } from './pin-page-clock.mjs';
import { webkit, devices, exampleLocalData, PINNED_ISO, DATE_KEY } from './muscle-376-fixture.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = process.env.PNOTE_FRONTEND ? path.resolve(process.env.PNOTE_FRONTEND) : path.join(ROOT, 'frontend');
const BUILD = (fs.readFileSync(path.join(FRONTEND, 'note.html'), 'utf8').match(/pnote-build" content="(\d+)"/) || [])[1] || '?';

let okCount = 0;
let failCount = 0;
function assert(cond, msg) {
  if (cond) { okCount += 1; console.log('PASS:', msg); }
  else { failCount += 1; console.error('FAIL:', msg); }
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
        : fp.endsWith('.css') ? 'text/css' : fp.endsWith('.json') ? 'application/json'
          : fp.endsWith('.png') ? 'image/png' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': ct, 'Cache-Control': 'no-store' });
      fs.createReadStream(fp).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` }));
  });
}

const FAKE_OWNER = {
  uid: 'google-owner',
  email: 'yohaken@gmail.com',
  emailVerified: true,
  isAnonymous: false,
  providerId: 'google.com',
  providerData: [{ providerId: 'google.com', email: 'yohaken@gmail.com' }],
};

async function installHook(context) {
  await context.addInitScript(pinDateInit, { pinnedIso: PINNED_ISO });
  await context.addInitScript((d) => {
    const remote = { payload: JSON.parse(JSON.stringify(d.localData)), listeners: new Set(), n: 0 };
    window.__fakeRemote = remote;
    window.__emitSnap = () => {
      remote.n += 1;
      const p = remote.payload;
      const at = new Date(Date.now() + remote.n).toISOString();
      const day = (p.calorie?.days || []).find((x) => x.date === d.dateKey);
      if (!day) throw new Error(`emitSnap: no day ${d.dateKey}`);
      day.meals = [`${600 + remote.n},${10 + remote.n}`, ...(day.meals || []).slice(1)];
      day.mealsAt = [at, ...(day.mealsAt || []).slice(1)];
      day.updatedAt = at;
      p.calorie.updatedAt = at;
      p.updatedAt = at;
      remote.listeners.forEach((fn) => fn(JSON.parse(JSON.stringify(p))));
      return 600 + remote.n;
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
        if (!dec || dec.write === false) {
          return { written: false, data: dec?.data ?? remote.payload, remote: remote.payload, flushedIds: null };
        }
        remote.payload = JSON.parse(JSON.stringify(dec.data));
        return { written: true, data: remote.payload, remote: remote.payload, flushedIds: null };
      },
      filesFetchJson: async () => { throw new Error('files_blocked_in_test'); },
    };
    try {
      if (sessionStorage.getItem('wheel390_seeded')) return;
      sessionStorage.setItem('wheel390_seeded', '1');
      localStorage.setItem('pnote_gate', 'v2:ok');
      localStorage.setItem('pnote_active_space', 'sp-pnote-shared');
      localStorage.setItem('pnote_auth_provider', 'google');
      localStorage.setItem('pnote_active_build', document.querySelector('meta[name="pnote-build"]')?.content || d.build);
      localStorage.setItem('pnote_local_data', JSON.stringify(d.localData));
      localStorage.removeItem('pnote_pending_writes');
      localStorage.removeItem('pnote_meal_batch');
      localStorage.setItem('pnote-entry-mode', 'slider');
      localStorage.setItem('pnote_mode', 'calorie');
    } catch { /* */ }
  }, { localData: exampleLocalData(), build: BUILD, user: FAKE_OWNER, dateKey: DATE_KEY });
}

/** In-page touch driver + mutation probe helpers. */
function driverInit() {
  const raf = () => new Promise((r) => requestAnimationFrame(r));
  const winOf = (id) => document.querySelector(`#${id} .drum-window`);
  function touchEvt(win, type, x, y, id = 7) {
    const ended = type === 'touchend' || type === 'touchcancel';
    let t;
    let list;
    try {
      t = new Touch({ identifier: id, target: win, clientX: x, clientY: y });
      list = (...a) => a;
    } catch {
      t = document.createTouch(window, win, id, x + scrollX, y + scrollY, x, y);
      list = (...a) => document.createTouchList(...a);
    }
    const ev = new TouchEvent(type, {
      touches: ended ? list() : list(t), targetTouches: ended ? list() : list(t), changedTouches: list(t),
      bubbles: true, cancelable: true, composed: true,
    });
    win.dispatchEvent(ev);
    return ev.defaultPrevented;
  }
  function pointerEvt(win, type, x, y) {
    win.dispatchEvent(new PointerEvent(type, {
      pointerId: 9, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true, cancelable: true,
    }));
  }
  async function settled(id, maxMs = 3500) {
    const win = winOf(id);
    if (!win) return -1;
    const list = win.querySelector('.drum-list');
    let last = '';
    let still = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < maxMs) {
      await raf();
      const texts = [...win.querySelectorAll('.drum-item')].map((c) => c.textContent).join('\0');
      const cur = `${list?.style.transform || ''}|${texts}`;
      still = cur === last ? still + 1 : 0;
      last = cur;
      if (still >= 10) return performance.now() - t0;
    }
    return -1;
  }

  /** Start a drag and leave the finger down (no touchend). */
  async function startDrag(id, dy, frames) {
    const win = winOf(id);
    win.scrollIntoView({ block: 'center' });
    await raf();
    const r = win.getBoundingClientRect();
    const x = r.left + r.width / 2;
    let y = r.top + r.height / 2;
    pointerEvt(win, 'pointerdown', x, y);
    touchEvt(win, 'touchstart', x, y);
    await raf();
    for (let i = 0; i < frames; i += 1) {
      y += dy / frames;
      pointerEvt(win, 'pointermove', x, y);
      touchEvt(win, 'touchmove', x, y);
      await raf();
    }
    return { x, y, id };
  }

  async function continueDrag(id, dy, frames, pos) {
    const win = winOf(id);
    let { x, y } = pos;
    for (let i = 0; i < frames; i += 1) {
      y += dy / frames;
      pointerEvt(win, 'pointermove', x, y);
      touchEvt(win, 'touchmove', x, y);
      await raf();
    }
    return { x, y, id: pos.id };
  }

  function endDrag(id, pos, { cancel = false } = {}) {
    const win = winOf(id);
    const { x, y } = pos;
    if (cancel) {
      touchEvt(win, 'touchcancel', x, y);
      pointerEvt(win, 'pointercancel', x, y);
    } else {
      pointerEvt(win, 'pointerup', x, y);
      touchEvt(win, 'touchend', x, y);
    }
  }

  /** Fling: few fast moves then lift (returns before settle). */
  async function fling(id, dy, frames = 9) {
    const win = winOf(id);
    win.scrollIntoView({ block: 'center' });
    await raf();
    const r = win.getBoundingClientRect();
    const x = r.left + r.width / 2;
    let y = r.top + r.height / 2;
    pointerEvt(win, 'pointerdown', x, y);
    touchEvt(win, 'touchstart', x, y);
    await raf();
    for (let i = 0; i < frames; i += 1) {
      y += dy / frames;
      pointerEvt(win, 'pointermove', x, y);
      touchEvt(win, 'touchmove', x, y);
      await raf();
    }
    pointerEvt(win, 'pointerup', x, y);
    touchEvt(win, 'touchend', x, y);
  }

  function startMutWatch() {
    const view = document.getElementById('calorie-view');
    const overlay = document.getElementById('calorie-quick-overlay');
    window.__mutCount = 0;
    window.__mutAfter = 0;
    if (window.__mutObs) window.__mutObs.disconnect();
    window.__mutMark = 0;
    window.__mutObs = new MutationObserver((list) => {
      for (const m of list) {
        const t = m.target;
        if (overlay && (overlay === t || overlay.contains(t))) continue;
        window.__mutCount += 1;
        if (window.__mutMark) window.__mutAfter += 1;
      }
    });
    window.__mutObs.observe(view, { subtree: true, childList: true, characterData: true });
  }

  function stopMutWatch() {
    if (window.__mutObs) { window.__mutObs.disconnect(); window.__mutObs = null; }
  }

  function todayMeal0() {
    const cal = window.__PNOTE_SYNC_TEST__?.app?.getCalorie?.();
    const day = (cal?.days || []).find((x) => x.date === window.__DATE_KEY__);
    return day?.meals?.[0] ?? null;
  }

  window.__DATE_KEY__ = null; // filled from page.evaluate arg
  window.__wheelGate = {
    raf, settled, startDrag, continueDrag, endDrag, fling, startMutWatch, stopMutWatch, todayMeal0,
  };
}

const pageErrors = [];
const external = { blocked: 0 };

async function newApp(browser, base) {
  const iphone14 = devices['iPhone 14'];
  const context = await browser.newContext({
    ...iphone14,
    viewport: { width: 390, height: 844 },
    colorScheme: 'light',
    locale: 'th-TH',
    timezoneId: 'Asia/Bangkok',
  });
  await installHook(context);
  await context.addInitScript(driverInit);
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(String(e?.message || e)));
  await page.route(/firebasestorage|storage\.googleapis|firestore\.googleapis/, (r) => {
    external.blocked += 1;
    return r.abort();
  });
  await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded' });
  await repinPageDate(page, PINNED_ISO);
  await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__?.app?.cloudHydrated?.(), null, { timeout: 25000 });
  await page.evaluate((dk) => { window.__DATE_KEY__ = dk; }, DATE_KEY);
  return { context, page };
}

async function openMeal(page) {
  await page.waitForSelector('#calorie-fab-meal', { state: 'visible', timeout: 10000 });
  await page.locator('#calorie-fab-meal').tap();
  await page.waitForFunction(() => document.getElementById('calorie-quick-overlay')?.hidden === false, null, { timeout: 5000 });
  await page.waitForSelector('#calorie-meal-drums:not([hidden])', { timeout: 5000 });
  await page.waitForTimeout(200);
}

async function closeSheet(page) {
  await page.locator('#calorie-quick-cancel').tap();
  await page.waitForFunction(() => document.getElementById('calorie-quick-overlay')?.hidden === true, null, { timeout: 5000 });
  await page.waitForTimeout(200);
}

const { server, base } = await startServer();
const browser = await webkit.launch({ headless: true });
console.log('FRONTEND', FRONTEND, 'BUILD', BUILD);

try {
  const { context, page } = await newApp(browser, base);
  try {
    await openMeal(page);
    await page.evaluate(() => window.__wheelGate.startMutWatch());

    // ── a. Slow drag + mid-drag snapshots ──────────────────────────────────
    console.log('\n=== a. slow drag deferral ===');
    const oldMeal = await page.evaluate(() => window.__wheelGate.todayMeal0());
    assert(oldMeal === '580,3', `a: seed meal0 is 580,3 (${oldMeal})`);

    await page.evaluate(() => { window.__mutCount = 0; window.__mutAfter = 0; window.__mutMark = 0; });
    let posA = await page.evaluate(async () => window.__wheelGate.startDrag('cq-drum-prot', -200, 30));
    assert(await page.evaluate(() => window.__pnoteInteraction.busy()), 'a: busy during slow drag');

    const emittedA = [];
    for (let i = 0; i < 3; i += 1) {
      emittedA.push(await page.evaluate(() => window.__emitSnap()));
      // Keep finger alive with a tiny move between snaps.
      posA = await page.evaluate(async ([p]) => window.__wheelGate.continueDrag('cq-drum-prot', -4, 1, p), [posA]);
    }
    const midA = await page.evaluate(() => ({
      busy: window.__pnoteInteraction.busy(),
      pending: window.__pnoteInteraction.pending(),
      meal: window.__wheelGate.todayMeal0(),
      muts: window.__mutCount,
    }));
    assert(midA.busy, `a: busy while finger down (${midA.busy})`);
    assert(midA.pending.includes('remote-snapshot'), `a: pending has remote-snapshot (${JSON.stringify(midA.pending)})`);
    assert(midA.meal === oldMeal, `a: meal0 unchanged while busy (${midA.meal})`);
    assert(midA.muts === 0, `a: 0 calorie-view mutations mid-drag (${midA.muts})`);

    await page.evaluate(async ([p]) => {
      window.__wheelGate.endDrag('cq-drum-prot', p);
      await window.__wheelGate.settled('cq-drum-prot');
    }, [posA]);
    await page.evaluate(() => { window.__mutMark = 1; });
    await page.waitForTimeout(400);
    const afterA = await page.evaluate((lastKcal) => {
      const meal = window.__wheelGate.todayMeal0();
      return {
        busy: window.__pnoteInteraction.busy(),
        pending: window.__pnoteInteraction.pending(),
        meal,
        mealOk: typeof meal === 'string' && meal.startsWith(`${lastKcal},`),
        mutAfter: window.__mutAfter,
      };
    }, emittedA[emittedA.length - 1]);
    assert(!afterA.busy, `a: busy false after settle+400 (${afterA.busy})`);
    assert(afterA.pending.length === 0, `a: pending empty after settle (${JSON.stringify(afterA.pending)})`);
    assert(afterA.mealOk, `a: meal0 applied last snap ${emittedA.at(-1)} (${afterA.meal})`);
    assert(afterA.mutAfter >= 1, `a: ≥1 calorie-view mutation after settle (${afterA.mutAfter})`);

    // ── b. Fling + snapshots during animation ──────────────────────────────
    console.log('\n=== b. fling deferral ===');
    await page.evaluate(() => { window.__mutCount = 0; window.__mutAfter = 0; window.__mutMark = 0; });
    // Start fling then immediately emit while animation hold is active.
    const emittedB = await page.evaluate(async () => {
      await window.__wheelGate.fling('cq-drum-kcal', -240, 9);
      const out = [];
      // Emit twice while still busy (animation hold).
      for (let i = 0; i < 40 && out.length < 2; i += 1) {
        if (window.__pnoteInteraction.busy()) {
          out.push(window.__emitSnap());
          await window.__wheelGate.raf();
        } else {
          await window.__wheelGate.raf();
        }
      }
      // If fling already finished before 2 emits, start another long fling.
      if (out.length < 2) {
        await window.__wheelGate.fling('cq-drum-kcal', -300, 9);
        while (out.length < 2) {
          if (!window.__pnoteInteraction.busy()) break;
          out.push(window.__emitSnap());
          await window.__wheelGate.raf();
        }
      }
      const mutsWhile = window.__mutCount;
      await window.__wheelGate.settled('cq-drum-kcal');
      return { out, mutsWhile };
    });
    assert(emittedB.out.length === 2, `b: emitted 2 snaps during fling (${emittedB.out.length})`);
    assert(emittedB.mutsWhile === 0, `b: 0 calorie-view mutations while busy (${emittedB.mutsWhile})`);
    await page.evaluate(() => { window.__mutMark = 1; });
    await page.waitForTimeout(400);
    const afterB = await page.evaluate((lastKcal) => {
      const meal = window.__wheelGate.todayMeal0();
      return {
        busy: window.__pnoteInteraction.busy(),
        meal,
        mealOk: typeof meal === 'string' && meal.startsWith(`${lastKcal},`),
      };
    }, emittedB.out[emittedB.out.length - 1]);
    assert(!afterB.busy, `b: idle after fling settle (${afterB.busy})`);
    assert(afterB.mealOk, `b: latest snap applied (${afterB.meal}, want ${emittedB.out.at(-1)},…)`);

    // ── c. touchcancel mid-drag ────────────────────────────────────────────
    console.log('\n=== c. touchcancel ===');
    const beforeC = await page.evaluate(() => window.__wheelGate.todayMeal0());
    const posC = await page.evaluate(async () => window.__wheelGate.startDrag('cq-drum-prot', -120, 12));
    const kcalC = await page.evaluate(() => window.__emitSnap());
    assert(await page.evaluate(() => window.__pnoteInteraction.busy()), 'c: busy before cancel');
    assert(await page.evaluate(() => window.__wheelGate.todayMeal0()) === beforeC, `c: meal deferred pre-cancel`);
    await page.evaluate(([p]) => window.__wheelGate.endDrag('cq-drum-prot', p, { cancel: true }), [posC]);
    await page.evaluate(async () => { await window.__wheelGate.settled('cq-drum-prot'); });
    await page.waitForTimeout(400);
    const afterC = await page.evaluate((k) => {
      const meal = window.__wheelGate.todayMeal0();
      return { meal, ok: typeof meal === 'string' && meal.startsWith(`${k},`), pending: window.__pnoteInteraction.pending() };
    }, kcalC);
    assert(afterC.ok, `c: snap applied after cancel settle (${afterC.meal})`);
    assert(afterC.pending.length === 0, `c: no stranded pending (${JSON.stringify(afterC.pending)})`);

    // ── d. close sheet during fling ────────────────────────────────────────
    console.log('\n=== d. close during fling ===');
    await page.evaluate(async () => { await window.__wheelGate.fling('cq-drum-kcal', -200, 9); });
    const kcalD = await page.evaluate(() => window.__emitSnap());
    await closeSheet(page);
    const dApplied = await page.waitForFunction((k) => {
      const cal = window.__PNOTE_SYNC_TEST__.app.getCalorie();
      const day = (cal?.days || []).find((x) => x.date === window.__DATE_KEY__);
      const meal = day?.meals?.[0];
      return typeof meal === 'string' && meal.startsWith(`${k},`);
    }, kcalD, { timeout: 600 }).then(() => true).catch(() => false);
    assert(dApplied, `d: snap applied within 600ms after close (kcal ${kcalD})`);
    const dState = await page.evaluate(() => ({
      drumOpen: document.documentElement.classList.contains('drum-open'),
      wheelOpen: window.__pnoteInteraction.wheelOpen(),
    }));
    assert(!dState.drumOpen, `d: drum-open removed (${dState.drumOpen})`);
    assert(!dState.wheelOpen, `d: wheelOpen() false (${dState.wheelOpen})`);

    // ── e. lost touchend → watchdog ────────────────────────────────────────
    console.log('\n=== e. watchdog (lost touchend) ===');
    await openMeal(page);
    await page.evaluate(() => window.__wheelGate.startMutWatch());
    const beforeE = await page.evaluate(() => window.__wheelGate.todayMeal0());
    const posE = await page.evaluate(async () => window.__wheelGate.startDrag('cq-drum-prot', -80, 10));
    const kcalE = await page.evaluate(() => window.__emitSnap());
    assert(await page.evaluate(() => window.__pnoteInteraction.busy()), 'e: busy after drag start');
    await page.waitForTimeout(1000);
    const at1s = await page.evaluate(() => ({
      busy: window.__pnoteInteraction.busy(),
      pending: window.__pnoteInteraction.pending(),
      meal: window.__wheelGate.todayMeal0(),
    }));
    assert(at1s.busy || at1s.pending.includes('remote-snapshot'),
      `e: still deferred at +1s (busy=${at1s.busy}, pending=${JSON.stringify(at1s.pending)})`);
    assert(at1s.meal === beforeE, `e: meal unchanged at +1s (${at1s.meal})`);
    // Watchdog is 5s from last hold; hold refresh is every 1s during drag, but we stopped moving.
    // Last hold was at startDrag (~1s ago already). Wait until +5.6s from emit ≈ remaining ~4.6s.
    await page.waitForTimeout(4600);
    const at56 = await page.waitForFunction((k) => {
      const meal = window.__wheelGate.todayMeal0();
      return typeof meal === 'string' && meal.startsWith(`${k},`)
        && !window.__pnoteInteraction.busy()
        && window.__pnoteInteraction.pending().length === 0;
    }, kcalE, { timeout: 3000 }).then(() => true).catch(() => false);
    assert(at56, `e: snap applied by ~+5.6s via watchdog (kcal ${kcalE})`);
    // Cleanup: send touchend / close sheet.
    await page.evaluate(([p]) => {
      try { window.__wheelGate.endDrag('cq-drum-prot', p); } catch { /* */ }
    }, [posE]);
    await closeSheet(page);

    // ── f. Autosave deferral ───────────────────────────────────────────────
    console.log('\n=== f. autosave deferral ===');
    await openMeal(page);
    const autoSetup = await page.evaluate(async () => {
      const build = document.querySelector('meta[name="pnote-build"]')?.content || '';
      const modSrc = document.querySelector('script[type="module"]')?.getAttribute('src') || '';
      const v = (modSrc.match(/\?v=([^&]+)/) || [])[1] || build;
      const syncUrl = `/js/sync.js?v=${v}`;
      const cfgUrl = `/js/config.js?v=${v}`;
      const { SaveManager } = await import(syncUrl);
      const { CONFIG } = await import(cfgUrl);
      window.__autoPushes = 0;
      const mgr = new SaveManager();
      mgr.configure({
        onStatus() {},
        remotePush: async () => { window.__autoPushes = (window.__autoPushes || 0) + 1; },
      });
      window.__autoMgr = mgr;
      window.__autoDelay = CONFIG.AUTOSAVE_DELAY_MS;
      return { syncUrl, delay: CONFIG.AUTOSAVE_DELAY_MS, v };
    });
    assert(!!autoSetup.delay, `f: AUTOSAVE_DELAY_MS readable (${autoSetup.delay})`);

    const posF = await page.evaluate(async () => window.__wheelGate.startDrag('cq-drum-prot', -160, 20));
    await page.evaluate(() => {
      window.__autoMgr.scheduleSave(() => JSON.parse(localStorage.getItem('pnote_local_data')));
    });
    await page.waitForTimeout(autoSetup.delay + 300);
    const midF = await page.evaluate(() => ({
      pushes: window.__autoPushes || 0,
      pending: window.__pnoteInteraction.pending(),
      busy: window.__pnoteInteraction.busy(),
    }));
    assert(midF.pushes === 0, `f: no autosave push while finger down (${midF.pushes})`);
    assert(midF.pending.includes('autosave'), `f: pending includes autosave (${JSON.stringify(midF.pending)}) — shared gate module`);
    await page.evaluate(async ([p]) => {
      window.__wheelGate.endDrag('cq-drum-prot', p);
      await window.__wheelGate.settled('cq-drum-prot');
    }, [posF]);
    await page.waitForTimeout(400);
    const afterF = await page.evaluate(() => ({
      pushes: window.__autoPushes || 0,
      pending: window.__pnoteInteraction.pending(),
      busy: window.__pnoteInteraction.busy(),
    }));
    assert(afterF.pushes === 1, `f: autosave pushed once after settle (${afterF.pushes})`);

    // ── g. Snapshot applies sync when idle ─────────────────────────────────
    console.log('\n=== g. idle snapshot sync ===');
    await page.evaluate(async () => {
      // Ensure fully idle.
      await new Promise((r) => setTimeout(r, 200));
    });
    assert(!(await page.evaluate(() => window.__pnoteInteraction.busy())), 'g: not busy before idle snap');
    const kcalG = await page.evaluate(() => window.__emitSnap());
    const mealG = await page.evaluate(() => window.__wheelGate.todayMeal0());
    assert(typeof mealG === 'string' && mealG.startsWith(`${kcalG},`),
      `g: snap applied immediately when idle (${mealG}, want ${kcalG},…)`);

    await closeSheet(page);

    // ── h. errors / aborted requests ───────────────────────────────────────
    console.log('\n=== h. hygiene ===');
    assert(pageErrors.length === 0, `h: no page errors (${pageErrors.slice(0, 3).join(' | ')})`);
    assert(external.blocked === 0, `h: 0 aborted Firestore/Storage requests (${external.blocked})`);
  } finally {
    await context.close();
  }
} catch (err) {
  assert(false, `suite threw ${String(err?.message || err).split('\n')[0]}`);
} finally {
  await browser.close();
  server.close();
}

console.log(`\n${okCount} PASS / ${failCount} FAIL`);
process.exit(failCount ? 1 : 0);
