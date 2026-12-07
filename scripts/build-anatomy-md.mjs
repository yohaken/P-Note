#!/usr/bin/env node
/**
 * Generate the human-readable reference ANATOMY.md from frontend/data/anatomy/*.json (the single source).
 *   node scripts/build-anatomy-md.mjs [outPath]
 * Default out: .tmp-artifacts/anatomy-plan/ANATOMY.md
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildModel, displayName, shortCite, layerMembers } from '../frontend/js/anatomy-data.js';
import { validate } from './validate-anatomy-data.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'frontend/data/anatomy');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, '.tmp-artifacts/anatomy-plan/ANATOMY.md'));

const { errors, stats } = validate(DATA);
if (errors.length) {
  console.error(`anatomy data invalid (${errors.length} errors); run scripts/validate-anatomy-data.mjs`);
  process.exit(1);
}
const files = JSON.parse(fs.readFileSync(path.join(DATA, 'manifest.json'), 'utf8')).files;
const model = buildModel(files.map((file) => ({ file, doc: JSON.parse(fs.readFileSync(path.join(DATA, file), 'utf8')) })));
const meta = model.meta;

const L = [];
const p = (s = '') => L.push(s);
const cites = (ids) => (ids && ids.length ? ` — อ้างอิง: ${ids.map((id) => shortCite(model.get(id))).join('; ')}` : '');
const ev = (k) => (k ? ` [${k}]` : '');
const latinOf = (n) => (n.latin ? `*${n.latin}*${n.latinStatus === 'uncertain' ? ' (Latin uncertain)' : ''}` : '(Latin omitted)');
const heading = (rec) => {
  const n = rec.names;
  return n.thai ? `${n.thai} (${n.english})` : n.english;
};
const nameLine = (n) => {
  const bits = [`Latin: ${latinOf(n)}`, `English: ${n.english}`, `ไทย: ${n.thai || '— (ไม่มีศัพท์ไทยที่แน่ใจ)'}`];
  if ((n.aliases || []).length) bits.push(`ชื่ออื่น: ${n.aliases.join(', ')}`);
  if ((n.abbreviations || []).length) bits.push(`ตัวย่อ: ${n.abbreviations.join(', ')}`);
  return bits.join(' · ');
};
const partLine = (h) => {
  const bits = [`**${h.english}**${h.latin ? ` (*${h.latin}*${h.latinStatus === 'uncertain' ? ', Latin uncertain' : ''})` : ''}`];
  if (h.origin) bits.push(`จุดเกาะต้น: ${h.origin}`);
  if (h.insertion) bits.push(`จุดเกาะปลาย: ${h.insertion}`);
  if (h.layer) bits.push(`ชั้น: ${displayName(model.get(h.layer))}`);
  if (h.note) bits.push(h.note);
  return `  - ${bits.join(' — ')}`;
};

p(`# ${meta.title}`);
p();
p(`> ${meta.subtitle}`);
p();
p('> ไฟล์นี้สร้างอัตโนมัติจาก `frontend/data/anatomy/*.json` ด้วย `node scripts/build-anatomy-md.mjs` ถ้าจะแก้เนื้อหา ให้แก้ที่ JSON แล้วสร้างไฟล์นี้ใหม่');
p();
for (const para of meta.intro || []) { p(para); p(); }
p(`**การตั้งชื่อ:** ${meta.namingNote}`);
p();
p(`**ข้อจำกัด:** ${meta.disclaimer}`);
p();
p('## ระดับหลักฐาน (evidence)');
p();
for (const k of ['A', 'B', 'C']) p(`- **${k}** — ${meta.evidenceLegend[k]}`);
p(`- **${meta.contestedLabel}** — ยังมีข้อโต้แย้งในงานวิจัย ดูหัวข้อ "ข้อกล่าวอ้างที่ยังถกเถียง"`);
p();
p('## หลักการพื้นฐาน');
p();
for (const pr of meta.principles || []) p(`- **${pr.term}** — ${pr.text}`);
p();

p('## ชั้นเนื้อเยื่อ (layers) จากผิวลงไปชั้นลึก');
p();
for (const l of model.layers) p(`${l.order}. **${heading(l)}** — ${latinOf(l.names)} — ${l.summary}`);
p();
for (const r of model.regions) {
  p(`### ${heading(r)}: ลำดับชั้น`);
  p();
  if (r.stackNote) { p(r.stackNote); p(); }
  for (const lid of r.stack) {
    const members = layerMembers(model, r.id, lid);
    const names = members.map(({ rec, status, parts }) => `${displayName(rec)}${parts.length ? ` (เฉพาะ ${parts.join(', ')})` : status !== 'certain' ? ` (${status === 'partial' ? 'บางส่วน' : 'ไม่แน่ใจ'})` : ''}`);
    p(`- ${displayName(model.get(lid))}: ${names.length ? names.join(', ') : '—'}`);
  }
  p();
}

p('## ตำรารายมัด (by region → muscle)');
p();
for (const r of model.regions) {
  p(`### ${heading(r)}`);
  p();
  for (const m of model.musclesByRegion.get(r.id) || []) {
    p(`#### ${heading(m)}${m.contested ? ' — ⚑ contested' : ''}${ev(m.evidence)}`);
    p();
    p(`- ${nameLine(m.names)}`);
    p(`- id / anchor: \`anatomy.html#${m.id}\``);
    p(`- ชั้น: ${displayName(model.get(m.layer))}${m.layerStatus !== 'certain' ? ` (${m.layerStatus})` : ''}${m.layerNote ? ` — ${m.layerNote}` : ''}`);
    p(`- จุดเกาะต้น (origin): ${m.origin}`);
    p(`- จุดเกาะปลาย (insertion): ${m.insertion}`);
    if ((m.heads || []).length) { p('- หัว / ส่วน (heads):'); m.heads.forEach((h) => p(partLine(h))); }
    if ((m.members || []).length) { p('- กล้ามในกลุ่ม (members):'); m.members.forEach((h) => p(partLine(h))); }
    if (m.innervation) p(`- เส้นประสาท (innervation): ${m.innervation}`);
    p(`- หน้าที่ (function): ${m.function}`);
    if ((m.jointActions || []).length) {
      p('- การทำงานที่ข้อต่อ:');
      m.jointActions.forEach((j) => p(`  - ${j.joint ? displayName(model.get(j.joint)) : j.label}: ${j.action}`));
    }
    if ((m.exercises || []).length) {
      p('- ท่าฝึก มุม การจับ และเหตุผล:');
      m.exercises.forEach((x) => p(`  - **${x.name}**${ev(x.evidence)}${x.contested ? ' ⚑' : ''}${x.angleGrip ? ` — ${x.angleGrip}` : ''} — ทำไม: ${x.why}${cites(x.sources)}`));
    }
    if (m.contested) p(`- ⚑ ${meta.contestedLabel}: ${m.contestedNote}`);
    if ((m.claimIds || []).length) p(`- ข้อถกเถียงที่เกี่ยวข้อง: ${m.claimIds.map((c) => model.get(c).title).join(', ')}`);
    if ((m.mistakes || []).length) { p('- ข้อผิดพลาดที่พบบ่อย:'); m.mistakes.forEach((t) => p(`  - ${t}`)); }
    if ((m.notes || []).length) { p('- หมายเหตุ:'); m.notes.forEach((t) => p(`  - ${t}`)); }
    if ((m.sources || []).length) p(`- อ้างอิง: ${m.sources.map((s) => shortCite(model.get(s))).join('; ')}`);
    p();
  }
}

p('## แผนที่ท่าฝึก → กล้ามเนื้อ (primary / secondary)');
p();
p('| ท่า | กล้ามหลัก | กล้ามช่วย | การเน้น | หลักฐาน |');
p('|---|---|---|---|---|');
const muscleRef = (it) => {
  const id = typeof it === 'string' ? it : it.id;
  const part = typeof it === 'object' && it.part ? ` (${it.part})` : '';
  return `${displayName(model.get(id))}${part}`;
};
const cell = (s) => String(s || '—').replace(/\|/g, '/');
for (const x of model.list('exercise')) {
  p(`| ${cell(x.name)} | ${cell((x.primary || []).map(muscleRef).join(', '))} | ${cell((x.secondary || []).map(muscleRef).join(', '))} | ${cell(x.bias)} | ${x.evidence || '—'} |`);
}
p();

p('## ข้อกล่าวอ้างที่ยังถกเถียง (contested claims)');
p();
for (const c of model.list('claim')) {
  p(`### ${c.title} [${c.evidence}] · ความมั่นใจ ${c.confidence}`);
  p();
  p(`- คำกล่าวอ้าง: ${c.claim}`);
  p(`- หลักฐานว่าอย่างไร: ${c.evidenceSays}${cites(c.sources)}`);
  if ((c.relatedIds || []).length) p(`- เกี่ยวข้อง: ${c.relatedIds.map((id) => displayName(model.get(id))).join(', ')}`);
  p();
}

p('## โครงสร้างภายในกล้าม (กล้ามทั้งมัด → ซาร์โคเมียร์)');
p();
for (const lv of model.levels) {
  p(`### ${lv.order}. ${lv.label} — ${lv.names.english}${ev(lv.evidence)}${lv.contested ? ' ⚑' : ''}`);
  p();
  p(`- ${nameLine(lv.names)}`);
  p(`- คืออะไร: ${lv.whatItIs}`);
  p(`- ทำหน้าที่อะไร: ${lv.whatItDoes}`);
  p(`- เกี่ยวกับการโต: ${lv.growth}${cites(lv.sources)}`);
  if (lv.contested) p(`- ⚑ ${lv.contestedNote}`);
  for (const pid of lv.parts || []) {
    const part = model.get(pid);
    p(`  - **${part.label}** (${part.names.english}${part.names.latin ? `, *${part.names.latin}*` : ''}): ${part.summary}`);
  }
  p();
}

p('## อภิธานศัพท์: พังผืด กระดูก ข้อต่อ อวัยวะ');
p();
for (const [kind, title] of [['fascia', 'พังผืดและปลอกหุ้ม'], ['bone', 'กระดูก'], ['joint', 'ข้อต่อ'], ['organ', 'อวัยวะ'], ['tissue', 'เนื้อเยื่อ']]) {
  const recs = model.list(kind);
  if (!recs.length) continue;
  p(`### ${title}`);
  p();
  for (const s of recs) p(`- **${heading(s)}** — ${latinOf(s.names)} — ${s.summary}`);
  p();
}

p('## สิ่งที่ยังไม่แน่ใจ');
p();
for (const u of meta.uncertainties || []) p(`- ${u}`);
p();

p('## เอกสารอ้างอิง');
p();
p('ไม่ใส่เลขเล่มหรือเลขหน้า เพราะยืนยันไม่ได้ทุกรายการ');
p();
for (const r of model.list('reference')) p(`- [${r.type}] ${r.citation}${r.url ? ` (${r.url})` : ''}${r.note ? ` — ${r.note}` : ''}`);
p();

p('## DATA');
p();
p('- ที่มาของข้อมูล: `frontend/data/anatomy/` (manifest + JSON แยกไฟล์) schema อยู่ใน `frontend/data/anatomy/README.md`');
p('- เพิ่มหรือแก้โครงสร้าง: แก้ JSON อย่างเดียว แล้วรัน `node scripts/validate-anatomy-data.mjs` และ `node scripts/build-anatomy-md.mjs`');
p(`- จำนวน: ${stats.entries} entries ใน ${stats.files} ไฟล์ · โครงสร้าง ${stats.structures} รายการ`);
p(`- ชื่อละติน: ยืนยันแล้ว ${stats.latin.confirmed} (TA2 ${stats.latin.confirmedTA2}) · ไม่แน่ใจ ${stats.latin.uncertain} · ไม่ระบุ ${stats.latin.omitted}`);
p(`- ชื่อไทย: ใช้ศัพท์ที่แน่ใจ ${stats.thai.established} · ไม่ใส่เพราะไม่แน่ใจ ${stats.thai.omitted}`);
p(`- หัว/สมาชิกของกล้าม: ${stats.headsAndMembers.total} รายการ (Latin ยืนยัน ${stats.headsAndMembers.latinConfirmed} · ไม่แน่ใจ ${stats.headsAndMembers.latinUncertain} · ไม่ระบุ ${stats.headsAndMembers.latinOmitted})`);
p();

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, `${L.join('\n')}\n`);
console.log(`wrote ${path.relative(ROOT, OUT)} (${L.length} lines)`);
