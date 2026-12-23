#!/usr/bin/env node
/**
 * Build 395 — anatomy.html 3D viewer: load + progress, WebGL pixels, touch gestures (rotate / pinch / two-finger pan /
 * tap / double-tap / empty tap), info card + links, hide/ghost/isolate, presets, regions, layers, #hash deep links,
 * layout (overflow, ≥12px text, ≥44px targets), zero storage writes, same-origin only, no console errors, frame times.
 *
 *   node scripts/test-anatomy-395.mjs                  # chromium + webkit
 *   ENGINES=webkit SHOTS=1 node scripts/test-anatomy-395.mjs
 *   PARTS=deeplink node scripts/test-anatomy-395.mjs   # only the note.html#exercise=<id> cases (Build 396)
 *
 * Build 396: note.html#exercise=<id> opens that move's detail (unlocked, after sign-in when gated, soft fallback for
 * unknown ids), writes nothing, and browser back returns. Those cases run note.html on a fake remote with Firestore /
 * Storage / auth hosts blocked. MSAA is asserted on.
 * Build 400: anatomy exercise cards open inline; only ไปบันทึกเซ็ต navigates to note.html#exercise=<id>. Academic
 * details stay collapsed. Exercise photos may load from cdn.jsdelivr.net (img). Compact toolbar hit boxes stay ≥44px.
 *
 * Serves frontend/ itself with the production CSP for /anatomy.html from firebase.json (so the wasm decoder is
 * exercised under the real policy). Chromium touches use CDP Input.dispatchTouchEvent; WebKit taps use
 * page.touchscreen and drags/pinches dispatch touch PointerEvents (WebKit has no multi-touch input API; the
 * synthetic pointers need setPointerCapture to tolerate unknown ids — test-only shim, WebKit only).
 * Screenshots (SHOTS=1, default on for webkit) → .tmp-artifacts/anatomy3d/{front,back,tapped,closeup}.png
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = path.join(ROOT, 'frontend');
const OUT = path.join(ROOT, '.tmp-artifacts/anatomy3d');
const ENGINES = (process.env.ENGINES || 'chromium,webkit').split(',').map((s) => s.trim()).filter(Boolean);
const SHOTS = process.env.SHOTS !== '0';
const PARTS = new Set((process.env.PARTS || 'viewer,deeplink').split(',').map((s) => s.trim()));
fs.mkdirSync(OUT, { recursive: true });

const { EXERCISE_DB } = await import(path.join(FRONTEND, 'js/exercise-db.js'));
const { exerciseByLinkId } = await import(path.join(FRONTEND, 'js/muscle-map.js'));
const { exampleLocalData } = await import('./muscle-376-fixture.mjs');
const EX_IDS = new Set(EXERCISE_DB.map((e) => e.id));
const EX_HREF = /^note\.html#exercise=[\w.()%-]+$/;
const CHEM_IDS = new Set(JSON.parse(fs.readFileSync(path.join(FRONTEND, 'data/chem/manifest.json'), 'utf8')).entries.map((e) => (typeof e === 'string' ? e : e.id)));
const PEC = 'musculus-pectoralis-major';
const PEC_TH = JSON.parse(fs.readFileSync(path.join(FRONTEND, 'data/anatomy/muscles-chest.json'), 'utf8')).entries[PEC].names.thai;
const COR_TH = JSON.parse(fs.readFileSync(path.join(FRONTEND, 'data/anatomy/organs.json'), 'utf8')).entries.cor.names.thai;

// ---------- static server with production headers ----------
const fb = JSON.parse(fs.readFileSync(path.join(ROOT, 'firebase.json'), 'utf8'));
const anatomyHeaders = Object.fromEntries((fb.hosting.headers.find((h) => h.source === '/anatomy.html')?.headers || []).map((h) => [h.key, h.value]));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.glb': 'model/gltf-binary', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.md': 'text/markdown', '.txt': 'text/plain', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  let p = decodeURIComponent(u.pathname);
  if (p.endsWith('/')) p += 'index.html';
  const fp = path.join(FRONTEND, p);
  if (!fp.startsWith(FRONTEND) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.writeHead(404); res.end('nf'); return; }
  const headers = { 'Content-Type': TYPES[path.extname(fp)] || 'application/octet-stream', 'Content-Length': fs.statSync(fp).size };
  if (p === '/anatomy.html') Object.assign(headers, anatomyHeaders);
  res.writeHead(200, headers);
  fs.createReadStream(fp).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const ORIGIN = `http://localhost:${server.address().port}`;

// ---------- harness ----------
let failed = 0;
const results = { engines: {} };
function check(engine, cond, msg, extra) {
  const r = results.engines[engine] ||= { pass: 0, fail: 0, failures: [], metrics: {} };
  if (cond) { r.pass++; console.log(`ok [${engine}] ${msg}`); } else { r.fail++; failed++; r.failures.push(msg); console.error(`FAIL [${engine}] ${msg}`, extra ?? ''); }
  return cond;
}

const INIT = `(() => {
  window.__w = [];
  for (const k of ['setItem', 'removeItem', 'clear']) {
    const o = Storage.prototype[k];
    Storage.prototype[k] = function (...a) { window.__w.push('storage.' + k + ':' + a[0]); return o.apply(this, a); };
  }
  const cd = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie');
  Object.defineProperty(document, 'cookie', { get() { return cd.get.call(document); }, set(v) { window.__w.push('cookie'); cd.set.call(document, v); } });
  if (window.indexedDB) { const oo = indexedDB.open.bind(indexedDB); indexedDB.open = (...a) => { window.__w.push('idb:' + a[0]); return oo(...a); }; }
  if (window.caches) { const co = caches.open.bind(caches); caches.open = (...a) => { window.__w.push('caches:' + a[0]); return co(...a); }; }
})();`;
const WEBKIT_PTR_SHIM = `(() => {
  for (const k of ['setPointerCapture', 'releasePointerCapture']) {
    const o = Element.prototype[k];
    Element.prototype[k] = function (id) { try { return o.call(this, id); } catch { return undefined; } };
  }
})();`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function makeTouch(engine, page, cdp) {
  if (engine === 'chromium') {
    const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i + 1, radiusX: 2, radiusY: 2, force: 1 })) });
    return {
      async seq(frames, stepMs = 16) {
        await send('touchStart', frames[0]);
        for (const f of frames.slice(1)) { await sleep(stepMs); await send('touchMove', f); }
        await send('touchEnd', []);
      },
      // touchEnd follows 40 ms after touchStart is sent, not after a slow frame acks it (that would be a long press)
      async tap(x, y) { const down = send('touchStart', [[x, y]]); await sleep(40); await Promise.all([down, send('touchEnd', [])]); },
      // queued back-to-back: a slow software renderer must not stretch the gap between the two taps
      async dtap(x, y) { await Promise.all([send('touchStart', [[x, y]]), send('touchEnd', []), send('touchStart', [[x, y]]), send('touchEnd', [])]); },
    };
  }
  return {
    async tap(x, y) { await page.touchscreen.tap(x, y); },
    async dtap(x, y) { await page.touchscreen.tap(x, y); await sleep(60); await page.touchscreen.tap(x, y); },
  };
}

function frames1(x0, y0, x1, y1, n = 24) {
  return Array.from({ length: n + 1 }, (_, i) => [[x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]]);
}
function frames2(c, d0, d1, dx = 0, dy = 0, n = 24) {
  return Array.from({ length: n + 1 }, (_, i) => {
    const d = d0 + ((d1 - d0) * i) / n;
    const ox = (dx * i) / n;
    const oy = (dy * i) / n;
    return [[c[0] - d / 2 + ox, c[1] + oy], [c[0] + d / 2 + ox, c[1] + oy]];
  });
}

async function settle(page, ms = 4000) {
  const t0 = Date.now();
  let prev = null;
  let still = 0;
  while (Date.now() - t0 < ms) {
    await sleep(80);
    const cur = await page.evaluate(() => ({ c: __anatomyDebug.camera(), busy: __anatomyDebug.busy() }));
    const key = JSON.stringify(cur.c.position.map((v) => v.toFixed(4))) + JSON.stringify(cur.c.target.map((v) => v.toFixed(4)));
    if (!cur.busy && key === prev) { if (++still >= 3) return cur.c; } else still = 0;
    prev = key;
  }
  return page.evaluate(() => __anatomyDebug.camera());
}

/** page.waitForFunction evals strings, which the production CSP blocks; poll with evaluate instead. */
async function waitFor(page, fn, arg, timeout = 30000) {
  const t0 = Date.now();
  for (;;) {
    const v = await page.evaluate(fn, arg).catch(() => false);
    if (v) return v;
    if (Date.now() - t0 > timeout) throw new Error(`waitFor timeout: ${fn}`);
    await sleep(100);
  }
}

