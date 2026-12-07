#!/usr/bin/env node
/**
 * Build 393: standalone anatomy reference (anatomy.html + frontend/data/anatomy/*.json).
 *
 * Node: data validator (+ negative case), search/layer unit checks, build/version wiring, static safety scan.
 * Chromium 390×844 + 430×932, light + dark: entry from note.html knowledge nav, tabs, layered view, structure zoom,
 *   expand/collapse, search hit/miss (Thai/English/Latin/alias/diacritics), deep links, internal links,
 *   fetch failure + retry, min font 12px (incl. SVG text), tap targets ≥44, no horizontal overflow,
 *   same-origin requests only, no storage writes, read-only theme.
 * WebKit (iPhone 13): entry, tap-driven search/expand/steps, deep link, audits.
 *
 *   node scripts/test-anatomy-393.mjs
 * Screenshots: .tmp-artifacts/anatomy-plan/shots/ (override PNOTE_ANATOMY_SHOTS).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ROOT, FRONTEND, BUILD, PINNED_ISO, startServer, boot, exampleLocalData, chromium, webkit, devices,
} from './muscle-376-fixture.mjs';
import { repinPageDate } from './pin-page-clock.mjs';
import { validate } from './validate-anatomy-data.mjs';
import { buildModel, buildSearchIndex, searchIndex, layerMembers, normalizeSearch, shortCite } from '../frontend/js/anatomy-data.js';

const SHOTS = process.env.PNOTE_ANATOMY_SHOTS || path.join(ROOT, '.tmp-artifacts/anatomy-plan/shots');
fs.mkdirSync(SHOTS, { recursive: true });
const DATA = path.join(FRONTEND, 'data/anatomy');

let okN = 0; let failN = 0;
const ok = (cond, msg, extra) => {
  if (cond) { okN += 1; console.log(`ok: ${msg}`); } else { failN += 1; console.log(`FAIL: ${msg}${extra !== undefined ? ` ${JSON.stringify(extra).slice(0, 400)}` : ''}`); }
  return cond;
};
const shotsTaken = [];
async function shot(target, name, opts = {}) {
  const dest = path.join(SHOTS, name);
  await target.screenshot({ path: dest, ...opts });
  shotsTaken.push(name);
}

/* ---------------- Node: data + wiring ---------------- */

