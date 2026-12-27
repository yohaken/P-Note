/**
 * Build 381 — sample moves on user-added muscle rows (create + later edit).
 * Plan: .tmp-artifacts/b381-plan/plan.md §6.4 B–W, §6.6 shots.
 * Fake remote only (skipAuth). Clock via pin-page-clock (never page.clock).
 * No live PIN API, no Storage / Firestore / files, no write to spaces/sp-pnote-shared.
 *
 *   node scripts/test-muscle-381.mjs
 *
 * Iteration knobs (a full run uses neither):
 *   PNOTE_381_ONLY=390x844-light     run only the listed suites (comma list):
 *                                    390x844-light, 390x844-dark, 430x932-light, 430x932-dark,
 *                                    photo, photo-dark, webkit, node
 *   PNOTE_381_SKIP_WEBKIT=1          skip WebKit W (webkit-note.txt records the skip)
 *
 * Every tap is a real touch tap (locator.tap / touchscreen.tap) unless the comment says
 * "DOM click" (sticky name column and day cells steal Playwright hit-tests) or a logged tap
 * fallback happened (counted in the final line).
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ROOT,
  FRONTEND,
  SHOTS,
  PLAN_DIR,
  BEFORE_METRICS,
  BUILD,
  PINNED_ISO,
  DATE_KEY,
  ALLOW_X_SCROLL,
  P,
  exampleLocalData381,
  expectedSamples,
  startServer,
  boot381,
  waitReady,
  openMuscle,
  scrollTableIntoView,
  tapNameBtn,
  shot,
  applyDarkBody,
  composePair,
  chromium,
  webkit,
  devices,
} from './muscle-381-fixture.mjs';

// Clock: muscle-381-fixture → boot380 → installSyncHook uses pin-page-clock's pinDateInit (never page.clock).

const LS_VOLATILE = ['pnote_active_build'];
const ONLY = (process.env.PNOTE_381_ONLY || '').split(',').map((s) => s.trim()).filter(Boolean);
const SKIP_WEBKIT = process.env.PNOTE_381_SKIP_WEBKIT === '1';
const want = (label) => !ONLY.length || ONLY.includes(label);

const OLD_TITLE = 'กล้ามที่เพิ่มเอง · แก้ชื่อ/ลบ ที่ปุ่มจัดการ';
const NEW_TITLE = 'กล้ามที่เพิ่มเอง · แตะเพื่อดูหรือเพิ่มท่าตัวอย่าง';
const CREATE_FOOT = 'ไม่เลือกก็ได้ · เพิ่มทีหลังได้โดยแตะชื่อกล้ามในตาราง';
const EDIT_FOOT = 'แตะ + เพื่อเพิ่ม · แตะ ✓ เพื่อเอาออก';
const REAR = ['rear-delt-fly', 'reverse-pec-deck', 'face-pull', 'band-pull-apart'];

let failed = 0;
let passed = 0;
let tapFallbacks = 0;
function assert(cond, msg) {
  if (!cond) {
    failed += 1;
    console.error('FAIL:', msg);
  } else {
    passed += 1;
    console.log('ok:', msg);
  }
}

async function guarded(name, fn) {
  try {
    await fn();
  } catch (err) {
    failed += 1;
    console.error(`FAIL: ${name} threw`, err?.stack || err);
  }
}

const external = {
  firebasestorage: 0, storageGoogleapis: 0, firestoreGoogleapis: 0, musclePhotos: 0, filesApi: 0, other: 0,
  uploadThrows: 0, deleteThrows: 0, pages: 0,
};
const pageErrors = [];

let beforeMetrics = null;
try {
  beforeMetrics = JSON.parse(fs.readFileSync(BEFORE_METRICS, 'utf8'));
} catch (err) {
  console.error('before-metrics.json unreadable:', err?.message || err);
}

const lsExclude = new Set([
  ...LS_VOLATILE,
  ...(beforeMetrics?.lsDiffBaseline || []),
]);

const treeMod = await import(pathToFileURL(path.join(FRONTEND, 'js/muscle-tree.js')).href + `?v=${BUILD}`);

function stableStr(v) {
  return JSON.stringify(v, (_k, x) => (
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(Object.keys(x).sort().map((kk) => [kk, x[kk]]))
      : x
  ));
}

function suffixFor(vw, dark) {
  if (vw >= 430 && dark) return '-430-dark';
  if (vw >= 430) return '-430';
  if (dark) return '-dark';
  return '';
}

const PLAIN_KEYS = {
  cardio: ['cardio', 'cardio430'],
  renameRow: ['renameRow', 'renameRow430'],
  renameGroup: ['renameGroup', 'renameGroup430'],
  addGroup: ['addGroup', 'addGroup430'],
};

/* ───────────────────────── app lifecycle (copied from test-muscle-380) ───────────────────────── */

async function gotoApp(page, base, scheme) {
  await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await waitReady(page);
  if (scheme === 'dark') await applyDarkBody(page);
}

/** Registered after the sync hook: restores local + remote saved by reloadKeepingData(). */
function carryInit() {
  try {
    const local = sessionStorage.getItem('__p381_local');
    if (!local) return;
    localStorage.setItem('pnote_local_data', local);
    const remote = sessionStorage.getItem('__p381_remote');
    if (remote) window.__PNOTE_SYNC_TEST__?.setRemote(JSON.parse(remote));
  } catch { /* */ }
}

async function newApp(engine, base, localData, { width = 390, height = 844, scheme = 'light', device } = {}) {
  const booted = await boot381(engine, localData, { width, height, colorScheme: scheme, device });
  try {
    booted.page.on('pageerror', (e) => pageErrors.push(`pageerror: ${e?.message || e}`));
    booted.page.on('console', (m) => {
      if (m.type() !== 'error') return;
      const t = m.text();
      if (/Failed to load resource|ERR_|net::/.test(t)) return; // aborted Firebase / jsdelivr requests
      pageErrors.push(`console.error: ${t.slice(0, 200)}`);
    });
    await booted.context.addInitScript(carryInit);
    await gotoApp(booted.page, base, scheme);
    await openMuscle(booted.page);
  } catch (err) {
    await closeApp(booted);
    throw err;
  }
  return booted;
}

async function closeApp({ context, page }) {
  try {
    const b = page.__pnoteBlockedExternal?.() || {};
    Object.keys(b).forEach((k) => { external[k] = (external[k] || 0) + (b[k] || 0); });
    const fsStats = await page.evaluate(() => window.__PNOTE_SYNC_TEST__?.filesStats || {}).catch(() => ({}));
    external.uploadThrows += fsStats.uploadThrows || 0;
    external.deleteThrows += fsStats.deleteThrows || 0;
    external.pages += 1;
  } finally {
    await context.close();
  }
}

/** The sync hook re-seeds local + remote on every navigation; carry the saved state through one reload. */
async function reloadKeepingData(page, scheme) {
  await page.evaluate(() => {
    sessionStorage.setItem('__p381_local', localStorage.getItem('pnote_local_data') || '');
    sessionStorage.setItem('__p381_remote', JSON.stringify(window.__PNOTE_SYNC_TEST__.getRemote()));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitReady(page);
  if (scheme === 'dark') await applyDarkBody(page);
  await openMuscle(page);
  await page.evaluate(() => {
    sessionStorage.removeItem('__p381_local');
    sessionStorage.removeItem('__p381_remote');
  });
}

/* ───────────────────────── generic helpers ───────────────────────── */

async function waitHidden(page, id, timeout = 5000) {
  await page.waitForFunction((i) => document.getElementById(i)?.hidden === true, id, { timeout });
}

async function waitShown(page, id, timeout = 5000) {
  await page.waitForSelector(`#${id}:not([hidden])`, { timeout });
}

/** Real touch tap; if Playwright cannot tap it within 4s, fall back to a DOM click and count it. */
async function tapEl(page, sel, { timeout = 4000 } = {}) {
  const loc = page.locator(sel).first();
  try {
    await loc.scrollIntoViewIfNeeded({ timeout });
    await loc.tap({ timeout });
  } catch (err) {
    tapFallbacks += 1;
    console.warn(`tap fallback (DOM click) for ${sel}: ${String(err?.message || err).split('\n')[0]}`);
    const hit = await page.evaluate((s) => {
      const el = document.querySelector(s);
      if (!el) return false;
      el.click();
      return true;
    }, sel);
    if (!hit) throw new Error(`tapEl: missing ${sel}`);
  }
  await page.waitForTimeout(60);
}

async function scrollTop0(page) {
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    const host = document.getElementById('muscle-scroll');
    if (host) { host.scrollTop = 0; host.scrollLeft = 0; }
  });
  await page.waitForTimeout(80);
}

async function collapseAll(page) {
  await page.evaluate(() => {
    const btn = document.getElementById('muscle-expand-all');
    if (btn?.getAttribute('aria-expanded') === 'true') btn.click();
  });
  await page.waitForTimeout(120);
}

async function expandGroup(page, groupId) {
  await scrollTableIntoView(page);
  const expanded = await page.evaluate((id) => (
    document.querySelector(`.mt-name-btn[data-node-id="${CSS.escape(id)}"]`)?.getAttribute('aria-expanded') === 'true'
  ), groupId);
  if (!expanded) {
    await tapNameBtn(page, groupId); // DOM click
    await page.waitForTimeout(150);
  }
}

async function settle(page) {
  await page.waitForFunction(
    () => (window.__PNOTE_SYNC_TEST__?.app?.pendingCount?.() ?? 0) === 0,
    null,
    { timeout: 8000 },
  ).catch(() => null);
  await page.evaluate(() => window.__PNOTE_SYNC_TEST__.deliverNow());
  await page.waitForTimeout(500);
}

const TREE_KEYS = ['nodes', 'cells', 'sets', 'removed', 'targets', 'suggest', 'moveLog', 'movePlan', 'cellNotes'];

/** local / in-memory / remote muscleTree + pending ops + the full localStorage key → value map. */
async function snapState(page) {
  return page.evaluate(({ skip, keys }) => {
    const stable = (v) => JSON.stringify(v, (_k, x) => (
      x && typeof x === 'object' && !Array.isArray(x)
        ? Object.fromEntries(Object.keys(x).sort().map((kk) => [kk, x[kk]]))
        : x
    ));
    const sub = (t) => Object.fromEntries(keys.map((k) => [k, stable((t || {})[k] ?? null)]));
    let local = null;
    try { local = JSON.parse(localStorage.getItem('pnote_local_data') || 'null'); } catch { /* */ }
    const hook = window.__PNOTE_SYNC_TEST__;
    const remote = hook.getRemote();
    return {
      local: sub(local?.calorie?.muscleTree),
      mem: sub(hook.app.getCalorie()?.muscleTree),
      remoteTree: sub(remote?.calorie?.muscleTree),
      remote: stable(remote),
      pending: localStorage.getItem('pnote_pending_writes') || '',
      ls: Object.keys(localStorage).filter((k) => !skip.includes(k)).sort().map((k) => [k, localStorage.getItem(k)]),
    };
  }, { skip: [...lsExclude], keys: TREE_KEYS });
}

function diffSnap(a, b) {
  const out = [];
  TREE_KEYS.forEach((k) => {
    if (a.local[k] !== b.local[k]) out.push(`local.${k}`);
    if (a.mem[k] !== b.mem[k]) out.push(`mem.${k}`);
    if (a.remoteTree[k] !== b.remoteTree[k]) out.push(`remoteTree.${k}`);
  });
  if (a.remote !== b.remote) out.push('remote');
  if (a.pending !== b.pending) out.push('pending_writes');
  const ma = new Map(a.ls);
  const mb = new Map(b.ls);
  [...new Set([...ma.keys(), ...mb.keys()])].sort().forEach((k) => { if (ma.get(k) !== mb.get(k)) out.push(`ls:${k}`); });
  return out;
}

/** Snapshot → fn → every surface byte-equal. */
async function noWrite(page, L, step, fn) {
  const S = await snapState(page);
  await fn();
  await page.waitForTimeout(200);
  const d = diffSnap(S, await snapState(page));
  assert(d.length === 0, `${L}: no write after ${step} (diff ${d.join(',')})`);
}

const nodesOf = (S, surf = 'local') => JSON.parse(S[surf].nodes || '[]');
const nodeById = (S, id, surf = 'local') => nodesOf(S, surf).find((n) => n.id === id);
const umNodes = (S, surf = 'local') => nodesOf(S, surf).filter((n) => /^um-/.test(n.id));

function assertAgree(S, L) {
  assert(S.local.nodes === S.mem.nodes && S.local.nodes === S.remoteTree.nodes, `${L}: local = memory = remote nodes`);
}

/** After one save: only `ids` differ in nodes; cells / sets / targets / suggest are byte-equal on every surface. */
function checkOnlyNodes(Sb, Sa, ids, L) {
  ['local', 'mem', 'remoteTree'].forEach((surf) => {
    if (surf === 'remoteTree' && nodesOf(Sb, surf).length === 0) {
      // The seeded remote is the legacy payload without `nodes`: the first push carries the whole laid-out tree,
      // so compare it with the local tree instead (identical apart from nothing).
      const rest = (S) => stableStr(nodesOf(S, 'remoteTree'));
      assert(rest(Sa) === stableStr(nodesOf(Sa, 'local')), `${L}: remote (first push of the laid-out tree) = local nodes`);
      ['cells', 'sets', 'targets', 'suggest', 'removed'].forEach((k) => {
        assert(Sb.remoteTree[k] === Sa.remoteTree[k], `${L}: remoteTree.${k} unchanged`);
      });
      return;
    }
    const before = nodesOf(Sb, surf).filter((n) => !ids.includes(n.id));
    const after = nodesOf(Sa, surf).filter((n) => !ids.includes(n.id));
    const diffs = before.filter((n) => stableStr(n) !== stableStr(after.find((x) => x.id === n.id) || null))
      .map((n) => `${n.id}: ${stableStr(n)} → ${stableStr(after.find((x) => x.id === n.id) || null)}`);
    const gone = before.filter((n) => !after.some((x) => x.id === n.id)).map((n) => n.id);
    const extra = after.filter((n) => !before.some((x) => x.id === n.id)).map((n) => n.id);
    assert(gone.length === 0 && extra.length === 0 && diffs.length === 0, `${L}: ${surf} other nodes unchanged (diff ${diffs.slice(0, 2).join(' | ')}; gone ${gone.join(',')}; extra ${extra.join(',')})`);
    ['cells', 'sets', 'targets', 'suggest', 'removed'].forEach((k) => {
      assert(Sb[surf][k] === Sa[surf][k], `${L}: ${surf}.${k} unchanged`);
    });
  });
}

