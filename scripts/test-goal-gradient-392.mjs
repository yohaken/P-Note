/**
 * Build 392 — continuous goal hero bar/status gradient.
 * Fake remote only. Clock pinned via pin-page-clock (never page.clock).
 * PINNED_ISO 2026-11-30T04:00:00.000Z → 11:00 ICT.
 * Screenshots → .tmp-artifacts/b392/shots/<case>-<w>-<scheme>.png
 *
 *   node scripts/test-goal-gradient-392.mjs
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
const SHOTS = path.join(ROOT, '.tmp-artifacts/b392/shots');
fs.mkdirSync(SHOTS, { recursive: true });

const PINNED_ISO = '2026-11-30T04:00:00.000Z';
const DATE_KEY = '2026-11-30';
const YDAY = '2026-11-29';
const GOAL_KCAL = 2000;
const GOAL_PROT = 170;

const TONE_CLASS_RE = /\b(kcal-tone-|prot-tone-)/;

/** Intentional horizontal scroll regions (same allow-list spirit as redesign-375). */
const ALLOW_X_SCROLL = [
  '.ctc-chips',
  '.ctc-meals',
  '.calorie-table .cal-meals-fit',
  '.mphoto-chips',
  '#muscle-scroll',
  '.lab-table-scroll',
];

