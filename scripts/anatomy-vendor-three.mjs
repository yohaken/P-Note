#!/usr/bin/env node
/**
 * Rebuild frontend/vendor/three/r187/three-anatomy.min.js: one tree-shaken ESM bundle of
 * three@0.187.0 + OrbitControls + GLTFLoader + RoomEnvironment + meshopt decoder for anatomy.html.
 * A single file keeps one module identity for `three` without an import map (CSP has no inline scripts).
 *
 *   TOOLS=~/anatomy-src/tools node scripts/anatomy-vendor-three.mjs
 *
 * TOOLS = a scratch dir with `npm i three@0.187.0 esbuild` (kept outside the repo).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, copyFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TOOLS = (process.env.TOOLS || join(homedir(), 'anatomy-src/tools')).replace(/^~/, homedir());
const THREE = join(TOOLS, 'node_modules/three');
const version = JSON.parse(readFileSync(join(THREE, 'package.json'), 'utf8')).version;
if (version !== '0.187.0') throw new Error(`expected three@0.187.0, found ${version}`);

const OUT_DIR = join(ROOT, 'frontend/vendor/three/r187');
mkdirSync(OUT_DIR, { recursive: true });
const entry = join(TOOLS, 'three-anatomy-entry.js');
writeFileSync(entry, [
  "export { WebGLRenderer, Scene, PerspectiveCamera, Vector2, Vector3, Vector4, Matrix3, Matrix4, Quaternion, Box3, Sphere, Ray, Raycaster,",
  "  Color, MathUtils, BufferGeometry, BufferAttribute, Mesh, Group, MeshPhysicalMaterial, MeshStandardMaterial, DataTexture,",
  "  DirectionalLight, HemisphereLight, AmbientLight, PMREMGenerator, ACESFilmicToneMapping, AgXToneMapping, NeutralToneMapping,",
  "  SRGBColorSpace, RGBAFormat, FloatType, UnsignedByteType, NearestFilter, DoubleSide, FrontSide, Spherical, Clock } from 'three';",
  "export { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';",
  "export { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';",
  "export { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';",
  "export { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';",
  '',
].join('\n'));

const copyright = (/Copyright[^\n]*/.exec(readFileSync(join(THREE, 'LICENSE'), 'utf8')) || ['Copyright three.js authors'])[0];
const banner = `/*! three.js r${version.split('.')[1]} (MIT) ${copyright} | addons: OrbitControls, GLTFLoader, RoomEnvironment | meshoptimizer decoder (MIT) Copyright Arseny Kapoulkine | see LICENSE-three.txt */`;
execFileSync(join(TOOLS, 'node_modules/.bin/esbuild'), [
  entry, '--bundle', '--format=esm', '--minify', '--target=es2020', '--legal-comments=eof', `--banner:js=${banner}`,
  `--outfile=${join(OUT_DIR, 'three-anatomy.min.js')}`,
], { stdio: 'inherit', cwd: TOOLS });

copyFileSync(join(THREE, 'LICENSE'), join(OUT_DIR, 'LICENSE-three.txt'));
writeFileSync(join(OUT_DIR, 'README.md'), [
  '# three.js for anatomy.html (vendored, pinned)',
  '',
  `- three@${version} (MIT, ${copyright.replace(/^Copyright\s*(©\s*)?/, '© ')}; see LICENSE-three.txt).`,
  '- Includes addons OrbitControls, GLTFLoader, RoomEnvironment and the meshoptimizer decoder',
  '  (`examples/jsm/libs/meshopt_decoder.module.js`, MIT, © Arseny Kapoulkine).',
  '- Built by `scripts/anatomy-vendor-three.mjs` (esbuild, ESM, minified). Do not edit by hand.',
  '- The directory name carries the version, so the URL never changes content.',
  '',
].join('\n'));
console.log('wrote', join(OUT_DIR, 'three-anatomy.min.js'));
