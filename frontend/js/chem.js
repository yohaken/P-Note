/**
 * chem.html: read-only academic chem/physiology index.
 * Content from frontend/data/chem/*.json only. No cloud auth/database, no storage writes, no external requests.
 */
import {
  loadChemData, buildSearchIndex, searchIndex, displayName,
  EVIDENCE_LABELS, EDGE_LABELS, CATEGORY_FALLBACK, ChemLoadError,
} from './chem-data.js?v=394';

const UI = {
  loading: 'กำลังโหลดข้อมูล…',
  searchLabel: 'ค้นหาในดัชนี',
  searchPlaceholder: 'ค้นหา: ไทย / English / alias / id',
  clearSearch: 'ล้างคำค้น',
  found: (n) => `พบ ${n} รายการ`,
  notFound: (q) => `ไม่พบ “${q}” ลองชื่ออังกฤษ ชื่อพ้อง หรือ id`,
  secondary: 'รายการรอง',
  unverified: 'ไม่ยืนยัน (unverified)',
  evidenceLegend: 'ระดับหลักฐาน',
  source: 'ต้นกำเนิด',
  mechanism: 'กลไก',
  regulation: 'การควบคุม',
  stimulated: 'กระตุ้นโดย',
  inhibited: 'ยับยั้งโดย',
  labs: 'สารวิเคราะห์ที่เกี่ยวข้อง (แล็บ)',
  labRangeHint: 'อ้างอิงห้องแล็บ/ตำรา — ไม่มีตัวเลขช่วงในหน้านี้',
  muscle: 'กล้ามเนื้อ / ไขมัน',
  risks: 'ความเสี่ยง / ข้อห้าม / การเฝ้าติดตาม',
  relations: 'ความสัมพันธ์',
  graphTitle: 'เพื่อนบ้านในกราฟ',
  listFallback: 'รายการความสัมพันธ์',
  sources: 'แหล่งอ้างอิง',
  anatomy: 'กายวิภาคที่เกี่ยวข้อง',
  identifiers: 'ตัวระบุมาตรฐาน',
  names: 'ชื่อและชื่อพ้อง',
  banner: 'คลังเพื่อการเรียนรู้เชิงวิชาการ ไม่ใช่คำแนะนำทางการแพทย์ ไม่มีขนาดยา/โปรโตคอล การใช้ฮอร์โมนภายนอกต้องอยู่ภายใต้แพทย์',
  pharmBanner: 'ไม่ใช่คำแนะนำทางการแพทย์ — ฮอร์โมนภายนอกต้องมีแพทย์',
  pharmOnly: 'เชิงกลไก ไม่มีขนาดยา',
  openGraph: 'ดูในแท็บกราฟ',
  emptyGraph: 'เลือกสารจากดัชนี หรือเปิดลิงก์ลึก chem.html#id',
  aboutTitle: 'เกี่ยวกับดัชนีนี้',
  aboutBody: 'หน้านี้โหลด JSON แบบ same-origin เท่านั้น เพิ่มรายการได้โดยแก้ไฟล์ใน data/chem/ โดยไม่ต้องแก้โค้ด',
  retry: 'ลองอีกครั้ง',
  errorTitle: 'โหลดข้อมูลเคมี/สรีรวิทยาไม่สำเร็จ',
  errorText: 'ตรวจสอบการเชื่อมต่อแล้วลองอีกครั้ง ข้อมูลอื่นในแอปไม่ได้รับผลกระทบ',
  receptors: 'ตัวรับ',
  enzymes: 'เอนไซม์',
  pathways: 'วิถี',
  classLabel: 'คลาส',
  caveat: 'ข้อจำกัดทางกฎหมาย/การแพทย์',
};

const AUTO_EXPAND_MAX = 12;
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const state = {
  model: null,
  index: null,
  tab: 'index',
  query: '',
  selected: null,
  userExpanded: new Set(),
  autoExpanded: new Set(),
  loadSeq: 0,
};

