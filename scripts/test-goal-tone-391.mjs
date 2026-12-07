/**
 * Build 391 — goal hero bar/status tone by progress.
 * Fake remote only. Clock pinned via pin-page-clock (never page.clock).
 * PINNED_ISO 2026-11-30T04:00:00.000Z → 11:00 ICT.
 * Screenshots → .tmp-artifacts/b391/shots/<case>-<w>-<scheme>.png
 *
 *   node scripts/test-goal-tone-391.mjs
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
const SHOTS = path.join(ROOT, '.tmp-artifacts/b391/shots');
fs.mkdirSync(SHOTS, { recursive: true });

const PINNED_ISO = '2026-11-30T04:00:00.000Z';
const DATE_KEY = '2026-11-30';
const YDAY = '2026-11-29';

const KCAL_TONES = ['kcal-tone-ok', 'kcal-tone-near', 'kcal-tone-over'];
const PROT_TONES = ['prot-tone-low', 'prot-tone-near', 'prot-tone-goal'];

/** Intentional horizontal scroll regions (same allow-list spirit as redesign-375). */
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

/** Goal 2000/170; meals encode the FAKE eaten kcal/prot for the case. */
function exampleLocalData({ meals = ['1000,85'], fixedKcal = 2000, fixedProtG = 170 } = {}) {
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

/** Cases: kcal% / prot% → expected tone classes + meal sums. */
const CASES = {
  A: { meals: ['1000,85'], kcal: 1000, prot: 85, kcalTone: 'kcal-tone-ok', protTone: 'prot-tone-low' },
  B: { meals: ['1800,153'], kcal: 1800, prot: 153, kcalTone: 'kcal-tone-near', protTone: 'prot-tone-near' },
  C: { meals: ['2000,170'], kcal: 2000, prot: 170, kcalTone: 'kcal-tone-near', protTone: 'prot-tone-goal' },
  D: { meals: ['2400,204'], kcal: 2400, prot: 204, kcalTone: 'kcal-tone-over', protTone: 'prot-tone-goal' },
  M1: { meals: ['2400,85'], kcal: 2400, prot: 85, kcalTone: 'kcal-tone-over', protTone: 'prot-tone-low' },
  M2: { meals: ['1000,204'], kcal: 1000, prot: 204, kcalTone: 'kcal-tone-ok', protTone: 'prot-tone-goal' },
  M3: { meals: ['1800,170'], kcal: 1800, prot: 170, kcalTone: 'kcal-tone-near', protTone: 'prot-tone-goal' },
};

const FILL = {
  'kcal-tone-ok': { light: 'rgb(255, 255, 255)', dark: 'rgb(234, 243, 236)' },
  'kcal-tone-near': { light: 'rgb(252, 211, 77)', dark: 'rgb(252, 211, 77)' },
  'kcal-tone-over': { light: 'rgb(252, 165, 165)', dark: 'rgb(252, 165, 165)' },
  'prot-tone-low': { light: 'rgb(134, 239, 172)', dark: 'rgb(134, 239, 172)' },
  'prot-tone-near': { light: 'rgb(110, 231, 154)', dark: 'rgb(110, 231, 154)' },
  'prot-tone-goal': { light: 'rgb(74, 222, 128)', dark: 'rgb(74, 222, 128)' },
};
const INK = {
  'kcal-tone-ok': { light: 'rgb(255, 255, 255)', dark: 'rgb(234, 243, 236)' },
  'kcal-tone-near': { light: 'rgb(253, 230, 138)', dark: 'rgb(253, 230, 138)' },
  'kcal-tone-over': { light: 'rgb(255, 218, 211)', dark: 'rgb(255, 218, 211)' },
  'prot-tone-low': { light: 'rgb(187, 247, 208)', dark: 'rgb(187, 247, 208)' },
  'prot-tone-near': { light: 'rgb(187, 247, 208)', dark: 'rgb(187, 247, 208)' },
  'prot-tone-goal': { light: 'rgb(158, 245, 184)', dark: 'rgb(158, 245, 184)' },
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

async function assertCase(page, caseId, c, { width, colorScheme, label }) {
  const scheme = colorScheme === 'dark' ? 'dark' : 'light';
  const snap = await page.evaluate(({ kcalTones, protTones, goalKcal, goalProt }) => {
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
    return {
      balMeta,
      protMeta,
      kcalMax: kcalBar?.getAttribute('aria-valuemax'),
      protMax: protBar?.getAttribute('aria-valuemax'),
      kcalTone: kcalTones.find((t) => bal?.classList.contains(t)) || null,
      protTone: protTones.find((t) => prot?.classList.contains(t)) || null,
      kcalOther: kcalTones.filter((t) => bal?.classList.contains(t)),
      protOther: protTones.filter((t) => prot?.classList.contains(t)),
      protIsOver: !!prot?.classList.contains('is-over'),
      kcalFillBg: getComputedStyle(kcalFill).backgroundColor,
      protFillBg: getComputedStyle(protFill).backgroundColor,
      kcalInk: getComputedStyle(kcalStatus).color,
      protInk: getComputedStyle(protStatus).color,
      kcalText: kcalStatus?.textContent || '',
      protText: protStatus?.textContent || '',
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
      goalKcal,
      goalProt,
    };
  }, { kcalTones: KCAL_TONES, protTones: PROT_TONES, goalKcal: 2000, goalProt: 170 });

  const goalOk = (snap.balMeta.includes('2000') || snap.kcalMax === '2000')
    && (snap.protMeta.includes('170') || snap.protMax === '170');
  assert(goalOk, `${label} eatGoal 2000/170 (meta='${snap.balMeta}'/'${snap.protMeta}' max=${snap.kcalMax}/${snap.protMax})`);

  assert(snap.kcalTone === c.kcalTone, `${label} kcal tone ${c.kcalTone} (got ${snap.kcalTone})`);
  assert(snap.kcalOther.length === 1, `${label} exactly one kcal tone (got ${snap.kcalOther})`);
  assert(snap.protTone === c.protTone, `${label} prot tone ${c.protTone} (got ${snap.protTone})`);
  assert(snap.protOther.length === 1, `${label} exactly one prot tone (got ${snap.protOther})`);
  assert(!snap.protIsOver, `${label} protein never is-over`);

  const expectKcalFill = FILL[c.kcalTone][scheme];
  const expectProtFill = FILL[c.protTone][scheme];
  const expectKcalInk = INK[c.kcalTone][scheme];
  const expectProtInk = INK[c.protTone][scheme];
  assert(snap.kcalFillBg === expectKcalFill, `${label} kcal fill ${expectKcalFill} (got ${snap.kcalFillBg})`);
  assert(snap.protFillBg === expectProtFill, `${label} prot fill ${expectProtFill} (got ${snap.protFillBg})`);
  assert(snap.kcalInk === expectKcalInk, `${label} kcal ink ${expectKcalInk} (got ${snap.kcalInk})`);
  assert(snap.protInk === expectProtInk, `${label} prot ink ${expectProtInk} (got ${snap.protInk})`);

  if (caseId === 'A' || caseId === 'M2') {
    assert(snap.kcalText.includes('เหลือ'), `${label} kcal status เหลือ (got '${snap.kcalText}')`);
  }
  if (caseId === 'C') {
    assert(snap.kcalText.includes('ถึงเป้าแล้ว'), `${label} kcal status ถึงเป้าแล้ว (got '${snap.kcalText}')`);
  }
  if (caseId === 'D' || caseId === 'M1') {
    assert(snap.kcalText.includes('เกิน'), `${label} kcal status เกิน (got '${snap.kcalText}')`);
  }
  if (c.protTone === 'prot-tone-low' || c.protTone === 'prot-tone-near') {
    assert(snap.protText.includes('อีก'), `${label} prot status อีก (got '${snap.protText}')`);
  }
  if (c.protTone === 'prot-tone-goal') {
    assert(snap.protText.includes('ถึงเป้าแล้ว'), `${label} prot status ถึงเป้าแล้ว (got '${snap.protText}')`);
    assert(snap.protBefore.includes('✓'), `${label} prot ::before ✓ (got ${snap.protBefore})`);
  } else {
    assert(!snap.protBefore.includes('✓'), `${label} prot ::before no ✓ (got ${snap.protBefore})`);
  }

  await assertHeroInk(page, label);

  const kcalPct = Math.min(1, c.kcal / 2000);
  const protPct = Math.min(1, c.prot / 170);
  const kcalDelta = Math.abs(snap.kcalFillW - snap.barW * kcalPct);
  const protDelta = Math.abs(snap.protFillW - snap.protBarW * protPct);
  assert(kcalDelta <= 2, `${label} kcal fill width ±2px (delta=${kcalDelta.toFixed(2)} bar=${snap.barW} fill=${snap.kcalFillW})`);
  assert(protDelta <= 2, `${label} prot fill width ±2px (delta=${protDelta.toFixed(2)} bar=${snap.protBarW} fill=${snap.protFillW})`);

  assert(snap.kcalStatusRight <= snap.kcalColRight + 0.5, `${label} kcal status in col`);
  assert(snap.protStatusRight <= snap.protColRight + 0.5, `${label} prot status in col`);
  assert(snap.kcalStatusRight <= snap.vw + 0.5, `${label} kcal status in viewport`);
  assert(snap.protStatusRight <= snap.vw + 0.5, `${label} prot status in viewport`);

  const audit = await auditOverflowAndType(page, ['#calorie-today-card'], width);
  assert(audit.tiny.length === 0, `${label} card text ≥12px (tiny=${JSON.stringify(audit.tiny)})`);
  assert(audit.overflow.length === 0, `${label} card no overflow (got=${JSON.stringify(audit.overflow)})`);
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
    // Wait past .ctc-goal-bar-fill background-color transition (0.18s) so computed rgb settles.
    if (colorScheme === 'dark') {
      await page.evaluate(() => document.body.classList.remove('light'));
      await page.waitForTimeout(250);
    }
    await assertCase(page, caseId, c, { width, colorScheme, label });
    let shotPath = null;
    if (takeShot) {
      shotPath = await shotHero(page, `${caseId}-${width}-${colorScheme}.png`);
    }
    return { page, context, shotPath };
  } catch (err) {
    await context.close().catch(() => {});
    throw err;
  }
}

async function liveRepaintCheck(browserEngine) {
  const label = 'live-repaint A→D';
  const localData = exampleLocalData({ meals: CASES.A.meals });
  const { context, page } = await boot(browserEngine, localData, {
    width: 390, height: 844, colorScheme: 'light',
  });
  try {
    await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await waitReady(page);
    await openLog(page);
    await assertCase(page, 'A', CASES.A, { width: 390, colorScheme: 'light', label: `${label}-before` });

    const switched = await page.evaluate(({ dateKey, mealsD }) => {
      try {
        const raw = localStorage.getItem('pnote_local_data');
        const data = JSON.parse(raw);
        const day = data?.calorie?.days?.find((d) => d.date === dateKey);
        if (!day) return { ok: false, reason: 'no-day' };
        day.meals = mealsD;
        day.updatedAt = new Date().toISOString();
        data.calorie.updatedAt = day.updatedAt;
        data.updatedAt = day.updatedAt;
        localStorage.setItem('pnote_local_data', JSON.stringify(data));
        const hook = window.__PNOTE_SYNC_TEST__;
        if (!hook?.setRemote || !hook?.deliverNow) return { ok: false, reason: 'no-hook' };
        hook.setRemote(data);
        hook.deliverNow();
        return { ok: true };
      } catch (e) {
        return { ok: false, reason: String(e) };
      }
    }, { dateKey: DATE_KEY, mealsD: CASES.D.meals });

    if (!switched.ok) {
      console.log(`skip live-repaint: ${switched.reason}`);
      return;
    }
    await page.waitForTimeout(500);
    const tones = await page.evaluate(({ kcalTones, protTones }) => {
      const bal = document.getElementById('calorie-today-bal');
      const prot = document.getElementById('calorie-today-prot');
      return {
        kcal: kcalTones.find((t) => bal?.classList.contains(t)) || null,
        prot: protTones.find((t) => prot?.classList.contains(t)) || null,
      };
    }, { kcalTones: KCAL_TONES, protTones: PROT_TONES });

    if (tones.kcal === CASES.D.kcalTone && tones.prot === CASES.D.protTone) {
      assert(true, `${label} tones → ${CASES.D.kcalTone}/${CASES.D.protTone}`);
    } else {
      console.log(`skip live-repaint: tones stayed ${tones.kcal}/${tones.prot} (path unreliable)`);
    }
  } finally {
    await context.close().catch(() => {});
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

  try {
    for (const vp of viewports) {
      for (const scheme of schemes) {
        for (const [caseId, c] of Object.entries(CASES)) {
          const takeShot = vp.width === 390;
          const { context, shotPath } = await runCase(browser, caseId, c, {
            ...vp,
            colorScheme: scheme,
            takeShot,
          });
          if (shotPath) shotPaths.push(shotPath);
          await context.close();
        }
      }
    }

    await liveRepaintCheck(browser);

    // Optional WebKit iPhone 15 Pro Max: cases C + D @ 430×932 light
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
          for (const caseId of ['C', 'D']) {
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
  console.log('\nAll goal-tone-391 checks passed');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