/* ───────────────────────── toast / spy ───────────────────────── */

async function clearToast(page) {
  await page.evaluate(() => {
    const t = document.getElementById('action-toast');
    if (t) { t.hidden = true; t.classList.remove('visible'); }
    const m = document.getElementById('action-toast-msg');
    if (m) m.textContent = '';
  });
}

async function readToast(page) {
  return page.evaluate(() => {
    const t = document.getElementById('action-toast');
    return {
      text: (document.getElementById('action-toast-msg')?.textContent || '').replace(/\s+/g, ' ').trim(),
      visible: !!t && !t.hidden && t.classList.contains('visible'),
    };
  });
}

async function waitToast(page, timeout = 3000) {
  await page.waitForFunction(() => {
    const t = document.getElementById('action-toast');
    return !!t && !t.hidden && (document.getElementById('action-toast-msg')?.textContent || '').trim().length > 0;
  }, null, { timeout }).catch(() => null);
  return readToast(page);
}

async function installPendingSpy(page) {
  await page.evaluate(() => {
    if (window.__p381Spy) return;
    window.__p381Spy = { pending: [] };
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function setItemSpy(k, v) {
      if (this === window.localStorage && k === 'pnote_pending_writes') {
        try { window.__p381Spy.pending.push(JSON.parse(v)); } catch { /* */ }
      }
      return orig.call(this, k, v);
    };
  });
}

async function pendingSpyReset(page) {
  return page.evaluate(() => {
    window.__p381Spy.pending = [];
    try {
      const cur = JSON.parse(localStorage.getItem('pnote_pending_writes') || '[]');
      return Array.isArray(cur) ? cur.map((o) => o?.id).filter(Boolean) : [];
    } catch { return []; }
  });
}

async function pendingSpyNewOps(page, baselineIds) {
  const lists = await page.evaluate(() => window.__p381Spy.pending.slice());
  const seen = new Map();
  lists.forEach((list) => (Array.isArray(list) ? list : []).forEach((op) => {
    if (op?.id && !baselineIds.includes(op.id)) seen.set(op.id, op);
  }));
  return [...seen.values()];
}

/* ───────────────────────── audits (copied from test-muscle-380) ───────────────────────── */

async function collectSheetAudit(page, rootSel) {
  return page.evaluate((sel) => {
    const root = document.querySelector(sel);
    const tiny = [];
    const under44 = [];
    const overflow = [];
    const walk = (el) => {
      if (!(el instanceof Element) || el.hidden || el.closest('[hidden]')) return;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return;
      if (!el.getClientRects().length) return;
      const fs = parseFloat(cs.fontSize);
      const text = (el.innerText || el.textContent || '').trim();
      if (Number.isFinite(fs) && fs > 0 && fs < 11.95 && text) {
        tiny.push({ tag: el.tagName, cls: String(el.className).slice(0, 48), fs, text: text.slice(0, 40) });
      }
      if (el.matches('button, a, [role=switch], [role=tab], input')) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && (r.width < 43.5 || r.height < 43.5)) {
          under44.push({ tag: el.tagName, cls: String(el.className).slice(0, 48), w: r.width, h: r.height, text: text.slice(0, 40) });
        }
      }
      if (el.scrollWidth > el.clientWidth + 1) {
        overflow.push({ tag: el.tagName, cls: String(el.className).slice(0, 48), sw: el.scrollWidth, cw: el.clientWidth, text: text.slice(0, 40) });
      }
      for (const c of el.children) walk(c);
    };
    if (root) walk(root);
    return { tiny, under44, overflow };
  }, rootSel);
}

async function normalizePhotoSetsHtml(page) {
  return page.evaluate(() => {
    const block = document.querySelector('#mphoto-overlay .sets-block');
    if (!block) return null;
    const clone = block.cloneNode(true);
    clone.querySelectorAll('[src]').forEach((el) => el.removeAttribute('src'));
    clone.querySelectorAll('img').forEach((el) => {
      el.removeAttribute('src');
      el.removeAttribute('srcset');
    });
    return clone.outerHTML.replace(/\s+/g, ' ').trim();
  });
}

/** Contrast (WCAG) of rendered text vs the layered background beneath it, light and dark alike. */
async function contrastReport(page) {
  return page.evaluate(() => {
    const parse = (c) => {
      let m = String(c).match(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)/);
      if (m) return [m[1] * 255, m[2] * 255, m[3] * 255, m[4] == null ? 1 : +m[4]];
      m = String(c).match(/rgba?\(([^)]+)\)/);
      if (m) {
        const p = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
        return [p[0], p[1], p[2], p[3] == null ? 1 : p[3]];
      }
      return [255, 255, 255, 1];
    };
    const over = (fg, bg) => [
      fg[0] * fg[3] + bg[0] * (1 - fg[3]),
      fg[1] * fg[3] + bg[1] * (1 - fg[3]),
      fg[2] * fg[3] + bg[2] * (1 - fg[3]),
      1,
    ];
    const lum = (c) => {
      const f = (x) => { const v = x / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
    };
    const bgOf = (el) => {
      const layers = [];
      let e = el;
      while (e) {
        const c = parse(getComputedStyle(e).backgroundColor);
        if (c[3] > 0) layers.push(c);
        if (c[3] >= 0.99) break;
        e = e.parentElement;
      }
      let base = [255, 255, 255, 1];
      layers.reverse().forEach((l) => { base = over(l, base); });
      return base;
    };
    const ratio = (fg, bg) => {
      const f = fg[3] < 1 ? over(fg, bg) : fg;
      const a = lum(f);
      const b = lum(bg);
      return +((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(2);
    };
    const q = (s) => document.querySelector(s);
    const out = {};
    const text = (key, sel, pseudo) => {
      const el = q(sel);
      if (!el) return;
      const cs = pseudo ? getComputedStyle(el, pseudo) : getComputedStyle(el);
      out[key] = ratio(parse(cs.color), bgOf(el));
    };
    text('name', '.mn-ex:not(.is-on) .mn-ex-name');
    text('meta', '.mn-ex:not(.is-on) .mn-ex-meta');
    text('info', '.mn-ex:not(.is-on) .mn-ex-info');
    text('mark', '.mn-ex:not(.is-on) .mn-ex-mark');
    text('onName', '.mn-ex.is-on .mn-ex-name');
    text('onMeta', '.mn-ex.is-on .mn-ex-meta');
    text('onInfo', '.mn-ex.is-on .mn-ex-info');
    text('onMark', '.mn-ex.is-on .mn-ex-mark');
    text('head', '#muscle-sample-list .mn-ex-head');
    text('foot', '.mn-foot');
    text('save', '#muscle-name-save');
    text('searchText', '#muscle-sample-search');
    text('searchPlaceholder', '#muscle-sample-search', '::placeholder');
    text('nameText', '#muscle-name-input');
    text('namePlaceholder', '#muscle-name-input', '::placeholder');
    text('where', '#muscle-name-where');
    text('hint', '#muscle-sample-list .mn-ex-hint');
    return out;
  });
}

function checkContrast(c, L, keys) {
  const bad = Object.entries(c).filter(([, v]) => v < 4.5);
  assert(bad.length === 0, `${L}: contrast ≥ 4.5 (${JSON.stringify(c)})`);
  keys.forEach((k) => assert(c[k] != null, `${L}: contrast measured for ${k}`));
}

/* ───────────────────────── sheet readers / actions ───────────────────────── */

async function readSheet(page) {
  return page.evaluate(() => {
    const ov = document.getElementById('muscle-name-overlay');
    const sh = ov.querySelector('.mn-sheet');
    const r = (el) => {
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, h: b.height, w: b.width };
    };
    const rows = [...document.querySelectorAll('#muscle-sample-list .mn-ex')].map((el) => {
      const pick = el.querySelector('[data-ex-toggle]');
      return {
        id: pick?.dataset.exToggle || '',
        pressed: pick?.getAttribute('aria-pressed'),
        on: el.classList.contains('is-on'),
        name: el.querySelector('.mn-ex-name')?.textContent || '',
        meta: el.querySelector('.mn-ex-meta')?.textContent || '',
        mark: el.querySelector('.mn-ex-mark')?.textContent || '',
        r: r(el),
        pickR: r(pick),
        infoR: r(el.querySelector('[data-ex-info]')),
      };
    });
    const count = document.getElementById('muscle-name-count');
    const ae = document.activeElement;
    return {
      open: !ov.hidden,
      samples: sh.classList.contains('has-samples'),
      boxHidden: document.getElementById('muscle-name-samples').hidden,
      boxVisible: !document.getElementById('muscle-name-samples').hidden
        && getComputedStyle(document.getElementById('muscle-name-samples')).display !== 'none',
      title: document.getElementById('muscle-name-title').textContent.trim(),
      where: document.getElementById('muscle-name-where').textContent.trim(),
      name: document.getElementById('muscle-name-input').value,
      namePh: document.getElementById('muscle-name-input').placeholder,
      search: document.getElementById('muscle-sample-search').value,
      heads: [...document.querySelectorAll('#muscle-sample-list .mn-ex-head')].map((h) => h.textContent.trim()),
      hint: document.querySelector('#muscle-sample-list .mn-ex-hint')?.textContent.trim() || '',
      more: document.querySelector('#muscle-sample-list .mn-ex-more')?.textContent.trim() || '',
      foot: document.getElementById('muscle-sample-foot')?.textContent.trim() || '',
      save: document.getElementById('muscle-name-save').textContent.trim(),
      rows,
      rect: r(sh),
      input: r(document.getElementById('muscle-name-input')),
      searchR: r(document.getElementById('muscle-sample-search')),
      saveR: r(document.getElementById('muscle-name-save')),
      listR: r(document.getElementById('muscle-sample-list')),
      countFs: count ? parseFloat(getComputedStyle(count).fontSize) : null,
      active: ae?.id || '',
      activeToggle: ae?.getAttribute?.('data-ex-toggle') || '',
      vw: document.documentElement.clientWidth,
      vh: window.innerHeight,
      sw: document.documentElement.scrollWidth,
    };
  });
}

async function openManage(page) {
  await tapEl(page, '#muscle-manage-btn');
  await waitShown(page, 'muscle-manage-overlay');
  await page.waitForTimeout(80);
}

async function closeManage(page) {
  await tapEl(page, '#muscle-manage-close');
  await waitHidden(page, 'muscle-manage-overlay');
}

async function openGroupInManage(page, gid = 'bg-back') {
  await page.evaluate((id) => {
    const pick = document.querySelector(`[data-muscle-pick="${id}"]`);
    if (pick?.getAttribute('aria-expanded') !== 'true') pick?.click();
  }, gid);
  await page.waitForTimeout(100);
}

async function openAddIn(page, gid) {
  await tapEl(page, `[data-muscle-add-in="${gid}"]`);
  await waitShown(page, 'muscle-name-overlay');
  await page.waitForTimeout(150);
}

async function openEditFromManage(page, id) {
  await tapEl(page, `[data-muscle-rename="${id}"]`);
  await waitShown(page, 'muscle-name-overlay');
  await page.waitForTimeout(150);
}

async function tapRow(page, id) {
  await tapEl(page, `#muscle-sample-list [data-ex-toggle="${id}"]`);
  await page.waitForTimeout(40);
}

async function typeName(page, text) {
  const input = page.locator('#muscle-name-input');
  await input.fill('');
  await input.pressSequentially(text, { delay: 15 });
  await page.waitForTimeout(100);
}

async function setSearch(page, text) {
  await page.locator('#muscle-sample-search').fill(text);
  await page.waitForTimeout(100);
}

async function cancelSheet(page) {
  await tapEl(page, '#muscle-name-cancel');
  await waitHidden(page, 'muscle-name-overlay');
}

async function saveSheet(page) {
  await tapEl(page, '#muscle-name-save');
  await waitHidden(page, 'muscle-name-overlay', 6000);
}

/** The rendered list equals expectedSamples(args): row ids, heads, hint and the ดูเพิ่ม button. */
function checkList(s, exp, L) {
  const ids = s.rows.map((r) => r.id);
  assert(stableStr(ids) === stableStr([...exp.pinned, ...exp.rows]), `${L}: rows ${ids.join(',')} = pinned ${exp.pinned.join(',')} + rows ${exp.rows.join(',')}`);
  const pinnedOn = s.rows.filter((r) => exp.pinned.includes(r.id) && r.on).length;
  const heads = [exp.pinned.length ? `ท่าในกล้ามนี้ · ${pinnedOn} ท่า` : null, exp.head || null].filter(Boolean);
  assert(stableStr(s.heads) === stableStr(heads), `${L}: heads ${JSON.stringify(s.heads)} = ${JSON.stringify(heads)}`);
  assert(s.hint === exp.hint, `${L}: hint "${s.hint}" = "${exp.hint}"`);
  const more = exp.more > 0 ? `ดูเพิ่มอีก ${exp.more} ท่า` : '';
  assert(s.more === more, `${L}: more "${s.more}" = "${more}"`);
}

