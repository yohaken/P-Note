/**
 * Shared seed + helpers for Build 376 Phase 1 before/after scripts.
 * Fake remote only. Clock via pin-page-clock (never page.clock).
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { pinDateInit, repinPageDate } from './pin-page-clock.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const FRONTEND = path.join(ROOT, 'frontend');
export const SHOTS = process.env.PNOTE_SHOTS_DIR
  ? path.resolve(ROOT, process.env.PNOTE_SHOTS_DIR)
  : path.join(ROOT, '.tmp-artifacts/b376-plan/shots');
fs.mkdirSync(SHOTS, { recursive: true });

export const PINNED_ISO = '2026-11-30T04:00:00.000Z';
export const DATE_KEY = '2026-11-30';
export const YDAY = '2026-11-29';

export const ALLOW_X_SCROLL = [
  '.ctc-chips',
  '.ctc-meals',
  '.calorie-table .cal-meals-fit',
  '.mphoto-chips',
  '#muscle-scroll',
  '.lab-table-scroll',
];

/** 64×64 solid green PNG (inline; never hits Storage). */
export const FAKE_PNG_DATA_URL = 'data:image/png;base64,'
  + 'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAhUlEQVR4nO3BMQEAAADCoPVPbQl'
  + 'PoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'
  + 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'
  + 'AAAAOBvAqYAAXgV4xQAAAAASUVORK5CYII=';

/** All roots with children (incl. solo แขนหลัง/ต้นขาหลัง — still foldable in open-id logic). */
export const FOLDABLE_GROUP_IDS = [
  'bg-chest', 'bg-back', 'bg-shoulders', 'bg-biceps', 'bg-triceps', 'bg-abs',
  'bg-glutes', 'bg-quads', 'bg-hamstrings', 'bg-calves', 'bg-cardio',
];

export const PHOTO_INDEX = [
  {
    storagePath: 'spaces/test/mphoto/r-chest-upper/2026-11-30.jpg',
    rowId: 'r-chest-upper',
    date: DATE_KEY,
    at: Date.parse(`${DATE_KEY}T10:00:00.000Z`),
    size: 1200,
  },
  {
    storagePath: 'spaces/test/mphoto/r-chest-upper/2026-11-29.jpg',
    rowId: 'r-chest-upper',
    date: YDAY,
    at: Date.parse(`${YDAY}T10:00:00.000Z`),
    size: 1100,
  },
];

const require = createRequire(path.join(ROOT, 'package.json'));
export let chromium; export let webkit; export let devices;
try {
  ({ chromium, webkit, devices } = require('playwright'));
} catch {
  const mod = await import(pathToFileURL(
    '/Users/peerapongyohaken/inews_local/node_modules/playwright/index.js',
  ).href);
  ({ chromium, webkit, devices } = mod);
}

export const BUILD = (fs.readFileSync(path.join(FRONTEND, 'note.html'), 'utf8')
  .match(/pnote-build" content="(\d+)"/) || [])[1] || '?';

function isoAt(dateKey, hh, mm = 0) {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, hh - 7, mm, 0)).toISOString();
}

function daysAgo(n) {
  const [y, m, d] = DATE_KEY.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - n));
  return dt.toISOString().slice(0, 10);
}