function evBadge(level) {
  if (!level) return '';
  const label = EVIDENCE_LABELS[level] || level;
  return `<span class="ch-ev ch-ev-${esc(level)}" title="${esc(label)}" aria-label="หลักฐาน: ${esc(label)}">${esc(level)}</span>`;
}

function flag(text, cls = '') {
  return `<span class="ch-flag ${cls}">${esc(text)}</span>`;
}

function chemLink(id, text) {
  const rec = state.model?.get(id);
  const label = text || (rec ? displayName(rec) : id);
  if (!rec) return `<span class="ch-muted">${esc(label)}</span>`;
  return `<a class="ch-link" href="#${esc(id)}">${esc(label)}</a>`;
}

function anatomyLink(link) {
  if (!link || !link.anatomyId) {
    const note = link?.note || link?.labelTh || '';
    return note ? `<li class="ch-muted">${esc(link.labelTh || 'อวัยวะ')}: ${esc(note)}</li>` : '';
  }
  const label = link.labelTh || link.anatomyId;
  return `<li><a class="ch-link ch-anat-link" href="anatomy.html#${esc(link.anatomyId)}" data-anatomy-id="${esc(link.anatomyId)}">${esc(label)} <span class="ch-muted">(${esc(link.anatomyId)})</span></a>${link.role ? ` · ${esc(link.role)}` : ''}</li>`;
}

function namesBlock(rec) {
  const n = rec.names || {};
  const chips = (arr) => (arr || []).map((a) => `<span class="ch-chip-s">${esc(a)}</span>`).join('');
  let h = '<dl class="ch-names">';
  h += `<div><dt>English</dt><dd lang="en">${esc(n.en || rec.id)}</dd></div>`;
  h += `<div><dt>ไทย</dt><dd>${n.th ? esc(n.th) : `<span class="ch-muted">ใช้ชื่ออังกฤษ</span>`}</dd></div>`;
  if (n.latin) h += `<div><dt>Latin / INN form</dt><dd><i lang="la">${esc(n.latin)}</i></dd></div>`;
  if (n.inn) h += `<div><dt>INN</dt><dd lang="en">${esc(n.inn)}</dd></div>`;
  if (n.iupac) h += `<div><dt>IUPAC</dt><dd lang="en">${esc(n.iupac)}</dd></div>`;
  const aliases = [...(n.aliases || []), ...(n.aliasesTh || []), ...(n.aliasesLatin || [])];
  if (aliases.length) h += `<div><dt>ชื่อพ้อง</dt><dd>${chips(aliases)}</dd></div>`;
  h += '</dl>';
  return h;
}

function identifiersBlock(rec) {
  const ids = rec.identifiers || {};
  if (!ids.verified) {
    return `<p class="ch-id-line">${UI.identifiers}: ${flag(UI.unverified, 'is-muted')}</p>`;
  }
  const bits = [];
  if (ids.pubchemCid != null) bits.push(`PubChem CID ${ids.pubchemCid}`);
  if (ids.uniprot) bits.push(`UniProt ${ids.uniprot}`);
  if (ids.hgnc) bits.push(`HGNC ${ids.hgnc}`);
  if (ids.chebi) bits.push(`ChEBI ${ids.chebi}`);
  if (ids.casRn) bits.push(`CAS ${ids.casRn}`);
  return bits.length
    ? `<p class="ch-id-line">${UI.identifiers}: ${bits.map((b) => `<span class="ch-chip-s">${esc(b)}</span>`).join(' ')}</p>`
    : `<p class="ch-id-line">${UI.identifiers}: ${flag(UI.unverified, 'is-muted')}</p>`;
}

function relationList(rec) {
  const neigh = state.model.neighbors(rec.id);
  if (!neigh.length) return `<p class="ch-muted">ยังไม่มีความสัมพันธ์ใน edges.json</p>`;
  return `<ul class="ch-rel-list">${neigh.map((e) => {
    const type = EDGE_LABELS[e.type] || e.type;
    const arrow = e.dir === 'out' ? '→' : '←';
    const via = e.via ? ` <span class="ch-muted">via ${esc(e.via)}</span>` : '';
    const sign = e.sign ? ` (${esc(e.sign)})` : '';
    const unver = e.verified === false ? ` ${flag('ยังไม่ยืนยัน', 'is-muted')}` : '';
    return `<li><span class="ch-edge-type">${esc(type)}${sign}</span> ${arrow} ${chemLink(e.other)}${via}${unver}${e.note ? `<div class="ch-note">${esc(e.note)}</div>` : ''}</li>`;
  }).join('')}</ul>`;
}

