/**
 * anatomy.html 3D viewer: three.js scene, batched layers, striated muscle shader, picking, camera.
 *
 * Each GLB (one layer) keeps one node per muscle; on load we merge a layer into one geometry
 * (2 draw calls: opaque + ghost pass) and keep per-mesh index ranges for picking. Per-mesh
 * state (visible / ghost / highlight) lives in a small RGBA texture the shader reads, so
 * hide / fade / isolate / select never rebuild geometry. Rendering is on demand.
 */
import {
  WebGLRenderer, Scene, PerspectiveCamera, Vector2, Vector3, Matrix3, Box3, Sphere, Raycaster, Color,
  BufferGeometry, BufferAttribute, Mesh, MeshPhysicalMaterial, DataTexture, DirectionalLight,
  PMREMGenerator, NeutralToneMapping, SRGBColorSpace, RGBAFormat, FloatType, UnsignedByteType,
  NearestFilter, Spherical, OrbitControls, GLTFLoader, RoomEnvironment, MeshoptDecoder,
} from '../vendor/three/r187/three-anatomy.min.js';
import { fiberFrame } from './anatomy-fiber.js?v=403';

const STATE_W = 256;
const FOV = 30;
const TAU = Math.PI * 2;

const MUSCLE_FRAG_PARS = /* glsl */ `
uniform float uPass;
uniform float uStriate;
uniform float uBump;
uniform float uGhostAlpha;
uniform vec3 uTint;
uniform vec3 uCrown;
uniform vec3 uGroove;
uniform vec3 uTendon;
uniform vec3 uAlt;
uniform vec3 uAlt2;
uniform float uHeatOn;
uniform vec3 uHeatColors[4];
uniform vec3 uHeatRim;
uniform float uHeatDpr;
varying vec4 vHeat;
varying vec4 vQ;
varying vec4 vFib;
varying vec4 vState;
varying vec3 vInfo;
float pnHash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
vec2 pnStripe(float ph, float t, float seed) {
  float aa1 = 1.0 - smoothstep(0.7, 1.9, fwidth(ph));
  float ph2 = ph * 0.29 + sin(ph * 0.031 + seed) * 1.2;
  float aa2 = 1.0 - smoothstep(0.7, 1.9, fwidth(ph2));
  float id1 = floor(ph / 6.2831853);
  float id2 = floor(ph2 / 6.2831853);
  float d1 = 0.45 + 0.55 * sin(t * (60.0 + 40.0 * pnHash(id1 + seed)) + pnHash(id1 * 1.3 + seed) * 6.2831853);
  float d2 = 0.7 + 0.3 * sin(t * 18.0 + pnHash(id2 + seed) * 6.2831853);
  float f1 = sqrt(abs(sin(ph * 0.5)));
  float f2 = pow(abs(sin(ph2 * 0.5)), 0.3);
  float h = mix(1.0, f1, 0.6 * aa1 * d1) * mix(1.0, f2, 0.85 * aa2 * d2);
  float v = (pnHash(floor(ph2 / 6.2831853) + seed) - 0.5) * aa2 + (pnHash(floor(ph / 6.2831853) + seed * 7.0) - 0.5) * 0.4 * aa1;
  return vec2(h, v);
}
vec3 pnPerturb(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDir) {
  vec3 sx = normalize(dFdx(surf_pos));
  vec3 sy = normalize(dFdy(surf_pos));
  vec3 r1 = cross(sy, surf_norm);
  vec3 r2 = cross(surf_norm, sx);
  float det = dot(sx, r1) * faceDir;
  vec3 grad = sign(det) * (dHdxy.x * r1 + dHdxy.y * r2);
  return normalize(abs(det) * surf_norm - grad);
}
`;

const MUSCLE_COLOR = /* glsl */ `
  float pnW = smoothstep(0.3, 0.7, vInfo.y);
  float pnH = 1.0;
  if (uStriate > 0.5) {
    float seed = vInfo.x * 1.618;
    float sa;
    float sb;
    if (vFib.w > -1.5) {
      float tau = clamp(vQ.x / max(vFib.x, 1e-4), 0.0, 1.0);
      float k = 0.5 * (vFib.y + vFib.z) / mix(vFib.y, vFib.z, tau);
      sa = vQ.y * k;
      sb = vQ.z * k;
    } else {
      sa = length(vQ.yz);
      sb = sa;
    }
    float t = vQ.x;
    float kk = 6.2831853 / mix(0.0017, 0.0008, pnW);
    float wa = sin(t * 41.0 + seed) * 1.6 + sin(t * 113.0 + seed * 2.3) * 0.5;
    float wb = sin(t * 37.0 + seed * 1.7) * 1.6 + sin(t * 97.0 + seed) * 0.5;
    vec2 h1 = pnStripe(sa * kk + wa, t, seed);
    vec2 h2 = pnStripe(sb * kk + wb, t, seed + 17.0);
    float bl = smoothstep(0.2, 0.8, vQ.w);
    vec2 hv = mix(h2, h1, bl);
    pnH = mix(1.0, hv.x, mix(1.0, 0.35, pnW));
    vec3 base = mix(uGroove, uCrown, pnH);
    base *= 1.0 + 0.16 * hv.y * (1.0 - pnW);
    base *= 0.93 + 0.14 * pnHash(seed);
    diffuseColor.rgb = mix(base, uTendon * (0.92 + 0.08 * pnH), pnW);
  } else {
    vec3 bone = uCrown * (0.96 + 0.08 * pnHash(vInfo.x));
    bone = mix(bone, uAlt, smoothstep(0.3, 0.7, vInfo.y));
    diffuseColor.rgb = mix(bone, uAlt2, smoothstep(0.3, 0.7, vInfo.z));
  }
  float pnSel = vState.b;
  bool pnHeat = uHeatOn > 0.5 && uStriate > 0.5;
  if (pnHeat) {
    int ht = int(vHeat.r * 255.0 + 0.5);
    vec3 hc = uHeatColors[0];
    if (ht == 2) hc = uHeatColors[1];
    else if (ht == 3) hc = uHeatColors[2];
    else if (ht == 4) hc = uHeatColors[3];
    diffuseColor.rgb = hc * (0.92 + 0.08 * pnH);
  } else {
    float pnLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
    diffuseColor.rgb = mix(diffuseColor.rgb, uTint * (0.3 + 2.2 * pnLuma), 0.82 * pnSel);
  }
`;

