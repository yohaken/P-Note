/**
 * Build 374 — compact numbers, สะดือ labels, formula notes @ 390×844.
 * Fake remote only. Clock pinned via pin-page-clock (never page.clock).
 * PINNED_ISO 2026-11-30T04:00:00.000Z → 11:00 ICT.
 * Screenshots → .tmp-artifacts/b374-plan/shots/45x-*.png
 *
 *   node scripts/test-redesign-374.mjs
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { pinDateInit, repinPageDate } from './pin-page-clock.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = path.join(ROOT, 'frontend');
const SHOTS = path.join(ROOT, '.tmp-artifacts/b374-plan/shots');
fs.mkdirSync(SHOTS, { recursive: true });

const PINNED_ISO = '2026-11-30T04:00:00.000Z'; // 11:00 ICT
const DATE_KEY = '2026-11-30';
const YDAY = '2026-11-29';

/** Exact overflow allowlist from plan §4 */
const ALLOW_X_SCROLL = [
  '.ctc-chips',
  '.ctc-meals',
  '.calorie-table .cal-meals-fit',
  '.mphoto-chips',
  '#muscle-scroll',
  '.lab-table-scroll', // only if cannot fit — recorded in summary
];

const require = createRequire(path.join(ROOT, 'package.json'));
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = await import(pathToFileURL(
    '/Users/peerapongyohaken/inews_local/node_modules/playwright/index.js',
  ).href));
}

const BUILD = (fs.readFileSync(path.join(FRONTEND, 'note.html'), 'utf8')
  .match(/pnote-build" content="(\d+)"/) || [])[1] || '?';

let failed = 0;
function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error('FAIL:', msg);
  } else {
    console.log('ok:', msg);
  }
}

function isoAt(dateKey, hh, mm = 0) {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, hh - 7, mm, 0)).toISOString();
}

