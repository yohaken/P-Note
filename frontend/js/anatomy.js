/**
 * anatomy.html: read-only anatomy reference. All content comes from frontend/data/anatomy/*.json;
 * this file holds only UI strings and rendering. No Firebase, no storage writes, no external requests.
 */
import {
  loadAnatomyData, buildSearchIndex, searchIndex, layerMembers, displayName, shortCite,
} from './anatomy-data.js?v=393';
import { layerStackSvg, silhouetteSvg, structureSvg } from './anatomy-svg.js?v=393';

const UI = {
  loading: 'กำลังโหลดข้อมูล…',
  regionsLabel: 'ส่วนของร่างกาย',
  layersLabel: 'เลือกชั้น (จากผิวลงไปชั้นลึก)',
  modeLabel: 'โหมดการแสดงชั้น',
  modeCumulative: 'สะสม: ผิว → ชั้นที่เลือก',
  modeSingle: 'เฉพาะชั้นที่เลือก',
  front: 'ด้านหน้า',
  back: 'ด้านหลัง',
  superficial: 'ผิวนอก (superficial)',
  deep: 'ชั้นลึก (deep)',
  selected: 'ที่เลือก',
  silhouetteTitle: 'ภาพร่างกายด้านหน้าและด้านหลัง แตะเพื่อเลือกส่วน',
  stackTitle: (region) => `ภาพตัดขวางชั้นเนื้อเยื่อของ${region}`,
  stackDesc: (names) => `เรียงจากผิวลงไปชั้นลึก: ${names}`,
  flaggedLegend: '? = มีบางโครงสร้างในชั้นนี้ที่อยู่ชั้นนี้เพียงบางส่วนหรือตำแหน่งไม่แน่ใจ',
  emptyLayer: 'ไม่มีโครงสร้างในชั้นนี้สำหรับส่วนนี้',
  partOnly: (parts) => `เฉพาะ ${parts}`,
  statusPartial: 'บางส่วน',
  statusUncertain: 'ไม่แน่ใจ',
  latinUncertain: 'Latin uncertain',
  latinOmitted: 'ไม่ระบุ',
  thaiOmitted: '(ไม่มีศัพท์ไทยที่แน่ใจ ใช้ชื่ออังกฤษ)',
  stepsLabel: 'ระดับโครงสร้าง จากใหญ่ไปเล็ก',
  prevLevel: '‹ ใหญ่ขึ้น',
  nextLevel: 'เล็กลง ›',
  whatItIs: 'คืออะไร',
  whatItDoes: 'ทำหน้าที่อะไร',
  growth: 'เกี่ยวกับการโตของกล้าม',
  parts: 'ส่วนประกอบในภาพ',
  searchLabel: 'ค้นหาในตำรา',
  searchPlaceholder: 'ค้นหา: ไทย / English / Latin / ชื่อเล่น',
  clearSearch: 'ล้างคำค้น',
  found: (n) => `พบ ${n} รายการ`,
  foundMany: (n) => `พบ ${n} รายการ · พิมพ์ให้เจาะจงขึ้นเพื่อเปิดอัตโนมัติ`,
  notFound: (q) => `ไม่พบ “${q}” ลองค้นด้วยชื่ออังกฤษ ละติน หรือชื่อเล่น`,
  legendTitle: 'ระดับหลักฐาน',
  principles: 'หลักการพื้นฐาน',
  exerciseMap: 'แผนที่ท่าฝึก → กล้ามเนื้อ',
  exerciseMapIntro: 'กล้ามหลัก (primary) และกล้ามช่วย (secondary) ของแต่ละท่า จัดตามหน้าที่ ไม่ใช่ตามงานวัดการโตทุกท่า',
  claims: 'ข้อกล่าวอ้างที่ยังถกเถียง',
  glossary: 'อภิธานศัพท์โครงสร้าง',
  glossaryGroups: {
    layer: 'ชั้นเนื้อเยื่อ', fascia: 'พังผืดและปลอกหุ้ม', bone: 'กระดูก', joint: 'ข้อต่อ',
    organ: 'อวัยวะและเนื้อเยื่อ', structure: 'โครงสร้างภายในกล้าม',
  },
  openInStructure: 'เปิดในแท็บโครงสร้างกล้าม',
  uncertainties: 'สิ่งที่ยังไม่แน่ใจ',
  references: 'เอกสารอ้างอิง',
  refTypes: { book: 'ตำรา', website: 'เว็บไซต์', paper: 'งานวิจัย', standard: 'มาตรฐานศัพท์' },
  f: {
    latin: 'Latin', english: 'English', thai: 'ไทย', aliases: 'ชื่ออื่น', abbr: 'ตัวย่อ',
    layer: 'ชั้น', origin: 'จุดเกาะต้น (origin)', insertion: 'จุดเกาะปลาย (insertion)',
    innervation: 'เส้นประสาท (innervation)', heads: 'หัว / ส่วนของกล้าม (heads)', members: 'กล้ามในกลุ่ม (members)',
    jointActions: 'การทำงานที่ข้อต่อ (joint actions)', exercises: 'ท่าฝึก มุม การจับ และเหตุผล',
    why: 'ทำไม', mistakes: 'ข้อผิดพลาดที่พบบ่อย', notes: 'หมายเหตุ', usedIn: 'อยู่ในแผนที่ท่า',
    sources: 'อ้างอิง', regions: 'อยู่ในส่วน', chem: 'รหัสสารเคมี (สงวนไว้)', primary: 'กล้ามหลัก (primary)',
    secondary: 'กล้ามช่วย (secondary)', bias: 'การเน้น', claim: 'คำกล่าวอ้าง', evidenceSays: 'หลักฐานว่าอย่างไร',
    confidence: 'ความมั่นใจ', related: 'เกี่ยวข้อง', claimLinks: 'ข้อถกเถียงที่เกี่ยวข้อง', mapLink: 'ดูในแผนที่ท่า',
  },
  confidence: { high: 'สูง', moderate: 'ปานกลาง', low: 'ต่ำ' },
  roles: { primary: 'หลัก', secondary: 'ช่วย' },
  evidenceTitle: (k, text) => `หลักฐานระดับ ${k}: ${text}`,
  contested: 'ถกเถียง',
};