const GOAL_INK_KCAL = [
  [0, '#FFFFFF'], [0.5, '#FEF3C7'], [0.75, '#FEF0B4'],
  [0.9, '#FDE68A'], [1, '#FFE0B8'], [1.25, '#FFDAD3'],
];
const GOAL_INK_PROT = [
  [0, '#F0FDF4'], [0.5, '#DCFCE7'], [0.8, '#BBF7D0'], [1, '#9EF5B8'],
];
/** Fill tip colours along goal fraction (kcal uses scheme hero-text at 0). */
const FILL_KCAL_STOPS_LIGHT = [
  [0, '#FFFFFF'], [0.5, '#FEF3C7'], [0.75, '#FDE68A'],
  [0.9, '#FCD34D'], [1, '#FDBA74'], [1.25, '#FCA5A5'],
];
const FILL_KCAL_STOPS_DARK = [
  [0, '#EAF3EC'], [0.5, '#FEF3C7'], [0.75, '#FDE68A'],
  [0.9, '#FCD34D'], [1, '#FDBA74'], [1.25, '#FCA5A5'],
];
const FILL_PROT_STOPS = [
  [0, '#DCFCE7'], [0.5, '#BBF7D0'], [0.8, '#86EFAC'], [1, '#4ADE80'],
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
console.log('pnote-build:', BUILD);

const FAKE_OWNER = {
  uid: 'google-owner',
  email: 'yohaken@gmail.com',
  emailVerified: true,
  isAnonymous: false,
  providerId: 'google.com',
  providerData: [{ providerId: 'google.com', email: 'yohaken@gmail.com' }],
};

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

function parseHex(hex) {
  const h = String(hex || '').replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

function sampleGoalInk(stops, p) {
  if (!Array.isArray(stops) || !stops.length) return 'rgb(255, 255, 255)';
  let t = Number(p);
  if (!Number.isFinite(t)) t = stops[0][0];
  if (t <= stops[0][0]) {
    const [r, g, b] = parseHex(stops[0][1]);
    return `rgb(${r}, ${g}, ${b})`;
  }
  const last = stops[stops.length - 1];
  if (t >= last[0]) {
    const [r, g, b] = parseHex(last[1]);
    return `rgb(${r}, ${g}, ${b})`;
  }
  let i = 0;
  while (i < stops.length - 1 && stops[i + 1][0] < t) i += 1;
  const [p0, c0] = stops[i];
  const [p1, c1] = stops[i + 1];
  const f = p1 === p0 ? 0 : (t - p0) / (p1 - p0);
  const a = parseHex(c0);
  const b = parseHex(c1);
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * f)}, ${Math.round(a[1] + (b[1] - a[1]) * f)}, ${Math.round(a[2] + (b[2] - a[2]) * f)})`;
}

function rgbTuple(css) {
  return (String(css).match(/[\d.]+/g) || []).slice(0, 3).map(Number);
}

function lum([r, g, b]) {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contrastRatio(c1, c2) {
  const [a, b] = [lum(rgbTuple(c1)), lum(rgbTuple(c2))].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

function tipColour(stops, p, maxP) {
  const t = Math.min(Math.max(Number(p) || 0, stops[0][0]), maxP ?? stops[stops.length - 1][0]);
  return sampleGoalInk(stops, t);
}

/** Goal 2000/170; meals encode the FAKE eaten kcal/prot for the case. */
function exampleLocalData({ meals = ['600,51'], fixedKcal = GOAL_KCAL, fixedProtG = GOAL_PROT } = {}) {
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
      ],
      days: [
        {
          id: `day-${YDAY}`,
          date: YDAY,
          updatedAt: `${YDAY}T04:00:00.000Z`,
          meals: ['500,40'],
          mealsAt: [isoAt(YDAY, 8, 5)],
          weight: 84.8,
          weightAt: isoAt(YDAY, 7, 15),
          waist: 91.5,
          waistAt: isoAt(YDAY, 7, 16),
          neck: 40.3,
          neckAt: isoAt(YDAY, 7, 17),
          mus: 0,
        },
        {
          id: `day-${DATE_KEY}`,
          date: DATE_KEY,
          updatedAt: `${DATE_KEY}T04:00:00.000Z`,
          meals,
          mealsAt: meals.map((_, i) => isoAt(DATE_KEY, 9 + i * 3, 0)),
          weight: 84.8,
          weightAt: isoAt(YDAY, 7, 15),
          waist: 92,
          waistAt: isoAt(DATE_KEY, 8, 51),
          neck: 40.3,
          neckAt: '1970-01-01T00:00:00.001Z',
          mus: 0,
        },
      ],
      logbook: { v: 1, types: {}, entries: {} },
    },
  };
}

/** Cases: progress fractions + meal sums. */
const CASES = {
  P30: { meals: ['600,51'], kcal: 600, prot: 51 },
  P60: { meals: ['1200,102'], kcal: 1200, prot: 102 },
  P90: { meals: ['1800,153'], kcal: 1800, prot: 153 },
  P100: { meals: ['2000,170'], kcal: 2000, prot: 170 },
  P120: { meals: ['2400,204'], kcal: 2400, prot: 204 },
  MX1: { meals: ['2400,51'], kcal: 2400, prot: 51 },
  MX2: { meals: ['600,204'], kcal: 600, prot: 204 },
  MX3: { meals: ['1800,170'], kcal: 1800, prot: 170 },
};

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
      getUser: () => defaults.user,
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
      localStorage.setItem('pnote_active_space', 'sp-pnote-shared');
      localStorage.setItem('pnote_auth_provider', 'google');
      localStorage.setItem('pnote_active_build',
        document.querySelector('meta[name="pnote-build"]')?.content || defaults.build);
      sessionStorage.removeItem('pnote_just_locked');
      localStorage.setItem('pnote_local_data', JSON.stringify(defaults.localData));
      localStorage.removeItem('pnote_pending_writes');
      localStorage.setItem('pnote_mode', 'calorie');
    } catch { /* */ }
  }, { localData, build: BUILD, user: FAKE_OWNER });
}

async function waitReady(page) {
  await repinPageDate(page, PINNED_ISO);
  await page.waitForFunction(
    () => document.documentElement.dataset.pnoteHydrated === '1' && window.__PNOTE_SYNC_TEST__?.app,
    null,
    { timeout: 20000 },
  );
  await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__.app.cloudHydrated(), null, { timeout: 15000 });
}

async function hideToasts(page) {
  await page.evaluate(() => {
    const action = document.getElementById('action-toast');
    if (action) { action.hidden = true; action.classList.remove('visible'); }
    const sync = document.getElementById('sync-saved-overlay');
    if (sync) sync.hidden = true;
  });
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

async function openLog(page) {
  const logBtn = page.locator('#dock-calorie-log-btn');
  if (await logBtn.count()) await logBtn.click().catch(() => {});
  await page.waitForSelector('#calorie-today-card:not([hidden])', { timeout: 8000 });
  await page.waitForTimeout(350);
}

async function auditOverflowAndType(page, rootsSel, viewportW) {
  return page.evaluate(({ rootsSel: sels, allow, vw }) => {
    const roots = sels.map((s) => document.querySelector(s)).filter(Boolean);
    const allowSel = allow.join(', ');
    const skipChrome = (el) => el.matches?.(
      '.sr-only, .cal-date-picker, [aria-hidden="true"], .legal, .title-version',
    ) || el.closest?.(
      '.sr-only, .cal-date-picker, [aria-hidden="true"], .legal, .title-version',
    );
    const tiny = [];
    const overflow = [];
    const walk = (el) => {
      if (!(el instanceof Element)) return;
      if (el.hidden || el.closest('[hidden]')) return;
      if (skipChrome(el)) return;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return;
      if (!el.getClientRects().length) return;
      const fs = parseFloat(cs.fontSize);
      if (Number.isFinite(fs) && fs > 0) {
        if (fs < 12 - 0.05) {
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
      for (const c of el.children) walk(c);
    };
    roots.forEach(walk);
    return { tiny: tiny.slice(0, 12), overflow: overflow.slice(0, 12) };
  }, { rootsSel, allow: ALLOW_X_SCROLL, vw: viewportW });
}

/** Hero is dark green in both schemes: status text ≥4.5, fill tip ≥3 vs its lightest stop. */
async function assertHeroInk(page, label, c, scheme) {
  const heroBg = await page.evaluate(() => {
    const rgb = (col) => (col.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
    const L = ([r, g, b]) => {
      const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const hero = document.querySelector('.ctc-goal-hero');
    const stops = (getComputedStyle(hero).backgroundImage.match(/rgba?\([^)]+\)/g) || []).map(rgb);
    const bgL = stops.length ? Math.max(...stops.map(L)) : L(rgb(getComputedStyle(hero).backgroundColor));
    const lightest = stops.length
      ? stops.reduce((best, s) => (L(s) > L(best) ? s : best), stops[0])
      : rgb(getComputedStyle(hero).backgroundColor);
    return {
      bgL,
      lightestCss: `rgb(${lightest[0]}, ${lightest[1]}, ${lightest[2]})`,
      kcalInk: getComputedStyle(document.getElementById('calorie-today-kcal-status')).color,
      protInk: getComputedStyle(document.getElementById('calorie-today-prot-status')).color,
    };
  });

  const kp = c.kcal / GOAL_KCAL;
  const pp = c.prot / GOAL_PROT;
  const fillStops = scheme === 'dark' ? FILL_KCAL_STOPS_DARK : FILL_KCAL_STOPS_LIGHT;
  const kcalTip = tipColour(fillStops, Math.min(kp, 1.25), 1.25);
  const protTip = tipColour(FILL_PROT_STOPS, Math.min(pp, 1), 1);

  const kcalInkR = contrastRatio(heroBg.kcalInk, heroBg.lightestCss);
  const protInkR = contrastRatio(heroBg.protInk, heroBg.lightestCss);
  const kcalTipR = contrastRatio(kcalTip, heroBg.lightestCss);
  const protTipR = contrastRatio(protTip, heroBg.lightestCss);

  assert(kcalInkR >= 4.5, `hero kcal status contrast ≥4.5 @${label} (got ${kcalInkR.toFixed(2)})`);
  assert(protInkR >= 4.5, `hero prot status contrast ≥4.5 @${label} (got ${protInkR.toFixed(2)})`);
  assert(kcalTipR >= 3, `hero kcal tip contrast ≥3 @${label} (got ${kcalTipR.toFixed(2)} tip=${kcalTip})`);
  assert(protTipR >= 3, `hero prot tip contrast ≥3 @${label} (got ${protTipR.toFixed(2)} tip=${protTip})`);
}

async function shotHero(page, name) {
  await hideToasts(page);
  const dest = path.join(SHOTS, name);
  const hero = page.locator('#calorie-today-card .ctc-goal-hero');
  if (await hero.count()) {
    await hero.screenshot({ path: dest });
  } else {
    await page.locator('#calorie-today-card').screenshot({ path: dest });
  }
  console.log('shot:', dest);
  return dest;
}

function composeContactSheet(paths, outPath) {
  if (!paths.length) return false;
  try {
    spawnSync('magick', ['montage', ...paths, '-tile', '4x', '-geometry', '+4+4', outPath], { stdio: 'ignore' });
    if (fs.existsSync(outPath)) { console.log('shot:', outPath); return true; }
  } catch { /* */ }
  const py = `
