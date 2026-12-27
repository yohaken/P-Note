/**
 * Build 403 — read-only nutrition trends and progressive overload.
 * Mock data only. Chromium + WebKit, 390x844 and 430x932, light and dark.
 *
 *   node scripts/test-trends-overload-403.mjs
 *   ONLY=unit | ONLY=chromium | ONLY=webkit
 *   QUICK=1 — first viewport/theme only
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, '.tmp-artifacts/trends-403');
fs.mkdirSync(OUT, { recursive: true });
process.env.PNOTE_SHOTS_DIR ||= '.tmp-artifacts/trends-403';

const {
  chromium, webkit, exampleLocalData, startServer, installSyncHook, waitReady,
  hideToasts, DATE_KEY, FAKE_PNG_DATA_URL, PHOTO_INDEX,
} = await import('./muscle-376-fixture.mjs');
const T = await import('../frontend/js/trends-403.js');
const { resolveNutritionGoals, normalizeCalorie } = await import('../frontend/js/calorie.js');

const results = {};
let group = 'unit';
function check(cond, msg, detail = '') {
  results[group] ||= { pass: 0, fail: 0 };
  if (cond) {
    results[group].pass += 1;
    console.log(`ok: [${group}] ${msg}`);
  } else {
    results[group].fail += 1;
    console.log(`FAIL: [${group}] ${msg}${detail !== '' ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`);
  }
}

function ago(n) {
  const d = new Date(`${DATE_KEY}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}
const near = (a, b, eps = 0.001) => a != null && b != null && Math.abs(a - b) <= eps;
const fmt = (n, digits = 1) => Number(n.toFixed(digits)).toLocaleString('en-US', { maximumFractionDigits: digits });

const BENCH = 'm:Bench Press';
const SQUAT = 'm:สควอท';
const PULL = 'm:ดึงข้อ';
const PLANK = 'm:แพลงก์';
const OLD = 'm:เดดลิฟต์';

function seed() {
  const base = exampleLocalData();
  const c = base.calorie;
  c.days = [];
  for (let i = 119; i >= 0; i -= 1) {
    const date = ago(i);
    const day = { id: `day-${date}`, date, updatedAt: `${date}T04:00:00.000Z`, meals: [] };
    if (i % 11 !== 5) {
      const p = [48, 55, 60, 52, 58, 45][i % 6];
      day.meals = [`${520 + (i % 4) * 40},${p}`, `680,${p + 5}`, `760,${p - 3}`];
      day.mealsAt = [`${date}T01:00:00.000Z`, `${date}T05:00:00.000Z`, `${date}T12:00:00.000Z`];
    }
    if (i % 2 === 0 || i === 1) {
      day.weight = Number((84.2 + i * 0.025 + ((i % 5) - 2) * 0.08).toFixed(1));
      day.weightAt = `${date}T00:30:00.000Z`;
      day.weightMt = `${date}T07:30:00+07:00`;
    }
    c.days.push(day);
  }

  const sets = {};
  const put = (id, i, v) => { sets[`${id}|${ago(i)}`] = { v, at: Date.parse(`${ago(i)}T10:00:00Z`) }; };
  for (let i = 117; i >= 0; i -= 3) {
    const kg = 70 + Math.floor((117 - i) / 12);
    put(BENCH, i, `3*8x${kg - 10}/5x${kg}`);
  }
  put(BENCH, 0, '3*8x75/5x85/0x90');
  for (let i = 113; i >= 1; i -= 4) {
    put(SQUAT, i, `3*5x${90 + Math.floor((113 - i) / 14) * 2.5}`);
  }
  for (let i = 112; i >= 1; i -= 3) {
    const r = 8 + Math.floor((112 - i) / 28);
    put(PULL, i, `${r}x/${r - 1}x/${r - 2}x`);
  }
  put('r-lats', 2, '3*10x60');
  put('r-lats', 9, '3*10x57.5');
  put(PLANK, 4, '2*60s/45s');
  put(OLD, 70, '3*5x120');
  put('m:ดันไหล่เหนือศีรษะ', 6, '3*10x20');
  put('m:ท่าที่ลบ', 3, '');
  put('m:ข้อมูลเสีย', 3, 'not-a-set');
  c.muscleTree = { nodes: [], cells: {}, sets };
  return base;
}

function expectedNutrition(data, days, target = 170) {
  const start = ago(days - 1);
  const rows = data.calorie.days.filter((d) => d.date >= start && d.date <= DATE_KEY)
    .sort((a, b) => a.date.localeCompare(b.date));
  const food = rows.filter((d) => d.meals?.length).map((d) => d.meals.reduce((s, m) => {
    const [c, p] = m.split(',').map(Number);
    return { c: s.c + c, p: s.p + p };
  }, { c: 0, p: 0 }));
  const weights = rows.filter((d) => Number.isFinite(d.weight)).map((d) => d.weight);
  return {
    logged: food.length,
    prot: food.reduce((s, x) => s + x.p, 0) / food.length,
    cal: food.reduce((s, x) => s + x.c, 0) / food.length,
    hits: food.filter((x) => x.p >= target * 0.9).length,
    delta: weights.at(-1) - weights[0],
  };
}

function parseIndependent(v) {
  return v.split('/').map((p) => {
    const m = p.match(/^(?:(\d+)\*)?(\d+)x(\d+(?:\.\d+)?)?$/);
    return m ? { count: Number(m[1] || 1), reps: Number(m[2]), kg: Number(m[3] || 0) } : null;
  }).filter(Boolean);
}

function expectedExercise(data, id, days) {
  const start = ago(days - 1);
  const out = { e1rm: 0, max: 0, volume: 0, sets: 0, sessions: 0 };
  for (const [k, e] of Object.entries(data.calorie.muscleTree.sets)) {
    const bar = k.lastIndexOf('|');
    if (k.slice(0, bar) !== id) continue;
    const date = k.slice(bar + 1);
    if (date < start || date > DATE_KEY || !e.v) continue;
    const parts = parseIndependent(e.v).filter((s) => s.reps > 0);
    if (!parts.length) continue;
    out.sessions += 1;
    for (const s of parts) {
      out.sets += s.count;
      if (s.kg > 0) {
        out.e1rm = Math.max(out.e1rm, s.kg * (1 + s.reps / 30));
        out.max = Math.max(out.max, s.kg);
        out.volume += s.kg * s.reps * s.count;
      }
    }
  }
  return out;
}

function bodyweightTotal(data) {
  let total = 0;
  for (const [k, e] of Object.entries(data.calorie.muscleTree.sets)) {
    if (!k.startsWith(`${PULL}|`)) continue;
    const date = k.slice(k.lastIndexOf('|') + 1);
    if (date < ago(29) || date > DATE_KEY) continue;
    for (const s of parseIndependent(e.v)) total += s.count * s.reps;
  }
  return total;
}

function freeze(o) {
  if (o && typeof o === 'object') {
    Object.values(o).forEach(freeze);
    Object.freeze(o);
  }
  return o;
}

function runUnit() {
  group = 'unit';
  const data = seed();
  const before = JSON.stringify(data);
  const frozen = freeze(structuredClone(data.calorie));
  for (const n of [14, 30, 90]) {
    const a = T.computeNutritionTrends(frozen, n, DATE_KEY);
    const e = expectedNutrition(data, n);
    check(a.logged === e.logged && near(a.avgProt, e.prot) && near(a.avgCal, e.cal)
      && a.hits === e.hits && near(a.weightDelta, e.delta), `nutrition math ${n} days`, { a: [a.logged, a.avgProt, a.avgCal, a.hits, a.weightDelta], e });
  }
  check(T.resolveTrendProteinTarget(frozen, DATE_KEY).target === 170, 'fixed protein target');
  for (const mode of ['classic', 'tdee']) {
    const c = { ...structuredClone(data.calorie), goalMode: mode };
    const norm = normalizeCalorie(c);
    const today = norm.days.find((d) => d.date === DATE_KEY);
    const want = resolveNutritionGoals(norm, today).goalProtG;
    check(T.resolveTrendProteinTarget(c, DATE_KEY).target === want, `${mode} protein target matches app (${want})`);
  }
  const fallback = T.resolveTrendProteinTarget({ goalMode: 'fixed', fixedProtG: null, days: [] }, DATE_KEY);
  check(fallback.target === 165 && fallback.fallback, 'unset fixed target falls back to 165');
  check(T.resolveTrendProteinTarget({}, DATE_KEY).target === 165, 'unset computed target falls back to 165');

  const boundary = T.computeNutritionTrends({
    goalMode: 'fixed', fixedProtG: 100,
    days: [
      { date: ago(0), meals: ['500,90'] },
      { date: ago(1), meals: ['500,89.9'] },
      { date: ago(2), meals: [], weight: 80 },
      { date: ago(14), meals: ['5000,500'] },
      { date: ago(-1), meals: ['5000,500'] },
    ],
  }, 14, DATE_KEY);
  check(boundary.logged === 2 && boundary.hits === 1 && boundary.hitPct === 50, '90% protein boundary and date window');

  const history = T.readExerciseHistory(frozen, DATE_KEY);
  const bench = history.find((e) => e.id === BENCH);
  const p = T.computeExerciseProgress(bench, 30, DATE_KEY);
  const e = expectedExercise(data, BENCH, 30);
  check(near(p.e1rm, 85 * (1 + 5 / 30)) && p.maxWeight === 85 && near(p.volume, e.volume) && p.totalSets === e.sets,
    'weighted session metrics', { p: [p.e1rm, p.maxWeight, p.volume, p.totalSets], e });
  const prev = bench.sessions.filter((s) => s.date >= ago(59) && s.date <= ago(30));
  const prevBest = Math.max(...prev.map((s) => s.e1rm));
  check(near(p.delta, ((p.e1rm - prevBest) / prevBest) * 100), 'delta compares previous equal period');
  const pull = history.find((x) => x.id === PULL);
  check(pull?.kind === 'bodyweight' && T.computeExerciseProgress(pull, 30, DATE_KEY).maxReps === 11, 'bodyweight metrics');
  check(history.find((x) => x.id === 'r-lats')?.name === 'ปีก', 'muscle row id resolves to label');
  check(!history.some((x) => x.id === 'm:ท่าที่ลบ' || x.id === 'm:ข้อมูลเสีย'), 'deleted and corrupt sets ignored');

  const corrupt = {
    days: [null, 3, { date: 'bad' }, { date: '2026-02-31', meals: ['1,1'] }, { date: DATE_KEY, meals: [null, {}, 'oops', '-5,-2'], weight: 'NaN' }],
    muscleTree: { nodes: [null, 4], sets: {
      bad: { v: '10x10' },
      [`m:x|2026-99-99`]: { v: '10x10' },
      [`m:y|${DATE_KEY}`]: null,
      [`m:z|${DATE_KEY}`]: { v: { bad: true } },
      [`m:w|${DATE_KEY}`]: { v: '0x50/garbage' },
      [`m:deleted|${DATE_KEY}`]: { v: '5x50', deleted: true },
    } },
  };
  let safe = true;
  try {
    const n = T.computeNutritionTrends(corrupt, 30, DATE_KEY);
    safe = n.logged === 0 && n.weightDelta == null && T.readExerciseHistory(corrupt, DATE_KEY).length === 0;
    for (const x of [null, undefined, 4, 'x', [], { days: 'bad', muscleTree: { sets: [] } }]) {
      T.computeNutritionTrends(x, 30, DATE_KEY);
      T.readExerciseHistory(x, DATE_KEY);
    }
  } catch (err) {
    safe = false;
    console.log(err);
  }
  check(safe, 'empty and corrupt inputs handled');
  check(JSON.stringify(data) === before && JSON.stringify(frozen) === JSON.stringify(data.calorie), 'calculations leave input unchanged');

  const htmls = fs.readdirSync(path.join(ROOT, 'frontend')).filter((f) => f.endsWith('.html'));
  const metas = htmls.map((f) => fs.readFileSync(path.join(ROOT, 'frontend', f), 'utf8'))
    .map((s) => s.match(/<meta name="pnote-build" content="(\d+)"/)?.[1]).filter(Boolean);
  check(metas.length >= 4 && metas.every((m) => Number(m) >= 403), 'all HTML build metadata updated', metas);
  const stale = [];
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const fp = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(fp);
      else if (/\.(html|js|css)$/.test(ent.name)) {
        for (const m of fs.readFileSync(fp, 'utf8').matchAll(/\?v=(\d+)/g)) {
          if (Number(m[1]) < 403) stale.push(path.relative(ROOT, fp));
        }
      }
    }
  };
  walk(path.join(ROOT, 'frontend'));
  check(stale.length === 0, 'all frontend asset versions updated', [...new Set(stale)]);
}

let baseUrl = '';

async function openApp(browser, data, { width = 390, height = 844, scheme = 'light' } = {}) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'th-TH',
    colorScheme: scheme,
    timezoneId: 'Asia/Bangkok',
  });
  await installSyncHook(context, data);
  await context.addInitScript((photos) => {
    window.__tr = { active: false, writes: [] };
    const log = (kind, detail) => {
      if (window.__tr.active) window.__tr.writes.push(`${kind}: ${String(detail ?? '').slice(0, 160)}`);
    };
    for (const method of ['setItem', 'removeItem', 'clear']) {
      const orig = Storage.prototype[method];
      Storage.prototype[method] = function (...args) {
        log(`storage.${method}`, args[0]);
        return orig.apply(this, args);
      };
    }
    for (const method of ['put', 'add', 'delete', 'clear']) {
      const orig = IDBObjectStore.prototype[method];
      IDBObjectStore.prototype[method] = function (...args) {
        log(`indexedDB.${method}`, this.name);
        return orig.apply(this, args);
      };
    }
    const hook = window.__PNOTE_SYNC_TEST__;
    for (const method of ['commitRemote', 'pushRemoteNotesMerged']) {
      const orig = hook[method];
      hook[method] = function (...args) {
        log(`remote.${method}`, args[0]);
        return orig.apply(this, args);
      };
    }
    const list = JSON.parse(JSON.stringify(photos));
    window.__trPhotos = { list, uploads: 0 };
    const originalFiles = hook.filesFetchJson;
    hook.filesFetchJson = async (url, opts) => {
      const u = String(url || '');
      const method = String(opts?.method || 'GET').toUpperCase();
      if (method !== 'GET') log('files', `${method} ${u}`);
      if (u.includes('upload-url')) {
        const body = JSON.parse(opts?.body || '{}');
        window.__trPhotos.uploads += 1;
        const storagePath = `spaces/test/mphoto/${body.rowId}/${body.date}-new${window.__trPhotos.uploads}.jpg`;
        list.unshift({ storagePath, rowId: body.rowId, date: body.date, at: Date.now(), size: body.size || 1 });
        return { uploadUrl: `${location.origin}/__fake-upload/1`, storagePath, at: Date.now(), maxBytes: 5000000 };
      }
      if (u.includes('muscle-photos')) return { photos: JSON.parse(JSON.stringify(list)) };
      return originalFiles(url, opts);
    };
  }, PHOTO_INDEX);

  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  const network = { active: false, writes: [] };
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`console: ${msg.text()} ${msg.location()?.url || ''}`);
  });
  page.on('request', (req) => {
    if (network.active && !['GET', 'HEAD', 'OPTIONS'].includes(req.method())) {
      network.writes.push(`${req.method()} ${req.url()}`);
    }
  });
  await page.route('**/*', async (route) => {
    const u = route.request().url();
    if (u.includes('/__fake-upload/')) return route.fulfill({ status: 200, body: '' });
    // Emulate Firebase Hosting's config endpoint.
    if (u === `${baseUrl}/__/firebase/init.json`) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    }
    if (u.startsWith(baseUrl) || u.startsWith('data:') || u.startsWith('blob:')) return route.continue();
    if (u.includes('gstatic.com/firebasejs')) return route.continue();
    return route.fulfill({ status: 204, body: '' });
  });
  await page.goto(`${baseUrl}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await waitReady(page);
  await page.evaluate((s) => document.body.classList.toggle('light', s === 'light'), scheme);
  await page.waitForTimeout(500);
  return { context, page, errors, network };
}

async function startTracking(env) {
  await env.page.evaluate(() => {
    window.__tr.before = JSON.stringify(window.__PNOTE_SYNC_TEST__.app.getCalorie());
    window.__tr.remote = JSON.stringify(window.__PNOTE_SYNC_TEST__.getRemote());
    window.__tr.writes = [];
    window.__tr.active = true;
  });
  env.network.writes = [];
  env.network.active = true;
}

async function stopTracking(env, label) {
  await env.page.waitForTimeout(400);
  env.network.active = false;
  const r = await env.page.evaluate(() => {
    window.__tr.active = false;
    return {
      writes: window.__tr.writes,
      same: window.__tr.before === JSON.stringify(window.__PNOTE_SYNC_TEST__.app.getCalorie()),
      remoteSame: window.__tr.remote === JSON.stringify(window.__PNOTE_SYNC_TEST__.getRemote()),
    };
  });
  check(r.writes.length === 0, `${label}: no storage or remote writes`, r.writes);
  check(env.network.writes.length === 0, `${label}: no network writes`, env.network.writes);
  check(r.same && r.remoteSame, `${label}: user data unchanged`);
}

async function tap(page, selector) {
  const loc = page.locator(selector).first();
  await loc.scrollIntoViewIfNeeded();
  await loc.tap();
}

async function audit(page, label) {
  const r = await page.evaluate(() => {
    const vw = window.innerWidth;
    const roots = [...document.querySelectorAll('#calorie-health-sheet .tr-top, #calorie-health-sheet #tr-panel')];
    const tiny = [];
    const small = [];
    const overflow = [];
    for (const root of roots) {
      for (const el of [root, ...root.querySelectorAll('*')]) {
        if (el.closest('[hidden]')) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        const rect = el.getBoundingClientRect();
        if (!rect.width && !rect.height) continue;
        const ownText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        if (ownText || el.matches('input')) {
          let size = parseFloat(cs.fontSize);
          if (el instanceof SVGElement) {
            const svg = el.ownerSVGElement;
            if (svg) size *= svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
          }
          if (size < 11.95) tiny.push({ text: el.textContent.trim().slice(0, 30), size });
        }
        if (el.matches('button, input, select, a, [role="slider"]')) {
          if (rect.width < 43.95 || rect.height < 43.95) {
            small.push({ text: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30), w: rect.width, h: rect.height });
          }
        }
        if (!(el instanceof SVGElement) && (rect.right > vw + 0.5 || rect.left < -0.5)) {
          overflow.push({ cls: String(el.className), left: rect.left, right: rect.right });
        }
      }
    }
    const sheet = document.getElementById('calorie-health-sheet');
    return {
      tiny, small, overflow,
      doc: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
      sheet: sheet.scrollWidth - sheet.clientWidth,
      vw,
    };
  });
  check(r.tiny.length === 0, `${label}: text >= 12px`, r.tiny.slice(0, 8));
  check(r.small.length === 0, `${label}: tap targets >= 44px`, r.small.slice(0, 8));
  check(r.overflow.length === 0 && r.doc <= r.vw && r.body <= r.vw && r.sheet <= 0,
    `${label}: no horizontal overflow`, { overflow: r.overflow.slice(0, 8), doc: r.doc, body: r.body, sheet: r.sheet });
}

async function chartPoint(page, id, date, days) {
  const chart = page.locator(`[data-tr-chart="${id}"]`);
  await chart.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  return chart.evaluate((el, { date, days, today }) => {
    const svg = el.querySelector('svg');
    const r = svg.getBoundingClientRect();
    const w = svg.viewBox.baseVal.width;
    const dual = el.dataset.trChart === 'body';
    const left = 42;
    const right = dual ? 42 : 12;
    const start = Date.parse(`${today}T00:00:00Z`) - (days - 1) * 86400000;
    const i = Math.round((Date.parse(`${date}T00:00:00Z`) - start) / 86400000);
    const x = left + ((i + 0.5) / days) * (w - left - right);
    return { x: r.left + (x / w) * r.width, y: r.top + r.height * 0.5 };
  }, { date, days, today: DATE_KEY });
}

async function crossInfo(page, id) {
  return page.evaluate((chartId) => {
    const el = document.querySelector(`[data-tr-chart="${chartId}"]`);
    return {
      date: el?.dataset.date || '',
      visible: el?.querySelector('.tr-cross')?.getAttribute('visibility') === 'visible',
      text: document.querySelector(`[data-tr-readout="${chartId}"]`)?.textContent.replace(/\s+/g, ' ').trim() || '',
    };
  }, id);
}

async function touchDrag(page, context, browserName, from, to) {
  if (browserName === 'chromium') {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from.x, y: from.y }] });
    for (let i = 1; i <= 5; i += 1) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: from.x + ((to.x - from.x) * i) / 5, y: from.y + ((to.y - from.y) * i) / 5 }],
      });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  } else {
    await page.evaluate(({ from, to }) => {
      const el = document.elementFromPoint(from.x, from.y);
      const fire = (type, p) => el.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch',
        isPrimary: true, clientX: p.x, clientY: p.y, button: 0,
      }));
      fire('pointerdown', from);
      for (let i = 1; i <= 5; i += 1) {
        fire('pointermove', { x: from.x + ((to.x - from.x) * i) / 5, y: from.y });
      }
      fire('pointerup', to);
    }, { from, to });
  }
}

async function screenshot(page, name, selector) {
  await hideToasts(page);
  await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return;
    el.scrollIntoView({ block: 'start' });
    // Leave room below any sticky header.
    const top = document.querySelector('.topbar, #board-topbar');
    const h = top && getComputedStyle(top).position !== 'static' ? top.getBoundingClientRect().height : 0;
    if (h) window.scrollBy(0, -h - 4);
  }, selector);
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(OUT, name) });
}

const kpiText = async (page, id) => (await page.locator(`[data-tr-kpi="${id}"]`).innerText()).replace(/\s+/g, ' ').trim();

async function selectExercise(page, id) {
  const sel = `[data-tr-exercise="${id}"]`;
  if (!(await page.locator(sel).count())) {
    const all = page.locator('[data-tr-action="all-exercises"]');
    if (await all.count()) await tap(page, '[data-tr-action="all-exercises"]');
  }
  await tap(page, sel);
}

async function photoFlow(env, label) {
  const { page } = env;
  await tap(page, '#dock-calorie-muscle-btn');
  await page.waitForSelector('#calorie-muscle-sheet:not([hidden])');
  await page.evaluate((d) => window.__PNOTE_SYNC_TEST__.app.openMuscleDaySheet('r-chest-upper', d), DATE_KEY);
  await page.waitForSelector('[data-sets-photo="album"]', { state: 'visible' });

  const chooserPromise = page.waitForEvent('filechooser');
  await tap(page, '[data-sets-photo="album"]');
  const chooser = await chooserPromise;
  await chooser.setFiles({
    name: 'photo.png',
    mimeType: 'image/png',
    buffer: Buffer.from(FAKE_PNG_DATA_URL.split(',')[1], 'base64'),
  });
  await page.waitForSelector('[data-mphoto-up="upload"]', { state: 'visible' });
  check(true, `${label}: photo add opens preview`);
  await tap(page, '[data-mphoto-up="upload"]');
  await page.waitForSelector('[data-mphoto-up="view"]', { state: 'visible' });
  const saved = await page.evaluate(() => ({
    uploads: window.__trPhotos.uploads,
    index: JSON.parse(localStorage.getItem('pnote_mphoto_index') || '[]'),
  }));
  check(saved.uploads === 1 && saved.index.some((p) => p.storagePath.includes('-new1')), `${label}: photo saved`, saved);
  await tap(page, '[data-mphoto-up="close"]');

  await page.waitForSelector('.sets-photo-thumb', { state: 'visible' });
  await tap(page, '.sets-photo-thumb');
  await page.waitForSelector('#mphoto-overlay:not([hidden]) #mphoto-img', { state: 'visible' });
  await page.waitForFunction(() => {
    const img = document.getElementById('mphoto-img');
    return img && img.complete && img.naturalWidth > 0;
  });
  check(true, `${label}: tapping photo opens viewer`);
  await tap(page, '#mphoto-overlay button[data-close-overlay]');
}

async function runMain(browser, browserName, vp, scheme) {
  const label = `${vp.width} ${scheme}`;
  const data = seed();
  const env = await openApp(browser, data, { ...vp, scheme });
  const { page, context } = env;
  try {
    await startTracking(env);
    await tap(page, '#dock-calorie-health-btn');
    await page.waitForSelector('#calorie-health-sheet:not([hidden]) .tr-tabs');
    check(await page.locator('#tr-summary .chs-goals-section').isVisible(), `${label}: existing summary remains default`);

    await tap(page, '[data-tr-tab="trends"]');
    check(await page.locator('[data-tr-days="30"]').getAttribute('aria-pressed') === 'true', `${label}: default 30 days`);

    for (const n of [30, 14, 90, 30]) {
      await tap(page, `[data-tr-days="${n}"]`);
      const e = expectedNutrition(data, n);
      const prot = await kpiText(page, 'protein');
      const hits = await kpiText(page, 'hits');
      const cal = await kpiText(page, 'calories');
      const weight = await kpiText(page, 'weight');
      check(prot.includes(`${fmt(e.prot)}/ 170`) || prot.replace(/\s/g, '').includes(`${fmt(e.prot)}/170`),
        `${label}: ${n}d average protein`, { prot, expected: e.prot });
      check(hits.includes(`${fmt((e.hits / e.logged) * 100, 0)}%`) && hits.includes(`${e.hits}/${e.logged}`),
        `${label}: ${n}d protein hit rate`, { hits, e });
      check(cal.includes(fmt(e.cal, 0)), `${label}: ${n}d average calories`, { cal, expected: e.cal });
      const delta = Number(e.delta.toFixed(1));
      check(weight.includes(`${delta < 0 ? '−' : delta > 0 ? '+' : ''}${fmt(Math.abs(delta))}`),
        `${label}: ${n}d weight delta`, { weight, delta });
      const bars = await page.locator('[data-tr-chart="protein"] .tr-bar').count();
      check(bars === e.logged, `${label}: ${n}d protein bars`, { bars, logged: e.logged });
    }

    const target = await page.evaluate(() => {
      const line = document.querySelector('[data-tr-chart="protein"] .tr-target');
      return line ? {
        value: line.getAttribute('data-tr-target'),
        dash: getComputedStyle(line).strokeDasharray,
        y: Number(line.getAttribute('y1')),
        y2: Number(line.getAttribute('y2')),
      } : null;
    });
    check(target?.value === '170' && target.dash !== 'none' && target.y === target.y2,
      `${label}: dashed protein target line`, target);

    for (const id of ['protein', 'body']) {
      const a = await chartPoint(page, id, ago(20), 30);
      await page.mouse.move(a.x, a.y);
      let info = await crossInfo(page, id);
      check(info.visible && info.date === ago(20), `${label}: ${id} hover crosshair`, info);

      const b = await chartPoint(page, id, ago(8), 30);
      await touchDrag(page, context, browserName, a, b);
      await page.mouse.move(2, 2);
      info = await crossInfo(page, id);
      const day = data.calorie.days.find((d) => d.date === ago(8));
      const totals = day.meals.reduce((s, m) => {
        const [c, p] = m.split(',').map(Number);
        return { c: s.c + c, p: s.p + p };
      }, { c: 0, p: 0 });
      const dateLabel = `${Number(ago(8).slice(8))}/${Number(ago(8).slice(5, 7))}/2026`;
      const valuesOk = id === 'protein'
        ? info.text.includes(`${fmt(totals.p)} ก.`)
        : info.text.includes(`${fmt(totals.c, 0)} kcal`) && info.text.includes(`${fmt(day.weight)} kg`);
      check(info.visible && info.date === ago(8) && info.text.includes(dateLabel) && valuesOk,
        `${label}: ${id} touch drag persists with exact values`, { info, totals, weight: day.weight });
    }
    await audit(page, `${label} trends`);
    if (browserName === 'chromium' && vp.width === 390 && scheme === 'light') {
      await screenshot(page, 'shot-403-nutrition-trends.png', '#calorie-health-sheet .tr-top');
      await screenshot(page, 'shot-403-nutrition-charts.png', '[data-tr-card="protein"]');
    }

    await tap(page, '[data-tr-tab="overload"]');
    check(await page.locator('[data-tr-selected]').getAttribute('data-tr-selected') === BENCH,
      `${label}: most recent exercise selected first`);

    for (const n of [30, 14, 90]) {
      await tap(page, `[data-tr-days="${n}"]`);
      const e = expectedExercise(data, BENCH, n);
      const vals = {
        e1rm: await page.locator('[data-tr-kpi="e1rm"] .tr-kpi-value').innerText(),
        max: await page.locator('[data-tr-kpi="max"] .tr-kpi-value').innerText(),
        volume: await page.locator('[data-tr-kpi="volume"] .tr-kpi-value').innerText(),
        sets: await page.locator('[data-tr-kpi="sets"] .tr-kpi-value').innerText(),
      };
      const firstNum = (s) => Number(s.trim().split(/\s/)[0].replace(/,/g, ''));
      check(near(firstNum(vals.e1rm), Number(e.e1rm.toFixed(1)), 0.051)
        && firstNum(vals.max) === e.max
        && firstNum(vals.volume) === Math.round(e.volume)
        && firstNum(vals.sets) === e.sets,
      `${label}: ${n}d exercise metrics`, { vals, e });
    }
    await tap(page, '[data-tr-days="30"]');
    const pr = await page.locator('[data-tr-pr]').innerText();
    check(pr.includes('PR ล่าสุด: 85 kg') && pr.includes('e1RM 99.2 kg'), `${label}: PR badge`, pr);
    const delta = await page.locator('[data-tr-delta]').innerText();
    check(/▲ \+\d/.test(delta), `${label}: positive trend badge`, delta);

    for (const [metric, expected] of [
      ['e1rm', '99.2 kg'],
      ['max', '85 kg'],
      ['volume', `${fmt(3 * 8 * 75 + 5 * 85, 0)} kg`],
    ]) {
      await tap(page, `[data-tr-metric="${metric}"]`);
      const a = await chartPoint(page, 'exercise', ago(12), 30);
      await page.mouse.move(a.x, a.y);
      const h = await crossInfo(page, 'exercise');
      const b = await chartPoint(page, 'exercise', ago(0), 30);
      await touchDrag(page, context, browserName, a, b);
      await page.mouse.move(2, 2);
      const info = await crossInfo(page, 'exercise');
      check(h.date === ago(12) && info.visible && info.date === DATE_KEY
        && info.text.includes('3×8 @75 kg') && info.text.includes('85 kg × 5') && info.text.includes(expected),
      `${label}: exercise ${metric} chart hover and drag`, { h, info });
    }
    await tap(page, '[data-tr-metric="e1rm"]');
    check(await page.locator('.tr-session').count() === 5, `${label}: compact recent sessions`);
    await audit(page, `${label} overload`);

    if (browserName === 'chromium' && vp.width === 390) {
      await screenshot(page, scheme === 'light' ? 'shot-403-overload.png' : 'shot-403-overload-dark.png',
        '.tr-ex-head');
      await screenshot(page, `shot-403-overload-picker-${scheme}.png`, '#calorie-health-sheet .tr-top');
    }

    await selectExercise(page, SQUAT);
    check(await page.locator('[data-tr-selected]').getAttribute('data-tr-selected') === SQUAT
      && (await kpiText(page, 'max')).includes(String(expectedExercise(data, SQUAT, 30).max)),
    `${label}: switch to squat`);

    await page.locator('[data-tr-search]').fill('ดึงข้อ');
    check(await page.locator('[data-tr-exercise]').count() === 1
      && await page.locator('[data-tr-selected]').getAttribute('data-tr-selected') === PULL,
    `${label}: search selects bodyweight exercise`);
    check((await page.locator('[data-tr-kpi="e1rm"] .tr-kpi-value').innerText()).startsWith('11')
      && (await page.locator('[data-tr-kpi="max"] .tr-kpi-value').innerText()).startsWith(String(bodyweightTotal(data)))
      && await page.locator('[data-tr-chart="exercise"] svg').count() === 1,
    `${label}: bodyweight max and total reps`, {
      max: await kpiText(page, 'e1rm'), total: await kpiText(page, 'max'),
    });
    await audit(page, `${label} bodyweight`);

    await page.locator('[data-tr-search]').fill('ไม่มีท่านี้แน่นอน');
    check(await page.locator('.tr-no-match').isVisible(), `${label}: search no-results state`);
    await page.locator('[data-tr-search]').fill('');

    await tap(page, '[data-tr-filter="bodyweight"]');
    const bwIds = await page.locator('[data-tr-exercise]').evaluateAll((els) => els.map((e) => e.dataset.trExercise));
    check(bwIds.length === 2 && bwIds.includes(PULL) && bwIds.includes(PLANK), `${label}: bodyweight filter`, bwIds);
    await selectExercise(page, PLANK);
    check((await kpiText(page, 'e1rm')).includes('60'), `${label}: timed exercise`);

    await tap(page, '[data-tr-filter="weighted"]');
    await selectExercise(page, 'r-lats');
    check((await kpiText(page, 'max')).includes('60'), `${label}: row-keyed exercise`);
    check((await page.locator('[data-tr-delta]').innerText()).startsWith('—'), `${label}: no prior period shows dash`);

    await selectExercise(page, OLD);
    check(await page.locator('.tr-empty').isVisible(), `${label}: exercise without sessions in period`);
    await tap(page, '.tr-empty [data-tr-days="90"]');
    check(await page.locator('[data-tr-chart="exercise"] svg').count() === 1, `${label}: expand to older exercise`);

    await tap(page, '[data-tr-tab="summary"]');
    check(await page.locator('#tr-summary .chs-goals-section').isVisible()
      && await page.locator('#tr-summary [data-chs-range]').count() > 0,
    `${label}: return to existing summary`);

    await stopTracking(env, label);
    await photoFlow(env, label);
    check(env.errors.length === 0, `${label}: zero console errors`, env.errors);
  } catch (err) {
    check(false, `${label}: unexpected error`, err.stack || String(err));
    await page.screenshot({ path: path.join(OUT, `failure-${browserName}-${vp.width}-${scheme}.png`) }).catch(() => {});
  } finally {
    await context.close();
  }
}

async function runEdge(browser, browserName, kind) {
  const label = `${kind} data`;
  const data = exampleLocalData();
  const c = data.calorie;
  if (kind === 'empty') {
    c.days = [{ id: `day-${DATE_KEY}`, date: DATE_KEY, meals: [], updatedAt: `${DATE_KEY}T04:00:00.000Z` }];
    c.muscleTree = { nodes: [], cells: {}, sets: {} };
    c.fixedProtG = null;
  } else if (kind === 'corrupt') {
    c.days = [
      { id: `day-${DATE_KEY}`, date: DATE_KEY, meals: ['oops', '', '0,0'], updatedAt: `${DATE_KEY}T04:00:00.000Z` },
      { id: 'bad', date: ago(2), meals: 'bad', weight: 'bad' },
    ];
    c.muscleTree = {
      nodes: [], cells: {},
      sets: {
        [`m:เสีย|${DATE_KEY}`]: { v: 'garbage', at: Date.parse(`${DATE_KEY}T01:00:00Z`) },
        [`m:zero|${DATE_KEY}`]: { v: '0x80', at: Date.parse(`${DATE_KEY}T01:00:00Z`) },
        'invalid-key': { v: '5x50', at: 1 },
      },
    };
  } else if (kind === 'sparse') {
    c.goalMode = 'classic';
    c.proteinFactor = 2;
    c.days = [{
      id: `day-${DATE_KEY}`, date: DATE_KEY, meals: ['600,50'], weight: 80,
      weightAt: `${DATE_KEY}T00:30:00.000Z`, updatedAt: `${DATE_KEY}T04:00:00.000Z`,
    }];
    c.muscleTree = {
      nodes: [], cells: {},
      sets: { [`m:<img src=x onerror=alert(1)>|${DATE_KEY}`]: { v: '10x40', at: Date.parse(`${DATE_KEY}T01:00:00Z`) } },
    };
  }
  const env = await openApp(browser, data, { width: 390, height: 844, scheme: browserName === 'webkit' ? 'dark' : 'light' });
  const { page } = env;
  try {
    await startTracking(env);
    await tap(page, '#dock-calorie-health-btn');
    await tap(page, '[data-tr-tab="trends"]');
    if (kind === 'empty') {
      check(await page.locator('#tr-panel .tr-empty').isVisible(), `${label}: nutrition empty state`);
      check((await kpiText(page, 'protein')).includes('165'), `${label}: fallback protein target`);
    } else if (kind === 'corrupt') {
      check(await page.locator('#tr-panel .tr-kpis').isVisible()
        && !(await page.locator('#tr-panel').innerText()).includes('NaN'), `${label}: nutrition renders without invalid values`);
    } else {
      check((await kpiText(page, 'protein')).includes('160'), `${label}: computed protein target`);
      check((await page.locator('[data-tr-kpi="weight"] .tr-kpi-value').innerText()) === '—', `${label}: single weight has no delta`);
      check(await page.locator('[data-tr-chart] svg').count() === 2, `${label}: single-point nutrition charts`);
    }
    await audit(page, `${label} trends`);

    await tap(page, '[data-tr-tab="overload"]');
    if (kind === 'sparse') {
      check(await page.locator('[data-tr-chart="exercise"] .tr-dot').count() === 1, `${label}: single workout point`);
      check(await page.locator('#tr-panel img').count() === 0, `${label}: exercise names escaped`);
      check((await page.locator('[data-tr-delta]').innerText()).startsWith('—'), `${label}: single workout delta dash`);
    } else {
      check((await page.locator('#tr-panel .tr-empty').innerText()).includes('ยังไม่มีบันทึกการเล่นเวท'),
        `${label}: workout empty state`);
    }
    for (const n of [14, 90]) await tap(page, `[data-tr-days="${n}"]`);
    await audit(page, `${label} overload`);
    await stopTracking(env, label);
    check(env.errors.length === 0, `${label}: zero console errors`, env.errors);
  } catch (err) {
    check(false, `${label}: unexpected error`, err.stack || String(err));
  } finally {
    await env.context.close();
  }
}

async function main() {
  const only = process.env.ONLY || '';
  if (!only || only === 'unit') runUnit();
  if (only !== 'unit') {
    const { server, base } = await startServer();
    baseUrl = base;
    try {
      for (const [name, engine] of [['chromium', chromium], ['webkit', webkit]]) {
        if (only && only !== name) continue;
        group = name;
        const browser = await engine.launch({ headless: true });
        try {
          const matrix = [];
          for (const vp of [{ width: 390, height: 844 }, { width: 430, height: 932 }]) {
            for (const scheme of ['light', 'dark']) matrix.push([vp, scheme]);
          }
          for (const [vp, scheme] of process.env.QUICK ? matrix.slice(0, 1) : matrix) {
            await runMain(browser, name, vp, scheme);
          }
          for (const kind of ['empty', 'corrupt', 'sparse']) await runEdge(browser, name, kind);
        } finally {
          await browser.close();
        }
      }
    } finally {
      server.close();
    }
  }
  console.log('\nResults:', JSON.stringify(results));
  fs.writeFileSync(path.join(OUT, `results${only ? `-${only}` : ''}.json`), JSON.stringify(results, null, 2));
  if (Object.values(results).some((r) => r.fail)) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