const AUTO_EXPAND_MAX = 15;
const GLOSSARY_KINDS = ['layer', 'fascia', 'bone', 'joint', 'organ'];

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const THAI_RE = /[\u0E00-\u0E7F]/;

const state = {
  model: null,
  index: null,
  tab: 'layers',
  region: null,
  layer: 'superficial-muscles',
  mode: 'cumulative',
  level: null,
  query: '',
  userExpanded: new Set(),
  autoExpanded: new Set(),
  loadSeq: 0,
};

/* ---------- small renderers ---------- */

function evBadge(k) {
  if (!k) return '';
  const legend = state.model?.meta?.evidenceLegend?.[k] || '';
  return `<span class="an-ev an-ev-${esc(k)}" title="${esc(UI.evidenceTitle(k, legend))}" aria-label="${esc(UI.evidenceTitle(k, legend))}">${esc(k)}</span>`;
}
const flag = (text, cls = '') => `<span class="an-flag ${cls}">${esc(text)}</span>`;
const contestedFlag = (on) => (on ? flag(UI.contested, 'is-contested') : '');

function link(id, text, cls = 'an-link') {
  return `<a class="${cls}" href="#${esc(id)}">${esc(text)}</a>`;
}
function linkRec(id) {
  const rec = state.model.get(id);
  return rec ? link(id, displayName(rec)) : esc(id);
}

function subTitle(rec) {
  const n = rec.names || {};
  const bits = [];
  if (n.thai) bits.push(n.english);
  else {
    const th = (n.aliases || []).find((a) => THAI_RE.test(a));
    if (th) bits.push(th);
  }
  if (n.latin) bits.push(n.latin);
  return bits.filter(Boolean).join(' · ');
}

function namesBlock(rec) {
  const n = rec.names || {};
  const src = n.latinSource === 'TH' ? 'Latin (TH)' : 'Latin (TA2)';
  const latin = n.latin
    ? `<i lang="la">${esc(n.latin)}</i>${n.latinStatus === 'uncertain' ? ` ${flag(UI.latinUncertain, 'is-muted')}` : ''}`
    : `<span class="an-muted">${esc(UI.latinOmitted)}</span>`;
  const thai = n.thai ? esc(n.thai) : `<span lang="en">${esc(n.english)}</span> <span class="an-muted">${esc(UI.thaiOmitted)}</span>`;
  const chips = (arr) => arr.map((a) => `<span class="an-chip-s">${esc(a)}</span>`).join('');
  return `<dl class="an-names">`
    + `<div><dt>${src}</dt><dd>${latin}</dd></div>`
    + `<div><dt>${UI.f.english}</dt><dd lang="en">${esc(n.english)}</dd></div>`
    + `<div><dt>${UI.f.thai}</dt><dd>${thai}</dd></div>`
    + ((n.aliases || []).length ? `<div><dt>${UI.f.aliases}</dt><dd>${chips(n.aliases)}</dd></div>` : '')
    + ((n.abbreviations || []).length ? `<div><dt>${UI.f.abbr}</dt><dd>${chips(n.abbreviations)}</dd></div>` : '')
    + '</dl>';
}

function sourcesLine(ids) {
  if (!ids || !ids.length) return '';
  const items = ids.map((id) => {
    const ref = state.model.get(id);
    return ref ? link(id, shortCite(ref), 'an-cite') : '';
  }).filter(Boolean);
  return items.length ? `<p class="an-src"><span>${UI.f.sources}:</span> ${items.join(', ')}</p>` : '';
}

function chemLine(ids) {
  if (!Array.isArray(ids) || !ids.length) return '';
  return `<p class="an-chem"><span>${UI.f.chem}:</span> ${ids.map((c) => `<span class="an-chip-s is-inert">${esc(c)}</span>`).join('')}</p>`;
}

function layerLine(rec) {
  const layer = state.model.get(rec.layer);
  if (!layer) return '';
  const st = rec.layerStatus === 'partial' ? flag(UI.statusPartial, 'is-partial')
    : rec.layerStatus === 'uncertain' ? flag(UI.statusUncertain, 'is-uncertain') : '';
  return `<div><dt>${UI.f.layer}</dt><dd>${link(rec.layer, displayName(layer))} ${st}${rec.layerNote ? `<span class="an-note">${esc(rec.layerNote)}</span>` : ''}</dd></div>`;
}

