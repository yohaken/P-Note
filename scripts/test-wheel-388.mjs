/**
 * Build 388 meal wheel (ลูกกลิ้ง) — end-user flows in WebKit with iPhone profiles.
 * Fake remote only (no Firestore / Storage / live PIN). Clock via pin-page-clock (never page.clock).
 * Drags are in-page touch events (one move per frame, like iOS); taps use page.touchscreen.
 *
 *   node scripts/test-wheel-388.mjs
 *
 * Shots → .tmp-artifacts/wheel387/shots/
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinDateInit, repinPageDate } from './pin-page-clock.mjs';
import { webkit, devices, exampleLocalData, PINNED_ISO, DATE_KEY } from './muscle-376-fixture.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = process.env.PNOTE_FRONTEND ? path.resolve(process.env.PNOTE_FRONTEND) : path.join(ROOT, 'frontend');
const SHOTS = path.join(ROOT, '.tmp-artifacts/wheel387/shots');
fs.mkdirSync(SHOTS, { recursive: true });
const BUILD = (fs.readFileSync(path.join(FRONTEND, 'note.html'), 'utf8').match(/pnote-build" content="(\d+)"/) || [])[1] || '?';

let okCount = 0;
let failCount = 0;
function assert(cond, msg) {
  if (cond) { okCount += 1; console.log('ok:', msg); } else { failCount += 1; console.error('FAIL:', msg); }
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

/** Fake remote; pnote-entry-mode left unset so the default (ปุ่มบวก) applies. */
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
      if (sessionStorage.getItem('wheel388_seeded')) return;
      sessionStorage.setItem('wheel388_seeded', '1');
      localStorage.setItem('pnote_gate', 'v2:ok');
      localStorage.setItem('pnote_active_space', 'sp-pnote-shared');
      localStorage.setItem('pnote_auth_provider', 'google');
      localStorage.setItem('pnote_active_build', document.querySelector('meta[name="pnote-build"]')?.content || d.build);
      localStorage.setItem('pnote_local_data', JSON.stringify(d.localData));
      localStorage.removeItem('pnote_pending_writes');
      localStorage.removeItem('pnote_meal_batch');
      localStorage.removeItem('pnote-entry-mode');
      localStorage.setItem('pnote_mode', 'calorie');
    } catch { /* */ }
  }, { localData: exampleLocalData(), build: BUILD, user: FAKE_OWNER });
}

/** In-page touch driver (WebKit has document.createTouch, not new Touch). */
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
    win.dispatchEvent(new PointerEvent(type, { pointerId: 9, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true, cancelable: true }));
  }
  async function settled(id, maxMs = 3500) {
    const win = winOf(id);
    const list = win.querySelector('.drum-list');
    let last = '';
    let still = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < maxMs) {
      await raf();
      // Flat wheel: only `.drum-list` moves; rows are relabelled (no per-row transform).
      const texts = [...win.querySelectorAll('.drum-item')].map((c) => c.textContent).join('\0');
      const cur = `${list?.style.transform || ''}|${texts}`;
      still = cur === last ? still + 1 : 0;
      last = cur;
      if (still >= 10) return performance.now() - t0;
    }
    return -1;
  }
  /**
   * Drag dy px over `frames` frames. Options: holdFrames (still before lift), cancelAt (frame index
   * → touchcancel instead of continuing), pointerCancelAt (iOS-style pointercancel mid-drag).
   */
  async function gesture(id, dy, frames, { holdFrames = 6, cancelAt = -1, pointerCancelAt = -1, noSettle = false } = {}) {
    const win = winOf(id);
    win.scrollIntoView({ block: 'center' });
    await raf();
    const r = win.getBoundingClientRect();
    const x = r.left + r.width / 2;
    let y = r.top + r.height / 2;
    const prevented = { start: false, move: true };
    pointerEvt(win, 'pointerdown', x, y);
    prevented.start = touchEvt(win, 'touchstart', x, y);
    await raf();
    for (let i = 0; i < frames; i += 1) {
      if (i === cancelAt) {
        touchEvt(win, 'touchcancel', x, y);
        pointerEvt(win, 'pointercancel', x, y);
        return noSettle ? { prevented } : { prevented, settleMs: await settled(id) };
      }
      if (i === pointerCancelAt) pointerEvt(win, 'pointercancel', 0, 0);
      y += dy / frames;
      pointerEvt(win, 'pointermove', x, y);
      prevented.move = touchEvt(win, 'touchmove', x, y) && prevented.move;
      await raf();
    }
    for (let i = 0; i < holdFrames; i += 1) await raf();
    pointerEvt(win, 'pointerup', x, y);
    touchEvt(win, 'touchend', x, y);
    return noSettle ? { prevented } : { prevented, settleMs: await settled(id) };
  }
  /** Tap the window centre (stops a fling). */
  async function tapCentre(id) {
    const win = winOf(id);
    const r = win.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    touchEvt(win, 'touchstart', x, y);
    await raf();
    touchEvt(win, 'touchend', x, y);
    return settled(id);
  }
  function read(id) {
    const win = winOf(id);
    if (!win) return null;
    const wr = win.getBoundingClientRect();
    const sel = [...win.querySelectorAll('.drum-item.is-selected')];
    const sr = sel[0]?.getBoundingClientRect();
    return {
      sel: sel[0]?.firstChild?.textContent?.trim() ?? '',
      selCount: sel.length,
      items: win.querySelectorAll('.drum-item').length,
      centredPx: sr ? Math.abs((sr.top + sr.bottom) / 2 - (wr.top + wr.bottom) / 2) : 999,
      touchAction: getComputedStyle(win).touchAction,
    };
  }
  window.__wheel = { gesture, tapCentre, read, settled };
}

