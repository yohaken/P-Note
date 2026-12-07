#!/usr/bin/env node
/**
 * One-shot seed writer for Build 394 chem data. Run: node scripts/gen-chem-seed-394.mjs
 * Output: frontend/data/chem/{manifest.json,entries/*.json,edges/edges.json,categories.json,README.md,schema.example.json}
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'frontend/data/chem');
const ENT = path.join(OUT, 'entries');
const EDGES = path.join(OUT, 'edges');

fs.mkdirSync(ENT, { recursive: true });
fs.mkdirSync(EDGES, { recursive: true });

const RANGE_NOTE = 'ค่าช่วงอ้างอิงขึ้นกับวิธีตรวจและห้องแล็บ — ต้องอ้างอิงห้องแล็บ/ตำรา ห้ามใส่ตัวเลขปลอม';
const ID_NOTE = 'identifiers ทั้งหมด null + verified:false — ไม่ยืนยัน / ต้องตรวจสอบกับฐานข้อมูลจริง และห้ามใส่ตัวเลขปลอม';
const NO_ANAT = (slug) => `หน้า anatomy ยังไม่มี entry สำหรับ Latin id "${slug}" — ละลิงก์ไว้จนกว่าจะมีข้อมูล`;

function blankIds() {
  return { pubchemCid: null, uniprot: null, hgnc: null, chebi: null, casRn: null, verified: false };
}

function analyte(en, th = null, unitHint = null) {
  return { analyteEn: en, analyteTh: th, unitHint, referenceRange: null, rangeNote: RANGE_NOTE };
}

function entry(partial) {
  const e = {
    id: partial.id,
    schemaVersion: 1,
    category: partial.category,
    subcategory: partial.subcategory ?? null,
    secondary: !!partial.secondary,
    names: {
      th: null, en: '', latin: null, iupac: null, inn: null,
      aliases: [], aliasesTh: [], aliasesLatin: [],
      ...(partial.names || {}),
    },
    identifiers: blankIds(),
    source: partial.source ?? null,
    mechanism: partial.mechanism ?? null,
    regulation: partial.regulation ?? null,
    labAnalytes: partial.labAnalytes || [],
    muscleFatRelevance: partial.muscleFatRelevance ?? null,
    healthRisks: partial.healthRisks ?? {
      risksTh: [], contraindicationsTh: [], monitoringConceptsTh: [], notMedicalAdvice: true,
    },
    evidence: partial.evidence || { level: 'textbook-consensus', note: null },
    relationships: [],
    anatomyLinks: partial.anatomyLinks || [],
    sources: partial.sources || [
      { type: 'textbook', titleOrOrg: 'Williams Textbook of Endocrinology', note: 'กลไก/ชื่อสารทั่วไป' },
      { type: 'textbook', titleOrOrg: 'Guyton & Hall Textbook of Medical Physiology', note: 'สรีรวิทยาพื้นฐาน' },
    ],
    notes: partial.notes || ID_NOTE,
    verified: false,
    lastReviewed: '2026-12-07',
    ...(partial.legalMedicalCaveat ? { legalMedicalCaveat: partial.legalMedicalCaveat } : {}),
    ...(partial.className ? { className: partial.className } : {}),
  };
  if (partial.pharmacology) {
    e.pharmacology = partial.pharmacology;
  }
  return e;
}

const ANAT = {
  thyroid: { anatomyId: 'glandula-thyroidea', role: 'origin', labelTh: 'ต่อมไทรอยด์' },
  liver: { anatomyId: 'hepar', role: 'metabolism', labelTh: 'ตับ (เมแทบอลิซึม/สังเคราะห์บางโปรตีน)' },
  fat: { anatomyId: 'visceral-adipose-tissue', role: 'origin', labelTh: 'เนื้อเยื่อไขมันในช่องท้อง' },
  stomach: { anatomyId: 'gaster', role: 'origin', labelTh: 'กระเพาะอาหาร' },
  heart: { anatomyId: 'cor', role: 'target', labelTh: 'หัวใจ (เป้าหมายที่เกี่ยวข้อง)' },
  kidney: { anatomyId: 'ren', role: 'related', labelTh: 'ไต' },
};

/** @type {ReturnType<entry>[]} */
const entries = [];

function add(p) { entries.push(entry(p)); }

/* ───────── A. Hormones ───────── */

add({
  id: 'testosterone', category: 'hormone', subcategory: 'androgen',
  names: { th: 'เทสโทสเตอโรน', en: 'Testosterone', latin: 'Testosteronum', inn: 'testosterone', aliases: ['T', 'total T', 'free T'], aliasesTh: ['ฮอร์โมนเพศชาย'] },
  source: {
    kind: 'endocrine',
    organsTh: ['อัณฑะ (เซลล์ Leydig)', 'ต่อมหมวกไต (ส่วนน้อย)'],
    organsEn: ['Testis (Leydig cells)', 'Adrenal cortex (minor)'],
    anatomyIds: [],
    note: NO_ANAT('testis'),
  },
  mechanism: {
    receptors: [{ nameEn: 'Androgen receptor', internalRef: 'androgen-receptor', note: 'nuclear receptor' }],
    enzymes: [
      { nameEn: 'Aromatase', gene: 'CYP19A1', note: 'แปลงเป็น estradiol' },
      { nameEn: '5-alpha reductase', gene: 'SRD5A1/SRD5A2', note: 'แปลงเป็น DHT' },
    ],
    pathways: ['HPG axis', 'AR transcriptional signaling'],
    summaryTh: 'ออกฤทธิ์ผ่านตัวรับแอนโดรเจน (AR); แปลงเป็น estradiol ผ่าน aromatase และเป็น DHT ผ่าน 5α-reductase',
  },
  regulation: {
    stimulatedBy: [{ what: 'LH (luteinizing hormone)', type: 'physiological', internalRef: 'lh' }],
    inhibitedBy: [
      { what: 'negative feedback จาก testosterone/estradiol ที่ hypothalamus–pituitary', type: 'physiological', internalRef: 'hpg-axis' },
      { what: 'exogenous androgens กด GnRH/LH (HPG suppression)', type: 'pharmacological', note: 'เชิงกลไกเท่านั้น — ไม่มีขนาดยา' },
    ],
  },
  labAnalytes: [
    analyte('Total testosterone', 'เทสโทสเตอโรนรวม', 'ng/dL หรือ nmol/L'),
    analyte('Free testosterone', 'เทสโทสเตอโรนอิสระ'),
    analyte('SHBG'), analyte('Estradiol (E2)', 'เอสตราไดออล'),
    analyte('Hematocrit (HCT)'), analyte('PSA'),
  ],
  muscleFatRelevance: 'ส่งเสริมการสังเคราะห์โปรตีนกล้ามเนื้อและมวลกล้ามเนื้อผ่าน AR; มีผลต่อการกระจายไขมัน',
  healthRisks: {
    risksTh: ['ภาวะเม็ดเลือดแดงข้น (erythrocytosis / HCT สูง)', 'ไขมันในเลือดผิดปกติ', 'กด HPG → ผลต่อภาวะเจริญพันธุ์', 'ประเด็นต่อมลูกหมากและหัวใจ-หลอดเลือด (ตามตำรา)'],
    contraindicationsTh: ['ต้องตรวจสอบตามตำรา/แนวทาง Endocrine Society'],
    monitoringConceptsTh: ['แนวคิดการเฝ้าติดตาม: HCT, estradiol, lipids, PSA — เป็นแนวคิด ไม่ใช่วิธีทำ'],
    notMedicalAdvice: true,
  },
  evidence: { level: 'textbook-consensus', note: 'กลไก textbook; ประเด็น clinical บางส่วนอิง guideline/observational' },
  anatomyLinks: [{ anatomyId: null, role: 'origin', labelTh: 'อัณฑะ (ต้นกำเนิด)', note: NO_ANAT('testis') }],
  sources: [
    { type: 'textbook', titleOrOrg: 'Williams Textbook of Endocrinology', note: 'HPG / androgen' },
    { type: 'guideline', titleOrOrg: 'Endocrine Society', note: 'แนวคิดความเสี่ยง/การเฝ้าติดตาม' },
  ],
});

add({
  id: 'dihydrotestosterone', category: 'hormone', subcategory: 'androgen',
  names: { th: 'ไดไฮโดรเทสโทสเตอโรน', en: 'Dihydrotestosterone', aliases: ['DHT', '5α-dihydrotestosterone'], aliasesTh: ['ดีเอชที'] },
  source: { kind: 'synthesized-in-cell', organsTh: ['เนื้อเยื่อเป้าหมายที่มี 5α-reductase'], organsEn: ['Peripheral tissues with 5α-reductase'], anatomyIds: [], note: 'เกิดจากการแปลง testosterone โดย 5α-reductase' },
  mechanism: {
    receptors: [{ nameEn: 'Androgen receptor', internalRef: 'androgen-receptor', note: 'จับ AR ได้แรงกว่า testosterone ในหลายบริบท' }],
    enzymes: [{ nameEn: '5-alpha reductase', gene: 'SRD5A1/SRD5A2', note: 'สร้าง DHT จาก testosterone' }],
    pathways: ['androgen signaling in skin/prostate/hair follicle'],
    summaryTh: 'แอนโดรเจนแรงที่เกิดจาก testosterone; สำคัญในต่อมลูกหมาก ผิวหนัง และรูขุมขน',
  },
  regulation: {
    stimulatedBy: [{ what: 'substrate testosterone + 5α-reductase activity', type: 'physiological', internalRef: 'testosterone' }],
    inhibitedBy: [{ what: '5α-reductase inhibitors (เชิงกลไกคลาส)', type: 'pharmacological', internalRef: '5ari', note: 'ไม่มีขนาดยา' }],
  },
  labAnalytes: [analyte('Dihydrotestosterone (DHT)')],
  muscleFatRelevance: 'มีบทบาทแอนโดรเจนในเนื้อเยื่อเฉพาะ; ผลต่อกล้ามเนื้อโครงร่างโดยตรงน้อยกว่า testosterone ในภาพรวมตำรา',
  healthRisks: {
    risksTh: ['เกี่ยวข้องกับ androgenetic alopecia และ hyperplasia ของต่อมลูกหมากในบริบททางคลินิก'],
    contraindicationsTh: [],
    monitoringConceptsTh: ['แนวคิด: ประเมินอาการผมร่วง/ต่อมลูกหมากร่วมกับแพทย์เมื่อเกี่ยวข้อง'],
    notMedicalAdvice: true,
  },
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'dhea', category: 'hormone', subcategory: 'androgen',
  names: { th: null, en: 'Dehydroepiandrosterone', aliases: ['DHEA', 'DHEA-S'], aliasesTh: [] },
  source: { kind: 'endocrine', organsTh: ['ต่อมหมวกไต'], organsEn: ['Adrenal cortex'], anatomyIds: [], note: NO_ANAT('glandula-suprarenalis') },
  mechanism: {
    receptors: [], enzymes: [], pathways: ['adrenal androgen precursor'],
    summaryTh: 'แอนโดรเจนพรีเคอร์เซอร์จากต่อมหมวกไต; DHEA-S เป็นรูป sulfate ที่วัดในแล็บบ่อย',
  },
  labAnalytes: [analyte('DHEA-S'), analyte('DHEA')],
  muscleFatRelevance: 'เป็นพรีเคอร์เซอร์; ไม่ใช่แอนโดรเจนหลักของการสร้างกล้ามเนื้อในผู้ใหญ่ชาย',
  evidence: { level: 'textbook-consensus', note: null },
  anatomyLinks: [{ anatomyId: null, role: 'origin', labelTh: 'ต่อมหมวกไต', note: NO_ANAT('glandula-suprarenalis') }],
});