function listBlock(title, items) {
  if (!items || !items.length) return '';
  return `<h4>${esc(title)}</h4><ul class="an-list">${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`;
}

function contestedBox(rec) {
  if (!rec.contested && !(rec.claimIds || []).length) return '';
  const label = state.model.meta.contestedLabel || UI.contested;
  return `<div class="an-contested">${rec.contested ? `<p><b>${esc(label)}:</b> ${esc(rec.contestedNote || '')}</p>` : ''}`
    + ((rec.claimIds || []).length ? `<p>${UI.f.claimLinks}: ${rec.claimIds.map(linkRec).join(', ')}</p>` : '')
    + '</div>';
}

/* ---------- bodies (rendered lazily on first expand) ---------- */

function partItem(p, parentLayer) {
  const meta = [];
  if (p.origin) meta.push(`<span><b>${UI.f.origin}:</b> ${esc(p.origin)}</span>`);
  if (p.insertion) meta.push(`<span><b>${UI.f.insertion}:</b> ${esc(p.insertion)}</span>`);
  if (p.layer && p.layer !== parentLayer) {
    const l = state.model.get(p.layer);
    if (l) meta.push(`<span><b>${UI.f.layer}:</b> ${link(p.layer, displayName(l))}</span>`);
  }
  if (p.note) meta.push(`<span>${esc(p.note)}</span>`);
  const latin = p.latin
    ? `<i lang="la">${esc(p.latin)}</i>${p.latinStatus === 'uncertain' ? ` ${flag(UI.latinUncertain, 'is-muted')}` : ''}`
    : '';
  return `<li><p class="an-part-h"><b lang="en">${esc(p.english)}</b>${p.thai ? ` · ${esc(p.thai)}` : ''}${latin ? ` · ${latin}` : ''}</p>${meta.length ? `<p class="an-part-m">${meta.join('')}</p>` : ''}</li>`;
}

function muscleBody(m) {
  let h = namesBlock(m);
  h += `<p class="an-lead-p">${esc(m.function)}</p>`;
  h += '<dl class="an-facts">' + layerLine(m)
    + `<div><dt>${UI.f.origin}</dt><dd>${esc(m.origin)}</dd></div>`
    + `<div><dt>${UI.f.insertion}</dt><dd>${esc(m.insertion)}</dd></div>`
    + (m.innervation ? `<div><dt>${UI.f.innervation}</dt><dd>${esc(m.innervation)}</dd></div>` : '')
    + '</dl>';
  if ((m.heads || []).length) h += `<h4>${UI.f.heads}</h4><ul class="an-parts">${m.heads.map((p) => partItem(p, m.layer)).join('')}</ul>`;
  if ((m.members || []).length) h += `<h4>${UI.f.members}</h4><ul class="an-parts">${m.members.map((p) => partItem(p, m.layer)).join('')}</ul>`;
  if ((m.jointActions || []).length) {
    h += `<h4>${UI.f.jointActions}</h4><ul class="an-list">${m.jointActions.map((j) => {
      const where = j.joint ? linkRec(j.joint) : esc(j.label);
      return `<li><b>${where}</b>: ${esc(j.action)}</li>`;
    }).join('')}</ul>`;
  }
  if ((m.exercises || []).length) {
    h += `<h4>${UI.f.exercises}</h4><ul class="an-ex">${m.exercises.map((x) => `<li class="an-ex-item">`
      + `<p class="an-ex-h"><b lang="en">${esc(x.name)}</b> ${evBadge(x.evidence)} ${contestedFlag(x.contested)}</p>`
      + (x.angleGrip ? `<p class="an-ex-grip">${esc(x.angleGrip)}</p>` : '')
      + `<p class="an-ex-why"><b>${UI.f.why}:</b> ${esc(x.why)}</p>`
      + sourcesLine(x.sources)
      + (x.exerciseId ? `<p class="an-ex-map">${link(x.exerciseId, UI.f.mapLink, 'an-link an-link-sm')}</p>` : '')
      + '</li>').join('')}</ul>`;
  }
  h += contestedBox(m);
  h += listBlock(UI.f.mistakes, m.mistakes);
  h += listBlock(UI.f.notes, m.notes);
  const uses = state.model.exerciseUse.get(m.id) || [];
  if (uses.length) {
    h += `<h4>${UI.f.usedIn}</h4><p class="an-chips-inline">${uses.map((u) => `<a class="an-chip-link${u.role === 'primary' ? ' is-primary' : ''}" href="#${esc(u.exercise.id)}">${esc(u.exercise.name)} <span>(${UI.roles[u.role]})</span></a>`).join('')}</p>`;
  }
  h += chemLine(m.chemIds) + sourcesLine(m.sources);
  return h;
}

function structureBody(rec) {
  let h = namesBlock(rec);
  if (rec.summary) h += `<p class="an-lead-p">${esc(rec.summary)}</p>`;
  if (rec.kind !== 'layer') {
    h += '<dl class="an-facts">' + layerLine(rec)
      + ((rec.regions || []).length ? `<div><dt>${UI.f.regions}</dt><dd>${rec.regions.map((r) => link(r, displayName(state.model.get(r)))).join(', ')}</dd></div>` : '')
      + '</dl>';
  }
  h += listBlock(UI.f.notes, rec.notes);
  h += chemLine(rec.chemIds) + sourcesLine(rec.sources);
  return h;
}