function checkPlainSheet(s, L) {
  assert(s.open && !s.samples && !s.boxVisible, `${L}: plain name sheet (no .has-samples, samples box hidden)`);
}

async function auditSheet(page, L) {
  const a = await collectSheetAudit(page, '#muscle-name-overlay');
  assert(a.tiny.length === 0, `${L}: texts ≥ 12px (${JSON.stringify(a.tiny.slice(0, 3))})`);
  assert(a.under44.length === 0, `${L}: controls ≥ 44px (${JSON.stringify(a.under44.slice(0, 3))})`);
  assert(a.overflow.length === 0, `${L}: no overflow (${JSON.stringify(a.overflow.slice(0, 3))})`);
}

async function auditPage(page, L, vw) {
  const docW = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  assert(docW.sw <= docW.iw + 0.5, `${L}: scrollWidth ${docW.sw} ≤ innerWidth ${docW.iw} (vw ${vw})`);
  assert(JSON.stringify(ALLOW_X_SCROLL) === beforeMetrics?.allowlist, `${L}: ALLOW_X_SCROLL = before`);
}

/** Page-level sheet geometry: height = min(innerHeight − 48, 760), bottom = innerHeight. */
function checkSheetGeometry(s, L) {
  const wantH = Math.min(s.vh - 48, 760);
  assert(Math.abs(s.rect.h - wantH) <= 1, `${L}: sheet height ${s.rect.h} = min(${s.vh} − 48, 760) = ${wantH}`);
  assert(Math.abs(s.rect.bottom - s.vh) <= 1, `${L}: sheet bottom ${s.rect.bottom} = innerHeight ${s.vh}`);
}

/* ───────────────────────── table / manage readers ───────────────────────── */

async function readRows(page) {
  return page.evaluate(() => {
    const table = document.querySelector('#muscle-table');
    const rect = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    };
    const rows = [...document.querySelectorAll('#muscle-table tbody tr.mt-row')].map((tr) => ({
      id: tr.dataset.nodeId || '',
      cls: String(tr.className || ''),
      h: tr.getBoundingClientRect().height,
      name: rect(tr.querySelector('.mt-name-text')),
    }));
    return {
      sideW: table?.style.getPropertyValue('--mt-side-w') || '',
      nameW: table?.style.getPropertyValue('--mt-name-w') || '',
      rows,
    };
  });
}

/** 380 row anatomy vs before-metrics rows[key] (heights, .mt-name-text rects relative to the first named row). */
function checkRowGeometry(rd, before, L, { onlyIdsIn = null } = {}) {
  if (!before) { assert(false, `${L}: before rows available`); return; }
  assert(rd.sideW === before.sideW, `${L}: --mt-side-w ${rd.sideW} = ${before.sideW}`);
  assert(rd.nameW === before.nameW, `${L}: --mt-name-w ${rd.nameW} = ${before.nameW}`);
  const pick = (rows) => rows.filter((r) => !onlyIdsIn || onlyIdsIn.has(r.id));
  const A = pick(rd.rows);
  const B = pick(before.rows);
  assert(A.map((r) => r.id).join(',') === B.map((r) => r.id).join(','), `${L}: row ids = before (${A.length}/${B.length})`);
  const anchorA = A.find((r) => r.name);
  const anchorB = B.find((r) => r.name);
  const bad = [];
  A.forEach((r, i) => {
    const b = B[i];
    if (!b) return;
    if (Math.abs(r.h - b.h) > 0.5) bad.push({ id: r.id, k: 'h', a: r.h, b: b.h });
    if (!!b.name !== !!r.name) { bad.push({ id: r.id, k: 'name?' }); return; }
    if (b.name) {
      ['x', 'w', 'h'].forEach((k) => {
        if (Math.abs(r.name[k] - b.name[k]) > 0.5) bad.push({ id: r.id, k: `name.${k}`, a: r.name[k], b: b.name[k] });
      });
      if (anchorA && anchorB && Math.abs((r.name.y - anchorA.name.y) - (b.name.y - anchorB.name.y)) > 0.5) {
        bad.push({ id: r.id, k: 'name.y', a: r.name.y - anchorA.name.y, b: b.name.y - anchorB.name.y });
      }
    }
  });
  assert(bad.length === 0, `${L}: row heights + .mt-name-text rects = before ±0.5 (bad ${JSON.stringify(bad.slice(0, 4))})`);
}

async function readManageRow(page, id) {
  return page.evaluate((nid) => {
    const row = document.querySelector(`.muscle-settings-row[data-node-id="${nid}"]`);
    if (!row) return null;
    const rn = row.querySelector('[data-muscle-rename]');
    const chip = row.querySelector('.muscle-settings-ex');
    const rr = rn.getBoundingClientRect();
    return {
      btn: rn.textContent.trim(),
      btnW: rr.width,
      btnH: rr.height,
      btnFs: parseFloat(getComputedStyle(rn).fontSize),
      chip: chip ? chip.textContent.trim() : '',
      chipFs: chip ? parseFloat(getComputedStyle(chip).fontSize) : 0,
      rowH: row.getBoundingClientRect().height,
      name: row.querySelector('.muscle-settings-name')?.textContent.trim() || '',
    };
  }, id);
}

/** Same shape as shot-381-before collectManageMetrics so the strings compare with before-metrics.manage. */
async function collectManage(page) {
  return page.evaluate(() => {
    const root = document.getElementById('muscle-manage-overlay');
    const tiny = [];
    const under44 = [];
    const walk = (el) => {
      if (!(el instanceof Element) || el.hidden || el.closest('[hidden]')) return;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return;
      if (!el.getClientRects().length) return;
      const fsz = parseFloat(cs.fontSize);
      const text = (el.innerText || el.textContent || '').trim();
      if (fsz > 0 && fsz < 11.95 && text) tiny.push(`${el.tagName}.${String(el.className).slice(0, 40)} ${fsz} ${text.slice(0, 24)}`);
      if (el.matches('button, a, [role=switch], [role=tab], input, select')) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && (r.width < 43.5 || r.height < 43.5)) {
          under44.push(`${el.tagName}.${String(el.className).slice(0, 40)} ${Math.round(r.width)}x${Math.round(r.height)} ${text.slice(0, 16)}`);
        }
      }
      for (const c of el.children) walk(c);
    };
    if (root) walk(root);
    const adds = [...document.querySelectorAll('[data-muscle-add-in]')].map((b) => {
      const r = b.getBoundingClientRect();
      return { id: b.getAttribute('data-muscle-add-in'), w: r.width, h: r.height };
    });
    return { tiny, under44, adds };
  });
}

/** Offender kinds only (`tag.class`) — font px / label text vary by viewport & engine; chip taller with data is still the same kind. */
const tinyKey = (x) => { const m = String(x).match(/^(.*?) [\d.]+(?: |$)/); return m ? m[1] : String(x); };
const underKey = (x) => { const m = String(x).match(/^(.*?) \d+x\d+(?: |$)/); return m ? m[1] : String(x); };
/** Frozen 376–380 manage chrome: Chromium 390 may omit them from `tiny` while 430/WebKit report <12px. */
const LEGACY_MANAGE_TINY_KINDS = [
  'BUTTON.muscle-settings-pick',
  'BUTTON.ms-switch-row',
  'SPAN.muscle-settings-kind',
  'SPAN.muscle-settings-count',
  'SPAN.muscle-settings-chev',
  'P.rest-edit-hint',
];

function checkLegacyManage(m, L, wk = false) {
  const b = beforeMetrics?.manage;
  if (!b) { assert(false, `${L}: before-metrics manage available`); return; }
  const tinyB = new Set([...b.tiny.map(tinyKey), ...LEGACY_MANAGE_TINY_KINDS]);
  const underB = new Set(b.under44.map(underKey));
  const newTiny = m.tiny.filter((x) => !tinyB.has(tinyKey(x)));
  const newUnder = m.under44.filter((x) => !underB.has(underKey(x)));
  if (wk) {
    // WebKit computes 11px on the legacy .muscle-settings-pick buttons (a Chromium baseline never lists them);
    // those rows are untouched by 381. The 381 additions (chip, แก้ไข) are asserted ≥ 12px directly.
    console.log(`${L}: WebKit legacy sub-12px list not compared (${newTiny.length} engine-specific)`);
  } else {
    assert(newTiny.length === 0, `${L}: no new kind of sub-12px text in จัดการ (${JSON.stringify(newTiny.slice(0, 3))})`);
  }
  assert(newUnder.length === 0, `${L}: no new kind of sub-44px control in จัดการ (${JSON.stringify(newUnder.slice(0, 3))})`);
  const bAdd = b.add;
  assert(m.adds.length > 0 && m.adds.every((a) => a.h >= 43.5), `${L}: every + in จัดการ ≥ 44 tall (${m.adds.length}: ${m.adds.map((a) => `${Math.round(a.w)}x${Math.round(a.h)}`).join(',')}; before ${Math.round(bAdd?.w)}x${Math.round(bAdd?.h)})`);
}

/* ───────────────────────── B. build ───────────────────────── */

async function checkBuild(page, label) {
  const buildMeta = await page.evaluate(() => document.querySelector('meta[name="pnote-build"]')?.content);
  assert(buildMeta === BUILD, `${label}: build meta ${BUILD} (got ${buildMeta})`);
  const iconOk = await page.evaluate(async (b) => {
    const res = await fetch(`/js/app-icons.js?v=${b}`);
    return /ICON_ASSET_V = '\d+'/.test(await res.text());
  }, BUILD);
  assert(iconOk, `${label}: ICON_ASSET_V is set`);
  const res = await page.evaluate(() => performance.getEntriesByType('resource')
    .map((e) => e.name)
    .filter((u) => {
      try {
        const x = new URL(u);
        return x.origin === location.origin && /^\/(js|css)\//.test(x.pathname);
      } catch { return false; }
    })
    .map((u) => { const x = new URL(u); return { p: x.pathname, v: x.searchParams.get('v'), u: x.pathname + x.search }; }));
  const stale = res.filter((r) => r.v !== BUILD);
  assert(res.length > 5, `${label}: /js + /css resources loaded (${res.length})`);
  assert(stale.length === 0, `${label}: every /js /css URL carries ?v=${BUILD} (stale ${JSON.stringify(stale.slice(0, 5))})`);
  const samples = res.filter((r) => r.p === '/js/muscle-samples.js');
  assert(samples.length >= 1 && samples.every((r) => r.v === BUILD), `${label}: muscle-samples.js?v=${BUILD} loaded (${JSON.stringify(samples.map((r) => r.u))})`);
  assert(new Set(samples.map((r) => r.u)).size === 1, `${label}: exactly one muscle-samples.js URL (${new Set(samples.map((r) => r.u)).size})`);
}

/* ───────────────────────── C / D / E / F / G / H : create ───────────────────────── */