add({
  id: 'androstenedione', category: 'hormone', subcategory: 'androgen', secondary: true,
  names: { th: 'แอนโดรสตีนไดโอน', en: 'Androstenedione', aliases: ['A4'] },
  source: { kind: 'endocrine', organsTh: ['อัณฑะ', 'ต่อมหมวกไต'], organsEn: ['Testis', 'Adrenal'], anatomyIds: [], note: NO_ANAT('testis') },
  mechanism: { receptors: [], enzymes: [], pathways: ['steroidogenic intermediate'], summaryTh: 'สารตัวกลางในเส้นทางสเตียรอยด์ แปลงต่อไปเป็น testosterone หรือ estrone ได้' },
  labAnalytes: [analyte('Androstenedione')],
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'shbg', category: 'hormone', subcategory: 'androgen',
  names: { th: 'โปรตีนจับฮอร์โมนเพศ', en: 'Sex hormone-binding globulin', aliases: ['SHBG'] },
  source: { kind: 'tissue', organsTh: ['ตับ'], organsEn: ['Liver'], anatomyIds: ['hepar'], note: 'สังเคราะห์หลักที่ตับ' },
  mechanism: {
    receptors: [], enzymes: [], pathways: ['steroid transport / free hormone hypothesis'],
    summaryTh: 'โปรตีนพาหะจับ testosterone และ estradiol ในเลือด ลดสัดส่วนฮอร์โมนอิสระ',
  },
  labAnalytes: [analyte('SHBG'), analyte('Free testosterone', 'เทสโทสเตอโรนอิสระ')],
  muscleFatRelevance: 'ระดับ SHBG สูงลด free T; เกี่ยวการตีความแล็บแอนโดรเจน',
  evidence: { level: 'textbook-consensus', note: null },
  anatomyLinks: [ANAT.liver],
});

add({
  id: 'androgen-receptor', category: 'hormone', subcategory: 'androgen',
  names: { th: 'ตัวรับแอนโดรเจน', en: 'Androgen receptor', aliases: ['AR', 'NR3C4'], aliasesTh: [] },
  source: { kind: 'synthesized-in-cell', organsTh: ['เนื้อเยื่อเป้าหมายหลายชนิด'], organsEn: ['Multiple target tissues'], anatomyIds: [], note: 'โปรตีนตัวรับนิวเคลียร์' },
  mechanism: {
    receptors: [{ nameEn: 'Androgen receptor', internalRef: 'androgen-receptor', note: 'ligand-activated transcription factor' }],
    enzymes: [], pathways: ['genomic androgen signaling', 'บาง non-genomic'],
    summaryTh: 'ตัวรับนิวเคลียร์ที่ testosterone/DHT จับแล้วควบคุมการถอดรหัสยีน',
  },
  muscleFatRelevance: 'เป็นจุดออกฤทธิ์หลักของแอนโดรเจนต่อกล้ามเนื้อโครงร่าง',
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'estradiol', category: 'hormone', subcategory: 'estrogen',
  names: { th: 'เอสตราไดออล', en: 'Estradiol', aliases: ['E2', '17β-estradiol'], aliasesTh: [] },
  source: {
    kind: 'endocrine',
    organsTh: ['อัณฑะ (aromatization)', 'เนื้อเยื่อไขมัน', 'รังไข่ (ในเพศหญิง)'],
    organsEn: ['Testis (aromatization)', 'Adipose tissue', 'Ovary'],
    anatomyIds: [],
    note: 'ในผู้ชายเกิดหลักจากการแปลง androgen ผ่าน aromatase',
  },
  mechanism: {
    receptors: [{ nameEn: 'Estrogen receptor (ERα/ERβ)', internalRef: 'estrogen-receptor', note: null }],
    enzymes: [{ nameEn: 'Aromatase', gene: 'CYP19A1', note: 'สร้าง E2 จาก androgen' }],
    pathways: ['HPG feedback', 'bone / metabolic estrogen signaling'],
    summaryTh: 'เอสโตรเจนหลักในผู้ใหญ่; ในผู้ชายมาจากการ aromatase ของ androgen',
  },
  regulation: {
    stimulatedBy: [{ what: 'substrate androgen + aromatase', type: 'physiological', internalRef: 'testosterone' }],
    inhibitedBy: [{ what: 'aromatase inhibitors (เชิงกลไกคลาส)', type: 'pharmacological', internalRef: 'aromatase-inhibitors', note: 'ไม่มีขนาดยา' }],
  },
  labAnalytes: [analyte('Estradiol (E2)', 'เอสตราไดออล')],
  muscleFatRelevance: 'เกี่ยวสมดุลกระดูก ไขมัน และ feedback ของแกน HPG; ไม่ใช่ "ยาสร้างกล้าม"',
  healthRisks: {
    risksTh: ['ระดับผิดปกติอาจสัมพันธ์กับอาการ gynecomastia หรือปัญหาเมแทบอลิก (บริบททางคลินิก)'],
    contraindicationsTh: [],
    monitoringConceptsTh: ['แนวคิด: ติดตาม estradiol เมื่อเกี่ยวข้องกับการใช้แอนโดรเจนภายนอก — ภายใต้แพทย์'],
    notMedicalAdvice: true,
  },
  evidence: { level: 'textbook-consensus', note: null },
  anatomyLinks: [{ anatomyId: 'visceral-adipose-tissue', role: 'metabolism', labelTh: 'เนื้อเยื่อไขมัน (แหล่ง aromatase บางส่วน)' }],
});

add({
  id: 'estrone', category: 'hormone', subcategory: 'estrogen', secondary: true,
  names: { th: 'เอสโตรน', en: 'Estrone', aliases: ['E1'] },
  source: { kind: 'tissue', organsTh: ['เนื้อเยื่อไขมัน / การแปลงสเตียรอยด์'], organsEn: ['Adipose / peripheral conversion'], anatomyIds: ['visceral-adipose-tissue'], note: null },
  mechanism: { receptors: [{ nameEn: 'Estrogen receptor', internalRef: 'estrogen-receptor', note: null }], enzymes: [], pathways: ['estrogen pool'], summaryTh: 'เอสโตรเจนที่อ่อนกว่า E2; สัดส่วนสำคัญในบางภาวะเมแทบอลิก' },
  labAnalytes: [analyte('Estrone (E1)')],
  evidence: { level: 'textbook-consensus', note: null },
  anatomyLinks: [ANAT.fat],
});

add({
  id: 'estrogen-receptor', category: 'hormone', subcategory: 'estrogen',
  names: { th: 'ตัวรับเอสโตรเจน', en: 'Estrogen receptor', aliases: ['ERα', 'ERβ', 'ESR1', 'ESR2'] },
  source: { kind: 'synthesized-in-cell', organsTh: ['เนื้อเยื่อเป้าหมาย'], organsEn: ['Target tissues'], anatomyIds: [], note: null },
  mechanism: {
    receptors: [{ nameEn: 'ERα/ERβ', internalRef: 'estrogen-receptor', note: 'nuclear receptors' }],
    enzymes: [], pathways: ['estrogen genomic signaling'],
    summaryTh: 'ตัวรับนิวเคลียร์ของเอสโตรเจน (ERα และ ERβ) ควบคุมการถอดรหัสยีน',
  },
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'growth-hormone', category: 'hormone', subcategory: 'gh-igf',
  names: { th: 'โกรทฮอร์โมน', en: 'Growth hormone', aliases: ['GH', 'hGH', 'somatotropin', 'STH'], aliasesTh: [] },
  source: { kind: 'endocrine', organsTh: ['ต่อมใต้สมองส่วนหน้า'], organsEn: ['Anterior pituitary'], anatomyIds: [], note: NO_ANAT('hypophysis') },
  mechanism: {
    receptors: [{ nameEn: 'GHR (growth hormone receptor)', note: 'JAK-STAT → IGF-1 production' }],
    enzymes: [], pathways: ['GH–IGF-1 axis'],
    summaryTh: 'กระตุ้นตับและเนื้อเยื่อให้ผลิต IGF-1; มีผลต่อเมแทบอลิซึมไขมัน/กลูโคส',
  },
  regulation: {
    stimulatedBy: [{ what: 'GHRH', type: 'physiological', internalRef: 'ghrh' }, { what: 'sleep / exercise (บริบทสรีรวิทยา)', type: 'physiological', note: null }],
    inhibitedBy: [{ what: 'somatostatin', type: 'physiological', internalRef: 'somatostatin' }, { what: 'IGF-1 feedback', type: 'physiological', internalRef: 'igf-1' }],
  },
  labAnalytes: [analyte('GH (random/stimulated — ตามโปรโตคอลแล็บ)'), analyte('IGF-1')],
  muscleFatRelevance: 'ส่งเสริม lipolysis และทำงานร่วมแกน IGF-1 ต่อการเจริญเติบโตของเนื้อเยื่อ',
  healthRisks: {
    risksTh: ['GH ภายนอกสัมพันธ์กับความเสี่ยงเมแทบอลิกและเนื้อเยื่ออ่อนบวม (บริบท therapeutic/misuse)'],
    contraindicationsTh: [],
    monitoringConceptsTh: ['แนวคิด: IGF-1, กลูโคส/HbA1c, อาการบวม — ภายใต้แพทย์'],
    notMedicalAdvice: true,
  },
  evidence: { level: 'textbook-consensus', note: null },
  anatomyLinks: [
    { anatomyId: null, role: 'origin', labelTh: 'ต่อมใต้สมอง', note: NO_ANAT('hypophysis') },
    ANAT.liver,
  ],
});

add({
  id: 'igf-1', category: 'hormone', subcategory: 'gh-igf',
  names: { th: null, en: 'Insulin-like growth factor 1', aliases: ['IGF-1', 'IGF-I', 'somatomedin C'] },
  source: { kind: 'tissue', organsTh: ['ตับ (หลัก)', 'เนื้อเยื่อเฉพาะที่'], organsEn: ['Liver (major)', 'Local tissues'], anatomyIds: ['hepar'], note: 'ผลิตหลักที่ตับภายใต้ GH' },
  mechanism: {
    receptors: [{ nameEn: 'IGF-1 receptor (IGF1R)', note: 'tyrosine kinase → PI3K/Akt/mTOR' }],
    enzymes: [], pathways: ['PI3K–Akt–mTOR', 'GH–IGF-1 axis'],
    summaryTh: 'ตัวกลางหลักของผล anabolic/เจริญเติบโตจาก GH; กระตุ้นวิถีคล้ายอินซูลิน',
  },
  labAnalytes: [analyte('IGF-1'), analyte('IGFBP-3')],
  muscleFatRelevance: 'กระตุ้นการสังเคราะห์โปรตีนและเกี่ยวกับ hypertrophy ผ่าน Akt/mTOR',
  evidence: { level: 'textbook-consensus', note: null },
  anatomyLinks: [ANAT.liver],
});

add({
  id: 'ghrh', category: 'hormone', subcategory: 'gh-igf',
  names: { th: null, en: 'Growth hormone-releasing hormone', aliases: ['GHRH'] },
  source: { kind: 'endocrine', organsTh: ['ไฮโปทาลามัส'], organsEn: ['Hypothalamus'], anatomyIds: [], note: NO_ANAT('hypothalamus') },
  mechanism: { receptors: [], enzymes: [], pathways: ['GH axis'], summaryTh: 'ฮอร์โมนไฮโปทาลามัสที่กระตุ้นการหลั่ง GH จากต่อมใต้สมอง' },
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'somatostatin', category: 'hormone', subcategory: 'gh-igf',
  names: { th: null, en: 'Somatostatin', aliases: ['GHIH', 'SST', 'growth hormone-inhibiting hormone'] },
  source: { kind: 'endocrine', organsTh: ['ไฮโปทาลามัส', 'ทางเดินอาหาร/ตับอ่อน (บริบทอื่น)'], organsEn: ['Hypothalamus', 'GI / pancreas'], anatomyIds: [], note: NO_ANAT('hypothalamus') },
  mechanism: { receptors: [], enzymes: [], pathways: ['GH axis inhibition'], summaryTh: 'ยับยั้งการหลั่ง GH และมีบทบาทกว้างในระบบทางเดินอาหาร' },
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'igfbp-3', category: 'hormone', subcategory: 'gh-igf', secondary: true,
  names: { th: null, en: 'IGF-binding protein 3', aliases: ['IGFBP-3'] },
  source: { kind: 'tissue', organsTh: ['ตับ'], organsEn: ['Liver'], anatomyIds: ['hepar'], note: null },
  mechanism: { receptors: [], enzymes: [], pathways: ['IGF transport'], summaryTh: 'โปรตีนจับ IGF หลักในเลือด ควบคุม bioavailability ของ IGF-1' },
  labAnalytes: [analyte('IGFBP-3')],
  evidence: { level: 'textbook-consensus', note: null },
  anatomyLinks: [ANAT.liver],
});