function exerciseBody(x) {
  const item = (it) => {
    const id = typeof it === 'string' ? it : it.id;
    const part = typeof it === 'object' && it.part ? ` <span class="an-muted">(${esc(it.part)})</span>` : '';
    return `<li>${linkRec(id)}${part}</li>`;
  };
  let h = '';
  if (x.nameTh) h += `<p class="an-muted">${esc(x.nameTh)}</p>`;
  h += `<dl class="an-facts"><div><dt>${UI.f.primary}</dt><dd><ul class="an-list">${(x.primary || []).map(item).join('')}</ul></dd></div>`;
  if ((x.secondary || []).length) h += `<div><dt>${UI.f.secondary}</dt><dd><ul class="an-list">${x.secondary.map(item).join('')}</ul></dd></div>`;
  if (x.bias) h += `<div><dt>${UI.f.bias}</dt><dd>${esc(x.bias)} ${evBadge(x.evidence)}</dd></div>`;
  h += '</dl>';
  h += listBlock(UI.f.notes, x.notes) + sourcesLine(x.sources);
  return h;
}

function claimBody(c) {
  return `<dl class="an-facts">`
    + `<div><dt>${UI.f.claim}</dt><dd>${esc(c.claim)}</dd></div>`
    + `<div><dt>${UI.f.evidenceSays}</dt><dd>${esc(c.evidenceSays)}</dd></div>`
    + `<div><dt>${UI.f.confidence}</dt><dd>${esc(UI.confidence[c.confidence] || c.confidence)} ${evBadge(c.evidence)}</dd></div>`
    + ((c.relatedIds || []).length ? `<div><dt>${UI.f.related}</dt><dd>${c.relatedIds.map(linkRec).join(', ')}</dd></div>` : '')
    + '</dl>' + listBlock(UI.f.notes, c.notes) + sourcesLine(c.sources);
}

function bodyFor(rec) {
  if (rec.kind === 'muscle') return muscleBody(rec);
  if (rec.kind === 'exercise') return exerciseBody(rec);
  if (rec.kind === 'claim') return claimBody(rec);
  return structureBody(rec);
}

/* ---------- collapsible sections ---------- */

function sectionHtml(rec, { title, sub, badges = '' } = {}) {
  const id = rec.id;
  return `<section class="an-sec" id="${esc(id)}" data-id="${esc(id)}" data-kind="${esc(rec.kind)}">`
    + `<h3 class="an-sec-h"><button type="button" class="an-sec-btn" id="${esc(id)}--btn" aria-expanded="false" aria-controls="${esc(id)}--body">`
    + `<span class="an-sec-titles"><span class="an-sec-title">${esc(title ?? displayName(rec))}</span>`
    + `${(sub ?? subTitle(rec)) ? `<span class="an-sec-sub">${esc(sub ?? subTitle(rec))}</span>` : ''}</span>`
    + `<span class="an-sec-badges">${badges}</span><span class="an-chev" aria-hidden="true"></span></button></h3>`
    + `<div class="an-sec-body" id="${esc(id)}--body" role="region" aria-labelledby="${esc(id)}--btn" hidden></div></section>`;
}

function setExpanded(sec, open) {
  const btn = $('.an-sec-btn', sec);
  const body = $('.an-sec-body', sec);
  if (!btn || !body) return;
  if (open && !body.dataset.rendered) {
    const rec = state.model.get(sec.dataset.id);
    if (rec) body.innerHTML = bodyFor(rec);
    body.dataset.rendered = '1';
  }
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  body.hidden = !open;
  sec.classList.toggle('is-open', open);
}

/* ---------- Layers tab ---------- */

function regionName(r) { return displayName(r); }