async function sectionCDE(page, L, ctx) {
  const { vw, wk, takeShots, sfx, dark, main390 } = ctx;
  await openManage(page);
  await openGroupInManage(page, 'bg-back');

  // C. open (empty name, group starters).
  await noWrite(page, `${L} C`, 'open + inspect + cancel (empty name)', async () => {
    await openAddIn(page, 'bg-back');
    const s = await readSheet(page);
    assert(s.open && s.samples && s.boxVisible, `${L} C1: .mn-sheet.has-samples, #muscle-name-samples visible`);
    assert(s.title === 'เพิ่มกล้ามเนื้อ' && s.where === 'อยู่ใน「หลัง」' && s.namePh === 'ชื่อกล้าม',
      `${L} C1: title / where / placeholder (${s.title} | ${s.where} | ${s.namePh})`);
    assert(s.active === 'muscle-name-input', `${L} C1: name field focused (${s.active})`);
    assert(s.save === 'บันทึก', `${L} C1: save label "${s.save}"`);
    assert(s.foot === CREATE_FOOT, `${L} C1: create footer "${s.foot}"`);
    checkList(s, await expectedSamples({ name: '', groupId: 'bg-back', groupName: 'หลัง' }), `${L} C2`);
    checkSheetGeometry(s, `${L} C3`);
    ctx.topC = s.rect.top;
    if (!wk) checkContrast(await contrastReport(page), `${L} C contrast`, ['name', 'meta', 'head', 'info', 'foot', 'save', 'searchPlaceholder', 'namePlaceholder']);
    if (takeShots) await shot(page, `${P}-open${sfx}`);
    await cancelSheet(page);
  });

  // D. suggestions for ไหล่หลัง.
  await noWrite(page, `${L} D`, 'type ไหล่หลัง, other names, hints, ดูเพิ่ม', async () => {
    await openAddIn(page, 'bg-back');
    await typeName(page, 'ไหล่หลัง');
    let s = await readSheet(page);
    const expRear = await expectedSamples({ name: 'ไหล่หลัง', groupId: 'bg-back', groupName: 'หลัง' });
    assert(stableStr(expRear.rows) === stableStr(REAR), `${L} D1: expectedSamples rows = plan ${REAR.join(',')}`);
    checkList(s, expRear, `${L} D1`);
    assert(s.rows[0].name === 'ฟลายไหล่หลัง' && s.rows[0].meta === 'Reverse fly · ดัมเบล', `${L} D1: row 1 "${s.rows[0].name}" / "${s.rows[0].meta}"`);
    const kb = s.vh - 336;
    const rowIdx = wk ? 0 : 1;
    assert(s.rows[rowIdx].r.bottom <= kb, `${L} D2: row ${rowIdx + 1} bottom ${s.rows[rowIdx].r.bottom} ≤ innerHeight − 336 = ${kb}`);
    assert(Math.abs(s.rect.top - ctx.topC) <= 0.5, `${L} D2: sheet top ${s.rect.top} = ${ctx.topC}`);
    await auditSheet(page, `${L} D3`);
    await auditPage(page, `${L} D3`, vw);
    if (takeShots) {
      await shot(page, `${P}-suggest${sfx}`);
      if (main390) {
        // Test-only translucent 336px band: what stays above an iOS keyboard.
        await page.evaluate(() => {
          const d = document.createElement('div');
          d.id = '__kbd-band';
          d.style.cssText = 'position:fixed;left:0;right:0;bottom:0;height:336px;background:rgba(40,40,60,.45);z-index:2147483000;pointer-events:none';
          document.body.appendChild(d);
        });
        await shot(page, `${P}-suggest-kb`);
        await page.evaluate(() => document.getElementById('__kbd-band')?.remove());
      }
    }
    if (!wk) {
      // D4 needs a picked row for the .is-on colours.
      await tapRow(page, 'rear-delt-fly');
      checkContrast(await contrastReport(page), `${L} D4`, ['name', 'meta', 'head', 'info', 'foot', 'mark', 'save', 'searchText', 'searchPlaceholder', 'onName', 'onMeta', 'onInfo', 'onMark', 'nameText']);
      await tapRow(page, 'rear-delt-fly');
    }

    // D5 other names.
    const names = [
      ['Rear Delt', 'bg-back', 'หลัง'],
      ['hip', 'bg-back', 'หลัง'],
      ['xyz', 'bg-back', 'หลัง'],
      ['ก้น', 'bg-back', 'หลัง'],
    ];
    for (const [name, groupId, groupName] of names) {
      await typeName(page, name);
      s = await readSheet(page);
      checkList(s, await expectedSamples({ name, groupId, groupName }), `${L} D5 "${name}"`);
      assert(Math.abs(s.rect.top - ctx.topC) <= 0.5, `${L} D5 "${name}": sheet top fixed (${s.rect.top})`);
      if (name === 'ก้น') {
        assert(s.rows.length === 6 && s.more === 'ดูเพิ่มอีก 17 ท่า', `${L} D5 ก้น: 6 rows + "${s.more}"`);
        if (takeShots && main390) await shot(page, `${P}-more`);
        await tapEl(page, '#muscle-sample-list [data-ex-more]');
        await page.waitForTimeout(100);
        s = await readSheet(page);
        checkList(s, await expectedSamples({ name, groupId, groupName, showAll: true }), `${L} D5 ก้น showAll`);
        assert(s.rows.length === 23 && s.more === '', `${L} D5 ก้น: ดูเพิ่ม → ${s.rows.length} rows, more "${s.more}"`);
        await auditSheet(page, `${L} D5 ก้น expanded`);
        assert(Math.abs(s.rect.top - ctx.topC) <= 0.5, `${L} D5 ก้น expanded: sheet top fixed`);
      }
    }
    await cancelSheet(page);
  });

  // E. picks.
  await noWrite(page, `${L} E`, 'picks, ดูท่า, search, Enter, keyboard, cap', async () => {
    await openAddIn(page, 'bg-back');
    await typeName(page, 'ไหล่หลัง');
    let s = await readSheet(page);

    // E1 toggle in place.
    await tapRow(page, 'rear-delt-fly');
    await tapRow(page, 'face-pull');
    s = await readSheet(page);
    const order = s.rows.map((r) => r.id);
    assert(stableStr(order) === stableStr(REAR), `${L} E1: row order unchanged after picks (${order.join(',')})`);
    const on = s.rows.filter((r) => r.pressed === 'true').map((r) => r.id);
    assert(stableStr(on) === stableStr(['rear-delt-fly', 'face-pull']), `${L} E1: aria-pressed on ${on.join(',')}`);
    assert(s.rows.every((r) => r.on === (r.pressed === 'true') && r.mark === (r.on ? '✓' : '+')), `${L} E1: .is-on + mark ✓/+ follow aria-pressed`);
    assert(s.save === 'บันทึก · 2 ท่า', `${L} E1: save "${s.save}"`);
    if (takeShots && !wk && vw === 390) await shot(page, `${P}-picked${sfx}`);
    await tapRow(page, 'rear-delt-fly');
    s = await readSheet(page);
    assert(s.save === 'บันทึก · 1 ท่า', `${L} E1: untick row 1 → "${s.save}"`);
    await tapRow(page, 'rear-delt-fly');
    s = await readSheet(page);
    assert(s.save === 'บันทึก · 2 ท่า' && stableStr(s.rows.map((r) => r.id)) === stableStr(REAR), `${L} E1: tick again → "${s.save}", order kept`);

    // E2 ดูท่า on row 2.
    await tapEl(page, '#muscle-sample-list [data-ex-info="reverse-pec-deck"]');
    await waitShown(page, 'muscle-picker-overlay', 8000);
    await page.waitForTimeout(250);
    const top = await page.evaluate(() => {
      const sheet = document.querySelector('#muscle-picker-overlay .muscle-manage-sheet');
      const b = sheet.getBoundingClientRect();
      const el = document.elementFromPoint(b.left + b.width / 2, b.top + Math.min(30, b.height / 2));
      return { inPicker: !!el?.closest('#muscle-picker-overlay'), title: document.getElementById('muscle-picker-title')?.textContent || '' };
    });
    assert(top.inPicker, `${L} E2: guide detail on top (${top.title})`);
    if (takeShots && main390) await shot(page, `${P}-detail`);
    await page.keyboard.press('Escape');
    await waitHidden(page, 'muscle-picker-overlay');
    s = await readSheet(page);
    assert(s.open && s.name === 'ไหล่หลัง' && s.save === 'บันทึก · 2 ท่า', `${L} E2: Escape closed only the detail (name "${s.name}", save "${s.save}")`);

    // E3 search.
    await setSearch(page, 'เฟซ');
    s = await readSheet(page);
    assert(stableStr(s.heads) === stableStr(['ท่าในกล้ามนี้ · 2 ท่า', 'ผลค้นหา「เฟซ」 · 1 ท่า']), `${L} E3: heads ${JSON.stringify(s.heads)}`);
    assert(s.rows.filter((r) => r.id === 'face-pull').length === 1, `${L} E3: face-pull listed once`);
    checkList(s, await expectedSamples({ picked: ['face-pull', 'rear-delt-fly'], name: 'ไหล่หลัง', groupId: 'bg-back', groupName: 'หลัง', query: 'เฟซ' }), `${L} E3 เฟซ`);
    if (takeShots && !wk && vw === 390) await shot(page, `${P}-search${sfx}`);
    await setSearch(page, 'สควอท');
    s = await readSheet(page);
    assert(s.rows.length === 22 && s.hint === 'แสดง 20 จาก 54 ท่า · พิมพ์ให้เจาะจงขึ้น', `${L} E3: สควอท → 2 + 20 rows (${s.rows.length}) + cap hint "${s.hint}"`);
    checkList(s, await expectedSamples({ picked: ['face-pull', 'rear-delt-fly'], name: 'ไหล่หลัง', groupId: 'bg-back', groupName: 'หลัง', query: 'สควอท' }), `${L} E3 สควอท`);
    await auditSheet(page, `${L} E3 search state`);
    assert(Math.abs(s.rect.top - ctx.topC) <= 0.5, `${L} E3: sheet top fixed in search (${s.rect.top})`);
    if (takeShots && main390) await shot(page, `${P}-search-many`);
    await setSearch(page, 'zzzz');
    s = await readSheet(page);
    assert(s.hint === 'ไม่พบท่า「zzzz」', `${L} E3: zzzz → "${s.hint}"`);
    if (takeShots && main390) await shot(page, `${P}-noresult`);
    await setSearch(page, '');
    s = await readSheet(page);
    checkList(s, await expectedSamples({ picked: ['face-pull', 'rear-delt-fly'], name: 'ไหล่หลัง', groupId: 'bg-back', groupName: 'หลัง' }), `${L} E3 cleared`);
    assert(s.heads[0] === 'ท่าในกล้ามนี้ · 2 ท่า', `${L} E3: cleared → picked on top again`);

    // E4 Enter only blurs.
    await page.locator('#muscle-name-input').focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(100);
    s = await readSheet(page);
    assert(s.open && s.active !== 'muscle-name-input', `${L} E4: Enter in name keeps the sheet, focus left the field (${s.active})`);
    await page.locator('#muscle-sample-search').focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(100);
    s = await readSheet(page);
    assert(s.open && s.active !== 'muscle-sample-search', `${L} E4: Enter in search keeps the sheet, focus left the field (${s.active})`);

    // E5 keyboard.
    await page.locator('#muscle-sample-list [data-ex-toggle="reverse-pec-deck"]').focus();
    await page.keyboard.press('Space');
    await page.waitForTimeout(100);
    s = await readSheet(page);
    assert(s.rows.find((r) => r.id === 'reverse-pec-deck')?.pressed === 'true' && s.save === 'บันทึก · 3 ท่า', `${L} E5: Space toggles (${s.save})`);
    assert(s.activeToggle === 'reverse-pec-deck', `${L} E5: the same button keeps focus (${s.activeToggle || s.active})`);
    await page.keyboard.press('Space');
    await page.waitForTimeout(100);
    s = await readSheet(page);
    assert(s.save === 'บันทึก · 2 ท่า' && s.activeToggle === 'reverse-pec-deck', `${L} E5: Space again unticks, focus kept (${s.save})`);

    // E6 cap 12.
    await typeName(page, 'ก้น');
    await tapEl(page, '#muscle-sample-list [data-ex-more]');
    s = await readSheet(page);
    const free = s.rows.filter((r) => r.pressed !== 'true').map((r) => r.id);
    for (const id of free.slice(0, 10)) await tapRow(page, id);
    s = await readSheet(page);
    assert(s.save === 'บันทึก · 12 ท่า', `${L} E6: 12 picked (${s.save})`);
    await clearToast(page);
    const next = s.rows.find((r) => r.pressed !== 'true')?.id;
    await tapRow(page, next);
    const t = await waitToast(page);
    s = await readSheet(page);
    assert(/ใส่ได้สูงสุด 12 ท่าต่อกล้าม/.test(t.text) && t.visible, `${L} E6: 13th pick toast "${t.text}" visible=${t.visible}`);
    assert(s.save === 'บันทึก · 12 ท่า' && s.rows.find((r) => r.id === next)?.pressed !== 'true', `${L} E6: save stays "${s.save}", 13th not picked`);
    await auditSheet(page, `${L} E6 long list`);
    await cancelSheet(page);
    await clearToast(page);
  });
}

async function sectionF(page, L, ctx) {
  const { wk, takeShots, sfx, dark, vw } = ctx;
  await installPendingSpy(page);
  await settle(page);
  const baseIds = await pendingSpyReset(page);
  await clearToast(page);

  await openAddIn(page, 'bg-back');
  await typeName(page, 'ไหล่หลัง');
  await tapRow(page, 'rear-delt-fly');
  await tapRow(page, 'face-pull');
  const Sb = await snapState(page);
  await saveSheet(page);
  const toast = await waitToast(page);
  assert(toast.text === 'เพิ่ม ไหล่หลัง · 2 ท่าตัวอย่าง' && toast.visible, `${L} F1: toast "${toast.text}" visible=${toast.visible}`);
  if (takeShots && (!dark || vw === 390) && !(vw === 430 && dark)) await shot(page, `${P}-saved${sfx}`, { toasts: true });
  await settle(page);
  const Sa = await snapState(page);
  const added = nodesOf(Sa).filter((n) => !nodesOf(Sb).some((o) => o.id === n.id));
  assert(added.length === 1 && /^um-/.test(added[0].id) && added[0].parentId === 'bg-back' && added[0].name === 'ไหล่หลัง'
    && stableStr(added[0].ex) === stableStr(['rear-delt-fly', 'face-pull']), `${L} F2: exactly one um-* node with ex in pick order (${JSON.stringify(added)})`);
  const newId = added[0]?.id;
  checkOnlyNodes(Sb, Sa, [newId], `${L} F2`);
  assertAgree(Sa, `${L} F2`);
  const ops = await pendingSpyNewOps(page, baseIds);
  assert(ops.every((o) => o.kind === 'patchMuscleTreeStruct'), `${L} F2: pending ops online none or only patchMuscleTreeStruct (${ops.map((o) => o.kind).join(',') || 'none queued'})`);
  ctx.newId = newId;

  // F3 จัดการ row.
  const row = await readManageRow(page, newId);
  assert(!!row && row.btn === 'แก้ไข' && row.btnH >= 43.5 && row.btnFs >= 11.95, `${L} F3: button "${row?.btn}" ${row?.btnW}x${row?.btnH} ${row?.btnFs}px`);
  assert(row?.chip === '2 ท่า' && row.chipFs >= 11.95, `${L} F3: chip "${row?.chip}" ${row?.chipFs}px`);
  const fixedBtn = await page.evaluate(() => document.querySelector('[data-muscle-rename="r-lats"]')?.textContent.trim());
  assert(fixedBtn === 'แก้ชื่อ', `${L} F3: fixed row still "${fixedBtn}"`);
  assert(beforeMetrics?.manage && Math.abs(row.rowH - beforeMetrics.manage.rowH) <= 0.5, `${L} F3: row height ${row?.rowH} = before ${beforeMetrics?.manage?.rowH}`);
  checkLegacyManage(await collectManage(page), `${L} F3`, wk);
  if (!wk) {
    const mrow = await page.evaluate((id) => {
      const r = document.querySelector(`.muscle-settings-row[data-node-id="${id}"]`);
      return { w: r.scrollWidth, c: r.clientWidth };
    }, newId);
    assert(mrow.w <= mrow.c + 1, `${L} F3: manage row not clipped (${mrow.w}/${mrow.c})`);
  }

  // F4 table.
  await closeManage(page);
  await collapseAll(page);
  await scrollTableIntoView(page);
  await expandGroup(page, 'bg-back');
  const tr = await page.evaluate((id) => {
    const btn = document.querySelector(`.mt-name-btn[data-node-id="${id}"]`);
    const tr0 = btn?.closest('tr');
    return {
      title: btn?.getAttribute('title'),
      region: btn?.hasAttribute('data-muscle-region'),
      photo: !!btn?.closest('th')?.querySelector(`.mt-photo-btn[data-photo-row="${id}"]`),
      h: tr0?.getBoundingClientRect().height,
      inBack: tr0?.nextElementSibling !== undefined,
    };
  }, newId);
  assert(tr.title === NEW_TITLE, `${L} F4: row title "${tr.title}"`);
  assert(!tr.region && tr.photo && Math.abs(tr.h - 48) <= 0.5, `${L} F4: no data-muscle-region, 📷 present, row ${tr.h}px`);
  await collapseAll(page);

  // F5 reload keeps it; the reload itself writes nothing.
  const Sr = await snapState(page);
  await reloadKeepingData(page, ctx.scheme);
  await settle(page);
  const Sr2 = await snapState(page);
  const n2 = nodeById(Sr2, newId);
  assert(!!n2 && stableStr(n2.ex) === stableStr(['rear-delt-fly', 'face-pull']), `${L} F5: node + ex after reload (${JSON.stringify(n2?.ex)})`);
  assert(Sr.local.nodes === Sr2.local.nodes && Sr2.pending === Sr.pending, `${L} F5: reload wrote nothing (nodes equal, pending equal)`);
  if (!wk && (vw === 390 || vw === 430)) {
    // Fresh-boot state (same as the before-metrics capture) + the one new row: every other row = before.
    await scrollTop0(page);
    const rd = await readRows(page);
    const base = beforeMetrics?.rows?.[`default-${vw}`];
    const baseIds = new Set((base?.rows || []).map((r) => r.id));
    const extra = rd.rows.filter((r) => !baseIds.has(r.id)).map((r) => r.id);
    assert(extra.length <= 1 && extra.every((id) => id === newId), `${L} F4: only the new row is extra in the table (${extra.join(',') || 'none visible'})`);
    checkRowGeometry({ ...rd, rows: rd.rows.filter((r) => baseIds.has(r.id)) }, base, `${L} F4 default rows + the new row`);
  }
  await openManage(page);
  await openGroupInManage(page, 'bg-back');
  const row2 = await readManageRow(page, newId);
  assert(row2?.chip === '2 ท่า', `${L} F5: chip after reload "${row2?.chip}"`);
}

