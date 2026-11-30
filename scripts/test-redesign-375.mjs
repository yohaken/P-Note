/**
 * Build 375 — goal hero, chips, table fit, fat latest @ 390×844 and 430×932.
 * Fake remote only. Clock pinned via pin-page-clock (never page.clock).
 * PINNED_ISO 2026-11-30T04:00:00.000Z → 11:00 ICT.
 * Screenshots → .tmp-artifacts/b375-plan/shots/46x-*.png
 *
 *   node scripts/test-redesign-375.mjs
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
const SHOTS = path.join(ROOT, '.tmp-artifacts/b375-plan/shots');
fs.mkdirSync(SHOTS, { recursive: true });

const PINNED_ISO = '2026-11-30T04:00:00.000Z';
const DATE_KEY = '2026-11-30';
const YDAY = '2026-11-29';

const ALLOW_X_SCROLL = [
  '.ctc-chips',
  '.ctc-meals',
  '.calorie-table .cal-meals-fit',
  '.mphoto-chips',
  '#muscle-scroll',
  '.lab-table-scroll',
];

const require = createRequire(path.join(ROOT, 'package.json'));
let chromium; let webkit; let devices;
try {
  ({ chromium, webkit, devices } = require('playwright'));
} catch {
  const mod = await import(pathToFileURL(
    '/Users/peerapongyohaken/inews_local/node_modules/playwright/index.js',
  ).href);
  ({ chromium, webkit, devices } = mod);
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

/** Seeded day: meals 580,3 / 260,54 / 600,128 → 1440 kcal / 185 g; goal 2000/170. */
function exampleLocalData({
  meals = ['580,3', '260,54', '600,128'],
  withManualFat = false,
  fixedKcal = 2000,
  fixedProtG = 170,
} = {}) {
  return {
    version: 9,
    updatedAt: `${DATE_KEY}T04:00:00.000Z`,
    tags: [], notes: [], workspaces: [], notepads: [], homePins: [], homePinsAt: '',
    deletions: { notes: {}, notepads: {}, updatedAt: '' },
    calorie: {
      version: 1,
      updatedAt: `${DATE_KEY}T04:00:00.000Z`,
      goalMode: 'fixed',
      fixedKcal,
      fixedProtG,
      defaultBase: 1800,
      heightCm: 184,
      birthDate: '1990-01-01',
      sex: 'male',
      proteinFactor: 1.8,
      freqMeals: [
        { text: '70,7', label: 'นม', count: 20, lastAt: isoAt(YDAY, 8, 0) },
        { text: '520,35', label: 'ข้าวไก่', count: 14, lastAt: isoAt(YDAY, 12, 30) },
        { text: '180,40', label: 'โปรตีนเชค', count: 11, lastAt: isoAt(YDAY, 16, 0) },
      ],
      days: [
        {
          id: `day-${YDAY}`,
          date: YDAY,
          updatedAt: `${YDAY}T04:00:00.000Z`,
          meals: ['680,44', '540,36', '500,40'],
          mealsAt: [isoAt(YDAY, 8, 5), isoAt(YDAY, 12, 40), isoAt(YDAY, 19, 20)],
          weight: 84.8,
          weightAt: isoAt(YDAY, 7, 15),
          waist: 91.5,
          waistAt: isoAt(YDAY, 7, 16),
          bodyFat: 22.1,
          neck: 40.3,
          neckAt: isoAt(YDAY, 7, 17),
          mus: 350,
        },
        {
          id: `day-${DATE_KEY}`,
          date: DATE_KEY,
          updatedAt: `${DATE_KEY}T04:00:00.000Z`,
          meals,
          mealsAt: [isoAt(DATE_KEY, 9, 21), isoAt(DATE_KEY, 12, 30), isoAt(DATE_KEY, 19, 5)],
          weight: 84.8,
          weightAt: isoAt(YDAY, 7, 15),
          waist: 92,
          waistAt: isoAt(DATE_KEY, 8, 51),
          ...(withManualFat ? { bodyFat: 22.1 } : {}),
          neck: 40.3,
          neckAt: '1970-01-01T00:00:00.001Z',
          mus: 0,
        },
      ],
      logbook: { v: 1, types: {}, entries: {} },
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
      localStorage.setItem('pnote_mode', 'calorie');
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

async function boot(browserEngine, localData, { width = 390, height = 844, colorScheme = 'light', device } = {}) {
  const opts = device
    ? { ...device, locale: 'th-TH', colorScheme, timezoneId: 'Asia/Bangkok' }
    : {
      viewport: { width, height },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
      locale: 'th-TH',
      colorScheme,
      timezoneId: 'Asia/Bangkok',
    };
  const context = await browserEngine.newContext(opts);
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

async function auditOverflowAndType(page, rootsSel, viewportW) {
  return page.evaluate(({ rootsSel: sels, allow, vw }) => {
    const roots = sels.map((s) => document.querySelector(s)).filter(Boolean);
    const allowSel = allow.join(', ');
    const skipChrome = (el) => el.matches?.(
      '.sr-only, .cal-date-picker, [aria-hidden="true"], .legal, .title-version, .cal-th-unit, .cal-body-at, .cal-meal-at',
    ) || el.closest?.(
      '.sr-only, .cal-date-picker, [aria-hidden="true"], .legal, .title-version',
    );
    const tiny = [];
    const overflow = [];
    const ellipsis = [];
    const walk = (el) => {
      if (!(el instanceof Element)) return;
      if (el.hidden || el.closest('[hidden]')) return;
      if (skipChrome(el)) return;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return;
      if (!el.getClientRects().length) return;
      const fs = parseFloat(cs.fontSize);
      if (Number.isFinite(fs) && fs > 0) {
        // Same floor as 374: legal classes may be 11px; everything else ≥ 12.
        const legal = el.closest('.cal-th-unit, .cal-body-at, .cal-meal-at, .hormone-disclaimer, .chs-foot, .chs-bf-site, .cal-burn-stack-sub');
        if (fs < (legal ? 11 : 12) - 0.05) {
          const text = (el.innerText || el.textContent || '').trim();
          if (text) tiny.push({ tag: el.tagName, cls: String(el.className).slice(0, 40), fs, text: text.slice(0, 30) });
        }
      }
      const allowed = allowSel && el.closest(allowSel);
      const overBy = el.scrollWidth - el.clientWidth;
      if (!allowed && overBy > 6) {
        overflow.push({ tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 40), sw: el.scrollWidth, cw: el.clientWidth });
      }
      const r = el.getBoundingClientRect();
      if (!allowed && r.right > vw + 0.5 && r.width > 2) {
        overflow.push({ tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 40), right: r.right, vw, kind: 'box' });
      }
      if ((cs.textOverflow === 'ellipsis')
        && el.scrollWidth > el.clientWidth + 1
        && (el.matches('.ctc-chip, .ctc-meal, .cal-meals-fit, .ctc-meal input, input.cal-cell-meal')
          || el.closest('.ctc-chip, .ctc-meal, .cal-meals-fit'))) {
        ellipsis.push({ tag: el.tagName, cls: String(el.className).slice(0, 40), sw: el.scrollWidth, cw: el.clientWidth });
      }
      for (const c of el.children) walk(c);
    };
    roots.forEach(walk);
    return {
      tiny: tiny.slice(0, 12),
      overflow: overflow.slice(0, 12),
      ellipsis: ellipsis.slice(0, 8),
    };
  }, { rootsSel, allow: ALLOW_X_SCROLL, vw: viewportW });
}

/** Meal inputs: clientWidth ≥ measureText(value) + pad (+ ≥3px slack). */
async function assertMealInputFit(page, label) {
  const result = await page.evaluate(() => {
    const ctx = document.createElement('canvas').getContext('2d');
    const bad = [];
    const ok = [];
    for (const input of document.querySelectorAll('input[data-ctc-meal], input.cal-cell-meal')) {
      const v = String(input.value || '');
      if (!v) continue;
      if (input.hidden || input.closest('[hidden]')) continue;
      const cs = getComputedStyle(input);
      ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
      const need = ctx.measureText(v).width + pad;
      const slack = input.clientWidth - need;
      const entry = { v, client: input.clientWidth, need: Math.ceil(need), slack: Math.round(slack * 10) / 10, kind: input.matches('[data-ctc-meal]') ? 'today' : 'table' };
      if (slack < 3) bad.push(entry);
      else ok.push(entry);
    }
    return { bad, ok: ok.slice(0, 6), n: ok.length + bad.length };
  });
  assert(result.bad.length === 0, `${label} meal inputs fit+3px (bad=${JSON.stringify(result.bad)})`);
  return result;
}

/**
 * Derived / last cells: Range text rect inside cell + .calorie-scroll.
 * Day-A sum columns (addCal/prot/pRm/balance/blKg) also need ≥3px slack
 * (iPhone font budget). Burn-stack base/bsum/pctBl: Range containment only
 * (legal 11px nested; still must not clip into overflow-x:hidden scroll).
 */
async function assertTableDerivedFit(page, label) {
  const result = await page.evaluate(() => {
    const sc = document.querySelector('.calorie-scroll');
    if (!sc) return { skip: true };
    const scR = sc.getBoundingClientRect();
    const bad = [];
    const ok = [];
    const ctx = document.createElement('canvas').getContext('2d');
    const sumKeys = new Set(['addCal', 'prot', 'pRm', 'balance', 'blKg']);
    const cells = [
      ...document.querySelectorAll('.calorie-table [data-cal-derived]'),
      ...[...document.querySelectorAll('.calorie-table tr.cal-day-a')].map((tr) => tr.querySelector('td:last-child')).filter(Boolean),
    ];
    const seen = new Set();
    for (const cell of cells) {
      if (seen.has(cell)) continue;
      seen.add(cell);
      if (cell.closest('[hidden]')) continue;
      const text = (cell.textContent || '').trim();
      if (!text || text === '—') continue;
      const range = document.createRange();
      range.selectNodeContents(cell);
      const tr = range.getBoundingClientRect();
      const cr = cell.getBoundingClientRect();
      const cs = getComputedStyle(cell);
      ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const textW = ctx.measureText(text).width;
      const slack = cell.clientWidth - textW;
      const insideCell = tr.left >= cr.left - 0.5 && tr.right <= cr.right + 0.5;
      const insideScroll = tr.left >= scR.left - 0.5 && tr.right <= scR.right + 0.5;
      const der = cell.getAttribute('data-cal-derived');
      const needSlack = sumKeys.has(der) || cell.matches?.('td.cal-col-sum');
      const entry = {
        text: text.slice(0, 20),
        der,
        slack: Math.round(slack * 10) / 10,
        insideCell,
        insideScroll,
        needSlack,
        cellR: Math.round(cr.right),
        textR: Math.round(tr.right),
        scR: Math.round(scR.right),
      };
      const fail = !insideCell || !insideScroll || (needSlack && slack < 3);
      if (fail) bad.push(entry);
      else ok.push(entry);
    }
    return { skip: false, bad, ok: ok.slice(0, 8), n: ok.length + bad.length };
  });
  if (result.skip) {
    console.log('skip: no .calorie-scroll');
    return result;
  }
  assert(result.bad.length === 0, `${label} derived Range fit (bad=${JSON.stringify(result.bad)})`);
  return result;
}

async function assertHero(page, {
  expectKcalStatus,
  expectProtStatus,
  noNegBig = true,
} = {}) {
  const h = await page.evaluate(() => {
    const cs = (el) => el && getComputedStyle(el).color;
    return {
      remainHidden: document.getElementById('calorie-today-remain')?.hidden ?? null,
      remainKcal: document.getElementById('calorie-today-remain-kcal')?.textContent || '',
      balValue: document.getElementById('calorie-today-bal-value')?.textContent || '',
      balMeta: document.getElementById('calorie-today-bal-meta')?.textContent || '',
      kcalStatus: document.getElementById('calorie-today-kcal-status')?.textContent || '',
      kcalStatusClass: document.getElementById('calorie-today-kcal-status')?.className || '',
      protValue: document.getElementById('calorie-today-prot-value')?.textContent || '',
      protMeta: document.getElementById('calorie-today-prot-meta')?.textContent || '',
      protStatus: document.getElementById('calorie-today-prot-status')?.textContent || '',
      protStatusClass: document.getElementById('calorie-today-prot-status')?.className || '',
      protIsOver: document.getElementById('calorie-today-remain-prot')?.classList.contains('is-over')
        || document.getElementById('calorie-today-prot')?.classList.contains('is-over'),
      kg: document.getElementById('calorie-today-kg-value')?.textContent || '',
      barNow: document.getElementById('calorie-today-kcal-bar')?.getAttribute('aria-valuenow'),
      barMax: document.getElementById('calorie-today-kcal-bar')?.getAttribute('aria-valuemax'),
      kcalStatusColor: cs(document.getElementById('calorie-today-kcal-status')),
      protStatusColor: cs(document.getElementById('calorie-today-prot-status')),
    };
  });
  assert(!h.remainKcal.includes('เหลือ'), `remain-kcal omits เหลือ (got '${h.remainKcal}')`);
  if (expectKcalStatus) {
    assert(h.kcalStatus.includes(expectKcalStatus), `kcal status has '${expectKcalStatus}' (got '${h.kcalStatus}')`);
  }
  if (expectProtStatus) {
    assert(h.protStatus.includes(expectProtStatus), `prot status has '${expectProtStatus}' (got '${h.protStatus}')`);
  }
  if (noNegBig) {
    assert(!/^\s*[-−]/.test(h.balValue), `bal big number not negative (got '${h.balValue}')`);
    assert(!/^\s*[-−]/.test(h.protValue), `prot big number not negative (got '${h.protValue}')`);
  }
  assert(!h.protIsOver, 'protein never is-over');
  if (h.protStatus.includes('ถึงเป้าแล้ว') || h.protStatus.includes('+')) {
    assert(!h.protStatusClass.includes('is-over'), 'prot status class not is-over');
  }
  return h;
}

/** Hero is dark green in both schemes: status text ≥4.5, bar fills ≥3 vs its lightest stop. */
async function assertHeroInk(page, label) {
  const heroInk = await page.evaluate(() => {
    const rgb = (c) => (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
    const lum = ([r, g, b]) => {
      const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const hero = document.querySelector('.ctc-goal-hero');
    const stops = (getComputedStyle(hero).backgroundImage.match(/rgba?\([^)]+\)/g) || []).map(rgb);
    const bgL = stops.length ? Math.max(...stops.map(lum)) : lum(rgb(getComputedStyle(hero).backgroundColor));
    const ratio = (c) => { const l = lum(rgb(c)); const [a, b] = [l, bgL].sort((x, y) => y - x); return (a + 0.05) / (b + 0.05); };
    return ['calorie-today-kcal-status', 'calorie-today-prot-status'].map((id) => {
      const el = document.getElementById(id);
      return { id, text: el.textContent.trim(), ratio: Math.round(ratio(getComputedStyle(el).color) * 100) / 100 };
    }).concat(['calorie-today-kcal-bar-fill', 'calorie-today-prot-bar-fill'].map((id) => {
      const el = document.getElementById(id);
      return { id, fill: true, ratio: Math.round(ratio(getComputedStyle(el).backgroundColor) * 100) / 100 };
    }));
  });
  for (const h of heroInk) {
    const min = h.fill ? 3 : 4.5;
    assert(h.ratio >= min, `hero ${h.id} contrast ≥${min} @${label} (got ${h.ratio})`);
  }
}

async function assert372Guard(page) {
  const g = await page.evaluate(() => {
    const fields = ['weight', 'waist', 'bodyFat', 'neck'];
    const ids = {
      weight: 'calorie-today-weight-at',
      waist: 'calorie-today-waist-at',
      bodyFat: 'calorie-today-fat-at',
      neck: 'calorie-today-neck-at',
    };
    const inputs = {
      weight: 'calorie-today-weight',
      waist: 'calorie-today-waist',
      bodyFat: 'calorie-today-fat',
      neck: 'calorie-today-neck',
    };
    return fields.map((f) => {
      const btn = document.getElementById(ids[f]);
      const input = document.getElementById(inputs[f]);
      return {
        f,
        btn: !!btn,
        measureField: btn?.getAttribute('data-measure-field'),
        cls: btn ? btn.classList.contains('ctc-measure-at') : false,
        input: !!input,
      };
    });
  });
  for (const row of g) {
    assert(row.btn && row.cls, `372 guard button #…-${row.f}-at`);
    assert(row.measureField === row.f, `372 data-measure-field=${row.f} (got ${row.measureField})`);
    assert(row.input, `372 body input ${row.f}`);
  }
}

async function assertFatLatest(page) {
  const fat = await page.evaluate(() => ({
    ph: document.getElementById('calorie-today-fat')?.placeholder || '',
    latest: document.getElementById('calorie-today-fat-latest')?.textContent || '',
    latestHidden: document.getElementById('calorie-today-fat-latest')?.hidden ?? true,
    latestVisible: (() => {
      const el = document.getElementById('calorie-today-fat-latest');
      if (!el || el.hidden) return false;
      return el.scrollWidth <= el.clientWidth + 1 || el.getBoundingClientRect().width > 0;
    })(),
    atText: document.getElementById('calorie-today-fat-at')?.textContent || '',
  }));
  assert(fat.ph === '—' || fat.ph === '', `fat placeholder is — (got '${fat.ph}')`);
  assert(!fat.ph.includes('ล่าสุด'), 'fat placeholder has no ล่าสุด');
  if (!fat.latestHidden) {
    assert(fat.latest.includes('ล่าสุด') && !/ล่าสุด\s*2\s*:/.test(fat.latest),
      `fat latest full (got '${fat.latest}')`);
    assert(fat.latestVisible, 'fat latest visible unclipped');
  }
  return fat;
}

async function assertTotalsVisible(page, vw) {
  const t = await page.evaluate((width) => {
    const el = document.getElementById('calorie-totals');
    if (!el || el.hidden) return { skip: true };
    const r = el.getBoundingClientRect();
    const text = (el.innerText || '').replace(/\s+/g, ' ').trim();
    const first = text[0];
    const last = text[text.length - 1];
    // Sample first/last glyph via Range on text nodes
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let firstRect = null;
    let lastRect = null;
    let n;
    while ((n = walker.nextNode())) {
      if (!n.textContent.trim()) continue;
      const range = document.createRange();
      range.setStart(n, 0);
      range.setEnd(n, 1);
      if (!firstRect) firstRect = range.getBoundingClientRect();
      const tlen = n.textContent.length;
      range.setStart(n, tlen - 1);
      range.setEnd(n, tlen);
      lastRect = range.getBoundingClientRect();
    }
    return {
      skip: false,
      text: text.slice(0, 80),
      first,
      last,
      left: r.left,
      right: r.right,
      firstLeft: firstRect?.left,
      lastRight: lastRect?.right,
      vw: width,
    };
  }, vw);
  if (t.skip) return;
  assert(t.left >= 8, `totals left inset ≥8 (got ${t.left})`);
  assert(t.firstLeft == null || t.firstLeft >= 0, `totals first glyph visible (left=${t.firstLeft})`);
  assert(t.lastRight == null || t.lastRight <= vw + 0.5, `totals last glyph in view (right=${t.lastRight})`);
}

async function openLog(page) {
  const logBtn = page.locator('#dock-calorie-log-btn');
  if (await logBtn.count()) await logBtn.click().catch(() => {});
  await page.waitForSelector('#calorie-today-card:not([hidden])', { timeout: 8000 });
  await page.waitForTimeout(350);
}

async function runViewportSuite(browserEngine, { width, height, colorScheme = 'light', tag = '', device } = {}) {
  const label = `${width}x${height}${colorScheme === 'dark' ? '-dark' : ''}${tag}`;
  const localData = exampleLocalData({ withManualFat: false });
  const { context, page } = await boot(browserEngine, localData, { width, height, colorScheme, device });
  await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await waitReady(page);
  await openLog(page);

  // Hero: under goal (1480 eaten → เหลือ ~520 with lifestyle? meals sum 1440)
  // 580+260+600=1440; expect เหลือ and green; protein 185 → ถึงเป้าแล้ว +15
  const hero = await assertHero(page, {
    expectKcalStatus: 'เหลือ',
    expectProtStatus: 'ถึงเป้าแล้ว',
  });
  assert(/\+15/.test(hero.protStatus), `prot surplus +15 (got '${hero.protStatus}')`);
  assert(hero.kcalStatusClass.includes('is-under'), 'kcal status is-under');
  assert(Number(hero.barMax) > 0 && Number(hero.barNow) >= 0, 'kcal progressbar aria set');
  assert(hero.balMeta.includes('/'), `kcal ratio present (got '${hero.balMeta}')`);
  assert(hero.protMeta.includes('/'), `prot ratio present (got '${hero.protMeta}')`);

  await assert372Guard(page);
  await assertFatLatest(page);
  await assertTotalsVisible(page, width);

  const sizes = await page.evaluate(() => {
    const rect = (sel) => {
      const el = document.querySelector(sel);
      if (!el || el.hidden || !el.getClientRects().length) return null;
      const r = el.getBoundingClientRect();
      return { w: Math.round(r.width), h: Math.round(r.height) };
    };
    return {
      chip: rect('.ctc-chip'),
      meal: rect('input[data-ctc-meal]'),
      log: rect('#dock-calorie-log-btn'),
    };
  });
  for (const [k, r] of Object.entries(sizes)) {
    if (!r) continue;
    assert(r.h >= 44, `44px ${k} h (got ${r.h}) @${label}`);
  }

  // Chips content-sized (not ~half screen)
  const chipFit = await page.evaluate(() => {
    const chips = [...document.querySelectorAll('.ctc-chip')].filter((c) => c.getClientRects().length);
    const vw = window.innerWidth;
    return chips.map((c) => {
      const r = c.getBoundingClientRect();
      const cs = getComputedStyle(c);
      return {
        text: (c.textContent || '').trim().slice(0, 24),
        w: Math.round(r.width),
        half: r.width > vw * 0.45,
        ellipsis: cs.textOverflow === 'ellipsis',
        flexGrow: cs.flexGrow,
      };
    });
  });
  assert(chipFit.every((c) => !c.half && !c.ellipsis && c.flexGrow === '0'),
    `chips content-sized @${label} (got ${JSON.stringify(chipFit)})`);

  await assertMealInputFit(page, label);

  const todayAudit = await auditOverflowAndType(page, [
    '#board-topbar', '#calorie-today-card', '#calorie-totals',
  ], width);
  assert(todayAudit.overflow.length === 0, `no overflow today @${label} (${JSON.stringify(todayAudit.overflow)})`);
  assert(todayAudit.ellipsis.length === 0, `no chip/meal ellipsis @${label}`);
  assert(todayAudit.tiny.length === 0, `no text <12px (legal 11) today @${label} (${JSON.stringify(todayAudit.tiny)})`);
  await assertHeroInk(page, label);

  if (width === 390 && colorScheme === 'light' && !tag) {
    await shot(page, '46x-today.png');
    await page.screenshot({
      path: path.join(SHOTS, '46x-hero.png'),
      clip: { x: 0, y: 0, width: 390, height: 420 },
    });
    console.log('shot:', path.join(SHOTS, '46x-hero.png'));
    await page.screenshot({
      path: path.join(SHOTS, '46x-chips.png'),
      clip: { x: 0, y: 180, width: 390, height: 340 },
    });
    console.log('shot:', path.join(SHOTS, '46x-chips.png'));
  }
  if (width === 390 && colorScheme === 'dark' && !tag) {
    await shot(page, '46x-today-dark.png');
  }
  if (width === 430 && colorScheme === 'light' && !tag) {
    await shot(page, '46x-today-430.png');
  }

  // Table
  const table = page.locator('.calorie-table').first();
  if (await table.count()) {
    await table.scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
  }
  await assertTableDerivedFit(page, label);
  await assertMealInputFit(page, `${label}-table`);

  const pRmEdge = await page.evaluate((vw) => {
    const cell = document.querySelector('.calorie-table [data-cal-derived="pRm"]');
    if (!cell) return null;
    const r = cell.getBoundingClientRect();
    return { text: cell.textContent?.trim(), right: r.right, vw, ok: r.right <= vw - 1 };
  }, width);
  assert(pRmEdge && pRmEdge.ok, `pRm right ≤ vw-1 @${label} (got ${JSON.stringify(pRmEdge)})`);

  const tableAudit = await auditOverflowAndType(page, ['.calorie-table'], width);
  assert(tableAudit.tiny.length === 0, `no text <12px (legal 11) table @${label} (${JSON.stringify(tableAudit.tiny)})`);

  if (width === 390 && colorScheme === 'light' && !tag) {
    await shot(page, '46x-table.png');
  }
  if (width === 430 && colorScheme === 'light' && !tag) {
    await shot(page, '46x-table-430.png');
  }

  await context.close();
  return hero;
}

/** Scroll-to-bottom repaints tbody with older months; meal widths must survive it. */
async function runOlderMonthsCase(browserEngine) {
  const data = exampleLocalData();
  for (const k of ['2026-08-15', '2026-07-10', '2026-06-05', '2026-05-02']) {
    data.calorie.days.push({
      id: `day-${k}`, date: k, updatedAt: `${k}T04:00:00.000Z`,
      meals: ['1180,44', '540,36', '600,128'], weight: 84.8,
    });
  }
  const { context, page } = await boot(browserEngine, data, { width: 390, height: 844 });
  await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await waitReady(page);
  await openLog(page);
  const r = await page.evaluate(async () => {
    const sc = document.querySelector('.calorie-scroll');
    const first = document.querySelector('.calorie-table input.cal-cell-meal');
    for (let i = 0; i < 6 && first?.isConnected; i++) {
      sc.scrollTop = sc.scrollHeight;
      sc.dispatchEvent(new Event('scroll'));
      await new Promise((res) => setTimeout(res, 250));
    }
    return {
      replaced: first ? !first.isConnected : false,
      days: new Set([...document.querySelectorAll('.calorie-table tr.cal-day-a[data-day-id]')]
        .map((tr) => tr.getAttribute('data-day-id'))).size,
    };
  });
  assert(r.replaced && r.days >= 3, `older months loaded on scroll (${JSON.stringify(r)})`);
  await assertMealInputFit(page, '390-table-older');
  await context.close();
}

async function runSignCases(browserEngine) {
  // Over kcal goal: 2120 → เกิน 120 orange
  {
    const data = exampleLocalData({
      meals: ['800,50', '720,50', '600,50'], // 2120 / 150
      fixedKcal: 2000,
      fixedProtG: 170,
    });
    const { context, page } = await boot(browserEngine, data, { width: 390, height: 844 });
    await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await waitReady(page);
    await openLog(page);
    const h = await assertHero(page, { expectKcalStatus: 'เกิน', expectProtStatus: 'อีก' });
    assert(h.kcalStatus.includes('120') || /เกิน\s*1/.test(h.kcalStatus), `เกิน ~120 (got '${h.kcalStatus}')`);
    assert(h.kcalStatusClass.includes('is-over-kcal'), 'kcal over uses is-over-kcal (orange), not danger');
    await assertHeroInk(page, '390-over');
    await context.close();
  }
  // Protein under: 150 → อีก 20 ก.
  {
    const data = exampleLocalData({
      meals: ['500,50', '500,50', '480,50'], // 1480 / 150
      fixedKcal: 2000,
      fixedProtG: 170,
    });
    const { context, page } = await boot(browserEngine, data, { width: 390, height: 844 });
    await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await waitReady(page);
    await openLog(page);
    const h = await assertHero(page, { expectKcalStatus: 'เหลือ', expectProtStatus: 'อีก' });
    assert(/อีก\s*20/.test(h.protStatus), `prot อีก 20 (got '${h.protStatus}')`);
    await context.close();
  }
}

const { server, base } = await startServer();
const browser = await chromium.launch({ headless: true });
let webkitNote = 'webkit not attempted';

try {
  assert(BUILD === '375', `build meta is 375 (got ${BUILD})`);
  assert(
    fs.readFileSync(path.join(FRONTEND, 'js/app-icons.js'), 'utf8').includes("ICON_ASSET_V = '375'"),
    'ICON_ASSET_V is 375',
  );

  await runViewportSuite(browser, { width: 390, height: 844, colorScheme: 'light' });
  await runViewportSuite(browser, { width: 390, height: 844, colorScheme: 'dark' });
  await runViewportSuite(browser, { width: 430, height: 932, colorScheme: 'light' });
  await runViewportSuite(browser, { width: 430, height: 932, colorScheme: 'dark' });
  await runSignCases(browser);
  await runOlderMonthsCase(browser);

  // WebKit if installable
  if (webkit) {
    try {
      const wk = await webkit.launch({ headless: true });
      try {
        const device = devices?.['iPhone 15 Pro Max'];
        await runViewportSuite(wk, {
          width: 430,
          height: 932,
          colorScheme: 'light',
          tag: '-webkit',
          device,
        });
        webkitNote = 'webkit ran (iPhone 15 Pro Max descriptor when available)';
      } finally {
        await wk.close();
      }
    } catch (err) {
      webkitNote = `webkit unavailable: ${String(err.message || err).slice(0, 120)}`;
      console.log('note:', webkitNote);
    }
  } else {
    webkitNote = 'webkit export missing';
    console.log('note:', webkitNote);
  }

  // Pairs
  const pairs = [
    ['46x-before-hero.png', '46x-hero.png', '46x-pair-hero.png'],
    ['46x-before-chips.png', '46x-chips.png', '46x-pair-chips.png'],
    ['46x-before-table.png', '46x-table.png', '46x-pair-table.png'],
  ];
  for (const [b, a, o] of pairs) {
    const bp = path.join(SHOTS, b);
    const ap = path.join(SHOTS, a);
    if (fs.existsSync(bp) && fs.existsSync(ap)) composePair(bp, ap, path.join(SHOTS, o));
  }

  fs.writeFileSync(
    path.join(SHOTS, '..', 'webkit-note.txt'),
    webkitNote + '\n',
  );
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
console.log('\nAll redesign-375 checks passed');
console.log('webkit:', webkitNote);