function renderLayers() {
  const { model } = state;
  const panel = $('#an-panel-layers');
  const region = model.get(state.region);
  const stack = (region.stack || []).map((id) => model.get(id)).filter(Boolean);
  if (!region.stack.includes(state.layer)) state.layer = region.stack.includes('superficial-muscles') ? 'superficial-muscles' : region.stack[region.stack.length - 1];
  const sel = region.stack.indexOf(state.layer);
  const visible = state.mode === 'single' ? [stack[sel]] : stack.slice(0, sel + 1);
  const membersByLayer = new Map(stack.map((l) => [l.id, layerMembers(model, region.id, l.id)]));
  const flagged = new Set(stack.filter((l) => (membersByLayer.get(l.id) || []).some((m) => m.status !== 'certain')
    || l.names?.latinStatus === 'uncertain').map((l) => l.id));
  const schematic = model.meta.schematicLabel || '';

  const regionBtns = model.regions.map((r) => `<button type="button" class="an-chip" data-region="${esc(r.id)}" aria-pressed="${r.id === region.id}">${esc(regionName(r))}</button>`).join('');
  const layerBtns = stack.map((l, i) => `<button type="button" class="an-layer-btn" data-layer="${esc(l.id)}" aria-pressed="${l.id === state.layer}">`
    + `<span class="an-layer-num">${i + 1}</span><span class="an-layer-txt"><span>${esc(displayName(l))}${flagged.has(l.id) ? ' ?' : ''}</span><span class="an-layer-en" lang="en">${esc(l.names.english)}</span></span></button>`).join('');

  const silhouette = silhouetteSvg({
    regions: model.regions.map((r) => ({ id: r.id, name: regionName(r), hotspots: r.hotspots })),
    activeId: region.id, frontLabel: UI.front, backLabel: UI.back,
    title: UI.silhouetteTitle, desc: `${schematic} · ${regionName(region)}`,
  });
  const stackSvg = layerStackSvg({
    layers: stack.map((l) => ({ id: l.id, swatch: l.swatch, name: displayName(l) })),
    selectedId: state.layer, mode: state.mode, flagged,
    title: UI.stackTitle(regionName(region)),
    desc: UI.stackDesc(stack.map(displayName).join(' → ')),
    topLabel: UI.superficial, bottomLabel: UI.deep, selectedLabel: UI.selected,
  });

  const lists = visible.map((l) => {
    const members = membersByLayer.get(l.id) || [];
    const items = members.map(({ rec, status, parts }) => {
      const badge = status === 'partial' ? flag(UI.statusPartial, 'is-partial') : status === 'uncertain' ? flag(UI.statusUncertain, 'is-uncertain') : '';
      const sub = [parts.length ? UI.partOnly(parts.join(', ')) : '', subTitle(rec)].filter(Boolean).join(' · ');
      return `<li><a class="an-item" href="#${esc(rec.id)}"><span class="an-item-t">${esc(displayName(rec))} ${badge}</span>${sub ? `<span class="an-item-s">${esc(sub)}</span>` : ''}</a></li>`;
    }).join('');
    const idx = stack.indexOf(l) + 1;
    const latinFlag = l.names.latinStatus === 'uncertain' ? ` ${flag(UI.latinUncertain, 'is-muted')}` : '';
    return `<section class="an-layer-sec${l.id === state.layer ? ' is-sel' : ''}"><h3>${idx}. ${esc(displayName(l))} <span class="an-muted" lang="en">${esc(l.names.english)}</span>${latinFlag}</h3>`
      + `<p class="an-muted">${esc(l.summary)}</p>`
      + (items ? `<ul class="an-items">${items}</ul>` : `<p class="an-empty-s">${UI.emptyLayer}</p>`) + '</section>';
  }).join('');

  panel.innerHTML = `<p class="an-intro">${esc(model.meta.layersIntro || '')}</p>`
    + `<div class="an-chips" role="group" aria-label="${UI.regionsLabel}">${regionBtns}</div>`
    + `<figure class="an-fig an-fig-body">${silhouette}<figcaption>${esc(schematic)}</figcaption></figure>`
    + `<div class="an-seg" role="group" aria-label="${UI.modeLabel}">`
    + `<button type="button" class="an-seg-btn" data-mode="cumulative" aria-pressed="${state.mode === 'cumulative'}">${UI.modeCumulative}</button>`
    + `<button type="button" class="an-seg-btn" data-mode="single" aria-pressed="${state.mode === 'single'}">${UI.modeSingle}</button></div>`
    + `<figure class="an-fig an-fig-stack">${stackSvg}<figcaption>${esc(region.stackNote || '')}<br>${esc(schematic)}${flagged.size ? `<br>${UI.flaggedLegend}` : ''}</figcaption></figure>`
    + `<div class="an-layer-btns" role="group" aria-label="${UI.layersLabel}">${layerBtns}</div>`
    + `<div class="an-layer-lists">${lists}</div>`;
}

/* ---------- Structure tab ---------- */

function partLabel(id) {
  const rec = state.model.get(id);
  return rec ? (rec.label || displayName(rec)) : id;
}

function renderStructure() {
  const { model } = state;
  const panel = $('#an-panel-structure');
  const levels = model.levels;
  if (!state.level) state.level = levels[0]?.id;
  const i = Math.max(0, levels.findIndex((l) => l.id === state.level));
  const lv = levels[i];
  const steps = levels.map((l, k) => `<button type="button" class="an-step" data-level="${esc(l.id)}" aria-pressed="${l.id === lv.id}"><span class="an-step-n">${k + 1}</span><span>${esc(l.label)}</span></button>`).join('');
  const schematic = model.meta.schematicLabel || '';
  const svg = structureSvg(lv.diagram, partLabel, `${lv.label} · ${lv.names.english}`, `${schematic}. ${lv.whatItIs}`);
  const parts = (lv.parts || []).map((pid) => model.get(pid)).filter(Boolean);
  panel.innerHTML = `<p class="an-intro">${esc(model.meta.structureIntro || '')}</p>`
    + `<div class="an-steps" role="group" aria-label="${UI.stepsLabel}">${steps}</div>`
    + `<article class="an-level" id="${esc(lv.id)}" aria-live="polite">`
    + `<h2 class="an-level-h">${i + 1}. ${esc(displayName(lv))} <span class="an-muted" lang="en">${esc(lv.names.english)}</span> ${evBadge(lv.evidence)} ${contestedFlag(lv.contested)}</h2>`
    + `<figure class="an-fig an-fig-structure">${svg}<figcaption>${esc(schematic)}</figcaption></figure>`
    + namesBlock(lv)
    + `<dl class="an-facts an-facts-wide"><div><dt>${UI.whatItIs}</dt><dd>${esc(lv.whatItIs)}</dd></div>`
    + `<div><dt>${UI.whatItDoes}</dt><dd>${esc(lv.whatItDoes)}</dd></div>`
    + `<div><dt>${UI.growth} ${evBadge(lv.evidence)}</dt><dd>${esc(lv.growth)}</dd></div></dl>`
    + contestedBox(lv)
    + (parts.length ? `<h4>${UI.parts}</h4><ul class="an-parts">${parts.map((p) => `<li id="${esc(p.id)}" class="an-part"><p class="an-part-h"><b>${esc(p.label)}</b> <span class="an-muted" lang="en">${esc(p.names.english)}</span>${p.names.latin ? ` · <i lang="la">${esc(p.names.latin)}</i>${p.names.latinStatus === 'uncertain' ? ` ${flag(UI.latinUncertain, 'is-muted')}` : ''}` : ''}</p><p class="an-part-m">${esc(p.summary)}</p></li>`).join('')}</ul>` : '')
    + sourcesLine(lv.sources)
    + `<div class="an-step-nav"><button type="button" class="an-btn" data-step="-1" ${i === 0 ? 'disabled' : ''}>${UI.prevLevel}</button>`
    + `<button type="button" class="an-btn" data-step="1" ${i === levels.length - 1 ? 'disabled' : ''}>${UI.nextLevel}</button></div>`
    + '</article>';
}