async function shot(page, log, name) {
  log.inShot = true;
  await page.screenshot({ path: path.join(OUT, `${name}.png`), caret: 'initial' });
  await sleep(150);
  log.inShot = false;
}

const cam = (page) => page.evaluate(() => __anatomyDebug.camera());
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

async function openPage(browser, engine, hash = '', { delayShell = 0 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  await ctx.addInitScript(INIT);
  if (engine === 'webkit') await ctx.addInitScript(WEBKIT_PTR_SHIM);
  const page = await ctx.newPage();
  const log = { errors: [], cross: [], requests: 0, inShot: false };
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    // Playwright's screenshot injects a <style>; the production CSP (no 'unsafe-inline') correctly refuses it
    if (log.inShot && /Refused to apply a stylesheet/.test(m.text())) return;
    log.errors.push(m.text());
  });
  page.on('pageerror', (e) => log.errors.push(`pageerror: ${e.message}`));
  page.on('request', (r) => {
    log.requests++;
    const u = new URL(r.url());
    if (!['data:', 'blob:'].includes(u.protocol) && u.origin !== ORIGIN) {
      const imgCdn = u.hostname === 'cdn.jsdelivr.net' && r.resourceType() === 'image';
      if (!imgCdn) log.cross.push(r.url());
    }
  });
  if (delayShell) {
    await page.route('**/models/anatomy/muscles-shell.glb*', async (route) => { await sleep(delayShell); await route.continue(); });
  }
  await page.goto(`${ORIGIN}/anatomy.html${hash}`, { waitUntil: 'domcontentloaded' });
  const cdp = engine === 'chromium' ? await ctx.newCDPSession(page) : null;
  return { ctx, page, log, cdp };
}

async function waitReady(page) {
  await waitFor(page, () => window.__anatomyDebug?.ready?.(), null, 120000);
  await settle(page);
}