function neighborSvg(rec) {
  const neigh = state.model.neighbors(rec.id);
  if (!neigh.length) return '';
  const W = 360; const H = 260; const cx = W / 2; const cy = H / 2;
  const r = 88;
  const nodes = neigh.slice(0, 10);
  const parts = [];
  nodes.forEach((e, i) => {
    const ang = (-Math.PI / 2) + (i * 2 * Math.PI) / nodes.length;
    const x = cx + Math.cos(ang) * r;
    const y = cy + Math.sin(ang) * r;
    parts.push(`<line class="ch-g-edge" x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" />`);
    const label = displayName(state.model.get(e.other)) || e.other;
    const short = label.length > 16 ? `${label.slice(0, 14)}…` : label;
    parts.push(`<a class="ch-g-hit" href="#${esc(e.other)}"><circle class="ch-g-node" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="22" /><text class="ch-g-label" x="${x.toFixed(1)}" y="${(y + 34).toFixed(1)}" text-anchor="middle">${esc(short)}</text></a>`);
    const et = EDGE_LABELS[e.type] || e.type;
    const mx = ((cx + x) / 2).toFixed(1); const my = ((cy + y) / 2).toFixed(1);
    parts.push(`<text class="ch-g-etype" x="${mx}" y="${my}" text-anchor="middle">${esc(et)}</text>`);
  });
  const center = displayName(rec);
  const cshort = center.length > 14 ? `${center.slice(0, 12)}…` : center;
  parts.push(`<circle class="ch-g-center" cx="${cx}" cy="${cy}" r="22" /><text class="ch-g-clabel" x="${cx}" y="${cy + 4}" text-anchor="middle">${esc(cshort)}</text>`);
  return `<figure class="ch-graph-fig" aria-label="${esc(UI.graphTitle)}"><svg class="ch-graph-svg" viewBox="0 0 ${W} ${H}" width="100%" height="auto" role="img">${parts.join('')}</svg><figcaption class="ch-muted">${esc(UI.graphTitle)} · แตะโหนดเพื่อเปิด</figcaption></figure>`;
}