function exampleLocalData({ withManualFat = true } = {}) {
  const days = [];
  const add = (date, extra) => {
    days.push({
      id: `day-${date}`,
      date,
      updatedAt: `${date}T04:00:00.000Z`,
      meals: ['650,42', '520,35', '480,28'],
      mealsAt: [isoAt(date, 8, 10), isoAt(date, 12, 30), isoAt(date, 19, 5)],
      ...extra,
    });
  };
  for (let i = 28; i >= 2; i -= 1) {
    const d = new Date(Date.UTC(2026, 10, 30 - i));
    const key = d.toISOString().slice(0, 10);
    const wiggle = (i % 5) * 0.15;
    const row = {
      weight: 85.2 - (28 - i) * 0.015 + wiggle,
      weightAt: isoAt(key, 7, 20),
      waist: 91.4 + ((i % 4) - 1) * 0.3,
      waistAt: isoAt(key, 7, 22),
      neck: 40.3,
      neckAt: isoAt(key, 7, 23),
      mus: (i % 3 === 0) ? 280 : 0,
    };
    if (withManualFat) row.bodyFat = 22.4 - (28 - i) * 0.02;
    add(key, row);
  }
  add(YDAY, {
    weight: 84.8,
    weightAt: isoAt(YDAY, 7, 15),
    waist: 91.5,
    waistAt: isoAt(YDAY, 7, 16),
    neck: 40.3,
    neckAt: isoAt(YDAY, 7, 17),
    ...(withManualFat ? { bodyFat: 22.1 } : {}),
    meals: ['680,44', '540,36', '500,40'],
    mealsAt: [isoAt(YDAY, 8, 5), isoAt(YDAY, 12, 40), isoAt(YDAY, 19, 20)],
    mus: 350,
  });
  add(DATE_KEY, {
    weight: 84.8,
    weightAt: isoAt(YDAY, 7, 15),
    waist: 92,
    waistAt: isoAt(DATE_KEY, 8, 51),
    neck: 40.3,
    neckAt: '1970-01-01T00:00:00.001Z',
    ...(withManualFat ? { bodyFat: 22.1 } : {}),
    meals: ['450,38', '11280,80'],
    mealsAt: [isoAt(DATE_KEY, 8, 20), isoAt(DATE_KEY, 12, 0)],
    mus: 0,
  });

  return {
    version: 9,
    updatedAt: `${DATE_KEY}T04:00:00.000Z`,
    tags: [],
    notes: [],
    workspaces: [],
    notepads: [],
    homePins: [],
    homePinsAt: '',
    deletions: { notes: {}, notepads: {}, updatedAt: '' },
    calorie: {
      version: 1,
      updatedAt: `${DATE_KEY}T04:00:00.000Z`,
      goalMode: 'fixed',
      fixedKcal: 2000,
      fixedProtG: 170,
      defaultBase: 1800,
      heightCm: 184,
      birthDate: '1990-01-01',
      sex: 'male',
      proteinFactor: 1.8,
      goalWaistCm: 80,
      goalWeightKg: 78,
      // No settings bodyFatPct — so without day.bodyFat, RFM/Navy still computable
      freqMeals: [
        { text: '650,42', label: 'ข้าวไก่', count: 18, lastAt: isoAt(YDAY, 12, 30) },
        { text: '320,28', label: 'โปรตีนเชค', count: 12, lastAt: isoAt(YDAY, 16, 0) },
      ],
      days,
      bodyFatEst: { rfmMult: 1, navyMult: 1, calibrations: [] },
      logbook: {
        v: 1,
        types: {
          enanthate: {
            id: 'enanthate',
            name: 'Test E',
            kind: 'med',
            tpl: 'trte',
            unit: 'mg',
            doseMg: 125,
            everyDays: 3.5,
            vialMg: 250,
            vialMl: 1,
            ampsLeft: 6,
            lowAt: 2,
            updatedAt: `${DATE_KEY}T04:00:00.000Z`,
            sched: { every: 3.5, dose: 125 },
          },
          lab_demo: {
            id: 'lab_demo',
            name: 'ตรวจเลือด',
            kind: 'lab',
            tpl: 'lab',
            updatedAt: `${DATE_KEY}T04:00:00.000Z`,
            lab: {
              trough: 'dayBefore',
              markers: [
                { k: 'tt', label: 'Total T', unit: 'ng/dL', lo: 300, hi: 1000 },
                { k: 'e2', label: 'E2', unit: 'pg/mL', lo: 10, hi: 40 },
                { k: 'hct', label: 'Hct', unit: '%', lo: 38, hi: 50 },
              ],
              linkedMedId: 'enanthate',
              every: 84,
            },
          },
        },
        entries: {
          e1: {
            id: 'e1', typeId: 'enanthate', kind: 'dose',
            at: isoAt(YDAY, 9, 0), doseMg: 125, ampsUsed: 0.5,
            updatedAt: isoAt(YDAY, 9, 0),
          },
          lab1: {
            id: 'lab1', t: 'lab_demo', kind: 'lab', d: '2026-11-15', at: 200,
            v: { tt: 720, e2: 28, hct: 46.5 },
          },
          lab2: {
            id: 'lab2', t: 'lab_demo', kind: 'lab', d: '2026-11-28', at: 210,
            v: { tt: 1234, e2: 28.45, hct: 47.25 },
          },
        },
      },
    },
  };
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
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, base: `http://127.0.0.1:${server.address().port}` });
    });
    server.on('error', reject);
  });
}