async function emptyPoint(page) {
  return page.evaluate(() => {
    for (const [x, y] of [[24, 420], [366, 420], [24, 300], [366, 300], [30, 600], [360, 600]]) {
      const el = document.elementFromPoint(x, y);
      if (el?.id === 'an-canvas' && !__anatomyDebug.pick(x, y)) return [x, y];
    }
    return null;
  });
}

async function layoutChecks(engine, page, label) {
  const r = await page.evaluate(() => {
    const vis = (el) => {
      const s = getComputedStyle(el);
      const b = el.getBoundingClientRect();
      return s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0.05 && b.width > 0 && b.height > 0 && !el.closest('[hidden]') && !el.closest('dialog:not([open])');
    };
    const small = [];
    for (const el of document.querySelectorAll('body *')) {
      if (!vis(el)) continue;
      const direct = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (direct && parseFloat(getComputedStyle(el).fontSize) < 12) small.push(`${el.tagName}.${el.className}:${getComputedStyle(el).fontSize}`);
    }
    const tiny = [];
    for (const el of document.querySelectorAll('button, a[href], summary, [role="button"]')) {
      if (!vis(el)) continue;
      const b = el.getBoundingClientRect();
      if (b.width < 44 - 0.5 || b.height < 44 - 0.5) tiny.push(`${el.tagName}#${el.id}.${el.className} ${Math.round(b.width)}x${Math.round(b.height)}`);
    }
    return { overflow: document.documentElement.scrollWidth - innerWidth, small, tiny };
  });
  check(engine, r.overflow <= 0, `${label}: no horizontal overflow (${r.overflow})`);
  check(engine, r.small.length === 0, `${label}: all text ≥12px`, r.small.slice(0, 6));
  check(engine, r.tiny.length === 0, `${label}: all targets ≥44px`, r.tiny.slice(0, 6));
}

// ---------- note.html#exercise=<id> (Build 396): fake remote only, Firestore / Storage blocked ----------
const NOTE_BUILD = (fs.readFileSync(path.join(FRONTEND, 'note.html'), 'utf8').match(/pnote-build" content="(\d+)"/) || [])[1];
const FAKE_OWNER = { uid: 'google-owner', email: 'yohaken@gmail.com', emailVerified: true, isAnonymous: false, providerId: 'google.com', providerData: [{ providerId: 'google.com', email: 'yohaken@gmail.com' }] };
function noteHook(d) {
  const store = { payload: JSON.parse(JSON.stringify(d.localData)), commits: 0 };
  window.__PNOTE_SYNC_TEST__ = {
    skipAuth: true,
    online: true,
    getUser: () => d.user,
    getRemote: () => store.payload,
    commitRemote: (_id, p) => { store.commits++; store.payload = JSON.parse(JSON.stringify(p)); },
    setRemote: (p) => { store.payload = JSON.parse(JSON.stringify(p)); },
    watchRemoteNotes: (_s, onData) => { const t = setTimeout(() => onData(JSON.parse(JSON.stringify(store.payload))), 60); return () => clearTimeout(t); },
    pushRemoteNotesMerged: async (spaceId, resolveMerged) => {
      const remote = store.payload;
      const dec = resolveMerged(remote);
      if (!dec || dec.write === false) return { written: false, data: dec?.data != null ? dec.data : remote, remote, flushedIds: null };
      window.__PNOTE_SYNC_TEST__.commitRemote(spaceId, dec.data);
      return { written: true, data: JSON.parse(JSON.stringify(dec.data)), remote, flushedIds: null };
    },
    filesFetchJson: async (url) => { if (String(url).includes('muscle-photos')) return { photos: [] }; throw new Error('files_blocked_in_test'); },
    commits: () => store.commits,
  };
  try { Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true }); } catch { /* */ }
  if (!/note\.html$/.test(location.pathname) || sessionStorage.getItem('__seeded396')) return;
  sessionStorage.setItem('__seeded396', '1');
  localStorage.setItem('pnote_active_space', 'sp-pnote-shared');
  localStorage.setItem('pnote_active_build', d.build);
  localStorage.setItem('pnote_local_data', JSON.stringify(d.localData));
  localStorage.setItem('pnote_mode', 'calorie');
  localStorage.removeItem('pnote_pending_writes');
  sessionStorage.removeItem('pnote_just_locked');
  if (d.gated) {
    localStorage.removeItem('pnote_gate');
    localStorage.removeItem('pnote_auth_provider');
  } else {
    localStorage.setItem('pnote_gate', 'v2:ok');
    localStorage.setItem('pnote_auth_provider', 'google');
  }
}

async function noteContext(browser, { gated = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'th-TH', timezoneId: 'Asia/Bangkok' });
  await ctx.addInitScript(noteHook, { localData: exampleLocalData(), build: NOTE_BUILD, user: FAKE_OWNER, gated });
  await ctx.route(/firestore\.googleapis|firebasestorage|storage\.googleapis|identitytoolkit|securetoken|run\.app/, (r) => r.abort());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return { ctx, page, errors };
}