async function sectionG(page, L, ctx) {
  const { takeShots, main390 } = ctx;
  await clearToast(page);
  await openAddIn(page, 'bg-back');
  await typeName(page, 'คอบ่า');
  let s = await readSheet(page);
  assert(s.save === 'บันทึก', `${L} G: save label without picks "${s.save}"`);
  await saveSheet(page);
  const toast = await waitToast(page);
  const wantToast = String(beforeMetrics?.nameOnlyNode?.toast || '').replace(/\s*เลิกทำ\s*$/, '').replace(/\s+/g, ' ').trim();
  assert(toast.text === wantToast && wantToast === 'เพิ่ม คอบ่า', `${L} G: toast "${toast.text}" = before "${wantToast}"`);
  if (takeShots && main390) await shot(page, `${P}-name-only`, { toasts: true });
  await settle(page);
  const S = await snapState(page);
  const node = umNodes(S).find((n) => n.name === 'คอบ่า');
  const keys = node ? Object.keys(node).sort() : null;
  assert(!!node && stableStr(keys) === stableStr(beforeMetrics?.nameOnlyNode?.keys) && !('ex' in node),
    `${L} G: node keys ${JSON.stringify(keys)} = before ${JSON.stringify(beforeMetrics?.nameOnlyNode?.keys)}, no ex`);
  const row = await readManageRow(page, node?.id);
  assert(row?.btn === 'แก้ไข' && row.chip === '', `${L} G: manage row "${row?.btn}" without chip ("${row?.chip}")`);
  ctx.plainId = node?.id;
}

/** D5: user-group hints. Runs after F/G so the table-geometry check in F sees only the one new row. */
async function sectionD5Group(page, L, ctx) {
  const { takeShots, main390 } = ctx;
  {
    await tapEl(page, '#muscle-add-group');
    await waitShown(page, 'muscle-name-overlay');
    await page.waitForTimeout(120);
    const s = await readSheet(page);
    checkPlainSheet(s, `${L} D5 group add`);
    await page.locator('#muscle-name-input').fill('วันดึง');
    await page.keyboard.press('Enter');
    await waitHidden(page, 'muscle-name-overlay');
    await settle(page);
    const S = await snapState(page);
    const ug = nodesOf(S).find((n) => n.name === 'วันดึง' && /^ug-/.test(n.id));
    assert(!!ug, `${L} D5: group วันดึง created (${ug?.id})`);
    if (ug) {
      await noWrite(page, `${L} D5`, 'user-group hints', async () => {
        await openAddIn(page, ug.id);
        let ss = await readSheet(page);
        checkList(ss, await expectedSamples({ name: '', groupId: ug.id, groupName: 'วันดึง' }), `${L} D5 user group empty`);
        assert(ss.hint === 'พิมพ์ชื่อกล้าม แล้วท่าตัวอย่างจะขึ้นตรงนี้' && ss.rows.length === 0, `${L} D5: empty name → "${ss.hint}"`);
        if (takeShots && main390) await shot(page, `${P}-hint`);
        await typeName(page, 'xyz');
        ss = await readSheet(page);
        checkList(ss, await expectedSamples({ name: 'xyz', groupId: ug.id, groupName: 'วันดึง' }), `${L} D5 user group xyz`);
        assert(ss.hint === 'ยังไม่มีท่าตัวอย่างที่ตรงกับ「xyz」 · ค้นหาท่าอื่นได้ที่ช่องด้านบน', `${L} D5: xyz → "${ss.hint}"`);
        await cancelSheet(page);
      });
    }
  }
}

async function sectionH(page, L, ctx) {
  const { takeShots, main390 } = ctx;
  // H1 blank name + 1 pick + บันทึก.
  await noWrite(page, `${L} H`, 'blank name / duplicate / cancel / backdrop / Escape', async () => {
    await clearToast(page);
    await openAddIn(page, 'bg-back');
    let s = await readSheet(page);
    assert(s.name === '', `${L} H1: name field empty`);
    const first = s.rows[0].id;
    await tapRow(page, first);
    await tapEl(page, '#muscle-name-save');
    let t = await waitToast(page);
    s = await readSheet(page);
    assert(/ใส่ชื่อกล้ามก่อน/.test(t.text) && t.visible, `${L} H1: toast "${t.text}"`);
    assert(s.open && s.save === 'บันทึก · 1 ท่า' && s.rows.find((r) => r.id === first)?.pressed === 'true', `${L} H1: sheet stays with the pick (${s.save})`);
    assert(s.active === 'muscle-name-input', `${L} H1: name field focused (${s.active})`);
    // H3 cancel.
    await cancelSheet(page);
    assert((await readSheet(page)).open === false, `${L} H3: ยกเลิก closes`);

    // H2 duplicate in ไหล่.
    await clearToast(page);
    await openAddIn(page, 'bg-shoulders');
    await typeName(page, 'ไหล่หลัง');
    await tapRow(page, 'rear-delt-fly');
    await tapEl(page, '#muscle-name-save');
    t = await waitToast(page);
    await page.waitForFunction(() => document.getElementById('muscle-name-overlay')?.hidden === false, null, { timeout: 4000 }).catch(() => null);
    await page.waitForTimeout(250);
    s = await readSheet(page);
    assert(/มีท่านี้แล้ว/.test(t.text) && t.visible, `${L} H2: toast "${t.text}"`);
    assert(s.open && s.name === 'ไหล่หลัง' && s.save === 'บันทึก · 1 ท่า', `${L} H2: sheet open again with "${s.name}" / "${s.save}"`);
    if (takeShots && main390) await shot(page, `${P}-dup`, { toasts: true });
    await cancelSheet(page);

    // H3 backdrop (real tap above the sheet) and Escape.
    await openAddIn(page, 'bg-back');
    await typeName(page, 'ไหล่หลัง ลอง');
    const vp = page.viewportSize();
    const top = (await readSheet(page)).rect.top;
    await page.touchscreen.tap(Math.round(vp.width / 2), Math.max(4, Math.round(top / 2)));
    await page.waitForTimeout(250);
    assert((await readSheet(page)).open === false, `${L} H3: backdrop closes`);
    await openAddIn(page, 'bg-back');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    assert((await readSheet(page)).open === false, `${L} H3: Escape closes`);
    await clearToast(page);
  });
}

/* ───────────────────────── I. later-add on um-* rows (custom fixture) ───────────────────────── */