async function installSyncHook(context, localData) {
  await context.addInitScript(pinDateInit, { pinnedIso: PINNED_ISO });
  await context.addInitScript((defaults) => {
    const remoteStore = { payload: JSON.parse(JSON.stringify(defaults.localData)) };
    const watchers = [];
    let deliverTimer = null;
    window.__PNOTE_SYNC_TEST__ = {
      skipAuth: true,
      online: true,
      getUser: () => ({ uid: 'sync-test-user', isAnonymous: true }),
      getRemote: () => remoteStore.payload,
      commitRemote: (_id, payload) => {
        remoteStore.payload = JSON.parse(JSON.stringify(payload));
      },
      setRemote: (payload) => {
        remoteStore.payload = JSON.parse(JSON.stringify(payload));
      },
      deliverNow: () => {
        const data = JSON.parse(JSON.stringify(window.__PNOTE_SYNC_TEST__.getRemote()));
        watchers.slice().forEach((fn) => { try { fn(data); } catch { /* */ } });
        return true;
      },
      watchRemoteNotes: (_spaceId, onData) => {
        watchers.push(onData);
        deliverTimer = setTimeout(() => {
          onData(JSON.parse(JSON.stringify(window.__PNOTE_SYNC_TEST__.getRemote())));
        }, 60);
        return () => { if (deliverTimer) clearTimeout(deliverTimer); };
      },
      pushRemoteNotesMerged: async (spaceId, resolveMerged) => {
        const remote = window.__PNOTE_SYNC_TEST__.getRemote(spaceId);
        const decision = resolveMerged(remote);
        if (!decision || decision.write === false) {
          return { written: false, data: decision?.data != null ? decision.data : remote, remote, flushedIds: null };
        }
        const payload = JSON.parse(JSON.stringify(decision.data));
        window.__PNOTE_SYNC_TEST__.commitRemote(spaceId, payload);
        return { written: true, data: payload, remote, flushedIds: null };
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
      localStorage.setItem('pnote_active_build',
        document.querySelector('meta[name="pnote-build"]')?.content || defaults.build);
      sessionStorage.removeItem('pnote_just_locked');
      localStorage.setItem('pnote_local_data', JSON.stringify(defaults.localData));
      localStorage.removeItem('pnote_pending_writes');
      localStorage.removeItem('pnote_cloud_pending');
      localStorage.removeItem('pnote_logbook_shadow');
    } catch { /* */ }
  }, { localData, build: BUILD });
}

async function waitReady(page) {
  await repinPageDate(page, PINNED_ISO);
  await page.waitForFunction(
    () => document.documentElement.dataset.pnoteHydrated === '1' && window.__PNOTE_SYNC_TEST__?.app,
    { timeout: 20000 },
  );
  await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__.app.cloudHydrated(), { timeout: 15000 });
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
  const dest = path.join(SHOTS, name);
  await page.screenshot({ path: dest, fullPage: false });
  console.log('shot:', dest);
}

async function boot(browser, localData, colorScheme = 'light') {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'th-TH',
    colorScheme,
    timezoneId: 'Asia/Bangkok',
  });
  await installSyncHook(context, localData);
  const page = await context.newPage();
  return { context, page };
}

function composePair(beforePath, afterPath, outPath) {
  try {
    spawnSync('magick', [beforePath, afterPath, '+append', outPath], { stdio: 'ignore' });
    if (fs.existsSync(outPath)) { console.log('shot:', outPath); return true; }
  } catch { /* */ }
  try {
    spawnSync('convert', [beforePath, afterPath, '+append', outPath], { stdio: 'ignore' });
    if (fs.existsSync(outPath)) { console.log('shot:', outPath); return true; }
  } catch { /* */ }
  // Pillow fallback
  const py = `
from PIL import Image
a = Image.open(${JSON.stringify(beforePath)})
b = Image.open(${JSON.stringify(afterPath)})
h = max(a.height, b.height)
out = Image.new('RGB', (a.width + b.width, h), (255, 255, 255))
out.paste(a, (0, 0))
out.paste(b, (a.width, 0))
out.save(${JSON.stringify(outPath)})
print('ok')
`;
  const r = spawnSync('python3', ['-c', py], { encoding: 'utf8' });
  if (r.status === 0 && fs.existsSync(outPath)) {
    console.log('shot:', outPath);
    return true;
  }
  console.log('skip pair:', path.basename(outPath), r.stderr?.slice(0, 120) || '');
  return false;
}

/** Visible chart SVG text must render ≥11px tall (prefer 12). Does not exempt whole SVG. */
async function auditChartSvgText(page, rootsSel) {
  return page.evaluate((sels) => {
    const roots = sels.map((s) => document.querySelector(s)).filter(Boolean);
    const tiny = [];
    const ok = [];
    const decoSkip = '.chs-chart-cross-xlabel-t, .chs-chart-cross-ylabel-t, .chs-chart-empty-text';
    for (const root of roots) {
      root.querySelectorAll('svg.chs-chart-svg text').forEach((el) => {
        if (!(el instanceof SVGElement)) return;
        if (el.closest('[hidden], .chs-chart-cross[hidden]')) return;
        if (el.matches(decoSkip) || el.closest(decoSkip)) {
          // Scrub labels / empty-state copy — list if still under floor when visible
          const rDeco = el.getBoundingClientRect();
          if (rDeco.height >= 1 && rDeco.width >= 1 && rDeco.height < 11 - 0.05) {
            tiny.push({
              tag: el.tagName,
              cls: String(el.getAttribute('class') || '').slice(0, 48),
              h: Math.round(rDeco.height * 10) / 10,
              text: (el.textContent || '').trim().slice(0, 40),
              deco: true,
            });
          }
          return;
        }
        if (!el.getClientRects().length) return;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return;
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) return;
        const text = (el.textContent || '').trim();
        if (!text) return;
        const entry = {
          tag: el.tagName,
          cls: String(el.getAttribute('class') || '').slice(0, 48),
          h: Math.round(r.height * 10) / 10,
          fs: parseFloat(cs.fontSize),
          text: text.slice(0, 40),
        };
        if (r.height < 11 - 0.05) tiny.push(entry);
        else ok.push(entry);
      });
    }
    return { tiny: tiny.slice(0, 20), ok: ok.slice(0, 8), count: ok.length + tiny.length };
  }, rootsSel);
}