const MUSCLE_ROUGH = /* glsl */ `
  roughnessFactor = uStriate > 0.5 ? mix(mix(0.62, 0.44, pnH), 0.34, pnW) : mix(roughnessFactor, 0.3, smoothstep(0.3, 0.7, vInfo.y));
`;

const MUSCLE_NORMAL = /* glsl */ `
  if (uStriate > 0.5 && uBump > 0.0) {
    normal = pnPerturb(-vViewPosition, normal, vec2(dFdx(pnH), dFdy(pnH)) * uBump, faceDirection);
  }
`;

const MUSCLE_EMISSIVE = /* glsl */ `
  {
    float fr = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
    if (!pnHeat) totalEmissiveRadiance += uTint * pnSel * (0.04 + 0.5 * fr * fr);
  }
`;

const MUSCLE_HEAT_LIGHT = /* glsl */ `
  if (pnHeat) {
    vec3 hn = normalize(normal);
    float facing = abs(dot(hn, normalize(vViewPosition)));
    float keyLight = max(dot(hn, normalize(vec3(-0.35, 0.55, 0.76))), 0.0);
    float shade = 0.48 + 0.30 * sqrt(facing) + 0.27 * keyLight;
    outgoingLight = diffuseColor.rgb * shade * (0.90 + 0.10 * pnH);
    if (uPass < 0.5 && vState.g > 0.5 && vHeat.g <= 0.7) {
      float mutedLuma = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
      outgoingLight = mix(outgoingLight, vec3(mutedLuma), 0.18) * 0.88;
    }
    if (vHeat.g > 0.7) {
      float edge = 1.0 - facing;
      float rim = smoothstep(0.32, 0.52, edge);
      float phase = fract((gl_FragCoord.x - gl_FragCoord.y) / (18.0 * uHeatDpr));
      float stripe = 1.0 - smoothstep(0.045, 0.085, abs(phase - 0.5));
      outgoingLight = mix(outgoingLight, uHeatRim, max(rim, stripe * 0.65));
    }
  }
`;

const MUSCLE_GHOST = /* glsl */ `
  if (uPass > 0.5) {
    float gf = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
    if (pnHeat) {
      float ghostLuma = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
      gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(ghostLuma), 0.12);
      gl_FragColor.a = vHeat.b > 0.5 ? 0.18 + 0.30 * gf * gf : (vHeat.g > 0.7 ? 0.94 : 0.80 + 0.08 * gf);
    } else {
      gl_FragColor.a = uGhostAlpha + 0.45 * gf * gf;
      gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.75, 0.82, 0.86), 0.35);
    }
  }
`;

function makeMaterial(kind, pass, stateTex, fibTex, heatTex, heat) {
  const muscle = kind === 'muscle';
  const mat = new MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: muscle ? 0.55 : 0.62,
    metalness: 0,
    clearcoat: muscle ? 0.4 : 0.1,
    clearcoatRoughness: muscle ? 0.4 : 0.5,
    sheen: muscle ? 0.25 : 0,
    sheenRoughness: 0.55,
    sheenColor: new Color(0.9, 0.42, 0.36),
    transparent: pass === 1,
    depthWrite: pass === 0,
  });
  const uniforms = {
    uState: { value: stateTex },
    uFib: { value: fibTex },
    uHeat: { value: heatTex },
    uHeatOn: heat.on,
    uHeatColors: heat.colors,
    uHeatRim: heat.rim,
    uHeatDpr: heat.dpr,
    uPass: { value: pass },
    uStriate: { value: muscle ? 1 : 0 },
    uBump: { value: 1.35 },
    uGhostAlpha: { value: 0.05 },
    uTint: { value: new Color('#3fc8b8') },
    uCrown: { value: muscle ? new Color('#9c2a21') : new Color('#e2d4b8') },
    uGroove: { value: new Color('#440b08') },
    uTendon: { value: new Color('#cdc3b1') },
    uAlt: { value: new Color('#d3dde2') },
    uAlt2: { value: new Color('#f3eee2') },
  };
  mat.userData.uniforms = uniforms;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 aQ;
