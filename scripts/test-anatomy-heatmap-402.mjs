#!/usr/bin/env node
/**
 * Build 402 — read-only weekly volume & fatigue heatmap.
 *
 *   node scripts/test-anatomy-heatmap-402.mjs
 *   ENGINES=chromium node scripts/test-anatomy-heatmap-402.mjs
 *
 * Serves frontend/ with the production CSP for /anatomy.html from firebase.json.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';
import { pinDateInit } from './pin-page-clock.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = path.join(ROOT, 'frontend');
const OUT = path.join(ROOT, '.tmp-artifacts/anatomy-402');
const ENGINES = (process.env.ENGINES || 'chromium,webkit').split(',').map((s) => s.trim()).filter(Boolean);
fs.mkdirSync(OUT, { recursive: true });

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

function isBrowserCrash(err) {
  return /Target page, context or browser has been closed|Target closed|Browser has been closed|browser has disconnected|Page crashed|page crashed|Target crashed|Browser closed/i.test(String(err?.message || err || ''));
}

const liveSessions = new Set();

async function closeSession(s) {
  if (!s) return;
  try {
    if (!s.page?.isClosed() && s.page) {
      await Promise.race([
        s.page.evaluate(() => {
          const canvas = document.getElementById('an-canvas');
          const gl = canvas?.getContext('webgl2');
          gl?.getExtension('WEBGL_lose_context')?.loseContext();
        }).catch(() => {}),
        sleep(2000),
      ]);
    }
    await s.ctx.close();
  } catch {
    // The browser may already have disconnected; the runner will relaunch it.
  } finally {
    liveSessions.delete(s);
  }
}

function makeTouch(engine, page, cdp) {
  if (engine === 'chromium') {
    const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i + 1, radiusX: 2, radiusY: 2, force: 1 })) });
    return {
      async tap(x, y) { const down = send('touchStart', [[x, y]]); await sleep(40); await Promise.all([down, send('touchEnd', [])]); },
    };
  }
  return {
    async tap(x, y) { await page.touchscreen.tap(x, y); },
  };
}

async function settle(page, ms = 15000) {
  const t0 = Date.now();
  let prev = null;
  let still = 0;
  while (Date.now() - t0 < ms) {
    await sleep(80);
    const cur = await page.evaluate(() => ({
      c: __anatomyDebug.camera(),
      busy: __anatomyDebug.busy() || ['an-card', 'an-regions'].some((id) =>
        document.getElementById(id)?.getAnimations().some((a) => a.playState === 'running' || a.playState === 'pending')),
    }));
    const key = JSON.stringify(cur.c.position.map((v) => v.toFixed(4))) + JSON.stringify(cur.c.target.map((v) => v.toFixed(4)));
    if (!cur.busy && key === prev) { if (++still >= 3) return cur.c; } else still = 0;
    prev = key;
  }
  return page.evaluate(() => __anatomyDebug.camera());
}

async function waitFor(page, fn, arg, timeout = 30000) {
  const t0 = Date.now();
  for (;;) {
    const v = await page.evaluate(fn, arg).catch((err) => {
      if (page.isClosed() || isBrowserCrash(err)) throw err;
      return false;
    });
    if (v) return v;
    if (Date.now() - t0 > timeout) throw new Error(`waitFor timeout: ${fn}`);
    await sleep(100);
  }
}

const PINNED = '2026-12-26T18:30:00.000Z'; // 2026-12-27 01:30 in Bangkok; still Dec 26 in UTC
const TODAY = '2026-12-27';
const day = (offset) => {
  const d = new Date(`${TODAY}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

function seeded() {
  const at = Date.parse(PINNED) - 1000;
  const sets = {};
  const add = (row, offset, v) => { sets[`${row}|${day(offset)}`] = { v, at }; };
  // chest-lower: 4 + 4 = 8 (moderate)
  add('m:เบนช์เพรส', 0, '4*8x70');
  add('m:ดัมเบลฟลายม้าราบ', -3, '4*12x16');
  // chest-upper: 3 on the first day of the window (low)
  add('m:เบนช์เพรสเอียงขึ้น', -6, '3*10x50');
  // quads: 14 (high)
  add('m:สควอท', -1, '5*8x80');
  add('m:เครื่องเลกเพรส', -4, '5*10x120');
  add('r-quads', -6, '4*12x50');
  // glutes: squat 5 + lunge... squat also hits glutes = 5
  // lats: 7
  add('m:ดึงบาร์ลงจับกลาง', -2, '4*10x55');
  add('m:ดึงข้อ', -5, '3*8x');
  // mid-back: 13
  add('m:นั่งดึงเคเบิลมือกว้าง', -2, '7*10x50');
  add('m:ดัมเบลโรว์แขนเดียว', -5, '6*10x24');
  // lats also gets db row 6 => 13
  // delts
  add('m:ดันไหล่เหนือศีรษะ', 0, '3*10x20');
  add('m:ยกดัมเบลข้างลำตัว', -2, '6*12x8');
  add('m:ฟลายไหล่หลัง', -2, '3*12x8');
  // arms
  add('m:ดัมเบลเคิร์ล', -2, '8*10x12');
  add('m:เคเบิลกดแขนหลัง', 0, '4*12x25');
  // core
  add('m:ครันช์', -1, '3*15x');
  // biceps old: not relevant
  // calves: today-7, excluded
  add('m:เขย่งยืน', -7, '4*15x40');
  // hamstrings: old history
  add('m:เครื่องงอขา', -10, '3*12x40');
  // tombstones, empty and future
  add('r-abs', -2, '');
  add('m:แพลงก์', 0, '');
  add('r-tibialis', 0, '');
  add('r-obliques', -1, '   ');
  add('r-calves', -1, 'garbage');
  add('m:ฮิปทรัสต์', 1, '6*10x80');
  add('r-forearms', 2, '4*12x10');
  add('r-traps-upper', -3, '5*10x60');
  add('r-mid-back', -6, '0');

  const cells = {};
  return { version: 9, updatedAt: new Date(at).toISOString(), tags: [], notes: [], calorie: { muscleTree: { sets, cells } } };
}

// Expected primary-muscle counts for the seeded data above.
const EXPECTED = {
  'chest-lower': 8,
  'chest-upper': 3,
  quads: 14,
  glutes: 5,
  lats: 13,
  'mid-back': 13,
  'delt-front': 3,
  'delt-side': 6,
  'delt-rear': 3,
  biceps: 8,
  triceps: 4,
  abs: 3,
  calves: 0,
  hamstrings: 0,
  tibialis: 0,
  obliques: 0,
  forearms: 0,
  'traps-upper': 5,
};
const tierOf = (n) => (n <= 0 ? 0 : n <= 5 ? 1 : n <= 12 ? 2 : 3);

async function openPage(browser, engine, opts = {}) {
  const { width = 390, height = 844, colorScheme = 'light' } = opts;
  // Close any context left behind by an earlier page before creating another WebGL scene.
  for (const previous of [...liveSessions]) await closeSession(previous);
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: width === 390 && colorScheme === 'light' && engine === 'chromium' ? 2 : 1,
    hasTouch: true,
    isMobile: true,
    colorScheme,
    timezoneId: 'America/Los_Angeles',
  });
  const session = { ctx, page: null, log: { errors: [], cross: [], writes: [] }, crashed: false };
  liveSessions.add(session);
  try {
    return await preparePage(session, engine, opts);
  } catch (err) {
    // Preserve application errors even if the page fails while opening.
    session.openingError = err;
    throw err;
  }
}

async function preparePage(session, engine, { data = seeded(), raw = null, space = null, extra = {}, hash = '' } = {}) {
  const { ctx, log } = session;
  const storage = { ...extra };
  if (space) storage.pnote_active_space = space;
  const key = space && space !== 'sp-pnote-shared' ? `pnote_local_data::${space}` : 'pnote_local_data';
  if (raw !== null) storage[key] = raw;
  else if (data !== null) storage[key] = JSON.stringify(data);
  await ctx.addInitScript(pinDateInit, { pinnedIso: PINNED });
  await ctx.addInitScript((items) => {
    if (sessionStorage.getItem('__seeded')) return;
    for (const [k, v] of Object.entries(items)) localStorage.setItem(k, v);
    sessionStorage.setItem('__seeded', '1');
  }, storage);
  await ctx.addInitScript(INIT);
  if (engine === 'webkit') await ctx.addInitScript(WEBKIT_PTR_SHIM);
  const page = await ctx.newPage();
  session.page = page;
  page.setDefaultTimeout(30000);
  page.on('crash', () => {
    session.crashed = true;
    console.error(`WARN [${engine}] page crashed`);
  });
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    if (log.inShot && /Refused to apply a stylesheet/.test(m.text())) return;
    log.errors.push(m.text());
  });
  page.on('pageerror', (e) => log.errors.push(`pageerror: ${e.message}`));
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (!['GET', 'HEAD'].includes(r.method())) log.writes.push(`${r.method()} ${r.url()}`);
    if (!['data:', 'blob:'].includes(u.protocol) && u.origin !== ORIGIN) {
      const imgCdn = u.hostname === 'cdn.jsdelivr.net' && r.resourceType() === 'image';
      if (!imgCdn) log.cross.push(r.url());
    }
  });
  await page.goto(`${ORIGIN}/anatomy.html${hash}`, { waitUntil: 'domcontentloaded' });
  await waitFor(page, () => window.__anatomyDebug?.ready?.(), null, 120000);
  await settle(page);
  return session;
}

async function finish(engine, s, label) {
  const writes = await s.page.evaluate(() => window.__w);
  check(engine, writes.length === 0, `${label}: zero storage writes`, writes);
  check(engine, s.log.writes.length === 0, `${label}: zero network writes`, s.log.writes);
  check(engine, s.log.cross.length === 0, `${label}: no unexpected cross-origin requests`, s.log.cross);
  check(engine, s.log.errors.length === 0, `${label}: zero console errors`, s.log.errors);
  s.finished = true;
  await closeSession(s);
}

async function shot(s, name) {
  s.log.inShot = true;
  try {
    await s.page.screenshot({ path: path.join(OUT, `${name}.png`), caret: 'initial' });
    await sleep(150);
  } finally {
    s.log.inShot = false;
  }
}

async function layoutChecks(engine, page, label) {
  await settle(page);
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
    for (const el of document.querySelectorAll('button, a[href], summary, [role="button"], [role="tab"]')) {
      if (!vis(el)) continue;
      const b = el.getBoundingClientRect();
      if (b.width < 43.5 || b.height < 43.5) tiny.push(`${el.tagName}#${el.id}.${el.className} ${b.width}x${b.height}`);
    }
    const rect = (el) => {
      const b = el.getBoundingClientRect();
      return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width, height: b.height };
    };
    const overlap = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
    const card = document.getElementById('an-card');
    const bar = document.getElementById('an-regions');
    const legend = document.getElementById('an-heat-legend');
    const badge = document.getElementById('an-card-training');
    const toggle = document.getElementById('an-heat-toggle');
    const tools = document.getElementById('an-tools');
    const chips = [...bar.querySelectorAll('.an3-chip')].map(rect);
    const toolRects = [tools, ...[...tools.querySelectorAll('button, .an3-face')].filter(vis)].map(rect);
    const toolsOverlapToggle = toolRects.some((t) => overlap(t, rect(toggle)));
    const clippedChips = [...bar.querySelectorAll('.an3-chip')].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent.trim());
    const legendItems = [...legend.children].map(rect);
    return {
      overflow: Math.max(document.documentElement.scrollWidth - innerWidth, document.body.scrollWidth - innerWidth),
      small, tiny,
      open: document.body.classList.contains('has-card') && !card.hidden,
      gap: rect(card).top - rect(bar).bottom,
      bar: rect(bar),
      chips,
      chipsOverlapTools: chips.some((c) => toolRects.some((t) => overlap(c, t))),
      clippedChips,
      toolsOverlapToggle,
      toolsOverlapCard: document.body.classList.contains('has-card') && !card.hidden && toolRects.some((t) => overlap(t, rect(card))),
      legend: vis(legend) ? { ...rect(legend), scroll: legend.scrollWidth, client: legend.clientWidth, items: legendItems, text: legend.innerText } : null,
      legendOverlap: vis(legend) && [...toolRects, ...[toggle, document.querySelector('.an3-top')].map(rect)].some((t) => overlap(rect(legend), t)),
      badge: vis(badge) ? { ...rect(badge), text: badge.textContent, scroll: badge.scrollWidth, client: badge.clientWidth } : null,
      card: rect(card),
      width: innerWidth,
      height: innerHeight,
    };
  });
  check(engine, r.overflow <= 0, `${label}: no horizontal overflow (${r.overflow})`);
  check(engine, r.small.length === 0, `${label}: all text ≥12px`, r.small);
  check(engine, r.tiny.length === 0, `${label}: all targets ≥44px`, r.tiny);
  if (r.open) {
    check(engine, r.gap >= 6 && r.gap <= 10, `${label}: region chips docked above sheet (gap ${r.gap.toFixed(1)}px)`, r);
    check(engine, !r.chipsOverlapTools, `${label}: region chips clear of left toolbar`, r);
    check(engine, !r.toolsOverlapCard && !r.toolsOverlapToggle, `${label}: left toolbar clear of sheet and heatmap toggle`, r);
    check(engine, r.clippedChips.length === 0 && r.chips.every((c) => c.height >= 43.5 && c.width >= 43.5 && c.left >= Math.max(-0.5, r.bar.left - 0.5) && c.right <= Math.min(r.width, r.bar.right) + 0.5 && c.top >= 0 && c.bottom <= r.height), `${label}: all region chips fully visible and ≥44px tall`, { chips: r.chips, clipped: r.clippedChips });
  }
  if (r.badge) {
    check(engine, r.badge.height <= 30 && r.badge.scroll <= r.badge.client + 1 && r.badge.top >= r.card.top && r.badge.bottom <= r.card.bottom, `${label}: badge is one visible line (${r.badge.text})`, r.badge);
  }
  if (r.legend) {
    const l = r.legend;
    const oneLine = l.items.every((i) => Math.abs((i.top + i.bottom) / 2 - (l.items[0].top + l.items[0].bottom) / 2) < 2 && i.left >= l.left && i.right <= l.right + 0.5);
    check(engine, oneLine && l.scroll <= l.client + 1 && l.left >= 0 && l.right <= r.width, `${label}: legend fits on one line`, l);
    check(engine, !r.legendOverlap, `${label}: legend does not overlap toolbar, toggle or header`);
  }
}

const heat = (page) => page.evaluate(() => __anatomyDebug.heatmap());
const badgeText = (page) => page.evaluate(() => {
  const b = document.getElementById('an-card-training');
  return b && !b.hidden ? b.textContent.trim() : null;
});

async function toggle(page) {
  await page.click('#an-heat-toggle');
  await settle(page);
}

async function openChip(page, region) {
  await page.click(`.an3-chip[data-region="${region}"]`);
  await page.waitForSelector('#an-card', { state: 'visible', timeout: 8000 });
  await settle(page);
}

async function openSub(page, key) {
  await page.locator(`#an-strip [data-strip="${key}"]`).click();
  await waitFor(page, (k) => __anatomyDebug.selected()?.strip === k, key, 8000);
  await settle(page);
}

async function closeCard(page) {
  if (await page.isVisible('#an-card')) await page.click('#an-card-close');
  await settle(page);
}

async function reset(page) {
  await page.click('#an-reset');
  await settle(page);
}

const appMap = JSON.parse(fs.readFileSync(path.join(FRONTEND, 'data/anatomy/app-map.json'), 'utf8'));
const modelMap = JSON.parse(fs.readFileSync(path.join(FRONTEND, 'data/anatomy/model-map.json'), 'utf8'));

async function mainCase(browser, engine, opts) {
  const label = `${opts.width}x${opts.height} ${opts.colorScheme}`;
  const shots = engine === 'chromium' && opts.width === 390 && opts.colorScheme === 'light';
  const s = await openPage(browser, engine, opts);
  const { page } = s;

  check(engine, (await page.getAttribute('#an-heat-toggle', 'aria-pressed')) === 'false' && await page.isHidden('#an-heat-legend'), `${label}: heatmap starts off with legend hidden`);
  check(engine, (await page.evaluate(() => __anatomyDebug.build)) === '402', `${label}: build is 402`);
  const before = await page.evaluate(() => __anatomyDebug.renderHash());

  await toggle(page);
  const on = await heat(page);
  check(engine, (await page.getAttribute('#an-heat-toggle', 'aria-pressed')) === 'true' && await page.isVisible('#an-heat-legend') && on.render.active, `${label}: toggle enables heatmap and legend`);
  const legendText = await page.innerText('#an-heat-legend');
  check(engine, ['0 เซ็ต', '1–5 น้อย', '6–12 กำลังดี', '13+ ล้า/สูง'].every((t) => legendText.includes(t)), `${label}: legend labels`, legendText);
  check(engine, on.today === TODAY && on.window?.from === day(-6), `${label}: window uses Bangkok today (${on.window?.from} – ${on.today})`);

  const rendered = new Map(on.render.meshes.map((m) => [m.name, m]));
  const info = new Map(on.meshes.map((m) => [m.name, m]));
  const wrong = [];
  const colors = new Map();
  for (const [name, node] of Object.entries(modelMap.nodes)) {
    if (!node.id) continue;
    const a = appMap.muscles[node.id];
    const regions = a?.parts?.[node.part] || a?.app || [];
    if (regions.length !== 1 || !(regions[0] in EXPECTED)) continue;
    const expected = EXPECTED[regions[0]];
    const m = rendered.get(name);
    const d = info.get(name);
    if (!m || m.tier !== tierOf(expected) || d?.sets !== expected) wrong.push({ name, region: regions[0], expected, tier: m?.tier, sets: d?.sets });
    else colors.set(m.tier, m.color);
  }
  check(engine, wrong.length === 0, `${label}: left and right meshes colored by seeded tier`, wrong.slice(0, 10));
  check(engine, colors.size === 4 && new Set(colors.values()).size === 4, `${label}: four distinct tier colors`, [...colors]);

  const bones = on.render.meshes.filter((m) => m.kind === 'bone');
  check(engine, bones.length > 0 && bones.every((m) => m.tier === null), `${label}: bones remain neutral`);
  const unmapped = on.render.meshes.filter((m) => m.kind === 'muscle' && (!m.id || m.id === 'musculus-pectoralis-minor'));
  check(engine, unmapped.length > 0 && unmapped.every((m) => m.tier === null), `${label}: unmapped muscles remain neutral`);

  const pairs = ['Clavicular head of pectoralis major muscle', 'Sternocostal head of pectoralis major muscle'];
  const pairOk = pairs.every((p) => {
    const names = Object.entries(modelMap.nodes).filter(([, n]) => n.part === p).map(([n]) => n);
    return names.length === 2 && names.every((n) => rendered.get(n)?.tier === rendered.get(names[0])?.tier);
  });
  check(engine, pairOk, `${label}: left and right pectoral parts match`);

  const calves = [...info.values()].filter((m) => m.regions.includes('calves'));
  check(engine, calves.length > 0 && calves.every((m) => m.sets === 0 && m.daysSince === 7), `${label}: today−7 excluded from weekly sets but retained as history`, calves[0]);
  const deletedRegions = ['tibialis', 'obliques'];
  const deletedMeshes = [...info.values()].filter((m) => m.regions.some((r) => deletedRegions.includes(r)));
  check(engine, deletedMeshes.length > 0 && deletedMeshes.every((m) => m.sets === 0 && m.last === null), `${label}: deleted and empty sets ignored`, deletedMeshes.filter((m) => m.sets !== 0 || m.last !== null));
  const forearms = [...info.values()].filter((m) => m.regions.includes('forearms'));
  check(engine, forearms.every((m) => m.sets === 0 && m.last === null), `${label}: future dates ignored`, forearms[0]);

  const pixels = await page.evaluate(() => {
    const out = {};
    for (const [k, id] of Object.entries({ pec: 'musculus-pectoralis-major', quad: 'musculus-quadriceps-femoris', abs: 'musculus-rectus-abdominis', calf: 'musculus-tibialis-anterior' })) {
      const p = __anatomyDebug.screenPoint(id, 'l') || __anatomyDebug.screenPoint(id, 'r');
      if (p) out[k] = { rgba: __anatomyDebug.pixelAt(p.x, p.y), hit: __anatomyDebug.pick(p.x, p.y)?.node };
    }
    return out;
  });
  const q = pixels.quad?.rgba;
  const ab = pixels.pec?.rgba;
  check(engine, !!q && q[0] > q[2] + 40 && !!ab && ab[2] > ab[0] + 30, `${label}: rendered pixels show red high volume and blue low volume`, pixels);
  await layoutChecks(engine, page, `${label} heatmap`);

  if (shots) await shot(s, 'shot-402-heatmap-front');
  await page.click('#an-flip');
  await settle(page);
  check(engine, (await page.evaluate(() => __anatomyDebug.side())) === 'back', `${label}: flip shows back`);
  if (shots) await shot(s, 'shot-402-heatmap-back');
  await reset(page);
  // Capture the current heatmap view, disable it, then re-enable and disable once more
  // at the same resolution so adaptive DPR changes do not affect the comparison.
  await toggle(page);
  const baseline = await page.evaluate(() => __anatomyDebug.renderHash());
  await toggle(page);
  const activeHash = await page.evaluate(() => __anatomyDebug.renderHash());
  await toggle(page);
  const off = await heat(page);
  const after = await page.evaluate(() => __anatomyDebug.renderHash());
  check(engine, baseline === after && activeHash !== after, `${label}: repeated toggling restores the same image`, { before, baseline, activeHash, after });
  check(engine, (await page.getAttribute('#an-heat-toggle', 'aria-pressed')) === 'false' && await page.isHidden('#an-heat-legend') && !off.render.active, `${label}: toggle disables heatmap and legend`);
  check(engine, baseline === after, `${label}: normal rendering restored exactly`, { baseline, after });

  await toggle(page);
  await openChip(page, 'chest');
  check(engine, (await badgeText(page)) === '7 วัน: 11 เซ็ต · ล่าสุดวันนี้', `${label}: chest region badge`, await badgeText(page));
  await layoutChecks(engine, page, `${label} chest region`);

  await openSub(page, 'pec:clavicular');
  check(engine, (await badgeText(page)) === '7 วัน: 3 เซ็ต · ล่าสุด 6 วันที่แล้ว', `${label}: clavicular sub-muscle badge`, await badgeText(page));
  await openSub(page, 'pec:sternocostal');
  check(engine, (await badgeText(page)) === '7 วัน: 8 เซ็ต · ล่าสุดวันนี้', `${label}: sternocostal sub-muscle badge`, await badgeText(page));
  const pecSelection = (await heat(page)).render.meshes.filter((m) => m.id === 'musculus-pectoralis-major');
  check(engine, pecSelection.length > 0 && pecSelection.every((m) => m.name.includes('sternocostalis') ? m.selection === 255 && m.tier === 2 : m.selection < 180), `${label}: selected sub-muscle is marked and retains its tier`, pecSelection);

  const ghostPixels = await page.evaluate(() => {
    const out = [];
    for (const id of ['musculus-rectus-abdominis', 'musculus-latissimus-dorsi', 'musculus-biceps-brachii']) {
      // The upper left rectus sample lies at the overlapping lower edge of the pectoral.
      for (const side of (id === 'musculus-rectus-abdominis' ? ['r'] : ['l', 'r'])) {
        const p = __anatomyDebug.screenPoint(id, side);
        if (!p) { out.push({ id, side, missing: true }); continue; }
        const hit = __anatomyDebug.pick(p.x, p.y);
        const m = __anatomyDebug.heatmap().render.meshes.find((x) => x.name === hit?.node);
        out.push({ id, side, rgba: __anatomyDebug.pixelAt(p.x, p.y), tier: m?.tier, ghost: m?.ghost });
      }
    }
    return out;
  });
  check(engine, ghostPixels.length === 5 && ghostPixels.every((p) => {
    if (p.missing || !p.ghost || p.rgba[3] < 190) return false;
    const [r, g, b] = p.rgba;
    if (p.tier === 1) return b > r + 40;
    if (p.tier === 2) return r > b + 60 && g > b + 30;
    return p.tier === 3 && r > b + 60;
  }), `${label}: ghosted muscles retain readable tier colors`, ghostPixels);

  await openChip(page, 'back');
  check(engine, (await badgeText(page)) === '7 วัน: 25 เซ็ต · ล่าสุด 2 วันที่แล้ว', `${label}: back region badge counts compound sets once`, await badgeText(page));
  await openSub(page, 'lats:thoracic');
  check(engine, (await badgeText(page)) === '7 วัน: 13 เซ็ต · ล่าสุด 2 วันที่แล้ว', `${label}: latissimus badge`, await badgeText(page));

  await openChip(page, 'legs-and-glutes');
  await openSub(page, 'gastroc');
  check(engine, (await badgeText(page)) === 'ยังไม่ฝึกใน 7 วัน · ล่าสุด 7 วันที่แล้ว', `${label}: older training badge`, await badgeText(page));
  await openSub(page, 'ta');
  check(engine, (await badgeText(page)) === 'ยังไม่ฝึกใน 7 วัน', `${label}: untrained muscle badge`, await badgeText(page));

  await openChip(page, 'shoulders');
  check(engine, (await badgeText(page)) === '7 วัน: 12 เซ็ต · ล่าสุดวันนี้', `${label}: shoulders region badge`, await badgeText(page));
  await layoutChecks(engine, page, `${label} shoulders region`);

  await openSub(page, 'delt:anterior');
  const selected = await page.evaluate(() => __anatomyDebug.heatmap().render.meshes.filter((m) => m.id === 'musculus-deltoideus'));
  check(engine, selected.some((m) => m.tier === 1) && selected.some((m) => m.tier === 2), `${label}: selected deltoid retains tier colors`, selected);

  await page.click('#an-card .an3-excard >> nth=0');
  await page.waitForSelector('#an-detail', { state: 'visible', timeout: 5000 });
  await settle(page);
  await layoutChecks(engine, page, `${label} exercise detail`);
  check(engine, (await badgeText(page)) === '7 วัน: 3 เซ็ต · ล่าสุดวันนี้', `${label}: badge remains in exercise detail`, await badgeText(page));

  await reset(page);
  // Tap the rectus abdominis directly on the model.
  let pt = null;
  for (let i = 0; i < 10; i++) {
    await settle(page);
    pt = await page.evaluate(() => __anatomyDebug.screenPoint('musculus-rectus-abdominis', 'l') || __anatomyDebug.screenPoint('musculus-rectus-abdominis', 'r'));
    await sleep(200);
    const again = await page.evaluate(() => __anatomyDebug.screenPoint('musculus-rectus-abdominis', 'l') || __anatomyDebug.screenPoint('musculus-rectus-abdominis', 'r'));
    if (pt && again && Math.hypot(pt.x - again.x, pt.y - again.y) < 0.8) break;
  }
  if (pt) {
    await page.touchscreen.tap(pt.x, pt.y);
    await page.waitForSelector('#an-card', { state: 'visible', timeout: 5000 }).catch(() => {});
    await settle(page);
  }
  check(engine, !!pt && (await page.evaluate(() => __anatomyDebug.selected()?.id)) === 'musculus-rectus-abdominis' && (await badgeText(page)) === '7 วัน: 3 เซ็ต · ล่าสุด 1 วันที่แล้ว', `${label}: tapping a muscle shows its badge`, { pt, badge: await badgeText(page), selected: await page.evaluate(() => __anatomyDebug.selected()) });
  await layoutChecks(engine, page, `${label} tapped muscle`);

  if (shots) {
    await openChip(page, 'chest');
    await page.waitForFunction(() => [...document.querySelectorAll('#an-card .an3-excard img')].slice(0, 3).every((i) => i.complete), null, { timeout: 15000 }).catch(() => {});
    await openSub(page, 'pec:sternocostal');
    await page.waitForFunction(() => [...document.querySelectorAll('#an-card .an3-excard img')].slice(0, 3).every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 15000 }).catch(() => {});
    await settle(page);
    await layoutChecks(engine, page, `${label} screenshot sheet`);
    await shot(s, 'shot-402-heatmap-sheet');
  }

  // Live refresh from another tab, without writing from this page.
  await page.evaluate(() => {
    window.dispatchEvent(new StorageEvent('storage', { key: 'pnote_local_data' }));
  });

  await finish(engine, s, label);
}

async function extraCases(browser, engine) {
  const cases = [
    { label: 'missing data', data: null },
    { label: 'empty data', data: { version: 9, notes: [], calorie: { muscleTree: {} } } },
    { label: 'corrupt JSON', raw: '{not valid json' },
    { label: 'corrupt tree', raw: JSON.stringify({ calorie: { muscleTree: { nodes: 'bad', sets: { 'r-abs|2026-12-27': { v: { toString: 1 }, at: 1 } } } } }) },
  ];
  for (const c of cases) {
    const s = await openPage(browser, engine, c);
    await toggle(s.page);
    const h = await heat(s.page);
    const colored = h.render.meshes.filter((m) => m.tier !== null && m.tier !== 0);
    check(engine, h.render.active && colored.length === 0, `${c.label}: heatmap is neutral`, colored.slice(0, 3));
    await openChip(s.page, 'chest');
    check(engine, (await badgeText(s.page)) === 'ยังไม่ฝึกใน 7 วัน', `${c.label}: neutral badge`, await badgeText(s.page));
    await toggle(s.page);
    check(engine, !(await heat(s.page)).render.active, `${c.label}: heatmap turns off`);
    await finish(engine, s, c.label);
  }

  // Account isolation: a secondary account must not see the shared account's data.
  const other = { version: 9, notes: [], calorie: { muscleTree: { sets: { [`r-biceps|${TODAY}`]: { v: '2*10x10', at: Date.parse(PINNED) } } } } };
  {
    const s = await openPage(browser, engine, {
      space: 'sp-u-testuser402',
      data: other,
      extra: { pnote_local_data: JSON.stringify(seeded()) },
    });
    await toggle(s.page);
    const h = await heat(s.page);
    const active = h.meshes.filter((m) => m.sets > 0);
    check(engine, active.length > 0 && active.every((m) => m.regions.includes('biceps') && m.sets === 2), 'secondary account reads only its own scoped data', active.slice(0, 4));
    await openChip(s.page, 'chest');
    check(engine, (await badgeText(s.page)) === 'ยังไม่ฝึกใน 7 วัน', 'secondary account chest badge excludes shared data', await badgeText(s.page));
    await finish(engine, s, 'secondary account');
  }
  {
    const s = await openPage(browser, engine, {
      space: 'sp-u-emptyuser402',
      data: null,
      extra: { pnote_local_data: JSON.stringify(seeded()) },
    });
    await toggle(s.page);
    const h = await heat(s.page);
    check(engine, h.meshes.every((m) => m.sets === 0), 'empty secondary account does not fall back to shared data');
    await finish(engine, s, 'empty secondary account');
  }
  {
    const s = await openPage(browser, engine, { space: 'sp-pnote-shared' });
    await toggle(s.page);
    check(engine, (await heat(s.page)).meshes.some((m) => m.sets === 14), 'explicit shared account reads unprefixed data');
    await finish(engine, s, 'shared account');
  }

  // Whole-muscle deep link and bone selection.
  {
    const s = await openPage(browser, engine, { hash: '#musculus-biceps-brachii' });
    check(engine, (await badgeText(s.page)) === '7 วัน: 8 เซ็ต · ล่าสุด 2 วันที่แล้ว', 'muscle deep link shows training badge', await badgeText(s.page));
    await finish(engine, s, 'muscle deep link');
  }
  {
    const boneId = (() => {
      for (const f of fs.readdirSync(path.join(FRONTEND, 'data/anatomy'))) {
        if (!f.endsWith('.json')) continue;
        const d = JSON.parse(fs.readFileSync(path.join(FRONTEND, 'data/anatomy', f), 'utf8'));
        const list = Array.isArray(d) ? d : (d.entries || d.items || d.bones || []);
        if (Array.isArray(list)) {
          const b = list.find((x) => x?.kind === 'bone' && x.id);
          if (b) return b.id;
        }
      }
      return null;
    })();
    const s = await openPage(browser, engine, {});
    await toggle(s.page);
    await s.page.click('.an3-layer[data-layer="shell"]');
    await s.page.click('.an3-layer[data-layer="deep"]');
    await settle(s.page);
    // Hide muscles by isolating is not possible; pick a visible bone directly.
    let picked = await s.page.evaluate(() => {
      for (let y = 150; y < innerHeight - 100; y += 12) {
        for (let x = 70; x < innerWidth - 20; x += 12) {
          const h = __anatomyDebug.pick(x, y);
          if (h?.key.startsWith('bone:')) return { x, y, key: h.key };
        }
      }
      return null;
    });
    if (picked) {
      await s.page.touchscreen.tap(picked.x, picked.y);
      await settle(s.page);
    } else if (boneId) {
      await s.page.evaluate((id) => { location.hash = `#${id}`; }, boneId);
      await settle(s.page);
    }
    const boneOpen = await s.page.evaluate(() => {
      const sel = __anatomyDebug.selected();
      return { open: !document.getElementById('an-card').hidden, sel };
    });
    check(engine, boneOpen.open && (await badgeText(s.page)) === null, 'bone selection hides training badge', boneOpen);
    await finish(engine, s, 'bone');
  }

  // Shared calculation remains consistent with the existing volume view.
  {
    const { groupVolumes, regionVolumes, summarizeRegions } = await import('../frontend/js/muscle-volume.js');
    const tree = seeded().calorie.muscleTree;
    const g = groupVolumes(tree, TODAY);
    const r = regionVolumes(tree, TODAY);
    const chest = g.groups.find((x) => x.id === 'bg-chest');
    check(engine, chest.sets === summarizeRegions(r, ['chest-upper', 'chest-lower', 'serratus']).sets, 'regional volume matches existing chest group volume');
    const total = r.entries.filter((e) => e.recent).reduce((a, e) => a + e.count, 0);
    check(engine, total === g.totalSets, `regional total matches existing volume view (${total} / ${g.totalSets})`);
    const boundary = [0, 1, 5, 6, 12, 13].map(tierOf);
    check(engine, JSON.stringify(boundary) === JSON.stringify([0, 1, 1, 2, 2, 3]), 'tier boundaries', boundary);
  }
}

function browserManager(engine) {
  const type = engine === 'chromium' ? chromium : webkit;
  let browser = null;
  let opened = 0;

  async function shutdown() {
    for (const s of [...liveSessions]) await closeSession(s);
    const b = browser;
    browser = null;
    opened = 0;
    if (!b) return;
    b.intentionalClose = true;
    for (const c of b.contexts()) await c.close().catch(() => {});
    await b.close().catch((err) => console.error(`WARN [${engine}] closing browser: ${err.message}`));
  }

  async function ensure() {
    if (browser?.isConnected()) return browser;
    if (browser) await shutdown();
    let lastError;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const b = await type.launch(engine === 'chromium' ? { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } : {});
        browser = b;
        opened = 0;
        b.on('disconnected', () => {
          if (!b.intentionalClose) console.error(`WARN [${engine}] browser disconnected unexpectedly`);
        });
        return b;
      } catch (err) {
        lastError = err;
        console.error(`WARN [${engine}] browser launch failed (${attempt + 1}/2): ${err.message}`);
      }
    }
    throw lastError;
  }

  return {
    async newContext(opts) {
      // Recycle browsers periodically to release accumulated WebGL resources.
      if (opened >= 3) await shutdown();
      const b = await ensure();
      opened++;
      return b.newContext(opts);
    },
    shutdown,
    disconnected: () => !!browser && !browser.isConnected(),
  };
}

async function runEngine(engine) {
  const browser = browserManager(engine);
  const r = results.engines[engine] ||= { pass: 0, fail: 0, failures: [], metrics: {} };

  async function runCase(label, fn) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const before = { pass: r.pass, fail: r.fail, failures: [...r.failures] };
      try {
        await fn();
        for (const s of [...liveSessions]) await closeSession(s);
        return;
      } catch (err) {
        const crashed = isBrowserCrash(err) || browser.disconnected() || [...liveSessions].some((s) => s.crashed);
        if (!crashed || attempt === 1) {
          for (const s of liveSessions) {
            if (s.log.errors.length) check(engine, false, `${label}: console errors before interruption`, s.log.errors);
          }
          check(engine, false, `${label} crashed: ${err.stack || err}`);
          await browser.shutdown();
          return;
        }

        console.error(`WARN [${engine}] ${label}: browser or page closed; relaunching and retrying once. ${err.message}`);
        const previousFailures = r.failures.slice(before.failures.length);
        const appErrors = [...liveSessions].flatMap((s) => [
          ...s.log.errors,
          ...s.log.writes.map((w) => `network write: ${w}`),
          ...s.log.cross.map((w) => `cross-origin request: ${w}`),
        ]);
        await browser.shutdown();

        // Replace the interrupted attempt's counts with the retry's results,
        // while retaining any application errors already observed.
        failed -= r.fail - before.fail;
        r.pass = before.pass;
        r.fail = before.fail;
        r.failures = before.failures;
        if (appErrors.length) check(engine, false, `${label}: application errors before browser crash`, appErrors);
        for (const f of previousFailures) {
          // Keep assertion failures visible in the log; the retry reruns the assertions.
          console.error(`WARN [${engine}] ${label}: interrupted attempt had failed: ${f}`);
        }
      }
    }
  }

  try {
    for (const vp of [{ width: 390, height: 844 }, { width: 430, height: 932 }]) {
      for (const colorScheme of ['light', 'dark']) {
        await browser.shutdown();
        await runCase(`${vp.width}x${vp.height} ${colorScheme}`, () => mainCase(browser, engine, { ...vp, colorScheme }));
        await browser.shutdown();
      }
    }
    await runCase('extra cases', () => extraCases(browser, engine));
  } finally {
    await browser.shutdown();
  }
}

for (const e of ENGINES) {
  try {
    await runEngine(e);
  } catch (err) {
    check(e, false, `engine crashed: ${err.stack || err}`);
  }
}
server.close();
fs.writeFileSync(path.join(OUT, 'test-results.json'), JSON.stringify(results, null, 2));
for (const [e, r] of Object.entries(results.engines)) console.log(`${e}: ${r.pass} passed, ${r.fail} failed`);
process.exit(failed ? 1 : 0);