from PIL import Image
paths = ${JSON.stringify(paths)}
imgs = [Image.open(p) for p in paths]
if not imgs: raise SystemExit(1)
cols = min(4, len(imgs))
w, h = imgs[0].size
rows = (len(imgs) + cols - 1) // cols
out = Image.new('RGB', (cols * w + (cols - 1) * 4, rows * h + (rows - 1) * 4), (20, 40, 30))
for i, im in enumerate(imgs):
    r, c = divmod(i, cols)
    out.paste(im.resize((w, h)), (c * (w + 4), r * (h + 4)))
out.save(${JSON.stringify(outPath)})
print('ok')
`;
  const r = spawnSync('python3', ['-c', py], { encoding: 'utf8' });
  if (r.status === 0 && fs.existsSync(outPath)) {
    console.log('shot:', outPath);
    return true;
  }
  console.log('skip contact sheet:', r.stderr?.slice(0, 120) || '');
  return false;
}

function parseBgSizeWidth(bgSize) {
  // e.g. "187.5px 8px" or "100% 100%"
  const m = String(bgSize || '').match(/^([\d.]+)px/);
  return m ? Number(m[1]) : NaN;
}

async function assertCase(page, caseId, c, { width, colorScheme, label }) {
  const scheme = colorScheme === 'dark' ? 'dark' : 'light';
  const kp = c.kcal / GOAL_KCAL;
  const pp = c.prot / GOAL_PROT;
  const expectKcalInk = sampleGoalInk(GOAL_INK_KCAL, kp);
  const expectProtInk = sampleGoalInk(GOAL_INK_PROT, pp);

  const snap = await page.evaluate(() => {
    const bal = document.getElementById('calorie-today-bal');
    const prot = document.getElementById('calorie-today-prot');
    const kcalFill = document.getElementById('calorie-today-kcal-bar-fill');
    const protFill = document.getElementById('calorie-today-prot-bar-fill');
    const kcalBar = document.getElementById('calorie-today-kcal-bar');
    const protBar = document.getElementById('calorie-today-prot-bar');
    const kcalStatus = document.getElementById('calorie-today-kcal-status');
    const protStatus = document.getElementById('calorie-today-prot-status');
    const balMeta = document.getElementById('calorie-today-bal-meta')?.textContent || '';
    const protMeta = document.getElementById('calorie-today-prot-meta')?.textContent || '';
    const kcalCol = bal?.getBoundingClientRect();
    const protCol = prot?.getBoundingClientRect();
    const kcalStatusR = kcalStatus?.getBoundingClientRect();
    const protStatusR = protStatus?.getBoundingClientRect();
    const kcalCs = getComputedStyle(kcalFill);
    const protCs = getComputedStyle(protFill);
    const countStops = (img) => (String(img).match(/#|rgb|hsl|var\(/gi) || []).length;
    return {
      balMeta,
      protMeta,
      kcalMax: kcalBar?.getAttribute('aria-valuemax'),
      protMax: protBar?.getAttribute('aria-valuemax'),
      balClass: bal?.className || '',
      protClass: prot?.className || '',
      protIsOver: !!prot?.classList.contains('is-over'),
      kcalGoalP: bal?.style.getPropertyValue('--goal-p') || '',
      protGoalP: prot?.style.getPropertyValue('--goal-p') || '',
      kcalGoalInk: bal?.style.getPropertyValue('--goal-ink') || '',
      protGoalInk: prot?.style.getPropertyValue('--goal-ink') || '',
      kcalFillImg: kcalCs.backgroundImage,
      protFillImg: protCs.backgroundImage,
      kcalFillSize: kcalCs.backgroundSize,
      protFillSize: protCs.backgroundSize,
      kcalFillStops: countStops(kcalCs.backgroundImage),
      protFillStops: countStops(protCs.backgroundImage),
      kcalInk: getComputedStyle(kcalStatus).color,
      protInk: getComputedStyle(protStatus).color,
      kcalText: kcalStatus?.textContent || '',
      protText: protStatus?.textContent || '',
      kcalBefore: getComputedStyle(kcalStatus, '::before').content || '',
      protBefore: getComputedStyle(protStatus, '::before').content || '',
      barW: kcalBar?.clientWidth || 0,
      kcalFillW: kcalFill?.getBoundingClientRect().width || 0,
      protBarW: protBar?.clientWidth || 0,
      protFillW: protFill?.getBoundingClientRect().width || 0,
      kcalStatusRight: kcalStatusR?.right ?? 0,
      protStatusRight: protStatusR?.right ?? 0,
      kcalColRight: kcalCol?.right ?? 0,
      protColRight: protCol?.right ?? 0,
      vw: window.innerWidth,
    };
  });

  const goalOk = (snap.balMeta.includes('2000') || snap.kcalMax === '2000')
    && (snap.protMeta.includes('170') || snap.protMax === '170');
  assert(goalOk, `${label} eatGoal 2000/170 (meta='${snap.balMeta}'/'${snap.protMeta}' max=${snap.kcalMax}/${snap.protMax})`);

  assert(!TONE_CLASS_RE.test(snap.balClass), `${label} no kcal-tone-* (got '${snap.balClass}')`);
  assert(!TONE_CLASS_RE.test(snap.protClass), `${label} no prot-tone-* (got '${snap.protClass}')`);
  assert(!snap.protIsOver, `${label} protein never is-over`);

  assert(snap.kcalFillImg.includes('linear-gradient'), `${label} kcal fill linear-gradient`);
  assert(snap.protFillImg.includes('linear-gradient'), `${label} prot fill linear-gradient`);
  assert(snap.kcalFillStops >= 4, `${label} kcal ≥4 colour stops (got ${snap.kcalFillStops})`);
  assert(snap.protFillStops >= 4, `${label} prot ≥4 colour stops (got ${snap.protFillStops})`);

  const clampK = Math.min(Math.max(1, kp), 1.25);
  const expectKcalSize = snap.barW * 1.25 / clampK;
  const expectProtSize = snap.protBarW;
  const kcalSizeW = parseBgSizeWidth(snap.kcalFillSize);
  const protSizeW = parseBgSizeWidth(snap.protFillSize);
  assert(Math.abs(kcalSizeW - expectKcalSize) <= 2,
    `${label} kcal bg-size ±2px (got ${kcalSizeW} expect ${expectKcalSize.toFixed(2)} size='${snap.kcalFillSize}')`);
  assert(Math.abs(protSizeW - expectProtSize) <= 2,
    `${label} prot bg-size ±2px (got ${protSizeW} expect ${expectProtSize} size='${snap.protFillSize}')`);

  const expectKcalFillW = snap.barW * Math.min(kp, 1);
  const expectProtFillW = snap.protBarW * Math.min(pp, 1);
  assert(Math.abs(snap.kcalFillW - expectKcalFillW) <= 2,
    `${label} kcal fill width ±2px (delta=${Math.abs(snap.kcalFillW - expectKcalFillW).toFixed(2)})`);
  assert(Math.abs(snap.protFillW - expectProtFillW) <= 2,
    `${label} prot fill width ±2px (delta=${Math.abs(snap.protFillW - expectProtFillW).toFixed(2)})`);

  const goalPKcal = Number(snap.kcalGoalP);
  const goalPProt = Number(snap.protGoalP);
  assert(Math.abs(goalPKcal - kp) <= 0.001, `${label} --goal-p kcal ${kp} (got ${snap.kcalGoalP})`);
  assert(Math.abs(goalPProt - pp) <= 0.001, `${label} --goal-p prot ${pp} (got ${snap.protGoalP})`);

  assert(snap.kcalInk === expectKcalInk, `${label} kcal ink ${expectKcalInk} (got ${snap.kcalInk})`);
  assert(snap.protInk === expectProtInk, `${label} prot ink ${expectProtInk} (got ${snap.protInk})`);
  assert(snap.kcalGoalInk === expectKcalInk || !snap.kcalGoalInk,
    `${label} --goal-ink kcal set (got ${snap.kcalGoalInk})`);
  assert(snap.protGoalInk === expectProtInk || !snap.protGoalInk,
    `${label} --goal-ink prot set (got ${snap.protGoalInk})`);

  if (kp < 1) {
    assert(snap.kcalText.includes('เหลือ'), `${label} kcal status เหลือ (got '${snap.kcalText}')`);
  } else if (kp === 1) {
    assert(snap.kcalText.includes('ถึงเป้าแล้ว'), `${label} kcal status ถึงเป้าแล้ว (got '${snap.kcalText}')`);
  } else {
    assert(snap.kcalText.includes('เกิน'), `${label} kcal status เกิน (got '${snap.kcalText}')`);
  }
  if (pp < 1) {
    assert(snap.protText.includes('อีก'), `${label} prot status อีก (got '${snap.protText}')`);
  } else {
    assert(snap.protText.includes('ถึงเป้าแล้ว'), `${label} prot status ถึงเป้าแล้ว (got '${snap.protText}')`);
  }

  if (pp >= 1) {
    assert(snap.protBefore.includes('✓'), `${label} prot ::before ✓ (got ${snap.protBefore})`);
  } else {
    assert(!snap.protBefore.includes('✓'), `${label} prot ::before no ✓ (got ${snap.protBefore})`);
  }
  assert(!snap.kcalBefore.includes('✓'), `${label} kcal never ✓ (got ${snap.kcalBefore})`);

  await assertHeroInk(page, label, c, scheme);

  assert(snap.kcalStatusRight <= snap.kcalColRight + 0.5, `${label} kcal status in col`);
  assert(snap.protStatusRight <= snap.protColRight + 0.5, `${label} prot status in col`);
  assert(snap.kcalStatusRight <= snap.vw + 0.5, `${label} kcal status in viewport`);
  assert(snap.protStatusRight <= snap.vw + 0.5, `${label} prot status in viewport`);

  const audit = await auditOverflowAndType(page, ['#calorie-today-card'], width);
  assert(audit.tiny.length === 0, `${label} card text ≥12px (tiny=${JSON.stringify(audit.tiny)})`);
  assert(audit.overflow.length === 0, `${label} card no overflow (got=${JSON.stringify(audit.overflow)})`);

  return { kcalInk: snap.kcalInk, protInk: snap.protInk, kp, pp };
}

async function runCase(browserEngine, caseId, c, { width, height, colorScheme, device, takeShot = false } = {}) {
  const label = `${caseId}@${width}x${height}-${colorScheme}${device ? '-webkit' : ''}`;
  const localData = exampleLocalData({ meals: c.meals });
  const { context, page } = await boot(browserEngine, localData, { width, height, colorScheme, device });
  try {
    await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await waitReady(page);
    await openLog(page);
    // App hardcodes body.light; force dark tokens for scheme checks (hero stays dark green).
    // Wait past transition (0.18s) so computed rgb / background-size settle.
    if (colorScheme === 'dark') {
      await page.evaluate(() => document.body.classList.remove('light'));
      await page.waitForTimeout(300);
    } else {
      await page.waitForTimeout(300);
    }
    const ink = await assertCase(page, caseId, c, { width, colorScheme, label });
    let shotPath = null;
    if (takeShot) {
      shotPath = await shotHero(page, `${caseId}-${width}-${colorScheme}.png`);
    }
    return { page, context, shotPath, ink };
  } catch (err) {
    await context.close().catch(() => {});
    throw err;
  }
}

async function liveRepaintCheck(browserEngine) {
  const label = 'live-repaint P30→P120';
  const localData = exampleLocalData({ meals: CASES.P30.meals });
  const { context, page } = await boot(browserEngine, localData, {
    width: 390, height: 844, colorScheme: 'light',
  });
  try {
    await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await waitReady(page);
    await openLog(page);
    await page.waitForTimeout(300);
    await assertCase(page, 'P30', CASES.P30, { width: 390, colorScheme: 'light', label: `${label}-before` });

    // Meal slots merge by per-slot mealsAt (not day.updatedAt). Bump mealsAt
    // past the seeded stamps so remote P120 wins over in-memory P30.
    const switched = await page.evaluate(({ dateKey, mealsD, stamp }) => {
      try {
        const raw = localStorage.getItem('pnote_local_data');
        const data = JSON.parse(raw);
        const day = data?.calorie?.days?.find((d) => d.date === dateKey);
        if (!day) return { ok: false, reason: 'no-day' };
        day.meals = mealsD;
        day.mealsAt = mealsD.map(() => stamp);
        day.updatedAt = stamp;
        data.calorie.updatedAt = stamp;
        data.updatedAt = stamp;
        localStorage.setItem('pnote_local_data', JSON.stringify(data));
        const hook = window.__PNOTE_SYNC_TEST__;
        if (!hook?.setRemote || !hook?.deliverNow) return { ok: false, reason: 'no-hook' };
        hook.setRemote(data);
        hook.deliverNow();
        return { ok: true };
      } catch (e) {
        return { ok: false, reason: String(e) };
      }
    }, { dateKey: DATE_KEY, mealsD: CASES.P120.meals, stamp: '2026-11-30T05:00:00.000Z' });

    if (!switched.ok) {
      assert(false, `${label} switch failed: ${switched.reason}`);
      return;
    }
    await page.waitForFunction(() => {
      const bal = document.getElementById('calorie-today-bal');
      return Number(bal?.style.getPropertyValue('--goal-p') || 0) >= 1.19;
    }, null, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(200);
    const after = await page.evaluate(() => {
      const bal = document.getElementById('calorie-today-bal');
      const prot = document.getElementById('calorie-today-prot');
      return {
        kcalP: bal?.style.getPropertyValue('--goal-p') || '',
        protP: prot?.style.getPropertyValue('--goal-p') || '',
        balClass: bal?.className || '',
        protClass: prot?.className || '',
      };
    });
    const expectK = CASES.P120.kcal / GOAL_KCAL;
    const expectP = CASES.P120.prot / GOAL_PROT;
    assert(Math.abs(Number(after.kcalP) - expectK) <= 0.001,
      `${label} --goal-p kcal → ${expectK} (got ${after.kcalP})`);
    assert(Math.abs(Number(after.protP) - expectP) <= 0.001,
      `${label} --goal-p prot → ${expectP} (got ${after.protP})`);
    assert(!TONE_CLASS_RE.test(after.balClass) && !TONE_CLASS_RE.test(after.protClass),
      `${label} no tone-class swap`);
  } finally {
    await context.close().catch(() => {});
  }
}

function assertMonotonicWarming(series, channelIdx, name) {
  for (let i = 1; i < series.length; i += 1) {
    const prev = rgbTuple(series[i - 1].ink)[channelIdx];
    const cur = rgbTuple(series[i].ink)[channelIdx];
    assert(cur <= prev + 0.5,
      `${name} monotonic warming ${series[i - 1].id}→${series[i].id} ch${channelIdx} ${prev}→${cur}`);
  }
}

let base = '';

async function main() {
  const { server, base: b } = await startServer();
  base = b;
  console.log('serving', base);

  const browser = await chromium.launch({ headless: true });
  const shotPaths = [];
  const viewports = [
    { width: 390, height: 844 },
    { width: 430, height: 932 },
  ];
  const schemes = ['light', 'dark'];
  /** Collect ink samples at 390 light for continuity across P30..P120. */
  const kcalSeries = [];
  const protSeries = [];

  try {
    for (const vp of viewports) {
      for (const scheme of schemes) {
        for (const [caseId, c] of Object.entries(CASES)) {
          const takeShot = vp.width === 390;
          const { context, shotPath, ink } = await runCase(browser, caseId, c, {
            ...vp,
            colorScheme: scheme,
            takeShot,
          });
          if (shotPath) shotPaths.push(shotPath);
          if (vp.width === 390 && scheme === 'light'
            && ['P30', 'P60', 'P90', 'P100', 'P120'].includes(caseId)) {
            kcalSeries.push({ id: caseId, ink: ink.kcalInk });
            protSeries.push({ id: caseId, ink: ink.protInk });
          }
          await context.close();
        }
      }
    }

    // Continuity: status colours warm across the ladder.
    // Kcal ink table white→yellow→peach→coral: green falls for the whole climb;
    // blue falls through the yellow band (P30→P90) then rises into peach/coral
    // (by design of GOAL_INK_KCAL stops 1.00/#FFE0B8 and 1.25/#FFDAD3).
    // Protein ink clamps at 1.0 so P100===P120; red falls up to the goal stop.
    const uniqueK = new Set(kcalSeries.map((s) => s.ink));
    assert(uniqueK.size === 5, `kcal status colours differ P30..P120 (got ${uniqueK.size}: ${[...uniqueK]})`);
    const protToGoal = protSeries.filter((s) => s.id !== 'P120');
    const uniqueP = new Set(protToGoal.map((s) => s.ink));
    assert(uniqueP.size === 4, `prot status colours differ P30..P100 (got ${uniqueP.size}: ${[...uniqueP]})`);
    const p100 = protSeries.find((s) => s.id === 'P100');
    const p120 = protSeries.find((s) => s.id === 'P120');
    assert(p100 && p120 && p100.ink === p120.ink, `prot P120 clamps to P100 ink (${p100?.ink})`);
    assertMonotonicWarming(kcalSeries, 1, 'kcal green↓');
    assertMonotonicWarming(kcalSeries.filter((s) => ['P30', 'P60', 'P90'].includes(s.id)), 2, 'kcal blue↓ to P90');
    assertMonotonicWarming(protSeries, 0, 'prot red↓');

    await liveRepaintCheck(browser);

    // Optional WebKit iPhone 15 Pro Max: P90 + P120 @ light
    let wk;
    try {
      wk = await webkit.launch({ headless: true });
    } catch (err) {
      console.log('skip WebKit (unavailable):', String(err).slice(0, 120));
    }
    if (wk) {
      try {
        const device = devices?.['iPhone 15 Pro Max'];
        if (!device) {
          console.log('skip WebKit: devices[iPhone 15 Pro Max] missing');
        } else {
          for (const caseId of ['P90', 'P120']) {
            const { context } = await runCase(wk, caseId, CASES[caseId], {
              width: 430,
              height: 932,
              colorScheme: 'light',
              device,
            });
            await context.close();
          }
        }
      } finally {
        await wk.close().catch(() => {});
      }
    }

    composeContactSheet(shotPaths, path.join(SHOTS, 'contact-sheet.png'));
  } finally {
    await browser.close().catch(() => {});
    server.close();
  }

  if (failed) {
    console.error(`\n${failed} failure(s)`);
    process.exit(1);
  }
  console.log('\nAll goal-gradient-392 checks passed');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
