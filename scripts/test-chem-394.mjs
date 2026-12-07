#!/usr/bin/env node
/**
 * Build 394: standalone chem reference (chem.html + frontend/data/chem/*).
 *
 * Node: search units, wiring, CSP, storage safety.
 * Chromium 390×844 + 430×932, light + dark: note.html link, search, entry, evidence,
 *   relationships, anatomy links only for real ids, disclaimer, audits, fetch retry.
 *
 *   node scripts/test-chem-394.mjs
 * Screenshots: .tmp-artifacts/chem-plan/shots/
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  ROOT, FRONTEND, BUILD, PINNED_ISO, startServer, boot, exampleLocalData, chromium,
} from './muscle-376-fixture.mjs';
import { repinPageDate } from './pin-page-clock.mjs';
import {
  buildModel, buildSearchIndex, searchIndex, normalizeSearch, displayName,
} from '../frontend/js/chem-data.js';

const SHOTS = process.env.PNOTE_CHEM_SHOTS || path.join(ROOT, '.tmp-artifacts/chem-plan/shots');
fs.mkdirSync(SHOTS, { recursive: true });
const DATA = path.join(FRONTEND, 'data/chem');
const ANAT = path.join(FRONTEND, 'data/anatomy');

let okN = 0; let failN = 0;
const ok = (cond, msg, extra) => {
  if (cond) { okN += 1; console.log(`ok: ${msg}`); }
  else { failN += 1; console.log(`FAIL: ${msg}${extra !== undefined ? ` ${JSON.stringify(extra).slice(0, 400)}` : ''}`); }
  return cond;
};
const shotsTaken = [];
async function shot(target, name, opts = {}) {
  const dest = path.join(SHOTS, name);
  await target.screenshot({ path: dest, ...opts });
  shotsTaken.push(name);
}

function loadChemModel() {
  const manifest = JSON.parse(fs.readFileSync(path.join(DATA, 'manifest.json'), 'utf8'));
  const edgeDoc = JSON.parse(fs.readFileSync(path.join(DATA, manifest.edges || 'edges/edges.json'), 'utf8'));
  const catDoc = JSON.parse(fs.readFileSync(path.join(DATA, manifest.categories || 'categories.json'), 'utf8'));
  const entryDocs = manifest.entries.map((id) => JSON.parse(fs.readFileSync(path.join(DATA, 'entries', `${id}.json`), 'utf8')));
  return buildModel({ manifest, edgeDoc, catDoc, entryDocs });
}

function anatomyIds() {
  const ids = new Set();
  for (const f of fs.readdirSync(ANAT)) {
    if (!f.endsWith('.json')) continue;
    const doc = JSON.parse(fs.readFileSync(path.join(ANAT, f), 'utf8'));
    if (doc.entries && typeof doc.entries === 'object') {
      for (const id of Object.keys(doc.entries)) ids.add(id);
    }
  }
  return ids;
}

function nodeChecks() {
  const model = loadChemModel();
  const idx = buildSearchIndex(model);
  const q = (s) => searchIndex(idx, s) || new Set();
  ok(model.entries.size >= 50, `data: ≥50 entries (got ${model.entries.size})`);
  ok(model.edges.length >= 20, `data: ≥20 edges (got ${model.edges.length})`);
  const cats = new Set([...model.entries.values()].map((e) => e.category));
  for (const c of ['hormone', 'signaling', 'neurotransmitter', 'nutrient', 'supplement', 'pharmacology']) {
    ok(cats.has(c), `data: category ${c} present`);
  }
  ok(model.get('testosterone')?.names?.th === 'เทสโทสเตอโรน', 'data: testosterone Thai name');
  ok(model.get('creatine')?.evidence?.level === 'rct', 'data: creatine evidence rct');
  ok(model.get('aas-class')?.category === 'pharmacology', 'data: aas-class pharmacology');
  ok(q('เทสโทสเตอโรน').has('testosterone'), 'search: Thai → testosterone');
  ok(q('TESTOSTERONE').has('testosterone'), 'search: English case-insensitive');
  ok(q('DHT').has('dihydrotestosterone'), 'search: alias DHT');
  ok(q('mtor').has('mtor'), 'search: id mtor');
  ok(q('qqzzxx').size === 0, 'search: nonsense → 0');
  ok(searchIndex(idx, '   ') === null, 'search: blank → null');
  ok(normalizeSearch('Músculo') === 'musculo', 'normalizeSearch strips diacritics');
  ok(displayName(model.get('igf-1')) === 'Insulin-like growth factor 1', 'displayName falls back to English');

  const anat = anatomyIds();
  ok(anat.has('glandula-thyroidea') && !anat.has('testis'), 'anatomy catalog: thyroid yes, testis no');
  let badAnat = 0;
  for (const rec of model.entries.values()) {
    for (const link of rec.anatomyLinks || []) {
      if (link.anatomyId && !anat.has(link.anatomyId)) {
        badAnat += 1;
        console.log('bad anatomy link', rec.id, link.anatomyId);
      }
    }
    for (const id of rec.source?.anatomyIds || []) {
      if (id && !anat.has(id)) {
        badAnat += 1;
        console.log('bad source anatomyId', rec.id, id);
      }
    }
  }
  ok(badAnat === 0, 'data: every non-null anatomyId exists in anatomy data');

  let inventedIds = 0;
  for (const rec of model.entries.values()) {
    const ids = rec.identifiers || {};
    if (ids.verified) continue;
    if (ids.pubchemCid != null || ids.uniprot || ids.hgnc || ids.chebi || ids.casRn) inventedIds += 1;
  }
  ok(inventedIds === 0, 'data: no unverified official identifier numbers');

  let ranged = 0;
  for (const rec of model.entries.values()) {
    for (const a of rec.labAnalytes || []) if (a.referenceRange != null) ranged += 1;
  }
  ok(ranged === 0, 'data: no numeric lab reference ranges');

  ok(Number(BUILD) >= 394, `note.html pnote-build ≥ 394 (got ${BUILD})`);
  const chemHtml = fs.readFileSync(path.join(FRONTEND, 'chem.html'), 'utf8');
  ok((/pnote-build" content="(\d+)"/.exec(chemHtml) || [])[1] === BUILD, `chem.html pnote-build = note.html (${BUILD})`);
  const vs = [...chemHtml.matchAll(/\?v=(\d+)/g)].map((m) => m[1]);
  ok(vs.length >= 4 && vs.every((x) => x === BUILD), `chem.html every ?v=${BUILD} (${vs.length})`);

  const note = fs.readFileSync(path.join(FRONTEND, 'note.html'), 'utf8');
  ok(!/id="muscle-chem-link"|id="muscle-anatomy-link"/.test(note), 'note.html: old muscle-sheet knowledge tiles removed');
  ok(/id="dock-knowledge"/.test(note) && /id="knowledge-chem-link" href="chem.html"/.test(note), 'note.html: chem link in dock knowledge group');
  ok(note.indexOf('id="knowledge-chem-link"') > note.indexOf('id="knowledge-anatomy-link"'), 'note.html: chem link after anatomy link in knowledge menu');
  ok(note.indexOf('id="dock-knowledge"') > note.indexOf('id="calorie-topnav"'), 'note.html: knowledge group lives in #calorie-topnav');

  const fb = JSON.parse(fs.readFileSync(path.join(ROOT, 'firebase.json'), 'utf8'));
  const hdr = (src) => fb.hosting.headers.find((h) => h.source === src);
  ok(hdr('/chem.html')?.headers.some((h) => h.key === 'Content-Security-Policy' && /connect-src 'self'/.test(h.value) && !/googleapis|gstatic/.test(h.value)), 'firebase.json: strict CSP for /chem.html');
  ok(hdr('/data/**')?.headers.some((h) => h.key === 'Cache-Control' && h.value === 'no-cache'), 'firebase.json: /data/** no-cache');

  const src = ['chem.js', 'chem-data.js', 'chem-theme.js'].map((f) => fs.readFileSync(path.join(FRONTEND, 'js', f), 'utf8')).join('\n')
    + fs.readFileSync(path.join(FRONTEND, 'css/chem.css'), 'utf8') + chemHtml;
  ok(!/https?:\/\/(?!www\.w3\.org)/.test(src), 'chem sources: no absolute http(s) URLs');
  ok(!/firebase|firestore|gstatic|googleapis/i.test(src.replace(/NO Firebase|No Firebase|no Firebase/g, '')), 'chem sources: no Firebase/Firestore');
  ok(!/localStorage\.(setItem|removeItem|clear)|sessionStorage\.(setItem|removeItem|clear)|indexedDB/.test(src), 'chem sources: no storage writes');
  ok(!/style=/.test(fs.readFileSync(path.join(FRONTEND, 'js/chem.js'), 'utf8')), 'chem JS: no inline style attributes');

  const guard = fs.readFileSync(path.join(ROOT, 'scripts/test-storage-scope-guard.mjs'), 'utf8');
  ok(/chem-theme\.js/.test(guard), 'storage guard allowlists chem-theme.js');
}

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

const ready = (page) => page.waitForFunction(() => document.documentElement.dataset.chemReady === '1', null, { timeout: 20000 });

function audit() {
  const vw = window.innerWidth;
  const sr = (el) => el.closest('.ch-sr, .ch-skip, title, desc');
  const vis = (el) => {
    if (el.closest('[hidden]')) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const tiny = []; let minFont = 99;
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (tw.nextNode()) {
    const el = tw.currentNode.parentElement;
    if (!el || !tw.currentNode.textContent.trim() || sr(el) || !vis(el)) continue;
    const svg = el.closest('svg');
    let fs;
    if (svg) {
      const vb = svg.viewBox.baseVal;
      fs = parseFloat(el.getAttribute('font-size') || getComputedStyle(el).fontSize) * (svg.getBoundingClientRect().width / Math.max(vb.width, 1));
    } else {
      fs = parseFloat(getComputedStyle(el).fontSize);
    }
    minFont = Math.min(minFont, fs);
    if (fs < 11.95) tiny.push({ t: tw.currentNode.textContent.trim().slice(0, 24), fs: Math.round(fs * 10) / 10, cls: String(el.className?.baseVal ?? el.className).slice(0, 30) });
  }
  const small = []; let inline = 0; let targets = 0;
  for (const el of document.querySelectorAll('button, a[href], input, [role="tab"]')) {
    if (sr(el) || !vis(el)) continue;
    if (el.matches('.ch-link, .ch-anat-link, a.ch-link, .ch-g-hit, .ch-graph-svg a')) { inline += 1; continue; }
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
    tiny: tiny.slice(0, 6), tinyN: tiny.length, minFont,
    small: small.slice(0, 6), smallN: small.length, targets, inline,
    over: over.slice(0, 6), overN: over.length,
    docOver: document.documentElement.scrollWidth - vw,
  };
}

async function runAudit(page, label) {
  const a = await page.evaluate(audit);
  ok(a.tinyN === 0, `${label}: text ≥12px (min ${a.minFont}px)`, a.tiny);
  ok(a.smallN === 0, `${label}: ${a.targets} tap targets ≥44px (inline exempt: ${a.inline})`, a.small);
  ok(a.overN === 0 && a.docOver <= 0, `${label}: no horizontal overflow (doc +${a.docOver})`, a.over);
}

function installProbes(page) {
  return page.addInitScript(() => {
    if (!/chem\.html/.test(location.pathname)) return;
    window.__chWrites = 0;
    for (const m of ['setItem', 'removeItem', 'clear']) {
      const orig = Storage.prototype[m];
      Storage.prototype[m] = function probe(...args) { window.__chWrites += 1; return orig.apply(this, args); };
    }
  });
}

function trackRequests(page, base) {
  const state = { on: false, foreign: [], data: 0 };
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) state.on = /chem\.html/.test(f.url()); });
  page.on('request', (req) => {
    if (!state.on) return;
    const u = req.url();
    if (u.includes('/data/chem/')) state.data += 1;
    if (!u.startsWith(base) && !u.startsWith('data:') && !u.startsWith('blob:')) state.foreign.push(u);
  });
  return state;
}

async function search(page, text) {
  await page.fill('#ch-q', text);
  await page.waitForTimeout(200);
}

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
    const link = page.locator('#knowledge-chem-link');
    await link.waitFor({ state: 'visible' });
    const info = await page.evaluate(() => {
      const menu = document.querySelector('#dock-knowledge .ctn-know-menu');
      const a = document.getElementById('knowledge-chem-link');
      const anat = document.getElementById('knowledge-anatomy-link');
      const r = a.getBoundingClientRect();
      const mr = menu.getBoundingClientRect();
      const t = a.querySelector('.ctn-know-title'); const s = a.querySelector('.ctn-know-sub');
      return {
        h: r.height, w: r.width, href: a.getAttribute('href'),
        tf: parseFloat(getComputedStyle(t).fontSize), sf: parseFloat(getComputedStyle(s).fontSize),
        afterAnatomy: a.previousElementSibling?.id === 'knowledge-anatomy-link',
        inNav: !!a.closest('#calorie-topnav'),
        anatHref: anat?.getAttribute('href'),
        menuL: mr.left, menuR: mr.right, vw: innerWidth,
        doc: document.documentElement.scrollWidth - innerWidth,
      };
    });
    ok(info.h >= 44 && info.w >= 44 && info.href === 'chem.html' && info.afterAnatomy && info.inNav, `${tag} note: chem nav link ≥44px after anatomy`, info);
    ok(info.anatHref === 'anatomy.html', `${tag} note: anatomy nav link present`);
    ok(info.tf >= 12 && info.sf >= 12, `${tag} note: knowledge menu fonts ≥12`, info);
    ok(info.menuL >= -1 && info.menuR <= info.vw + 1 && info.doc <= 0, `${tag} note: knowledge menu inside viewport`, info);
    await shot(page, `${tag}-entry-note.png`);
    await link.click();
    await page.waitForURL(/chem\.html/, { timeout: 15000 });
    await ready(page);
    ok(true, `${tag}: opened chem.html from note.html knowledge nav`);
    if (theme === 'dark') { await page.goto(`${base}/chem.html?theme=dark`); await ready(page); }
    const light = await page.evaluate(() => document.body.classList.contains('light'));
    ok(light === (theme === 'light'), `${tag}: theme ${theme} applied (body.light=${light})`);

    ok(await page.evaluate(() => document.getElementById('ch-back')?.getAttribute('href') === 'note.html'), `${tag}: back → note.html`);
    const disc = await page.evaluate(() => document.getElementById('ch-disclaimer')?.textContent || '');
    ok(/ไม่ใช่คำแนะนำทางการแพทย์/.test(disc) && /แพทย์/.test(disc), `${tag}: disclaimer visible`);

    // Search hit/miss
    await search(page, 'เทสโทสเตอโรน');
    let hit = await page.evaluate(() => ({
      vis: !!document.getElementById('testosterone') && !document.getElementById('testosterone').hidden
        && !document.getElementById('testosterone').closest('[hidden]'),
      empty: document.getElementById('ch-empty')?.hidden,
    }));
    ok(hit.vis && hit.empty, `${tag}: search Thai → testosterone visible`, hit);
    await search(page, 'creatine');
    hit = await page.evaluate(() => !!document.getElementById('creatine') && !document.getElementById('creatine').closest('[hidden]'));
    ok(hit, `${tag}: search English creatine`);
    await search(page, 'DHT');
    hit = await page.evaluate(() => !!document.getElementById('dihydrotestosterone') && !document.getElementById('dihydrotestosterone').closest('[hidden]'));
    ok(hit, `${tag}: search alias DHT`);
    await search(page, 'aas-class');
    hit = await page.evaluate(() => !!document.getElementById('aas-class') && !document.getElementById('aas-class').closest('[hidden]'));
    ok(hit, `${tag}: search id aas-class`);
    await search(page, 'qqzzxx');
    const miss = await page.evaluate(() => ({ empty: !document.getElementById('ch-empty').hidden, text: document.getElementById('ch-empty').textContent }));
    ok(miss.empty && /ไม่พบ/.test(miss.text), `${tag}: search miss → ไม่พบ`, miss);
    await shot(page, `${tag}-search-miss.png`);
    await page.click('#ch-q-clear');
    await page.waitForTimeout(100);

    // Open testosterone entry (full index restored)
    await page.click('#testosterone--btn');
    const body = await page.evaluate(() => document.getElementById('testosterone--body')?.textContent || '');
    ok(/เทสโทสเตอโรน/.test(body) && /textbook-consensus|Androgen receptor|ไม่ใช่คำแนะนำ/.test(body), `${tag}: testosterone entry renders`, body.slice(0, 120));
    const badges = await page.evaluate(() => document.querySelectorAll('#testosterone .ch-ev').length);
    ok(badges >= 1, `${tag}: evidence badge present`);
    const rel = await page.evaluate(() => ({
      list: document.querySelectorAll('#testosterone--body .ch-rel-list li').length,
      graph: !!document.querySelector('#testosterone--body .ch-graph-svg'),
    }));
    ok(rel.list >= 1, `${tag}: relationship list present`, rel);

    // Anatomy links: only real ids
    const anatCheck = await page.evaluate(() => {
      const links = [...document.querySelectorAll('#testosterone--body .ch-anat-link')].map((a) => a.getAttribute('data-anatomy-id'));
      const hrefs = [...document.querySelectorAll('#testosterone--body a[href*="anatomy.html#"]')].map((a) => a.getAttribute('href'));
      return { links, hrefs };
    });
    ok(anatCheck.links.every(Boolean) && anatCheck.hrefs.every((h) => /anatomy\.html#[a-z0-9-]+$/.test(h)), `${tag}: anatomy anchors well-formed`, anatCheck);
    // testosterone should NOT link to testis (missing)
    ok(!anatCheck.hrefs.some((h) => h.endsWith('#testis')), `${tag}: no invented testis anatomy link`);

    // Thyroid entry SHOULD link to glandula-thyroidea
    await search(page, 'thyroxine');
    await page.click('#thyroxine-t4--btn');
    const thyroidAnat = await page.evaluate(() => [...document.querySelectorAll('#thyroxine-t4--body .ch-anat-link')].map((a) => a.getAttribute('data-anatomy-id')));
    ok(thyroidAnat.includes('glandula-thyroidea'), `${tag}: T4 links to glandula-thyroidea`, thyroidAnat);

    await page.click('#ch-tab-graph');
    const graph = await page.evaluate(() => ({
      svg: !!document.querySelector('#ch-panel-graph .ch-graph-svg'),
      list: document.querySelectorAll('#ch-panel-graph .ch-rel-list li').length,
    }));
    ok(graph.svg || graph.list >= 1, `${tag}: graph tab neighbor view`, graph);
    await shot(page, `${tag}-graph.png`);

    await page.evaluate(() => window.scrollTo(0, 0));
    await runAudit(page, `${tag} graph`);
    await page.click('#ch-tab-index');
    await page.click('#ch-q-clear');
    await page.waitForTimeout(100);
    await page.click('#testosterone--btn');
    await runAudit(page, `${tag} index`);

    ok(await page.evaluate(() => window.__chWrites) === 0, `${tag}: 0 storage writes`);
    ok(net.foreign.length === 0 && net.data >= 10, `${tag}: same-origin only (${net.data} chem data)`, net.foreign.slice(0, 3));
    ok(await page.evaluate(() => typeof window.firebase === 'undefined' && ![...document.scripts].some((s) => /gstatic|firebase/.test(s.src))), `${tag}: no Firebase SDK`);
    ok(errors.length === 0, `${tag}: no page errors`, errors);
  } finally {
    await context.close();
  }
}

async function deepLinkAndErrorCases(browser, base) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  try {
    const page = await ctx.newPage();
    await page.goto(`${base}/chem.html#creatine`);
    await ready(page);
    await page.waitForFunction(() => {
      const el = document.getElementById('creatine');
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return document.getElementById('creatine--btn')?.getAttribute('aria-expanded') === 'true'
        && r.top >= -2 && r.top < innerHeight;
    }, null, { timeout: 5000 }).catch(() => null);
    const d = await page.evaluate(() => {
      const el = document.getElementById('creatine');
      const r = el?.getBoundingClientRect();
      return {
        open: document.getElementById('creatine--btn')?.getAttribute('aria-expanded') === 'true',
        top: r?.top, vh: innerHeight,
      };
    });
    ok(d.open && d.top >= -2 && d.top < d.vh, 'deep link #creatine opens + in view', d);
    await shot(page, '390-light-deeplink.png');

    const p2 = await ctx.newPage();
    let block = true;
    await p2.route('**/data/chem/entries/testosterone.json*', (route) => (block ? route.abort() : route.continue()));
    await p2.goto(`${base}/chem.html`);
    await p2.waitForFunction(() => document.documentElement.dataset.chemReady === 'error', null, { timeout: 10000 });
    const e = await p2.evaluate(() => {
      const box = document.getElementById('ch-error');
      const btn = document.getElementById('ch-retry');
      return { vis: !box.hidden, text: box.textContent, btnH: btn.getBoundingClientRect().height };
    });
    ok(e.vis && /โหลดข้อมูลเคมี/.test(e.text) && /testosterone\.json/.test(e.text), 'fetch failure shows Thai error + file', e);
    ok(e.btnH >= 44, 'retry button ≥44px');
    await shot(p2, '390-light-error.png');
    block = false;
    await p2.click('#ch-retry');
    await ready(p2);
    ok(await p2.evaluate(() => document.getElementById('ch-error').hidden && !document.getElementById('ch-panel-index').hidden), 'retry recovers');
    await p2.close();

    const p3 = await ctx.newPage();
    await p3.addInitScript(() => {
      try {
        localStorage.setItem('pnote_settings', JSON.stringify({ theme: 'dark' }));
        localStorage.removeItem('pnote_active_space');
      } catch { /* */ }
    });
    await p3.goto(`${base}/chem.html`);
    await ready(p3);
    ok(await p3.evaluate(() => !document.body.classList.contains('light') && document.documentElement.dataset.theme === 'dark'), 'theme read from pnote_settings (dark)');
    await p3.close();
  } finally {
    await ctx.close();
  }
}

nodeChecks();
const { server, base } = await startServer();
try {
  const browser = await chromium.launch();
  try {
    for (const vp of [{ width: 390, height: 844 }, { width: 430, height: 932 }]) {
      for (const theme of ['light', 'dark']) {
        try { await chromiumCase(browser, base, { ...vp, theme }); }
        catch (err) { ok(false, `chromium ${vp.width} ${theme} crashed: ${err.message}`); }
      }
    }
    try { await deepLinkAndErrorCases(browser, base); }
    catch (err) { ok(false, `deep link / error cases crashed: ${err.message}`); }
  } finally {
    await browser.close();
  }
} finally {
  server.close();
}
console.log(`shots: ${shotsTaken.length} in ${path.relative(ROOT, SHOTS)}`);
console.log(`\n${failN ? 'FAILED' : 'PASSED'}: ${okN} ok, ${failN} fail`);
process.exit(failN ? 1 : 0);