async function auditOverflowAndType(page, rootsSel) {
  return page.evaluate(({ rootsSel: sels, allow }) => {
    const roots = sels.map((s) => document.querySelector(s)).filter(Boolean);
    const allowSel = allow.join(', ');
    const tiny = [];
    const overflow = [];
    const ellipsis = [];
    const isAllowed = (el) => el.matches?.(allowSel) || el.closest?.(allowSel);
    const skipChrome = (el) => el.matches?.(
      '.sr-only, .cal-date-picker, [aria-hidden="true"], .legal, .settings-hint, .hormone-disclaimer, .title-version, .chs-bf-site, .cal-th-unit, .cal-body-at, .cal-meal-at, .chs-chart-unit, .chs-foot',
    ) || el.closest?.(
      '.sr-only, .cal-date-picker, [aria-hidden="true"], .legal, .settings-hint, .hormone-disclaimer, .title-version',
    );

    for (const root of roots) {
      root.querySelectorAll('*').forEach((el) => {
        if (!(el instanceof HTMLElement)) return;
        if (skipChrome(el)) return;
        if (el.hidden || el.getClientRects().length === 0) return;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return;
        // Skip screen-reader / clipped-off-screen helpers
        const r0 = el.getBoundingClientRect();
        if (r0.width < 2 || r0.height < 2) return;
        if (cs.position === 'absolute' && (r0.left < -100 || r0.width <= 1)) return;
        const text = (el.childNodes.length === 1 && el.childNodes[0].nodeType === 3)
          ? el.textContent.trim()
          : '';
        const isInput = el.tagName === 'INPUT' || el.tagName === 'TEXTAREA';
        if (!text && !isInput) return;
        const fs = parseFloat(cs.fontSize);
        // legal floor = 11; everything else ≥ 12 (chart SVG text audited separately)
        const legal = el.closest('.legal, .settings-hint, .hormone-disclaimer, .chs-bf-site, .cal-th-unit, .cal-body-at, .cal-meal-at, .chs-chart-unit, .chs-foot, .cal-burn-stack-sub');
        const min = legal ? 11 : 12;
        if (Number.isFinite(fs) && fs < min - 0.05) {
          tiny.push({
            tag: el.tagName,
            cls: String(el.className).slice(0, 48),
            fs,
            text: (text || el.value || el.getAttribute('aria-label') || '').slice(0, 40),
          });
        }
        if (cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) {
          ellipsis.push({ cls: String(el.className).slice(0, 40), text: text.slice(0, 30) });
        }
      });
      root.querySelectorAll('*').forEach((el) => {
        if (!(el instanceof HTMLElement) || el.hidden) return;
        if (el.getClientRects().length === 0) return;
        if (skipChrome(el)) return;
        if (isAllowed(el)) return;
        if (el.closest(allowSel)) return;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') return;
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return;
        const ox = cs.overflowX;
        const pastViewport = r.right > 390.5;
        // scrollWidth: ignore overflow:hidden cells in-viewport (compact + title).
        // Also ignore tiny ≤6px intrinsic overflow on inline/flex labels (subpixel/font metrics).
        const overBy = el.scrollWidth - el.clientWidth;
        const scrolls = overBy > 6
          && (ox === 'auto' || ox === 'scroll' || (ox === 'visible' && overBy > 6) || cs.textOverflow === 'ellipsis');
        if (pastViewport || scrolls) {
          overflow.push({
            tag: el.tagName,
            cls: String(el.className).slice(0, 48),
            sw: el.scrollWidth,
            cw: el.clientWidth,
            ox,
            right: Math.round(r.right * 10) / 10,
          });
        }
      });
      // Text clipped by an overflow:hidden/clip ancestor counts as overflow.
      // Chart SVG text is size-audited via getBoundingClientRect height, not this HTML clip walk.
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let tn;
      while ((tn = walker.nextNode())) {
        const el = tn.parentElement;
        if (!el || !tn.textContent.trim() || el.closest('[hidden]')) continue;
        if (skipChrome(el) || el.closest(allowSel)) continue;
        if (el.closest('svg.chs-chart-svg')) continue;
        if (el.getClientRects().length === 0) continue;
        const range = document.createRange();
        range.selectNodeContents(tn);
        const rr = range.getBoundingClientRect();
        if (rr.width < 1 || rr.height < 1) continue;
        for (let a = el; a && a !== document.body; a = a.parentElement) {
          if (getComputedStyle(a).overflowX === 'visible') continue;
          const ar = a.getBoundingClientRect();
          const by = Math.max(rr.right - ar.right, ar.left - rr.left);
          if (by > 1.5) {
            overflow.push({
              tag: 'CLIP',
              cls: String(el.getAttribute?.('class') || el.className || '').slice(0, 48),
              text: tn.textContent.trim().slice(0, 30),
              by: Math.round(by),
            });
          }
          break;
        }
      }
    }
    return {
      tiny: tiny.slice(0, 15),
      overflow: overflow.slice(0, 15),
      ellipsis: ellipsis.slice(0, 8),
    };
  }, { rootsSel, allow: ALLOW_X_SCROLL });
}