const pageErrors = [];
const external = { blocked: 0 };

async function newApp(browser, { device, width, height, scheme }) {
  const context = await browser.newContext({
    ...device,
    viewport: { width, height },
    colorScheme: scheme,
    locale: 'th-TH',
    timezoneId: 'Asia/Bangkok',
  });
  await installHook(context);
  await context.addInitScript(driverInit);
  const page = await context.newPage();
  page.on('pageerror', (e) => pageErrors.push(`${width}x${height}-${scheme}: ${e?.message || e}`));
  await page.route(/firebasestorage|storage\.googleapis|firestore\.googleapis/, (r) => { external.blocked += 1; return r.abort(); });
  await page.goto(`${await baseUrl}/note.html`, { waitUntil: 'domcontentloaded' });
  await repinPageDate(page, PINNED_ISO);
  await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__?.app?.cloudHydrated?.(), null, { timeout: 25000 });
  if (scheme === 'dark') await page.evaluate(() => document.body.classList.remove('light'));
  return { context, page };
}

async function openMeal(page) {
  await page.waitForSelector('#calorie-fab-meal', { state: 'visible', timeout: 10000 });
  await page.locator('#calorie-fab-meal').tap();
  await page.waitForFunction(() => document.getElementById('calorie-quick-overlay')?.hidden === false, null, { timeout: 5000 });
  await page.waitForTimeout(200);
}

async function closeSheet(page) {
  await page.locator('#calorie-quick-cancel').tap();
  await page.waitForFunction(() => document.getElementById('calorie-quick-overlay')?.hidden === true, null, { timeout: 5000 });
  await page.waitForTimeout(500);
}

async function setMode(page, mode) {
  await page.locator(`#cq-entry-mode [data-entry-mode="${mode}"]`).tap();
  await page.waitForTimeout(150);
}

const read = (page, id) => page.evaluate((i) => window.__wheel.read(i), id);
const readout = (page) => page.evaluate(() => document.getElementById('cq-drum-readout-val')?.textContent || '');
const drag = (page, id, dy, frames, opts = {}) => page.evaluate(([i, d, f, o]) => window.__wheel.gesture(i, d, f, o), [id, dy, frames, opts]);

async function shot(page, name) {
  await page.evaluate(() => {
    const a = document.getElementById('action-toast');
    if (a) { a.hidden = true; a.classList.remove('visible'); }
  });
  const dest = path.join(SHOTS, `${name}.png`);
  await page.screenshot({ path: dest });
  console.log('shot:', dest);
}