function nodeChecks() {
  const v = validate(DATA);
  ok(v.errors.length === 0, `validator: anatomy data valid (${v.errors.length} errors)`, v.errors.slice(0, 5));
  ok(v.warnings.length === 0, `validator: no warnings (${v.warnings.length})`, v.warnings.slice(0, 5));
  ok(v.stats.byKind.muscle >= 45, `data: ≥45 muscles (got ${v.stats.byKind.muscle})`);
  ok(v.stats.byKind['structure-level'] === 6, 'data: 6 structure levels');
  ok(v.stats.byKind.layer === 7 && v.stats.byKind.region === 7, 'data: 7 layers + 7 regions');
  console.log(`stats: ${JSON.stringify({ latin: v.stats.latin, thai: v.stats.thai, heads: v.stats.headsAndMembers })}`);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'anat-bad-'));
  for (const f of fs.readdirSync(DATA)) if (f.endsWith('.json')) fs.copyFileSync(path.join(DATA, f), path.join(tmp, f));
  const chest = path.join(tmp, 'muscles-chest.json');
  fs.writeFileSync(chest, fs.readFileSync(chest, 'utf8').replace('"region": "chest",', '"region": "chest", "region": "chest",'));
  const claims = JSON.parse(fs.readFileSync(path.join(tmp, 'claims.json'), 'utf8'));
  delete claims.entries['inner-chest'];
  claims.entries['biceps-peak'].evidence = 'D';
  fs.writeFileSync(path.join(tmp, 'claims.json'), JSON.stringify(claims));
  const arms = JSON.parse(fs.readFileSync(path.join(tmp, 'muscles-arms.json'), 'utf8'));
  arms.entries['musculus-biceps-brachii'].layer = 'not-a-layer';
  arms.entries['musculus-biceps-brachii'].names.thai = 'Biceps';
  fs.writeFileSync(path.join(tmp, 'muscles-arms.json'), JSON.stringify(arms));
  const bad = validate(tmp);
  const has = (re) => bad.errors.some((e) => re.test(e));
  ok(has(/duplicate key/), 'validator catches duplicate keys');
  ok(has(/unknown claim "inner-chest"/), 'validator catches broken cross-ref');
  ok(has(/evidence "D"/), 'validator catches bad enum');
  ok(has(/layer "not-a-layer" unknown/), 'validator catches unknown layer id');
  ok(has(/thai must be Thai text/), 'validator catches non-Thai text in thai slot');
  fs.rmSync(tmp, { recursive: true, force: true });

  const files = JSON.parse(fs.readFileSync(path.join(DATA, 'manifest.json'), 'utf8')).files;
  const model = buildModel(files.map((file) => ({ file, doc: JSON.parse(fs.readFileSync(path.join(DATA, file), 'utf8')) })));
  const idx = buildSearchIndex(model);
  const q = (s) => searchIndex(idx, s) || new Set();
  ok(q('lats').has('musculus-latissimus-dorsi'), 'search: alias "lats" → latissimus dorsi');
  ok(q('ไตรเซ็ป').has('musculus-triceps-brachii') && q('ไตรเซป').has('musculus-triceps-brachii'), 'search: Thai alias with/without tone mark → triceps');
  ok(q('PECTORALIS MAJOR').has('musculus-pectoralis-major'), 'search: case-insensitive English');
  ok(q('Músculus pectorális').has('musculus-pectoralis-major'), 'search: Latin with diacritics');
  ok(q('scm').has('musculus-sternocleidomastoideus'), 'search: abbreviation SCM');
  ok(q('กะบังลม').has('diaphragma'), 'search: Thai name กะบังลม → diaphragm');
  ok(q('qqzzxx').size === 0, 'search: nonsense → 0 hits');
  ok(searchIndex(idx, '   ') === null, 'search: blank query → null');
  ok(normalizeSearch('Rodríguez-Ridao') === 'rodriguez ridao', 'normalizeSearch strips diacritics + hyphen');
  const deepArms = layerMembers(model, 'arms', 'deep-muscles').map((m) => m.rec.id);
  ok(deepArms.includes('musculus-brachialis') && deepArms.includes('musculus-triceps-brachii'), 'layers: arms deep = brachialis + triceps medial head (partial)', deepArms);
  ok(layerMembers(model, 'core', 'organs').some((m) => m.rec.id === 'visceral-adipose-tissue'), 'layers: core organs include visceral fat');
  ok(shortCite(model.get('rodriguez-ridao-2020-bench-inclination')) === 'Rodríguez-Ridao et al., 2020', 'shortCite: et al. form');
  ok(shortCite(model.get('lehman-mcgill-2001-rectus-abdominis')) === 'Lehman & McGill, 2001', 'shortCite: two authors');

  ok(BUILD === '394', `note.html pnote-build is 394 (got ${BUILD})`);
  const anat = fs.readFileSync(path.join(FRONTEND, 'anatomy.html'), 'utf8');
  ok(/pnote-build" content="394"/.test(anat), 'anatomy.html pnote-build 394');
  const vs = [...anat.matchAll(/\?v=(\d+)/g)].map((m) => m[1]);
  ok(vs.length >= 4 && vs.every((x) => x === '394'), `anatomy.html every ?v=394 (${vs.length})`);
  const stale = [];
  const walk = (dir) => {
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
      const fp = path.join(dir, f.name);
      if (f.isDirectory()) walk(fp);
      else if (/\.(html|js|css)$/.test(f.name)) {
        for (const m of fs.readFileSync(fp, 'utf8').matchAll(/\?v=(\d+)/g)) if (m[1] !== BUILD) stale.push(`${path.relative(FRONTEND, fp)}:${m[1]}`);
      }
    }
  };
  walk(FRONTEND);
  ok(stale.length === 0, 'every ?v= in frontend matches build', stale.slice(0, 5));
  const note = fs.readFileSync(path.join(FRONTEND, 'note.html'), 'utf8');
  ok(!/id="muscle-anatomy-link"|id="muscle-chem-link"/.test(note), 'note.html: old muscle-sheet knowledge tiles removed');
  ok(/id="dock-knowledge"/.test(note) && /id="knowledge-anatomy-link" href="anatomy.html"/.test(note), 'note.html: anatomy link in dock knowledge group');
  ok(/id="knowledge-chem-link" href="chem.html"/.test(note), 'note.html: chem link in dock knowledge group (build 394)');
  ok(note.indexOf('id="dock-knowledge"') > note.indexOf('id="calorie-topnav"'), 'note.html: knowledge group lives in #calorie-topnav');
  const fb = JSON.parse(fs.readFileSync(path.join(ROOT, 'firebase.json'), 'utf8'));
  const hdr = (src) => fb.hosting.headers.find((h) => h.source === src);
  ok(hdr('/anatomy.html')?.headers.some((h) => h.key === 'Content-Security-Policy' && /connect-src 'self'/.test(h.value) && !/googleapis|gstatic/.test(h.value)), 'firebase.json: strict CSP for /anatomy.html');
  ok(hdr('/data/**')?.headers.some((h) => h.key === 'Cache-Control' && h.value === 'no-cache'), 'firebase.json: /data/** no-cache');
  const src = ['anatomy.js', 'anatomy-data.js', 'anatomy-svg.js', 'anatomy-theme.js'].map((f) => fs.readFileSync(path.join(FRONTEND, 'js', f), 'utf8')).join('\n')
    + fs.readFileSync(path.join(FRONTEND, 'css/anatomy.css'), 'utf8') + anat;
  ok(!/https?:\/\/(?!www\.w3\.org)/.test(src), 'anatomy sources: no absolute http(s) URLs');
  ok(!/firebase|firestore|gstatic|googleapis/i.test(src.replace(/NO Firebase|No Firebase|no Firebase/g, '')), 'anatomy sources: no Firebase/Firestore/googleapis references');
  ok(!/localStorage\.(setItem|removeItem|clear)|sessionStorage\.(setItem|removeItem|clear)|indexedDB/.test(src), 'anatomy sources: no storage writes');
  ok(!/style=/.test(fs.readFileSync(path.join(FRONTEND, 'js/anatomy.js'), 'utf8') + fs.readFileSync(path.join(FRONTEND, 'js/anatomy-svg.js'), 'utf8')), 'anatomy JS: no inline style attributes (CSP style-src self)');
}

