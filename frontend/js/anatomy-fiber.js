/**
 * Muscle fibre frames for the striation shader. DOM-free (node tests import it).
 *
 * For one muscle's world-space vertices we find a fibre axis (PCA long axis, or an anatomical
 * hint where the long axis is not the fibre direction), the two end centroids E1/E2, and write
 * per-vertex q = (along, across, across2, blend) in metres. Stripes run along the axis: the shader
 * draws them from both across coordinates and blends by `blend` (how much the surface faces the
 * second across direction), like a two-plane triplanar projection, so round and flat muscles both
 * stripe without a pole. Dividing across by the end widths W1/W2 makes fan-shaped muscles
 * (pectoralis, deltoid, trapezius) converge towards their narrow end. Ring muscles (orbicularis)
 * get concentric stripes. Params pack into a vec4 (L, W1, W2, mode): mode -1 sheet, -2 ring.
 */

export const FIBER_MODE = Object.freeze({ SHEET: -1, RING: -2 });

/** World +Y up, +Z front, +X = the body's left. Hints are for the left side; x mirrors on the right. */
export const FIBER_HINTS = Object.freeze({
  'Serratus anterior muscle': { dir: [0.35, -0.3, 1] },
  'External abdominal oblique muscle': { dir: [-0.55, -0.75, 0.35] },
  'Internal abdominal oblique muscle': { dir: [-0.55, 0.75, 0.35] },
  'Transversus abdominis muscle': { dir: [-0.8, 0, 0.6] },
  'External intercostal muscles': { dir: [-0.3, -0.7, 0.6] },
  'Internal intercostal muscles': { dir: [-0.3, 0.7, 0.6] },
  Diaphragm: { dir: [0, 1, 0] },
});

const RING_RE = /orbicularis/i;

function sym3Eigen(m) {
  // Jacobi rotation for a symmetric 3×3 [a00,a01,a02,a11,a12,a22]; returns { values, vectors } sorted desc.
  const a = [[m[0], m[1], m[2]], [m[1], m[3], m[4]], [m[2], m[4], m[5]]];
  const v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 24; sweep++) {
    const off = Math.abs(a[0][1]) + Math.abs(a[0][2]) + Math.abs(a[1][2]);
    if (off < 1e-14) break;
    for (let p = 0; p < 2; p++) {
      for (let q = p + 1; q < 3; q++) {
        if (Math.abs(a[p][q]) < 1e-18) continue;
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < 3; k++) {
          const akp = a[k][p];
          const akq = a[k][q];
          a[k][p] = c * akp - s * akq;
          a[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < 3; k++) {
          const apk = a[p][k];
          const aqk = a[q][k];
          a[p][k] = c * apk - s * aqk;
          a[q][k] = s * apk + c * aqk;
        }
        for (let k = 0; k < 3; k++) {
          const vkp = v[k][p];
          const vkq = v[k][q];
          v[k][p] = c * vkp - s * vkq;
          v[k][q] = s * vkp + c * vkq;
        }
      }
    }
  }
  const out = [0, 1, 2].map((i) => ({ value: a[i][i], vector: [v[0][i], v[1][i], v[2][i]] }));
  out.sort((x, y) => y.value - x.value);
  return out;
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

function perpendicular(a) {
  const ref = Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  return norm(cross(a, ref));
}

/**
 * @param {Float32Array|number[]} pos world positions (xyz…)
 * @param {number} start first vertex
 * @param {number} count vertex count
 * @param {{ name?: string, normals?: Float32Array|number[] }} [opts] English base name (hints / rings) and vertex normals
 * @param {Float32Array} [qOut] receives q (stride 4) for the same vertex range
 * @returns {{ params: [number, number, number, number], axis: number[], center: number[], mode: string }}
 */