add({
  id: 'insulin', category: 'hormone', subcategory: 'insulin-axis',
  names: { th: 'อินซูลิน', en: 'Insulin', inn: 'insulin human', aliases: [] },
  source: { kind: 'endocrine', organsTh: ['ตับอ่อน (เซลล์ β)'], organsEn: ['Pancreatic β-cells'], anatomyIds: [], note: NO_ANAT('pancreas') },
  mechanism: {
    receptors: [{ nameEn: 'Insulin receptor', internalRef: 'insulin-receptor', note: 'tyrosine kinase' }],
    enzymes: [], pathways: ['PI3K–Akt–mTOR', 'glucose uptake (GLUT4)'],
    summaryTh: 'ฮอร์โมน anabolic หลักด้านกลูโคส/ไขมัน; กระตุ้นการเก็บไกลโคเจนและยับยั้งการสลายไขมัน',
  },
  regulation: {
    stimulatedBy: [{ what: 'blood glucose / incretins', type: 'physiological', note: null }],
    inhibitedBy: [{ what: 'low glucose / sympathetic tone', type: 'physiological', note: null }],
  },
  labAnalytes: [analyte('Fasting insulin'), analyte('Fasting glucose'), analyte('HbA1c')],
  muscleFatRelevance: 'ส่งเสริมการดูดกลูโคสเข้ากล้ามเนื้อและสนับสนุนสภาพ anabolic ร่วมกรดอะมิโน',
  healthRisks: {
    risksTh: ['ภาวะน้ำตาลต่ำหากอินซูลินภายนอกไม่สมดุลกับอาหาร/กิจกรรม'],
    contraindicationsTh: [],
    monitoringConceptsTh: ['แนวคิด: กลูโคส, อาการ hypoglycemia — ภายใต้แพทย์เท่านั้น'],
    notMedicalAdvice: true,
  },
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'glucagon', category: 'hormone', subcategory: 'insulin-axis',
  names: { th: 'กลูคากอน', en: 'Glucagon', aliases: [] },
  source: { kind: 'endocrine', organsTh: ['ตับอ่อน (เซลล์ α)'], organsEn: ['Pancreatic α-cells'], anatomyIds: [], note: NO_ANAT('pancreas') },
  mechanism: {
    receptors: [], enzymes: [], pathways: ['hepatic glycogenolysis / gluconeogenesis'],
    summaryTh: 'ฮอร์โมน counter-regulatory ต่ออินซูลิน เพิ่มน้ำตาลในเลือดผ่านตับ',
  },
  labAnalytes: [analyte('Glucagon')],
  evidence: { level: 'textbook-consensus', note: null },
  anatomyLinks: [ANAT.liver],
});

add({
  id: 'insulin-receptor', category: 'hormone', subcategory: 'insulin-axis',
  names: { th: 'ตัวรับอินซูลิน', en: 'Insulin receptor', aliases: ['INSR'] },
  source: { kind: 'synthesized-in-cell', organsTh: ['กล้ามเนื้อ ตับ ไขมัน'], organsEn: ['Muscle, liver, adipose'], anatomyIds: [], note: null },
  mechanism: { receptors: [{ nameEn: 'INSR', internalRef: 'insulin-receptor', note: null }], enzymes: [], pathways: ['IRS → PI3K → Akt'], summaryTh: 'ตัวรับไทโรซีนไคเนสของอินซูลิน เปิดวิถี PI3K/Akt' },
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'incretin-glp1', category: 'hormone', subcategory: 'insulin-axis', secondary: true,
  names: { th: null, en: 'GLP-1', aliases: ['glucagon-like peptide 1', 'incretin'] },
  source: { kind: 'endocrine', organsTh: ['ลำไส้'], organsEn: ['Intestinal L-cells'], anatomyIds: [], note: null },
  mechanism: { receptors: [], enzymes: [], pathways: ['incretin effect'], summaryTh: 'อินครีตินที่กระตุ้นการหลั่งอินซูลินแบบพึ่งกลูโคส และชะลอการว่างของกระเพาะ' },
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'cortisol', category: 'hormone', subcategory: 'glucocorticoid',
  names: { th: 'คอร์ติซอล', en: 'Cortisol', inn: 'hydrocortisone', aliases: ['glucocorticoid'] },
  source: { kind: 'endocrine', organsTh: ['ต่อมหมวกไตส่วนนอก'], organsEn: ['Adrenal cortex'], anatomyIds: [], note: NO_ANAT('glandula-suprarenalis') },
  mechanism: {
    receptors: [{ nameEn: 'Glucocorticoid receptor', internalRef: 'glucocorticoid-receptor', note: 'NR3C1' }],
    enzymes: [], pathways: ['HPA axis', 'gluconeogenesis', 'anti-inflammatory gene programs'],
    summaryTh: 'กลูโคคอร์ติคอยด์หลัก; เพิ่มกลูโคส ยับยั้งภูมิคุ้มกันบางส่วน และเป็น catabolic ต่อกล้ามเนื้อเมื่อสูงเรื้อรัง',
  },
  regulation: {
    stimulatedBy: [{ what: 'ACTH', type: 'physiological', internalRef: 'acth' }, { what: 'stress / circadian peak', type: 'physiological', note: null }],
    inhibitedBy: [{ what: 'negative feedback บน HPA', type: 'physiological', internalRef: 'hpa-axis' }],
  },
  labAnalytes: [analyte('Morning cortisol'), analyte('ACTH')],
  muscleFatRelevance: 'คอร์ติซอลสูงเรื้อรังส่งเสริมการสลายโปรตีนกล้ามเนื้อและสะสมไขมันกลางลำตัว',
  healthRisks: {
    risksTh: ['ภาวะ Cushing-like จากกลูโคคอร์ติคอยด์ภายนอก', 'กด HPA'],
    contraindicationsTh: [],
    monitoringConceptsTh: ['แนวคิด: อาการ Cushing, กลูโคส, ความดัน — ภายใต้แพทย์'],
    notMedicalAdvice: true,
  },
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'acth', category: 'hormone', subcategory: 'glucocorticoid',
  names: { th: null, en: 'Adrenocorticotropic hormone', aliases: ['ACTH', 'corticotropin'] },
  source: { kind: 'endocrine', organsTh: ['ต่อมใต้สมองส่วนหน้า'], organsEn: ['Anterior pituitary'], anatomyIds: [], note: NO_ANAT('hypophysis') },
  mechanism: { receptors: [], enzymes: [], pathways: ['HPA axis'], summaryTh: 'กระตุ้นต่อมหมวกไตให้หลั่ง cortisol' },
  labAnalytes: [analyte('ACTH')],
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'crh', category: 'hormone', subcategory: 'glucocorticoid',
  names: { th: null, en: 'Corticotropin-releasing hormone', aliases: ['CRH'] },
  source: { kind: 'endocrine', organsTh: ['ไฮโปทาลามัส'], organsEn: ['Hypothalamus'], anatomyIds: [], note: NO_ANAT('hypothalamus') },
  mechanism: { receptors: [], enzymes: [], pathways: ['HPA axis'], summaryTh: 'ฮอร์โมนไฮโปทาลามัสที่กระตุ้นการหลั่ง ACTH' },
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'aldosterone', category: 'hormone', subcategory: 'glucocorticoid', secondary: true,
  names: { th: null, en: 'Aldosterone', aliases: ['mineralocorticoid'] },
  source: { kind: 'endocrine', organsTh: ['ต่อมหมวกไต'], organsEn: ['Adrenal cortex'], anatomyIds: [], note: NO_ANAT('glandula-suprarenalis') },
  mechanism: { receptors: [], enzymes: [], pathways: ['RAAS / Na–K balance'], summaryTh: 'มิเนอราโลคอร์ติคอยด์ ควบคุมสมดุลโซเดียม–โพแทสเซียมและน้ำ' },
  labAnalytes: [analyte('Aldosterone'), analyte('Plasma renin')],
  evidence: { level: 'textbook-consensus', note: null },
  anatomyLinks: [ANAT.kidney],
});

add({
  id: 'glucocorticoid-receptor', category: 'hormone', subcategory: 'glucocorticoid',
  names: { th: 'ตัวรับกลูโคคอร์ติคอยด์', en: 'Glucocorticoid receptor', aliases: ['GR', 'NR3C1'] },
  source: { kind: 'synthesized-in-cell', organsTh: ['เกือบทุกเนื้อเยื่อ'], organsEn: ['Nearly ubiquitous'], anatomyIds: [], note: null },
  mechanism: { receptors: [{ nameEn: 'GR', internalRef: 'glucocorticoid-receptor', note: null }], enzymes: [], pathways: ['transcriptional regulation'], summaryTh: 'ตัวรับนิวเคลียร์ของคอร์ติซอล/กลูโคคอร์ติคอยด์' },
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'thyroxine-t4', category: 'hormone', subcategory: 'thyroid',
  names: { th: 'ไทรอกซิน', en: 'Thyroxine', aliases: ['T4'], inn: 'levothyroxine' },
  source: { kind: 'endocrine', organsTh: ['ต่อมไทรอยด์'], organsEn: ['Thyroid gland'], anatomyIds: ['glandula-thyroidea'], note: null },
  mechanism: {
    receptors: [{ nameEn: 'Thyroid hormone receptors (after conversion to T3)', note: null }],
    enzymes: [{ nameEn: 'Deiodinases', gene: 'DIO1/DIO2', note: 'แปลง T4 → T3' }],
    pathways: ['HPT axis', 'basal metabolic rate'],
    summaryTh: 'ฮอร์โมนไทรอยด์หลักที่หลั่งจากต่อม; เป็นพรีเคอร์เซอร์ของ T3 ที่ออกฤทธิ์แรงกว่า',
  },
  regulation: {
    stimulatedBy: [{ what: 'TSH', type: 'physiological', internalRef: 'tsh' }],
    inhibitedBy: [{ what: 'T3/T4 negative feedback บน HPT', type: 'physiological', internalRef: 'hpt-axis' }],
  },
  labAnalytes: [analyte('Free T4'), analyte('Total T4'), analyte('TSH')],
  muscleFatRelevance: 'ควบคุมอัตราเมแทบอลิซึมพื้นฐาน; ภาวะพร่อง/เกินมีผลต่อพลังงาน มวลกล้ามเนื้อ และไขมัน',
  healthRisks: {
    risksTh: ['thyrotoxicosis หรือ hypothyroidism จากความไม่สมดุล'],
    contraindicationsTh: [],
    monitoringConceptsTh: ['แนวคิด: TSH, free T4/T3 — ภายใต้แพทย์'],
    notMedicalAdvice: true,
  },
  evidence: { level: 'textbook-consensus', note: null },
  anatomyLinks: [ANAT.thyroid],
});

add({
  id: 'triiodothyronine-t3', category: 'hormone', subcategory: 'thyroid',
  names: { th: null, en: 'Triiodothyronine', aliases: ['T3'], inn: 'liothyronine' },
  source: { kind: 'endocrine', organsTh: ['ต่อมไทรอยด์', 'การแปลงจาก T4 ในเนื้อเยื่อ'], organsEn: ['Thyroid', 'Peripheral deiodination'], anatomyIds: ['glandula-thyroidea'], note: null },
  mechanism: {
    receptors: [{ nameEn: 'Thyroid hormone receptors (TRα/TRβ)', note: null }],
    enzymes: [], pathways: ['gene transcription / metabolic rate'],
    summaryTh: 'รูปที่ออกฤทธิ์หลักของฮอร์โมนไทรอยด์; ส่วนใหญ่ได้จากการแปลง T4',
  },
  labAnalytes: [analyte('Free T3'), analyte('Total T3')],
  muscleFatRelevance: 'กระทบเมแทบอลิซึมและโปรตีนเทิร์nover ของกล้ามเนื้อ',
  evidence: { level: 'textbook-consensus', note: null },
  anatomyLinks: [ANAT.thyroid],
});

add({
  id: 'tsh', category: 'hormone', subcategory: 'thyroid',
  names: { th: null, en: 'Thyroid-stimulating hormone', aliases: ['TSH', 'thyrotropin'] },
  source: { kind: 'endocrine', organsTh: ['ต่อมใต้สมองส่วนหน้า'], organsEn: ['Anterior pituitary'], anatomyIds: [], note: NO_ANAT('hypophysis') },
  mechanism: { receptors: [], enzymes: [], pathways: ['HPT axis'], summaryTh: 'กระตุ้นต่อมไทรอยด์ให้สร้างและหลั่ง T4/T3' },
  labAnalytes: [analyte('TSH')],
  evidence: { level: 'textbook-consensus', note: null },
  anatomyLinks: [ANAT.thyroid],
});