/* ---------------- Browser helpers ---------------- */

/** The 376 fixture fakes an anonymous user (pre-382); the space guard needs the verified owner on the shared space. */
const FAKE_OWNER = {
  uid: 'google-owner',
  email: 'yohaken@gmail.com',
  emailVerified: true,
  isAnonymous: false,
  providerId: 'google.com',
  providerData: [{ providerId: 'google.com', email: 'yohaken@gmail.com' }],
};

async function bootOwner(browserEngine, opts) {
  const booted = await boot(browserEngine, exampleLocalData(), opts);
  await booted.page.addInitScript((user) => {
    if (window.__PNOTE_SYNC_TEST__) window.__PNOTE_SYNC_TEST__.getUser = () => user;
    try {
      localStorage.setItem('pnote_active_space', 'sp-pnote-shared');
      localStorage.setItem('pnote_auth_provider', 'google');
    } catch { /* */ }
  }, FAKE_OWNER);
  return booted;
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

function audit() {
  const vw = window.innerWidth;
  const sr = (el) => el.closest('.an-sr, .an-skip, title, desc');
  const vis = (el) => {
    if (el.closest('[hidden]')) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const tiny = []; let minFont = 99; let minSvgFont = 99;
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (tw.nextNode()) {
    const el = tw.currentNode.parentElement;
    if (!el || !tw.currentNode.textContent.trim() || sr(el) || !vis(el)) continue;
    const svg = el.closest('svg');
    let fs;
    if (svg) {
      const vb = svg.viewBox.baseVal;
      fs = parseFloat(el.getAttribute('font-size') || getComputedStyle(el).fontSize) * (svg.getBoundingClientRect().width / vb.width);
      minSvgFont = Math.min(minSvgFont, fs);
    } else {
      fs = parseFloat(getComputedStyle(el).fontSize);
      minFont = Math.min(minFont, fs);
    }
    if (fs < 11.95) tiny.push({ t: tw.currentNode.textContent.trim().slice(0, 24), fs: Math.round(fs * 10) / 10, cls: String(el.className?.baseVal ?? el.className).slice(0, 30) });
  }
  const small = []; let inline = 0; let targets = 0;
  for (const el of document.querySelectorAll('button, a[href], input, [role="tab"]')) {
    if (sr(el) || !vis(el)) continue;
    if (el.matches('.an-cite, .an-link:not(.an-link-sm)')) { inline += 1; continue; }
    targets += 1;
    const r = el.getBoundingClientRect();
    if (r.height < 43.5 || r.width < 43.5) small.push({ t: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24), h: Math.round(r.height), w: Math.round(r.width), cls: String(el.className).slice(0, 30) });
  }
  const over = [];
  for (const el of document.querySelectorAll('body *')) {
    if (sr(el) || !vis(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.right > vw + 1 || r.left < -1) over.push({ tag: el.tagName, cls: String(el.className?.baseVal ?? el.className).slice(0, 30), l: Math.round(r.left), r: Math.round(r.right) });
  }
  return {
    tiny: tiny.slice(0, 6), tinyN: tiny.length, minFont, minSvgFont: Math.round(minSvgFont * 100) / 100,
    small: small.slice(0, 6), smallN: small.length, targets, inline,
    over: over.slice(0, 6), overN: over.length,
    docOver: document.documentElement.scrollWidth - vw,
  };
}

async function runAudit(page, label) {
  const a = await page.evaluate(audit);
  ok(a.tinyN === 0, `${label}: text ≥12px (min ${a.minFont}px, svg ${a.minSvgFont < 99 ? `min ${a.minSvgFont}px` : 'n/a'})`, a.tiny);
  ok(a.smallN === 0, `${label}: ${a.targets} tap targets ≥44px (inline text links exempt: ${a.inline})`, a.small);
  ok(a.overN === 0 && a.docOver <= 0, `${label}: no horizontal overflow (doc +${a.docOver})`, a.over);
  return a;
}

const ready = (page) => page.waitForFunction(() => document.documentElement.dataset.anatomyReady === '1', null, { timeout: 15000 });
const isOpen = (page, id) => page.evaluate((i) => document.getElementById(`${i}--btn`)?.getAttribute('aria-expanded') === 'true'
  && !document.getElementById(`${i}--body`)?.hidden, id);
const visibleIds = (page) => page.evaluate(() => [...document.querySelectorAll('#an-panel-reference .an-sec')].filter((s) => !s.hidden && !s.closest('[hidden]')).map((s) => s.id));

async function search(page, text) {
  await page.fill('#an-q', text);
  await page.waitForTimeout(260);
}

function installProbes(page) {
  return page.addInitScript(() => {
    if (!/anatomy\.html/.test(location.pathname)) return;
    window.__anWrites = 0;
    for (const m of ['setItem', 'removeItem', 'clear']) {
      const orig = Storage.prototype[m];
      Storage.prototype[m] = function probe(...args) { window.__anWrites += 1; return orig.apply(this, args); };
    }
  });
}

function trackRequests(page, base) {
  const state = { on: false, foreign: [], data: 0 };
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) state.on = /anatomy\.html/.test(f.url()); });
  page.on('request', (req) => {
    if (!state.on) return;
    const u = req.url();
    if (u.includes('/data/anatomy/')) state.data += 1;
    if (!u.startsWith(base) && !u.startsWith('data:') && !u.startsWith('blob:')) state.foreign.push(u);
  });
  return state;
}