/* ---------- Reference tab ---------- */

function sectionFor(rec) {
  if (rec.kind === 'muscle') return sectionHtml(rec, { badges: `${evBadge(rec.evidence)}${contestedFlag(rec.contested)}` });
  if (rec.kind === 'exercise') {
    const prim = (rec.primary || []).map((it) => displayName(state.model.get(typeof it === 'string' ? it : it.id))).join(', ');
    return sectionHtml(rec, { title: rec.name, sub: prim, badges: evBadge(rec.evidence) });
  }
  if (rec.kind === 'claim') return sectionHtml(rec, { title: rec.title, sub: '', badges: `${evBadge(rec.evidence)}${flag(UI.contested, 'is-contested')}` });
  const latinFlag = rec.names?.latinStatus === 'uncertain' ? flag('Latin ?', 'is-muted') : '';
  return sectionHtml(rec, { badges: latinFlag });
}

function renderReference() {
  const { model } = state;
  const panel = $('#an-panel-reference');
  const meta = model.meta;
  const legend = ['A', 'B', 'C'].map((k) => `<li>${evBadge(k)} <span>${esc(meta.evidenceLegend?.[k] || '')}</span></li>`).join('')
    + `<li>${flag(UI.contested, 'is-contested')} <span>${esc(meta.contestedLabel || '')}</span></li>`;
  const principles = (meta.principles || []).map((p) => `<li><b>${esc(p.term)}</b><span>${esc(p.text)}</span></li>`).join('');

  let h = `<div class="an-intro-block">${(meta.intro || []).map((p) => `<p class="an-intro">${esc(p)}</p>`).join('')}</div>`;
  h += `<div class="an-search" role="search"><label class="an-sr" for="an-q">${UI.searchLabel}</label>`
    + `<input id="an-q" class="an-q" type="search" inputmode="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${UI.searchPlaceholder}">`
    + `<button type="button" class="an-q-clear" id="an-q-clear" aria-label="${UI.clearSearch}" hidden>×</button></div>`
    + '<p class="an-search-status" id="an-search-status" role="status" aria-live="polite"></p>'
    + '<p class="an-empty" id="an-empty" hidden></p>';
  h += `<div class="an-card an-static" data-static="1"><h2 class="an-h2">${UI.legendTitle}</h2><ul class="an-legend">${legend}</ul>`
    + `<p class="an-muted">${esc(meta.namingNote || '')}</p></div>`;
  h += `<div class="an-card an-static" data-static="1"><h2 class="an-h2">${UI.principles}</h2><ul class="an-principles">${principles}</ul></div>`;

  for (const r of model.regions) {
    const muscles = model.musclesByRegion.get(r.id) || [];
    h += `<section class="an-group" data-group="region"><h2 class="an-h2 an-region-h" id="${esc(r.id)}" data-region-id="${esc(r.id)}">${esc(displayName(r))} <span class="an-muted" lang="en">${esc(r.names.english)}</span></h2>`
      + muscles.map(sectionFor).join('') + '</section>';
  }
  h += `<section class="an-group" data-group="exercises"><h2 class="an-h2" id="an-exercise-map">${UI.exerciseMap}</h2><p class="an-muted an-group-intro">${UI.exerciseMapIntro}</p>`
    + model.list('exercise').map(sectionFor).join('') + '</section>';
  h += `<section class="an-group" data-group="claims"><h2 class="an-h2" id="an-claims">${UI.claims}</h2>`
    + model.list('claim').map(sectionFor).join('') + '</section>';
  h += `<h2 class="an-h2 an-static" data-static="1" id="an-glossary">${UI.glossary}</h2>`;
  for (const kind of GLOSSARY_KINDS) {
    const recs = kind === 'organ' ? [...model.list('organ'), ...model.list('tissue')] : model.list(kind);
    if (!recs.length) continue;
    h += `<section class="an-group" data-group="${kind}"><h3 class="an-h3">${UI.glossaryGroups[kind]}</h3>${recs.map(sectionFor).join('')}</section>`;
  }
  const structRecs = [];
  for (const lv of model.levels) {
    structRecs.push(lv);
    for (const pid of lv.parts || []) { const p = model.get(pid); if (p) structRecs.push(p); }
  }
  h += `<section class="an-group" data-group="structure"><h3 class="an-h3">${UI.glossaryGroups.structure}</h3><ul class="an-items">`
    + structRecs.map((s) => `<li class="an-struct-row" data-id="${esc(s.id)}"><a class="an-item" href="#${esc(s.id)}"><span class="an-item-t">${esc(s.label || displayName(s))}</span><span class="an-item-s">${esc(s.names.english)} · ${UI.openInStructure}</span></a></li>`).join('')
    + '</ul></section>';
  h += `<div class="an-card an-static" data-static="1"><h2 class="an-h2">${UI.uncertainties}</h2><ul class="an-list">${(meta.uncertainties || []).map((u) => `<li>${esc(u)}</li>`).join('')}</ul></div>`;
  h += `<div class="an-card an-static" data-static="1"><h2 class="an-h2" id="an-references">${UI.references}</h2><ol class="an-refs">`
    + model.list('reference').map((r) => `<li class="an-ref" id="${esc(r.id)}"><span class="an-ref-type">${esc(UI.refTypes[r.type] || r.type)}</span> ${esc(r.citation)}`
      + `${r.url ? ` <span class="an-url">${esc(r.url)}</span>` : ''}${r.note ? ` <span class="an-muted">— ${esc(r.note)}</span>` : ''}</li>`).join('')
    + '</ol></div>';
  panel.innerHTML = h;
}