async function clickHormoneSeg(page, seg) {
  const labels = { calendar: 'ปฏิทิน', labs: 'เลือด', stock: 'สต็อก', overview: 'ภาพรวม', meds: 'ยา' };
  const btn = page.locator(`[data-hormone-seg="${seg}"]`).first();
  if (await btn.count()) {
    await btn.click();
  } else {
    await page.locator(`button:has-text("${labels[seg] || seg}")`).first().click();
  }
  await page.waitForTimeout(300);
}

const { server, base } = await startServer();
const browser = await chromium.launch({ headless: true });
/** @type {{ labScrollNeeded?: boolean, labReason?: string }} */
const notes = {};

try {
  assert(BUILD === '375', `build meta is 375 (got ${BUILD})`);

  const localData = exampleLocalData({ withManualFat: true });
  const { context, page } = await boot(browser, localData);
  await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await waitReady(page);
  await page.click('#dock-calorie-log-btn');
  await page.waitForSelector('#calorie-today-card:not([hidden])', { timeout: 8000 });
  await page.waitForTimeout(400);

  // Labels: สะดือ not เอว (except เอวข้าง)
  const labelScan = await page.evaluate(() => {
    const roots = [
      document.getElementById('calorie-today-card'),
      document.getElementById('calorie-view'),
      document.body,
    ].filter(Boolean);
    const hits = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) {
      const t = n.textContent || '';
      if (!t.includes('เอว')) continue;
      if (t.includes('เอวข้าง')) continue;
      if (t.includes('อ้างอิงรอบเอว')) continue; // allowed caveat wording
      const el = n.parentElement;
      if (!el || el.closest('script, style')) continue;
      if (el.hidden || el.closest('[hidden]')) continue;
      hits.push(t.trim().slice(0, 60));
    }
    const waistLabel = document.querySelector('#ctc-tile-waist .ctc-tile-label')?.textContent?.trim();
    return { hits: hits.slice(0, 12), waistLabel };
  });
  assert(labelScan.waistLabel === 'รอบสะดือ', `today tile label รอบสะดือ (got '${labelScan.waistLabel}')`);
  assert(labelScan.hits.length === 0, `no stray เอว labels (got ${JSON.stringify(labelScan.hits)})`);

  // Compact totals / remain — large meal 11280 should force compact somewhere in balance path
  const totalsText = await page.locator('#calorie-totals').innerText().catch(() => '');
  const remainText = await page.locator('#calorie-today-remain-kcal').innerText().catch(() => '');
  const balText = await page.locator('#calorie-today-bal-value, .ctc-bal-value').first().innerText().catch(() => '');
  const compactSurface = `${totalsText}\n${remainText}\n${balText}`;
  // With 11280 meal, balance or remain may show k — also check derived table later
  console.log('totals:', totalsText.replace(/\s+/g, ' ').slice(0, 80));

  // Tap targets ≥ 44
  const sizes = await page.evaluate(() => {
    const rect = (sel) => {
      const el = document.querySelector(sel);
      if (!el || el.hidden) return null;
      const r = el.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height) };
    };
    return {
      settings: rect('#settings-btn'),
      log: rect('#dock-calorie-log-btn'),
      health: rect('#dock-calorie-health-btn'),
      hormone: rect('#dock-calorie-hormone-btn'),
      muscle: rect('#dock-calorie-muscle-btn'),
      waistTile: rect('#ctc-tile-waist'),
      weightTile: rect('#ctc-tile-weight'),
    };
  });
  for (const [k, r] of Object.entries(sizes)) {
    assert(r && r.w >= 44 && r.h >= 44, `44px ${k} (got ${r?.w}×${r?.h})`);
  }

  // Overflow + type on today chrome
  const todayAudit = await auditOverflowAndType(page, [
    '#board-topbar',
    '#calorie-today-card',
    '#calorie-topnav',
    '#calorie-totals',
  ]);
  assert(todayAudit.tiny.length === 0, `no text <12px today (got ${JSON.stringify(todayAudit.tiny)})`);
  assert(todayAudit.overflow.length === 0, `no overflow today (got ${JSON.stringify(todayAudit.overflow)})`);
  assert(todayAudit.ellipsis.length === 0, `no ellipsis clip today (got ${JSON.stringify(todayAudit.ellipsis)})`);

  // Averages must fit (not allowlisted)
  const avgsOverflow = await page.evaluate(() => {
    const el = document.getElementById('calorie-today-avgs');
    if (!el || el.hidden) return { skip: true };
    return {
      skip: false,
      sw: el.scrollWidth,
      cw: el.clientWidth,
      right: el.getBoundingClientRect().right,
    };
  });
  if (!avgsOverflow.skip) {
    assert(
      avgsOverflow.sw <= avgsOverflow.cw + 1 && avgsOverflow.right <= 390.5,
      `.ctc-body-avgs fits (sw=${avgsOverflow.sw} cw=${avgsOverflow.cw} right=${avgsOverflow.right})`,
    );
  }

  await shot(page, '45x-today.png');

  // Dark
  await page.evaluate(() => document.body.classList.remove('light'));
  await page.waitForTimeout(200);
  await shot(page, '45x-today-dark.png');
  await page.evaluate(() => document.body.classList.add('light'));

  // Day table
  const table = page.locator('#calorie-table, .calorie-table').first();
  if (await table.count()) {
    await table.scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
  }
  const tableHead = await page.locator('.calorie-table thead').innerText();
  assert(tableHead.includes('สะดือ'), `table header สะดือ (got '${tableHead.slice(0, 40)}')`);
  assert(!/(^|[^ข])เอว/.test(tableHead.replace(/เอวข้าง/g, '')), 'table header has no เอว');

  // No float residue in derived cells
  const floatDump = await page.evaluate(() => {
    const cells = [...document.querySelectorAll('.cal-derived')];
    return cells
      .map((c) => c.textContent || '')
      .filter((t) => /\d+\.\d{4,}/.test(t))
      .slice(0, 5);
  });
  assert(floatDump.length === 0, `no 91.100000-style dumps (got ${JSON.stringify(floatDump)})`);

  // Compact k somewhere when large numbers present
  const hasK = await page.evaluate(() => {
    const t = `${document.getElementById('calorie-totals')?.innerText || ''}\n${document.querySelector('.calorie-table')?.innerText || ''}\n${document.getElementById('calorie-today-card')?.innerText || ''}`;
    return /\d+(\.\d)?k/.test(t);
  });
  assert(hasK, 'compact k form appears for large totals/cells');

  const tableAudit = await auditOverflowAndType(page, ['#calorie-scroll', '#calorie-view']);
  // Filter meals-fit descendants already skipped; report remaining
  assert(tableAudit.tiny.length === 0, `no text <12px table (got ${JSON.stringify(tableAudit.tiny)})`);
  assert(tableAudit.overflow.length === 0, `no page overflow on table (got ${JSON.stringify(tableAudit.overflow)})`);

  await shot(page, '45x-table.png');

  // Body entry
  await page.click('#ctc-tile-waist .ctc-tile-label');
  await page.waitForSelector('#body-entry-overlay:not([hidden])', { timeout: 5000 });
  const beTab = await page.locator('.body-entry-tab[data-body-entry-field="waist"]').innerText();
  assert(beTab.includes('สะดือ'), `body-entry tab สะดือ (got '${beTab}')`);
  await shot(page, '45x-body-entry.png');
  await page.evaluate(() => { const o = document.getElementById('body-entry-overlay'); if (o) o.hidden = true; });

  // Health + RFM site note
  await page.click('#dock-calorie-health-btn');
  await page.waitForSelector('#calorie-health-sheet:not([hidden])', { timeout: 10000 });
  await page.waitForTimeout(300);
  // Expand BF card if collapsed — scroll into view
  await page.locator('#calorie-health-sheet [data-pin-id="card-bodyFatEst"]').scrollIntoViewIfNeeded();
  const bfText = await page.locator('#calorie-health-sheet [data-pin-id="card-bodyFatEst"]').innerText();
  assert(/iliac crest|NHANES|ขอบบนกระดูกสะโพก/.test(bfText), 'RFM site note present on ไขมันประมาณ card');
  assert(/สะดือ/.test(bfText), 'BF card uses สะดือ');
  assert(/วัดขวางสะดือ/.test(bfText), 'Navy navel hint present');
  const zoneText = await page.locator('#calorie-health-sheet [data-pin-id="card-waistZone"]').innerText().catch(() => '');
  if (zoneText) {
    assert(/อ้างอิงรอบเอว/.test(zoneText) || /ยังไม่มี/.test(zoneText), 'waist zone cites อ้างอิงรอบเอว or empty');
  }
  const healthAudit = await auditOverflowAndType(page, ['#calorie-health-sheet']);
  assert(healthAudit.tiny.length === 0, `no text <12px health (got ${JSON.stringify(healthAudit.tiny)})`);
  assert(healthAudit.overflow.length === 0, `no overflow health (got ${JSON.stringify(healthAudit.overflow)})`);
  const healthChartText = await auditChartSvgText(page, ['#calorie-health-sheet']);
  const healthChartFail = healthChartText.tiny.filter((t) => !t.deco);
  assert(healthChartFail.length === 0,
    `chart SVG text ≥11px rendered height (got ${JSON.stringify(healthChartFail)})`);
  if (healthChartText.tiny.some((t) => t.deco)) {
    console.log('note: decorative chart labels under 11px:', JSON.stringify(healthChartText.tiny.filter((t) => t.deco)));
  }
  console.log('ok: health chart SVG text', healthChartText.count, 'sampled h≥',
    healthChartText.ok[0]?.h ?? 'n/a');
  await shot(page, '45x-health.png');

  // Hormone panes
  await page.click('#dock-calorie-hormone-btn');
  await page.waitForSelector('#calorie-hormone-sheet:not([hidden])', { timeout: 8000 });
  await clickHormoneSeg(page, 'calendar');
  await shot(page, '45x-hormone-calendar.png');

  await clickHormoneSeg(page, 'labs');
  await page.waitForTimeout(350);
  const labFit = await page.evaluate(() => {
    const sc = document.querySelector('.lab-table-scroll');
    if (!sc) return { present: false };
    return {
      present: true,
      sw: sc.scrollWidth,
      cw: sc.clientWidth,
      needsScroll: sc.scrollWidth > sc.clientWidth + 1,
      tableW: document.querySelector('.lab-table')?.getBoundingClientRect().width,
    };
  });
  if (labFit.present && labFit.needsScroll) {
    notes.labScrollNeeded = true;
    notes.labReason = `lab-table-scroll still needed (sw=${labFit.sw} cw=${labFit.cw}) — multiple date columns + sticky marker`;
    console.log('note:', notes.labReason);
  } else {
    notes.labScrollNeeded = false;
    console.log('ok: lab table fits without scroll');
  }
  const labCells = await page.evaluate(() => [...document.querySelectorAll('.lab-cell-v')].map((e) => e.textContent.trim()));
  assert(labCells.includes('1234') && labCells.includes('28.45') && labCells.includes('47.25'),
    `lab cells keep entered precision (got ${JSON.stringify(labCells)})`);
  const labAudit = await auditOverflowAndType(page, ['#calorie-hormone-sheet']);
  assert(labAudit.overflow.length === 0, `no overflow lab pane (got ${JSON.stringify(labAudit.overflow)})`);
  const labType = await auditOverflowAndType(page, ['.lab-table-scroll']);
  assert(labType.tiny.length === 0, `no text <12px in lab table (got ${JSON.stringify(labType.tiny)})`);
  await shot(page, '45x-hormone-lab.png');

  await clickHormoneSeg(page, 'stock');
  await shot(page, '45x-hormone-stock.png');
  await clickHormoneSeg(page, 'overview');
  const ovText = await page.locator('#calorie-hormone-sheet').innerText();
  assert(!/(^|[^\u0E00-\u0E7F])เอว/.test(ovText.replace(/เอวข้าง/g, '').replace(/อ้างอิงรอบเอว/g, '')) || ovText.includes('สะดือ'),
    'overview uses สะดือ');
  assert(ovText.includes('สะดือ') || !ovText.includes('เอว'), `overview สะดือ label (snippet ok)`);
  const ovChartText = await auditChartSvgText(page, ['#calorie-hormone-sheet']);
  const ovChartFail = ovChartText.tiny.filter((t) => !t.deco);
  assert(ovChartFail.length === 0,
    `hormone chart SVG text ≥11px (got ${JSON.stringify(ovChartFail)})`);
  if (ovChartText.tiny.some((t) => t.deco)) {
    console.log('note: decorative hormone chart labels under 11px:', JSON.stringify(ovChartText.tiny.filter((t) => t.deco)));
  }
  await shot(page, '45x-hormone-overview.png');

  // Muscle
  await page.click('#dock-calorie-muscle-btn');
  await page.waitForSelector('#calorie-muscle-sheet:not([hidden])', { timeout: 8000 });
  await page.waitForTimeout(250);
  const muscleText = await page.locator('#calorie-muscle-sheet').innerText();
  assert(muscleText.includes('สะดือ') || !muscleText.includes('เอว'), 'muscle chips สะดือ');
  await shot(page, '45x-muscle.png');

  // Settings
  await page.click('#settings-btn');
  await page.waitForTimeout(400);
  const settingsText = await page.evaluate(() => document.body.innerText);
  assert(settingsText.includes('เป้าสะดือ') || settingsText.includes('รอบสะดือ'), 'settings สะดือ copy');
  await shot(page, '45x-settings.png');
  await page.keyboard.press('Escape').catch(() => {});
  await page.evaluate(() => { const o = document.getElementById('settings-overlay'); if (o) o.hidden = true; });

  await context.close();

  // Fat input stays empty when only RFM/Navy computable
  {
    const noFat = exampleLocalData({ withManualFat: false });
    const { context: ctx2, page: page2 } = await boot(browser, noFat);
    await page2.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await waitReady(page2);
    await page2.click('#dock-calorie-log-btn');
    await page2.waitForSelector('#calorie-today-card:not([hidden])', { timeout: 8000 });
    await page2.waitForTimeout(400);
    const fatState = await page2.evaluate(() => {
      const input = document.getElementById('calorie-today-fat');
      return { value: input?.value || '', placeholder: input?.placeholder || '' };
    });
    assert(fatState.value === '', `today fat input empty when no manual bodyFat (got '${fatState.value}')`);
    // RFM/Navy still computable on health
    await page2.click('#dock-calorie-health-btn');
    await page2.waitForSelector('#calorie-health-sheet:not([hidden])', { timeout: 10000 });
    const bf = await page2.locator('#calorie-health-sheet [data-pin-id="card-bodyFatEst"]').innerText();
    assert(/RFM/i.test(bf) && /\d/.test(bf), 'RFM still shows without manual bodyFat');
    await ctx2.close();
  }

  // Pairs
  const pairs = [
    ['45x-before-today.png', '45x-today.png', '45x-pair-today.png'],
    ['45x-before-today-dark.png', '45x-today-dark.png', '45x-pair-today-dark.png'],
    ['45x-before-day-table.png', '45x-table.png', '45x-pair-table.png'],
    ['45x-before-health.png', '45x-health.png', '45x-pair-health.png'],
    ['45x-before-body-entry.png', '45x-body-entry.png', '45x-pair-body-entry.png'],
    ['45x-before-overview.png', '45x-hormone-overview.png', '45x-pair-hormone-overview.png'],
  ];
  for (const [b, a, o] of pairs) {
    const bp = path.join(SHOTS, b);
    const ap = path.join(SHOTS, a);
    if (fs.existsSync(bp) && fs.existsSync(ap)) composePair(bp, ap, path.join(SHOTS, o));
  }

  fs.writeFileSync(path.join(SHOTS, '..', 'lab-scroll-note.json'), JSON.stringify(notes, null, 2));
} catch (err) {
  console.error(err);
  failed += 1;
} finally {
  await browser.close();
  server.close();
}

if (failed) {
  console.error(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log('\nAll redesign-374 checks passed');
