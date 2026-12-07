#!/usr/bin/env node
/**
 * Build the anatomy.html 3D model (Z-Anatomy, CC BY-SA 4.0) and frontend/data/anatomy/model-map.json.
 *
 *   node scripts/anatomy-model-build.mjs [--blender] [--src ~/anatomy-src] [--tools ~/anatomy-src/tools]
 *
 * 1. --blender: run scripts/anatomy-model-build.py (FBX → decimated raw GLBs + build-meta.json in <src>/build).
 * 2. gltf-transform meshopt (quantize + EXT_meshopt_compression) → frontend/models/anatomy/*.glb.
 * 3. Map every muscle node (Latin name, ".l"/".r") to a JSON muscle id (+ head/part), region and layer.
 * Raw sources and intermediates stay outside the repo.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, statSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, def) => {
  const i = process.argv.indexOf(name);
  return (i > 0 ? process.argv[i + 1] : def).replace(/^~/, homedir());
};
const SRC = arg('--src', '~/anatomy-src');
const TOOLS = arg('--tools', '~/anatomy-src/tools');
const BUILD = join(SRC, 'build');
const BLENDER = process.env.BLENDER || '/opt/homebrew/bin/blender';
const OUT_MODELS = join(ROOT, 'frontend/models/anatomy');
const DATA = join(ROOT, 'frontend/data/anatomy');

const FILES = [
  { key: 'shell', raw: 'muscles-shell.raw.glb', out: 'muscles-shell.glb', label: 'superficial muscles' },
  { key: 'skeleton', raw: 'skeleton.raw.glb', out: 'skeleton.glb', label: 'skeleton' },
  { key: 'deep', raw: 'muscles-deep.raw.glb', out: 'muscles-deep.glb', label: 'deep muscles' },
];

/** Structures that are not part of a single JSON muscle even though they sit under one in the FBX tree. */
const NO_MAP = new Set([
  'Iliotibial tract', 'Calcaneal tendon', 'Inguinal ligament', 'Linea alba', 'Posterior layer of thoracolumbar fascia',
  'Palmar aponeurosis', 'Epicranial aponeurosis', 'Tendinous arch of levator ani',
]);

/** FBX group → region id for meshes without a JSON entry (first match along the path wins). */
const GROUP_REGION = [
  ['Scapulohumeral muscles', 'shoulders'],
  ['Muscles of upper limb', 'arms'],
  ['Fasciae of upper limb', 'arms'],
  ['Muscles of lower limb', 'legs-and-glutes'],
  ['Muscles of thorax', 'chest'],
  ['Thoracic part of muscular system', 'chest'],
  ['Muscles of abdomen', 'core'],
  ['Abdominal part of muscular system', 'core'],
  ['Pelvic part of muscular system', 'core'],
  ['Thoracolumbar fascia', 'back'],
  ['Dorsal part of muscular system', 'back'],
  ['Muscles of neck', 'neck'],
  ['Cervical part of muscular system', 'neck'],
  // head muscles: no region id in regions.json → region null (shown with "ทั้งหมด" only)
  ['Cranial part of muscular system', null],
];