add({
  id: 'trh', category: 'hormone', subcategory: 'thyroid',
  names: { th: null, en: 'Thyrotropin-releasing hormone', aliases: ['TRH'] },
  source: { kind: 'endocrine', organsTh: ['ไฮโปทาลามัส'], organsEn: ['Hypothalamus'], anatomyIds: [], note: NO_ANAT('hypothalamus') },
  mechanism: { receptors: [], enzymes: [], pathways: ['HPT axis'], summaryTh: 'กระตุ้นต่อมใต้สมองให้หลั่ง TSH' },
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'leptin', category: 'hormone', subcategory: 'energy',
  names: { th: 'เลปติน', en: 'Leptin', aliases: [] },
  source: { kind: 'tissue', organsTh: ['เนื้อเยื่อไขมัน'], organsEn: ['Adipose tissue'], anatomyIds: ['visceral-adipose-tissue'], note: null },
  mechanism: {
    receptors: [{ nameEn: 'Leptin receptor (LEPR)', note: 'hypothalamic energy balance' }],
    enzymes: [], pathways: ['energy homeostasis / satiety signaling'],
    summaryTh: 'ฮอร์โมนจากไขมันที่ส่งสัญญาณสถานะพลังงานไปยังไฮโปทาลามัส ลดความอยากอาหารเมื่อสูง',
  },
  labAnalytes: [analyte('Leptin')],
  muscleFatRelevance: 'สะท้อนมวลไขมัน; leptin resistance เกี่ยวภาวะอ้วนและเมแทบอลิก',
  evidence: { level: 'textbook-consensus', note: null },
  anatomyLinks: [ANAT.fat],
});

add({
  id: 'ghrelin', category: 'hormone', subcategory: 'energy',
  names: { th: 'เกรลิน', en: 'Ghrelin', aliases: ['hunger hormone'] },
  source: { kind: 'endocrine', organsTh: ['กระเพาะอาหาร'], organsEn: ['Stomach'], anatomyIds: ['gaster'], note: null },
  mechanism: {
    receptors: [{ nameEn: 'GHSR', note: 'also stimulates GH release' }],
    enzymes: [], pathways: ['appetite / GH axis cross-talk'],
    summaryTh: 'ฮอร์โมนหิวจากกระเพาะ; เพิ่มความอยากอาหารและกระตุ้น GH ได้',
  },
  labAnalytes: [analyte('Ghrelin')],
  muscleFatRelevance: 'เกี่ยวจังหวะหิว–อิ่มและการฟื้นตัวด้านพลังงานหลังฝึก',
  evidence: { level: 'textbook-consensus', note: null },
  anatomyLinks: [ANAT.stomach],
});

add({
  id: 'hpg-axis', category: 'hormone', subcategory: 'axis',
  names: { th: 'แกนไฮโปทาลามัส–ต่อมใต้สมอง–ต่อมเพศ', en: 'HPG axis', aliases: ['Hypothalamic–Pituitary–Gonadal axis'] },
  source: { kind: 'endocrine', organsTh: ['ไฮโปทาลามัส', 'ต่อมใต้สมอง', 'ต่อมเพศ'], organsEn: ['Hypothalamus', 'Pituitary', 'Gonads'], anatomyIds: [], note: 'axis node — อวัยวะต้นทางหลายจุดยังไม่มี anatomy entry' },
  mechanism: {
    receptors: [], enzymes: [], pathways: ['GnRH → LH/FSH → sex steroids + feedback'],
    summaryTh: 'แกนควบคุมฮอร์โมนเพศ: GnRH กระตุ้น LH/FSH แล้วกระตุ้น testosterone/estradiol พร้อม feedback ลบ',
  },
  muscleFatRelevance: 'เป็นแกนหลักของแอนโดรเจนในผู้ชาย; การกดแกนจากแอนโดรเจนภายนอกกระทบ fertility',
  healthRisks: {
    risksTh: ['HPG suppression จาก exogenous androgens'],
    contraindicationsTh: [],
    monitoringConceptsTh: ['แนวคิด: LH/FSH, testosterone, อาการ hypogonadism — ภายใต้แพทย์'],
    notMedicalAdvice: true,
  },
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'hpa-axis', category: 'hormone', subcategory: 'axis',
  names: { th: 'แกนไฮโปทาลามัส–ต่อมใต้สมอง–ต่อมหมวกไต', en: 'HPA axis', aliases: ['Hypothalamic–Pituitary–Adrenal axis'] },
  source: { kind: 'endocrine', organsTh: ['ไฮโปทาลามัส', 'ต่อมใต้สมอง', 'ต่อมหมวกไต'], organsEn: ['Hypothalamus', 'Pituitary', 'Adrenal'], anatomyIds: [], note: null },
  mechanism: { receptors: [], enzymes: [], pathways: ['CRH → ACTH → cortisol + feedback'], summaryTh: 'แกนความเครียด: CRH → ACTH → cortisol พร้อม feedback ลบ' },
  muscleFatRelevance: 'ความเครียดเรื้อรังผ่าน HPA เกี่ยว catabolism ของกล้ามเนื้อ',
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'hpt-axis', category: 'hormone', subcategory: 'axis',
  names: { th: 'แกนไฮโปทาลามัส–ต่อมใต้สมอง–ไทรอยด์', en: 'HPT axis', aliases: ['Hypothalamic–Pituitary–Thyroid axis'] },
  source: { kind: 'endocrine', organsTh: ['ไฮโปทาลามัส', 'ต่อมใต้สมอง', 'ต่อมไทรอยด์'], organsEn: ['Hypothalamus', 'Pituitary', 'Thyroid'], anatomyIds: ['glandula-thyroidea'], note: null },
  mechanism: { receptors: [], enzymes: [], pathways: ['TRH → TSH → T4/T3 + feedback'], summaryTh: 'แกนควบคุมฮอร์โมนไทรอยด์: TRH → TSH → T4/T3 พร้อม feedback ลบ' },
  evidence: { level: 'textbook-consensus', note: null },
  anatomyLinks: [ANAT.thyroid],
});

add({
  id: 'gnrh', category: 'hormone', subcategory: 'axis',
  names: { th: null, en: 'Gonadotropin-releasing hormone', aliases: ['GnRH', 'LHRH'] },
  source: { kind: 'endocrine', organsTh: ['ไฮโปทาลามัส'], organsEn: ['Hypothalamus'], anatomyIds: [], note: NO_ANAT('hypothalamus') },
  mechanism: { receptors: [], enzymes: [], pathways: ['HPG axis'], summaryTh: 'กระตุ้นต่อมใต้สมองให้หลั่ง LH และ FSH แบบเป็นจังหวะ (pulsatile)' },
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'lh', category: 'hormone', subcategory: 'axis',
  names: { th: null, en: 'Luteinizing hormone', aliases: ['LH'] },
  source: { kind: 'endocrine', organsTh: ['ต่อมใต้สมองส่วนหน้า'], organsEn: ['Anterior pituitary'], anatomyIds: [], note: NO_ANAT('hypophysis') },
  mechanism: { receptors: [], enzymes: [], pathways: ['HPG axis'], summaryTh: 'ในผู้ชายกระตุ้นเซลล์ Leydig ให้สร้าง testosterone' },
  labAnalytes: [analyte('LH')],
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'fsh', category: 'hormone', subcategory: 'axis',
  names: { th: null, en: 'Follicle-stimulating hormone', aliases: ['FSH'] },
  source: { kind: 'endocrine', organsTh: ['ต่อมใต้สมองส่วนหน้า'], organsEn: ['Anterior pituitary'], anatomyIds: [], note: NO_ANAT('hypophysis') },
  mechanism: { receptors: [], enzymes: [], pathways: ['HPG axis / spermatogenesis support'], summaryTh: 'ในผู้ชายสนับสนุน spermatogenesis ร่วมกับ testosterone ที่ Sertoli cells' },
  labAnalytes: [analyte('FSH')],
  evidence: { level: 'textbook-consensus', note: null },
});

/* ───────── B. Signaling ───────── */

add({
  id: 'mtor', category: 'signaling', subcategory: 'growth',
  names: { th: null, en: 'mTOR', aliases: ['mechanistic target of rapamycin', 'mTORC1', 'mTORC2'] },
  source: { kind: 'synthesized-in-cell', organsTh: ['เซลล์เกือบทุกชนิด'], organsEn: ['Nearly all cells'], anatomyIds: [], note: null },
  mechanism: {
    receptors: [], enzymes: [{ nameEn: 'mTOR kinase', note: 'serine/threonine kinase in mTORC1/2' }],
    pathways: ['protein synthesis (MPS)', 'Akt–mTOR', 'amino acid sensing'],
    summaryTh: 'เซ็นเซอร์สารอาหาร/พลังงานที่กระตุ้นการสังเคราะห์โปรตีน; สำคัญต่อกล้ามเนื้อหลังฝึกและหลังโปรตีน',
  },
  regulation: {
    stimulatedBy: [
      { what: 'leucine / EAA', type: 'physiological', internalRef: 'leucine' },
      { what: 'insulin / IGF-1 (via Akt)', type: 'physiological', internalRef: 'insulin' },
      { what: 'resistance exercise (บริบท)', type: 'physiological', note: null },
    ],
    inhibitedBy: [{ what: 'AMPK (energy stress)', type: 'physiological', internalRef: 'ampk' }],
  },
  muscleFatRelevance: 'จุดศูนย์กลางของ muscle protein synthesis; เป็นเป้าหมายเชิงกลไกของโภชนาการโปรตีนหลังยกน้ำหนัก',
  evidence: { level: 'textbook-consensus', note: 'กลไก textbook; ผลลัพธ์การฝึก/โภชนาการมี RCT รองรับบางส่วนผ่าน leucine/protein' },
  sources: [
    { type: 'textbook', titleOrOrg: 'Molecular Biology of the Cell (Alberts et al.)', note: 'signaling' },
    { type: 'organization', titleOrOrg: 'ISSN position stands', note: 'protein / training nutrition context' },
  ],
});

add({
  id: 'ampk', category: 'signaling', subcategory: 'energy',
  names: { th: null, en: 'AMPK', aliases: ['AMP-activated protein kinase'] },
  source: { kind: 'synthesized-in-cell', organsTh: ['เซลล์'], organsEn: ['Cells'], anatomyIds: [], note: null },
  mechanism: {
    receptors: [], enzymes: [{ nameEn: 'AMPK', note: 'energy sensor kinase' }],
    pathways: ['catabolic energy programs', 'PGC-1α / mitochondria (downstream)'],
    summaryTh: 'เซ็นเซอร์พลังงานเซลล์ที่ทำงานเมื่อ AMP/ATP สูง; ส่งเสริมแคตาบอลิซึมและยับยั้ง mTOR เชิงพลังงาน',
  },
  regulation: {
    stimulatedBy: [{ what: 'energy stress / endurance exercise', type: 'physiological', note: null }],
    inhibitedBy: [{ what: 'high energy charge', type: 'physiological', note: null }],
  },
  muscleFatRelevance: 'สำคัญต่อการปรับตัวด้านไมโทคอนเดรียและความทนทาน; ดึงพลังงานตรงข้าม mTOR ในบางบริบท',
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'myostatin', category: 'signaling', subcategory: 'growth',
  names: { th: 'ไมโอสแตติน', en: 'Myostatin', aliases: ['GDF-8', 'MSTN'] },
  source: { kind: 'tissue', organsTh: ['กล้ามเนื้อโครงร่าง'], organsEn: ['Skeletal muscle'], anatomyIds: [], note: 'cytokine จากกล้ามเนื้อ' },
  mechanism: {
    receptors: [{ nameEn: 'ActRIIB / TGF-β family receptors', note: null }],
    enzymes: [], pathways: ['inhibits satellite cell activity / muscle growth'],
    summaryTh: 'ไซโตไคน์ยับยั้งการโตของกล้ามเนื้อ; การขาด/ยับยั้งเกี่ยวข้องกับ hypertrophy ในแบบจำลอง',
  },
  muscleFatRelevance: 'ตัวยับยั้งธรรมชาติของการเพิ่มมวลกล้ามเนื้อ',
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'satellite-cells', category: 'signaling', subcategory: 'growth',
  names: { th: 'เซลล์ดาวเทียม', en: 'Satellite cells', aliases: ['muscle stem cells'] },
  source: { kind: 'tissue', organsTh: ['กล้ามเนื้อโครงร่าง'], organsEn: ['Skeletal muscle'], anatomyIds: [], note: null },
  mechanism: {
    receptors: [], enzymes: [], pathways: ['repair / myonuclear addition'],
    summaryTh: 'สเต็มเซลล์ของกล้ามเนื้อ ช่วยซ่อมและสนับสนุน hypertrophy ระยะยาวหลัง microtrauma จากฝึกแรงต้าน',
  },
  muscleFatRelevance: 'จำเป็นต่อการซ่อมและอาจต่อการเพิ่ม myonuclei เมื่อฝึกหนัก',
  evidence: { level: 'textbook-consensus', note: null },
  sources: [
    { type: 'textbook', titleOrOrg: 'NSCA Essentials of Strength Training and Conditioning', note: 'adaptation overview' },
  ],
});

