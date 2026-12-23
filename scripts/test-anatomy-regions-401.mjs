#!/usr/bin/env node
/**
 * Build 401 — region chips open anatomical sub-muscle strips + 3D focus.
 *
 *   node scripts/test-anatomy-regions-401.mjs
 *   ENGINES=chromium node scripts/test-anatomy-regions-401.mjs
 *
 * Serves frontend/ with the production CSP for /anatomy.html from firebase.json.
 * Screenshots → .tmp-artifacts/anatomy-401/
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = path.join(ROOT, 'frontend');
const OUT = path.join(ROOT, '.tmp-artifacts/anatomy-401');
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

async function settle(page, ms = 5000) {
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

async function waitFor(page, fn, arg, timeout = 30000) {
  const t0 = Date.now();
  for (;;) {
    const v = await page.evaluate(fn, arg).catch(() => false);
    if (v) return v;
    if (Date.now() - t0 > timeout) throw new Error(`waitFor timeout: ${fn}`);
    await sleep(100);
  }
}

async function openPage(browser, engine, { width = 390, height = 844, colorScheme = 'dark' } = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    colorScheme,
  });
  await ctx.addInitScript(INIT);
  if (engine === 'webkit') await ctx.addInitScript(WEBKIT_PTR_SHIM);
  const page = await ctx.newPage();
  const log = { errors: [], cross: [], writes: [] };
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    if (log.inShot && /Refused to apply a stylesheet/.test(m.text())) return;
    log.errors.push(m.text());
  });
  page.on('pageerror', (e) => log.errors.push(`pageerror: ${e.message}`));
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (!['data:', 'blob:'].includes(u.protocol) && u.origin !== ORIGIN) {
      const imgCdn = u.hostname === 'cdn.jsdelivr.net' && r.resourceType() === 'image';
      if (!imgCdn) log.cross.push(r.url());
    }
  });
  await page.goto(`${ORIGIN}/anatomy.html`, { waitUntil: 'domcontentloaded' });
  const cdp = engine === 'chromium' ? await ctx.newCDPSession(page) : null;
  return { ctx, page, log, cdp };
}

async function waitReady(page) {
  await waitFor(page, () => window.__anatomyDebug?.ready?.(), null, 120000);
  await settle(page);
}

async function waitCardsReady(page) {
  await waitFor(page, () => {
    const cards = [...document.querySelectorAll('#an-card .an3-excard')];
    if (!cards.length) return false;
    const sample = cards.slice(0, 3);
    return sample.every((c) => {
      const img = c.querySelector('img');
      if (img) return img.complete && img.naturalWidth > 0;
      return !!c.querySelector('svg');
    });
  }, null, 25000);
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
    for (const el of document.querySelectorAll('button, a[href], summary, [role="button"], [role="tab"]')) {
      if (!vis(el)) continue;
      const b = el.getBoundingClientRect();
      if (b.width < 44 - 0.5 || b.height < 44 - 0.5) tiny.push(`${el.tagName}#${el.id}.${el.className} ${Math.round(b.width)}x${Math.round(b.height)}`);
    }
    const tools = [...document.querySelectorAll('#an-tools .an3-layer, #an-tools .an3-tool')].filter(vis).map((el) => {
      const b = el.getBoundingClientRect();
      const face = el.querySelector('.an3-face')?.getBoundingClientRect();
      return { id: el.dataset.layer || el.dataset.act, w: b.width, h: b.height, faceH: face?.height || 0 };
    });
    return { overflow: document.documentElement.scrollWidth - innerWidth, small, tiny, tools };
  });
  check(engine, r.overflow <= 0, `${label}: no horizontal overflow (${r.overflow})`);
  check(engine, r.small.length === 0, `${label}: all text ≥12px`, r.small.slice(0, 6));
  check(engine, r.tiny.length === 0, `${label}: all targets ≥44px`, r.tiny.slice(0, 6));
  check(engine, r.tools.length >= 3 && r.tools.every((t) => t.w >= 43.5 && t.h >= 43.5), `${label}: compact toolbar hit area ≥44`, r.tools);
}

async function shot(page, log, name) {
  log.inShot = true;
  await page.screenshot({ path: path.join(OUT, `${name}.png`), caret: 'initial' });
  await sleep(150);
  log.inShot = false;
}

const CHIPS = [
  { region: 'shoulders', chip: 'ไหล่', expect: /Deltoid/ },
  { region: 'back', chip: 'หลัง', expect: /Latissimus|Trapezius/ },
  { region: 'core', chip: 'แกนกลาง', expect: /Rectus abdominis/ },
  { region: 'chest', chip: 'อก', expect: /Pectoralis/ },
  { region: 'arms', chip: 'แขน', expect: /Biceps|Triceps/ },
  { region: 'legs-and-glutes', chip: 'ขา', expect: /Gluteus|Rectus femoris|Gastrocnemius/ },
];

async function openChip(page, region) {
  await page.click(`.an3-chip[data-region="${region}"]`);
  await page.waitForSelector('#an-card', { state: 'visible', timeout: 8000 });
  await page.waitForSelector('#an-strip .an3-sub', { state: 'visible', timeout: 8000 });
  await waitCardsReady(page);
  await settle(page);
}

async function runEngine(engine) {
  const type = engine === 'chromium' ? chromium : webkit;
  const browser = await type.launch(engine === 'chromium' ? { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } : {});
  try {
    const { ctx, page, log, cdp } = await openPage(browser, engine, { width: 390, height: 844, colorScheme: 'light' });
    await waitReady(page);
    const touch = makeTouch(engine, page, cdp);

    for (const c of CHIPS) {
      await openChip(page, c.region);
      const labels = await page.evaluate(() => [...document.querySelectorAll('#an-strip .an3-sub')].map((b) => b.textContent.trim()));
      const on = await page.evaluate(() => document.querySelector('#an-strip .an3-sub[aria-selected="true"]')?.textContent.trim());
      check(engine, labels[0] === 'ทั้งหมด' && on === 'ทั้งหมด' && c.expect.test(labels.join(' · ')), `${c.chip} strip has anatomical pills (${labels.slice(0, 5).join(' · ')})`);
      const cards = await page.locator('#an-card .an3-excard').count();
      check(engine, cards >= 1, `${c.chip} shows photo exercise cards (${cards})`);
    }

    await openChip(page, 'shoulders');
    await shot(page, log, 'shot-401-shoulders');
    const before = await page.evaluate(() => ({ hi: __an3.highlight(), cam: __an3.camera(), side: __an3.side() }));
    await page.click('#an-strip .an3-sub >> text=Deltoid (Anterior)');
    await waitCardsReady(page);
    await settle(page);
    const afterAnt = await page.evaluate(() => ({ hi: __an3.highlight(), sel: __an3.selected(), cards: [...document.querySelectorAll('#an-card .an3-excard')].map((x) => x.dataset.ex) }));
    check(engine, afterAnt.sel?.id === 'musculus-deltoideus' && (afterAnt.hi?.part || '').includes('Clavicular'), `Deltoid (Anterior) highlights clavicular part (${afterAnt.hi?.part})`);
    await page.click('#an-strip .an3-sub >> text=(Posterior)');
    await waitCardsReady(page);
    await settle(page);
    const afterPost = await page.evaluate(() => ({ side: __an3.side(), cam: __an3.camera(), sel: __an3.selected(), cards: [...document.querySelectorAll('#an-card .an3-excard')].map((x) => x.dataset.ex) }));
    check(engine, afterPost.side === 'back' || Math.cos(afterPost.cam.azimuth) < 0, `Deltoid (Posterior) faces back (side=${afterPost.side}, az=${afterPost.cam.azimuth?.toFixed(3)})`);
    check(engine, afterAnt.cards.join() !== afterPost.cards.join(), `switching Deltoid pills updates cards (${afterAnt.cards[0]} → ${afterPost.cards[0]})`);
    void before;

    await page.click('#an-strip .an3-sub >> text=Supraspinatus');
    await waitFor(page, () => __anatomyDebug.selected()?.id === 'musculus-supraspinatus', null, 20000);
    await settle(page);
    const supra = await page.evaluate(() => {
      const layers = Object.fromEntries(__anatomyDebug.layers().map((l) => [l.key, l.visible]));
      const pt = __anatomyDebug.screenPoint('musculus-supraspinatus', 'l');
      return { layers, sel: __anatomyDebug.selected(), pt, ghost: __anatomyDebug.ui().ghost };
    });
    check(engine, supra.sel?.id === 'musculus-supraspinatus' && (supra.layers.deep || supra.ghost.length > 0 || !!supra.pt), `Supraspinatus becomes visible/selectable (${JSON.stringify(supra.layers)})`);

    await openChip(page, 'back');
    await shot(page, log, 'shot-401-back');
    await page.click('#an-strip .an3-sub >> text=Rhomboid major');
    await waitFor(page, () => __anatomyDebug.selected()?.id === 'musculus-rhomboideus-major', null, 20000);
    await settle(page);
    const rh = await page.evaluate(() => ({ side: __an3.side(), cam: __an3.camera() }));
    check(engine, rh.side === 'back' || Math.cos(rh.cam.azimuth) < 0, `Rhomboid major faces back (side=${rh.side})`);

    await openChip(page, 'core');
    await shot(page, log, 'shot-401-core');
    await page.click('#an-strip .an3-sub >> text=Rectus abdominis (Upper)');
    await waitCardsReady(page);
    await settle(page);
    const ra = await page.evaluate(() => {
      const sel = __anatomyDebug.selected();
      const pt = __anatomyDebug.screenPoint('musculus-rectus-abdominis', 'l') || __anatomyDebug.screenPoint('musculus-rectus-abdominis', 'r');
      const layers = Object.fromEntries(__anatomyDebug.layers().map((l) => [l.key, l.visible]));
      return { sel, pt, layers };
    });
    check(engine, ra.sel?.id === 'musculus-rectus-abdominis', `Rectus abdominis selectable on surface view (${ra.sel?.id})`);
    check(engine, !!ra.pt, `Rectus abdominis has a tappable surface point (${JSON.stringify(ra.pt)})`);
    await page.click('#an-card-close');
    await settle(page);
    let pickPt = null;
    for (let i = 0; i < 20; i++) {
      pickPt = await page.evaluate(() => __anatomyDebug.screenPoint('musculus-rectus-abdominis', 'l') || __anatomyDebug.screenPoint('musculus-rectus-abdominis', 'r'));
      await settle(page, 1200);
      const again = await page.evaluate(() => __anatomyDebug.screenPoint('musculus-rectus-abdominis', 'l') || __anatomyDebug.screenPoint('musculus-rectus-abdominis', 'r'));
      if (pickPt && again && Math.hypot(pickPt.x - again.x, pickPt.y - again.y) < 0.8) { pickPt = again; break; }
      pickPt = again;
    }
    check(engine, !!pickPt, `Rectus abdominis remains tappable after closing the sheet (${JSON.stringify(pickPt)})`);
    if (pickPt) {
      await touch.tap(pickPt.x, pickPt.y);
      await page.waitForSelector('#an-card', { state: 'visible', timeout: 4000 }).catch(() => {});
      const picked = await page.evaluate(() => __anatomyDebug.selected()?.id);
      check(engine, picked === 'musculus-rectus-abdominis', `mesh pick on abdomen selects Rectus abdominis (${picked})`);
    }

    await openChip(page, 'shoulders');
    await page.click('#an-card .an3-excard >> nth=0');
    await page.waitForSelector('#an-detail', { state: 'visible', timeout: 4000 });
    const detail = await page.evaluate(() => ({ path: location.pathname, detail: !!document.getElementById('an-detail') }));
    check(engine, detail.path.endsWith('/anatomy.html') && detail.detail, `tap card opens inline detail and URL stays anatomy.html (${detail.path})`);

    await page.click('.an3-chip[data-region=""]');
    await settle(page);
    check(engine, await page.isHidden('#an-card'), 'ทั้งหมด closes the sheet');
    check(engine, (await page.evaluate(() => __anatomyDebug.ui().region)) === null, 'ทั้งหมด clears the region');

    await openChip(page, 'shoulders');
    await layoutChecks(engine, page, '390x844 light');
    check(engine, (await page.evaluate(() => window.__w)).length === 0, 'zero storage writes');
    check(engine, log.cross.length === 0, 'no unexpected cross-origin requests', log.cross.slice(0, 5));
    check(engine, log.errors.length === 0, 'no console errors', log.errors.slice(0, 5));
    await ctx.close();

    for (const scheme of ['light', 'dark']) {
      for (const vp of [{ width: 390, height: 844 }, { width: 430, height: 932 }]) {
        if (scheme === 'light' && vp.width === 390) continue;
        const big = await openPage(browser, engine, { ...vp, colorScheme: scheme });
        await waitReady(big.page);
        await openChip(big.page, 'back');
        await layoutChecks(engine, big.page, `${vp.width}x${vp.height} ${scheme}`);
        await big.ctx.close();
      }
    }
  } catch (err) {
    check(engine, false, `run crashed: ${err.stack || err}`);
  } finally {
    await browser.close();
  }
}

for (const e of ENGINES) await runEngine(e);
server.close();
fs.writeFileSync(path.join(OUT, 'test-results.json'), JSON.stringify(results, null, 2));
const totals = Object.values(results.engines).reduce((a, r) => ({ pass: a.pass + r.pass, fail: a.fail + r.fail }), { pass: 0, fail: 0 });
console.log(failed ? `\n${failed} failure(s) (${totals.pass} passed)` : `\nok: anatomy regions 401 (${totals.pass} passed)`);
process.exit(failed ? 1 : 0);
