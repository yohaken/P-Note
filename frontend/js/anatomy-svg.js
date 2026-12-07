/**
 * Inline SVG schematics for anatomy.html (not to scale). Geometry only: every label comes from the data
 * through the `label(id)` callback, so diagrams stay in sync with frontend/data/anatomy/.
 * Text is >= 13 user units; the CSS keeps rendered width >= viewBox width so text stays >= 12px.
 */

const FS = 13;

export function escSvg(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const txt = (x, y, s, { anchor = 'start', cls = '' } = {}) =>
  `<text x="${x}" y="${y}" font-size="${FS}" text-anchor="${anchor}" class="an-svg-t ${cls}">${escSvg(s)}</text>`;
const lead = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="an-lead"/>`;

let seq = 0;
function frame(viewW, viewH, cls, title, desc, body) {
  seq += 1;
  const t = `an-svg-title-${seq}`;
  const d = `an-svg-desc-${seq}`;
  return `<svg class="an-svg ${cls}" viewBox="0 0 ${viewW} ${viewH}" role="img" aria-labelledby="${t} ${d}" focusable="false">`
    + `<title id="${t}">${escSvg(title)}</title><desc id="${d}">${escSvg(desc)}</desc>${body}</svg>`;
}

/* ---------- Layer cross-section stack ---------- */

/**
 * @param {{ layers: {id:string, swatch:string, name:string}[], selectedId: string, mode: 'cumulative'|'single',
 *   flagged: Set<string>, title: string, desc: string, topLabel: string, bottomLabel: string, selectedLabel: string }} o
 */
export function layerStackSvg(o) {
  const W = 340; const BH = 38; const GAP = 4; const TOP = 26; const BOTTOM = 26;
  const n = o.layers.length;
  const H = TOP + n * (BH + GAP) - GAP + BOTTOM;
  const sel = Math.max(0, o.layers.findIndex((l) => l.id === o.selectedId));
  let body = txt(6, 17, o.topLabel, { cls: 'is-muted' });
  o.layers.forEach((l, i) => {
    const y = TOP + i * (BH + GAP);
    const on = o.mode === 'single' ? i === sel : i <= sel;
    const flag = o.flagged.has(l.id);
    const cls = ['an-band', on ? 'is-on' : 'is-off', i === sel ? 'is-sel' : '', flag ? 'is-flag' : ''].join(' ');
    body += `<g class="${cls}" data-layer="${escSvg(l.id)}">`
      + `<rect x="3" y="${y}" width="${W - 6}" height="${BH}" rx="8" class="an-sw an-sw-${escSvg(l.swatch)}"/>`
      + bandTexture(l.swatch, y, BH, W)
      + txt(14, y + BH / 2 + 5, `${i + 1}  ${l.name}${flag ? ' ?' : ''}`, { cls: 'an-band-t' })
      + (i === sel ? txt(W - 14, y + BH / 2 + 5, o.selectedLabel, { anchor: 'end', cls: 'an-band-t' }) : '')
      + '</g>';
  });
  body += txt(6, H - 8, o.bottomLabel, { cls: 'is-muted' });
  return frame(W, H, 'an-stack', o.title, o.desc, body);
}

function bandTexture(swatch, y, h, W) {
  let s = '';
  if (swatch === 'muscle' || swatch === 'muscle-deep') {
    for (let x = 150; x < W - 90; x += 14) s += `<line x1="${x}" y1="${y + 6}" x2="${x + 10}" y2="${y + h - 6}" class="an-tex"/>`;
  } else if (swatch === 'fat') {
    for (let x = 160; x < W - 90; x += 18) s += `<circle cx="${x}" cy="${y + h / 2}" r="6" class="an-tex"/>`;
  } else if (swatch === 'fascia') {
    s += `<line x1="150" y1="${y + h / 2 - 4}" x2="${W - 90}" y2="${y + h / 2 - 4}" class="an-tex"/>`
      + `<line x1="150" y1="${y + h / 2 + 4}" x2="${W - 90}" y2="${y + h / 2 + 4}" class="an-tex"/>`;
  } else if (swatch === 'bone') {
    for (let x = 160; x < W - 90; x += 22) s += `<rect x="${x}" y="${y + 9}" width="14" height="${h - 18}" rx="4" class="an-tex"/>`;
  } else if (swatch === 'organ') {
    s += `<ellipse cx="${(W - 90 + 150) / 2}" cy="${y + h / 2}" rx="40" ry="${h / 2 - 7}" class="an-tex"/>`;
  }
  return s;
}

/* ---------- Body silhouette with region hotspots ---------- */

const BODY = '<circle cx="0" cy="20" r="13"/>'
  + '<rect x="-7" y="32" width="14" height="13" rx="4"/>'
  + '<path d="M-22 44 H22 Q31 45 31 56 L27 134 Q0 141 -27 134 L-31 56 Q-31 45 -22 44 Z"/>'
  + '<path d="M-31 52 Q-38 54 -39 64 L-40 148 Q-34 152 -28 148 L-27 66 Z"/>'
  + '<path d="M31 52 Q38 54 39 64 L40 148 Q34 152 28 148 L27 66 Z"/>'
  + '<circle cx="-34" cy="157" r="6"/><circle cx="34" cy="157" r="6"/>'
  + '<path d="M-26 132 L-1 138 L-5 264 Q-12 268 -19 264 Z"/>'
  + '<path d="M26 132 L1 138 L5 264 Q12 268 19 264 Z"/>';

/**
 * @param {{ regions: {id:string, name:string, hotspots:{view:string,x:number,y:number,w:number,h:number}[]}[],
 *   activeId: string, frontLabel: string, backLabel: string, title: string, desc: string }} o
 */
export function silhouetteSvg(o) {
  const MIN = 26;
  const spots = [];
  for (const r of o.regions) for (const h of r.hotspots || []) spots.push({ r, h });
  spots.sort((a, b) => b.h.w * b.h.h - a.h.w * a.h.h);
  let body = `<g class="an-figure" transform="translate(60 0)">${BODY}</g><g class="an-figure" transform="translate(180 0)">${BODY}</g>`;
  body += '<line x1="120" y1="8" x2="120" y2="262" class="an-divider"/>';
  for (const { r, h } of spots) {
    const hw = Math.max(h.w, MIN); const hh = Math.max(h.h, MIN);
    const hx = h.x - (hw - h.w) / 2; const hy = h.y - (hh - h.h) / 2;
    body += `<g class="an-hot${r.id === o.activeId ? ' is-active' : ''}" data-region="${escSvg(r.id)}">`
      + `<title>${escSvg(r.name)}</title>`
      + `<rect x="${hx}" y="${hy}" width="${hw}" height="${hh}" class="an-hot-hit"/>`
      + `<rect x="${h.x}" y="${h.y}" width="${h.w}" height="${h.h}" rx="6" class="an-hot-vis"/></g>`;
  }
  body += txt(60, 282, o.frontLabel, { anchor: 'middle', cls: 'is-muted' });
  body += txt(180, 282, o.backLabel, { anchor: 'middle', cls: 'is-muted' });
  return frame(240, 288, 'an-silhouette', o.title, o.desc, body);
}

/* ---------- Muscle internal structure, one diagram per zoom level ---------- */

const DIAGRAMS = {
  muscle(label) {
    let s = '<rect x="6" y="72" width="26" height="46" rx="8" class="an-bone"/>'
      + '<rect x="308" y="72" width="26" height="46" rx="8" class="an-bone"/>'
      + '<path d="M32 89 L92 91 L92 99 L32 101 Z" class="an-tendon"/>'
      + '<path d="M248 91 L308 89 L308 101 L248 99 Z" class="an-tendon"/>'
      + '<path d="M88 95 C120 38, 220 38, 252 95 C220 152, 120 152, 88 95 Z" class="an-muscle"/>';
    for (const k of [-24, -12, 0, 12, 24]) s += `<path d="M100 95 C140 ${70 + k}, 200 ${70 + k}, 240 95" class="an-fibre-line"/>`;
    s += lead(170, 38, 170, 50) + txt(170, 30, label('venter'), { anchor: 'middle' });
    s += lead(62, 104, 62, 140) + txt(62, 156, label('tendo'), { anchor: 'middle' });
    s += lead(278, 104, 278, 140) + txt(278, 156, label('tendo'), { anchor: 'middle' });
    return { w: 340, h: 172, body: s };
  },
  epimysium(label) {
    let s = '<path d="M28 95 C70 36, 200 40, 252 50 L252 140 C200 150, 70 154, 28 95 Z" class="an-muscle"/>'
      + '<path d="M28 95 C70 36, 200 40, 252 50 L252 140 C200 150, 70 154, 28 95 Z" class="an-sheath"/>'
      + '<ellipse cx="252" cy="95" rx="26" ry="45" class="an-cut"/>';
    for (const [x, y] of [[246, 70], [262, 84], [242, 96], [260, 108], [248, 122], [236, 80], [238, 112]]) {
      s += `<circle cx="${x}" cy="${y}" r="8" class="an-fasc"/>`;
    }
    s += lead(120, 34, 120, 50) + txt(120, 26, label('epimysium'), { anchor: 'middle' });
    s += lead(252, 140, 252, 160) + txt(252, 176, label('muscle-fascicle'), { anchor: 'middle' });
    return { w: 340, h: 188, body: s };
  },
  fascicle(label) {
    let s = '<circle cx="110" cy="100" r="82" class="an-sheath-fill"/>';
    const fas = [[82, 62], [140, 70], [62, 112], [112, 104], [160, 120], [92, 150], [138, 154]];
    fas.forEach(([x, y], i) => { s += `<circle cx="${x}" cy="${y}" r="21" class="an-fasc${i === 1 ? ' is-hl' : ''}"/>`; });
    for (const [dx, dy] of [[-10, -8], [2, -12], [12, -2], [-6, 4], [6, 10], [-12, 12], [14, 12]]) {
      s += `<circle cx="${140 + dx}" cy="${70 + dy}" r="4" class="an-fibre-dot"/>`;
    }
    s += lead(162, 58, 214, 40) + txt(218, 44, label('perimysium'));
    s += lead(150, 82, 214, 100) + txt(218, 104, label('muscle-fascicle'));
    s += lead(186, 136, 214, 160) + txt(218, 164, label('epimysium'));
    return { w: 340, h: 196, body: s };
  },
  fiber(label) {
    let s = '<rect x="14" y="52" width="262" height="86" rx="40" class="an-endo"/>'
      + '<rect x="20" y="60" width="250" height="70" rx="34" class="an-fibre"/>';
    for (let x = 46; x < 254; x += 9) s += `<line x1="${x}" y1="64" x2="${x}" y2="126" class="an-stri"/>`;
    for (const x of [60, 120, 200, 236]) s += `<ellipse cx="${x}" cy="66" rx="9" ry="4" class="an-nuc"/>`;
    for (const x of [92, 168, 224]) s += `<ellipse cx="${x}" cy="124" rx="9" ry="4" class="an-nuc"/>`;
    s += '<ellipse cx="180" cy="57" rx="11" ry="5" class="an-sat"/>'
      + '<ellipse cx="270" cy="95" rx="18" ry="35" class="an-cut"/>';
    for (const [dx, dy] of [[-6, -20], [4, -10], [-4, 0], [6, 10], [-6, 18], [6, -26], [8, 24]]) {
      s += `<circle cx="${270 + dx}" cy="${95 + dy}" r="3.5" class="an-fibre-dot"/>`;
    }
    s += lead(40, 52, 40, 36) + txt(14, 28, label('endomysium'));
    s += lead(180, 52, 180, 36) + txt(180, 28, label('satellite-cell'), { anchor: 'middle' });
    s += lead(92, 128, 62, 152) + txt(58, 168, label('myonucleus'), { anchor: 'middle' });
    s += lead(150, 130, 170, 152) + txt(172, 168, label('sarcolemma'), { anchor: 'middle' });
    s += lead(272, 112, 290, 152) + txt(290, 168, label('myofibrilla'), { anchor: 'middle' });
    return { w: 340, h: 180, body: s };
  },
  myofibril(label) {
    let s = '<rect x="10" y="70" width="320" height="50" rx="10" class="an-myo"/>';
    for (let i = 0; i < 4; i += 1) {
      const x0 = 10 + i * 80;
      s += `<rect x="${x0 + 16}" y="70" width="48" height="50" class="an-aband"/>`
        + `<rect x="${x0 + 34}" y="70" width="12" height="50" class="an-hzone"/>`
        + `<line x1="${x0 + 40}" y1="70" x2="${x0 + 40}" y2="120" class="an-mline"/>`;
      if (i > 0) s += `<line x1="${x0}" y1="66" x2="${x0}" y2="124" class="an-zline"/>`;
    }
    s += '<path d="M90 58 V52 H170 V58" class="an-bracket"/>' + txt(130, 44, label('sarcomere'), { anchor: 'middle' });
    s += lead(90, 124, 90, 140) + txt(90, 156, label('z-disc'), { anchor: 'middle' });
    s += lead(210, 120, 210, 140) + txt(210, 156, label('a-band'), { anchor: 'middle' });
    s += lead(258, 120, 292, 140) + txt(296, 156, label('i-band'), { anchor: 'middle' });
    return { w: 340, h: 168, body: s };
  },
  sarcomere(label) {
    const zig = (x) => {
      let p = '';
      for (let y = 40, k = 0; y <= 150; y += 10, k += 1) p += `${x + (k % 2 ? 5 : -5)},${y} `;
      return `<polyline points="${p.trim()}" class="an-zline"/>`;
    };
    let s = '<rect x="100" y="34" width="140" height="122" class="an-aband-soft"/>';
    for (const y of [50, 80, 110, 140]) {
      s += `<line x1="20" y1="${y}" x2="140" y2="${y}" class="an-thin"/><line x1="200" y1="${y}" x2="320" y2="${y}" class="an-thin"/>`;
    }
    for (const y of [65, 95, 125]) {
      s += `<rect x="100" y="${y - 4}" width="140" height="8" rx="4" class="an-thick"/>`;
      for (let x = 106; x < 234; x += 10) {
        if (x > 160 && x < 180) continue;
        s += `<line x1="${x}" y1="${y - 4}" x2="${x + (x < 170 ? -4 : 4)}" y2="${y - 9}" class="an-head"/>`
          + `<line x1="${x}" y1="${y + 4}" x2="${x + (x < 170 ? -4 : 4)}" y2="${y + 9}" class="an-head"/>`;
      }
    }
    s += '<polyline points="22,95 30,89 38,101 46,89 54,101 62,89 70,101 78,89 86,101 94,89 100,95" class="an-titin"/>';
    s += zig(20) + zig(320) + '<line x1="170" y1="44" x2="170" y2="146" class="an-mline"/>';
    s += '<path d="M20 28 V24 H100 V28" class="an-bracket"/><path d="M100 28 V24 H240 V28" class="an-bracket"/>'
      + '<path d="M240 28 V24 H320 V28" class="an-bracket"/>';
    s += txt(60, 18, label('i-band'), { anchor: 'middle' }) + txt(170, 18, label('a-band'), { anchor: 'middle' })
      + txt(280, 18, label('i-band'), { anchor: 'middle' });
    s += '<path d="M140 160 V166 H200 V160" class="an-bracket"/>' + txt(170, 182, label('h-zone'), { anchor: 'middle' });
    s += lead(20, 152, 20, 170) + txt(6, 186, label('z-disc'));
    s += lead(172, 146, 244, 196) + txt(248, 204, label('m-line'));
    s += lead(60, 98, 60, 196) + txt(64, 204, label('titin'));
    s += '<line x1="10" y1="228" x2="34" y2="228" class="an-thin"/>' + txt(40, 232, label('thin-filament'));
    s += '<rect x="176" y="224" width="26" height="8" rx="4" class="an-thick"/>' + txt(208, 232, label('thick-filament'));
    return { w: 340, h: 244, body: s };
  },
};

export const DIAGRAM_IDS = Object.keys(DIAGRAMS);

/** @param {string} diagram  @param {(id:string)=>string} label  @param {string} title  @param {string} desc */
export function structureSvg(diagram, label, title, desc) {
  const make = DIAGRAMS[diagram];
  if (!make) return '';
  const { w, h, body } = make(label);
  return frame(w, h, `an-structure an-structure-${diagram}`, title, desc, body);
}