/* ---------------- Chromium matrix ---------------- */

async function chromiumCase(browser, base, { width, height, theme }) {
  const tag = `${width}-${theme}`;
  const { context, page } = await bootOwner(browser, { width, height, colorScheme: theme });
  await installProbes(page);
  const net = trackRequests(page, base);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  try {
    await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitReady(page);
    if (theme === 'dark') await page.evaluate(() => document.body.classList.remove('light'));
    await page.locator('#dock-knowledge > summary').click();
    const link = page.locator('#knowledge-anatomy-link');
    await link.waitFor({ state: 'visible' });
    const info = await page.evaluate(() => {
      const menu = document.querySelector('#dock-knowledge .ctn-know-menu');
      const a = document.getElementById('knowledge-anatomy-link');
      const chem = document.getElementById('knowledge-chem-link');
      const r = a.getBoundingClientRect();
      const mr = menu.getBoundingClientRect();
      const t = a.querySelector('.ctn-know-title'); const s = a.querySelector('.ctn-know-sub');
      return {
        h: r.height, w: r.width, l: r.left, r: r.right, vw: innerWidth,
        tf: parseFloat(getComputedStyle(t).fontSize), sf: parseFloat(getComputedStyle(s).fontSize),
        inNav: !!a.closest('#calorie-topnav'),
        chemHref: chem?.getAttribute('href'),
        nextChem: a.nextElementSibling?.id === 'knowledge-chem-link',
        menuL: mr.left, menuR: mr.right,
        doc: document.documentElement.scrollWidth - innerWidth,
      };
    });
    ok(info.h >= 44 && info.w >= 44 && info.l >= 0 && info.r <= info.vw && info.doc <= 0, `${tag} note: anatomy nav link ≥44px, inside viewport, no page overflow`, info);
    ok(info.tf >= 12 && info.sf >= 12 && info.inNav && info.nextChem && info.chemHref === 'chem.html', `${tag} note: knowledge menu fonts ≥12 with chem sibling`, info);
    ok(info.menuL >= -1 && info.menuR <= info.vw + 1, `${tag} note: knowledge menu inside viewport`, info);
    await shot(page, `${tag}-entry-note.png`);
    await link.click();
    await page.waitForURL(/anatomy\.html/, { timeout: 15000 });
    await ready(page);
    ok(true, `${tag}: opened anatomy.html from note.html knowledge nav`);
    if (theme === 'dark') { await page.goto(`${base}/anatomy.html?theme=dark`); await ready(page); }
    const light = await page.evaluate(() => document.body.classList.contains('light'));
    ok(light === (theme === 'light'), `${tag}: theme ${theme} applied (body.light=${light})`);

    // Back link
    ok(await page.evaluate(() => document.getElementById('an-back')?.getAttribute('href') === 'note.html'), `${tag}: back link → note.html`);

    // Layers tab
    ok(await page.evaluate(() => !document.getElementById('an-panel-layers').hidden
      && document.getElementById('an-tab-layers').getAttribute('aria-selected') === 'true'), `${tag}: layers tab default`);
    await page.click('#an-panel-layers .an-chip[data-region="arms"]');
    let L = await page.evaluate(() => ({
      bands: document.querySelectorAll('#an-panel-layers .an-band').length,
      secs: document.querySelectorAll('.an-layer-sec').length,
      pressed: document.querySelector('.an-chip[aria-pressed="true"]')?.dataset.region,
      caption: document.querySelector('.an-fig-stack figcaption')?.textContent || '',
      svgLabel: document.querySelector('.an-stack')?.getAttribute('aria-labelledby'),
    }));
    ok(L.bands === 6 && L.pressed === 'arms', `${tag}: arms region has 6 layer bands`, L);
    ok(/schematic/i.test(L.caption) && /not to scale/i.test(L.caption) && L.svgLabel, `${tag}: stack labelled schematic + aria`, L);
    await page.click('.an-layer-btn[data-layer="deep-muscles"]');
    L = await page.evaluate(() => ({
      secs: document.querySelectorAll('.an-layer-sec').length,
      items: [...document.querySelectorAll('.an-layer-sec.is-sel .an-item')].map((a) => a.getAttribute('href')),
      partial: document.querySelectorAll('.an-layer-sec.is-sel .an-flag.is-partial').length,
      on: document.querySelectorAll('.an-band.is-on').length,
    }));
    ok(L.secs === 5 && L.on === 5, `${tag}: cumulative mode shows skin→deep (5 layers)`, L);
    ok(L.items.includes('#musculus-brachialis') && L.partial > 0, `${tag}: deep layer lists brachialis + partial badges`, L);
    await page.click('.an-seg-btn[data-mode="single"]');
    L = await page.evaluate(() => ({ secs: document.querySelectorAll('.an-layer-sec').length, on: document.querySelectorAll('.an-band.is-on').length }));
    ok(L.secs === 1 && L.on === 1, `${tag}: single mode shows one layer`, L);
    await page.click('.an-seg-btn[data-mode="cumulative"]');
    await page.evaluate(() => document.querySelector('.an-hot[data-region="core"]')?.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    L = await page.evaluate(() => ({ pressed: document.querySelector('.an-chip[aria-pressed="true"]')?.dataset.region, organs: !!document.querySelector('.an-band[data-layer="organs"]') }));
    ok(L.pressed === 'core' && L.organs, `${tag}: silhouette hotspot selects core (organs layer present)`, L);
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, `${tag}-layers.png`, { fullPage: false });
    await runAudit(page, `${tag} layers`);

    // Structure tab
    await page.click('#an-tab-structure');
    const diagrams = [];
    for (const lv of ['musculus', 'epimysium', 'muscle-fascicle', 'muscle-fiber', 'myofibrilla', 'sarcomere']) {
      await page.click(`.an-step[data-level="${lv}"]`);
      diagrams.push(await page.evaluate(() => {
        const svg = document.querySelector('.an-level svg.an-structure');
        return { cls: svg?.getAttribute('class'), dts: document.querySelectorAll('.an-level .an-facts dt').length, cap: document.querySelector('.an-fig-structure figcaption')?.textContent };
      }));
    }
    ok(diagrams.every((d) => d.cls && d.dts === 3 && /schematic/i.test(d.cap)), `${tag}: 6 zoom levels each render SVG + what/does/growth`, diagrams);
    const sarc = await page.evaluate(() => [...document.querySelectorAll('.an-level .an-part')].map((li) => li.id));
    ok(['z-disc', 'thin-filament', 'thick-filament', 'm-line', 'a-band', 'i-band', 'h-zone'].every((p) => sarc.includes(p)), `${tag}: sarcomere parts Z/actin/myosin/M/A/I/H listed`, sarc);
    await page.click('.an-step-nav [data-step="-1"]');
    ok(await page.evaluate(() => document.querySelector('.an-step[aria-pressed="true"]')?.dataset.level === 'myofibrilla'), `${tag}: prev step → myofibril`);
    await page.click('.an-step[data-level="sarcomere"]');
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, `${tag}-structure-sarcomere.png`);
    await runAudit(page, `${tag} structure`);

    // Reference tab: lazy + expand/collapse
    await page.click('#an-tab-reference');
    const lazy = await page.evaluate(() => ({
      secs: document.querySelectorAll('#an-panel-reference .an-sec').length,
      rendered: document.querySelectorAll('#an-panel-reference .an-sec-body[data-rendered]').length,
    }));
    ok(lazy.secs > 100 && lazy.rendered === 0, `${tag}: ${lazy.secs} sections, bodies lazy (0 rendered)`, lazy);
    await page.click('#musculus-biceps-brachii--btn');
    ok(await isOpen(page, 'musculus-biceps-brachii'), `${tag}: expand biceps`);
    const body = await page.evaluate(() => document.getElementById('musculus-biceps-brachii--body').textContent);
    ok(/Musculus biceps brachii/.test(body) && /musculocutaneous/i.test(body) && /ทำไม/.test(body), `${tag}: biceps body has Latin, innervation, exercise WHY`);
    await page.click('#musculus-biceps-brachii--btn');
    ok(!(await isOpen(page, 'musculus-biceps-brachii')), `${tag}: collapse biceps`);
    await page.click('#musculus-pectoralis-major--btn');
    await page.click('#musculus-triceps-brachii--btn');
    await page.click('#upper-vs-lower-abs--btn');
    await runAudit(page, `${tag} reference (3 open)`);
    await page.locator('#musculus-pectoralis-major').scrollIntoViewIfNeeded();
    await shot(page, `${tag}-reference.png`);

    // Search
    await search(page, 'lats');
    let ids = await visibleIds(page);
    ok(ids.includes('musculus-latissimus-dorsi') && await isOpen(page, 'musculus-latissimus-dorsi') && ids.length < 10, `${tag}: search "lats" → lat dorsi visible + auto-expanded`, ids);
    await shot(page, `${tag}-search-hit.png`);
    await search(page, 'ไตรเซป');
    ids = await visibleIds(page);
    ok(ids.includes('musculus-triceps-brachii'), `${tag}: search Thai "ไตรเซป" (no tone mark) → triceps`, ids);
    await search(page, 'Músculus DELTOIDEUS');
    ids = await visibleIds(page);
    ok(ids.includes('musculus-deltoideus'), `${tag}: search Latin with accent/case → deltoid`, ids);
    await search(page, 'scm');
    ids = await visibleIds(page);
    ok(ids.includes('musculus-sternocleidomastoideus'), `${tag}: search abbreviation SCM`, ids);
    await search(page, 'qqzzxx');
    const miss = await page.evaluate(() => ({ empty: !document.getElementById('an-empty').hidden, text: document.getElementById('an-empty').textContent, vis: [...document.querySelectorAll('#an-panel-reference .an-sec')].filter((s) => !s.hidden).length }));
    ok(miss.empty && /ไม่พบ/.test(miss.text) && miss.vis === 0, `${tag}: search miss shows "ไม่พบ"`, miss);
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, `${tag}-search-miss.png`);
    await page.click('#an-q-clear');
    await page.waitForTimeout(100);
    const cleared = await page.evaluate(() => ({
      vis: [...document.querySelectorAll('#an-panel-reference .an-sec')].filter((s) => !s.hidden).length,
      all: document.querySelectorAll('#an-panel-reference .an-sec').length,
      empty: document.getElementById('an-empty').hidden,
    }));
    ok(cleared.vis === cleared.all && cleared.empty, `${tag}: clear search restores all sections`, cleared);
    ok(!(await isOpen(page, 'musculus-latissimus-dorsi')), `${tag}: auto-expanded match collapses after clear`);

    // Internal link: layer link inside pec major body → glossary section expands
    await page.click('#musculus-pectoralis-major--body a[href="#superficial-muscles"]');
    await page.waitForTimeout(400);
    ok(await isOpen(page, 'superficial-muscles'), `${tag}: internal link opens glossary entry`);

    // Storage writes + network
    ok(await page.evaluate(() => window.__anWrites) === 0, `${tag}: anatomy page made 0 storage writes`);
    ok(net.foreign.length === 0 && net.data >= 17, `${tag}: only same-origin requests (${net.data} data files)`, net.foreign.slice(0, 3));
    ok(await page.evaluate(() => typeof window.firebase === 'undefined' && ![...document.scripts].some((s) => /gstatic|firebase/.test(s.src))), `${tag}: no Firebase SDK on page`);
    ok(errors.length === 0, `${tag}: no page errors`, errors);
  } finally {
    await context.close();
  }
}

