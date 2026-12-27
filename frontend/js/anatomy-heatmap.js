/**
 * anatomy.html weekly training heatmap. Reads the active account's local workout log.
 * Read-only: no storage writes, no Firebase, no network requests.
 */
import { STORAGE_KEYS } from './config.js?v=404';
import { store, ACTIVE_SPACE, SHARED_SPACE_ID, ACTIVE_SPACE_KEY, readActiveSpace } from './account-scope.js?v=404';
import { regionVolumes, summarizeRegions, bangkokToday } from './muscle-volume.js?v=404';
import { meshTrainingRegions, selectionTrainingRegions } from './anatomy-links.js?v=404';

export const HEAT_COLORS = Object.freeze({
  light: Object.freeze(['#a7b0b8', '#2878d0', '#e5a400', '#d93636']),
  dark: Object.freeze(['#7d8790', '#3d8ff0', '#f2b51d', '#f04444']),
});

export function heatTier(sets) {
  const n = Number(sets) || 0;
  if (n <= 0) return 0;
  if (n <= 5) return 1;
  if (n <= 12) return 2;
  return 3;
}

export function trainingLabel(summary) {
  const sets = summary?.sets || 0;
  const days = summary?.daysSince;
  const hasLast = Number.isFinite(days) && days >= 0;
  const when = days === 0 ? 'ล่าสุดวันนี้' : `ล่าสุด ${days} วันที่แล้ว`;
  if (sets > 0) return `7 วัน: ${sets} เซ็ต${hasLast ? ` · ${when}` : ''}`;
  if (hasLast && days <= 6) return `7 วัน: 0 เซ็ต · ${when}`;
  return hasLast ? `ยังไม่ฝึกใน 7 วัน · ${when}` : 'ยังไม่ฝึกใน 7 วัน';
}

function activeKey() {
  const space = readActiveSpace();
  return space === SHARED_SPACE_ID ? STORAGE_KEYS.LOCAL_DATA : `${STORAGE_KEYS.LOCAL_DATA}::${space}`;
}

function readTree() {
  try {
    const space = readActiveSpace();
    const raw = space === ACTIVE_SPACE
      ? store.getItem(STORAGE_KEYS.LOCAL_DATA)
      : localStorage.getItem(activeKey());
    if (!raw) return null;
    const data = JSON.parse(raw);
    const tree = data?.calorie?.muscleTree;
    return tree && typeof tree === 'object' && !Array.isArray(tree) ? tree : null;
  } catch {
    return null;
  }
}

export function computeTraining(tree, today = bangkokToday()) {
  try {
    return regionVolumes(tree, today);
  } catch {
    return regionVolumes(null, today);
  }
}

/** Build per-mesh summaries for both sides from the anatomy mapping files. */
export function meshTraining(volume, mapping) {
  const out = new Map();
  const cache = new Map();
  for (const name of Object.keys(mapping.map?.nodes || {})) {
    const regions = meshTrainingRegions(name, mapping);
    if (!regions.length) continue;
    const key = regions.join('|');
    if (!cache.has(key)) cache.set(key, summarizeRegions(volume, regions));
    const summary = cache.get(key);
    out.set(name, { ...summary, tier: heatTier(summary.sets), regions });
  }
  return out;
}

export function createHeatmap({ viewer, mapping, getSelection, onLayout, onToggle }) {
  const $ = (id) => document.getElementById(id);
  const toggle = $('an-heat-toggle');
  const legend = $('an-heat-legend');
  const badge = $('an-card-training');
  const light = window.matchMedia('(prefers-color-scheme: light)');
  let active = false;
  let volume = null;
  let meshes = new Map();

  function paint() {
    const colors = light.matches ? HEAT_COLORS.light : HEAT_COLORS.dark;
    viewer.setHeatmap(active ? { meshes, colors, light: light.matches } : null);
  }

  function renderBadge() {
    const sel = getSelection();
    let show = false;
    if (sel && !sel.bone) {
      try {
        const regions = selectionTrainingRegions({ ...mapping, ...sel });
        const summary = summarizeRegions(volume, regions);
        const tier = heatTier(summary.sets);
        badge.textContent = trainingLabel(summary);
        badge.dataset.tier = String(tier);
        badge.dataset.sets = String(summary.sets);
        show = true;
      } catch {
        badge.textContent = 'ยังไม่ฝึกใน 7 วัน';
        badge.dataset.tier = '0';
        badge.dataset.sets = '0';
        show = true;
      }
    }
    badge.hidden = !show;
    if (!show) {
      badge.textContent = '';
      delete badge.dataset.tier;
      delete badge.dataset.sets;
    }
  }

  function refresh() {
    volume = computeTraining(readTree());
    meshes = meshTraining(volume, mapping);
    paint();
    renderBadge();
    onLayout?.();
  }

  function setActive(on) {
    active = Boolean(on);
    toggle.setAttribute('aria-pressed', String(active));
    legend.hidden = !active;
    document.body.classList.toggle('has-heatmap', active);
    refresh();
    onToggle?.();
  }

  toggle.addEventListener('click', () => setActive(!active));
  const onTheme = () => { if (active) paint(); };
  if (light.addEventListener) light.addEventListener('change', onTheme);
  else light.addListener?.(onTheme);

  addEventListener('storage', (e) => {
    if (e.key === null || e.key === ACTIVE_SPACE_KEY || e.key === activeKey() || e.key === STORAGE_KEYS.LOCAL_DATA || String(e.key).startsWith(`${STORAGE_KEYS.LOCAL_DATA}::`)) refresh();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refresh();
  });
  addEventListener('pageshow', (e) => { if (e.persisted) refresh(); });
  addEventListener('focus', () => refresh());

  refresh();
  toggle.disabled = false;

  return {
    refresh,
    renderBadge,
    info: () => ({
      active,
      today: volume?.today || null,
      window: volume?.window || null,
      meshes: [...meshes].map(([name, m]) => ({ name, ...m, regions: [...m.regions] })),
    }),
  };
}