/* ---------- search ---------- */

function applySearch(q) {
  state.query = q;
  const panel = $('#an-panel-reference');
  const hits = searchIndex(state.index, q);
  const status = $('#an-search-status');
  const empty = $('#an-empty');
  $('#an-q-clear').hidden = !q;
  for (const id of state.autoExpanded) {
    const sec = document.getElementById(id);
    if (sec && !state.userExpanded.has(id)) setExpanded(sec, false);
  }
  state.autoExpanded.clear();

  if (!hits) {
    $$('.an-sec, .an-struct-row, .an-group, .an-static', panel).forEach((el) => { el.hidden = false; });
    status.textContent = '';
    empty.hidden = true;
    return;
  }
  const matchedRegions = new Set([...hits].filter((id) => state.model.get(id)?.kind === 'region'));
  let shown = 0;
  const toOpen = [];
  $$('.an-sec', panel).forEach((sec) => {
    const rec = state.model.get(sec.dataset.id);
    const direct = hits.has(sec.dataset.id);
    const viaRegion = rec?.kind === 'muscle' && matchedRegions.has(rec.region);
    sec.hidden = !(direct || viaRegion);
    if (!sec.hidden) shown += 1;
    if (direct) toOpen.push(sec);
  });
  $$('.an-struct-row', panel).forEach((row) => {
    row.hidden = !hits.has(row.dataset.id);
    if (!row.hidden) shown += 1;
  });
  $$('.an-group', panel).forEach((g) => {
    g.hidden = !g.querySelector('.an-sec:not([hidden]), .an-struct-row:not([hidden])');
  });
  $$('.an-static', panel).forEach((el) => { el.hidden = true; });
  if (toOpen.length <= AUTO_EXPAND_MAX) {
    toOpen.forEach((sec) => {
      if (!sec.classList.contains('is-open')) { setExpanded(sec, true); state.autoExpanded.add(sec.dataset.id); }
    });
  }
  empty.hidden = shown > 0;
  empty.textContent = shown ? '' : UI.notFound(q.trim());
  status.textContent = shown ? (toOpen.length > AUTO_EXPAND_MAX ? UI.foundMany(shown) : UI.found(shown)) : '';
}

/* ---------- tabs, deep links ---------- */

function setTab(tab, { focus = false } = {}) {
  state.tab = tab;
  for (const btn of $$('.an-tab')) {
    const on = btn.dataset.tab === tab;
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
    btn.tabIndex = on ? 0 : -1;
    if (on && focus) btn.focus();
  }
  for (const p of $$('.an-panel')) p.hidden = p.id !== `an-panel-${tab}`;
}

function flash(el) {
  el.classList.remove('is-flash');
  void el.offsetWidth;
  el.classList.add('is-flash');
}

function openTarget(id, { smooth = true } = {}) {
  const { model } = state;
  if (!model || !id) return false;
  const rec = model.get(id);
  if (!rec || rec.kind === 'meta') return false;
  const behavior = smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto';
  if (rec.kind === 'structure-level' || rec.kind === 'structure-part') {
    setTab('structure');
    state.level = rec.kind === 'structure-level' ? rec.id : rec.parent;
    renderStructure();
    const el = document.getElementById(id);
    if (el) { el.scrollIntoView({ behavior, block: 'start' }); flash(el); }
    return true;
  }
  setTab('reference');
  let el = document.getElementById(id);
  if (el && el.closest('[hidden]') && state.query) {
    const input = $('#an-q');
    if (input) input.value = '';
    applySearch('');
    el = document.getElementById(id);
  }
  if (!el) return false;
  if (el.classList.contains('an-sec')) {
    setExpanded(el, true);
    state.userExpanded.add(id);
  }
  el.scrollIntoView({ behavior, block: 'start' });
  flash(el);
  const btn = $('.an-sec-btn', el);
  if (btn) btn.focus({ preventScroll: true });
  return true;
}