async function sectionI(page, L, ctx) {
  const { wk, takeShots, sfx, vw, main390, scheme } = ctx;
  await installPendingSpy(page);
  await settle(page);

  // I8 first: boot + open กล้าม wrote nothing (the seeded um-* rows are untouched everywhere).
  {
    const S = await snapState(page);
    const seed = exampleLocalData381({ variant: ctx.variant }).calorie.muscleTree.nodes.filter((n) => /^um-/.test(n.id));
    const strip = (list) => stableStr(list.map(({ id, name, parentId, order, ex, at }) => ({ id, name, parentId, order, ex, at })));
    assert(strip(umNodes(S, 'local')) === strip(seed) && strip(umNodes(S, 'mem')) === strip(seed) && strip(umNodes(S, 'remoteTree')) === strip(seed),
      `${L} I8: boot + open กล้าม left the um-* nodes as seeded on local / memory / remote`);
    assert(S.pending === '' || S.pending === '[]', `${L} I8: no pending ops after boot (${S.pending.slice(0, 40)})`);
  }

  if (ctx.variant === 'custom' && takeShots && (vw === 390) ) {
    await expandGroup(page, 'bg-back');
    await scrollTableIntoView(page);
    await page.waitForTimeout(100);
    await shot(page, dark(scheme) ? `${P}-table-dark` : `${P}-table`);
    const rd = await readRows(page);
    // Build 386 moved บ่า (r-traps-upper) from หลัง to ไหล่; with only หลัง expanded it is hidden.
    const savedRows = beforeMetrics?.rows?.['custom-390'];
    let expectedRows = savedRows;
    if (savedRows) {
      const moved = savedRows.rows.findIndex((r) => r.id === 'r-traps-upper');
      assert(moved >= 0, `${L} I table rows (390 custom): baseline contains r-traps-upper`);
      if (moved >= 0) {
        const shift = savedRows.rows[moved].h;
        expectedRows = {
          ...savedRows,
          rows: savedRows.rows.flatMap((r, i) => {
            if (i === moved) return [];
            if (i < moved || !r.name) return [r];
            return [{ ...r, name: { ...r.name, y: r.name.y - shift } }];
          }),
        };
      }
      const traps = nodesOf(await snapState(page), 'mem').find((n) => n.id === 'r-traps-upper');
      assert(traps?.parentId === 'bg-shoulders', `${L} I table rows (390 custom): r-traps-upper is under ไหล่ (${traps?.parentId})`);
    }
    checkRowGeometry(rd, expectedRows, `${L} I table rows (390 custom)`);
    await collapseAll(page);
  }

  await openManage(page);
  await openGroupInManage(page, 'bg-back');
  if (takeShots && (vw === 390 || (vw === 430 && !dark(scheme)))) {
    await shot(page, `${P}-manage${vw >= 430 ? '-430' : dark(scheme) ? '-dark' : ''}`);
  }
  checkLegacyManage(await collectManage(page), `${L} I1 manage (custom)`, wk);
  const chipRow = await readManageRow(page, 'um-rear381');
  assert(chipRow?.chip === '2 ท่า' && chipRow.btn === 'แก้ไข', `${L} I1: seeded row chip "${chipRow?.chip}", button "${chipRow?.btn}"`);

  // I1 edit sheet.
  await noWrite(page, `${L} I1/I2`, 'open edit, unchanged save, toggle + cancel', async () => {
    await openEditFromManage(page, 'um-rear381');
    let s = await readSheet(page);
    assert(s.samples && s.title === 'แก้ไขกล้ามเนื้อ' && s.name === 'ไหล่หลัง' && s.where === 'อยู่ใน「หลัง」', `${L} I1: title / name / where (${s.title} | ${s.name} | ${s.where})`);
    assert(s.active !== 'muscle-name-input' && s.active !== 'muscle-sample-search', `${L} I1: name field not focused (${s.active})`);
    checkList(s, await expectedSamples({ picked: ['rear-delt-fly', 'face-pull'], name: 'ไหล่หลัง', groupId: 'bg-back', groupName: 'หลัง' }), `${L} I1`);
    assert(stableStr(s.heads) === stableStr(['ท่าในกล้ามนี้ · 2 ท่า', 'ท่าตัวอย่าง · ตรงกับ「ไหล่หลัง」']), `${L} I1: heads ${JSON.stringify(s.heads)}`);
    assert(stableStr(s.rows.map((r) => `${r.id}:${r.pressed}`)) === stableStr(['rear-delt-fly:true', 'face-pull:true', 'reverse-pec-deck:false', 'band-pull-apart:false']),
      `${L} I1: rows ✓ ✓ + + (${s.rows.map((r) => `${r.id}:${r.pressed}`).join(',')})`);
    assert(s.save === 'บันทึก · 2 ท่า' && s.foot === EDIT_FOOT, `${L} I1: save "${s.save}", footer "${s.foot}"`);
    checkSheetGeometry(s, `${L} I1`);
    await auditSheet(page, `${L} I1`);
    if (takeShots) await shot(page, `${P}-edit${sfx}`);
    // I2 unchanged save.
    await saveSheet(page);
    await page.waitForTimeout(300);
    assert((await readSheet(page)).open === false, `${L} I2: unchanged save closes the sheet`);
    // I2 toggle + cancel.
    await openEditFromManage(page, 'um-rear381');
    await tapRow(page, 'face-pull');
    await tapRow(page, 'reverse-pec-deck');
    await cancelSheet(page);
  });

  // I3 add a third move.
  {
    await clearToast(page);
    const baseIds = await pendingSpyReset(page);
    await openEditFromManage(page, 'um-rear381');
    await tapRow(page, 'reverse-pec-deck');
    const Sb = await snapState(page);
    await saveSheet(page);
    const t = await waitToast(page);
    assert(t.text === 'ไหล่หลัง · 3 ท่าตัวอย่าง' && t.visible, `${L} I3: toast "${t.text}" visible=${t.visible}`);
    if (takeShots && main390) await shot(page, `${P}-edit-added`, { toasts: true });
    await settle(page);
    const Sa = await snapState(page);
    const b = nodeById(Sb, 'um-rear381');
    const a = nodeById(Sa, 'um-rear381');
    assert(stableStr(a.ex) === stableStr(['rear-delt-fly', 'face-pull', 'reverse-pec-deck']) && a.at > (b.at || 0), `${L} I3: um-rear381 ex ${JSON.stringify(a.ex)}, at ${b.at} → ${a.at}`);
    checkOnlyNodes(Sb, Sa, ['um-rear381'], `${L} I3`);
    assertAgree(Sa, `${L} I3`);
    const row = await readManageRow(page, 'um-rear381');
    assert(row?.chip === '3 ท่า', `${L} I3: chip "${row?.chip}"`);
    const ops = await pendingSpyNewOps(page, baseIds);
    assert(ops.every((o) => o.kind === 'patchMuscleTreeStruct'), `${L} I3: ops only patchMuscleTreeStruct (${ops.map((o) => o.kind).join(',') || 'none queued'})`);
  }

  // I4 tap the name of um-plain381 in the table.
  {
    await closeManage(page);
    await expandGroup(page, 'bg-back');
    await clearToast(page);
    await tapNameBtn(page, 'um-plain381'); // DOM click: the sticky name column steals hit-tests
    await waitShown(page, 'muscle-name-overlay');
    await page.waitForTimeout(150);
    let s = await readSheet(page);
    const selected = await page.evaluate(() => document.querySelector('#muscle-table tr.is-selected')?.dataset.nodeId || '');
    assert(selected === 'um-plain381', `${L} I4: row selected (${selected})`);
    assert(s.title === 'แก้ไขกล้ามเนื้อ' && s.name === 'คอบ่า', `${L} I4: edit sheet for "${s.name}"`);
    assert(s.heads.includes('ท่าตัวอย่าง · ตรงกับ「บ่า」'), `${L} I4: head ตรงกับ「บ่า」 (${JSON.stringify(s.heads)})`);
    if (takeShots && main390) await shot(page, `${P}-edit-from-table`);
    const Sb = await snapState(page);
    await tapRow(page, 'shrug');
    await saveSheet(page);
    const t = await waitToast(page);
    await settle(page);
    const Sa = await snapState(page);
    const n = nodeById(Sa, 'um-plain381');
    assert(stableStr(n.ex) === stableStr(['shrug']), `${L} I4: um-plain381 ex ${JSON.stringify(n.ex)}`);
    assert(t.text === 'คอบ่า · 1 ท่าตัวอย่าง', `${L} I4: toast "${t.text}"`);
    checkOnlyNodes(Sb, Sa, ['um-plain381'], `${L} I4`);
    assertAgree(Sa, `${L} I4`);
    await openManage(page);
    await openGroupInManage(page, 'bg-back');
    const row = await readManageRow(page, 'um-plain381');
    assert(row?.chip === '1 ท่า', `${L} I4: chip "${row?.chip}"`);
    await closeManage(page);
  }
  if (wk) return;

  // I5 rename + clear in one save.
  {
    await openManage(page);
    await openGroupInManage(page, 'bg-back');
    await clearToast(page);
    await openEditFromManage(page, 'um-rear381');
    for (const id of ['rear-delt-fly', 'face-pull', 'reverse-pec-deck']) await tapRow(page, id);
    let s = await readSheet(page);
    assert(s.save === 'บันทึก', `${L} I5: all unpicked → "${s.save}"`);
    await typeName(page, 'ไหล่หลัง ใหม่');
    if (takeShots && main390) await shot(page, `${P}-edit-cleared`);
    const Sb = await snapState(page);
    await saveSheet(page);
    const t = await waitToast(page);
    await settle(page);
    const Sa = await snapState(page);
    const n = nodeById(Sa, 'um-rear381');
    assert(n.name === 'ไหล่หลัง ใหม่' && Array.isArray(n.ex) && n.ex.length === 0, `${L} I5: name "${n.name}", ex ${JSON.stringify(n.ex)}`);
    assert(t.text === 'ไหล่หลัง ใหม่ · ไม่มีท่าตัวอย่างแล้ว' && t.visible, `${L} I5: toast "${t.text}"`);
    checkOnlyNodes(Sb, Sa, ['um-rear381'], `${L} I5`);
    assertAgree(Sa, `${L} I5`);
    const row = await readManageRow(page, 'um-rear381');
    assert(row?.chip === '' && row.name === 'ไหล่หลัง ใหม่', `${L} I5: chip gone ("${row?.chip}"), name "${row?.name}"`);

    // I6 rename only.
    await clearToast(page);
    await openEditFromManage(page, 'um-plain381');
    await typeName(page, 'คอบ่า ใหม่');
    const Sb2 = await snapState(page);
    await saveSheet(page);
    const t2 = await waitToast(page);
    await settle(page);
    const Sa2 = await snapState(page);
    const n2 = nodeById(Sa2, 'um-plain381');
    assert(t2.text === 'เปลี่ยนชื่อแล้ว', `${L} I6: toast "${t2.text}"`);
    assert(n2.name === 'คอบ่า ใหม่' && stableStr(n2.ex) === stableStr(['shrug']), `${L} I6: renamed, ex kept (${JSON.stringify(n2)})`);
    checkOnlyNodes(Sb2, Sa2, ['um-plain381'], `${L} I6`);
    await closeManage(page);
  }

  // I9 stale snapshot happens in its own app (sectionI9).
  void scheme; void vw;
}

const dark = (scheme) => scheme === 'dark';

async function sectionI7(page, L) {
  await installPendingSpy(page);
  await settle(page);
  await openManage(page);
  await openGroupInManage(page, 'bg-back');
  await noWrite(page, `${L} I7`, 'unknown ids: open + unchanged save', async () => {
    await openEditFromManage(page, 'um-rear381');
    const s = await readSheet(page);
    assert(s.rows.filter((r) => r.pressed === 'true').length === 2 && s.heads[0] === 'ท่าในกล้ามนี้ · 2 ท่า' && s.save === 'บันทึก · 2 ท่า',
      `${L} I7: 2 pinned rows, "${s.save}" (unknown id hidden + not counted)`);
    await saveSheet(page);
    await page.waitForTimeout(300);
  });
  const row0 = await readManageRow(page, 'um-rear381');
  assert(row0?.chip === '2 ท่า', `${L} I7: chip counts known ids only ("${row0?.chip}")`);
  await clearToast(page);
  await openEditFromManage(page, 'um-rear381');
  await tapRow(page, 'reverse-pec-deck');
  const Sb = await snapState(page);
  await saveSheet(page);
  const t = await waitToast(page);
  await settle(page);
  const Sa = await snapState(page);
  const n = nodeById(Sa, 'um-rear381');
  assert(stableStr(n.ex) === stableStr(['rear-delt-fly', 'face-pull', 'zz-unknown-id', 'reverse-pec-deck']), `${L} I7: ex keeps the unknown id in place + the new one (${JSON.stringify(n.ex)})`);
  assert(t.text === 'ไหล่หลัง · 3 ท่าตัวอย่าง', `${L} I7: toast "${t.text}"`);
  const row = await readManageRow(page, 'um-rear381');
  assert(row?.chip === '3 ท่า', `${L} I7: chip "${row?.chip}"`);
  checkOnlyNodes(Sb, Sa, ['um-rear381'], `${L} I7`);
  assertAgree(Sa, `${L} I7`);
}

/** I9: a guide action under the sample sheet must not be overwritten by a later บันทึก. */
async function sectionI9(page, L) {
  await installPendingSpy(page);
  await settle(page);
  await openManage(page);
  await openGroupInManage(page, 'bg-back');
  await openEditFromManage(page, 'um-rear381');
  await tapEl(page, '#muscle-sample-list [data-ex-info="reverse-pec-deck"]');
  await waitShown(page, 'muscle-picker-overlay', 8000);
  await page.waitForTimeout(250);
  const S0 = await snapState(page);
  const cellsBefore = JSON.parse(S0.mem.cells || '{}');

  // ใส่แผนวันนี้ (written as in 380; the sample sheet stays open).
  await tapEl(page, '#muscle-picker-body [data-xp-plan="reverse-pec-deck"]');
  await page.waitForTimeout(400);
  const S1 = await snapState(page);
  const plan1 = JSON.parse(S1.mem.movePlan || '{}')[DATE_KEY];
  assert(plan1 && (plan1.ids || []).includes('reverse-pec-deck'), `${L} I9: ใส่แผนวันนี้ wrote the plan entry (${JSON.stringify(plan1)})`);
  assert((await readSheet(page)).open, `${L} I9: sample sheet still open under the guide`);

  // เล่นแล้ว (marks written; the sets sheet opens on top).
  await tapEl(page, '#muscle-picker-body [data-xp-today]');
  await waitShown(page, 'muscle-sets-overlay', 8000);
  await page.waitForTimeout(250);
  const S2 = await snapState(page);
  const cellsMid = JSON.parse(S2.mem.cells || '{}');
  const newCells = Object.keys(cellsMid).filter((k) => cellsMid[k] !== cellsBefore[k]);
  assert(newCells.length >= 1, `${L} I9: เล่นแล้ว wrote marks (${newCells.join(',')})`);
  assert(JSON.parse(S2.mem.moveLog || '{}')[DATE_KEY]?.names?.length >= 1, `${L} I9: เล่นแล้ว wrote the move log`);

  await tapEl(page, '#muscle-sets-close');
  await waitHidden(page, 'muscle-sets-overlay');
  await page.waitForTimeout(200);
  let s = await readSheet(page);
  assert(s.open && s.save === 'บันทึก · 2 ท่า', `${L} I9: sample sheet still open with "${s.save}" after the sets sheet closed`);
  await tapRow(page, 'reverse-pec-deck');
  s = await readSheet(page);
  assert(s.save === 'บันทึก · 3 ท่า', `${L} I9: picked reverse-pec-deck → "${s.save}"`);
  await saveSheet(page);
  await settle(page);
  const S3 = await snapState(page);
  const n = nodeById(S3, 'um-rear381');
  assert(stableStr(n.ex) === stableStr(['rear-delt-fly', 'face-pull', 'reverse-pec-deck']), `${L} I9: ex has 3 ids (${JSON.stringify(n.ex)})`);
  const plan3 = JSON.parse(S3.mem.movePlan || '{}')[DATE_KEY];
  const cells3 = JSON.parse(S3.mem.cells || '{}');
  assert(plan3 && (plan3.ids || []).includes('reverse-pec-deck'), `${L} I9: plan entry still there after บันทึก`);
  assert(newCells.every((k) => cells3[k] === cellsMid[k]), `${L} I9: the new marks are still there after บันทึก`);
  assert(JSON.parse(S3.mem.moveLog || '{}')[DATE_KEY]?.names?.length >= 1, `${L} I9: move log still there after บันทึก`);
  assertAgree(S3, `${L} I9`);
}

/* ───────────────────────── K. offline ───────────────────────── */

async function sectionK(page, L) {
  await installPendingSpy(page);
  await settle(page);
  await openManage(page);
  await openGroupInManage(page, 'bg-back');
  await page.evaluate(() => { window.__PNOTE_SYNC_TEST__.online = false; window.dispatchEvent(new Event('offline')); });
  await page.waitForTimeout(200);
  const baseIds = await pendingSpyReset(page);
  await openAddIn(page, 'bg-back');
  await typeName(page, 'ไหล่หลัง ออฟไลน์');
  await tapRow(page, 'rear-delt-fly');
  const Sb = await snapState(page);
  await saveSheet(page);
  await page.waitForTimeout(400);
  const Sc = await snapState(page);
  const ops = await pendingSpyNewOps(page, baseIds);
  const structOps = ops.filter((o) => o.kind === 'patchMuscleTreeStruct');
  assert(ops.length === 1 && structOps.length === 1, `${L} K1: exactly one new pending op, patchMuscleTreeStruct (${ops.map((o) => o.kind).join(',') || 'none'})`);
  const opNode = structOps[0]?.tree?.nodes?.find((n) => n.name === 'ไหล่หลัง ออฟไลน์');
  assert(stableStr(opNode?.ex) === stableStr(['rear-delt-fly']), `${L} K1: op node carries ex (${JSON.stringify(opNode?.ex)})`);
  assert(Sc.remote === Sb.remote, `${L} K1: remote unchanged while offline`);
  assert(umNodes(Sc).some((n) => n.name === 'ไหล่หลัง ออฟไลน์'), `${L} K1: local has the row`);
  await page.evaluate(() => { window.__PNOTE_SYNC_TEST__.online = true; window.dispatchEvent(new Event('online')); });
  await page.waitForTimeout(1500);
  await settle(page);
  const Sd = await snapState(page);
  const remoteNode = nodesOf(Sd, 'remoteTree').find((n) => n.name === 'ไหล่หลัง ออฟไลน์');
  assert(stableStr(remoteNode?.ex) === stableStr(['rear-delt-fly']), `${L} K2: back online, remote node has ex (${JSON.stringify(remoteNode?.ex)})`);
  let pend = [];
  try { pend = JSON.parse(Sd.pending || '[]'); } catch { pend = ['?']; }
  assert(Array.isArray(pend) && pend.length === 0, `${L} K2: pending empty (${pend.length})`);
  assertAgree(Sd, `${L} K2`);
  await closeManage(page);
}