add({
  id: 'akt', category: 'signaling', subcategory: 'growth', secondary: true,
  names: { th: null, en: 'Akt', aliases: ['PKB', 'protein kinase B'] },
  source: { kind: 'synthesized-in-cell', organsTh: ['เซลล์'], organsEn: ['Cells'], anatomyIds: [], note: null },
  mechanism: { receptors: [], enzymes: [{ nameEn: 'Akt', note: null }], pathways: ['PI3K–Akt–mTOR'], summaryTh: 'ไคเนสกลางระหว่างตัวรับอินซูลิน/IGF-1 กับ mTOR; ยับยั้ง FoxO ด้วย' },
  evidence: { level: 'mechanistic', note: null },
});

add({
  id: 'foxo', category: 'signaling', subcategory: 'growth', secondary: true,
  names: { th: null, en: 'FoxO', aliases: ['FoxO transcription factors'] },
  source: { kind: 'synthesized-in-cell', organsTh: ['เซลล์กล้ามเนื้อ'], organsEn: ['Muscle cells'], anatomyIds: [], note: null },
  mechanism: { receptors: [], enzymes: [], pathways: ['ubiquitin–proteasome atrophy programs'], summaryTh: 'ปัจจัยถอดรหัสที่ส่งเสริมยีนสลายโปรตีนเมื่อไม่ถูกยับยั้งโดย Akt' },
  evidence: { level: 'mechanistic', note: null },
});

add({
  id: 'pi3k', category: 'signaling', subcategory: 'growth', secondary: true,
  names: { th: null, en: 'PI3K', aliases: ['phosphoinositide 3-kinase'] },
  source: { kind: 'synthesized-in-cell', organsTh: ['เซลล์'], organsEn: ['Cells'], anatomyIds: [], note: null },
  mechanism: { receptors: [], enzymes: [{ nameEn: 'PI3K', note: null }], pathways: ['PI3K–Akt'], summaryTh: 'เอนไซม์ต้นทางของวิถี Akt หลังกระตุ้นตัวรับอินซูลิน/IGF-1' },
  evidence: { level: 'mechanistic', note: null },
});

add({
  id: 'pgc1a', category: 'signaling', subcategory: 'energy', secondary: true,
  names: { th: null, en: 'PGC-1α', aliases: ['PPARGC1A'] },
  source: { kind: 'synthesized-in-cell', organsTh: ['กล้ามเนื้อ'], organsEn: ['Muscle'], anatomyIds: [], note: null },
  mechanism: { receptors: [], enzymes: [], pathways: ['mitochondrial biogenesis'], summaryTh: 'ตัวร่วมกระตุ้นการถอดรหัสที่เกี่ยวกับชีวสังเคราะห์ไมโทคอนเดรีย ปลายทางของ AMPK/exercise' },
  evidence: { level: 'mechanistic', note: null },
});

add({
  id: 'mapk-erk', category: 'signaling', subcategory: 'growth', secondary: true,
  names: { th: null, en: 'MAPK/ERK', aliases: ['ERK', 'mitogen-activated protein kinase'] },
  source: { kind: 'synthesized-in-cell', organsTh: ['เซลล์'], organsEn: ['Cells'], anatomyIds: [], note: null },
  mechanism: { receptors: [], enzymes: [], pathways: ['mitogenic signaling'], summaryTh: 'วิถีการเจริญ/แบ่งเซลล์ที่ถูกกระตุ้นจากตัวรับหลายชนิด รวม mechanical stress' },
  evidence: { level: 'mechanistic', note: null },
});

/* ───────── C. Neurotransmitters ───────── */

const neuro = [
  ['dopamine', 'โดพามีน', 'Dopamine', ['DA'], 'แรงจูงใจ รางวัล และการเริ่มต้นการเคลื่อนไหว; เกี่ยวแรงจูงใจในการฝึก', 'textbook-consensus'],
  ['serotonin', 'เซโรโทนิน', 'Serotonin', ['5-HT'], 'อารมณ์ การนอน และ central fatigue ในบริบทออกกำลังกาย', 'textbook-consensus'],
  ['norepinephrine', 'นอร์เอพิเนฟริน', 'Norepinephrine', ['noradrenaline', 'NE'], 'ตื่นตัวและ sympathetic drive; เกี่ยวความพร้อมก่อนฝึก', 'textbook-consensus'],
  ['epinephrine', 'อะดรีนาลีน', 'Epinephrine', ['adrenaline'], 'ฮอร์โมน/สารสื่อจากต่อมหมวกไตส่วนใน; เพิ่มการระดมพลังงาน', 'textbook-consensus'],
  ['gaba', null, 'GABA', ['γ-aminobutyric acid'], 'สารสื่อยับยั้งหลัก เกี่ยวการผ่อนคลายและการนอน', 'textbook-consensus'],
  ['glutamate', null, 'Glutamate', [], 'สารสื่อกระตุ้นหลักใน CNS (รายการรองเชิงบริบท)', 'textbook-consensus'],
  ['acetylcholine', 'อะเซทิลโคลีน', 'Acetylcholine', ['ACh'], 'สารสื่อที่ neuromuscular junction ทำให้กล้ามเนื้อหดตัว', 'textbook-consensus'],
  ['adenosine', 'อะดีโนซีน', 'Adenosine', [], 'สะสมตามเวลาตื่น สร้าง sleep pressure; คาเฟอีนเป็น antagonist ของตัวรับ', 'textbook-consensus'],
  ['melatonin', 'เมลาโทนิน', 'Melatonin', [], 'ฮอร์โมนจังหวะวันจากต่อมไพเนียล เกี่ยวการเริ่มนอน', 'textbook-consensus'],
];
for (const [id, th, en, aliases, rel, level] of neuro) {
  add({
    id, category: 'neurotransmitter', subcategory: 'training-sleep',
    secondary: id === 'glutamate',
    names: { th, en, aliases },
    source: id === 'epinephrine'
      ? { kind: 'endocrine', organsTh: ['ต่อมหมวกไตส่วนใน'], organsEn: ['Adrenal medulla'], anatomyIds: [], note: NO_ANAT('glandula-suprarenalis') }
      : { kind: 'synthesized-in-cell', organsTh: ['เซลล์ประสาท / เนื้อเยื่อที่เกี่ยวข้อง'], organsEn: ['Neurons / related tissues'], anatomyIds: [], note: null },
    mechanism: {
      receptors: [], enzymes: [], pathways: [],
      summaryTh: rel,
    },
    muscleFatRelevance: rel,
    evidence: { level, note: null },
    anatomyLinks: id === 'epinephrine' ? [ANAT.heart] : [],
    labAnalytes: id === 'epinephrine' ? [analyte('Plasma metanephrines (บริบทคลินิก)')] : [],
  });
}

/* ───────── D. Nutrients ───────── */

add({
  id: 'protein-dietary', category: 'nutrient', subcategory: 'macronutrient',
  names: { th: 'โปรตีนในอาหาร', en: 'Dietary protein', aliases: ['protein', 'amino acids'] },
  source: { kind: 'dietary', organsTh: [], organsEn: [], anatomyIds: [], note: 'จากอาหาร/อาหารเสริมโปรตีน' },
  mechanism: { receptors: [], enzymes: [], pathways: ['MPS via EAA/leucine → mTOR'], summaryTh: 'ให้กรดอะมิโนจำเป็นสำหรับซ่อมและสร้างโปรตีนกล้ามเนื้อ' },
  muscleFatRelevance: 'ฐานของ hypertrophy และการฟื้นตัว; ปริมาณ/การกระจายมื้อสำคัญกว่าแบรนด์',
  evidence: { level: 'rct', note: 'ISSN/NSCA สนับสนุนบทบาทโปรตีนต่อการสร้างกล้ามเนื้อร่วมฝึกแรงต้าน' },
  sources: [
    { type: 'organization', titleOrOrg: 'International Society of Sports Nutrition (ISSN)', note: 'protein position stand' },
    { type: 'textbook', titleOrOrg: 'NSCA Essentials of Strength Training and Conditioning', note: null },
  ],
});

add({
  id: 'leucine', category: 'nutrient', subcategory: 'macronutrient',
  names: { th: 'ลิวซีน', en: 'Leucine', aliases: ['Leu'] },
  source: { kind: 'dietary', organsTh: [], organsEn: [], anatomyIds: [], note: 'กรดอะมิโนจำเป็นจากโปรตีนอาหาร' },
  mechanism: { receptors: [], enzymes: [], pathways: ['mTORC1 activation'], summaryTh: 'BCAA ที่เป็นสัญญาณหลักกระตุ้น mTORC1 และ muscle protein synthesis' },
  muscleFatRelevance: 'จุดเชื่อมโภชนาการโปรตีนกับการเปิดวิถี mTOR หลังมื้อ',
  evidence: { level: 'rct', note: 'หลักฐาน mechanistic + การศึกษา nutrition/exercise' },
});

add({
  id: 'eaa', category: 'nutrient', subcategory: 'macronutrient',
  names: { th: 'กรดอะมิโนจำเป็น', en: 'Essential amino acids', aliases: ['EAA'] },
  source: { kind: 'dietary', organsTh: [], organsEn: [], anatomyIds: [], note: null },
  mechanism: { receptors: [], enzymes: [], pathways: ['MPS'], summaryTh: 'ชุดกรดอะมิโนที่ร่างกายสร้างเองไม่ได้ จำเป็นต่อ MPS' },
  evidence: { level: 'rct', note: null },
});

add({
  id: 'carbohydrate', category: 'nutrient', subcategory: 'macronutrient',
  names: { th: 'คาร์โบไฮเดรต', en: 'Carbohydrate', aliases: ['carbs', 'glycogen'] },
  source: { kind: 'dietary', organsTh: [], organsEn: [], anatomyIds: [], note: null },
  mechanism: { receptors: [], enzymes: [], pathways: ['glycogen / insulin response'], summaryTh: 'แหล่งพลังงานหลักสำหรับฝึกความเข้มสูง; เติมไกลโคเจนกล้ามเนื้อ' },
  muscleFatRelevance: 'รองรับปริมาณและความเข้มของการฝึก; เกี่ยวการหลั่งอินซูลินหลังมื้อ',
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'dietary-fat', category: 'nutrient', subcategory: 'macronutrient',
  names: { th: 'ไขมันในอาหาร', en: 'Dietary fat', aliases: ['fat', 'EFA'] },
  source: { kind: 'dietary', organsTh: [], organsEn: [], anatomyIds: [], note: null },
  mechanism: { receptors: [], enzymes: [], pathways: ['steroid hormone precursors / energy density'], summaryTh: 'ให้พลังงานหนาแน่นและกรดไขมันจำเป็น; ไขมันอิ่มตัว/ไม่อิ่มตัวมีบทบาทต่างกันต่อสุขภาพ' },
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'omega-3', category: 'nutrient', subcategory: 'macronutrient',
  names: { th: null, en: 'Omega-3', aliases: ['EPA', 'DHA', 'n-3 PUFA'] },
  source: { kind: 'dietary', organsTh: [], organsEn: [], anatomyIds: [], note: 'ทั้งสารอาหารและรูปอาหารเสริม — เก็บไฟล์เดียวในหมวด nutrient' },
  mechanism: { receptors: [], enzymes: [], pathways: ['membrane / inflammatory tone'], summaryTh: 'กรดไขมันไม่อิ่มตัวเชิงซ้อน EPA/DHA เกี่ยวเยื่อหุ้มเซลล์และโทนการอักเสบ' },
  evidence: { level: 'observational', note: 'ผลลัพธ์สุขภาพมีทั้ง observational และ RCT บางประเด็น — ไม่สรุปเกินหลักฐาน' },
});