function hashId() {
  try { return decodeURIComponent(location.hash.slice(1)); } catch { return ''; }
}

/* ---------- events ---------- */

function bindEvents() {
  $('.an-tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('.an-tab');
    if (btn) setTab(btn.dataset.tab);
  });
  $('.an-tabs').addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const tabs = $$('.an-tab');
    const cur = tabs.findIndex((t) => t.dataset.tab === state.tab);
    let next = cur;
    if (e.key === 'ArrowRight') next = (cur + 1) % tabs.length;
    if (e.key === 'ArrowLeft') next = (cur - 1 + tabs.length) % tabs.length;
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = tabs.length - 1;
    e.preventDefault();
    setTab(tabs[next].dataset.tab, { focus: true });
  });

  $('#an-panel-layers').addEventListener('click', (e) => {
    const r = e.target.closest('[data-region]');
    if (r) { state.region = r.dataset.region; renderLayers(); return; }
    const l = e.target.closest('[data-layer]');
    if (l) { state.layer = l.dataset.layer; renderLayers(); return; }
    const m = e.target.closest('[data-mode]');
    if (m) { state.mode = m.dataset.mode; renderLayers(); }
  });

  $('#an-panel-structure').addEventListener('click', (e) => {
    const s = e.target.closest('[data-level]');
    const step = e.target.closest('[data-step]');
    if (!s && !step) return;
    const levels = state.model.levels;
    if (s) state.level = s.dataset.level;
    else {
      const i = levels.findIndex((l) => l.id === state.level) + Number(step.dataset.step);
      state.level = levels[Math.min(levels.length - 1, Math.max(0, i))].id;
    }
    const focusSel = s ? `[data-level="${state.level}"]` : `[data-step="${step.dataset.step}"]`;
    renderStructure();
    const f = $(focusSel, $('#an-panel-structure'));
    if (f && !f.disabled) f.focus({ preventScroll: true });
  });

  const ref = $('#an-panel-reference');
  ref.addEventListener('click', (e) => {
    const btn = e.target.closest('.an-sec-btn');
    if (btn) {
      const sec = btn.closest('.an-sec');
      const open = btn.getAttribute('aria-expanded') !== 'true';
      setExpanded(sec, open);
      if (open) state.userExpanded.add(sec.dataset.id); else state.userExpanded.delete(sec.dataset.id);
      state.autoExpanded.delete(sec.dataset.id);
      return;
    }
    if (e.target.closest('#an-q-clear')) {
      const input = $('#an-q');
      input.value = '';
      applySearch('');
      input.focus();
    }
  });
  let t = 0;
  ref.addEventListener('input', (e) => {
    if (e.target.id !== 'an-q') return;
    clearTimeout(t);
    const v = e.target.value;
    t = setTimeout(() => applySearch(v), 120);
  });
  ref.addEventListener('keydown', (e) => {
    if (e.target.id === 'an-q' && e.key === 'Enter') { clearTimeout(t); applySearch(e.target.value); e.target.blur(); }
  });

  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || a.classList.contains('an-skip') || !state.model) return;
    const id = decodeURIComponent(a.getAttribute('href').slice(1));
    if (!state.model.get(id)) return;
    e.preventDefault();
    if (hashId() === id) openTarget(id);
    else location.hash = id;
  });
  window.addEventListener('hashchange', () => openTarget(hashId()));
  $('#an-retry').addEventListener('click', () => load());
}

/* ---------- boot ---------- */

function showError(err) {
  $('#an-status').hidden = true;
  $$('.an-panel').forEach((p) => { p.hidden = true; });
  $('#an-error-detail').textContent = err && err.detail ? err.detail : String(err && err.message || err || '');
  $('#an-error').hidden = false;
  document.documentElement.dataset.anatomyReady = 'error';
}

async function load() {
  const seq = ++state.loadSeq;
  $('#an-error').hidden = true;
  const status = $('#an-status');
  status.hidden = false;
  status.textContent = UI.loading;
  document.documentElement.dataset.anatomyReady = 'loading';
  try {
    const model = await loadAnatomyData();
    if (seq !== state.loadSeq) return;
    state.model = model;
    state.index = buildSearchIndex(model);
    state.region = state.region && model.get(state.region) ? state.region : model.regions[0]?.id;
    const meta = model.meta;
    if (meta.title) { $('#an-title').textContent = meta.title; document.title = `${meta.title} · แคลโน้ต`; }
    if (meta.subtitle) $('#an-subtitle').textContent = meta.subtitle;
    if (meta.disclaimer) $('#an-disclaimer').textContent = meta.disclaimer;
    if (meta.namingNote) $('#an-naming-note').textContent = meta.namingNote;
    renderLayers();
    renderStructure();
    renderReference();
    status.hidden = true;
    setTab(state.tab);
    document.documentElement.dataset.anatomyReady = '1';
    const id = hashId();
    if (id) requestAnimationFrame(() => openTarget(id, { smooth: false }));
  } catch (err) {
    if (seq !== state.loadSeq) return;
    showError(err);
  }
}

bindEvents();
load();