export function fiberFrame(pos, start, count, opts = {}, qOut = null) {
  const name = opts.name || '';
  const nrm = opts.normals || null;
  const at = (i) => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]];
  const nAt = (i) => (nrm ? [nrm[3 * i], nrm[3 * i + 1], nrm[3 * i + 2]] : [0, 0, 1]);
  let c = [0, 0, 0];
  for (let i = start; i < start + count; i++) {
    c[0] += pos[3 * i]; c[1] += pos[3 * i + 1]; c[2] += pos[3 * i + 2];
  }
  c = c.map((x) => x / Math.max(count, 1));
  const cov = [0, 0, 0, 0, 0, 0];
  for (let i = start; i < start + count; i++) {
    const d = sub(at(i), c);
    cov[0] += d[0] * d[0]; cov[1] += d[0] * d[1]; cov[2] += d[0] * d[2];
    cov[3] += d[1] * d[1]; cov[4] += d[1] * d[2]; cov[5] += d[2] * d[2];
  }
  const eig = sym3Eigen(cov.map((x) => x / Math.max(count, 1)));

  if (RING_RE.test(name)) {
    const n = norm(eig[2].vector);
    const b = norm(eig[0].vector);
    const b2 = cross(n, b);
    if (qOut) {
      for (let i = start; i < start + count; i++) {
        const d = sub(at(i), c);
        qOut[4 * i] = dot(d, n); qOut[4 * i + 1] = dot(d, b); qOut[4 * i + 2] = dot(d, b2); qOut[4 * i + 3] = 1;
      }
    }
    return { params: [1, 1, 1, FIBER_MODE.RING], axis: n, center: c, mode: 'ring' };
  }

  const hint = FIBER_HINTS[name];
  let e1 = norm(eig[0].vector);
  if (hint) {
    const mirror = c[0] < 0 ? -1 : 1;
    e1 = norm([hint.dir[0] * mirror, hint.dir[1], hint.dir[2]]);
  }
  let pmin = Infinity;
  let pmax = -Infinity;
  for (let i = start; i < start + count; i++) {
    const p = dot(sub(at(i), c), e1);
    if (p < pmin) pmin = p;
    if (p > pmax) pmax = p;
  }
  const range = Math.max(pmax - pmin, 1e-6);
  const e1Sum = [0, 0, 0];
  const e2Sum = [0, 0, 0];
  let n1 = 0;
  let n2 = 0;
  for (let i = start; i < start + count; i++) {
    const v = at(i);
    const p = dot(sub(v, c), e1);
    if (p < pmin + 0.08 * range) { e1Sum[0] += v[0]; e1Sum[1] += v[1]; e1Sum[2] += v[2]; n1++; }
    if (p > pmax - 0.08 * range) { e2Sum[0] += v[0]; e2Sum[1] += v[1]; e2Sum[2] += v[2]; n2++; }
  }
  let E1 = n1 ? e1Sum.map((x) => x / n1) : c.map((x, k) => x + e1[k] * pmin);
  let E2 = n2 ? e2Sum.map((x) => x / n2) : c.map((x, k) => x + e1[k] * pmax);
  let a = sub(E2, E1);
  let L = len(a);
  if (hint || L < 0.3 * range) {
    E1 = c.map((x, k) => x + e1[k] * pmin);
    E2 = c.map((x, k) => x + e1[k] * pmax);
    a = e1;
    L = range;
  } else {
    a = norm(a);
  }

  // Across plane: major spread direction b (sheet width), b2 = a × b (sheet thickness).
  const u0 = perpendicular(a);
  const u1 = cross(a, u0);
  let s00 = 0;
  let s01 = 0;
  let s11 = 0;
  for (let i = start; i < start + count; i++) {
    const d = sub(at(i), E1);
    const x = dot(d, u0);
    const y = dot(d, u1);
    s00 += x * x; s01 += x * y; s11 += y * y;
  }
  const ang = 0.5 * Math.atan2(2 * s01, s00 - s11);
  const b = norm([
    u0[0] * Math.cos(ang) + u1[0] * Math.sin(ang),
    u0[1] * Math.cos(ang) + u1[1] * Math.sin(ang),
    u0[2] * Math.cos(ang) + u1[2] * Math.sin(ang),
  ]);
  const b2 = cross(a, b);

  let w1s = 0; let w1n = 0; let w2s = 0; let w2n = 0; let ws = 0;
  for (let i = start; i < start + count; i++) {
    const d = sub(at(i), E1);
    const x = dot(d, a);
    const y = dot(d, b);
    const z = dot(d, b2);
    const tau = x / L;
    if (qOut) {
      const n = nAt(i);
      const ny = dot(n, b2) ** 2;
      const nz = dot(n, b) ** 2;
      qOut[4 * i] = x; qOut[4 * i + 1] = y; qOut[4 * i + 2] = z;
      qOut[4 * i + 3] = ny + nz > 1e-6 ? ny / (ny + nz) : 1;
    }
    ws += y * y + z * z;
    if (tau < 0.15) { w1s += y * y + z * z; w1n++; }
    if (tau > 0.85) { w2s += y * y + z * z; w2n++; }
  }
  const wMid = 2 * Math.sqrt(ws / Math.max(count, 1));
  const W1 = Math.max(w1n ? 2 * Math.sqrt(w1s / w1n) : wMid, 0.3 * wMid, 1e-3);
  const W2 = Math.max(w2n ? 2 * Math.sqrt(w2s / w2n) : wMid, 0.3 * wMid, 1e-3);
  return { params: [L, W1, W2, FIBER_MODE.SHEET], axis: a, across: b, center: c, mode: 'sheet' };
}

/** Shader-equivalent stripe coordinates [s1, s2, blend] for one q (tests). */
export function stripeCoord(q, params) {
  const [L, W1, W2, m] = params;
  if (m === FIBER_MODE.RING) return [Math.hypot(q[1], q[2]), 0, 1];
  const tau = Math.min(Math.max(q[0] / L, 0), 1);
  const k = (0.5 * (W1 + W2)) / (W1 + (W2 - W1) * tau);
  return [q[1] * k, q[2] * k, q[3] ?? 1];
}
