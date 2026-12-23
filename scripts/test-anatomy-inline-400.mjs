#!/usr/bin/env node
/**
 * Build 400 — anatomy.html inline sub-muscle strip, visual exercise cards, inline detail.
 *
 *   node scripts/test-anatomy-inline-400.mjs
 *   ENGINES=chromium node scripts/test-anatomy-inline-400.mjs
 *
 * Serves frontend/ with the production CSP for /anatomy.html from firebase.json.
 * Screenshots → .tmp-artifacts/anatomy-inline/
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = path.join(ROOT, 'frontend');
const OUT = path.join(ROOT, '.tmp-artifacts/anatomy-inline');
const ENGINES = (process.env.ENGINES || 'chromium,webkit').split(',').map((s) => s.trim()).filter(Boolean);
fs.mkdirSync(OUT, { recursive: true });

const PEC = 'musculus-pectoralis-major';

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

async function tapPec(page, touch) {
  const tapPt = await page.evaluate((id) => __anatomyDebug.screenPoint(id, 'l'), PEC);
  if (!tapPt) throw new Error('no pec screen point');
  await touch.tap(tapPt.x, tapPt.y);
  await page.waitForSelector('#an-card', { state: 'visible', timeout: 4000 });
  await page.waitForSelector('#an-strip .an3-sub', { state: 'visible', timeout: 4000 });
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
  check(engine, r.tools.filter((t) => t.faceH > 0).every((t) => t.faceH <= 34), `${label}: compact pills stay low-profile`, r.tools);
}

async function shot(page, log, name) {
  log.inShot = true;
  await page.screenshot({ path: path.join(OUT, `${name}.png`), caret: 'initial' });
  await sleep(150);
  log.inShot = false;
}

async function runEngine(engine) {
  const type = engine === 'chromium' ? chromium : webkit;
  const browser = await type.launch(engine === 'chromium' ? { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } : {});
  try {
    const { ctx, page, log, cdp } = await openPage(browser, engine, { width: 390, height: 844, colorScheme: 'light' });
    await waitReady(page);
    const touch = makeTouch(engine, page, cdp);
    await tapPec(page, touch);
    const strip = await page.evaluate(() => [...document.querySelectorAll('#an-strip .an3-sub')].map((b) => b.textContent.trim()));
    check(engine, ['Pectoralis major (Clavicular)', '(Sternocostal)', '(Abdominal)'].every((l) => strip.includes(l)), `pec strip has clavicular/sternocostal/abdominal (${strip.join(' · ')})`);
    check(engine, await page.isVisible('#an-tools'), 'compact toolbar present');

    await page.click('#an-strip .an3-sub >> text=Pectoralis major (Clavicular)');
    await waitCardsReady(page);
    const upper = await page.evaluate(() => [...document.querySelectorAll('#an-card .an3-excard')].map((c) => c.dataset.ex));
    await page.click('#an-strip .an3-sub >> text=(Abdominal)');
    await waitCardsReady(page);
    const lower = await page.evaluate(() => [...document.querySelectorAll('#an-card .an3-excard')].map((c) => ({
      id: c.dataset.ex,
      img: (() => { const i = c.querySelector('img'); return i ? { w: i.naturalWidth, src: i.src } : null; })(),
      svg: !!c.querySelector('svg'),
    })));
    const shown = lower.filter((c, i) => i < 3);
    check(engine, shown.length >= 1 && shown.every((c) => (c.img && c.img.w > 0) || c.svg), `exercise cards have photos or svg fallback (${shown.length})`);
    check(engine, upper.join() !== lower.map((c) => c.id).join(), `switching Clavicular → Abdominal updates cards (${upper[0]} → ${lower[0]?.id})`);
    await shot(page, log, 'shot-390-strip-cards');

    const academicClosed = await page.evaluate(() => {
      const d = document.querySelector('#an-card details.an3-more');
      return { open: d?.open, label: d?.querySelector('summary')?.textContent || '', originVisible: /จุดเกาะต้น/.test(d?.innerText || '') && d?.open };
    });
    check(engine, academicClosed.open === false && /รายละเอียดวิชาการ/.test(academicClosed.label), 'academic details hidden by default');

    await page.click('#an-card .an3-excard >> nth=0');
    await page.waitForSelector('#an-detail', { state: 'visible', timeout: 4000 });
    await waitFor(page, () => {
      const img = document.querySelector('#an-detail img.xp-frame-0, #an-detail img');
      if (img) return img.complete && img.naturalWidth > 0 && Number(getComputedStyle(img).opacity) > 0.9;
      return !!document.querySelector('#an-detail svg');
    }, null, 20000);
    const afterTap = await page.evaluate(() => ({
      path: location.pathname,
      href: location.href,
      detail: !!document.getElementById('an-detail'),
      name: document.querySelector('.an3-detail-name')?.textContent || '',
      academic: document.querySelector('#an-card details.an3-more')?.open,
    }));
    check(engine, afterTap.path.endsWith('/anatomy.html') && afterTap.detail, `tap card opens inline detail and URL stays anatomy.html (${afterTap.path})`);
    check(engine, afterTap.academic === false, 'inline detail keeps academic collapsed');
    await page.evaluate(() => {
      document.querySelector('#an-card details.an3-more')?.scrollIntoView({ block: 'end', inline: 'nearest' });
    });
    await shot(page, log, 'shot-390-detail');

    const firstName = afterTap.name;
    await page.click('#an-ex-next');
    const nextName = await page.textContent('.an3-detail-name');
    check(engine, nextName && nextName !== firstName, `next changes exercise (${firstName} → ${nextName})`);
    await page.click('#an-ex-prev');
    const prevName = await page.textContent('.an3-detail-name');
    check(engine, prevName === firstName, `prev returns to ${firstName}`);

    await page.click('#an-card details.an3-more > summary');
    const opened = await page.evaluate(() => {
      const d = document.querySelector('#an-card details.an3-more');
      return { open: d.open, text: d.textContent };
    });
    check(engine, opened.open && /จุดเกาะต้น/.test(opened.text), 'academic details expand on tap');

    await layoutChecks(engine, page, '390x844 light detail');
    check(engine, (await page.evaluate(() => window.__w)).length === 0, 'zero storage writes');
    check(engine, log.cross.length === 0, 'no unexpected cross-origin requests', log.cross.slice(0, 5));
    check(engine, log.errors.length === 0, 'no console errors', log.errors.slice(0, 5));
    await ctx.close();

    // dark 390 screenshots + layout
    const dark = await openPage(browser, engine, { width: 390, height: 844, colorScheme: 'dark' });
    await waitReady(dark.page);
    const darkTouch = makeTouch(engine, dark.page, dark.cdp);
    await tapPec(dark.page, darkTouch);
    await dark.page.click('#an-strip .an3-sub >> text=Pectoralis major (Clavicular)');
    await waitCardsReady(dark.page);
    await shot(dark.page, dark.log, 'shot-390-strip-cards-dark');
    await dark.page.click('#an-card .an3-excard >> nth=0');
    await dark.page.waitForSelector('#an-detail', { state: 'visible', timeout: 4000 });
    await waitFor(dark.page, () => {
      const img = document.querySelector('#an-detail img.xp-frame-0, #an-detail img');
      if (img) return img.complete && img.naturalWidth > 0 && Number(getComputedStyle(img).opacity) > 0.9;
      return !!document.querySelector('#an-detail svg');
    }, null, 20000);
    await dark.page.evaluate(() => {
      document.querySelector('#an-card details.an3-more')?.scrollIntoView({ block: 'end', inline: 'nearest' });
    });
    await shot(dark.page, dark.log, 'shot-390-detail-dark');
    await layoutChecks(engine, dark.page, '390x844 dark detail');
    await dark.ctx.close();

    for (const scheme of ['light', 'dark']) {
      const big = await openPage(browser, engine, { width: 430, height: 932, colorScheme: scheme });
      await waitReady(big.page);
      const t = makeTouch(engine, big.page, big.cdp);
      await tapPec(big.page, t);
      await waitCardsReady(big.page);
      await layoutChecks(engine, big.page, `430x932 ${scheme} cards`);
      await big.ctx.close();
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
console.log(failed ? `\n${failed} failure(s) (${totals.pass} passed)` : `\nok: anatomy inline 400 (${totals.pass} passed)`);
process.exit(failed ? 1 : 0);