add({
  id: 'vitamin-d', category: 'nutrient', subcategory: 'micronutrient',
  names: { th: 'วิตามินดี', en: 'Vitamin D', aliases: ['cholecalciferol', 'D3', '25-OH vitamin D'] },
  source: { kind: 'dietary', organsTh: ['ผิวหนัง (สังเคราะห์จากแสง)', 'อาหาร/เสริม'], organsEn: ['Skin synthesis', 'Diet/supplement'], anatomyIds: [], note: null },
  mechanism: { receptors: [{ nameEn: 'Vitamin D receptor (VDR)', note: null }], enzymes: [], pathways: ['calcium–bone', 'muscle function associations'], summaryTh: 'ฮอร์โมน/วิตามินที่เกี่ยวกับกระดูก แคลเซียม และมีหลักฐานเกี่ยวการทำงานของกล้ามเนื้อ' },
  labAnalytes: [analyte('25-hydroxyvitamin D')],
  evidence: { level: 'observational', note: 'deficiency ชัด; ประโยชน์เสริมในผู้มีระดับเพียงพอขึ้นกับบริบท' },
});

add({
  id: 'magnesium', category: 'nutrient', subcategory: 'micronutrient',
  names: { th: 'แมกนีเซียม', en: 'Magnesium', aliases: ['Mg'] },
  source: { kind: 'dietary', organsTh: [], organsEn: [], anatomyIds: [], note: null },
  mechanism: { receptors: [], enzymes: [], pathways: ['ATP cofactor / neuromuscular'], summaryTh: 'โคแฟกเตอร์ของเอนไซม์หลายร้อยชนิด เกี่ยวกล้ามเนื้อ การนอน และเมแทบอลิซึม' },
  labAnalytes: [analyte('Serum magnesium')],
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'zinc', category: 'nutrient', subcategory: 'micronutrient',
  names: { th: 'สังกะสี', en: 'Zinc', aliases: ['Zn'] },
  source: { kind: 'dietary', organsTh: [], organsEn: [], anatomyIds: [], note: null },
  mechanism: { receptors: [], enzymes: [], pathways: ['endocrine / immune enzymes'], summaryTh: 'แร่ธาตุเกี่ยวเอนไซม์ ภูมิคุ้มกัน และสุขภาพต่อมไร้ท่อ' },
  labAnalytes: [analyte('Plasma zinc')],
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'iron', category: 'nutrient', subcategory: 'micronutrient',
  names: { th: 'ธาตุเหล็ก', en: 'Iron', aliases: ['Fe', 'ferritin'] },
  source: { kind: 'dietary', organsTh: [], organsEn: [], anatomyIds: [], note: null },
  mechanism: { receptors: [], enzymes: [], pathways: ['hemoglobin / oxygen transport'], summaryTh: 'จำเป็นต่อฮีโมโกลบินและการขนส่งออกซิเจน; เกี่ยวความทนออกกำลังกายเมื่อพร่อง' },
  labAnalytes: [analyte('Ferritin'), analyte('Hemoglobin'), analyte('Hematocrit (HCT)')],
  muscleFatRelevance: 'พร่องเหล็กกระทบสมรรถภาพ; HCT สูงจากแอนโดรเจนภายนอกเป็นคนละประเด็น monitoring',
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'calcium', category: 'nutrient', subcategory: 'micronutrient',
  names: { th: 'แคลเซียม', en: 'Calcium', aliases: ['Ca'] },
  source: { kind: 'dietary', organsTh: [], organsEn: [], anatomyIds: [], note: null },
  mechanism: { receptors: [], enzymes: [], pathways: ['excitation–contraction coupling', 'bone'], summaryTh: 'ไอออนสำคัญต่อการหดกล้ามเนื้อและสุขภาพกระดูก' },
  labAnalytes: [analyte('Serum calcium')],
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'sodium', category: 'nutrient', subcategory: 'micronutrient',
  names: { th: 'โซเดียม', en: 'Sodium', aliases: ['Na'] },
  source: { kind: 'dietary', organsTh: [], organsEn: [], anatomyIds: [], note: null },
  mechanism: { receptors: [], enzymes: [], pathways: ['fluid / blood pressure'], summaryTh: 'อิเล็กโทรไลต์หลักของของเหลวนอกเซลล์และความดันเลือด' },
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'potassium', category: 'nutrient', subcategory: 'micronutrient',
  names: { th: 'โพแทสเซียม', en: 'Potassium', aliases: ['K'] },
  source: { kind: 'dietary', organsTh: [], organsEn: [], anatomyIds: [], note: null },
  mechanism: { receptors: [], enzymes: [], pathways: ['membrane potential'], summaryTh: 'อิเล็กโทรไลต์ในเซลล์ เกี่ยวจังหวะหัวใจและการหดกล้ามเนื้อ' },
  labAnalytes: [analyte('Serum potassium')],
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'iodine', category: 'nutrient', subcategory: 'micronutrient',
  names: { th: 'ไอโอดีน', en: 'Iodine', aliases: ['I'] },
  source: { kind: 'dietary', organsTh: [], organsEn: [], anatomyIds: [], note: 'วัตถุดิบสังเคราะห์ฮอร์โมนไทรอยด์' },
  mechanism: { receptors: [], enzymes: [], pathways: ['thyroid hormonogenesis'], summaryTh: 'จำเป็นต่อการสร้าง T4/T3 ในต่อมไทรอยด์' },
  evidence: { level: 'textbook-consensus', note: null },
  anatomyLinks: [ANAT.thyroid],
});

add({
  id: 'b12', category: 'nutrient', subcategory: 'micronutrient', secondary: true,
  names: { th: null, en: 'Vitamin B12', aliases: ['cobalamin'] },
  source: { kind: 'dietary', organsTh: [], organsEn: [], anatomyIds: [], note: null },
  mechanism: { receptors: [], enzymes: [], pathways: ['DNA synthesis / myelin'], summaryTh: 'วิตามินที่เกี่ยวเม็ดเลือดแดงและระบบประสาท' },
  labAnalytes: [analyte('Vitamin B12'), analyte('Methylmalonic acid')],
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'folate', category: 'nutrient', subcategory: 'micronutrient', secondary: true,
  names: { th: null, en: 'Folate', aliases: ['B9', 'folic acid'] },
  source: { kind: 'dietary', organsTh: [], organsEn: [], anatomyIds: [], note: null },
  mechanism: { receptors: [], enzymes: [], pathways: ['one-carbon metabolism'], summaryTh: 'วิตามินบี9 เกี่ยวการสังเคราะห์ DNA และเมแทบอลิซึม one-carbon' },
  labAnalytes: [analyte('Folate')],
  evidence: { level: 'textbook-consensus', note: null },
});

/* ───────── E. Supplements ───────── */

add({
  id: 'creatine', category: 'supplement', subcategory: 'ergogenic',
  names: { th: 'ครีเอทีน', en: 'Creatine', aliases: ['creatine monohydrate'] },
  source: { kind: 'dietary', organsTh: [], organsEn: [], anatomyIds: [], note: 'อาหารเสริมที่มีหลักฐานแข็งแรง — ไม่ระบุแบรนด์/ขนาดในที่นี้' },
  mechanism: {
    receptors: [], enzymes: [], pathways: ['phosphocreatine / ATP regeneration'],
    summaryTh: 'เพิ่มคลังฟอสโฟครีเอทีนในกล้ามเนื้อ ช่วยงานสั้นแรงสูงและสนับสนุนมวลกล้ามเนื้อร่วมฝึก',
  },
  muscleFatRelevance: 'หลักฐานแข็งแรงเรื่องกำลังและมวลไร้ไขมันร่วม resistance training',
  evidence: { level: 'rct', note: 'ISSN: creatine monohydrate เป็น ergogenic ที่ศึกษาดี' },
  healthRisks: {
    risksTh: ['น้ำหนักขึ้นจากน้ำในเซลล์ได้; ประเด็นไตในผู้มีโรคไตต้องประเมินโดยแพทย์'],
    contraindicationsTh: ['โรคไตที่มีอยู่เดิม — ให้แพทย์ประเมิน'],
    monitoringConceptsTh: ['แนวคิด: อาการทางเดินอาหาร, น้ำหนัก, บริบทไต'],
    notMedicalAdvice: true,
  },
  sources: [{ type: 'organization', titleOrOrg: 'ISSN', note: 'creatine position stand' }],
});

add({
  id: 'caffeine', category: 'supplement', subcategory: 'ergogenic',
  names: { th: 'คาเฟอีน', en: 'Caffeine', aliases: [] },
  source: { kind: 'dietary', organsTh: [], organsEn: [], anatomyIds: [], note: null },
  mechanism: {
    receptors: [{ nameEn: 'Adenosine receptors', internalRef: 'adenosine', note: 'antagonist' }],
    enzymes: [], pathways: ['alertness / ergogenic'],
    summaryTh: 'เป็น adenosine receptor antagonist เพิ่มความตื่นตัวและสมรรถภาพในหลายชนิดกีฬา',
  },
  muscleFatRelevance: 'ergogenic ชัดเจน; ผลต่อการนอนหากใช้ช่วงเย็น',
  evidence: { level: 'rct', note: null },
  healthRisks: {
    risksTh: ['นอนหลับยาก ใจสั่น วิตก เมื่อไวต่อคาเฟอีน'],
    contraindicationsTh: [],
    monitoringConceptsTh: ['แนวคิด: คุณภาพการนอน, อาการหัวใจ'],
    notMedicalAdvice: true,
  },
});

add({
  id: 'whey-protein', category: 'supplement', subcategory: 'protein',
  names: { th: 'เวย์โปรตีน', en: 'Whey protein', aliases: ['whey'] },
  source: { kind: 'dietary', organsTh: [], organsEn: [], anatomyIds: [], note: 'รูปหนึ่งของ dietary protein — ลิงก์ข้ามไป protein-dietary' },
  mechanism: { receptors: [], enzymes: [], pathways: ['rapid EAA delivery → MPS'], summaryTh: 'โปรตีนจากนมที่ย่อยเร็ว ให้ลิวซีนสูง ใช้เป็นเครื่องมือเติมโปรตีน ไม่ใช่ยา' },
  evidence: { level: 'rct', note: null },
});

add({
  id: 'beta-alanine', category: 'supplement', subcategory: 'ergogenic',
  names: { th: 'เบตา-อะลานีน', en: 'Beta-alanine', aliases: [] },
  source: { kind: 'dietary', organsTh: [], organsEn: [], anatomyIds: [], note: null },
  mechanism: { receptors: [], enzymes: [], pathways: ['carnosine buffering'], summaryTh: 'เพิ่มคาร์โนซีนในกล้ามเนื้อ ช่วย buffering ความล้าในช่วงสั้นถึงกลาง' },
  evidence: { level: 'rct', note: 'ผลชัดในกิจกรรม ~1–4 นาที; ไม่ใช่สารสร้างกล้ามโดยตรง' },
  healthRisks: {
    risksTh: ['paresthesia (ชาตามผิว) ได้ชั่วคราว'],
    contraindicationsTh: [],
    monitoringConceptsTh: [],
    notMedicalAdvice: true,
  },
});

add({
  id: 'citrulline', category: 'supplement', subcategory: 'ergogenic',
  names: { th: 'ซิทรูลลีน', en: 'L-Citrulline', aliases: ['citrulline malate'] },
  source: { kind: 'dietary', organsTh: [], organsEn: [], anatomyIds: [], note: null },
  mechanism: { receptors: [], enzymes: [], pathways: ['NO / arginine pathway'], summaryTh: 'พรีเคอร์เซอร์ของ arginine/NO; หลักฐานสมรรถภาพปานกลาง' },
  evidence: { level: 'observational', note: 'มี RCT บางชุด — ผลลัพธ์ไม่สม่ำเสมอเท่า creatine/caffeine' },
});