attribute vec3 aInfo;
uniform sampler2D uState;
uniform sampler2D uFib;
uniform sampler2D uHeat;
uniform float uPass;
uniform float uHeatOn;
uniform float uStriate;
varying vec4 vHeat;
varying vec4 vQ;
varying vec4 vFib;
varying vec4 vState;
varying vec3 vInfo;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
  {
    int pnId = int(aInfo.x + 0.5);
    ivec2 pnSt = ivec2(pnId % ${STATE_W}, pnId / ${STATE_W});
    vState = texelFetch(uState, pnSt, 0);
    vFib = texelFetch(uFib, pnSt, 0);
    vHeat = texelFetch(uHeat, pnSt, 0);
    vQ = aQ;
    vInfo = aInfo;
    bool pnGhost = vState.g > 0.5;
    // Render region-muted heatmap muscles with depth so overlapping layers do not mix tier colors.
    if (uHeatOn > 0.5 && uStriate > 0.5 && pnGhost && vHeat.b < 0.5) pnGhost = false;
    if (vState.r < 0.5 || (uPass < 0.5 ? pnGhost : !pnGhost)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    else if (vState.a > 0.5 && position.y < 1.165) gl_Position.z -= 0.0012 * gl_Position.w;
  }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${MUSCLE_FRAG_PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${MUSCLE_COLOR}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${MUSCLE_ROUGH}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${MUSCLE_NORMAL}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${MUSCLE_EMISSIVE}`)
      .replace('#include <opaque_fragment>', `${MUSCLE_HEAT_LIGHT}\n#include <opaque_fragment>\n${MUSCLE_GHOST}`);
  };
  mat.customProgramCacheKey = () => `pnote-anatomy-${kind}-${pass}`;
  return mat;
}

async function fetchBuffer(url, expected, onProgress) {
  const res = await fetch(url, { credentials: 'same-origin' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const total = Number(res.headers.get('content-length')) || expected || 0;
  if (!res.body || !total) {
    const buf = await res.arrayBuffer();
    onProgress(buf.byteLength, buf.byteLength);
    return buf;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.byteLength;
    onProgress(got, Math.max(total, got));
  }
  const out = new Uint8Array(got);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.byteLength; }
  return out.buffer;
}

const ease = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ onFrame?: () => void, onInteract?: () => void }} [hooks]
 */