function entryBody(rec) {
  const showBanner = rec.category === 'pharmacology' || rec.category === 'hormone'
    || (rec.healthRisks && rec.healthRisks.notMedicalAdvice);
  let h = '';
  if (showBanner) h += `<div class="ch-entry-banner" role="note">${esc(UI.pharmBanner)}</div>`;
  if (rec.legalMedicalCaveat) h += `<p class="ch-caveat"><b>${UI.caveat}:</b> ${esc(rec.legalMedicalCaveat)}</p>`;
  if (rec.className) h += `<p><b>${UI.classLabel}:</b> <span lang="en">${esc(rec.className)}</span></p>`;
  h += `<h4>${UI.names}</h4>${namesBlock(rec)}`;
  h += identifiersBlock(rec);

  if (rec.source) {
    const organs = [...(rec.source.organsTh || []), ...(rec.source.organsEn || [])];
    h += `<h4>${UI.source}</h4>`;
    if (rec.source.kind) h += `<p>ชนิด: <span lang="en">${esc(rec.source.kind)}</span></p>`;
    if (organs.length) h += `<p>${esc(organs.join(' · '))}</p>`;
    if (rec.source.note) h += `<p class="ch-note">${esc(rec.source.note)}</p>`;
  }

  const anat = (rec.anatomyLinks || []).map(anatomyLink).filter(Boolean);
  if (anat.length) h += `<h4>${UI.anatomy}</h4><ul class="ch-list">${anat.join('')}</ul>`;

  if (rec.mechanism) {
    h += `<h4>${UI.mechanism}</h4>`;
    if (rec.mechanism.summaryTh) h += `<p>${esc(rec.mechanism.summaryTh)}</p>`;
    if ((rec.mechanism.receptors || []).length) {
      h += `<p><b>${UI.receptors}:</b> ${(rec.mechanism.receptors).map((r) => (r.internalRef ? chemLink(r.internalRef, r.nameEn) : esc(r.nameEn))).join(', ')}</p>`;
    }
    if ((rec.mechanism.enzymes || []).length) {
      h += `<p><b>${UI.enzymes}:</b> ${(rec.mechanism.enzymes).map((r) => `${esc(r.nameEn)}${r.gene ? ` (${esc(r.gene)})` : ''}`).join(', ')}</p>`;
    }
    if ((rec.mechanism.pathways || []).length) {
      h += `<p><b>${UI.pathways}:</b> ${rec.mechanism.pathways.map(esc).join(', ')}</p>`;
    }
  }

  if (rec.pharmacology) {
    const p = rec.pharmacology;
    h += `<h4>เภสัชวิทยา (เชิงการศึกษา)</h4>`;
    if (p.mechanism) h += `<p>${esc(p.mechanism)}</p>`;
    if ((p.risks || []).length) h += `<ul class="ch-list">${p.risks.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
    if ((p.monitoringConcepts || []).length) {
      h += `<p><b>แนวคิดการเฝ้าติดตาม:</b> ${p.monitoringConcepts.map(esc).join(', ')}</p>`;
    }
    h += `<p class="ch-warn">${esc(UI.pharmOnly)}</p>`;
  }

  if (rec.regulation) {
    h += `<h4>${UI.regulation}</h4>`;
    const row = (items, title) => {
      if (!items || !items.length) return '';
      return `<p><b>${title}:</b></p><ul class="ch-list">${items.map((it) => {
        const ref = it.internalRef ? ` (${chemLink(it.internalRef)})` : '';
        const typ = it.type ? ` <span class="ch-chip-s">${esc(it.type)}</span>` : '';
        const note = it.note ? `<div class="ch-note">${esc(it.note)}</div>` : '';
        const warn = it.type === 'pharmacological' ? ` ${flag(UI.pharmOnly, 'is-warn')}` : '';
        return `<li>${esc(it.what)}${ref}${typ}${warn}${note}</li>`;
      }).join('')}</ul>`;
    };
    h += row(rec.regulation.stimulatedBy, UI.stimulated);
    h += row(rec.regulation.inhibitedBy, UI.inhibited);
  }

  if ((rec.labAnalytes || []).length) {
    h += `<h4>${UI.labs}</h4><p class="ch-note">${esc(UI.labRangeHint)}</p><ul class="ch-list">`;
    for (const a of rec.labAnalytes) {
      const name = a.analyteTh ? `${esc(a.analyteTh)} (${esc(a.analyteEn)})` : esc(a.analyteEn);
      const unit = a.unitHint ? ` · ${esc(a.unitHint)}` : '';
      h += `<li>${name}${unit}<div class="ch-note">${esc(a.rangeNote || UI.labRangeHint)}</div></li>`;
    }
    h += '</ul>';
  }

  if (rec.muscleFatRelevance) h += `<h4>${UI.muscle}</h4><p>${esc(rec.muscleFatRelevance)}</p>`;

  if (rec.healthRisks) {
    const hr = rec.healthRisks;
    const has = (hr.risksTh || []).length || (hr.contraindicationsTh || []).length || (hr.monitoringConceptsTh || []).length;
    if (has) {
      h += `<h4>${UI.risks}</h4>`;
      if ((hr.risksTh || []).length) h += `<ul class="ch-list">${hr.risksTh.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
      if ((hr.contraindicationsTh || []).length) {
        h += `<p><b>ข้อห้าม (ตามตำรา):</b></p><ul class="ch-list">${hr.contraindicationsTh.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
      }
      if ((hr.monitoringConceptsTh || []).length) {
        h += `<p><b>แนวคิดการเฝ้าติดตาม:</b></p><ul class="ch-list">${hr.monitoringConceptsTh.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
      }
    }
  }

  h += `<h4>${UI.relations}</h4>`;
  h += `<div class="ch-rel-wrap">${neighborSvg(rec)}<div class="ch-rel-list-wrap"><p class="ch-h5">${UI.listFallback}</p>${relationList(rec)}</div></div>`;
  h += `<p><button type="button" class="ch-btn ch-btn-secondary ch-open-graph" data-id="${esc(rec.id)}">${UI.openGraph}</button></p>`;

  if ((rec.sources || []).length) {
    h += `<h4>${UI.sources}</h4><ul class="ch-list">${rec.sources.map((s) => `<li><b>${esc(s.type || 'source')}:</b> ${esc(s.titleOrOrg)}${s.note ? ` — ${esc(s.note)}` : ''}</li>`).join('')}</ul>`;
  }
  if (rec.notes) h += `<p class="ch-note">${esc(rec.notes)}</p>`;
  return h;
}

function entrySection(rec) {
  const n = rec.names || {};
  const title = displayName(rec);
  const sub = n.th && n.en ? n.en : (n.inn || n.latin || '');
  const open = state.userExpanded.has(rec.id) || state.autoExpanded.has(rec.id);
  return `<section class="ch-sec" id="${esc(rec.id)}" data-id="${esc(rec.id)}" data-category="${esc(rec.category)}" ${rec.secondary ? 'data-secondary="1"' : ''}>`
    + `<h3 class="ch-sec-h">`
    + `<button type="button" class="ch-sec-btn" id="${esc(rec.id)}--btn" aria-expanded="${open ? 'true' : 'false'}" aria-controls="${esc(rec.id)}--body">`
    + `<span class="ch-sec-title">${esc(title)}${sub ? ` <span class="ch-muted" lang="en">(${esc(sub)})</span>` : ''}</span>`
    + `<span class="ch-sec-meta">${evBadge(rec.evidence?.level)}${rec.secondary ? flag(UI.secondary, 'is-secondary') : ''}<span class="ch-chev" aria-hidden="true">▾</span></span>`
    + `</button></h3>`
    + `<div class="ch-sec-body" id="${esc(rec.id)}--body" role="region" ${open ? '' : 'hidden'} ${open ? 'data-rendered="1"' : ''}>`
    + `${open ? entryBody(rec) : ''}`
    + `</div></section>`;
}

function renderIndex() {
  const panel = $('#ch-panel-index');
  if (!panel || !state.model) return;
  const cats = state.model.categories.length ? state.model.categories : CATEGORY_FALLBACK;
  const hits = state.query ? searchIndex(state.index, state.query) : null;
  let html = `<div class="ch-search">`
    + `<label class="ch-sr" for="ch-q">${UI.searchLabel}</label>`
    + `<input type="search" id="ch-q" class="ch-q" placeholder="${esc(UI.searchPlaceholder)}" value="${esc(state.query)}" autocomplete="off" enterkeyhint="search" />`
    + `<button type="button" class="ch-btn ch-btn-secondary" id="ch-q-clear" ${state.query ? '' : 'hidden'}>${UI.clearSearch}</button>`
    + `<p class="ch-search-status" id="ch-search-status" role="status"></p>`
    + `</div>`;
  html += `<div class="ch-banner" role="note">${esc(UI.banner)}</div>`;
  html += `<div class="ch-legend"><b>${UI.evidenceLegend}:</b> ${Object.entries(EVIDENCE_LABELS).map(([k, v]) => `${evBadge(k)} ${esc(v)}`).join(' · ')}</div>`;
  html += `<p class="ch-empty" id="ch-empty" hidden></p>`;

  let visible = 0;
  for (const cat of cats) {
    const all = state.model.byCategory[cat.id] || [];
    const primary = all.filter((e) => !e.secondary);
    const secondary = all.filter((e) => e.secondary);
    const filtered = (list) => list.filter((e) => !hits || hits.has(e.id));
    const pShow = filtered(primary);
    const sShow = filtered(secondary);
    if (!pShow.length && !sShow.length) continue;
    visible += pShow.length + sShow.length;
    html += `<details class="ch-cat" data-cat="${esc(cat.id)}" open>`
      + `<summary class="ch-cat-sum"><span class="ch-cat-letter">${esc(cat.letter || '')}</span>`
      + `<span>${esc(cat.labelTh)} <span class="ch-muted" lang="en">(${esc(cat.labelEn)})</span></span>`
      + `<span class="ch-cat-count">${pShow.length + sShow.length}</span></summary>`
      + `<div class="ch-cat-body">`;
    for (const rec of pShow) html += entrySection(rec);
    if (sShow.length) {
      html += `<details class="ch-sec-group" ${state.query ? 'open' : ''}>`
        + `<summary class="ch-sec-group-sum">${UI.secondary} (${sShow.length})</summary>`;
      for (const rec of sShow) html += entrySection(rec);
      html += `</details>`;
    }
    html += `</div></details>`;
  }
  panel.innerHTML = html;

  const status = $('#ch-search-status');
  const empty = $('#ch-empty');
  if (hits) {
    status.textContent = visible ? UI.found(visible) : '';
    if (!visible) {
      empty.hidden = false;
      empty.textContent = UI.notFound(state.query);
    } else empty.hidden = true;
  } else {
    status.textContent = '';
    empty.hidden = true;
  }

  // auto-expand matches
  state.autoExpanded.clear();
  if (hits && hits.size && hits.size <= AUTO_EXPAND_MAX) {
    for (const id of hits) {
      state.autoExpanded.add(id);
      ensureBody(id, true);
    }
  }
}

function ensureBody(id, open) {
  const body = document.getElementById(`${id}--body`);
  const btn = document.getElementById(`${id}--btn`);
  if (!body || !btn) return;
  if (open) {
    if (!body.dataset.rendered) {
      const rec = state.model.get(id);
      if (rec) {
        body.innerHTML = entryBody(rec);
        body.dataset.rendered = '1';
      }
    }
    body.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
  } else {
    body.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
  }
}

function setExpanded(id, open) {
  if (open) state.userExpanded.add(id);
  else {
    state.userExpanded.delete(id);
    state.autoExpanded.delete(id);
  }
  ensureBody(id, open);
}

function renderGraph() {
  const panel = $('#ch-panel-graph');
  if (!panel || !state.model) return;
  const id = state.selected || (location.hash || '').replace(/^#/, '') || 'testosterone';
  const rec = state.model.get(id);
  if (!rec) {
    panel.innerHTML = `<p class="ch-muted">${esc(UI.emptyGraph)}</p>`;
    return;
  }
  state.selected = rec.id;
  panel.innerHTML = `<div class="ch-banner" role="note">${esc(UI.banner)}</div>`
    + `<h2 class="ch-h2">${esc(displayName(rec))} ${evBadge(rec.evidence?.level)}</h2>`
    + neighborSvg(rec)
    + `<div class="ch-rel-list-wrap"><p class="ch-h5">${UI.listFallback}</p>${relationList(rec)}</div>`
    + `<p><a class="ch-btn ch-btn-secondary" href="#${esc(rec.id)}" id="ch-graph-to-entry">เปิดในดัชนี</a></p>`;
}

function renderAbout() {
  const panel = $('#ch-panel-about');
  if (!panel) return;
  const n = state.model ? state.model.entries.size : 0;
  const e = state.model ? state.model.edges.length : 0;
  panel.innerHTML = `<div class="ch-banner" role="note">${esc(UI.banner)}</div>`
    + `<h2 class="ch-h2">${UI.aboutTitle}</h2>`
    + `<p>${esc(UI.aboutBody)}</p>`
    + `<ul class="ch-list">`
    + `<li>รายการ: ${n}</li>`
    + `<li>ความสัมพันธ์ (edges): ${e}</li>`
    + `<li>ไม่เชื่อมฐานข้อมูลคลาวด์ / ไม่เก็บข้อมูลผู้ใช้ในหน้านี้</li>`
    + `<li>ลิงก์กายวิภาคเฉพาะ Latin id ที่มีใน anatomy.html</li>`
    + `</ul>`
    + `<h3 class="ch-h3">${UI.evidenceLegend}</h3>`
    + `<ul class="ch-list">${Object.entries(EVIDENCE_LABELS).map(([k, v]) => `<li>${evBadge(k)} ${esc(v)}</li>`).join('')}</ul>`;
}

function setTab(tab) {
  state.tab = tab;
  for (const btn of $$('.ch-tab')) {
    const on = btn.dataset.tab === tab;
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
    btn.tabIndex = on ? 0 : -1;
  }
  for (const panel of $$('.ch-panel')) {
    panel.hidden = panel.id !== `ch-panel-${tab}`;
  }
  if (tab === 'graph') renderGraph();
  if (tab === 'about') renderAbout();
}

function openEntry(id, { scroll = true, expand = true } = {}) {
  if (!state.model?.get(id)) return false;
  state.selected = id;
  if (state.tab !== 'index') setTab('index');
  if (expand) setExpanded(id, true);
  if (scroll) {
    const go = () => {
      const el = document.getElementById(id);
      if (el) el.scrollIntoView({ block: 'start', behavior: 'auto' });
    };
    go();
    requestAnimationFrame(() => requestAnimationFrame(go));
  }
  return true;
}

function applyHash() {
  const id = (location.hash || '').replace(/^#/, '');
  if (!id) return;
  if (state.tab === 'graph') {
    state.selected = id;
    renderGraph();
  }
  openEntry(id);
}

async function loadAll() {
  const seq = ++state.loadSeq;
  const status = $('#ch-status');
  const err = $('#ch-error');
  status.hidden = false;
  status.textContent = UI.loading;
  err.hidden = true;
  document.documentElement.dataset.chemReady = 'loading';
  try {
    const model = await loadChemData();
    if (seq !== state.loadSeq) return;
    state.model = model;
    state.index = buildSearchIndex(model);
    status.hidden = true;
    renderIndex();
    renderAbout();
    setTab(state.tab);
    document.documentElement.dataset.chemReady = '1';
    applyHash();
  } catch (e) {
    if (seq !== state.loadSeq) return;
    status.hidden = true;
    err.hidden = true;
    err.hidden = false;
    $('#ch-error-detail').textContent = e instanceof ChemLoadError
      ? `${e.message}: ${e.detail}`
      : String(e && e.message ? e.message : e);
    for (const panel of $$('.ch-panel')) panel.hidden = true;
    document.documentElement.dataset.chemReady = 'error';
  }
}

function bind() {
  $('#ch-retry')?.addEventListener('click', () => { loadAll(); });

  $('.ch-tabs')?.addEventListener('click', (ev) => {
    const btn = ev.target.closest('.ch-tab');
    if (!btn) return;
    setTab(btn.dataset.tab);
  });

  $('#ch-main')?.addEventListener('click', (ev) => {
    const clear = ev.target.closest('#ch-q-clear');
    if (clear) {
      state.query = '';
      state.autoExpanded.clear();
      renderIndex();
      $('#ch-q')?.focus();
      return;
    }
    const graphBtn = ev.target.closest('.ch-open-graph');
    if (graphBtn) {
      state.selected = graphBtn.dataset.id;
      setTab('graph');
      return;
    }
    const toEntry = ev.target.closest('#ch-graph-to-entry');
    if (toEntry) {
      setTab('index');
      return;
    }
    const btn = ev.target.closest('.ch-sec-btn');
    if (btn) {
      const id = btn.id.replace(/--btn$/, '');
      const open = btn.getAttribute('aria-expanded') !== 'true';
      setExpanded(id, open);
      if (open) history.replaceState(null, '', `#${id}`);
      return;
    }
  });

  $('#ch-main')?.addEventListener('input', (ev) => {
    if (ev.target.id !== 'ch-q') return;
    state.query = ev.target.value;
    state.userExpanded.clear();
    renderIndex();
    const clear = $('#ch-q-clear');
    if (clear) clear.hidden = !state.query;
  });

  window.addEventListener('hashchange', () => applyHash());
}

bind();
loadAll();