add({
  id: 'sodium-bicarbonate', category: 'supplement', subcategory: 'ergogenic', secondary: true,
  names: { th: null, en: 'Sodium bicarbonate', aliases: ['baking soda', 'NaHCO3'] },
  source: { kind: 'dietary', organsTh: [], organsEn: [], anatomyIds: [], note: null },
  mechanism: { receptors: [], enzymes: [], pathways: ['extracellular buffering'], summaryTh: 'สาร buffering นอกเซลล์; หลักฐานปานกลางในงานความเข้มสูงช่วงสั้น บริบทจำกัด' },
  evidence: { level: 'rct', note: 'GI side effects พบบ่อย — ไม่มีคำแนะนำการใช้ในที่นี้' },
  healthRisks: {
    risksTh: ['อาการทางเดินอาหาร'],
    contraindicationsTh: [],
    monitoringConceptsTh: [],
    notMedicalAdvice: true,
  },
});

/* ───────── F. Pharmacology ───────── */

const pharmCaveat = 'ไม่ใช่คำแนะนำทางการแพทย์ — ฮอร์โมนและยาฮอร์โมนจากภายนอกต้องอยู่ภายใต้การดูแลของแพทย์ ไม่มีขนาดยา/ตารางฉีด/cycling/แหล่งซื้อในหน้านี้';

add({
  id: 'aas-class', category: 'pharmacology', subcategory: 'aas',
  className: 'Androgens / anabolic-androgenic steroids (AAS)',
  legalMedicalCaveat: pharmCaveat,
  names: { th: 'สเตียรอยด์อนาโบลิก-แอนโดรเจนิก (คลาส)', en: 'Anabolic-androgenic steroids', aliases: ['AAS', 'anabolic steroids', 'testosterone esters', 'Testoviron (trade name example)'] },
  source: { kind: 'exogenous', organsTh: [], organsEn: [], anatomyIds: [], note: 'เภสัชวิทยาเชิงการศึกษา — อธิบายเป็นคลาส' },
  mechanism: {
    receptors: [{ nameEn: 'Androgen receptor', internalRef: 'androgen-receptor', note: null }],
    enzymes: [], pathways: ['AR signaling', 'HPG suppression', 'aromatization / 5α-reduction of some compounds'],
    summaryTh: 'คลาสสารที่ออกฤทธิ์แอนโดรเจน/อนาโบลิกผ่าน AR; เอสเทอร์ของ testosterone (เช่น testosterone enanthate) เป็นตัวอย่างในคลาส — ไม่ใช่คำสั่งใช้',
  },
  pharmacology: {
    class: 'AAS',
    mechanism: 'จับ AR → ผล anabolic/androgenic; กดแกน HPG; บางตัวแปลงเป็น estradiol หรือ DHT',
    risks: ['erythrocytosis', 'dyslipidemia', 'HPG suppression / infertility', 'hepatotoxicity (บางรูปแบบรับประทาน)', 'cardiovascular concerns'],
    monitoringConcepts: ['HCT', 'estradiol', 'lipids', 'PSA', 'LH/FSH / fertility discussion'],
  },
  healthRisks: {
    risksTh: ['เม็ดเลือดแดงข้น', 'ไขมันผิดปกติ', 'กด HPG/ภาวะเจริญพันธุ์', 'ความเสี่ยงตับ (บางรูปแบบ)', 'ประเด็นหัวใจ-หลอดเลือด'],
    contraindicationsTh: ['ตามตำรา/แนวทาง — ให้แพทย์ประเมิน'],
    monitoringConceptsTh: ['แนวคิดเฝ้าติดตาม: HCT, E2, lipids, PSA, fertility — ไม่ใช่วิธีทำด้วยตนเอง'],
    notMedicalAdvice: true,
  },
  evidence: { level: 'textbook-consensus', note: 'กลไก textbook; ความเสี่ยงอิง guideline/observational' },
});

add({
  id: 'aromatase-inhibitors', category: 'pharmacology', subcategory: 'ai',
  className: 'Aromatase inhibitors (AI)',
  legalMedicalCaveat: pharmCaveat,
  names: { th: 'ยาต้านอะโรมาเทส (คลาส)', en: 'Aromatase inhibitors', aliases: ['AI', 'anastrozole', 'letrozole', 'exemestane'] },
  source: { kind: 'exogenous', organsTh: [], organsEn: [], anatomyIds: [], note: null },
  mechanism: {
    receptors: [], enzymes: [{ nameEn: 'Aromatase (CYP19A1)', note: 'ยับยั้งการแปลง androgen → estrogen' }],
    pathways: ['estrogen synthesis blockade'],
    summaryTh: 'คลาสที่ยับยั้งเอนไซม์ aromatase ลดการสร้าง estradiol — ใช้ในบริบทมะเร็งเต้านมตามข้อบ่งชี้ทางการแพทย์',
  },
  pharmacology: {
    class: 'AI',
    mechanism: 'ยับยั้ง CYP19A1 → ลด estradiol',
    risks: ['อาการขาดเอสโตรเจน', 'ผลต่อกระดูก/ไขมัน (บริบท therapeutic)'],
    monitoringConcepts: ['estradiol', 'bone health discussion', 'lipids'],
  },
  healthRisks: {
    risksTh: ['อาการจากเอสโตรเจนต่ำ', 'ประเด็นกระดูกและเมแทบอลิก'],
    contraindicationsTh: [],
    monitoringConceptsTh: ['แนวคิด: estradiol และสุขภาพกระดูก — ภายใต้แพทย์'],
    notMedicalAdvice: true,
  },
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'serms', category: 'pharmacology', subcategory: 'serm',
  className: 'Selective estrogen receptor modulators (SERMs)',
  legalMedicalCaveat: pharmCaveat,
  names: { th: 'SERM (คลาส)', en: 'Selective estrogen receptor modulators', aliases: ['SERM', 'tamoxifen', 'clomifene', 'clomiphene', 'raloxifene'] },
  source: { kind: 'exogenous', organsTh: [], organsEn: [], anatomyIds: [], note: null },
  mechanism: {
    receptors: [{ nameEn: 'Estrogen receptor', internalRef: 'estrogen-receptor', note: 'agonist/antagonist ตามเนื้อเยื่อ' }],
    enzymes: [], pathways: ['tissue-selective ER modulation'],
    summaryTh: 'ปรับการส่งสัญญาณ ER แบบเลือกเนื้อเยื่อ; ใช้ในข้อบ่งชี้ทางการแพทย์หลายแบบ — ไม่ใช่โปรโตคอลฟื้นฟูฮอร์โมนในที่นี้',
  },
  pharmacology: {
    class: 'SERM',
    mechanism: 'modulate ER activity tissue-selectively',
    risks: ['thromboembolism risk (บางตัว)', 'visual symptoms (บางตัว)', 'hot flashes'],
    monitoringConcepts: ['symptom review', 'clot risk factors'],
  },
  healthRisks: {
    risksTh: ['ความเสี่ยงลิ่มเลือด (บางตัว)', 'อาการร้อนวูบ', 'อาการทางตา (บางตัว)'],
    contraindicationsTh: [],
    monitoringConceptsTh: ['แนวคิดปัจจัยเสี่ยงลิ่มเลือด — ภายใต้แพทย์'],
    notMedicalAdvice: true,
  },
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: '5ari', category: 'pharmacology', subcategory: '5ari',
  className: '5α-reductase inhibitors (5-ARI)',
  legalMedicalCaveat: pharmCaveat,
  names: { th: 'ยาต้าน 5α-reductase (คลาส)', en: '5α-reductase inhibitors', aliases: ['5-ARI', 'finasteride', 'dutasteride'] },
  source: { kind: 'exogenous', organsTh: [], organsEn: [], anatomyIds: [], note: null },
  mechanism: {
    receptors: [], enzymes: [{ nameEn: '5α-reductase', gene: 'SRD5A1/SRD5A2', note: 'ลดการแปลง testosterone → DHT' }],
    pathways: ['DHT suppression'],
    summaryTh: 'ยับยั้งการสร้าง DHT; ใช้ในข้อบ่งชี้ต่อมลูกหมาก/ผมร่วงตามแพทย์',
  },
  pharmacology: {
    class: '5-ARI',
    mechanism: 'block SRD5A → lower DHT',
    risks: ['sexual side effects in some users', 'PSA interpretation changes'],
    monitoringConcepts: ['PSA interpretation', 'sexual function symptoms'],
  },
  healthRisks: {
    risksTh: ['ผลข้างเคียงทางเพศในบางราย', 'การตีความ PSA เปลี่ยน'],
    contraindicationsTh: [],
    monitoringConceptsTh: ['แนวคิด: PSA และการทำงานทางเพศ — ภายใต้แพทย์'],
    notMedicalAdvice: true,
  },
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'gh-related-rx', category: 'pharmacology', subcategory: 'gh',
  className: 'GH-related pharmacology',
  legalMedicalCaveat: pharmCaveat,
  names: { th: 'เภสัชวิทยาเกี่ยวข้องโกรทฮอร์โมน (คลาส)', en: 'GH-related pharmacology', aliases: ['somatropin', 'recombinant hGH', 'GH secretagogues'] },
  source: { kind: 'exogenous', organsTh: [], organsEn: [], anatomyIds: [], note: null },
  mechanism: {
    receptors: [{ nameEn: 'GHR', internalRef: 'growth-hormone', note: null }],
    enzymes: [], pathways: ['GH–IGF-1 axis'],
    summaryTh: 'รวม recombinant GH และสารกระตุ้นการหลั่ง GH — อธิบายกลไก/ความเสี่ยงเท่านั้น ไม่มีวิธีใช้',
  },
  pharmacology: {
    class: 'GH-related',
    mechanism: 'activate GH pathway → raise IGF-1',
    risks: ['edema', 'insulin resistance / hyperglycemia', 'carpal tunnel-like symptoms'],
    monitoringConcepts: ['IGF-1', 'glucose / HbA1c', 'edema / soft-tissue symptoms'],
  },
  healthRisks: {
    risksTh: ['บวม', 'ดื้ออินซูลิน/น้ำตาลสูง', 'อาการเส้นประสาทกดทับ'],
    contraindicationsTh: [],
    monitoringConceptsTh: ['แนวคิด: IGF-1, กลูโคส — ภายใต้แพทย์'],
    notMedicalAdvice: true,
  },
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'insulin-rx', category: 'pharmacology', subcategory: 'insulin',
  className: 'Insulin (therapeutic)',
  legalMedicalCaveat: pharmCaveat,
  names: { th: 'อินซูลินเพื่อการรักษา (คลาส)', en: 'Therapeutic insulin', aliases: ['insulin therapy'] },
  source: { kind: 'exogenous', organsTh: [], organsEn: [], anatomyIds: [], note: null },
  mechanism: {
    receptors: [{ nameEn: 'Insulin receptor', internalRef: 'insulin-receptor', note: null }],
    enzymes: [], pathways: ['glucose disposal'],
    summaryTh: 'อินซูลินภายนอกลดกลูโคสในเลือด — ความเสี่ยงหลักคือ hypoglycemia; ไม่มีขนาดยาในหน้านี้',
  },
  pharmacology: {
    class: 'Insulin',
    mechanism: 'activate insulin receptor → lower blood glucose',
    risks: ['hypoglycemia (สามารถรุนแรงได้)', 'weight gain'],
    monitoringConcepts: ['glucose', 'hypoglycemia symptoms', 'HbA1c in diabetes care'],
  },
  healthRisks: {
    risksTh: ['น้ำตาลต่ำรุนแรงได้', 'น้ำหนักขึ้น'],
    contraindicationsTh: [],
    monitoringConceptsTh: ['แนวคิด: กลูโคสและอาการ hypoglycemia — ภายใต้แพทย์เท่านั้น'],
    notMedicalAdvice: true,
  },
  evidence: { level: 'textbook-consensus', note: null },
});