export function createViewer(canvas, hooks = {}) {
  const maxDpr = Math.min(window.devicePixelRatio || 1, 2);
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  let dpr = maxDpr;
  renderer.setPixelRatio(dpr);

  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.02, 30);
  camera.position.set(0, 0.95, 4.4);
  scene.add(camera);
  const pmrem = new PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.42;
  const addLight = (color, intensity, x, y, z) => {
    const l = new DirectionalLight(color, intensity);
    l.position.set(x, y, z);
    camera.add(l);
    camera.add(l.target);
    l.target.position.set(0, 0, -4);
    return l;
  };
  addLight(0xfff1e6, 2.5, 2.4, 2.8, 2.2);
  addLight(0xc9dcff, 0.4, -3, 0.2, 1.2);
  addLight(0xffe2d6, 1.5, 0.6, 2.4, -5.5);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.rotateSpeed = 0.85;
  controls.zoomSpeed = 1.1;
  controls.panSpeed = 0.9;
  controls.screenSpacePanning = true;
  controls.zoomToCursor = true;
  controls.minDistance = 0.12;
  controls.maxDistance = 7;
  controls.target.set(0, 0.95, 0);

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);

  /** key → layer */
  const layers = new Map();
  /** unit key → { key, id, en, la, side, region, kind, meshes: rec[] } */
  const units = new Map();
  let bodyBox = null;
  /** mid-plane z of the body (|x| < 12 cm) per 2 cm height bin: front/back reference for framing */
  let torsoMid = null;
  const ui = {
    selected: [], part: null, partMatch: null, fiber: null,
    hidden: new Set(), ghost: new Set(), isolate: new Set(), region: null,
    forceShow: new Set(), hideWhenDeepOff: new Set(), pickPrefer: new Set(),
  };

  // ---------- render loop ----------
  let raf = 0;
  let dirty = true;
  let interacting = false;
  let tween = null;
  let lastFrame = 0;
  const frameTimes = [];
  let disposed = false;

  function requestRender() {
    dirty = true;
    if (!raf && !disposed) raf = requestAnimationFrame(frame);
  }
  function frame(now) {
    raf = 0;
    const tw = stepTween(now);
    const moved = tw ? false : controls.update();
    const shifting = stepOffset();
    const animating = tw || moved || interacting || shifting;
    if (animating || dirty) {
      renderer.render(scene, camera);
      dirty = false;
      if (lastFrame && now - lastFrame < 2000) {
        frameTimes.push(now - lastFrame);
        if (frameTimes.length > 240) frameTimes.shift();
        adaptDpr();
      }
      lastFrame = animating ? now : 0;
      hooks.onFrame?.();
    }
    if (animating && !raf) raf = requestAnimationFrame(frame);
  }
  function adaptDpr() {
    if (dpr <= 1) return;
    // very slow frames (software GL, weak GPU) drop after a few samples instead of 40
    const n = frameTimes.length >= 40 ? 40 : frameTimes.length >= 8 ? 8 : 0;
    if (!n) return;
    const recent = frameTimes.slice(-n).sort((a, b) => a - b);
    if (recent[n >> 1] > (n === 40 ? 36 : 120)) {
      dpr = Math.max(1, dpr - 0.5);
      heat.dpr.value = dpr;
      renderer.setPixelRatio(dpr);
      resize();
      frameTimes.length = 0;
    }
  }
  controls.addEventListener('change', requestRender);
  controls.addEventListener('start', () => { interacting = true; tween = null; hooks.onInteract?.(); requestRender(); });
  controls.addEventListener('end', () => { interacting = false; requestRender(); });

  const insets = { top: 0, bottom: 0, dy: 0, goal: 0 };
  function applyOffset() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    if (Math.abs(insets.dy) > 0.25) camera.setViewOffset(w, h, 0, insets.dy, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }
  function stepOffset() {
    const d = insets.goal - insets.dy;
    if (Math.abs(d) < 0.3) {
      if (insets.dy !== insets.goal) { insets.dy = insets.goal; applyOffset(); }
      return false;
    }
    insets.dy += d * 0.2;
    applyOffset();
    return true;
  }
  /** Screen bands (CSS px) covered by UI; the model centres in what is left. */
  function setInsets(top, bottom, { instant = false } = {}) {
    insets.top = top;
    insets.bottom = bottom;
    insets.goal = (bottom - top) / 2;
    if (instant) { insets.dy = insets.goal; applyOffset(); }
    requestRender();
  }
  function visibleFraction() {
    const h = canvas.clientHeight || window.innerHeight;
    return Math.max(0.3, (h - insets.top - insets.bottom) / Math.max(h, 1));
  }
  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(h, 1);
    applyOffset();
    requestRender();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  // ---------- camera ----------
  const tmpV = new Vector3();
  function sphericalOf(pos, target) {
    return new Spherical().setFromVector3(tmpV.copy(pos).sub(target));
  }
  function tweenTo(toTarget, toSph, ms = 650) {
    const from = sphericalOf(camera.position, controls.target);
    let dTheta = toSph.theta - from.theta;
    dTheta = ((dTheta + Math.PI) % TAU + TAU) % TAU - Math.PI;
    tween = {
      t0: performance.now(), ms,
      fromT: controls.target.clone(), toT: toTarget.clone(),
      from, dTheta, toPhi: toSph.phi, toR: toSph.radius,
    };
    requestRender();
  }
  function stepTween(now) {
    if (!tween) return false;
    const k = Math.min(1, (now - tween.t0) / tween.ms);
    const e = ease(k);
    const t = tween;
    controls.target.lerpVectors(t.fromT, t.toT, e);
    const s = new Spherical(
      t.from.radius + (t.toR - t.from.radius) * e,
      t.from.phi + (t.toPhi - t.from.phi) * e,
      t.from.theta + t.dTheta * e,
    );
    camera.position.setFromSpherical(s).add(controls.target);
    camera.lookAt(controls.target);
    if (k >= 1) {
      tween = null;
      controls.update();
    }
    return true;
  }
  function fitDistance(sphere) {
    const vfov = (FOV * Math.PI) / 180;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
    const fov = Math.min(vfov, hfov);
    return Math.max(controls.minDistance * 1.3, (sphere.radius / Math.sin(fov / 2)) * 1.08 / Math.sqrt(visibleFraction()));
  }
  function framing(box, theta, phi = Math.PI / 2 - 0.05, ms) {
    const sphere = box.getBoundingSphere(new Sphere());
    tweenTo(sphere.center, new Spherical(fitDistance(sphere), phi, theta), ms);
  }
  function preset(side) {
    if (!bodyBox) return;
    const b = bodyBox.clone();
    b.expandByScalar(-0.02);
    const sphere = b.getBoundingSphere(new Sphere());
    const vfov = (FOV * Math.PI) / 180;
    const h = b.max.y - b.min.y;
    const fitH = (h / 2) / Math.tan(vfov / 2) / visibleFraction();
    const fitW = ((b.max.x - b.min.x) / 2) / (Math.tan(vfov / 2) * camera.aspect);
    const d = Math.max(fitH, fitW) * 1.06 + 0.15;
    tweenTo(new Vector3(sphere.center.x, (b.min.y + b.max.y) / 2, 0), new Spherical(d, Math.PI / 2 - 0.04, side === 'back' ? Math.PI : 0));
  }
  function cameraState() {
    const s = sphericalOf(camera.position, controls.target);
    return {
      position: camera.position.toArray(),
      target: controls.target.toArray(),
      distance: s.radius,
      azimuth: s.theta,
      polar: s.phi,
    };
  }

  // ---------- layers ----------
  const heat = {
    on: { value: 0 },
    colors: { value: [new Color(), new Color(), new Color(), new Color()] },
    rim: { value: new Color('#7c3aed') },
    dpr: { value: dpr },
    data: null,
  };

  function applyHeat(L) {
    if (L.kind !== 'muscle') return;
    const d = L.tex.heat.image.data;
    for (let i = 0; i < d.length; i += 4) {
      d[i] = 0;
      d[i + 3] = 0;
    }
    if (heat.data) {
      for (const r of L.recs) {
        const m = heat.data.meshes.get(r.name);
        if (m && r.id) {
          d[r.mid * 4] = Math.max(0, Math.min(3, m.tier)) + 1;
          d[r.mid * 4 + 3] = 255;
        }
      }
    }
    L.tex.heat.needsUpdate = true;
  }

  function setHeatmap(data) {
    heat.data = data || null;
    heat.on.value = data ? 1 : 0;
    if (data) {
      data.colors.forEach((c, i) => heat.colors.value[i].set(c));
      heat.rim.value.set(data.light ? '#6d28d9' : '#e9d5ff');
    }
    for (const L of layers.values()) applyHeat(L);
    requestRender();
  }

  function makeStateTextures(n) {
    const h = Math.max(1, Math.ceil(n / STATE_W));
    const state = new DataTexture(new Uint8Array(STATE_W * h * 4), STATE_W, h, RGBAFormat, UnsignedByteType);
    const fib = new DataTexture(new Float32Array(STATE_W * h * 4), STATE_W, h, RGBAFormat, FloatType);
    const heatTex = new DataTexture(new Uint8Array(STATE_W * h * 4), STATE_W, h, RGBAFormat, UnsignedByteType);
    for (const t of [state, fib, heatTex]) {
      t.magFilter = NearestFilter;
      t.minFilter = NearestFilter;
      t.generateMipmaps = false;
      t.needsUpdate = true;
    }
    return { state, fib, heat: heatTex };
  }

  function buildLayer(key, gltf, nodeMap, kind) {
    gltf.scene.updateMatrixWorld(true);
    const srcMeshes = [];
    gltf.scene.traverse((o) => { if (o.isMesh) srcMeshes.push(o); });
    let nv = 0;
    let ni = 0;
    for (const m of srcMeshes) {
      nv += m.geometry.attributes.position.count;
      ni += m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count;
    }
    const pos = new Float32Array(nv * 3);
    const nrm = new Float32Array(nv * 3);
    const q = new Float32Array(nv * 4);
    const info = new Float32Array(nv * 3);
    const index = new Uint32Array(ni);
    const tex = makeStateTextures(srcMeshes.length);
    const fibData = tex.fib.image.data;
    const recs = [];
    const nm = new Matrix3();
    const v = new Vector3();
    let vo = 0;
    let io = 0;
    srcMeshes.forEach((m, mid) => {
      const g = m.geometry;
      const P = g.attributes.position;
      const N = g.attributes.normal;
      const C = g.attributes.color;
      nm.getNormalMatrix(m.matrixWorld);
      const box = new Box3();
      const nsum = new Vector3();
      for (let i = 0; i < P.count; i++) {
        v.set(P.getX(i), P.getY(i), P.getZ(i)).applyMatrix4(m.matrixWorld);
        pos[(vo + i) * 3] = v.x; pos[(vo + i) * 3 + 1] = v.y; pos[(vo + i) * 3 + 2] = v.z;
        box.expandByPoint(v);
        if (N) {
          v.set(N.getX(i), N.getY(i), N.getZ(i)).applyMatrix3(nm).normalize();
          nrm[(vo + i) * 3] = v.x; nrm[(vo + i) * 3 + 1] = v.y; nrm[(vo + i) * 3 + 2] = v.z;
          nsum.add(v);
        }
        info[(vo + i) * 3] = mid;
        info[(vo + i) * 3 + 1] = C ? C.getX(i) : 0;
        info[(vo + i) * 3 + 2] = C ? C.getY(i) : 0;
      }
      const iStart = io;
      if (g.index) {
        const I = g.index;
        for (let i = 0; i < I.count; i++) index[io++] = I.getX(i) + vo;
      } else {
        for (let i = 0; i < P.count; i++) index[io++] = vo + i;
      }
      const ud = m.userData || {};
      const name = String(ud.name || m.name);
      const mapped = nodeMap?.[name] || {};
      const en = String(ud.en || name.replace(/\.(l|r)$/, ''));
      const side = /\.l$/.test(name) ? 'l' : /\.r$/.test(name) ? 'r' : '';
      const layerOverride = mapped.layer;
      if (kind === 'muscle') {
        const fr = fiberFrame(pos, vo, P.count, { name: en, normals: nrm }, q);
        fibData.set(fr.params, mid * 4);
      }
      const rec = {
        mid, name, en, side, kind, layer: key,
        la: name.replace(/\.(l|r)$/, '').replace(/ \(\d+\)$/, ''),
        id: mapped.id || null, part: mapped.part || null, region: mapped.region || null,
        mapLayer: layerOverride || key,
        vStart: vo, vCount: P.count, iStart, iCount: io - iStart,
        box, normal: nsum.lengthSq() > 0 ? nsum.normalize() : new Vector3(0, 0, 1),
        unit: null,
      };
      recs.push(rec);
      vo += P.count;
      g.dispose();
    });
    tex.fib.needsUpdate = true;

    const geom = new BufferGeometry();
    geom.setAttribute('position', new BufferAttribute(pos, 3));
    geom.setAttribute('normal', new BufferAttribute(nrm, 3));
    geom.setAttribute('aQ', new BufferAttribute(q, 4));
    geom.setAttribute('aInfo', new BufferAttribute(info, 3));
    geom.setIndex(new BufferAttribute(index, 1));
    geom.computeBoundingSphere();
    geom.computeBoundingBox();
    const opaque = new Mesh(geom, makeMaterial(kind, 0, tex.state, tex.fib, tex.heat, heat));
    const ghost = new Mesh(geom, makeMaterial(kind, 1, tex.state, tex.fib, tex.heat, heat));
    ghost.renderOrder = 10;
    ghost.visible = false;
    scene.add(opaque, ghost);

    for (const r of recs) {
      const ukey = kind === 'bone' ? `bone:${r.en}:${r.side}` : `${r.id || 'x:' + r.en}:${r.side}`;
      let u = units.get(ukey);
      if (!u) {
        u = { key: ukey, id: r.id, en: r.id ? null : r.en, la: r.id ? null : r.la, side: r.side, region: r.region, kind, meshes: [] };
        units.set(ukey, u);
      }
      u.meshes.push(r);
      r.unit = u;
    }
    const layer = { key, kind, recs, geom, pos, index, opaque, ghost, tex, visible: true, tris: index.length / 3 };
    layers.set(key, layer);
    applyHeat(layer);
    if (key === 'shell') {
      bodyBox = geom.boundingBox.clone();
      torsoMid = torsoMidTable(pos, bodyBox);
    }
    applyState();
    return layer;
  }

  async function loadLayer(key, url, { bytes = 0, nodeMap = null, kind = 'muscle', onProgress = () => {} } = {}) {
    if (layers.has(key)) return layers.get(key);
    const buf = await fetchBuffer(url, bytes, onProgress);
    const gltf = await new Promise((resolve, reject) => loader.parse(buf, '', resolve, reject));
    return buildLayer(key, gltf, nodeMap, kind);
  }

  function setLayerVisible(key, on) {
    const L = layers.get(key);
    if (!L) return;
    L.visible = on;
    applyState();
  }

  // ---------- state ----------
  function applyState() {
    const sel = new Set(ui.selected);
    const iso = ui.isolate && ui.isolate.size ? ui.isolate : null;
    for (const L of layers.values()) {
      const d = L.tex.state.image.data;
      let anyGhost = false;
      for (const r of L.recs) {
        const u = r.unit;
        const forced = ui.forceShow.has(u.key);
        const deepOffHide = ui.hideWhenDeepOff.has(u.key) && !layers.get('deep')?.visible && !forced;
        let visible = (L.visible || forced) && !ui.hidden.has(u.key) && !deepOffHide;
        if (iso && u.kind === 'muscle' && !iso.has(u.key)) visible = false;
        let ghost = ui.ghost.has(u.key) || (!!ui.region && u.kind === 'muscle' && u.region !== ui.region);
        if (iso && iso.has(u.key)) ghost = false;
        let hi = 0;
        if (sel.has(u.key)) {
          const base = r.name.replace(/\.(l|r)$/, '');
          const partHit = ui.part && base === ui.part;
          const matchHit = ui.partMatch && (base.includes(ui.partMatch) || String(r.part || '').includes(ui.partMatch));
          hi = (ui.part || ui.partMatch) ? ((partHit || matchHit) ? 255 : 160) : 190;
        }
        // Sub-muscle strips identify parts by their mapped English names.
        // Keep this correction in the heatmap texture so normal rendering is unchanged.
        const heatData = L.tex.heat.image.data;
        const mappedPartHit = sel.has(u.key) && ui.part && (r.part === ui.part || r.en === ui.part);
        heatData[r.mid * 4 + 1] = mappedPartHit ? 255 : hi;
        // Explicitly ghosted covering muscles must still reveal the selected deep muscle.
        heatData[r.mid * 4 + 2] = ghost && ui.ghost.has(u.key) ? 255 : 0;
        r.hidden = !visible;
        r.ghosted = visible && ghost === true;
        if (r.ghosted) anyGhost = true;
        d[r.mid * 4] = visible ? 255 : 0;
        d[r.mid * 4 + 1] = ghost ? 255 : 0;
        d[r.mid * 4 + 2] = hi;
        d[r.mid * 4 + 3] = forced ? 255 : 0;
      }
      L.tex.state.needsUpdate = true;
      L.tex.heat.needsUpdate = true;
      const layerDraw = L.visible || L.recs.some((r) => !r.hidden);
      L.opaque.visible = layerDraw;
      L.ghost.visible = layerDraw && anyGhost;
    }
    requestRender();
  }

  // ---------- picking ----------
  const raycaster = new Raycaster();
  const ndc = new Vector2();
  const ta = new Vector3(); const tb = new Vector3(); const tc = new Vector3(); const hitP = new Vector3();
  function pickAt(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const ray = raycaster.ray;
    const run = (wantGhost) => {
      const cands = [];
      for (const L of layers.values()) {
        for (const r of L.recs) {
          if (r.hidden || r.ghosted !== wantGhost) continue;
          if (ray.intersectBox(r.box, hitP)) cands.push([hitP.distanceTo(ray.origin), r, L]);
        }
      }
      cands.sort((a, b) => a[0] - b[0]);
      let best = null;
      for (const [boxD, r, L] of cands) {
        if (best && boxD > best.dist) break;
        const P = L.pos;
        const I = L.index;
        for (let i = r.iStart; i < r.iStart + r.iCount; i += 3) {
          ta.fromArray(P, I[i] * 3); tb.fromArray(P, I[i + 1] * 3); tc.fromArray(P, I[i + 2] * 3);
          if (!ray.intersectTriangle(ta, tb, tc, false, hitP)) continue;
          const dist = hitP.distanceTo(ray.origin);
          if (!best || dist < best.dist) {
            const n = new Vector3().subVectors(tb, ta).cross(tc.clone().sub(ta)).normalize();
            if (n.dot(ray.direction) > 0) n.negate();
            best = { dist, rec: r, point: hitP.clone(), normal: n };
          }
        }
      }
      return best;
    };
    const first = run(false) || run(true);
    if (first && ui.pickPrefer.size) {
      const prefer = runPrefer();
      if (prefer && prefer.dist - first.dist < 0.045) return prefer;
    }
    return first;
    function runPrefer() {
      const cands = [];
      for (const L of layers.values()) {
        for (const r of L.recs) {
          if (r.hidden || !ui.pickPrefer.has(r.unit?.id)) continue;
          if (ray.intersectBox(r.box, hitP)) cands.push([hitP.distanceTo(ray.origin), r, L]);
        }
      }
      cands.sort((a, b) => a[0] - b[0]);
      let best = null;
      for (const [boxD, r, L] of cands) {
        if (best && boxD > best.dist) break;
        const P = L.pos;
        const I = L.index;
        for (let i = r.iStart; i < r.iStart + r.iCount; i += 3) {
          ta.fromArray(P, I[i] * 3); tb.fromArray(P, I[i + 1] * 3); tc.fromArray(P, I[i + 2] * 3);
          if (!ray.intersectTriangle(ta, tb, tc, false, hitP)) continue;
          const dist = hitP.distanceTo(ray.origin);
          if (!best || dist < best.dist) {
            const n = new Vector3().subVectors(tb, ta).cross(tc.clone().sub(ta)).normalize();
            if (n.dot(ray.direction) > 0) n.negate();
            best = { dist, rec: r, point: hitP.clone(), normal: n };
          }
        }
      }
      return best;
    }
  }

  // ---------- selection / focus ----------
  function unitBox(u) {
    const b = new Box3();
    for (const r of u.meshes) if (!r.hidden) b.union(r.box);
    if (b.isEmpty()) for (const r of u.meshes) b.union(r.box);
    return b;
  }
  /** Highlight `keys` (a muscle's two sides); `part` = node name without side suffix gets the stronger tint. */
  function select(keys, part = null, extra = {}) {
    ui.selected = (keys || []).filter((k) => units.has(k));
    ui.part = ui.selected.length ? part : null;
    ui.partMatch = ui.selected.length ? (extra.partMatch || null) : null;
    ui.fiber = ui.selected.length ? (extra.fiber || null) : null;
    applyState();
  }
  function torsoMidTable(pos, box) {
    const n = Math.ceil((box.max.y - box.min.y) / 0.02) + 1;
    const lo = new Float32Array(n).fill(Infinity);
    const hi = new Float32Array(n).fill(-Infinity);
    for (let i = 0; i < pos.length; i += 3) {
      if (Math.abs(pos[i]) > 0.12) continue;
      const b = Math.floor((pos[i + 1] - box.min.y) / 0.02);
      if (pos[i + 2] < lo[b]) lo[b] = pos[i + 2];
      if (pos[i + 2] > hi[b]) hi[b] = pos[i + 2];
    }
    const mid = new Float32Array(n);
    let last = (box.min.z + box.max.z) / 2;
    for (let b = 0; b < n; b++) { if (lo[b] <= hi[b]) last = (lo[b] + hi[b]) / 2; mid[b] = last; }
    return { mid, y0: box.min.y };
  }
  function midZ(y) {
    if (!torsoMid) return bodyBox ? (bodyBox.min.z + bodyBox.max.z) / 2 : 0;
    const b = Math.min(torsoMid.mid.length - 1, Math.max(0, Math.floor((y - torsoMid.y0) / 0.02)));
    return torsoMid.mid[b];
  }
  /** Horizontal view direction for `keys`: front/back from the share of vertices ahead of the torso mid-plane. */
  function facing(keys, center, cur) {
    let ahead = 0;
    let n = 0;
    for (const k of keys) {
      for (const r of units.get(k)?.meshes || []) {
        const P = layers.get(r.layer).pos;
        const step = Math.max(1, Math.floor(r.vCount / 400));
        for (let i = r.vStart; i < r.vStart + r.vCount; i += step) {
          if (P[i * 3 + 2] > midZ(P[i * 3 + 1])) ahead++;
          n++;
        }
      }
    }
    let z = n ? (ahead / n - 0.5) * 2 : 0;
    if (Math.abs(z) < 0.3) z = cur.z >= 0 ? 0.6 : -0.6;
    const x = keys.length > 1 ? 0 : Math.max(-1, Math.min(1, center.x * 5));
    return new Vector3(x, 0, z).normalize();
  }
  function focusKeys(keys, normalHint = null, opts = {}) {
    const box = new Box3();
    for (const k of keys) {
      const u = units.get(k);
      if (u) box.union(unitBox(u));
    }
    if (box.isEmpty()) return;
    const sphere = box.getBoundingSphere(new Sphere());
    const cur = tmpV.copy(camera.position).sub(controls.target).normalize().clone();
    let dir;
    if (opts.side === 'front' || opts.side === 'back') {
      dir = new Vector3(0, 0, opts.side === 'back' ? -1 : 1);
    } else {
      dir = normalHint ? normalHint.clone() : facing(keys, sphere.center, cur);
      dir.y *= 0.6;
      if (dir.lengthSq() < 1e-6) dir.copy(cur);
      dir.normalize();
      if (cur.dot(dir) > 0.55) dir = cur.lerp(dir, 0.35).normalize();
    }
    const s = new Spherical().setFromVector3(dir);
    s.phi = Math.min(Math.max(s.phi, 0.35), Math.PI - 0.35);
    s.radius = fitDistance(sphere) * 1.25;
    tweenTo(sphere.center, s, 700);
  }
  function setRegion(region) {
    ui.region = region || null;
    applyState();
    const box = new Box3();
    if (ui.region) {
      for (const u of units.values()) if (u.kind === 'muscle' && u.region === ui.region) for (const r of u.meshes) if (r.layer === 'shell' || !r.hidden) box.union(r.box);
    }
    if (box.isEmpty()) { preset(currentSide()); return; }
    const back = ui.region === 'back';
    framing(box, back ? Math.PI : (ui.region === 'shoulders' ? 0.55 : 0), Math.PI / 2 - 0.05);
  }
  function currentSide() {
    const s = sphericalOf(camera.position, controls.target);
    return Math.cos(s.theta) < 0 ? 'back' : 'front';
  }

  /** A CSS-pixel point where a ray from the camera hits `key` first (tests / pins). */
  function screenPointOf(key) {
    const u = units.get(key);
    if (!u) return null;
    const rect = canvas.getBoundingClientRect();
    const camDir = new Vector3();
    const cand = [];
    for (const r of u.meshes) {
      if (r.hidden) continue;
      const L = layers.get(r.layer);
      for (let i = r.vStart; i < r.vStart + r.vCount; i += Math.max(1, Math.floor(r.vCount / 160))) {
        const p = new Vector3().fromArray(L.pos, i * 3);
        const nrm = new Vector3().fromArray(L.opaque.geometry.attributes.normal.array, i * 3);
        camDir.copy(camera.position).sub(p).normalize();
        if (nrm.dot(camDir) < 0.45) continue;
        const s = p.clone().project(camera);
        if (Math.abs(s.x) > 0.92 || Math.abs(s.y) > 0.92) continue;
        cand.push({ x: rect.left + ((s.x + 1) / 2) * rect.width, y: rect.top + ((1 - s.y) / 2) * rect.height, score: nrm.dot(camDir) });
      }
    }
    cand.sort((a, b) => b.score - a.score);
    for (const c of cand.slice(0, 60)) {
      const hit = pickAt(c.x, c.y);
      if (hit && hit.rec.unit === u) return { x: c.x, y: c.y };
    }
    return null;
  }

  function stats() {
    let tris = 0;
    let calls = 0;
    for (const L of layers.values()) {
      if (!L.visible) continue;
      tris += L.tris;
      calls += 1 + (L.ghost.visible ? 1 : 0);
    }
    const ft = [...frameTimes].sort((a, b) => a - b);
    const gl = renderer.getContext();
    return {
      triangles: tris,
      drawCalls: calls,
      antialias: Boolean(gl.getContextAttributes()?.antialias),
      samples: gl.getParameter(gl.SAMPLES),
      rendererCalls: renderer.info.render.calls,
      rendererTriangles: renderer.info.render.triangles,
      dpr,
      frames: ft.length,
      medianFrameMs: ft.length ? ft[Math.floor(ft.length / 2)] : null,
      p95FrameMs: ft.length ? ft[Math.floor(ft.length * 0.95)] : null,
    };
  }

  /** Render now and count non-transparent pixels on a grid (canvas is transparent over the CSS backdrop). */
  function samplePixels(grid = 24) {
    renderer.render(scene, camera);
    const gl = renderer.getContext();
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    const px = new Uint8Array(4);
    let hit = 0;
    for (let i = 0; i < grid; i++) {
      for (let j = 0; j < grid; j++) {
        gl.readPixels(Math.floor(((i + 0.5) * w) / grid), Math.floor(((j + 0.5) * h) / grid), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        if (px[3] > 0) hit++;
      }
    }
    return { hit, total: grid * grid };
  }
  /** World point → CSS px (current camera and view offset). */
  function projectPoint(arr) {
    const rect = canvas.getBoundingClientRect();
    const v = new Vector3().fromArray(arr).project(camera);
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height, behind: v.z > 1 };
  }
  function unitCenter(key) {
    const u = units.get(key);
    return u ? unitBox(u).getCenter(new Vector3()).toArray() : null;
  }

  function dispose() {
    disposed = true;
    cancelAnimationFrame(raf);
    ro.disconnect();
    controls.dispose();
    for (const L of layers.values()) {
      L.geom.dispose();
      L.opaque.material.dispose();
      L.ghost.material.dispose();
      L.tex.state.dispose();
      L.tex.fib.dispose();
      L.tex.heat.dispose();
    }
    envTex.dispose();
    pmrem.dispose();
    renderer.dispose();
  }

  return {
    renderer, camera, controls, layers, units, ui,
    loadLayer, setLayerVisible, applyState, requestRender, setInsets, setHeatmap,
    setTopInset: (top) => setInsets(top, insets.bottom),
    heatmapInfo: () => {
      const meshes = [];
      for (const L of layers.values()) {
        for (const r of L.recs) {
          const code = heat.on.value > 0.5 && L.kind === 'muscle' ? L.tex.heat.image.data[r.mid * 4] : 0;
          const tier = code ? code - 1 : null;
          meshes.push({
            name: r.name, id: r.id, side: r.side, kind: L.kind, layer: L.key,
            tier,
            color: tier == null ? null : `#${heat.colors.value[tier].getHexString()}`,
            selection: L.tex.heat.image.data[r.mid * 4 + 1],
            ghost: Boolean(r.ghosted),
          });
        }
      }
      return { active: heat.on.value > 0.5, meshes };
    },
    /** Read-only fingerprint of the rendered canvas, used to verify exact restoration. */
    renderHash: () => {
      renderer.render(scene, camera);
      const gl = renderer.getContext();
      const w = gl.drawingBufferWidth;
      const h = gl.drawingBufferHeight;
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let hash = 2166136261;
      for (let i = 0; i < px.length; i++) hash = Math.imul(hash ^ px[i], 16777619);
      return `${w}x${h}:${hash >>> 0}`;
    },
    pixelAt: (x, y) => {
      renderer.render(scene, camera);
      const gl = renderer.getContext();
      const rect = canvas.getBoundingClientRect();
      const px = new Uint8Array(4);
      const gx = Math.floor(((x - rect.left) / rect.width) * gl.drawingBufferWidth);
      const gy = gl.drawingBufferHeight - 1 - Math.floor(((y - rect.top) / rect.height) * gl.drawingBufferHeight);
      gl.readPixels(gx, gy, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return [...px];
    },
    pickAt, select, focusKeys, setRegion, preset, currentSide, cameraState, screenPointOf,
    setForceShow: (ids) => {
      ui.forceShow.clear();
      ui.pickPrefer.clear();
      for (const id of ids || []) {
        for (const u of units.values()) if (u.id === id) { ui.forceShow.add(u.key); ui.pickPrefer.add(id); }
      }
      applyState();
    },
    setHideWhenDeepOff: (ids) => {
      ui.hideWhenDeepOff.clear();
      for (const id of ids || []) {
        for (const u of units.values()) if (u.id === id) ui.hideWhenDeepOff.add(u.key);
      }
      applyState();
    },
    highlightInfo: () => ({ keys: [...ui.selected], part: ui.part, partMatch: ui.partMatch, fiber: ui.fiber, side: currentSide() }),
    unitBox, unitCenter, projectPoint, samplePixels, stats, frameTimes, dispose,
    resetPerf: () => { frameTimes.length = 0; },
    isTweening: () => !!tween || Math.abs(insets.goal - insets.dy) >= 0.3,
  };
}