async function deepLinkAndErrorCases(browser, base) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  try {
    await page.goto(`${base}/anatomy.html#musculus-pectoralis-major`);
    await ready(page);
    await page.waitForTimeout(300);
    const d = await page.evaluate(() => {
      const r = document.getElementById('musculus-pectoralis-major').getBoundingClientRect();
      return { tab: document.querySelector('.an-tab[aria-selected="true"]')?.dataset.tab, top: r.top, vh: innerHeight };
    });
    ok(d.tab === 'reference' && await isOpen(page, 'musculus-pectoralis-major') && d.top >= 0 && d.top < d.vh / 2, 'deep link #musculus-pectoralis-major opens + scrolls', d);
    await shot(page, '390-light-deeplink.png');
    await page.goto(`${base}/anatomy.html#z-disc`);
    await ready(page);
    await page.waitForTimeout(300);
    const z = await page.evaluate(() => ({
      tab: document.querySelector('.an-tab[aria-selected="true"]')?.dataset.tab,
      level: document.querySelector('.an-step[aria-pressed="true"]')?.dataset.level,
      top: document.getElementById('z-disc')?.getBoundingClientRect().top,
    }));
    ok(z.tab === 'structure' && z.level === 'sarcomere' && z.top >= 0 && z.top < 844, 'deep link #z-disc → structure tab, sarcomere level', z);
    await page.evaluate(() => { location.hash = 'chest'; });
    await page.waitForTimeout(300);
    ok(await page.evaluate(() => document.querySelector('.an-tab[aria-selected="true"]')?.dataset.tab === 'reference'
      && Math.abs(document.getElementById('chest').getBoundingClientRect().top) < 200), 'hashchange #chest → reference region heading');

    // Fetch failure + retry
    const p2 = await ctx.newPage();
    let block = true;
    await p2.route('**/data/anatomy/muscles-arms.json*', (route) => (block ? route.abort() : route.continue()));
    await p2.goto(`${base}/anatomy.html`);
    await p2.waitForFunction(() => document.documentElement.dataset.anatomyReady === 'error', null, { timeout: 10000 });
    const e = await p2.evaluate(() => {
      const box = document.getElementById('an-error');
      const btn = document.getElementById('an-retry');
      return { vis: !box.hidden, text: box.textContent, btnH: btn.getBoundingClientRect().height, panels: [...document.querySelectorAll('.an-panel')].every((p) => p.hidden) };
    });
    ok(e.vis && /โหลดข้อมูลกายวิภาคไม่สำเร็จ/.test(e.text) && /muscles-arms\.json/.test(e.text) && e.panels, 'fetch failure shows Thai error + failing file', e);
    ok(e.btnH >= 44, 'retry button ≥44px');
    await shot(p2, '390-light-error.png');
    block = false;
    await p2.click('#an-retry');
    await ready(p2);
    ok(await p2.evaluate(() => document.getElementById('an-error').hidden && !document.getElementById('an-panel-layers').hidden), 'retry recovers and renders');
    await p2.close();

    // Theme read-only from app settings
    const p3 = await ctx.newPage();
    await p3.addInitScript(() => { try { localStorage.setItem('pnote_settings', JSON.stringify({ theme: 'dark' })); localStorage.removeItem('pnote_active_space'); } catch { /* */ } });
    await p3.goto(`${base}/anatomy.html`);
    await ready(p3);
    ok(await p3.evaluate(() => !document.body.classList.contains('light') && document.documentElement.dataset.theme === 'dark'), 'theme read from pnote_settings (dark) without writing');
    await p3.close();
  } finally {
    await ctx.close();
  }
}