const noteHydrated = (page) => page.waitForFunction(() => document.documentElement.dataset.pnoteHydrated === '1' && window.__PNOTE_SYNC_TEST__?.app, null, { timeout: 30000 });
const pickerState = (page) => page.evaluate(() => {
  const ov = document.getElementById('muscle-picker-overlay');
  const body = document.getElementById('muscle-picker-body');
  return {
    open: Boolean(ov && !ov.hidden),
    detailId: body?.dataset.detailId || '',
    title: document.getElementById('muscle-picker-title')?.textContent || '',
    name: body?.querySelector('.xp-detail-th')?.textContent || '',
    musclePane: document.body.classList.contains('calorie-muscle-pane'),
    hash: location.hash,
    auth: !document.getElementById('auth-overlay')?.hidden,
    toast: document.getElementById('action-toast-msg')?.textContent || '',
    pending: JSON.parse(localStorage.getItem('pnote_pending_writes') || '[]').length,
    commits: window.__PNOTE_SYNC_TEST__?.commits?.() ?? -1,
  };
});
const waitPicker = (page) => page.waitForFunction(() => !document.getElementById('muscle-picker-overlay')?.hidden, null, { timeout: 15000 }).then(() => true).catch(() => false);

async function noteDeepLinkChecks(browser, engine) {
  const DB_ID = 'Low_Cable_Crossover';
  const move = exerciseByLinkId(DB_ID);
  check(engine, move?.id === 'cable-fly-low-high', `resolver maps ${DB_ID} → ${move?.id} (${move?.name})`);

  // baseline: same seed, no hash → how many fake-remote commits boot makes on its own
  const b = await noteContext(browser);
  await b.page.goto(`${ORIGIN}/note.html`, { waitUntil: 'domcontentloaded' });
  await noteHydrated(b.page);
  await sleep(2500);
  const base = await pickerState(b.page);
  await b.ctx.close();

  // unlocked: detail of the move over the muscle pane, hash consumed, nothing written
  const u = await noteContext(browser);
  await u.page.goto(`${ORIGIN}/note.html#exercise=${DB_ID}`, { waitUntil: 'domcontentloaded' });
  await noteHydrated(u.page);
  await waitPicker(u.page);
  await sleep(2500);
  let s = await pickerState(u.page);
  check(engine, s.open && s.detailId === move.id && s.name === move.name && s.title === 'ท่า', `note.html#exercise=${DB_ID} opens the detail of "${s.name}" (${s.detailId})`);
  check(engine, s.musclePane, 'deep link switches to the muscle pane underneath');
  check(engine, s.hash === '', `deep-link hash consumed (now "${s.hash}")`);
  check(engine, s.pending === 0 && s.commits === base.commits, `deep link writes nothing (pending ${s.pending}, remote commits ${s.commits} vs ${base.commits} without the link)`);
  if (engine === 'webkit' && SHOTS) await u.page.screenshot({ path: path.join(OUT, 'note-deeplink.png') });
  await u.page.click('#muscle-picker-back');
  s = await pickerState(u.page);
  const sheetVisible = await u.page.isVisible('#calorie-muscle-sheet');
  check(engine, !s.open && sheetVisible, '‹ กลับ closes the detail onto the muscle sheet');
  await u.page.reload({ waitUntil: 'domcontentloaded' });
  await noteHydrated(u.page);
  await sleep(1200);
  check(engine, !(await pickerState(u.page)).open, 'reload after a deep link does not reopen it');
  check(engine, u.errors.length === 0, 'deep link: no page errors', u.errors.slice(0, 3));
  await u.ctx.close();

  // unknown id and a cardio row the picker does not carry: soft fallback to the picker
  for (const [id, wantToast] of [['Not_A_Real_Move', 'ไม่พบท่านี้ในแอป'], ['Rope_Jumping', 'ไม่มีท่า']]) {
    const x = await noteContext(browser);
    await x.page.goto(`${ORIGIN}/note.html#exercise=${id}`, { waitUntil: 'domcontentloaded' });
    await noteHydrated(x.page);
    await waitPicker(x.page);
    const xs = await pickerState(x.page);
    check(engine, xs.open && !xs.detailId && xs.title === 'ท่าไกด์' && xs.toast.includes(wantToast) && x.errors.length === 0, `#exercise=${id} falls back to the picker ("${xs.toast}")`, x.errors);
    await x.ctx.close();
  }

  // login gate: held until the user is in, then applied
  const g = await noteContext(browser, { gated: true });
  await g.page.goto(`${ORIGIN}/note.html#exercise=${DB_ID}`, { waitUntil: 'domcontentloaded' });
  await noteHydrated(g.page);
  await sleep(2000);
  let gs = await pickerState(g.page);
  check(engine, gs.auth && !gs.open && gs.hash === `#exercise=${DB_ID}`, `on the login gate the link waits (auth ${gs.auth}, picker ${gs.open}, hash ${gs.hash})`);
  await g.page.click('#google-login-btn');
  await waitPicker(g.page);
  gs = await pickerState(g.page);
  check(engine, !gs.auth && gs.open && gs.detailId === move.id && gs.hash === '', `after sign-in the link opens "${gs.name}"`);
  check(engine, g.errors.length === 0, 'gated deep link: no page errors', g.errors.slice(0, 3));
  await g.ctx.close();

  // tapping a visual card stays on anatomy.html; ไปบันทึกเซ็ต navigates, and browser back returns to the muscle
  const a = await noteContext(browser);
  await a.page.goto(`${ORIGIN}/anatomy.html#${PEC}`, { waitUntil: 'domcontentloaded' });
  await waitReady(a.page);
  await a.page.waitForSelector('#an-card .an3-excard', { state: 'visible', timeout: 10000 });
  const chip = await a.page.evaluate(() => { const el = document.querySelector('#an-card .an3-excard'); return { id: el.dataset.ex, text: el.textContent }; });
  await a.page.click('#an-card .an3-excard >> nth=0');
  const stayed = await a.page.evaluate(() => ({ path: location.pathname, detail: !!document.getElementById('an-detail'), log: document.querySelector('#an-detail a.an3-loglink')?.getAttribute('href') || '' }));
  check(engine, stayed.path === '/anatomy.html' && stayed.detail, `tapping the anatomy card stays on anatomy.html with inline detail (${chip.text})`);
  check(engine, stayed.log === `note.html#exercise=${chip.id}` || stayed.log === `note.html#exercise=${encodeURIComponent(chip.id)}`, `ไปบันทึกเซ็ต href is ${stayed.log}`);
  await Promise.all([a.page.waitForURL(/note\.html/, { timeout: 15000 }), a.page.click('#an-detail a.an3-loglink')]);
  await noteHydrated(a.page);
  await waitPicker(a.page);
  const as = await pickerState(a.page);
  const want = exerciseByLinkId(chip.id);
  check(engine, as.open && as.detailId === want?.id, `ไปบันทึกเซ็ต opens "${as.name}" in note.html (${as.detailId})`);
  await a.page.goBack({ waitUntil: 'domcontentloaded' });
  await waitReady(a.page);
  const back = await a.page.evaluate(() => ({ path: location.pathname, hash: location.hash, sel: __anatomyDebug.selected()?.id }));
  check(engine, back.path === '/anatomy.html' && back.sel === PEC, `browser back returns to anatomy.html with the muscle selected (${back.hash})`);
  check(engine, a.errors.length === 0, 'anatomy → note → back: no page errors', a.errors.slice(0, 3));
  await a.ctx.close();
}