async function suite(browser, cfg) {
  const L = `${cfg.width}x${cfg.height}-${cfg.scheme}`;
  console.log(`\n=== ${L} (${cfg.name}) ===`);
  const { context, page } = await newApp(browser, cfg);
  try {
    // Default ปุ่มบวก, then switch to ลูกกลิ้ง.
    await openMeal(page);
    const def = await page.evaluate(() => ({
      pads: !document.getElementById('calorie-meal-pads').hidden,
      drums: !document.getElementById('calorie-meal-drums').hidden,
      key: localStorage.getItem('pnote-entry-mode'),
    }));
    assert(def.pads && !def.drums && !def.key, `${L}: opens in ปุ่มบวก by default (${JSON.stringify(def)})`);
    await setMode(page, 'slider');
    let k = await read(page, 'cq-drum-kcal');
    let p = await read(page, 'cq-drum-prot');
    assert(k && p && k.sel === '0' && p.sel === '0', `${L}: ลูกกลิ้ง shows 0 / 0 (${k?.sel} / ${p?.sel})`);
    assert(k.items <= 8 && p.items <= 8, `${L}: pooled rows (${k.items}, ${p.items})`);
    assert(k.touchAction === 'none' && p.touchAction === 'none', `${L}: touch-action none on wheel windows (${k.touchAction})`);
    assert((await page.evaluate(() => localStorage.getItem('pnote-entry-mode'))) === 'slider', `${L}: mode saved as slider`);

    // Flat design while ลูกกลิ้ง is open (drum-open + no sheet shadow / paint effects).
    const flatOpen = await page.evaluate(() => {
      const sheet = document.querySelector('.calorie-quick-sheet');
      const items = [...document.querySelectorAll('#calorie-meal-drums .drum-item')];
      const itemCs = items.map((el) => {
        const cs = getComputedStyle(el);
        return { willChange: cs.willChange, opacity: cs.opacity, transform: cs.transform };
      });
      const willChangeTransform = [...document.querySelectorAll('#calorie-meal-drums *')]
        .filter((el) => getComputedStyle(el).willChange.includes('transform'))
        .map((el) => el.className);
      const parts = ['drum-window', 'drum-highlight', 'drum-clip', 'drum-list'].map((cls) => {
        const el = document.querySelector(`#calorie-meal-drums .${cls}`);
        const cs = getComputedStyle(el);
        return {
          cls,
          boxShadow: cs.boxShadow,
          filter: cs.filter,
          webkitFilter: cs.webkitFilter || '',
          backdropFilter: cs.backdropFilter,
          webkitBackdropFilter: cs.webkitBackdropFilter || '',
          maskImage: cs.maskImage || cs.webkitMaskImage || '',
          webkitMaskImage: cs.webkitMaskImage || '',
          backgroundImage: cs.backgroundImage,
        };
      });
      return {
        drumOpen: document.documentElement.classList.contains('drum-open'),
        sheetShadow: getComputedStyle(sheet).boxShadow,
        itemCs,
        willChangeTransform,
        parts,
      };
    });
    assert(flatOpen.drumOpen, `${L}: html.drum-open while ลูกกลิ้ง open`);
    assert(flatOpen.sheetShadow === 'none', `${L}: sheet box-shadow none while drums open (${flatOpen.sheetShadow})`);
    assert(flatOpen.itemCs.length > 0 && flatOpen.itemCs.every((c) => c.willChange === 'auto' && c.opacity === '1' && c.transform === 'none'),
      `${L}: drum-item computed willChange/opacity/transform (${JSON.stringify(flatOpen.itemCs.slice(0, 2))})`);
    assert(flatOpen.willChangeTransform.length > 0 && flatOpen.willChangeTransform.every((c) => String(c).includes('drum-list')),
      `${L}: only .drum-list has will-change transform (${JSON.stringify(flatOpen.willChangeTransform)})`);
    const fxBad = flatOpen.parts.filter((p) => {
      const hasGrad = /gradient/i.test(p.backgroundImage || '');
      const noneish = (v) => !v || v === 'none';
      return !noneish(p.boxShadow) || !noneish(p.filter) || !noneish(p.webkitFilter)
        || !noneish(p.backdropFilter) || !noneish(p.webkitBackdropFilter)
        || !noneish(p.maskImage) || !noneish(p.webkitMaskImage) || hasGrad;
    });
    assert(fxBad.length === 0, `${L}: drum parts have no shadow/filter/mask/gradient (${JSON.stringify(fxBad)})`);

    // Slow drags land exactly; the gesture is claimed (sheet cannot scroll / iOS cannot cancel).
    let g = await drag(page, 'cq-drum-kcal', -240, 15);
    assert(g.prevented.start && g.prevented.move, `${L}: touchstart/touchmove preventDefault on wheel (${JSON.stringify(g.prevented)})`);
    k = await read(page, 'cq-drum-kcal');
    assert(k.sel === '60' && k.selCount === 1 && k.centredPx < 2, `${L}: kcal 6 rows → 60 centred (${k.sel}, off ${k.centredPx.toFixed(1)}px)`);
    const afterDragInline = await page.evaluate(() => [...document.querySelectorAll('#calorie-meal-drums .drum-item')].map((el) => ({
      transform: el.style.transform,
      opacity: el.style.opacity,
    })));
    assert(afterDragInline.every((r) => !r.transform && !r.opacity),
      `${L}: no drum-item inline transform/opacity after drag (${JSON.stringify(afterDragInline.slice(0, 2))})`);
    await drag(page, 'cq-drum-prot', -360, 20);
    p = await read(page, 'cq-drum-prot');
    assert(p.sel === '9', `${L}: protein 9 rows → 9 (${p.sel})`);
    assert((await readout(page)) === '60 kcal · โปรตีน 9 ก', `${L}: readout 60 / 9 (${await readout(page)})`);

    // Finger stops, waits, lifts → no fling.
    await drag(page, 'cq-drum-prot', -120, 8, { holdFrames: 20 });
    p = await read(page, 'cq-drum-prot');
    assert(p.sel === '12', `${L}: hold then lift stays (9 + 3 → ${p.sel})`);

    // touchcancel mid-drag (iOS system gesture) → settles on nearest row, next drag still works.
    g = await drag(page, 'cq-drum-kcal', -180, 16, { cancelAt: 8 });
    k = await read(page, 'cq-drum-kcal');
    assert(k.sel === '80' && g.settleMs >= 0 && g.settleMs < 600, `${L}: touchcancel settles nearest (60 + 2.25 rows → ${k.sel}, ${Math.round(g.settleMs)}ms)`);
    await drag(page, 'cq-drum-kcal', -40, 6);
    k = await read(page, 'cq-drum-kcal');
    assert(k.sel === '90', `${L}: wheel not stuck after cancel (→ ${k.sel})`);

    // iOS-style pointercancel during a touch drag must not stop the wheel following the finger.
    await drag(page, 'cq-drum-prot', -200, 16, { pointerCancelAt: 5 });
    p = await read(page, 'cq-drum-prot');
    assert(p.sel === '17', `${L}: pointercancel mid-drag ignored (12 + 5 → ${p.sel})`);

    // Fling coasts to a step; a tap during the fling stops it without picking another row.
    await drag(page, 'cq-drum-kcal', -150, 3, { holdFrames: 0 });
    k = await read(page, 'cq-drum-kcal');
    const flung = Number(k.sel);
    assert(flung >= 200 && flung % 10 === 0 && k.centredPx < 2, `${L}: fling lands on a step past the drag (${flung})`);
    assert((await readout(page)).startsWith(`${flung} kcal`), `${L}: readout follows fling (${await readout(page)})`);
    await drag(page, 'cq-drum-kcal', 400, 3, { holdFrames: 0, noSettle: true });
    await page.waitForTimeout(90);
    const before = await read(page, 'cq-drum-kcal');
    const stopMs = await page.evaluate(() => window.__wheel.tapCentre('cq-drum-kcal'));
    const caught = await read(page, 'cq-drum-kcal');
    assert(stopMs >= 0 && stopMs < 450 && Math.abs(Number(caught.sel) - Number(before.sel)) <= 100,
      `${L}: tap catches a fling (${before.sel} → ${caught.sel} in ${Math.round(stopMs)}ms)`);
    // Bring kcal to a known value with exact drags: down to 0 then up 12 rows.
    await drag(page, 'cq-drum-kcal', 4800, 40, { holdFrames: 8 });
    await drag(page, 'cq-drum-kcal', -480, 24);
    k = await read(page, 'cq-drum-kcal');
    assert(k.sel === '120', `${L}: kcal back to 120 (${k.sel})`);

    // Tap the row below the centre → +1.
    const pc = await page.evaluate(() => {
      const r = document.querySelector('#cq-drum-prot .drum-window').getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    await page.touchscreen.tap(pc.x, pc.y + 40);
    await page.evaluate(() => window.__wheel.settled('cq-drum-prot'));
    p = await read(page, 'cq-drum-prot');
    assert(p.sel === '18', `${L}: tap row below → 18 (${p.sel})`);
    assert((await readout(page)) === '120 kcal · โปรตีน 18 ก', `${L}: readout 120 / 18 (${await readout(page)})`);

    // Layout audit with wheels on screen.
    const a = await page.evaluate(() => {
      const sheet = document.querySelector('.calorie-quick-sheet');
      const sr = sheet.getBoundingClientRect();
      const tiny = [];
      document.querySelectorAll('#cq-entry-mode *, #calorie-meal-drums *, #cq-drum-readout *').forEach((el) => {
        if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return;
        const fs = parseFloat(getComputedStyle(el).fontSize);
        if (fs < 12) tiny.push(`${el.className || el.tagName}:${fs}`);
      });
      const box = (el) => { const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), inSheet: r.left >= sr.left - 0.5 && r.right <= sr.right + 0.5 }; };
      return {
        docSW: document.documentElement.scrollWidth,
        iw: innerWidth,
        sheetSW: sheet.scrollWidth,
        sheetCW: sheet.clientWidth,
        tiny,
        toggles: [...document.querySelectorAll('#cq-entry-mode button')].map(box),
        wins: [...document.querySelectorAll('#calorie-meal-drums .drum-window')].map(box),
        ok: box(document.getElementById('calorie-quick-ok')),
      };
    });
    assert(a.docSW <= a.iw && a.sheetSW <= a.sheetCW, `${L}: no overflow (page ${a.docSW}/${a.iw}, sheet ${a.sheetSW}/${a.sheetCW})`);
    assert(a.tiny.length === 0, `${L}: toggle / wheel text ≥ 12px (${a.tiny.slice(0, 4).join(', ')})`);
    assert(a.toggles.length === 2 && a.toggles.every((b) => b.h >= 44 && b.inSheet), `${L}: toggle targets ≥ 44px (${JSON.stringify(a.toggles)})`);
    assert(a.wins.length === 2 && a.wins.every((w) => w.w >= 44 && w.h >= 44 && w.inSheet), `${L}: wheels ≥ 44px inside sheet (${JSON.stringify(a.wins)})`);
    assert(a.ok.h >= 44, `${L}: save button ≥ 44px (${a.ok.h})`);
    await shot(page, `${L}-wheels`);

    // Toggle to ปุ่มบวก and back: values carried both ways, wheel still moves exactly.
    await setMode(page, 'buttons');
    const pads = await page.evaluate(() => ({
      kcal: document.querySelector('#cq-pad-kcal .qa-total-input')?.value,
      prot: document.querySelector('#cq-pad-prot .qa-total-input')?.value,
      drums: document.querySelectorAll('#calorie-meal-drums .drum-window').length,
    }));
    assert(pads.kcal === '120' && pads.prot === '18' && pads.drums === 0, `${L}: ปุ่มบวก carries 120 / 18, wheels unmounted (${JSON.stringify(pads)})`);
    await page.locator('#cq-pad-kcal .qa-step[data-step="10"]').tap();
    await shot(page, `${L}-buttons`);
    await setMode(page, 'slider');
    k = await read(page, 'cq-drum-kcal');
    p = await read(page, 'cq-drum-prot');
    assert(k.sel === '130' && p.sel === '18', `${L}: back to ลูกกลิ้ง on 130 / 18 (${k.sel} / ${p.sel})`);
    await drag(page, 'cq-drum-kcal', -80, 8);
    k = await read(page, 'cq-drum-kcal');
    assert(k.sel === '150', `${L}: drag after toggles moves exactly 2 rows (→ ${k.sel})`);

    // Save.
    await page.locator('#calorie-quick-ok').tap();
    await page.waitForFunction(() => document.getElementById('calorie-quick-overlay')?.hidden === true, null, { timeout: 5000 });
    assert(!(await page.evaluate(() => document.documentElement.classList.contains('drum-open'))),
      `${L}: html.drum-open cleared after closing sheet`);
    const saved = await page.waitForFunction((dk) => {
      const day = window.__PNOTE_SYNC_TEST__.app.getDay(dk);
      const remote = (window.__PNOTE_SYNC_TEST__.getRemote()?.calorie?.days || []).find((d) => d.date === dk);
      const has = (meals) => (meals || []).some((m) => String(m).trim() === '150,18');
      return has(day?.meals) && has(remote?.meals) ? day.meals : null;
    }, DATE_KEY, { timeout: 8000 }).then((h) => h.jsonValue()).catch(() => null);
    assert(!!saved, `${L}: meal 150,18 saved local + remote (${JSON.stringify(saved)})`);
    await page.waitForTimeout(500);

    // Close / reopen several times: wheels start at 0 / 0 and handlers are not doubled.
    for (let i = 0; i < 3; i += 1) {
      await openMeal(page);
      await closeSheet(page);
    }
    await openMeal(page);
    k = await read(page, 'cq-drum-kcal');
    assert(k && k.sel === '0', `${L}: reopen in ลูกกลิ้ง at 0 (${k?.sel})`);
    await drag(page, 'cq-drum-kcal', -120, 10);
    k = await read(page, 'cq-drum-kcal');
    assert(k.sel === '30', `${L}: after 4 opens a 3-row drag moves 3 rows (→ ${k.sel})`);
    await closeSheet(page);

    // Edit the saved 580,3 meal → wheels open on it.
    await page.evaluate(() => document.querySelector('input[data-ctc-meal="0"]')?.focus());
    await page.waitForSelector('#calorie-meal-drums:not([hidden])', { timeout: 5000 });
    await page.waitForTimeout(200);
    k = await read(page, 'cq-drum-kcal');
    p = await read(page, 'cq-drum-prot');
    assert(k.sel === '580' && p.sel === '3', `${L}: edit opens on 580 / 3 (${k.sel} / ${p.sel})`);
    await shot(page, `${L}-edit`);
    await closeSheet(page);

    // Exercise wheels: group turns; a tap on the group centre does not reset the chosen move.
    await page.locator('#calorie-fab-mus').tap();
    await page.waitForSelector('#calorie-ex-drums:not([hidden])', { timeout: 5000 });
    await page.waitForTimeout(200);
    const g0 = await read(page, 'cq-drum-group');
    await drag(page, 'cq-drum-group', -40, 6);
    const g1 = await read(page, 'cq-drum-group');
    assert(g1.sel && g1.sel !== g0.sel, `${L}: group wheel turns (${g0.sel} → ${g1.sel})`);
    await drag(page, 'cq-drum-move', -40, 6);
    const m1 = await read(page, 'cq-drum-move');
    await page.evaluate(() => window.__wheel.tapCentre('cq-drum-group'));
    const m2 = await read(page, 'cq-drum-move');
    assert(m1.sel && m2.sel === m1.sel, `${L}: tap on group keeps move (${m1.sel} / ${m2.sel})`);
    await closeSheet(page);
  } finally {
    await context.close();
  }
}

const started = startServer();
const baseUrl = started.then((s) => s.base);
const { server } = await started;
const browser = await webkit.launch({ headless: true });
console.log('FRONTEND', FRONTEND, 'BUILD', BUILD);
const iphone14 = devices['iPhone 14'];
const iphone15 = devices['iPhone 15 Pro Max'] || devices['iPhone 14 Pro Max'];
try {
  for (const [name, device, width, height] of [['iPhone 14', iphone14, 390, 844], ['iPhone 15 Pro Max', iphone15, 430, 932]]) {
    for (const scheme of ['light', 'dark']) {
      try {
        await suite(browser, { name, device, width, height, scheme });
      } catch (err) {
        assert(false, `${width}x${height}-${scheme} threw ${String(err?.message || err).split('\n')[0]}`);
      }
    }
  }
  assert(pageErrors.length === 0, `no page errors (${pageErrors.slice(0, 3).join(' | ')})`);
  assert(external.blocked === 0, `0 live Storage / Firestore requests (${external.blocked})`);
} finally {
  await browser.close();
  server.close();
}
console.log(`\n${okCount} ok / ${failCount} fail`);
process.exit(failCount ? 1 : 0);