/* ───────────────────────── L. unchanged flows ───────────────────────── */

function checkPlainRect(s, key, vw, wk, L) {
  const bm = beforeMetrics?.plainSheet;
  const names = PLAIN_KEYS[key];
  const b = bm?.[vw >= 430 ? names[1] : names[0]];
  if (wk) {
    assert(s.rect.h > 150 && s.rect.h < 320, `${L}: plain sheet height ${s.rect.h} (WebKit, no pixel baseline)`);
    return;
  }
  if (!b) { assert(false, `${L}: before plainSheet.${key} available`); return; }
  assert(Math.abs(s.rect.h - b.height) <= 0.5 && Math.abs(s.rect.top - b.top) <= 0.5 && Math.abs(s.rect.w - b.width) <= 0.5 && Math.abs(s.rect.left - b.left) <= 0.5,
    `${L}: sheet rect ${s.rect.top.toFixed(1)}/${s.rect.h.toFixed(1)}/${s.rect.w} = before ${b.top.toFixed(1)}/${b.height.toFixed(1)}/${b.width}`);
  assert(Math.abs(s.countFs - b.countFs) <= 0.01, `${L}: counter font ${s.countFs} = before ${b.countFs}`);
}

async function sectionL(page, L, ctx) {
  const { vw, wk, takeShots, main390 } = ctx;
  await openManage(page);

  // L1 cardio: the + ท่าคาร์ดิโอ button and + on the cardio group.
  await tapEl(page, '#muscle-add-child');
  await waitShown(page, 'muscle-name-overlay');
  await page.waitForTimeout(150);
  let s = await readSheet(page);
  checkPlainSheet(s, `${L} L1 + ท่าคาร์ดิโอ`);
  checkPlainRect(s, 'cardio', vw, wk, `${L} L1 + ท่าคาร์ดิโอ`);
  if (takeShots && main390) await shot(page, `${P}-cardio`);
  await cancelSheet(page);

  await openAddIn(page, 'bg-cardio');
  s = await readSheet(page);
  checkPlainSheet(s, `${L} L1 + on cardio group`);
  checkPlainRect(s, 'cardio', vw, wk, `${L} L1 + on cardio group`);
  await page.locator('#muscle-name-input').fill('เดินชัน');
  await page.keyboard.press('Enter');
  await waitHidden(page, 'muscle-name-overlay');
  await settle(page);
  const S = await snapState(page);
  assert(nodesOf(S).some((n) => n.name === 'เดินชัน' && !/^um-/.test(n.id) && !('ex' in n)), `${L} L1: Enter saves เดินชัน (cardio node, no ex)`);

  // L2 rename + add group.
  await openGroupInManage(page, 'bg-back');
  await tapEl(page, '[data-muscle-rename="r-lats"]');
  await waitShown(page, 'muscle-name-overlay');
  await page.waitForTimeout(120);
  s = await readSheet(page);
  checkPlainSheet(s, `${L} L2 rename fixed row`);
  checkPlainRect(s, 'renameRow', vw, wk, `${L} L2 rename fixed row`);
  await cancelSheet(page);
  await tapEl(page, '[data-muscle-rename="bg-back"]');
  await waitShown(page, 'muscle-name-overlay');
  await page.waitForTimeout(120);
  s = await readSheet(page);
  checkPlainSheet(s, `${L} L2 rename fixed group`);
  checkPlainRect(s, 'renameGroup', vw, wk, `${L} L2 rename fixed group`);
  await cancelSheet(page);
  await tapEl(page, '#muscle-add-group');
  await waitShown(page, 'muscle-name-overlay');
  await page.waitForTimeout(120);
  s = await readSheet(page);
  checkPlainSheet(s, `${L} L2 + กลุ่มกล้าม`);
  checkPlainRect(s, 'addGroup', vw, wk, `${L} L2 + กลุ่มกล้าม`);
  await cancelSheet(page);
  await closeManage(page);

  // L3 a fixed row name still opens its ท่าไกด์ sheet, not the name sheet.
  await expandGroup(page, 'bg-back');
  await tapNameBtn(page, 'r-lats'); // DOM click
  await page.waitForTimeout(250);
  const ov = await page.evaluate(() => ({
    region: document.getElementById('muscle-region-overlay')?.hidden === false,
    name: document.getElementById('muscle-name-overlay')?.hidden === false,
  }));
  assert(ov.region && !ov.name, `${L} L3: fixed row name opens ท่าไกด์ (region ${ov.region}), not the name sheet (${ov.name})`);
  await page.evaluate(() => document.querySelector('#muscle-region-overlay [data-close-overlay="muscle-region-overlay"].muscle-tool-btn')?.click());
  await page.waitForTimeout(150);
}

/* ───────────────────────── M. picker parity ───────────────────────── */

async function sectionM(page, L) {
  const want0 = beforeMetrics?.pickerSearch || {};
  const queries = Object.keys(want0);
  assert(queries.length === 12, `${L} M: before-metrics has 12 queries (${queries.length})`);
  await tapEl(page, '#muscle-add-exercise');
  await waitShown(page, 'muscle-picker-overlay', 8000);
  const bad = [];
  for (const q of queries) {
    await page.fill('#muscle-picker-search', q);
    await page.waitForTimeout(250);
    const got = await page.evaluate(() => [...document.querySelectorAll('#muscle-picker-body [data-xp-detail]')].map((el) => el.getAttribute('data-xp-detail')));
    if (stableStr(got) !== stableStr(want0[q])) bad.push(`${q}: ${got.length} vs ${want0[q].length}`);
  }
  assert(bad.length === 0, `${L} M: ท่าไกด์ search ids = before for ${queries.length} queries (bad ${JSON.stringify(bad)})`);
  await page.evaluate(() => document.querySelector('[data-close-overlay="muscle-picker-overlay"].muscle-tool-btn, #muscle-picker-overlay [data-close-overlay="muscle-picker-overlay"]')?.click());
  await page.waitForFunction(() => document.getElementById('muscle-picker-overlay')?.hidden === true, null, { timeout: 5000 }).catch(() => null);
}

/* ───────────────────────── N. table identity (Node) ───────────────────────── */