async function runEngine(engine) {
  const type = engine === 'chromium' ? chromium : webkit;
  const browser = await type.launch(engine === 'chromium' ? { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } : {});
  const shots = SHOTS && engine === 'webkit';
  const metrics = (results.engines[engine] ||= { pass: 0, fail: 0, failures: [], metrics: {} }).metrics;
  try {
    if (!PARTS.has('viewer')) {
      if (PARTS.has('deeplink')) await noteDeepLinkChecks(browser, engine);
      return;
    }
    // ---------- load + progress ----------
    const { ctx, page, log, cdp } = await openPage(browser, engine, '', { delayShell: 900 });
    const t0 = Date.now();
    await page.waitForSelector('#an-load', { state: 'visible', timeout: 5000 });
    const loadShown = await page.evaluate(() => !document.getElementById('an-load').classList.contains('is-done'));
    check(engine, loadShown, 'progress bar visible while the model loads');
    await waitReady(page);
    metrics.readyMs = Date.now() - t0;
    const loadDone = await page.evaluate(() => {
      const el = document.getElementById('an-load');
      const s = getComputedStyle(el);
      return el.classList.contains('is-done') && (s.visibility === 'hidden' || Number(s.opacity) === 0 || s.display === 'none');
    });
    check(engine, loadDone, 'progress bar hidden after load');
    const fill = await page.evaluate(() => document.getElementById('an-load-fill').style.transform);
    check(engine, /scaleX\(1(\.0+)?\)/.test(fill), `progress reached 100% (${fill})`);

    const px = await page.evaluate(() => __anatomyDebug.pixels());
    metrics.pixels = px;
    check(engine, px.hit / px.total > 0.08, `WebGL canvas non-blank (${px.hit}/${px.total} sampled pixels drawn)`);
    const st = await page.evaluate(() => __anatomyDebug.stats());
    metrics.initial = st;
    check(engine, st.drawCalls <= 6 && st.triangles > 100000, `draw calls ${st.drawCalls}, triangles ${st.triangles}`);
    check(engine, st.antialias === true && st.samples >= 2 && st.dpr <= 2, `MSAA on at DPR ${st.dpr} (context antialias ${st.antialias}, ${st.samples} samples)`);
    if (shots) await shot(page, log, 'front');
    const front = await cam(page);
    check(engine, Math.abs(front.azimuth) < 0.05, `front preset azimuth ≈ 0 (${front.azimuth.toFixed(3)})`);

    const touch = makeTouch(engine, page, cdp);
    const multi = engine === 'webkit'
      ? {
        async seq(frames) {
          await page.evaluate((f) => {
            const c = document.getElementById('an-canvas');
            const ev = (type, i, [x, y]) => c.dispatchEvent(new PointerEvent(type, { pointerId: 201 + i, pointerType: 'touch', isPrimary: i === 0, clientX: x, clientY: y, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1, bubbles: true, cancelable: true, composed: true }));
            f[0].forEach((p, i) => ev('pointerdown', i, p));
            window.__frames = f;
          }, frames);
          for (let k = 1; k < frames.length; k++) {
            await sleep(16);
            await page.evaluate((k) => {
              const c = document.getElementById('an-canvas');
              window.__frames[k].forEach(([x, y], i) => c.dispatchEvent(new PointerEvent('pointermove', { pointerId: 201 + i, pointerType: 'touch', isPrimary: i === 0, clientX: x, clientY: y, button: -1, buttons: 1, bubbles: true, cancelable: true, composed: true })));
            }, k);
          }
          await page.evaluate(() => {
            const c = document.getElementById('an-canvas');
            const last = window.__frames[window.__frames.length - 1];
            last.forEach(([x, y], i) => c.dispatchEvent(new PointerEvent('pointerup', { pointerId: 201 + i, pointerType: 'touch', isPrimary: i === 0, clientX: x, clientY: y, button: 0, buttons: 0, bubbles: true, cancelable: true, composed: true })));
            delete window.__frames;
          });
        },
      }
      : touch;
    const reset = async () => { await page.click('#an-reset'); await settle(page); };

    // ---------- rotate (one finger, starting on a muscle: must not select) ----------
    const pecPt = await page.evaluate((id) => __anatomyDebug.screenPoint(id, 'l'), PEC);
    check(engine, !!pecPt, `pectoralis major has a tappable screen point ${JSON.stringify(pecPt)}`);
    await multi.seq(frames1(pecPt.x, pecPt.y, pecPt.x + 130, pecPt.y + 4, 26));
    const rot = await settle(page);
    check(engine, Math.abs(rot.azimuth - front.azimuth) > 0.3, `one-finger drag rotates (Δazimuth ${(rot.azimuth - front.azimuth).toFixed(3)} rad)`);
    check(engine, await page.isHidden('#an-card'), 'drag starting on a muscle does not select');
    await reset();

    // ---------- pinch ----------
    const c0 = await cam(page);
    await multi.seq(frames2([195, 420], 70, 250));
    const zin = await settle(page);
    check(engine, zin.distance < c0.distance * 0.92, `pinch out zooms in (distance ${c0.distance.toFixed(3)} → ${zin.distance.toFixed(3)})`);
    await multi.seq(frames2([195, 420], 250, 70));
    const zout = await settle(page);
    check(engine, zout.distance > zin.distance * 1.08, `pinch in zooms out (distance ${zin.distance.toFixed(3)} → ${zout.distance.toFixed(3)})`);
    await reset();

    // ---------- two-finger pan ----------
    const p0 = await cam(page);
    await multi.seq(frames2([195, 420], 120, 120, 0, 110));
    const pan = await settle(page);
    const moved = dist3(pan.target, p0.target);
    check(engine, moved > 0.03, `two-finger pan moves the target (${moved.toFixed(3)} m)`);
    check(engine, Math.abs(pan.distance - p0.distance) / p0.distance < 0.08, `two-finger pan keeps zoom (${p0.distance.toFixed(3)} → ${pan.distance.toFixed(3)})`);
    await reset();

    // ---------- tap selects ----------
    const tapPt = await page.evaluate((id) => __anatomyDebug.screenPoint(id, 'l'), PEC);
    await touch.tap(tapPt.x, tapPt.y);
    await page.waitForSelector('#an-card', { state: 'visible', timeout: 4000 }).catch(() => {});
    const sel = await page.evaluate(() => __anatomyDebug.selected());
    check(engine, sel?.id === PEC, `tap selects pectoralis major (${sel?.id})`);
    const cardName = await page.textContent('#an-card-name');
    check(engine, cardName === PEC_TH || cardName === 'อก' || /Pectoralis major/.test(cardName), `card shows pectoralis name (${cardName})`);
    await page.waitForTimeout(400);
    await layoutChecks(engine, page, 'card open');

    // ---------- card links ----------
    const links = await page.evaluate(() => ({
      chemHidden: ![...document.querySelectorAll('#an-card a[data-chem]')].some((a) => a.offsetParent),
      academicOpen: document.querySelector('#an-card details.an3-more')?.open || false,
      academicLabel: document.querySelector('#an-card details.an3-more > summary')?.textContent || '',
      ex: [...document.querySelectorAll('#an-card [data-ex]')].map((e) => e.dataset.ex),
      chips: [...document.querySelectorAll('#an-card .an3-excard[data-ex]')].map((a) => ({ tag: a.tagName, id: a.dataset.ex, href: a.getAttribute('href') })),
      hrefs: [...document.querySelectorAll('#an-card a[href]')].map((a) => a.getAttribute('href')),
      back: document.getElementById('an-back').getAttribute('href'),
    }));
    metrics.cardLinks = { chem: 0, exercises: new Set(links.ex).size, chips: links.chips.length, rows: 0 };
    check(engine, !links.academicOpen && /รายละเอียดวิชาการ/.test(links.academicLabel), 'academic details collapsed by default');
    check(engine, links.ex.length >= 1 && links.ex.every((id) => EX_IDS.has(id)), `exercise cards exist in EXERCISE_DB (${new Set(links.ex).size})`);
    check(engine, links.chips.length >= 1 && links.chips.every((c) => c.tag === 'BUTTON' && !c.href), `exercise cards are buttons, not note.html links (${links.chips.length})`);
    const unresolved = links.chips.filter((c) => !exerciseByLinkId(c.id));
    check(engine, unresolved.length === 0, `every card target exists in the note.html picker (${links.chips.map((c) => `${c.id}→${exerciseByLinkId(c.id)?.id}`).slice(0, 4).join(', ')})`, unresolved);
    check(engine, links.hrefs.every((h) => !EX_HREF.test(h)), 'open card has no note.html#exercise links until detail');
    const noteHtml = fs.readFileSync(path.join(FRONTEND, 'note.html'), 'utf8');
    check(engine, links.back === 'note.html' && /id="knowledge-anatomy-link"[^>]*href="anatomy\.html"/.test(noteHtml), 'back link → note.html and note.html #knowledge-anatomy-link → anatomy.html');
    const chemHtml = fs.existsSync(path.join(FRONTEND, 'chem.html'));
    check(engine, chemHtml, 'chem.html exists');

    // ---------- expander ----------
    await page.click('#an-card details.an3-more > summary');
    const more = await page.evaluate(() => {
      const d = document.querySelector('#an-card details.an3-more');
      return {
        open: d.open,
        text: d.textContent,
        chem: [...d.querySelectorAll('a[data-chem]')].map((a) => a.getAttribute('href')),
      };
    });
    metrics.cardLinks.chem = more.chem.length;
    check(engine, more.open && /จุดเกาะต้น/.test(more.text) && /จุดเกาะปลาย/.test(more.text), 'รายละเอียดวิชาการ opens with origin / insertion');
    check(engine, more.chem.length >= 1 && more.chem.every((h) => /^chem\.html#/.test(h) && CHEM_IDS.has(decodeURIComponent(h.split('#')[1]))), `chem links resolve to chem entries (${more.chem.join(', ')})`);
    await page.evaluate(() => { document.getElementById('an-card-body').scrollTop = 0; });

    // ---------- hide / ghost / isolate ----------
    await page.click('[data-act="ghost"]');
    let ui = await page.evaluate(() => __anatomyDebug.ui());
    check(engine, ui.ghost.length === 2 && ui.ghost.every((k) => k.startsWith(PEC)), `จาง ghosts both sides (${ui.ghost.join(',')})`);
    await page.click('[data-act="isolate"]');
    ui = await page.evaluate(() => __anatomyDebug.ui());
    check(engine, ui.isolate.length === 2 && ui.ghost.length === 0, 'เดี่ยว isolates the muscle');
    await settle(page);
    check(engine, await page.isVisible('#an-showall'), 'แสดงทั้งหมด appears');
    await page.click('#an-showall');
    ui = await page.evaluate(() => __anatomyDebug.ui());
    check(engine, !ui.isolate.length && !ui.ghost.length && !ui.hidden.length, 'แสดงทั้งหมด restores');
    await page.click('[data-act="hide"]');
    ui = await page.evaluate(() => __anatomyDebug.ui());
    check(engine, ui.hidden.length === 2 && (await page.isHidden('#an-card')), 'ซ่อน hides the muscle and closes the card');
    await page.click('#an-showall');
    await reset();

    // ---------- double tap focuses ----------
    const dPt = await page.evaluate((id) => __anatomyDebug.screenPoint(id, 'l'), PEC);
    const center = await page.evaluate((id) => __anatomyDebug.center(id, 'l'), PEC);
    const before = dist3((await cam(page)).position, center);
    await touch.dtap(dPt.x, dPt.y);
    const foc = await settle(page);
    const after = dist3(foc.position, center);
    check(engine, after < before * 0.7, `double-tap frames the muscle (camera→muscle ${before.toFixed(2)} → ${after.toFixed(2)} m)`);
    check(engine, (await page.evaluate(() => __anatomyDebug.selected()?.id)) === PEC && (await page.isVisible('#an-card')), 'double-tap keeps the muscle selected (no toggle)');

    // ---------- empty tap closes, empty double tap resets ----------
    const ept = await emptyPoint(page);
    check(engine, !!ept, `found empty canvas point ${JSON.stringify(ept)}`);
    if (ept) {
      await touch.tap(ept[0], ept[1]);
      await page.waitForTimeout(250);
      check(engine, await page.isHidden('#an-card'), 'tap on empty space closes the card');
      await sleep(400);
      const e2 = await emptyPoint(page);
      await touch.dtap(e2[0], e2[1]);
      const rs = await settle(page);
      check(engine, Math.abs(rs.distance - front.distance) / front.distance < 0.06, `double-tap on empty space resets the view (${rs.distance.toFixed(2)} vs ${front.distance.toFixed(2)})`);
    }

    // ---------- presets ----------
    await page.click('#an-flip');
    const back = await settle(page);
    check(engine, Math.abs(Math.cos(back.azimuth) + 1) < 0.02, `หลัง preset turns to the back (azimuth ${back.azimuth.toFixed(3)})`);
    check(engine, (await page.textContent('#an-flip-label')) === 'หน้า', 'flip label switches to หน้า');
    if (shots) await shot(page, log, 'back');
    await page.click('#an-flip');
    const fr2 = await settle(page);
    check(engine, Math.abs(fr2.azimuth) < 0.05, 'หน้า preset returns to the front');

    // ---------- regions ----------
    await page.click('.an3-chip[data-region="chest"]');
    await settle(page);
    ui = await page.evaluate(() => __anatomyDebug.ui());
    const zoomChest = await cam(page);
    check(engine, ui.region === 'chest' && (await page.getAttribute('.an3-chip[data-region="chest"]', 'aria-pressed')) === 'true' && zoomChest.distance < front.distance * 0.8, `chip อก dims others and frames chest (d=${zoomChest.distance.toFixed(2)})`);
    check(engine, await page.isVisible('#an-card') && await page.isVisible('#an-strip .an3-sub'), 'chip อก opens the sub-muscle sheet');
    await page.click('.an3-chip[data-region="back"]');
    const bk = await settle(page);
    check(engine, Math.abs(Math.cos(bk.azimuth) + 1) < 0.05, 'chip หลัง turns to the back');
    await page.click('.an3-chip[data-region=""]');
    await settle(page);
    ui = await page.evaluate(() => __anatomyDebug.ui());
    check(engine, ui.region === null, 'chip ทั้งหมด clears the region');
    check(engine, await page.isHidden('#an-card'), 'chip ทั้งหมด closes the sheet');

    // ---------- layers ----------
    await page.click('.an3-layer[data-layer="deep"]');
    await waitFor(page, () => __anatomyDebug.layers().some((l) => l.key === 'deep' && l.visible), null, 30000).catch(() => {});
    let L = await page.evaluate(() => Object.fromEntries(__anatomyDebug.layers().map((l) => [l.key, l.visible])));
    check(engine, L.deep === true && L.shell === false, `ลึก peels the superficial layer (${JSON.stringify(L)})`);
    const deepPx = await page.evaluate(() => __anatomyDebug.pixels());
    check(engine, deepPx.hit > 20, `deep layer renders (${deepPx.hit} px)`);
    await page.click('.an3-layer[data-layer="shell"]');
    await page.click('.an3-layer[data-layer="skeleton"]');
    L = await page.evaluate(() => Object.fromEntries(__anatomyDebug.layers().map((l) => [l.key, l.visible])));
    check(engine, L.shell === true && L.skeleton === false, `ตื้น back on, กระดูก off (${JSON.stringify(L)})`);
    await page.click('.an3-layer[data-layer="skeleton"]');
    await page.click('.an3-layer[data-layer="deep"]');
    L = await page.evaluate(() => Object.fromEntries(__anatomyDebug.layers().map((l) => [l.key, l.visible])));
    check(engine, L.shell && L.skeleton && !L.deep, 'layers restored');
    await reset();
    await layoutChecks(engine, page, 'card closed');

    // ---------- frame times during an orbit drag ----------
    await page.evaluate(() => __anatomyDebug.resetPerf());
    const fpsT0 = Date.now();
    await multi.seq(frames1(120, 460, 300, 470, 90));
    await settle(page);
    const perf = await page.evaluate(() => __anatomyDebug.stats());
    metrics.orbit = { ...perf, wallMs: Date.now() - fpsT0, fpsFromMedian: perf.medianFrameMs ? +(1000 / perf.medianFrameMs).toFixed(1) : null };
    check(engine, perf.frames > 20, `orbit drag rendered ${perf.frames} frames (median ${perf.medianFrameMs?.toFixed(1)} ms, p95 ${perf.p95FrameMs?.toFixed(1)} ms, DPR ${perf.dpr})`);
    await reset();

    // ---------- screenshots: tapped + close-up ----------
    if (shots) {
      const tp = await page.evaluate((id) => __anatomyDebug.screenPoint(id, 'l'), PEC);
      await touch.tap(tp.x, tp.y);
      await page.waitForTimeout(900);
      await shot(page, log, 'tapped');
      await page.click('#an-card-close');
      await settle(page);
      const tq = await page.evaluate((id) => __anatomyDebug.screenPoint(id, 'l'), PEC);
      await touch.dtap(tq.x, tq.y);
      await settle(page);
      if (await page.isVisible('#an-card')) await page.click('#an-card-close');
      await settle(page);
      await multi.seq(frames2([210, 400], 60, 300));
      await settle(page);
      await multi.seq(frames2([210, 400], 60, 260));
      await settle(page);
      metrics.closeupCamera = await cam(page);
      await shot(page, log, 'closeup');
    }

    const writes = await page.evaluate(() => window.__w);
    check(engine, writes.length === 0, `zero storage writes (${writes.join(',')})`);
    check(engine, log.cross.length === 0, `zero cross-origin requests (${log.requests} requests)`, log.cross.slice(0, 5));
    check(engine, log.errors.length === 0, 'no console errors', log.errors.slice(0, 5));
    await ctx.close();

    // ---------- #hash deep links ----------
    const h1 = await openPage(browser, engine, '#musculus-supraspinatus');
    await waitReady(h1.page);
    const s1 = await h1.page.evaluate(() => ({ sel: __anatomyDebug.selected(), layers: __anatomyDebug.layers() }));
    check(engine, s1.sel?.id === 'musculus-supraspinatus' && s1.sel.keys.length === 2 && s1.layers.some((l) => l.key === 'deep' && l.visible), `#musculus-supraspinatus loads the deep layer and selects it (${JSON.stringify(s1.sel?.keys)})`);
    check(engine, await h1.page.isVisible('#an-card'), 'deep-link card visible');
    check(engine, h1.log.errors.length === 0 && h1.log.cross.length === 0, 'deep link: no errors, same-origin', h1.log.errors.slice(0, 3));
    await h1.ctx.close();
    const h2 = await openPage(browser, engine, '#cor');
    await waitReady(h2.page);
    await h2.page.waitForSelector('#an-card', { state: 'visible', timeout: 8000 }).catch(() => {});
    check(engine, (await h2.page.textContent('#an-card-name')) === COR_TH && (await h2.page.isHidden('#an-actions')), `chem.html → #cor opens an info card "${COR_TH}" (no 3D mesh)`);
    check(engine, (await h2.page.evaluate(() => window.__w)).length === 0, 'deep link: zero storage writes');
    await h2.ctx.close();

    if (PARTS.has('deeplink')) await noteDeepLinkChecks(browser, engine);
  } catch (err) {
    check(engine, false, `run crashed: ${err.stack || err}`);
  } finally {
    await browser.close();
  }
}

for (const e of ENGINES) await runEngine(e);
server.close();
fs.writeFileSync(path.join(OUT, 'test-results.json'), JSON.stringify(results, null, 2));
console.log(failed ? `\n${failed} failure(s)` : '\nok: anatomy 395 viewer');
process.exit(failed ? 1 : 0);