/* ---------------- WebKit ---------------- */

async function webkitCase(base) {
  const browser = await webkit.launch();
  try {
    const { context, page } = await bootOwner(browser, { device: devices["iPhone 13"] });
    await installProbes(page);
    const net = trackRequests(page, base);
    try {
      await page.goto(`${base}/note.html`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitReady(page);
      await page.locator('#dock-knowledge > summary').tap();
      await page.locator('#knowledge-anatomy-link').waitFor({ state: 'visible' });
      await page.tap('#knowledge-anatomy-link');
      await page.waitForURL(/anatomy\.html/, { timeout: 15000 });
      await ready(page);
      ok(true, 'webkit: tap knowledge nav → anatomy.html');
      await page.tap('.an-chip[data-region="legs-and-glutes"]');
      ok(await page.evaluate(() => document.querySelector('.an-chip[aria-pressed="true"]')?.dataset.region === 'legs-and-glutes'), 'webkit: tap region chip');
      await runAudit(page, 'webkit layers');
      await page.tap('#an-tab-structure');
      await page.tap('.an-step[data-level="muscle-fiber"]');
      ok(await page.evaluate(() => !!document.querySelector('.an-structure-fiber')), 'webkit: tap step → fibre diagram');
      await runAudit(page, 'webkit structure');
      await page.tap('#an-tab-reference');
      await page.tap('#musculus-gluteus-maximus--btn');
      ok(await isOpen(page, 'musculus-gluteus-maximus'), 'webkit: tap expands glute max');
      await page.tap('#musculus-gluteus-maximus--btn');
      ok(!(await isOpen(page, 'musculus-gluteus-maximus')), 'webkit: tap collapses glute max');
      await search(page, 'แฮมสตริง');
      const ids = await visibleIds(page);
      ok(ids.includes('musculus-biceps-femoris'), 'webkit: Thai alias search แฮมสตริง → biceps femoris', ids);
      await search(page, 'ไม่มีคำนี้แน่นอน');
      ok(await page.evaluate(() => !document.getElementById('an-empty').hidden), 'webkit: search miss → ไม่พบ');
      await page.tap('#an-q-clear');
      await runAudit(page, 'webkit reference');
      await page.goto(`${base}/anatomy.html#musculus-rectus-abdominis`);
      await ready(page);
      await page.waitForTimeout(300);
      ok(await isOpen(page, 'musculus-rectus-abdominis'), 'webkit: deep link opens rectus abdominis');
      await shot(page, 'webkit-iphone13-deeplink.png');
      ok(await page.evaluate(() => window.__anWrites) === 0, 'webkit: 0 storage writes');
      ok(net.foreign.length === 0, 'webkit: only same-origin requests', net.foreign.slice(0, 3));
    } finally {
      await context.close();
    }
  } finally {
    await browser.close();
  }
}

/* ---------------- main ---------------- */

nodeChecks();
const { server, base } = await startServer();
try {
  const browser = await chromium.launch();
  try {
    for (const vp of [{ width: 390, height: 844 }, { width: 430, height: 932 }]) {
      for (const theme of ['light', 'dark']) {
        try { await chromiumCase(browser, base, { ...vp, theme }); } catch (err) { ok(false, `chromium ${vp.width} ${theme} crashed: ${err.message}`); }
      }
    }
    try { await deepLinkAndErrorCases(browser, base); } catch (err) { ok(false, `deep link / error cases crashed: ${err.message}`); }
  } finally {
    await browser.close();
  }
  try { await webkitCase(base); } catch (err) { ok(false, `webkit crashed: ${err.message}`); }
} finally {
  server.close();
}
console.log(`shots: ${shotsTaken.length} in ${path.relative(ROOT, SHOTS)}`);
console.log(`\n${failN ? 'FAILED' : 'PASSED'}: ${okN} ok, ${failN} fail`);
process.exit(failN ? 1 : 0);