add({
  id: 'thyroid-rx', category: 'pharmacology', subcategory: 'thyroid',
  className: 'Thyroid hormone (therapeutic)',
  legalMedicalCaveat: pharmCaveat,
  names: { th: 'ฮอร์โมนไทรอยด์เพื่อการรักษา (คลาส)', en: 'Therapeutic thyroid hormone', aliases: ['levothyroxine', 'liothyronine', 'T4 therapy', 'T3 therapy'] },
  source: { kind: 'exogenous', organsTh: [], organsEn: [], anatomyIds: ['glandula-thyroidea'], note: 'ลิงก์ anatomy ไปต่อมไทรอยด์เพื่อบริบทอวัยวะ ไม่ใช่แหล่งยา' },
  mechanism: {
    receptors: [{ nameEn: 'Thyroid hormone receptors', note: null }],
    enzymes: [], pathways: ['HPT axis suppression when exogenous'],
    summaryTh: 'เลโวไทรอกซิน (T4) / ไลโอไธโรนีน (T3) ใช้ทดแทนตามข้อบ่งชี้ — การใช้โดยไม่มีแพทย์เสี่ยง thyrotoxicosis',
  },
  pharmacology: {
    class: 'Thyroid hormone',
    mechanism: 'replace/suppress via T4/T3 receptor signaling',
    risks: ['iatrogenic thyrotoxicosis', 'arrhythmia risk', 'bone loss with excess'],
    monitoringConcepts: ['TSH', 'free T4/T3', 'heart symptoms'],
  },
  healthRisks: {
    risksTh: ['ภาวะไทรอยด์เป็นพิษจากการใช้เกิน', 'หัวใจเต้นผิดจังหวะ', 'กระดูกบางเมื่อเกิน'],
    contraindicationsTh: [],
    monitoringConceptsTh: ['แนวคิด: TSH, free T4/T3 — ภายใต้แพทย์'],
    notMedicalAdvice: true,
  },
  evidence: { level: 'textbook-consensus', note: null },
  anatomyLinks: [ANAT.thyroid],
});

/* ───────── Edges ───────── */

const edges = [
  { from: 'testosterone', to: 'estradiol', type: 'converts-to', via: 'CYP19A1 (aromatase)', evidence: 'textbook-consensus', verified: false },
  { from: 'testosterone', to: 'dihydrotestosterone', type: 'converts-to', via: 'SRD5A1/SRD5A2 (5α-reductase)', evidence: 'textbook-consensus', verified: false },
  { from: 'testosterone', to: 'androgen-receptor', type: 'binds', evidence: 'textbook-consensus', verified: false },
  { from: 'dihydrotestosterone', to: 'androgen-receptor', type: 'binds', evidence: 'textbook-consensus', verified: false },
  { from: 'estradiol', to: 'estrogen-receptor', type: 'binds', evidence: 'textbook-consensus', verified: false },
  { from: 'shbg', to: 'testosterone', type: 'binds', note: 'carrier — ลด free fraction', evidence: 'textbook-consensus', verified: false },
  { from: 'gnrh', to: 'lh', type: 'stimulates', evidence: 'textbook-consensus', verified: false },
  { from: 'gnrh', to: 'fsh', type: 'stimulates', evidence: 'textbook-consensus', verified: false },
  { from: 'lh', to: 'testosterone', type: 'stimulates', evidence: 'textbook-consensus', verified: false },
  { from: 'testosterone', to: 'hpg-axis', type: 'feedback', sign: '-', note: 'กด GnRH/LH', evidence: 'textbook-consensus', verified: false },
  { from: 'estradiol', to: 'hpg-axis', type: 'feedback', sign: '-', evidence: 'textbook-consensus', verified: false },
  { from: 'crh', to: 'acth', type: 'stimulates', evidence: 'textbook-consensus', verified: false },
  { from: 'acth', to: 'cortisol', type: 'stimulates', evidence: 'textbook-consensus', verified: false },
  { from: 'cortisol', to: 'hpa-axis', type: 'feedback', sign: '-', evidence: 'textbook-consensus', verified: false },
  { from: 'cortisol', to: 'glucocorticoid-receptor', type: 'binds', evidence: 'textbook-consensus', verified: false },
  { from: 'trh', to: 'tsh', type: 'stimulates', evidence: 'textbook-consensus', verified: false },
  { from: 'tsh', to: 'thyroxine-t4', type: 'stimulates', evidence: 'textbook-consensus', verified: false },
  { from: 'tsh', to: 'triiodothyronine-t3', type: 'stimulates', evidence: 'textbook-consensus', verified: false },
  { from: 'thyroxine-t4', to: 'triiodothyronine-t3', type: 'converts-to', via: 'deiodinases', evidence: 'textbook-consensus', verified: false },
  { from: 'thyroxine-t4', to: 'hpt-axis', type: 'feedback', sign: '-', evidence: 'textbook-consensus', verified: false },
  { from: 'triiodothyronine-t3', to: 'hpt-axis', type: 'feedback', sign: '-', evidence: 'textbook-consensus', verified: false },
  { from: 'ghrh', to: 'growth-hormone', type: 'stimulates', evidence: 'textbook-consensus', verified: false },
  { from: 'somatostatin', to: 'growth-hormone', type: 'inhibits', evidence: 'textbook-consensus', verified: false },
  { from: 'growth-hormone', to: 'igf-1', type: 'stimulates', note: 'ผ่านตับเป็นหลัก', evidence: 'textbook-consensus', verified: false },
  { from: 'igf-1', to: 'akt', type: 'stimulates', evidence: 'mechanistic', verified: false },
  { from: 'insulin', to: 'glucagon', type: 'inhibits', note: 'counter-regulatory', evidence: 'textbook-consensus', verified: false },
  { from: 'insulin', to: 'insulin-receptor', type: 'binds', evidence: 'textbook-consensus', verified: false },
  { from: 'insulin', to: 'mtor', type: 'stimulates', note: 'เชิงกลไก (via PI3K/Akt)', evidence: 'mechanistic', verified: false },
  { from: 'pi3k', to: 'akt', type: 'stimulates', evidence: 'mechanistic', verified: false },
  { from: 'akt', to: 'mtor', type: 'stimulates', evidence: 'mechanistic', verified: false },
  { from: 'akt', to: 'foxo', type: 'inhibits', evidence: 'mechanistic', verified: false },
  { from: 'ampk', to: 'mtor', type: 'inhibits', evidence: 'textbook-consensus', verified: false },
  { from: 'ampk', to: 'pgc1a', type: 'stimulates', evidence: 'mechanistic', verified: false },
  { from: 'leucine', to: 'mtor', type: 'stimulates', evidence: 'rct', verified: false },
  { from: 'protein-dietary', to: 'leucine', type: 'cofactor', note: 'แหล่งลิวซีนหลัก', evidence: 'textbook-consensus', verified: false },
  { from: 'eaa', to: 'mtor', type: 'stimulates', evidence: 'rct', verified: false },
  { from: 'myostatin', to: 'satellite-cells', type: 'inhibits', note: 'ยับยั้งการโตของกล้ามเนื้อ', evidence: 'textbook-consensus', verified: false },
  { from: 'caffeine', to: 'adenosine', type: 'inhibits', note: 'receptor antagonist', evidence: 'textbook-consensus', verified: false },
  { from: 'whey-protein', to: 'protein-dietary', type: 'cofactor', note: 'รูปเสริมของโปรตีนอาหาร', evidence: 'textbook-consensus', verified: false },
  { from: 'iodine', to: 'thyroxine-t4', type: 'cofactor', evidence: 'textbook-consensus', verified: false },
  { from: 'aas-class', to: 'androgen-receptor', type: 'binds', evidence: 'textbook-consensus', verified: false },
  { from: 'aas-class', to: 'hpg-axis', type: 'inhibits', note: 'HPG suppression (เชิงกลไก)', evidence: 'textbook-consensus', verified: false },
  { from: 'aromatase-inhibitors', to: 'estradiol', type: 'inhibits', via: 'CYP19A1', evidence: 'textbook-consensus', verified: false },
  { from: 'serms', to: 'estrogen-receptor', type: 'regulates', evidence: 'textbook-consensus', verified: false },
  { from: '5ari', to: 'dihydrotestosterone', type: 'inhibits', via: 'SRD5A', evidence: 'textbook-consensus', verified: false },
  { from: 'gh-related-rx', to: 'growth-hormone', type: 'stimulates', note: 'หรือทดแทน — เชิงกลไก', evidence: 'textbook-consensus', verified: false },
  { from: 'insulin-rx', to: 'insulin-receptor', type: 'binds', evidence: 'textbook-consensus', verified: false },
  { from: 'thyroid-rx', to: 'hpt-axis', type: 'feedback', sign: '-', note: 'exogenous T4/T3 กด TSH', evidence: 'textbook-consensus', verified: false },
  { from: 'carbohydrate', to: 'insulin', type: 'stimulates', evidence: 'textbook-consensus', verified: false },
  { from: 'creatine', to: 'mtor', type: 'regulates', note: 'สนับสนุนงานฝึก — ไม่ใช่ตัวกระตุ้น mTOR โดยตรงหลัก', evidence: 'mechanistic', verified: false },
];

/* ───────── Write files ───────── */

for (const e of entries) {
  const fp = path.join(ENT, `${e.id}.json`);
  fs.writeFileSync(fp, `${JSON.stringify(e, null, 2)}\n`);
}

const ids = entries.map((e) => e.id).sort();
fs.writeFileSync(path.join(OUT, 'manifest.json'), `${JSON.stringify({
  schemaVersion: 1,
  build: 394,
  titleTh: 'ดัชนีเคมีและสรีรวิทยา',
  titleEn: 'Chem & Physiology Learning Index',
  entries: ids,
  edges: 'edges/edges.json',
  categories: 'categories.json',
}, null, 2)}\n`);

fs.writeFileSync(path.join(EDGES, 'edges.json'), `${JSON.stringify({
  schemaVersion: 1,
  note: 'แหล่งความจริงของความสัมพันธ์ (source of truth). verified:false จนกว่าจะตรวจตำรา/ฐานข้อมูลจริง',
  edges,
}, null, 2)}\n`);

fs.writeFileSync(path.join(OUT, 'categories.json'), `${JSON.stringify({
  schemaVersion: 1,
  categories: [
    { id: 'hormone', order: 1, labelTh: 'ฮอร์โมน', labelEn: 'Hormones', letter: 'A' },
    { id: 'signaling', order: 2, labelTh: 'วิถีสัญญาณ', labelEn: 'Signaling', letter: 'B' },
    { id: 'neurotransmitter', order: 3, labelTh: 'สารสื่อประสาท', labelEn: 'Neurotransmitters', letter: 'C' },
    { id: 'nutrient', order: 4, labelTh: 'สารอาหาร', labelEn: 'Nutrients', letter: 'D' },
    { id: 'supplement', order: 5, labelTh: 'อาหารเสริม', labelEn: 'Supplements', letter: 'E' },
    { id: 'pharmacology', order: 6, labelTh: 'เภสัชวิทยา', labelEn: 'Pharmacology', letter: 'F' },
  ],
}, null, 2)}\n`);

fs.copyFileSync(
  path.join(ROOT, '.tmp-artifacts/chem-plan/schema.example.json'),
  path.join(OUT, 'schema.example.json'),
);

fs.writeFileSync(path.join(OUT, 'README.md'), `# Chem & physiology learning index (\`frontend/data/chem/\`)

Read-only academic reference for \`chem.html\`. **Edit JSON only** to add content.

## Layout
- \`manifest.json\` — list of entry ids + pointer to edges
- \`entries/<id>.json\` — one entry per file (\`id\` = filename)
- \`edges/edges.json\` — relationship source of truth
- \`categories.json\` — UI labels for categories A–F
- \`schema.example.json\` — empty template

## HOW-TO-ADD
1. Copy \`schema.example.json\` → \`entries/<new-id>.json\`
2. Fill required fields: \`id\`, \`schemaVersion\`, \`category\`, \`names.en\`, \`identifiers\`, \`evidence\`, \`verified\`
3. Official ids (PubChem/UniProt/HGNC/CAS/ChEBI): leave \`null\` unless verified
4. No numeric lab ranges; no dosing / cycling / sourcing
5. Anatomy links: only Latin/TA2 ids that exist under \`frontend/data/anatomy/\` (currently e.g. \`glandula-thyroidea\`, \`hepar\`, \`gaster\`, \`visceral-adipose-tissue\`). Otherwise \`anatomyId: null\` + note
6. Add \`id\` to \`manifest.json\` → \`entries[]\`
7. Add relationships to \`edges/edges.json\`

Do not invent identifiers, Thai names, PMIDs, DOIs, or URLs.
`);

console.log(`Wrote ${entries.length} entries + edges (${edges.length}) to ${OUT}`);
const byCat = {};
for (const e of entries) byCat[e.category] = (byCat[e.category] || 0) + 1;
console.log(byCat);