function norm(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[()]/g, ' ')
    .replace(/\b(muscles?|musculus|musculi|the)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function loadMuscles() {
  const manifest = JSON.parse(readFileSync(join(DATA, 'manifest.json'), 'utf8'));
  const muscles = [];
  for (const file of manifest.files) {
    const doc = JSON.parse(readFileSync(join(DATA, file), 'utf8'));
    if (doc.kind !== 'muscle') continue;
    for (const [id, e] of Object.entries(doc.entries)) muscles.push({ id, ...e });
  }
  return muscles;
}

function buildIndex(muscles) {
  const whole = new Map();
  const parts = new Map();
  for (const m of muscles) {
    for (const n of [m.names.english, m.names.latin]) if (n) whole.set(norm(n), m.id);
    for (const p of [...(m.heads || []), ...(m.members || [])]) {
      if (p.english && !/\b(head|part)\b/i.test(p.english)) parts.set(norm(p.english), m.id);
      if (p.latin && /^musculus /i.test(p.latin)) parts.set(norm(p.latin), m.id);
    }
  }
  return { whole, parts };
}

function matchNode(node, index) {
  if (NO_MAP.has(node.en)) return { id: null, part: null, via: 'excluded' };
  const ofm = /^(.*?)\b(head|part|belly|portion)s? of (.+)$/i.exec(node.en);
  const cands = [{ s: node.en, part: null }];
  if (ofm) cands.push({ s: ofm[3], part: node.en });
  for (const g of node.grp || []) cands.push({ s: g, part: node.en, group: true });
  for (const c of cands) {
    const k = norm(c.s);
    if (index.whole.has(k)) return { id: index.whole.get(k), part: c.part, via: c.group ? 'group' : (c.part ? 'of' : 'name') };
    if (index.parts.has(k)) return { id: index.parts.get(k), part: node.en, via: 'member' };
  }
  return { id: null, part: null, via: 'none' };
}

function groupRegion(node) {
  for (const [g, r] of GROUP_REGION) if ((node.grp || []).includes(g)) return r;
  return null;
}

function main() {
  if (process.argv.includes('--blender')) {
    execFileSync(BLENDER, ['-b', '--python-exit-code', '1', '--python', join(ROOT, 'scripts/anatomy-model-build.py'), '--', SRC, BUILD], { stdio: 'inherit' });
  }
  mkdirSync(OUT_MODELS, { recursive: true });
  const gt = join(TOOLS, 'node_modules/.bin/gltf-transform');
  const files = {};
  for (const f of FILES) {
    const raw = join(BUILD, f.raw);
    const out = join(OUT_MODELS, f.out);
    execFileSync(gt, ['meshopt', raw, out, '--level', 'medium', '--quantize-normal', '12'], { stdio: 'pipe' });
    files[f.key] = { url: `models/anatomy/${f.out}`, bytes: statSync(out).size, rawBytes: statSync(raw).size, hash: createHash('sha256').update(readFileSync(out)).digest('hex').slice(0, 12), label: f.label };
  }

  const meta = JSON.parse(readFileSync(join(BUILD, 'build-meta.json'), 'utf8'));
  const muscles = loadMuscles();
  const byId = new Map(muscles.map((m) => [m.id, m]));
  const index = buildIndex(muscles);
  const nodes = {};
  const tris = { shell: 0, deep: 0, skeleton: 0 };
  const via = {};
  for (const n of meta.nodes) {
    if (n.kind === 'bone') { tris.skeleton += n.tris; continue; }
    tris[n.layer] += n.tris;
    const m = matchNode(n, index);
    via[m.via] = (via[m.via] || 0) + 1;
    const rec = byId.get(m.id);
    const region = rec ? rec.region : groupRegion(n);
    nodes[n.node] = { id: m.id, part: m.part, region, layer: n.layer };
  }
  for (const k of Object.keys(files)) files[k].tris = tris[k];
  const covered = new Set(Object.values(nodes).map((n) => n.id).filter(Boolean));
  const missing = muscles.filter((m) => !covered.has(m.id)).map((m) => m.id);
  const out = {
    schema: 1,
    generatedBy: 'scripts/anatomy-model-build.mjs',
    source: {
      name: 'Z-Anatomy (models derived from BodyParts3D)',
      url: 'https://github.com/LluisV/Z-Anatomy/tree/PC-Version/Resources/Models/FBX',
      license: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
      attribution: '"Z-Anatomy" – CC BY-SA 4.0; "BodyParts3D" – The Database Center for Life Science (DBCLS) – CC BY 4.0. Decimated, recoloured and compressed for P-Note.',
      files: ['MuscularSystem100.fbx', 'SkeletalSystem100.fbx', 'Translations0.txt'],
    },
    files,
    coverage: { jsonMuscles: muscles.length, matched: covered.size, missing },
    nodes: Object.fromEntries(Object.entries(nodes).sort(([a], [b]) => a.localeCompare(b))),
  };
  writeFileSync(join(DATA, 'model-map.json'), JSON.stringify(out, null, 1) + '\n');
  const total = Object.values(files).reduce((s, f) => s + f.bytes, 0);
  console.log(JSON.stringify({ files, totalBytes: total, coverage: out.coverage, matchVia: via }, null, 1));
  if (!existsSync(join(OUT_MODELS, 'LICENSE.md'))) console.warn('frontend/models/anatomy/LICENSE.md missing');
}

main();