async function nodeChecks() {
  assert(!!exampleLocalData381({ variant: 'custom' }) && !!exampleLocalData381({ variant: 'unknown' }), 'node: fixture custom/unknown verified at import');
  const dates = [];
  for (let i = 0; i < 7; i += 1) {
    const [y, m, d] = DATE_KEY.split('-').map(Number);
    dates.push(new Date(Date.UTC(y, m - 1, d - i)).toISOString().slice(0, 10));
  }
  for (const variant of ['default', 'custom']) {
    const tree = treeMod.normalizeMuscleTree(exampleLocalData381({ variant }).calorie.muscleTree);
    const html = treeMod.renderMuscleLogTableHtml(tree, {
      dates, selectedId: '', todayKey: DATE_KEY, expandAll: false, expandedIds: new Set(variant === 'custom' ? ['bg-back'] : []),
    });
    const base = beforeMetrics?.tableHtml380?.[variant];
    if (variant === 'default') {
      if (Number(BUILD) <= 381) {
        assert(!!base && html === base, 'node N: default table HTML = 380 byte for byte');
      } else {
        const rowIds = (s) => [...String(s || '').matchAll(/<tr class="mt-row[^"]*"[^>]* data-node-id="([^"]+)"/g)].map((m) => m[1]);
        const baseIds = rowIds(base);
        const ids = rowIds(html);
        assert(!!html && html.includes('<table class="muscle-table is-muscle-view" id="muscle-table"')
          && baseIds.length > 0 && stableStr(ids) === stableStr(baseIds),
          `node N: default table still renders (build ${BUILD})`);
        if (base && html !== base) console.log(`note: default table HTML drifted since 380 (build ${BUILD})`);
      }
    } else {
      const count = html.split(NEW_TITLE).length - 1;
      const back = html.split(NEW_TITLE).join(OLD_TITLE);
      assert(count === 2, `node N: custom table has the new title on both um-* rows (${count})`);
      if (Number(BUILD) <= 381) {
        assert(!!base && back === base, 'node N: custom table = 380 once the one title string is put back');
      } else if (base && back !== base) {
        console.log(`note: custom table HTML drifted since 380 (build ${BUILD})`);
      }
    }
  }
}

/* ───────────────────────── P. photo regression (copied from 380, extended) ───────────────────────── */

async function openOverlayIds(page) {
  return page.evaluate(() => [...document.querySelectorAll('.muscle-manage-overlay, #mphoto-overlay, #mphoto-up-overlay, #muscle-sets-overlay')]
    .filter((el) => !el.hidden).map((el) => el.id));
}

async function photoRegression(engine, base, { device, takeShots = true, tag = 'photo', scheme = 'light' } = {}) {
  console.log(`\n=== ${tag} regression ===`);
  const L = tag;
  const app = await newApp(engine, base, exampleLocalData381({ variant: 'default' }), { device, scheme });
  const { page } = app;
  try {
    await scrollTableIntoView(page);
    await tapNameBtn(page, 'bg-chest');
    await page.waitForTimeout(150);
    const before = await page.evaluate(() => ({
      exp: document.querySelector('.mt-name-btn[data-node-id="bg-chest"]')?.getAttribute('aria-expanded'),
      collapsed: localStorage.getItem('pnote_muscle_collapsed'),
    }));
    assert(before.exp === 'true', `${L}: อก expanded before photo tap`);

    const pt = await page.evaluate(() => {
      const host = document.getElementById('muscle-scroll');
      const btn = document.querySelector('.mt-photo-btn[data-photo-row="r-chest-upper"]');
      if (!btn || !host) return null;
      const hr = host.getBoundingClientRect();
      const thead = host.querySelector('thead')?.getBoundingClientRect();
      let r = btn.getBoundingClientRect();
      if (r.top < (thead?.bottom ?? hr.top) + 2 || r.bottom > hr.bottom - 2) {
        host.scrollTop += r.top - ((thead?.bottom ?? hr.top) + 8);
        r = btn.getBoundingClientRect();
      }
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const top = document.elementFromPoint(x, y);
      const prev = btn.previousElementSibling;
      return {
        x, y,
        hit: top?.closest?.('.mt-photo-btn') === btn,
        siblingOfName: !!prev?.classList?.contains('mt-name-btn'),
        nested: !!btn.closest('.mt-name-btn'),
      };
    });
    assert(pt && pt.siblingOfName && !pt.nested, `${L}: .mt-photo-btn sibling after name`);
    assert(pt?.hit, `${L}: photo btn owns centre`);
    await page.touchscreen.tap(pt.x, pt.y);
    await waitShown(page, 'mphoto-overlay');
    const loaded = await page.waitForSelector('.mphoto-frame.is-loaded', { timeout: 3000 }).then(() => true).catch(() => false);
    await page.waitForTimeout(200);
    const viewer = await page.evaluate(() => ({
      title: document.getElementById('mphoto-title')?.textContent || '',
      src: document.getElementById('mphoto-img')?.getAttribute('src') || '',
      cap: document.getElementById('mphoto-body')?.textContent || '',
      take: !!document.querySelector('[data-mphoto-take]'),
      upExists: !!document.getElementById('mphoto-up-overlay'),
      upHidden: document.getElementById('mphoto-up-overlay')?.hidden === true,
      exp: document.querySelector('.mt-name-btn[data-node-id="bg-chest"]')?.getAttribute('aria-expanded'),
      collapsed: localStorage.getItem('pnote_muscle_collapsed'),
      regionHidden: document.getElementById('muscle-region-overlay')?.hidden === true,
      nameHidden: document.getElementById('muscle-name-overlay')?.hidden === true,
      hasCue: !!document.querySelector('#mphoto-overlay .sets-cue'),
    }));
    assert(viewer.title.includes('อกบน'), `${L}: title อกบน`);
    assert(viewer.src.startsWith('data:image/png'), `${L}: src data:image/png`);
    assert(loaded, `${L}: frame loaded`);
    assert(/1\s*\/\s*2/.test(viewer.cap), `${L}: caption 1/2`);
    assert(viewer.exp === before.exp && viewer.collapsed === before.collapsed, `${L}: camera no toggle`);
    assert(viewer.regionHidden && viewer.nameHidden, `${L}: region + name sheet hidden`);
    assert(!viewer.hasCue, `${L}: photo sets block has no cue`);

    await page.evaluate(() => document.querySelector('[data-mphoto-step="1"]')?.click());
    await page.waitForTimeout(200);
    const cap2 = await page.evaluate(() => document.getElementById('mphoto-body')?.textContent || '');
    assert(/2\s*\/\s*2/.test(cap2), `${L}: step → 2/2`);
    const html = await normalizePhotoSetsHtml(page);
    assert(!!beforeMetrics?.photoSetsHtml && html === beforeMetrics.photoSetsHtml, `${L}: photo sets-block HTML = before`);
    if (takeShots) await shot(page, scheme === 'dark' ? `${P}-photo-dark` : `${P}-photo`);
    assert(viewer.take, `${L}: take exists`);
    assert(viewer.upExists && viewer.upHidden, `${L}: up overlay hidden`);

    await page.evaluate(() => {
      document.querySelector('#mphoto-overlay .muscle-manage-head [data-close-overlay="mphoto-overlay"]')?.click();
    });
    await waitHidden(page, 'mphoto-overlay');

    await page.evaluate(() => {
      document.querySelector('.mt-photo-dot[data-photo-row="r-chest-upper"][data-photo-date="2026-11-30"]')?.click();
    });
    await waitShown(page, 'mphoto-overlay');
    const capDot = await page.evaluate(() => document.getElementById('mphoto-body')?.textContent || '');
    assert(/1\s*\/\s*2/.test(capDot), `${L}: day-dot 1/2`);
    await page.evaluate(() => {
      document.querySelector('#mphoto-overlay .muscle-manage-head [data-close-overlay="mphoto-overlay"]')?.click();
    });
    await waitHidden(page, 'mphoto-overlay');

    await tapNameBtn(page, 'bg-back');
    await page.waitForTimeout(120);
    await page.evaluate(() => {
      document.querySelector('.mt-photo-dot[data-photo-row="r-lats"][data-photo-date="2026-11-27"]')?.click();
    });
    await waitShown(page, 'muscle-sets-overlay');
    const setsCue = await page.evaluate(() => !!document.querySelector('#muscle-sets-overlay .sets-cue'));
    assert(!setsCue, `${L}: sets-only dot opens sets sheet (no cue)`);
    await page.evaluate(() => document.getElementById('muscle-sets-close')?.click());
    await waitHidden(page, 'muscle-sets-overlay');

    const blocked = page.__pnoteBlockedExternal?.() || {};
    const sum = (blocked.firebasestorage || 0) + (blocked.storageGoogleapis || 0)
      + (blocked.firestoreGoogleapis || 0) + (blocked.musclePhotos || 0) + (blocked.filesApi || 0);
    assert(sum === 0, `${L}: 0 storage/firestore/files (${JSON.stringify(blocked)})`);
    const fsStats = await page.evaluate(() => window.__PNOTE_SYNC_TEST__?.filesStats || {});
    assert(!fsStats.uploadThrows && !fsStats.deleteThrows, `${L}: 0 upload/delete calls`);
  } finally {
    await closeApp(app);
  }

  // Extension (381): photo + mark entry points on user-added rows never open the name sheet.
  const app2 = await newApp(engine, base, exampleLocalData381({ variant: 'custom' }), { device, scheme });
  const p2 = app2.page;
  try {
    const L2 = `${L} custom`;
    await expandGroup(p2, 'bg-back');
    const pt = await p2.evaluate(() => {
      const host = document.getElementById('muscle-scroll');
      const btn = document.querySelector('.mt-photo-btn[data-photo-row="um-rear381"]');
      if (!btn || !host) return null;
      const hr = host.getBoundingClientRect();
      const thead = host.querySelector('thead')?.getBoundingClientRect();
      let r = btn.getBoundingClientRect();
      if (r.top < (thead?.bottom ?? hr.top) + 2 || r.bottom > hr.bottom - 2) {
        host.scrollTop += r.top - ((thead?.bottom ?? hr.top) + 8);
        r = btn.getBoundingClientRect();
      }
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      return { x, y, hit: document.elementFromPoint(x, y)?.closest?.('.mt-photo-btn') === btn };
    });
    assert(pt?.hit, `${L2}: 📷 on um-rear381 owns its centre`);
    await p2.touchscreen.tap(pt.x, pt.y);
    await waitShown(p2, 'mphoto-overlay');
    await p2.waitForTimeout(300);
    const open = await openOverlayIds(p2);
    const wantPrimary = beforeMetrics?.customPhoto?.primary || 'mphoto-overlay';
    assert(open.includes(wantPrimary) && !open.includes('muscle-name-overlay'), `${L2}: 📷 on um-rear381 opens ${wantPrimary} (open: ${open.join(',')}); name sheet hidden`);
    await p2.evaluate(() => {
      document.querySelector('#mphoto-overlay .muscle-manage-head [data-close-overlay="mphoto-overlay"]')?.click();
    });
    await waitHidden(p2, 'mphoto-overlay');

    // A tap on today's cell of um-plain381: the mark cycles, the name sheet stays hidden.
    const Sb = await snapState(p2);
    await p2.evaluate((dk) => document.querySelector(`.mt-mark-btn[data-mark-node="um-plain381"][data-date="${dk}"]`)?.click(), DATE_KEY); // DOM click
    await p2.waitForTimeout(500);
    await settle(p2);
    const Sa = await snapState(p2);
    const changed = TREE_KEYS.filter((k) => Sb.local[k] !== Sa.local[k]);
    const baseChanged = beforeMetrics?.customMark?.tap?.changed || [];
    if (baseChanged.length) {
      assert(stableStr(changed.filter((k) => k === 'cells')) === stableStr(baseChanged.filter((k) => k === 'cells')), `${L2}: mark tap changes the same keys as before (${changed.join(',')} vs ${baseChanged.join(',')})`);
    } else {
      console.log(`${L2}: before-metrics customMark.changed is empty (its cell selector matched nothing); asserting the behaviour directly`);
    }
    assert(changed.includes('cells') && !changed.includes('nodes'), `${L2}: mark tap writes a cell, no node (changed ${changed.join(',')})`);
    assert(Object.keys(JSON.parse(Sa.local.cells)).includes(`um-plain381|${DATE_KEY}`), `${L2}: cell um-plain381|${DATE_KEY} marked`);
    const nameHidden = await p2.evaluate(() => document.getElementById('muscle-name-overlay')?.hidden === true);
    assert(nameHidden, `${L2}: name sheet stays hidden after the mark tap`);
  } finally {
    await closeApp(app2);
  }
}

/* ───────────────────────── runSuite ───────────────────────── */

async function runSuite(engine, base, { width, height, scheme, device, takeShots = true }) {
  const wk = !!device;
  const vw = device?.viewport?.width || width;
  const vh = device?.viewport?.height || height;
  const isDark = scheme === 'dark';
  const label = device ? `webkit-${vw}x${vh}-${scheme}` : `${width}x${height}-${scheme}`;
  const sfx = suffixFor(vw, isDark);
  const main390 = vw === 390 && !isDark && !wk;
  const ctx = { vw, vh, wk, scheme, dark: isDark, sfx, takeShots, main390, topC: 0 };
  console.log(`\n=== ${label} ===`);

  // default fixture: B, C, D, E, F, G, H, (K).
  {
    const app = await newApp(engine, base, exampleLocalData381({ variant: 'default' }), { width, height, scheme, device });
    const { page } = app;
    try {
      const L = `${label} create`;
      await checkBuild(page, `${L} B`);
      await sectionCDE(page, L, ctx);
      await sectionF(page, L, ctx);
      await sectionG(page, L, ctx);
      await sectionD5Group(page, L, ctx);
      await sectionH(page, L, ctx);
      if (!wk) {
        await sectionK(page, `${label} offline`);
        await sectionM(page, `${label} picker`);
      }
    } finally {
      await closeApp(app);
    }
  }

  // default fixture, fresh: L unchanged flows.
  {
    const app = await newApp(engine, base, exampleLocalData381({ variant: 'default' }), { width, height, scheme, device });
    try {
      await sectionL(app.page, `${label} unchanged`, ctx);
    } finally {
      await closeApp(app);
    }
  }

  // custom fixture: I1–I6, I8.
  {
    const app = await newApp(engine, base, exampleLocalData381({ variant: 'custom' }), { width, height, scheme, device });
    try {
      await sectionI(app.page, `${label} edit`, { ...ctx, variant: 'custom' });
    } finally {
      await closeApp(app);
    }
  }
  if (wk) return;

  // unknown ids, I7 + I8.
  {
    const app = await newApp(engine, base, exampleLocalData381({ variant: 'unknown' }), { width, height, scheme, device });
    try {
      const { page } = app;
      const L = `${label} unknown`;
      const S = await snapState(page);
      const seed = exampleLocalData381({ variant: 'unknown' }).calorie.muscleTree.nodes.filter((n) => /^um-/.test(n.id));
      const strip = (list) => stableStr(list.map(({ id, name, parentId, order, ex, at }) => ({ id, name, parentId, order, ex, at })));
      assert(strip(umNodes(S)) === strip(seed) && strip(umNodes(S, 'remoteTree')) === strip(seed), `${L} I8: boot + open กล้าม wrote nothing (um-* nodes as seeded)`);
      await sectionI7(page, L);
    } finally {
      await closeApp(app);
    }
  }

  // custom fixture, fresh: I9.
  {
    const app = await newApp(engine, base, exampleLocalData381({ variant: 'custom' }), { width, height, scheme, device });
    try {
      await sectionI9(app.page, `${label} stale`);
    } finally {
      await closeApp(app);
    }
  }
}

function writePairs() {
  const map = [
    ['name', 'open'], ['name-dark', 'open-dark'], ['name-430', 'open-430'], ['name-typed', 'suggest'],
    ['manage', 'manage'], ['manage-dark', 'manage-dark'], ['manage-430', 'manage-430'], ['rename', 'edit'],
    ['table', 'table'], ['table-dark', 'table-dark'], ['cardio', 'cardio'], ['photo', 'photo'],
  ];
  map.forEach(([k, after]) => {
    const bp = path.join(SHOTS, `${P}-before-${k}.png`);
    const ap = path.join(SHOTS, `${P}-${after}.png`);
    const out = path.join(SHOTS, `${P}-pair-${k}.png`);
    if (fs.existsSync(bp) && fs.existsSync(ap)) composePair(bp, ap, out);
    else console.log('skip pair missing', path.basename(out));
  });
}

async function main() {
  console.log('build:', BUILD, 'PINNED_ISO', PINNED_ISO, 'shots →', SHOTS);
  assert(Number(BUILD) >= 381, `suite expects build ≥381 (got ${BUILD})`);
  assert(!!beforeMetrics, 'before-metrics readable');
  assert(JSON.stringify(ALLOW_X_SCROLL) === beforeMetrics?.allowlist, 'ALLOW_X_SCROLL = before');
  if (want('node')) await guarded('node checks', nodeChecks);

  const { server, base } = await startServer();
  const browser = await chromium.launch({ headless: true });
  let webkitNote = 'webkit not attempted';
  try {
    for (const scheme of ['light', 'dark']) {
      for (const [width, height] of [[390, 844], [430, 932]]) {
        const label = `${width}x${height}-${scheme}`;
        if (!want(label)) continue;
        await guarded(label, () => runSuite(browser, base, { width, height, scheme, takeShots: true }));
      }
    }
    if (want('photo')) await guarded('photo', () => photoRegression(browser, base, { takeShots: true, tag: 'photo' }));
    if (want('photo-dark')) await guarded('photo-dark', () => photoRegression(browser, base, { takeShots: true, tag: 'photo-dark', scheme: 'dark' }));

    console.log('\n=== webkit (W) ===');
    if (SKIP_WEBKIT) {
      webkitNote = 'webkit skipped (PNOTE_381_SKIP_WEBKIT=1)';
    } else if (!want('webkit')) {
      webkitNote = 'webkit skipped (PNOTE_381_ONLY does not list webkit)';
    } else {
      let wk = null;
      try {
        wk = await webkit.launch({ headless: true });
      } catch (err) {
        webkitNote = `webkit launch failed (best-effort): ${err?.message || err}`;
        console.error(webkitNote);
      }
      if (wk) {
        const before = failed;
        try {
          const device = devices['iPhone 15 Pro Max'];
          await guarded('webkit', () => runSuite(wk, base, {
            width: 430, height: 932, scheme: 'light', device, takeShots: false,
          }));
          await guarded('webkit-photo', () => photoRegression(wk, base, { device, takeShots: false, tag: 'webkit-photo' }));
        } finally {
          await wk.close();
        }
        const n = failed - before;
        webkitNote = n
          ? `webkit iPhone 15 Pro Max 430x739 light (B, C, D1–D3, E1–E4, F, G, H, I1–I4, L, P): ${n} assertion(s) failed`
          : 'webkit iPhone 15 Pro Max 430x739 light (B, C, D1–D3, E1–E4, F, G, H, I1–I4, L, P): ok';
      }
    }
  } finally {
    await browser.close();
    server.close();
  }

  const ext = external.firebasestorage + external.storageGoogleapis + external.firestoreGoogleapis
    + external.musclePhotos + external.filesApi + (external.other || 0);
  assert(external.pages > 0 && ext === 0, `suite: 0 Storage/Firestore/files (${JSON.stringify(external)})`);
  assert(external.uploadThrows === 0 && external.deleteThrows === 0, 'suite: 0 upload/delete throws');
  assert(pageErrors.length === 0, `suite: no pageerror / console.error (${pageErrors.length}: ${JSON.stringify(pageErrors.slice(0, 3))})`);
  console.log(`tap fallbacks (DOM click): ${tapFallbacks}`);

  writePairs();
  fs.mkdirSync(PLAN_DIR, { recursive: true });
  fs.writeFileSync(path.join(PLAN_DIR, 'webkit-note.txt'), `${webkitNote}\n`);
  console.log('\nwebkit-note:', webkitNote);
  console.log(`\n${passed} ok / ${failed} fail`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