/** 375 calorie seed + muscleTree with rest-tone coverage + long names. */
export function exampleLocalData() {
  const at = Date.parse(`${DATE_KEY}T04:00:00.000Z`);
  const cells = {
    [`r-chest-upper|${DATE_KEY}`]: 1,
    [`r-chest-lower|${DATE_KEY}`]: 1,
    [`r-serratus|${DATE_KEY}`]: 2,
    [`r-lats|${daysAgo(3)}`]: 1,
    [`r-mid-back|${daysAgo(3)}`]: 1,
    [`r-delt-front|${daysAgo(4)}`]: 1,
    [`r-delt-side|${daysAgo(4)}`]: 1,
    [`r-biceps|${daysAgo(1)}`]: 1,
    [`r-glutes|${daysAgo(2)}`]: 1,
    [`r-quads|${daysAgo(5)}`]: 1,
    [`r-calves|${daysAgo(26)}`]: 1,
    [`bg-cardio-0|${DATE_KEY}`]: 200,
    [`bg-cardio-2|${daysAgo(3)}`]: 180,
  };
  return {
    version: 9,
    updatedAt: `${DATE_KEY}T04:00:00.000Z`,
    tags: [], notes: [], workspaces: [], notepads: [], homePins: [], homePinsAt: '',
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
          meals: ['580,3', '260,54', '600,128'],
          mealsAt: [isoAt(DATE_KEY, 9, 21), isoAt(DATE_KEY, 12, 30), isoAt(DATE_KEY, 19, 5)],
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
      muscleTree: {
        nodes: [],
        cells,
        sets: {
          [`r-lats|${daysAgo(3)}`]: { v: '3*10x60', at },
        },
        groupNames: {
          'bg-calves': { name: 'กล้ามน่องและข้อเท้าด้านหลังทั้งสองข้าง', at },
        },
        regionNames: {
          tibialis: { name: 'กล้ามหน้าแข้งด้านนอกทั้งซ้ายและขวา', at },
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

export function startServer() {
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

export async function installSyncHook(context, localData, { filesStats } = {}) {
  await context.addInitScript(pinDateInit, { pinnedIso: PINNED_ISO });
  await context.addInitScript((defaults) => {
    const remoteStore = { payload: JSON.parse(JSON.stringify(defaults.localData)) };
    const watchers = [];
    let deliverTimer = null;
    const stats = { blockedExternal: 0, uploadThrows: 0, deleteThrows: 0 };
    const photos = JSON.parse(JSON.stringify(defaults.photos));
    window.__PNOTE_SYNC_TEST__ = {
      skipAuth: true,
      online: true,
      filesStats: stats,
      getUser: () => ({
        uid: 'google-owner',
        email: 'yohaken@gmail.com',
        emailVerified: true,
        isAnonymous: false,
        providerId: 'google.com',
        providerData: [{ providerId: 'google.com', email: 'yohaken@gmail.com' }],
      }),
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
      filesFetchJson: async (url, opts) => {
        const u = String(url || '');
        const method = String(opts?.method || 'GET').toUpperCase();
        if (u.includes('upload-url') || (method !== 'GET' && u.includes('muscle-photos'))) {
          stats.uploadThrows += 1;
          throw new Error('upload_blocked_in_test');
        }
        if (u.includes('files/delete') || (method === 'DELETE')) {
          stats.deleteThrows += 1;
          throw new Error('delete_blocked_in_test');
        }
        if (u.includes('muscle-photos')) {
          return { photos: JSON.parse(JSON.stringify(photos)) };
        }
        if (u.includes('download-url') || u.includes('files/download')) {
          return { downloadUrl: defaults.fakePng, expiresInSec: 600 };
        }
        throw new Error(`files_blocked_in_test:${u.slice(0, 80)}`);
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
      localStorage.setItem('pnote_muscle_collapsed', JSON.stringify(defaults.collapsed));
      localStorage.setItem('pnote_mphoto_index', JSON.stringify(defaults.photos));
    } catch { /* */ }
  }, {
    localData,
    build: BUILD,
    photos: PHOTO_INDEX,
    collapsed: FOLDABLE_GROUP_IDS,
    fakePng: FAKE_PNG_DATA_URL,
  });
  if (filesStats) {
    // filled after page load via page.evaluate
  }
}

export async function waitReady(page) {
  await repinPageDate(page, PINNED_ISO);
  await page.waitForFunction(
    () => document.documentElement.dataset.pnoteHydrated === '1' && window.__PNOTE_SYNC_TEST__?.app,
    null,
    { timeout: 20000 },
  );
  await page.waitForFunction(() => window.__PNOTE_SYNC_TEST__.app.cloudHydrated(), null, { timeout: 15000 });
}

export async function hideToasts(page) {
  await page.evaluate(() => {
    const action = document.getElementById('action-toast');
    if (action) { action.hidden = true; action.classList.remove('visible'); }
    const sync = document.getElementById('sync-saved-overlay');
    if (sync) sync.hidden = true;
  });
}

export async function shot(page, name) {
  await hideToasts(page);
  const dest = path.join(SHOTS, name);
  await page.screenshot({ path: dest, fullPage: false });
  console.log('shot:', dest);
  return dest;
}

export async function openMuscle(page) {
  await page.click('#dock-calorie-muscle-btn');
  await page.waitForSelector('#calorie-muscle-sheet:not([hidden])', { timeout: 10000 });
  await page.waitForSelector('#muscle-table tbody tr.mt-row', { timeout: 10000 });
}

/** Scroll so #muscle-scroll top sits just under the sticky topbar. */
export async function scrollTableIntoView(page) {
  await page.evaluate(() => {
    const host = document.getElementById('muscle-scroll');
    const topbar = document.querySelector('.topbar, #board-topbar');
    if (!host) return;
    const topH = topbar ? topbar.getBoundingClientRect().height : 0;
    const y = window.scrollY + host.getBoundingClientRect().top - topH - 4;
    window.scrollTo(0, Math.max(0, y));
    host.scrollTop = 0;
    host.scrollLeft = 0;
  });
  await page.waitForTimeout(80);
}

/** Tap a name button via DOM click (sticky name column can steal Playwright hit-tests). */
export async function tapNameBtn(page, nodeId) {
  const ok = await page.evaluate((id) => {
    const host = document.getElementById('muscle-scroll');
    const btn = document.querySelector(`.mt-name-btn[data-node-id="${CSS.escape(id)}"]`);
    if (!btn) return false;
    if (host) {
      const hr = host.getBoundingClientRect();
      const br = btn.getBoundingClientRect();
      const thead = host.querySelector('thead');
      const headH = thead ? thead.getBoundingClientRect().height : 0;
      if (br.top < hr.top + headH + 2 || br.bottom > hr.bottom - 2) {
        host.scrollTop += br.top - (hr.top + headH + 8);
      }
    }
    btn.click();
    return true;
  }, nodeId);
  if (!ok) throw new Error(`tapNameBtn: missing ${nodeId}`);
  await page.waitForTimeout(60);
}

export async function boot(browserEngine, localData, {
  width = 390, height = 844, colorScheme = 'light', device,
} = {}) {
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

  // Count + abort live Storage / Firestore / files API. Keep gstatic Firebase SDK (needed to boot).
  const blocked = {
    firebasestorage: 0,
    storageGoogleapis: 0,
    firestoreGoogleapis: 0,
    musclePhotos: 0,
    filesApi: 0,
    other: 0,
  };
  const seen = [];
  page.on('request', (req) => {
    const u = req.url();
    if (u.startsWith('http://127.0.0.1') || u.startsWith('data:') || u.startsWith('blob:')) return;
    if (u.includes('gstatic.com/firebasejs')) return;
    if (u.includes('firebasestorage')) { blocked.firebasestorage += 1; seen.push(u); return; }
    if (u.includes('storage.googleapis')) { blocked.storageGoogleapis += 1; seen.push(u); return; }
    if (u.includes('firestore.googleapis')) { blocked.firestoreGoogleapis += 1; seen.push(u); return; }
    if (u.includes('/muscle-photos')) { blocked.musclePhotos += 1; seen.push(u); return; }
    if (u.includes('/files/')) { blocked.filesApi += 1; seen.push(u); return; }
  });
  await page.route(/firebasestorage|storage\.googleapis|firestore\.googleapis/, async (route) => {
    const u = route.request().url();
    if (u.includes('firebasestorage')) blocked.firebasestorage += 1;
    else if (u.includes('storage.googleapis')) blocked.storageGoogleapis += 1;
    else if (u.includes('firestore.googleapis')) blocked.firestoreGoogleapis += 1;
    seen.push(u);
    await route.abort();
  });
  page.__pnoteBlockedExternal = () => blocked;
  page.__pnoteBlockedSeen = () => seen;

  return { context, page };
}

export async function applyDarkBody(page) {
  await page.evaluate(() => document.body.classList.remove('light'));
}

export function composePair(beforePath, afterPath, outPath) {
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

export async function auditOverflowAndType(page, rootsSel, viewportW) {
  return page.evaluate(({ rootsSel: sels, allow, vw }) => {
    const roots = sels.map((s) => document.querySelector(s)).filter(Boolean);
    const allowSel = allow.join(', ');
    const skipChrome = (el) => el.matches?.(
      '.sr-only, .cal-date-picker, [aria-hidden="true"], .legal, .title-version, .cal-th-unit, .cal-body-at, .cal-meal-at, .ctn-know-sub',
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

/** Report-only metrics for before shots. */
export async function collectBeforeMetrics(page) {
  return page.evaluate(() => {
    const rows = [...document.querySelectorAll('#muscle-table tbody tr.mt-row')];
    const heights = rows.map((tr) => {
      const th = tr.querySelector('th');
      const tds = [...tr.querySelectorAll('td')].slice(0, 3);
      return {
        id: tr.dataset.nodeId || tr.className,
        thH: th ? th.getBoundingClientRect().height : 0,
        tdHs: tds.map((td) => td.getBoundingClientRect().height),
        nameFs: parseFloat(getComputedStyle(tr.querySelector('.mt-name-text') || tr).fontSize) || 0,
      };
    });
    const cardio = document.querySelector('tr.is-cardio.is-group .mt-name-text');
    const cardioRects = cardio ? cardio.getClientRects().length : 0;
    const mismatches = heights.filter((h) => h.tdHs.some((td) => Math.abs(td - h.thH) > 0.5));
    return {
      rowCount: rows.length,
      heights: heights.slice(0, 20),
      cardioLineCount: cardioRects,
      heightMismatches: mismatches.length,
      docScrollW: document.documentElement.scrollWidth,
      vw: window.innerWidth,
    };
  });
}
