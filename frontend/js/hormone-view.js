/**
 * Hormone (ฮอร์โมน) calorie pane — builds 360–366.
 * Segmented: ยา / ตรวจเลือด / สต็อก / ภาพรวม / อื่นๆ.
 * Calls app via api.persistLogbook / api.getLogbook.
 */

import {
  bangkokTimeHM,
  BUILTIN_CUSTOM_TEMPLATES,
  createBpType,
  createCustomType,
  createLabType,
  createMedType,
  createSupplementType,
  DEFAULT_SITES,
  DEFAULT_SYMPTOM_TAGS,
  doseEntryId,
  formatMedSchedule,
  LAB_CATALOG,
  LAB_CATALOG_BY_K,
  LAB_CAT_LABELS,
  LAB_CATS,
  LAB_PRESET_HORMONE_BASIC,
  LAB_MARKERS_MAX,
  markerCat,
  newCustomMarkerId,
  addLabMarker,
  updateLabMarker,
  removeLabMarker,
  listLiveEntriesForType,
  listLiveMedTypes,
  listLiveTypesByTpl,
  logbookHasContent,
  newLogbookId,
  normalizeLogbook,
  recordAt,
  siteLabel,
  tombstoneLogbookEntry,
  tombstoneLogbookType,
  upsertDoseEntry,
  upsertGenericEntry,
  upsertLabEntry,
  upsertLogbookType,
  upsertPlanEntry,
  upsertStockEntry,
  upsertSymptomEntry,
  WEEKDAY_TH,
  dueItems,
} from './logbook.js?v=407';
import {
  activeDoseMg,
  activePhase,
  addDays,
  bangkokDateKey,
  bangkokWallClockMs,
  daysBetween,
  defaultMinGapFromDays,
  deletePhaseFromMed,
  doseFormPrefillMg,
  formatThaiDate,
  isDoseEntry,
  isOralMed,
  labColumnContext,
  latestDoseEntry,
  listPlanEntries,
  liveInjectableMeds,
  nextLabDue,
  overviewWeekly,
  planOwnerType,
  planStatus,
  plansForMed,
  reminderDueItems,
  sameSiteWarning,
  shouldRefreshDoseMg,
  sortPhases,
  stockOverview,
  stockStatus,
  suggestSite,
  tickLabel,
  upcomingDoses,
  upsertPhaseInMed,
  weekday,
} from './hormone-schedule.js?v=407';
import { bodyMeasureInfo } from './measure-time.js?v=407';
import {
  buildLabTable,
  compareToPrevious,
  labSuggestions,
  LAB_DISCLAIMER,
  parseLabValue,
  suggestedLabResultDate,
} from './lab-results.js?v=407';
import { nowMs } from './clock.js?v=407';
import { bindCalorieChartScrub, renderSeriesChartSvg } from './calorie.js?v=407';
import {
  buildMonthModel,
  canShiftMonth,
  daySheetItems,
  emptyDayCopy,
  hasStockAlert,
  listStockAlerts,
  parseYearMonth,
  relativeDayChip,
  shiftYearMonth,
} from './hormone-calendar.js?v=407';
import { STORAGE_KEYS } from './config.js?v=407';
import {
  localReminderCapabilityCopy,
  notificationSupported,
  registerNotifyServiceWorker,
  requestNotificationPermission,
  sendTestHealthReminder,
  syncLocalHealthReminders,
} from './note-notify.js?v=407';
import { store } from './account-scope.js?v=407';

/** @type {null | {
 *   getLogbook: () => object,
 *   persistLogbook: (lb: object, opts?: object) => boolean | void,
 *   getCalorieDays?: () => array,
 *   setStatus?: (msg: string, opts?: object) => void,
 *   isCloudHydrated?: () => boolean,
 *   isAwaitingFirstSnapshot?: () => boolean,
 *   sheetEl: HTMLElement | null,
 *   dockBtn: HTMLElement | null,
 *   todayChipEl?: HTMLElement | null,
 * }} */
let api = null;

/** 'meds' | 'calendar' | 'labs' | 'stock' | 'overview' | 'other' */
let segment = 'meds';
/** @type {null | { year: number, month: number, selected: string, sheetOpen: boolean }} */
let calView = null;
let calToast = null;
let dosePrefillDate = null;
/** True after user edits #hormone-dose-mg, or when editing an existing dose entry. */
let doseMgManuallyEdited = false;
let labPrefillDate = null;
let symptomEditId = null;
let hormoneFormPushed = false;
let hormonePopBound = false;

/** Blocking UI modes (skip external repaint while open). */
let uiMode = 'list';
// list | drug-form | dose | lab-form | lab-result | lab-trend | lab-marker | stock-form |
// symptom | entry-edit | stock-all | phase-list | phase-form | type-form | custom-entry | remind |
// plan-list | plan-form
let editId = null;
let doseTypeId = null;
let doseEntryIdEdit = null;
let labTypeId = null;
let labEntryIdEdit = null;
/** Selected lab type on the เลือด pane when there are several. */
let labActiveTypeId = '';
/** `{ values, note, date }` kept while the result form hops to + เพิ่มค่า and back. */
let labDraft = null;
let labTrendKey = null;
/** null = add mode on the marker sheet; string = edit that marker. */
let labMarkerEditKey = null;
/** 'list' | 'lab-result' | 'lab-trend' — where the marker sheet returns to. */
let labMarkerFrom = null;
let labFocusMarker = null;
let labShowOlder = false;

const LAB_UI_KEY = 'pnote_lab_ui';
const LAB_COLS_DEFAULT = 6;
const LAB_COLS_OLDER = 60;
const LAB_INTERVAL_WEEKS = [4, 6, 8, 10, 12];
const LAB_ORPHAN_CAT = '_orphan';
let stockTypeId = null;
/** Draft fields on the stock adjuster; survive a force repaint after save. */
let stockDraft = { date: '', note: '', setQty: '', addQty: '' };
let symptomRef = null;
let symptomTypeId = null;
/** Dose date for the symptom sheet (backdated doses must not stamp "today"). */
let symptomDateKey = null;
let entryEditId = null;
let phaseTypeId = null;
let phaseEditId = null; // null = add
let customTypeId = null; // type being edited / '__new__' / template id
let customEntryTypeId = null;
let customEntryIdEdit = null;
let overviewTypeId = ''; // '' = all meds
let planEditId = null; // null = add
let planPrefillDate = null;
/** 'calendar' | 'plan-list' | 'list' — where the plan form returns to. */
let planReturn = 'list';

const PLAN_OPEN = new Set(['overdue', 'due', 'planned']);
const PLAN_FILL_DEFAULT_DAYS = [2, 5];

const SITE_OPTS = [
  { id: 'glute-L', label: 'ก้นซ้าย' },
  { id: 'glute-R', label: 'ก้นขวา' },
  { id: 'deltoid-L', label: 'ไหล่ซ้าย' },
  { id: 'deltoid-R', label: 'ไหล่ขวา' },
  { id: 'thigh-L', label: 'ขาซ้าย' },
  { id: 'thigh-R', label: 'ขาขวา' },
];

let bangkokMidnightTimer = null;

/** Empty-shell calendar loading: fall back to local grid if snapshot is slow. */
const CALENDAR_LOADING_TIMEOUT_MS = 8000;
let calendarLoadingTimer = null;
/** After timeout, keep showing the (possibly empty) grid until snapshot / leave. */
let calendarLoadingTimedOut = false;

export function initHormoneView(bindings) {
  api = bindings || null;
  const sheet = api?.sheetEl;
  if (sheet && sheet.dataset.hormoneBound !== '1') {
    sheet.dataset.hormoneBound = '1';
    sheet.addEventListener('click', onSheetClick);
    sheet.addEventListener('change', onSheetChange);
    sheet.addEventListener('input', onSheetInput);
    sheet.addEventListener('submit', (e) => {
      const id = e.target?.id;
      if (!id) return;
      if (id === 'hormone-drug-form' || id === 'hormone-dose-form'
        || id === 'hormone-lab-type-form' || id === 'hormone-lab-result-form'
        || id === 'hormone-lab-marker-form'
        || id === 'hormone-stock-form' || id === 'hormone-symptom-form'
        || id === 'hormone-entry-edit-form'
        || id === 'hormone-phase-form'
        || id === 'hormone-type-form'
        || id === 'hormone-custom-entry-form'
        || id === 'hormone-plan-form') {
        e.preventDefault();
        if (id === 'hormone-drug-form') saveDrugForm();
        else if (id === 'hormone-dose-form') saveDoseForm();
        else if (id === 'hormone-lab-type-form') saveLabTypeForm();
        else if (id === 'hormone-lab-result-form') saveLabResultForm();
        else if (id === 'hormone-lab-marker-form') saveLabMarkerForm();
        else if (id === 'hormone-stock-form') saveStockForm();
        else if (id === 'hormone-symptom-form') saveSymptomForm();
        else if (id === 'hormone-entry-edit-form') saveEntryEditForm();
        else if (id === 'hormone-phase-form') savePhaseForm();
        else if (id === 'hormone-type-form') saveTypeForm();
        else if (id === 'hormone-custom-entry-form') saveCustomEntryForm();
        else if (id === 'hormone-plan-form') savePlanForm();
      }
    });
    // Enter on a marker input → next field (plan); never submit a half-filled form.
    sheet.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const el = e.target;
      if (!(el instanceof HTMLInputElement)) return;
      if (!el.classList.contains('hormone-lab-val')) return;
      const form = el.closest('#hormone-lab-result-form');
      if (!form) return;
      e.preventDefault();
      const inputs = [...form.querySelectorAll('.hormone-lab-val')];
      const i = inputs.indexOf(el);
      if (i < 0) return;
      if (i < inputs.length - 1) {
        const next = inputs[i + 1];
        const det = next.closest('details');
        if (det) det.open = true;
        next.focus();
        return;
      }
      document.getElementById('hormone-lab-result-note')?.focus();
    });
  }
  // Arm reminders on app start (not only when the ฮอร์โมน sheet paints).
  syncHormoneLocalReminders();
  scheduleBangkokMidnightHormoneArm();
  bindHormonePopstate();
}

/** True while any sheet/form is open (skip external repaints) — incl. lab-trend / lab-marker. */
export function isHormoneFormOpen() {
  return uiMode !== 'list' && uiMode !== 'stock-all';
}

export function paintHormoneSheet({ force = false } = {}) {
  const sheet = api?.sheetEl;
  if (!sheet) return;
  if (isHormoneFormOpen() && !force) {
    refreshHormoneDueBadge();
    refreshTodayHormoneChip();
    syncHormoneLocalReminders();
    return;
  }
  const lb = normalizeLogbook(api.getLogbook?.());
  syncCalendarLoadingFallback(lb, sheet);
  sheet.innerHTML = renderShell(lb);
  sheet.classList.toggle('is-lab-result-form', uiMode === 'lab-result');
  if (uiMode === 'lab-result') sheet.scrollTop = 0;
  afterPaint(sheet);
  refreshHormoneDueBadge();
  refreshTodayHormoneChip();
  syncHormoneLocalReminders();
}

/** Clear loading fallback timer (and timed-out flag) when hormone pane closes. */
export function clearHormoneCalendarLoadingFallback() {
  clearCalendarLoadingTimer();
  calendarLoadingTimedOut = false;
}

function clearCalendarLoadingTimer() {
  if (calendarLoadingTimer != null) {
    clearTimeout(calendarLoadingTimer);
    calendarLoadingTimer = null;
  }
}

function armCalendarLoadingFallback() {
  if (calendarLoadingTimer != null || calendarLoadingTimedOut) return;
  calendarLoadingTimer = setTimeout(() => {
    calendarLoadingTimer = null;
    calendarLoadingTimedOut = true;
    const sheet = api?.sheetEl;
    if (segment === 'calendar' && sheet && !sheet.hidden) {
      paintHormoneSheet({ force: true });
    }
  }, CALENDAR_LOADING_TIMEOUT_MS);
}

/**
 * Arm timer while the loading card is shown; clear on snapshot / leave calendar /
 * leave pane so it cannot leak or fire after the user has moved on.
 */
function syncCalendarLoadingFallback(lb, sheet) {
  const wantLoading = segment === 'calendar'
    && sheet
    && !sheet.hidden
    && shouldShowCalendarLoading(lb);
  if (wantLoading) {
    armCalendarLoadingFallback();
    return;
  }
  clearCalendarLoadingTimer();
  if (
    segment !== 'calendar'
    || sheet?.hidden
    || logbookHasContent(lb)
    || !isAwaitingFirstSnapshot()
  ) {
    calendarLoadingTimedOut = false;
  }
}

function afterPaint(sheet) {
  // Delegated scrub listeners survive innerHTML; do not clear the bound flag.
  bindCalorieChartScrub(sheet);
  bindCalendarSwipe(sheet);
  if (isHormoneFormOpen() || (segment === 'calendar' && calView?.sheetOpen)) {
    armHormoneHistory();
  }
  if (uiMode === 'lab-result' && labFocusMarker) focusLabMarkerInput(sheet);
}

function loadHormoneRemindPrefs() {
  try {
    const raw = store.getItem(STORAGE_KEYS.HORMONE_REMIND);
    const parsed = raw ? JSON.parse(raw) : null;
    return {
      enabled: Boolean(parsed?.enabled),
    };
  } catch {
    return { enabled: false };
  }
}

function saveHormoneRemindPrefs(prefs) {
  try {
    store.setItem(STORAGE_KEYS.HORMONE_REMIND, JSON.stringify({
      enabled: Boolean(prefs?.enabled),
      at: nowMs(),
    }));
  } catch { /* ignore */ }
}

/**
 * Arm opt-in local reminders with stable Bangkok-morning fireAt.
 * Safe to call from app start / today-card / visibility / midnight / sheet paint.
 * Does not request Notification permission (user tap only).
 */
export function syncHormoneLocalReminders() {
  if (!api?.getLogbook) return;
  const prefs = loadHormoneRemindPrefs();
  const lb = normalizeLogbook(api.getLogbook());
  const items = reminderDueItems(lb, bangkokDateKey());
  syncLocalHealthReminders(items, {
    enabled: prefs.enabled,
    title: 'แคลโน้ต',
    reminderHour: 8,
  });
}

/** Re-arm badge/chip/reminders just after Bangkok midnight while the page stays open. */
function scheduleBangkokMidnightHormoneArm() {
  if (typeof window === 'undefined') return;
  if (bangkokMidnightTimer) {
    clearTimeout(bangkokMidnightTimer);
    bangkokMidnightTimer = null;
  }
  const today = bangkokDateKey();
  const tomorrow = addDays(today, 1);
  const fireAt = bangkokWallClockMs(tomorrow, 0, 5);
  if (!Number.isFinite(fireAt)) return;
  const delay = Math.max(5_000, Math.min(fireAt - Date.now(), 24 * 60 * 60 * 1000));
  bangkokMidnightTimer = setTimeout(() => {
    bangkokMidnightTimer = null;
    refreshHormoneDueBadge();
    refreshTodayHormoneChip();
    syncHormoneLocalReminders();
    scheduleBangkokMidnightHormoneArm();
  }, delay);
}

export function refreshHormoneDueBadge() {
  const btn = api?.dockBtn;
  if (!btn) return;
  const lb = normalizeLogbook(api.getLogbook?.());
  const due = dueItems(lb, bangkokDateKey());
  const n = Array.isArray(due) ? due.filter((d) => d.kind === 'dose' || d.kind === 'lab').length : 0;
  btn.classList.toggle('has-due', n > 0);
  let badge = btn.querySelector('.hormone-due-badge');
  if (n > 0) {
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'hormone-due-badge';
      badge.setAttribute('aria-hidden', 'true');
      btn.appendChild(badge);
    }
    badge.textContent = n > 9 ? '9+' : String(n);
  } else if (badge) {
    badge.remove();
  }
  const stockLow = hasStockAlert(lb);
  btn.classList.toggle('has-stock-alert', stockLow);
  let stockBadge = btn.querySelector('.hormone-stock-badge');
  if (stockLow) {
    if (!stockBadge) {
      stockBadge = document.createElement('span');
      stockBadge.className = 'hormone-stock-badge';
      stockBadge.setAttribute('aria-hidden', 'true');
      btn.appendChild(stockBadge);
    }
  } else if (stockBadge) {
    stockBadge.remove();
  }
}

/** Chip on บันทึก today card for due/overdue doses. */
export function refreshTodayHormoneChip() {
  let el = api?.todayChipEl || document.getElementById('calorie-today-hormone-chip');
  if (el) {
    const lb = normalizeLogbook(api.getLogbook?.());
    const due = dueItems(lb, bangkokDateKey()).filter((d) => d.kind === 'dose');
    if (!due.length) {
      el.hidden = true;
      el.textContent = '';
    } else {
      const d = due[0];
      const siteBit = d.site && !d.oral ? ` · ${siteLabel(d.site)}` : '';
      el.hidden = false;
      el.textContent = d.overdue
        ? `${d.name} · เลยกำหนด ${d.overdueDays} วัน${siteBit}`
        : `วันนี้${d.oral ? 'กิน' : 'ฉีด'} ${d.name}${siteBit}`;
    }
  }
  // Today-card paint also re-arms local reminders (app may never open ฮอร์โมน sheet).
  syncHormoneLocalReminders();
}

function renderShell(lb) {
  if (uiMode === 'drug-form') return renderDrugForm(lb);
  if (uiMode === 'dose') return renderDoseSheet(lb);
  if (uiMode === 'lab-form') return renderLabTypeForm(lb);
  if (uiMode === 'lab-result') return renderLabResultForm(lb);
  if (uiMode === 'lab-trend') return renderLabTrendSheet(lb);
  if (uiMode === 'lab-marker') return renderLabMarkerSheet(lb);
  if (uiMode === 'stock-form') return renderStockForm(lb);
  if (uiMode === 'symptom') return renderSymptomSheet(lb);
  if (uiMode === 'entry-edit') return renderEntryEdit(lb);
  if (uiMode === 'stock-all') return renderStockAll(lb);
  if (uiMode === 'phase-list') return renderPhaseList(lb);
  if (uiMode === 'phase-form') return renderPhaseForm(lb);
  if (uiMode === 'type-form') return renderTypeForm(lb);
  if (uiMode === 'custom-entry') return renderCustomEntryForm(lb);
  if (uiMode === 'remind') return renderRemindSettings(lb);
  if (uiMode === 'plan-list') return renderPlanList(lb);
  if (uiMode === 'plan-form') return renderPlanForm(lb);

  const seg = renderSegments(lb);
  let body = '';
  if (segment === 'meds') body = renderMedsPane(lb);
  else if (segment === 'calendar') body = renderCalendarPane(lb);
  else if (segment === 'labs') body = renderLabsPane(lb);
  else if (segment === 'stock') body = renderStockPane(lb);
  else if (segment === 'overview') body = renderOverviewPane(lb);
  else body = renderOtherPane(lb);

  return `<div class="hormone-pane">
    <header class="hormone-head">
      <h2 class="hormone-title">ฮอร์โมน</h2>
      <button type="button" class="btn btn-icon hormone-hit hormone-head-gear" id="hormone-remind-btn" aria-label="ตั้งค่าแจ้งเตือน" title="ตั้งค่าแจ้งเตือน"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2"/></svg></button>
    </header>
    ${renderStockAlertBanners(lb, 'tab')}
    ${seg}
    ${body}
    <p class="hormone-disclaimer">ข้อมูลส่วนตัว ไม่ใช่คำแนะนำทางการแพทย์ ปรึกษาแพทย์</p>
  </div>`;
}

function renderStockAlertBanners(lb, where, typeId = '') {
  const alerts = listStockAlerts(lb).filter((a) => !typeId || a.typeId === typeId);
  if (!alerts.length) return '';
  return `<div class="hormone-stock-banners" data-stock-banner-where="${escapeAttr(where)}">
    ${alerts.map((a) => `<button type="button" class="hormone-stock-banner hormone-hit is-${escapeAttr(a.level)}" data-hormone-stock="${escapeAttr(a.typeId)}" data-stock-alert="${escapeAttr(a.level)}">${escapeHtml(a.text)}</button>`).join('')}
  </div>`;
}

function renderSegments(lb) {
  const items = [
    ['meds', 'ยา'],
    ['calendar', 'ปฏิทิน'],
    ['labs', 'เลือด'],
    ['stock', 'สต็อก'],
    ['overview', 'ภาพรวม'],
    ['other', 'อื่นๆ'],
  ];
  const stockLow = hasStockAlert(lb);
  return `<div class="hormone-seg hormone-main-seg" role="tablist" aria-label="หมวดฮอร์โมน">
    ${items.map(([id, label]) => {
      const on = segment === id;
      const badge = id === 'stock' && stockLow
        ? '<span class="hormone-stock-badge" aria-hidden="true"></span>'
        : '';
      return `<button type="button" class="hormone-seg-btn hormone-hit${on ? ' is-on' : ''}${id === 'stock' && stockLow ? ' has-stock-alert' : ''}" data-hormone-seg="${id}" role="tab" aria-selected="${on ? 'true' : 'false'}">${label}${badge}</button>`;
    }).join('')}
  </div>`;
}

function ensureCalView(todayKey = bangkokDateKey()) {
  if (calView) return calView;
  const ym = parseYearMonth(todayKey);
  calView = { year: ym.year, month: ym.month, selected: todayKey, sheetOpen: false };
  return calView;
}

function resetCalView(todayKey = bangkokDateKey()) {
  const ym = parseYearMonth(todayKey);
  calView = { year: ym.year, month: ym.month, selected: todayKey, sheetOpen: false };
}

function renderCalDots(dots) {
  return (dots || []).map((d) => {
    if (d.kind === 'done') return '<span class="hcal-dot hcal-dot-done" aria-hidden="true"></span>';
    if (d.kind === 'due') return '<span class="hcal-dot hcal-dot-due" aria-hidden="true"></span>';
    if (d.kind === 'overdue') {
      return '<span class="hcal-dot hcal-dot-due is-overdue" aria-hidden="true"><span class="hcal-bang">!</span></span>';
    }
    if (d.kind === 'blood') return '<span class="hcal-dot hcal-dot-blood" aria-hidden="true"></span>';
    if (d.kind === 'oral') return '<span class="hcal-dot hcal-dot-oral" aria-hidden="true"></span>';
    if (d.kind === 'more') return `<span class="hcal-more" aria-hidden="true">+${d.n}</span>`;
    return '';
  }).join('');
}

function renderCalendarLegend() {
  return `<p class="hcal-legend" aria-label="สัญลักษณ์ปฏิทิน">
    <span class="hcal-leg-item"><span class="hcal-dot hcal-dot-done" aria-hidden="true"></span> ทำแล้ว</span>
    <span class="hcal-leg-item"><span class="hcal-dot hcal-dot-due" aria-hidden="true"></span> แผนฉีด</span>
    <span class="hcal-leg-item"><span class="hcal-dot hcal-dot-blood" aria-hidden="true"></span> ตรวจเลือด</span>
    <span class="hcal-leg-item"><span class="hcal-dot hcal-dot-oral" aria-hidden="true"></span> ยากิน/วิตามิน</span>
  </p>`;
}

/** True only while online+signed-in and the first cloud snapshot has not landed. */
function isAwaitingFirstSnapshot() {
  if (typeof api?.isAwaitingFirstSnapshot === 'function') {
    return Boolean(api.isAwaitingFirstSnapshot());
  }
  return false;
}

/**
 * Loading card only for the empty-shell race: no local live types/entries yet,
 * and a snapshot is actually expected. Never hide real local dots; never stick
 * forever when offline / signed out / watch never fires. After the 8s fallback,
 * show the (empty) grid even while still awaiting a snapshot.
 */
function shouldShowCalendarLoading(lb) {
  if (logbookHasContent(lb)) return false;
  if (calendarLoadingTimedOut) return false;
  return isAwaitingFirstSnapshot();
}

function renderCalendarPane(lb) {
  const todayKey = bangkokDateKey();
  const view = ensureCalView(todayKey);
  if (shouldShowCalendarLoading(lb)) {
    return `<div class="hcal-wrap">
      <div class="hcal-card hcal-loading" role="status" aria-live="polite">
        <p class="hcal-loading-msg">กำลังโหลด…</p>
      </div>
    </div>`;
  }
  const model = buildMonthModel(lb, view.year, view.month, { todayKey });
  const canPrev = canShiftMonth(view.year, view.month, -1, todayKey);
  const canNext = canShiftMonth(view.year, view.month, 1, todayKey);
  const cells = model.cells.map((c) => {
    const sel = c.date === view.selected;
    const cls = [
      'hcal-cell',
      c.inMonth ? '' : 'is-out',
      c.isToday ? 'is-today' : '',
      sel ? 'is-sel' : '',
    ].filter(Boolean).join(' ');
    return `<button type="button" class="${cls}" data-cal-day="${escapeAttr(c.date)}" aria-label="${escapeAttr(c.aria)}"${c.isToday ? ' aria-current="date"' : ''}>
      <span class="hcal-num">${c.day}</span>
      <span class="hcal-dots">${renderCalDots(c.dots)}</span>
    </button>`;
  }).join('');
  const weekdays = model.weekdayLabels.map((w) => `<span class="hcal-wd">${escapeHtml(w)}</span>`).join('');
  const todayBtn = model.showTodayChip
    ? '<button type="button" class="hcal-today-chip hormone-hit" id="hormone-cal-today">วันนี้</button>'
    : '';
  const sheet = view.sheetOpen ? renderCalendarDaySheet(lb, view.selected, todayKey) : '';
  const toast = calToast
    ? `<div class="hcal-toast" role="status">${escapeHtml(calToast.msg)}
        <button type="button" class="hcal-undo hormone-hit" id="hormone-cal-undo">เลิกทำ</button></div>`
    : '';
  return `<div class="hcal-wrap">
    <div class="hcal-card">
      <div class="hcal-month-row">
        <button type="button" class="hcal-nav hormone-hit" data-cal-nav="-1" aria-label="เดือนก่อน" ${canPrev ? '' : 'disabled'}>‹</button>
        <div class="hcal-title-block">
          <h3 class="hcal-title">${escapeHtml(model.title)}</h3>
          ${todayBtn}
        </div>
        <button type="button" class="hcal-nav hormone-hit" data-cal-nav="1" aria-label="เดือนถัดไป" ${canNext ? '' : 'disabled'}>›</button>
      </div>
      <div class="hcal-weekdays" aria-hidden="true">${weekdays}</div>
      <div class="hcal-grid" role="grid">${cells}</div>
      ${renderCalendarLegend()}
    </div>
    ${renderCalendarPlanCard(lb, todayKey)}
    ${sheet}
    ${toast}
  </div>`;
}

function planStatusLabel(p, status, todayKey) {
  if (status === 'done') return '✓ ฉีดแล้ว';
  if (status === 'missed') return 'ข้าม/เลื่อน';
  if (status === 'overdue') return `เลยกำหนด ${daysBetween(p.d, todayKey)} วัน`;
  return relativeDayChip(p.d, todayKey);
}

function planRowHtml(lb, p, status, todayKey) {
  const owner = planOwnerType(lb, p);
  const name = owner?.name || (p.t ? 'ยาที่ลบแล้ว' : 'ไม่ระบุยา');
  const dose = Number(p.v?.dose);
  return `<button type="button" class="hormone-plan-row hormone-hit is-${escapeAttr(status)}" data-plan-edit="${escapeAttr(p.id)}" aria-label="แก้แผน ${escapeAttr(formatThaiDate(p.d))}">
    <span class="hormone-plan-date">${escapeHtml(formatThaiDate(p.d))}</span>
    <span class="hormone-plan-meta"><span class="hormone-plan-name">${escapeHtml(name)}</span>${Number.isFinite(dose) && dose > 0 ? ` <span class="hormone-pill hormone-pill-dose">${escapeHtml(String(dose))} mg</span>` : ''}${p.v?.note ? ` <span class="hormone-plan-note">${escapeHtml(p.v.note)}</span>` : ''}</span>
    <span class="hormone-plan-status">${escapeHtml(planStatusLabel(p, status, todayKey))}</span>
  </button>`;
}

function openPlans(lb, todayKey) {
  return listPlanEntries(lb)
    .map((p) => ({ p, status: planStatus(lb, p, todayKey) }))
    .filter((r) => PLAN_OPEN.has(r.status));
}

function renderCalendarPlanCard(lb, todayKey) {
  const open = openPlans(lb, todayKey);
  const shown = open.slice(0, 6);
  const rows = shown.map((r) => planRowHtml(lb, r.p, r.status, todayKey)).join('');
  return `<section class="hormone-plan-card" aria-label="แผนฉีด">
    <div class="hormone-plan-card-head">
      <h3 class="hormone-plan-card-title">แผนฉีด</h3>
      <button type="button" class="hormone-link-btn hormone-hit" data-plan-list="calendar">จัดการแผน ›</button>
    </div>
    ${rows
    ? `<div class="hormone-plan-rows">${rows}</div>`
    : '<p class="hormone-empty-sm">ยังไม่มีแผน · แตะวันในปฏิทินเพื่อเพิ่ม (ไม่มีแผนก็ใช้งานได้)</p>'}
    ${open.length > shown.length ? `<p class="hormone-empty-sm">และอีก ${open.length - shown.length} ครั้ง</p>` : ''}
  </section>`;
}

function renderCalendarDaySheet(lb, dateKey, todayKey) {
  const items = daySheetItems(lb, dateKey, todayKey);
  const future = dateKey > todayKey;
  const copy = emptyDayCopy(dateKey, todayKey);
  const rel = relativeDayChip(dateKey, todayKey);
  const head = `${formatThaiDate(dateKey, { withWeekday: true })}`;
  const rows = items.length
    ? items.map((it) => {
      if (it.kind === 'plan') {
        const badge = it.status === 'overdue'
          ? '<span class="hcal-overdue-badge">เลยกำหนด</span>'
          : `<span class="hcal-plan-badge is-${escapeAttr(it.status)}">${escapeHtml(
            it.status === 'done' ? '✓ ฉีดแล้ว' : (it.status === 'missed' ? 'แผน · ข้าม/เลื่อน' : 'แผนฉีด'),
          )}</span>`;
        const canLog = it.typeId && !future && (it.status === 'due' || it.status === 'overdue');
        return `<div class="hcal-sheet-row">
          <div class="hcal-sheet-meta">
            <strong>${escapeHtml(it.name)}</strong>
            ${it.doseMg ? `<span class="hormone-pill hormone-pill-dose">${escapeHtml(String(it.doseMg))} mg</span>` : ''}
            ${it.note ? `<span>${escapeHtml(it.note)}</span>` : ''}
            ${badge}
          </div>
          <div class="hcal-sheet-actions">
            ${canLog ? `<button type="button" class="btn btn-primary hormone-hit" data-cal-log="${escapeAttr(it.typeId)}" data-cal-date="${escapeAttr(dateKey)}">บันทึกฉีด</button>` : ''}
            <button type="button" class="btn btn-secondary hormone-hit" data-plan-edit="${escapeAttr(it.planId)}">แก้แผน</button>
          </div>
        </div>`;
      }
      const overdue = it.overdue
        ? '<span class="hcal-overdue-badge">เลยกำหนด</span>'
        : '';
      const action = (() => {
        if (it.kind === 'dose-done' || it.kind === 'oral-done') {
          return `<button type="button" class="btn btn-secondary hormone-hit" data-cal-edit="${escapeAttr(it.entryId)}">แก้ไข</button>`;
        }
        if (it.kind === 'blood-done') {
          return `<button type="button" class="btn btn-secondary hormone-hit" data-cal-lab-edit="${escapeAttr(it.entryId)}" data-lab-type="${escapeAttr(it.typeId)}">แก้ไข</button>`;
        }
        if (it.kind === 'blood-due') {
          return `<button type="button" class="btn btn-primary hormone-hit" data-cal-lab="${escapeAttr(it.typeId)}" data-cal-date="${escapeAttr(dateKey)}">บันทึกผลเลือด</button>`;
        }
        if (future) {
          return '<span class="hcal-future-label">ยังไม่ถึงวัน</span>';
        }
        const lab = it.oral ? 'กินแล้ว' : 'บันทึกฉีด';
        return `<button type="button" class="btn btn-primary hormone-hit" data-cal-log="${escapeAttr(it.typeId)}" data-cal-date="${escapeAttr(dateKey)}">${lab}</button>`;
      })();
      const loggedSite = it.kind === 'dose-done' ? lb.entries?.[it.entryId]?.v?.site : '';
      return `<div class="hcal-sheet-row">
        <div class="hcal-sheet-meta">
          <strong>${escapeHtml(it.name)}</strong>
          ${it.doseMg ? `<span class="hormone-pill hormone-pill-dose">${escapeHtml(String(it.doseMg))} mg</span>` : ''}
          ${loggedSite ? `<span class="hormone-pill hormone-pill-site">${escapeHtml(siteLabel(loggedSite))}</span>` : ''}
          ${overdue}
        </div>
        ${action}
      </div>`;
    }).join('')
    : `<div class="hcal-sheet-empty">
        <p>${escapeHtml(copy.title)}</p>
        <p class="hormone-empty-sm">${escapeHtml(copy.sub)}</p>
      </div>`;
  const addRow = `<div class="hcal-sheet-add">
      <button type="button" class="btn btn-secondary hormone-hit" data-plan-add="${escapeAttr(dateKey)}">+ แผนฉีด</button>
      <button type="button" class="btn btn-secondary hormone-hit" id="hormone-cal-add-med" data-cal-date="${escapeAttr(dateKey)}">+ บันทึกยา</button>
      <button type="button" class="btn btn-secondary hormone-hit" id="hormone-cal-add-lab" data-cal-date="${escapeAttr(dateKey)}">+ ผลเลือด</button>
    </div>`;
  return `<div class="hcal-day-sheet" role="dialog" aria-label="${escapeAttr(head)}">
    <header class="hcal-sheet-head">
      <div>
        <h3>${escapeHtml(head)}</h3>
        <span class="hcal-rel">${escapeHtml(rel)}</span>
      </div>
      <button type="button" class="btn btn-secondary hormone-hit" id="hormone-day-close">ปิด</button>
    </header>
    <div class="hcal-sheet-body">${rows}</div>
    ${addRow}
  </div>`;
}

function renderMedsPane(lb) {
  const meds = listLiveMedTypes(lb);
  if (!meds.length) {
    return `<p class="hormone-empty">ยังไม่มีรายการยา · แตะ เพิ่มยา เพื่อเริ่ม</p>
      <div class="hormone-actions">
        <button type="button" class="btn btn-primary hormone-hit" id="hormone-add-btn">+ เพิ่มยา</button>
      </div>`;
  }
  const cards = meds.map((t) => renderMedCard(lb, t)).join('');
  return `${renderHormoneHero(lb, meds)}<div class="hormone-meds">${cards}</div>
    <div class="hormone-actions">
      <button type="button" class="btn btn-primary hormone-hit" id="hormone-add-btn">+ เพิ่มยา</button>
    </div>`;
}

/** Display-only summary. Injectable intervals come only from user plans and logged doses. */
function renderHormoneHero(lb, meds) {
  const today = bangkokDateKey();
  const injectables = meds.filter((m) => !isOralMed(m));
  const candidates = (injectables.length ? injectables : meds).map((m) => ({
    m,
    upcoming: upcomingDoses(m, lb, { count: 2, typeId: m.id }),
  }));
  const scheduled = candidates.filter((c) => c.upcoming[0])
    .sort((a, b) => String(a.upcoming[0].date).localeCompare(String(b.upcoming[0].date)));
  const chosen = scheduled[0] || candidates[0];
  if (!chosen) return '';
  const { m: t, upcoming } = chosen;
  const first = upcoming[0];
  const med = t.med || {};
  const oral = isOralMed(t);
  const last = latestDoseEntry(lb, t.id);
  const suggested = oral ? '' : suggestSite(med.sites, last?.v?.site);
  const dose = Number(first?.doseMg) > 0
    ? Number(first.doseMg)
    : (activeDoseMg(med, today) || Number(med.doseMg) || 0);

  let interval = '—';
  let intervalLabel = oral ? 'กำหนด' : 'ระยะห่างตามแผน';
  if (oral) {
    interval = formatMedSchedule(med) || '—';
  } else {
    let gap = 0;
    if (first && upcoming[1]) gap = daysBetween(first.date, upcoming[1].date);
    else if (first && last?.d) gap = daysBetween(last.d, first.date);
    if (gap <= 0) {
      const dates = [...new Set(listLiveEntriesForType(lb, t.id)
        .filter(isDoseEntry).map((e) => e.d).filter(Boolean))].sort();
      if (dates.length >= 2) {
        gap = daysBetween(dates[dates.length - 2], dates[dates.length - 1]);
        intervalLabel = 'ระยะห่างที่บันทึก';
      }
    }
    if (gap > 0) interval = `${gap} วัน`;
    else if (!first) interval = 'ยังไม่มีแผน';
  }

  const status = first
    ? (first.overdue ? first.label : (first.date === today ? 'วันนี้' : first.label))
    : (oral ? 'ยังไม่มีตาราง' : 'ยังไม่มีแผนฉีด');
  const heading = first
    ? (oral ? 'ครั้งถัดไป' : 'ครั้งถัดไปตามแผน')
    : (last ? (oral ? 'กินล่าสุด' : 'ฉีดล่าสุด') : (oral ? 'ยาที่กิน' : 'ยาฉีด'));
  const mainDate = first
    ? formatThaiDate(first.date)
    : (last ? formatThaiDate(last.d) : t.name);
  const lastBits = last
    ? [
      formatThaiDate(last.d, { withWeekday: false }),
      last.v?.dose != null ? `${last.v.dose} mg` : '',
      !oral && last.v?.site ? siteLabel(last.v.site) : '',
    ].filter(Boolean).join(' · ')
    : '';

  return `<section class="hormone-hero" aria-label="สรุปฮอร์โมน">
    ${renderStockAlertBanners(lb, 'hero', t.id)}
    <div class="hormone-hero-top">
      <span class="hormone-hero-name">${escapeHtml(t.name)}</span>
      <span class="hormone-hero-status${first?.overdue ? ' is-overdue' : ''}">${escapeHtml(status || '')}</span>
    </div>
    <p class="hormone-hero-kicker">${escapeHtml(heading)}</p>
    <p class="hormone-hero-date">${escapeHtml(mainDate)}</p>
    <dl class="hormone-hero-grid">
      <div><dt>โดส</dt><dd>${dose ? `${escapeHtml(String(dose))} mg` : '—'}</dd></div>
      <div><dt>${oral ? 'ประเภท' : 'ที่ฉีดแนะนำ'}</dt><dd>${oral ? 'ยากิน' : escapeHtml(suggested ? siteLabel(suggested) : '—')}</dd></div>
      <div><dt>${escapeHtml(intervalLabel)}</dt><dd>${escapeHtml(interval)}</dd></div>
    </dl>
    <p class="hormone-hero-last">${oral ? 'กินล่าสุด' : 'ฉีดล่าสุด'}: ${escapeHtml(lastBits || 'ยังไม่มีบันทึก')}</p>
    <div class="hormone-hero-actions">
      <button type="button" class="btn hormone-hit hormone-hero-log" data-hormone-hero-log="${escapeAttr(t.id)}">${escapeHtml(tickLabel(t))}</button>
      <button type="button" class="btn hormone-hit hormone-hero-detail" data-hormone-hero-detail="${escapeAttr(t.id)}">ระบุรายละเอียด</button>
    </div>
  </section>`;
}

function renderMedCard(lb, t) {
  const med = t.med || {};
  const oral = isOralMed(t);
  const upcoming = upcomingDoses(t, lb, { count: 5, typeId: t.id });
  const first = upcoming[0];
  const last = latestDoseEntry(lb, t.id);
  const suggested = oral ? '' : suggestSite(med.sites, last?.v?.site);
  const st = stockStatus(lb, t);
  const today = bangkokDateKey();
  const phaseNow = activePhase(med, first?.date || today);
  const displayDose = Number(first?.doseMg) > 0
    ? Number(first.doseMg)
    : (activeDoseMg(med, today) || Number(med.doseMg) || 0);
  const phaseSched = !oral
    ? ''
    : (phaseNow?.id && phaseNow.id !== '_' ? formatMedSchedule(phaseNow) : formatMedSchedule(med));
  const dates = upcoming.map((u) => {
    const cls = u.overdue ? ' is-overdue' : (u.date === today ? ' is-today' : '');
    return `<span class="hormone-date-chip${cls}">${escapeHtml(formatThaiDate(u.date))}</span>`;
  }).join('');
  const tickBtn = `<button type="button" class="btn btn-primary hormone-tick hormone-hit" data-hormone-tick="${escapeAttr(t.id)}">${escapeHtml(tickLabel(t))}</button>`;
  const emptyDue = oral
    ? '<p class="hormone-empty-sm">ยังไม่มีตาราง</p>'
    : `<p class="hormone-empty-sm">ยังไม่มีแผนฉีด · ฉีดเมื่อไหร่ก็กดบันทึกได้</p>${tickBtn}`;
  const dueBlock = first
    ? `<div class="hormone-next">
        <div class="hormone-next-title">${oral ? 'ครั้งถัดไป' : 'ครั้งถัดไปตามแผน'} · ${escapeHtml(t.name)} ${displayDose ? `${displayDose} mg` : ''}</div>
        <div class="hormone-next-when">${escapeHtml(formatThaiDate(first.date))} · ${escapeHtml(first.label)}</div>
        ${!oral && suggested ? `<div class="hormone-next-site">ที่ฉีด: ${escapeHtml(siteLabel(suggested))}${last?.v?.site ? `  (ครั้งก่อน: ${escapeHtml(siteLabel(last.v.site))})` : ''}</div>` : ''}
      </div>
      ${tickBtn}
      <div class="hormone-upcoming" aria-label="${oral ? 'กำหนดถัดไป' : 'แผนฉีดถัดไป'}">${dates}</div>`
    : emptyDue;

  const openPlanCount = oral
    ? 0
    : plansForMed(lb, t.id).filter((p) => PLAN_OPEN.has(planStatus(lb, p, today))).length;
  const planLine = oral
    ? ''
    : `<div class="hormone-phase-line hormone-plan-line">
      <span>${openPlanCount ? `แผนฉีด ${openPlanCount} ครั้ง` : 'แผนฉีด: ยังไม่ได้วาง'}</span>
      <button type="button" class="hormone-link-btn hormone-hit" data-plan-list="list">จัดการแผน</button>
    </div>`;

  const stockLine = st.qtyTracked
    ? `<div class="hormone-stock-line">คงเหลือ ${escapeHtml(String(st.ampsLeft))}${st.runOutDate ? ` · หมด ~${escapeHtml(formatThaiDate(st.runOutDate, { withWeekday: false }))}` : ''}
        <button type="button" class="hormone-link-btn hormone-hit" data-hormone-stock="${escapeAttr(t.id)}">เติม</button></div>`
    : `<div class="hormone-stock-line">ไม่นับจำนวน
        <button type="button" class="hormone-link-btn hormone-hit" data-hormone-stock="${escapeAttr(t.id)}">นับใหม่</button></div>`;

  const phases = sortPhases(med.phases);
  const phaseLine = `<div class="hormone-phase-line">
      <span>${phases.length
        ? `ช่วงแผน: ${escapeHtml(phases.map((p) => p.label || p.from).join(' → '))}`
        : 'ยังไม่มีช่วงแผน'}</span>
      <button type="button" class="hormone-link-btn hormone-hit" data-hormone-phases="${escapeAttr(t.id)}">แก้ไขช่วงแผน</button>
    </div>`;

  const hist = listLiveEntriesForType(lb, t.id)
    .filter((e) => isDoseEntry(e) || e.kind === 'symptom')
    .slice(0, 8)
    .map((e) => {
      if (e.kind === 'symptom') {
        const tags = (e.v?.tags || []).map(symptomTagLabel).join(' · ');
        const bits = [
          formatThaiDate(e.d),
          'อาการ',
          tags,
          e.v?.note || '',
        ].filter(Boolean).join(' · ');
        return `<button type="button" class="hormone-hist-row hormone-hit is-symptom" data-hormone-symptom="${escapeAttr(e.id)}" aria-label="แก้ไขอาการ">
          <span>${escapeHtml(bits)}</span>
        </button>`;
      }
      return `<button type="button" class="hormone-hist-row hormone-hist-dose hormone-hit" data-hormone-entry="${escapeAttr(e.id)}" aria-label="แก้ไขรายการ">
        <span class="hormone-hist-content">
          <span class="hormone-hist-top">
            <span class="hormone-hist-date">${escapeHtml(formatThaiDate(e.d))}</span>
            ${e.tm ? `<span class="hormone-hist-time">${escapeHtml(e.tm)}</span>` : ''}
          </span>
          <span class="hormone-hist-pills">
            ${e.v?.dose != null ? `<span class="hormone-pill hormone-pill-dose">${escapeHtml(String(e.v.dose))} mg</span>` : ''}
            ${e.v?.site ? `<span class="hormone-pill hormone-pill-site">${escapeHtml(siteLabel(e.v.site))}</span>` : ''}
            ${e.v?.note ? `<span class="hormone-hist-note">${escapeHtml(e.v.note)}</span>` : ''}
          </span>
        </span>
        <span class="hormone-hist-chev" aria-hidden="true">›</span>
      </button>`;
    }).join('');

  return `<section class="hormone-med-card" data-med-id="${escapeAttr(t.id)}">
    <div class="hormone-med-card-head">
      <button type="button" class="hormone-drug-name-btn hormone-hit" data-hormone-edit="${escapeAttr(t.id)}">${escapeHtml(t.name)}</button>
      <span class="hormone-drug-meta">${escapeHtml([displayDose ? `${displayDose} mg` : '', phaseSched].filter(Boolean).join(' · '))}</span>
    </div>
    ${dueBlock}
    ${planLine}
    ${stockLine}
    ${phaseLine}
    ${hist ? `<div class="hormone-hist hormone-med-hist" aria-label="ประวัติ"><h3 class="hormone-hist-title">ประวัติ</h3>${hist}</div>` : ''}
  </section>`;
}

function loadLabUi() {
  try {
    const p = JSON.parse(store.getItem(LAB_UI_KEY) || 'null');
    const collapsed = {};
    if (p?.collapsed && typeof p.collapsed === 'object') {
      for (const [k, v] of Object.entries(p.collapsed)) if (v) collapsed[k] = true;
    }
    return { collapsed, deltaMode: p?.deltaMode === 'pct' ? 'pct' : 'abs' };
  } catch {
    return { collapsed: {}, deltaMode: 'abs' };
  }
}

function saveLabUi(p) {
  try {
    store.setItem(LAB_UI_KEY, JSON.stringify({
      collapsed: p?.collapsed || {},
      deltaMode: p?.deltaMode === 'pct' ? 'pct' : 'abs',
    }));
  } catch { /* ignore */ }
}

function isLabEntry(e) {
  return Boolean(e) && !e.del && (!e.kind || e.kind === 'lab');
}

function liveLabType(lb, id) {
  const t = id ? lb.types[id] : null;
  return t && !t.del && t.tpl === 'lab' ? t : null;
}

function activeLabType(lb) {
  const labs = listLiveTypesByTpl(lb, 'lab');
  const t = labs.find((x) => x.id === labActiveTypeId) || labs[0] || null;
  return { labs, t };
}

function calorieDaysSafe() {
  return typeof api?.getCalorieDays === 'function' ? (api.getCalorieDays() || []) : [];
}

/** Read-only weight + measure info from the calorie day (never written back). */
function calorieWeightInfoOn(days, dateKey) {
  if (!Array.isArray(days) || !dateKey) return null;
  const day = days.find((d) => d && String(d.date || d.d || '') === dateKey);
  const w = Number(day?.weight);
  if (!(day && day.weight != null && day.weight !== '' && Number.isFinite(w))) return null;
  return { w, info: bodyMeasureInfo(day, 'weight') };
}

function labCtxText(ctx) {
  if (!ctx || ctx.daysSinceDose == null) return '';
  const mg = Number(ctx.doseMg);
  return `หลังฉีด ${ctx.daysSinceDose} วัน${Number.isFinite(mg) && mg > 0 ? ` · ${mg} mg` : ''}`;
}

function labRangeText(m) {
  const lo = m?.lo == null ? null : Number(m.lo);
  const hi = m?.hi == null ? null : Number(m.hi);
  const hasLo = Number.isFinite(lo);
  const hasHi = Number.isFinite(hi);
  if (hasLo && hasHi) return `${lo}–${hi}`;
  if (hasHi) return `≤${hi}`;
  if (hasLo) return `≥${lo}`;
  return '';
}

function renderLabsPane(lb) {
  const { labs, t } = activeLabType(lb);
  if (!t) {
    return `<p class="hormone-empty">ยังไม่มีรายการตรวจเลือด</p>
      <div class="hormone-actions">
        <button type="button" class="btn btn-primary hormone-hit" id="hormone-add-lab-btn">+ เพิ่มการตรวจ</button>
      </div>`;
  }
  const ui = loadLabUi();
  const todayKey = bangkokDateKey();
  const totalCols = listLiveEntriesForType(lb, t.id).filter(isLabEntry).length;
  const maxCols = labShowOlder ? LAB_COLS_OLDER : LAB_COLS_DEFAULT;
  const table = buildLabTable(t, lb, {
    calorieDays: calorieDaysSafe(),
    todayKey,
    maxCols,
    deltaMode: ui.deltaMode,
  });
  const due = nextLabDue(t, lb, { todayKey });
  const chips = labs.length > 1
    ? `<div class="hormone-chip-row lab-type-chips" role="tablist" aria-label="เลือกการตรวจ">${labs.map((x) => {
      const on = x.id === t.id;
      return `<button type="button" class="hormone-chip${on ? ' is-on' : ''}" data-lab-active-type="${escapeAttr(x.id)}" role="tab" aria-selected="${on ? 'true' : 'false'}">${escapeHtml(x.name)}</button>`;
    }).join('')}</div>`
    : '';
  const older = totalCols > LAB_COLS_DEFAULT
    ? `<button type="button" class="hormone-link-btn hormone-hit lab-older-btn" data-lab-show-older>${labShowOlder ? 'แสดงเฉพาะล่าสุด' : `ดูผลเก่ากว่านี้ (${totalCols - LAB_COLS_DEFAULT})`}</button>`
    : '';
  return `<div class="lab-pane">
    ${chips}
    ${renderLabSummary(t, lb, table, due)}
    ${renderLabLatestCards(table)}
    ${renderLabTable(t, table, ui)}
    ${older}
    <div class="lab-actions-row">
      <button type="button" class="btn btn-primary hormone-hit" data-lab-add-result>+ บันทึกผลตรวจ</button>
      <button type="button" class="btn btn-secondary hormone-hit" data-lab-add-marker>+ เพิ่มค่า</button>
    </div>
    <div class="lab-foot-links">
      <button type="button" class="hormone-link-btn hormone-hit" data-lab-edit-settings>⚙ แก้ไขการตรวจ</button>
      <button type="button" class="hormone-link-btn hormone-hit" id="hormone-add-lab-btn">+ เพิ่มการตรวจ</button>
    </div>
  </div>`;
}

function renderLabSummary(t, lb, table, due) {
  const latest = table.cols[0] || null;
  const ctx = latest ? labCtxText(latest.ctx) : '';
  const linkName = t.lab?.linkType && lb.types[t.lab.linkType] && !lb.types[t.lab.linkType].del
    ? lb.types[t.lab.linkType].name
    : '';
  const tips = labSuggestions(table, due, { labType: t, lb, max: 4 })
    .filter((s) => s.code !== 'disclaimer')
    .slice(0, 4);
  return `<section class="lab-summary" aria-label="สรุปผลตรวจ">
    <div class="lab-summary-head">
      <span class="lab-summary-name">${escapeHtml(t.name)}</span>
      <span class="lab-summary-meta">${escapeHtml(linkName ? `คู่กับ ${linkName}` : 'ไม่ผูกยา')}</span>
    </div>
    <div class="lab-summary-latest">${latest
      ? `ล่าสุด ${escapeHtml(formatThaiDate(latest.d))}${ctx ? ` <span class="lab-summary-ctx">· ${escapeHtml(ctx)}</span>` : ''}`
      : 'ยังไม่มีผลตรวจ'}</div>
    ${tips.length ? `<ul class="lab-sugg">${tips.map((s) => `<li data-lab-sugg="${escapeAttr(s.code)}">${escapeHtml(s.text)}</li>`).join('')}</ul>` : ''}
    <p class="lab-summary-disc">${escapeHtml(LAB_DISCLAIMER)}</p>
  </section>`;
}

/** Latest values as scannable cards. Indicators only reflect user-defined ranges. */
function renderLabLatestCards(table) {
  const latest = table.cols?.[0];
  if (!latest) return '';
  const rows = (table.groups || []).flatMap((g) => g.rows || []);
  if (!rows.length) return '';
  const cards = rows.map((row) => {
    const m = row.marker;
    const c = row.cells?.[0];
    if (!c) return '';
    const range = labRangeText(m);
    let state = 'none';
    let label = '';
    if (!c.blank) {
      if (c.status === 'hi') {
        state = 'hi';
        label = '↑ สูงกว่าช่วง';
      } else if (c.status === 'lo') {
        state = 'lo';
        label = '↓ ต่ำกว่าช่วง';
      } else if (range && c.parsed?.num != null && !c.parsed?.qual) {
        state = 'in';
        label = '✓ ในช่วงที่ตั้ง';
      }
    }
    const editable = !c.calFallback;
    const tag = editable ? 'button' : 'div';
    const attrs = editable
      ? ` type="button" data-lab-card="${escapeAttr(c.entryId)}" data-lab-card-mk="${escapeAttr(m.k)}" aria-label="${escapeAttr(`แก้ไข ${m.label || m.k} ${formatThaiDate(c.d, { withWeekday: false })}: ${c.blank ? 'ว่าง' : String(c.raw)}${label ? ` ${label}` : ''}`)}"`
      : '';
    return `<${tag} class="lab-latest-card${editable ? ' hormone-hit' : ''}"${attrs}>
      <span class="lab-latest-name">${escapeHtml(m.label || m.k)}</span>
      <span class="lab-latest-value"><strong>${escapeHtml(c.display)}</strong>${m.unit ? ` <span class="lab-latest-unit">${escapeHtml(m.unit)}</span>` : ''}</span>
      <span class="lab-latest-foot">
        ${label ? `<span class="lab-range-pill is-${state}">${label}</span>` : ''}
        ${c.calFallback ? '<span class="lab-range-pill is-none">จากแคล</span>' : ''}
        ${range ? `<span class="lab-latest-range">${escapeHtml(range)}</span>` : ''}
      </span>
    </${tag}>`;
  }).join('');
  return `<section class="lab-latest" aria-label="ผลตรวจล่าสุด">
    <div class="lab-latest-head">
      <h3>ผลตรวจล่าสุด</h3>
      <span>${escapeHtml(formatThaiDate(latest.d, { withWeekday: false }))}${latest.tm ? ` · ${escapeHtml(latest.tm)}` : ''}</span>
    </div>
    <div class="lab-latest-grid">${cards}</div>
  </section>`;
}

function renderLabTable(t, table, ui) {
  const cols = table.cols || [];
  const nCols = cols.length;
  const groups = [...(table.groups || [])];
  if (table.orphanRows?.length) {
    groups.push({ cat: LAB_ORPHAN_CAT, label: 'ไม่อยู่ในรายการ', rows: table.orphanRows });
  }
  if (!groups.length) {
    return `<p class="hormone-empty-sm lab-table-empty">ยังไม่มีค่าที่ติดตาม · กด + เพิ่มค่า</p>`;
  }
  const deltaSeg = nCols > 1
    ? `<div class="hormone-seg lab-delta-seg" role="group" aria-label="แสดงการเปลี่ยนแปลง">
        <button type="button" class="hormone-seg-btn hormone-hit${ui.deltaMode === 'abs' ? ' is-on' : ''}" data-lab-delta-mode="abs" aria-pressed="${ui.deltaMode === 'abs' ? 'true' : 'false'}">Δ ค่า</button>
        <button type="button" class="hormone-seg-btn hormone-hit${ui.deltaMode === 'pct' ? ' is-on' : ''}" data-lab-delta-mode="pct" aria-pressed="${ui.deltaMode === 'pct' ? 'true' : 'false'}">Δ %</button>
      </div>`
    : '';
  const head = `<tr>
    <th class="lab-mk" scope="col">ค่า</th>
    ${cols.map((c) => {
      const ctx = labCtxText(c.ctx);
      return `<th class="lab-col" scope="col">
        <button type="button" class="lab-col-btn hormone-hit" data-lab-col="${escapeAttr(c.entryId)}" aria-label="แก้ไขผล ${escapeAttr(formatThaiDate(c.d))}">
          <span class="lab-col-d">${escapeHtml(formatThaiDate(c.d, { withWeekday: false }))}</span>
          ${c.tm ? `<span class="lab-col-tm">${escapeHtml(c.tm)}</span>` : ''}
          ${ctx ? `<span class="lab-col-ctx">${escapeHtml(ctx)}</span>` : ''}
        </button>
      </th>`;
    }).join('')}
  </tr>`;
  const body = groups.map((g) => {
    const collapsed = Boolean(ui.collapsed[g.cat]);
    const headRow = `<tr class="lab-cat-row">
      <th class="lab-cat-th" colspan="${nCols + 1}" scope="colgroup">
        <button type="button" class="lab-cat-toggle hormone-hit" data-lab-toggle-cat="${escapeAttr(g.cat)}" aria-expanded="${collapsed ? 'false' : 'true'}">
          <span class="lab-cat-caret" aria-hidden="true">${collapsed ? '▸' : '▾'}</span>
          ${escapeHtml(g.label)} <span class="lab-cat-n">${g.rows.length}</span>
        </button>
      </th>
    </tr>`;
    if (collapsed) return headRow;
    const rows = g.rows.map((row) => {
      const m = row.marker;
      const range = labRangeText(m);
      const unitBits = [m.unit, range].filter(Boolean).join(' · ');
      const cells = row.cells.map((c) => {
        const cls = ['lab-cell'];
        if (c.status === 'hi') cls.push('lab-cell--hi');
        else if (c.status === 'lo') cls.push('lab-cell--lo');
        if (c.blank) cls.push(c.calFallback ? 'lab-cell--cal' : 'lab-cell--blank');
        const full = c.blank ? c.display : String(c.raw);
        const aria = `${m.label || m.k} ${formatThaiDate(c.d, { withWeekday: false })} ${c.blank && !c.calFallback ? 'ว่าง' : full}${c.aria ? ` ${c.aria}` : ''}`;
        const titleAttr = !c.blank && full !== c.display ? ` title="${escapeAttr(full)}"` : '';
        return `<td class="${cls.join(' ')}">
          <button type="button" class="lab-cell-btn hormone-hit" data-lab-cell="${escapeAttr(c.entryId)}" data-lab-mk="${escapeAttr(m.k)}" aria-label="${escapeAttr(aria)}"${titleAttr}>
            <span class="lab-cell-v">${escapeHtml(c.display)}</span>
            ${c.calFallback
              ? `<span class="lab-from-cal">${c.calFallbackAt
                ? (c.calFallbackAt === 'ยกมา' ? 'จากแคล · ยกมา' : `จากแคล ${escapeHtml(c.calFallbackAt)}`)
                : 'จากแคล'}</span>`
              : ''}
            ${!c.blank && c.sub ? `<span class="lab-cell-sub">${escapeHtml(c.sub)}</span>` : ''}
          </button>
        </td>`;
      }).join('');
      return `<tr class="lab-row${row.orphan ? ' is-orphan' : ''}">
        <th class="lab-mk" scope="row">
          <button type="button" class="lab-mk-btn hormone-hit" data-lab-mk-trend="${escapeAttr(m.k)}" aria-label="แนวโน้ม ${escapeAttr(m.label || m.k)}">
            <span class="lab-mk-name">${escapeHtml(m.label || m.k)}</span>
            ${unitBits ? `<span class="lab-mk-unit">${escapeHtml(unitBits)}</span>` : ''}
          </button>
        </th>
        ${cells}
      </tr>`;
    }).join('');
    return headRow + rows;
  }).join('');
  return `<section class="lab-table-wrap" aria-label="ตารางผลตรวจ">
    ${deltaSeg}
    <div class="lab-table-scroll">
      <table class="lab-table">
        <thead>${head}</thead>
        <tbody>${body}</tbody>
      </table>
    </div>
    ${!nCols ? '<p class="hormone-empty-sm lab-table-empty">ยังไม่มีผลตรวจ · กด + บันทึกผลตรวจ</p>' : ''}
  </section>`;
}

function renderStockPane(lb) {
  const overview = stockOverview(lb);
  const nLow = overview.low.length + overview.out.length;
  const meds = listLiveMedTypes(lb);
  const list = meds.map((type) => {
    const st = stockStatus(lb, type);
    const meta = st.qtyTracked
      ? `เหลือ ${escapeHtml(String(st.ampsLeft))}${st.runOutDate ? ` · หมด ~${escapeHtml(formatThaiDate(st.runOutDate, { withWeekday: false }))}` : ''}`
      : 'ยังไม่นับจำนวน';
    return `<button type="button" class="hormone-drug-card" data-hormone-stock="${escapeAttr(type.id)}">
        <span class="hormone-drug-name">${escapeHtml(type.name)}</span>
        <span class="hormone-drug-meta">${meta}</span>
      </button>`;
  }).join('');
  return `<div class="hormone-stock-pane">
    <button type="button" class="btn btn-secondary hormone-hit hormone-stock-all-btn" id="hormone-stock-all-btn">ตรวจสต็อกทั้งหมด${nLow ? ` · ${nLow} รายการ` : ''}</button>
    <p class="hormone-empty-sm">จำนวนเป็นตัวเลือก — ใส่โน้ตอย่างเดียวก็ได้ · รวมยาที่ยังไม่นับ</p>
    ${overview.out.length || overview.low.length ? `
      <div class="hormone-stock-alerts">
        ${overview.out.map(({ type, stock }) => `<div class="hormone-stock-alert is-out">${escapeHtml(type.name)} · หมด</div>`).join('')}
        ${overview.low.map(({ type, stock }) => `<div class="hormone-stock-alert is-low">${escapeHtml(type.name)} · เหลือ ${escapeHtml(String(stock.ampsLeft))}</div>`).join('')}
      </div>` : ''}
    <div class="hormone-stock-list">${list || '<p class="hormone-empty-sm">ยังไม่มียา</p>'}</div>
  </div>`;
}

function renderStockAll(lb) {
  const overview = stockOverview(lb);
  const section = (title, rows, empty) => {
    if (!rows.length) return `<section class="hormone-stock-sec"><h3>${escapeHtml(title)}</h3><p class="hormone-empty-sm">${escapeHtml(empty)}</p></section>`;
    return `<section class="hormone-stock-sec"><h3>${escapeHtml(title)}</h3>
      ${rows.map(({ type, stock }) => `
        <button type="button" class="hormone-drug-card" data-hormone-stock="${escapeAttr(type.id)}">
          <span class="hormone-drug-name">${escapeHtml(type.name)}</span>
          <span class="hormone-drug-meta">${stock.qtyTracked
            ? `เหลือ ${escapeHtml(String(stock.ampsLeft))}${stock.runOutDate ? ` · หมด ~${escapeHtml(formatThaiDate(stock.runOutDate, { withWeekday: false }))}` : ''}`
            : 'ไม่นับจำนวน'}</span>
        </button>`).join('')}
    </section>`;
  };
  return `<div class="hormone-pane">
    <header class="hormone-head">
      <button type="button" class="btn btn-secondary hormone-hit" id="hormone-form-back">‹ กลับ</button>
      <h2 class="hormone-title">ตรวจสต็อกทั้งหมด</h2>
    </header>
    ${section('หมด', overview.out, 'ไม่มี')}
    ${section('ใกล้หมด', overview.low, 'ไม่มี')}
    ${section('ไม่นับจำนวน', overview.noQty, 'ไม่มี')}
    ${section('พอ', overview.ok, 'ไม่มี')}
    <p class="hormone-disclaimer">ข้อมูลส่วนตัว ไม่ใช่คำแนะนำทางการแพทย์ ปรึกษาแพทย์</p>
  </div>`;
}

function renderOtherPane(lb) {
  const meds = listLiveMedTypes(lb);
  const vitamins = meds.filter((t) => isOralMed(t));
  const customs = [
    ...listLiveTypesByTpl(lb, 'measure'),
    ...listLiveTypesByTpl(lb, 'custom'),
  ];
  const customCards = customs.map((t) => {
    const n = listLiveEntriesForType(lb, t.id).length;
    const fieldN = (t.fields || []).length;
    return `<section class="hormone-lab-card" data-custom-type="${escapeAttr(t.id)}">
      <div class="hormone-med-card-head">
        <button type="button" class="hormone-drug-name-btn hormone-hit" data-hormone-edit-type="${escapeAttr(t.id)}">${escapeHtml(t.name)}</button>
        <span class="hormone-drug-meta">${escapeHtml(`${fieldN} ช่อง · ${n} รายการ${t.sched ? ' · มีตาราง' : ''}`)}</span>
      </div>
      <button type="button" class="btn btn-primary hormone-hit" data-hormone-custom-entry="${escapeAttr(t.id)}">+ บันทึก</button>
      ${renderCustomHist(lb, t)}
      ${renderCustomChart(lb, t)}
    </section>`;
  }).join('');

  return `<div class="hormone-other">
    <p class="hormone-empty-sm">ประเภทบันทึกเพิ่มเติม · เทมเพลตหรือสร้างเองได้ไม่จำกัด</p>
    <div class="hormone-tpl-row">
      ${BUILTIN_CUSTOM_TEMPLATES.map((tpl) => `
        <button type="button" class="btn btn-secondary hormone-hit" data-hormone-tpl="${escapeAttr(tpl.id)}">+ ${escapeHtml(tpl.name)}</button>
      `).join('')}
    </div>
    <div class="hormone-actions">
      <button type="button" class="btn btn-primary hormone-hit" id="hormone-add-custom-btn">+ ประเภทใหม่</button>
      <button type="button" class="btn btn-secondary hormone-hit" id="hormone-add-vitamin-btn">+ วิตามิน</button>
    </div>
    ${customCards || '<p class="hormone-empty-sm">ยังไม่มีประเภท · ลองความดันหรืออาหารเสริม</p>'}
    ${vitamins.length ? `<h3 class="hormone-subh">วิตามิน / กิน</h3>
      <div class="hormone-list">${vitamins.map((t) => `
      <button type="button" class="hormone-drug-card" data-hormone-edit="${escapeAttr(t.id)}">
        <span class="hormone-drug-name">${escapeHtml(t.name)}</span>
        <span class="hormone-drug-meta">${escapeHtml([t.med?.doseMg ? `${t.med.doseMg} mg` : '', formatMedSchedule(t.med)].filter(Boolean).join(' · '))}</span>
      </button>`).join('')}</div>` : ''}
  </div>`;
}

function renderCustomHist(lb, t) {
  const rows = listLiveEntriesForType(lb, t.id).slice(0, 8).map((e) => {
    const bits = [
      formatThaiDate(e.d),
      e.tm || '',
      ...Object.entries(e.v || {})
        .filter(([k]) => k !== 'note')
        .slice(0, 3)
        .map(([k, v]) => `${k}:${v}`),
    ].filter(Boolean).join(' · ');
    return `<button type="button" class="hormone-hist-row hormone-hit" data-hormone-custom-edit="${escapeAttr(e.id)}" data-custom-type="${escapeAttr(t.id)}">
      <span>${escapeHtml(bits || 'รายการ')}</span>
    </button>`;
  }).join('');
  return rows ? `<div class="hormone-hist">${rows}</div>` : '';
}

function renderCustomChart(lb, t) {
  const chartKey = t.chart || (t.fields || []).find((f) => f.type === 'number')?.k;
  if (!chartKey) return '';
  const entries = listLiveEntriesForType(lb, t.id).slice().reverse();
  if (entries.length < 1) return '';
  const values = entries.map((e) => {
    const v = e.v?.[chartKey];
    return v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null;
  });
  if (!values.some((v) => v != null)) return '';
  const field = (t.fields || []).find((f) => f.k === chartKey);
  const svg = renderSeriesChartSvg(values, {
    width: 300,
    height: 88,
    unit: field?.unit || '',
    labels: entries.map((e) => formatThaiDate(e.d, { withWeekday: false })),
    dates: entries.map((e) => e.d),
    yLabel: field?.label || chartKey,
    title: field?.label || chartKey,
    compact: true,
  });
  return `<div class="hormone-lab-charts"><div class="hormone-chart-block">
    <div class="hormone-chart-title">${escapeHtml(field?.label || chartKey)}</div>
    ${svg}
  </div></div>`;
}

function firstDoseDateKey(lb, typeId) {
  const meds = typeId
    ? [lb.types[typeId]].filter((t) => t && !t.del)
    : listLiveMedTypes(lb);
  let first = '';
  for (const t of meds) {
    for (const e of listLiveEntriesForType(lb, t.id)) {
      if (!isDoseEntry(e) || !e.d) continue;
      if (!first || e.d < first) first = e.d;
    }
  }
  return first;
}

function renderOverviewPane(lb) {
  const days = typeof api?.getCalorieDays === 'function' ? (api.getCalorieDays() || []) : [];
  const meds = listLiveMedTypes(lb);
  const typeOpts = [
    `<option value=""${!overviewTypeId ? ' selected' : ''}>รวมทุกยา</option>`,
    ...meds.map((t) => `<option value="${escapeAttr(t.id)}"${overviewTypeId === t.id ? ' selected' : ''}>${escapeHtml(t.name)}</option>`),
  ].join('');
  const todayKey = bangkokDateKey();
  const first = firstDoseDateKey(lb, overviewTypeId || '');
  let weeks = 8;
  if (first) {
    const span = Math.max(1, Math.ceil((daysBetween(first, todayKey) + 1) / 7) + 1);
    weeks = Math.min(52, Math.max(8, span));
  }
  const ov = overviewWeekly(lb, days, {
    weeks,
    todayKey,
    typeId: overviewTypeId || '',
  });
  const mgSvg = renderSeriesChartSvg(ov.mg, {
    width: Math.max(300, ov.mg.length * 36),
    height: 110,
    unit: 'mg',
    labels: ov.labels,
    dates: ov.dates,
    yLabel: 'mg/สัปดาห์',
    title: 'โดสรายสัปดาห์',
    compact: false,
    yFloor: 0,
    bands: ov.bands,
  });
  const wtSvg = renderSeriesChartSvg(ov.weight, {
    width: 300,
    height: 96,
    unit: 'กก.',
    digits: 1,
    labels: ov.labels,
    dates: ov.dates,
    yLabel: 'น้ำหนัก',
    title: 'น้ำหนักเฉลี่ย/สัปดาห์',
    compact: true,
  });
  const waistSvg = renderSeriesChartSvg(ov.waist, {
    width: 300,
    height: 96,
    unit: 'ซม.',
    digits: 1,
    labels: ov.labels,
    dates: ov.dates,
    yLabel: 'สะดือ',
    title: 'สะดือเฉลี่ย/สัปดาห์',
    compact: true,
  });
  const bands = (ov.bands || []).map((b) => `
    <span class="hormone-phase-band" title="${escapeAttr(b.from)}">${escapeHtml(b.label)}</span>
  `).join('');

  return `<div class="hormone-overview">
    <label class="hormone-field">
      <span>ยาที่ดู</span>
      <select id="hormone-overview-type" class="hormone-select">${typeOpts}</select>
    </label>
    <div class="hormone-chart-block hormone-chart-scroll">
      <div class="hormone-chart-title">โดส mg / สัปดาห์</div>
      ${mgSvg}
      ${bands ? `<div class="hormone-phase-bands" aria-label="ช่วงแผน">${bands}</div>` : ''}
    </div>
    <div class="hormone-chart-block hormone-chart-scroll">
      <div class="hormone-chart-title">น้ำหนักเฉลี่ย / สัปดาห์</div>
      ${wtSvg}
    </div>
    <div class="hormone-chart-block hormone-chart-scroll">
      <div class="hormone-chart-title">สะดือเฉลี่ย / สัปดาห์</div>
      ${waistSvg}
    </div>
    <p class="hormone-empty-sm">เทียบแนวโน้มจากบันทึกของคุณ — ไม่ใช่คำแนะนำทางการแพทย์</p>
  </div>`;
}

function renderPhaseList(lb) {
  const t = lb.types[phaseTypeId];
  if (!t || t.del || t.tpl !== 'med') {
    uiMode = 'list';
    return renderShell(lb);
  }
  const phases = sortPhases(t.med?.phases);
  const rows = phases.length
    ? phases.map((p) => {
      const rule = Array.isArray(p.days) && p.days.length
        ? `วัน${p.days.map((d) => WEEKDAY_TH[d] || d).join('·')}`
        : (p.every ? `ทุก ${p.every} วัน` : '');
      return `<button type="button" class="hormone-drug-card" data-hormone-phase-edit="${escapeAttr(p.id)}">
        <span class="hormone-drug-name">${escapeHtml(p.label || 'ช่วง')}</span>
        <span class="hormone-drug-meta">${escapeHtml([
          formatThaiDate(p.from, { withWeekday: false }),
          p.to ? `ถึง ${formatThaiDate(p.to, { withWeekday: false })}` : '',
          p.doseMg ? `${p.doseMg} mg` : '',
          rule,
        ].filter(Boolean).join(' · '))}</span>
      </button>`;
    }).join('')
    : '<p class="hormone-empty-sm">ยังไม่มีช่วงแผน · แตะเพิ่มช่วง</p>';
  return `<div class="hormone-pane hormone-form-pane">
    <header class="hormone-head">
      <button type="button" class="btn btn-secondary hormone-hit" id="hormone-form-back">‹ กลับ</button>
      <h2 class="hormone-title">ช่วงแผน · ${escapeHtml(t.name)}</h2>
    </header>
    <div class="hormone-list">${rows}</div>
    <div class="hormone-actions">
      <button type="button" class="btn btn-primary hormone-hit" id="hormone-phase-add">+ เพิ่มช่วง</button>
    </div>
    <p class="hormone-disclaimer">ข้อมูลส่วนตัว ไม่ใช่คำแนะนำทางการแพทย์ ปรึกษาแพทย์</p>
  </div>`;
}

function renderPhaseForm(lb) {
  const t = lb.types[phaseTypeId];
  if (!t || t.del) {
    uiMode = 'list';
    return renderShell(lb);
  }
  const existing = phaseEditId
    ? sortPhases(t.med?.phases).find((p) => p.id === phaseEditId)
    : null;
  const mode = existing && Array.isArray(existing.days) && existing.days.length ? 'days' : 'every';
  const injectable = !isOralMed(t);
  const days = new Set(Array.isArray(existing?.days) ? existing.days : []);
  const dayChips = WEEKDAY_TH.map((label, i) => {
    const on = days.has(i);
    return `<button type="button" class="hormone-chip${on ? ' is-on' : ''}" data-weekday="${i}" aria-pressed="${on ? 'true' : 'false'}">${label}</button>`;
  }).join('');
  const delBtn = existing
    ? `<button type="button" class="btn btn-secondary hormone-hit hormone-danger" id="hormone-phase-delete">ลบช่วง</button>`
    : '';
  return `<div class="hormone-pane hormone-form-pane">
    <header class="hormone-head">
      <button type="button" class="btn btn-secondary hormone-hit" id="hormone-phase-back">‹ กลับ</button>
      <h2 class="hormone-title">${existing ? 'แก้ไขช่วงแผน' : 'เพิ่มช่วงแผน'}</h2>
    </header>
    <form id="hormone-phase-form" class="hormone-form" autocomplete="off">
      <label class="hormone-field">
        <span>ชื่อช่วง</span>
        <input id="hormone-phase-label" type="text" maxlength="40" required
          value="${escapeAttr(existing?.label || '')}" placeholder="เช่น เริ่ม / บัลค์">
      </label>
      <label class="hormone-field">
        <span>วันเริ่ม</span>
        <input id="hormone-phase-from" type="date" required value="${escapeAttr(existing?.from || bangkokDateKey())}">
      </label>
      <label class="hormone-field">
        <span>วันสิ้นสุด (ไม่บังคับ)</span>
        <input id="hormone-phase-to" type="date" value="${escapeAttr(existing?.to || '')}">
      </label>
      <label class="hormone-field">
        <span>โดส (mg)</span>
        <input id="hormone-phase-dose" type="number" inputmode="decimal" min="0.1" step="any"
          value="${escapeAttr(existing?.doseMg ?? t.med?.doseMg ?? '')}" required>
      </label>
      <fieldset class="hormone-fieldset"${injectable ? ' hidden' : ''}>
        <legend>ตาราง</legend>
        <div class="hormone-seg" role="group">
          <button type="button" class="hormone-seg-btn hormone-hit${mode === 'every' ? ' is-on' : ''}" data-sched-mode="every" aria-pressed="${mode === 'every' ? 'true' : 'false'}">ทุก N วัน</button>
          <button type="button" class="hormone-seg-btn hormone-hit${mode === 'days' ? ' is-on' : ''}" data-sched-mode="days" aria-pressed="${mode === 'days' ? 'true' : 'false'}">วันในสัปดาห์</button>
        </div>
        <label class="hormone-field hormone-every-wrap"${mode === 'days' ? ' hidden' : ''}>
          <span>ทุกกี่วัน</span>
          <input id="hormone-phase-every" type="number" inputmode="numeric" min="1" max="60" step="1"
            value="${escapeAttr(existing?.every || t.med?.every || 6)}">
        </label>
        <div class="hormone-chip-row hormone-days-wrap"${mode === 'every' ? ' hidden' : ''}>${dayChips}</div>
      </fieldset>
      <div class="hormone-form-actions">
        <button type="submit" class="btn btn-primary hormone-hit">บันทึกช่วง</button>
        ${delBtn}
      </div>
    </form>
  </div>`;
}

function renderDrugForm(lb) {
  const meds = listLiveMedTypes(lb);
  const existing = editId ? lb.types[editId] : null;
  const med = existing?.med || {};
  const oral = uiMode === 'drug-form' && (existing ? isOralMed(existing) : editId === '__vitamin__');
  const isVitamin = editId === '__vitamin__' || (existing && isOralMed(existing) && segment === 'other');
  const name = existing?.name || '';
  const doseMg = med.doseMg || '';
  const mode = Array.isArray(med.days) && med.days.length ? 'days' : 'every';
  const every = med.every || (isVitamin ? 1 : 6);
  const days = new Set(Array.isArray(med.days) ? med.days : []);
  const sites = new Set(Array.isArray(med.sites) && med.sites.length ? med.sites : DEFAULT_SITES);
  const formOral = isVitamin || oral || med.form === 'oral';
  const lowStock = med.lowStockAmps != null ? med.lowStockAmps : '';
  const note = med.note || '';
  const ampMg = med.ampMg != null ? med.ampMg : '';

  const dayChips = WEEKDAY_TH.map((label, i) => {
    const on = days.has(i);
    return `<button type="button" class="hormone-chip${on ? ' is-on' : ''}" data-weekday="${i}" aria-pressed="${on ? 'true' : 'false'}">${label}</button>`;
  }).join('');

  const siteChips = SITE_OPTS.map((s) => {
    const on = sites.has(s.id);
    return `<button type="button" class="hormone-chip${on ? ' is-on' : ''}" data-site="${escapeAttr(s.id)}" aria-pressed="${on ? 'true' : 'false'}">${escapeHtml(s.label)}</button>`;
  }).join('');

  const delBtn = existing && editId !== '__vitamin__'
    ? `<button type="button" class="btn btn-secondary hormone-hit hormone-danger" id="hormone-delete-btn">ลบยา</button>`
    : '';

  return `<div class="hormone-pane hormone-form-pane">
    <header class="hormone-head">
      <button type="button" class="btn btn-secondary hormone-hit" id="hormone-form-back" aria-label="กลับ">‹ กลับ</button>
      <h2 class="hormone-title">${existing && editId !== '__vitamin__' ? 'แก้ไขยา' : (formOral ? 'เพิ่มวิตามิน' : 'เพิ่มยา')}</h2>
    </header>
    <form id="hormone-drug-form" class="hormone-form" autocomplete="off" novalidate>
      <input type="hidden" id="hormone-form-oral" value="${formOral ? '1' : '0'}">
      <label class="hormone-field">
        <span>ชื่อ</span>
        <input id="hormone-name" name="name" type="text" maxlength="80" required
          value="${escapeAttr(name)}" placeholder="${formOral ? 'เช่น Vitamin D' : 'เช่น Testoviron'}" enterkeyhint="next">
      </label>
      <label class="hormone-field">
        <span>โดส (mg)</span>
        <input id="hormone-dose" name="doseMg" type="number" inputmode="decimal" min="0.1" max="5000" step="any" required
          value="${escapeAttr(doseMg)}" placeholder="250">
      </label>
      <label class="hormone-field">
        <span>รูปแบบ</span>
        <div class="hormone-seg" role="group">
          <button type="button" class="hormone-seg-btn hormone-hit${!formOral ? ' is-on' : ''}" data-form-mode="inject" aria-pressed="${!formOral ? 'true' : 'false'}">ฉีด</button>
          <button type="button" class="hormone-seg-btn hormone-hit${formOral ? ' is-on' : ''}" data-form-mode="oral" aria-pressed="${formOral ? 'true' : 'false'}">กิน</button>
        </div>
      </label>
      <p class="hormone-empty-sm hormone-plan-hint"${formOral ? ' hidden' : ''}>ยาฉีด: วางแผนวันฉีดเองในปฏิทิน หรือ แผนฉีด · ไม่สร้างตารางอัตโนมัติ</p>
      <fieldset class="hormone-fieldset hormone-sched-wrap"${formOral ? '' : ' hidden'}>
        <legend>ตาราง</legend>
        <div class="hormone-seg" role="group" aria-label="โหมดตาราง">
          <button type="button" class="hormone-seg-btn hormone-hit${mode === 'every' ? ' is-on' : ''}" data-sched-mode="every" aria-pressed="${mode === 'every' ? 'true' : 'false'}">ทุก N วัน</button>
          <button type="button" class="hormone-seg-btn hormone-hit${mode === 'days' ? ' is-on' : ''}" data-sched-mode="days" aria-pressed="${mode === 'days' ? 'true' : 'false'}">วันในสัปดาห์</button>
        </div>
        <label class="hormone-field hormone-every-wrap"${mode === 'days' ? ' hidden' : ''}>
          <span>ทุกกี่วัน</span>
          <input id="hormone-every" name="every" type="number" inputmode="numeric" min="1" max="60" step="1" value="${escapeAttr(every)}">
        </label>
        <div class="hormone-chip-row hormone-days-wrap" aria-label="วันในสัปดาห์"${mode === 'every' ? ' hidden' : ''}>
          ${dayChips}
        </div>
      </fieldset>
      <fieldset class="hormone-fieldset hormone-sites-wrap"${formOral ? ' hidden' : ''}>
        <legend>ที่ฉีด</legend>
        <div class="hormone-chip-row" aria-label="ตำแหน่งฉีด">${siteChips}</div>
      </fieldset>
      <label class="hormone-field">
        <span>ปริมาณต่อหน่วย (mg/แอมป์) · ไม่บังคับ</span>
        <input id="hormone-amp" type="number" inputmode="decimal" min="0" step="any" value="${escapeAttr(ampMg)}" placeholder="เท่าโดส">
      </label>
      <label class="hormone-field">
        <span>เตือนเมื่อเหลือ ≤ · ไม่บังคับ</span>
        <input id="hormone-low-stock" type="number" inputmode="numeric" min="0" step="1" value="${escapeAttr(lowStock)}" placeholder="เช่น 2">
      </label>
      <label class="hormone-field">
        <span>โน้ต</span>
        <input id="hormone-note" type="text" maxlength="200" value="${escapeAttr(note)}" placeholder="หมายเหตุ">
      </label>
      <div class="hormone-form-actions">
        <button type="submit" class="btn btn-primary hormone-hit" id="hormone-save-btn">บันทึก</button>
        ${delBtn}
      </div>
    </form>
    <p class="hormone-disclaimer">ข้อมูลส่วนตัว ไม่ใช่คำแนะนำทางการแพทย์ ปรึกษาแพทย์</p>
  </div>`;
}

function renderDoseSheet(lb) {
  const t = lb.types[doseTypeId];
  if (!t || t.del) {
    uiMode = 'list';
    return renderShell(lb);
  }
  const oral = isOralMed(t);
  const existing = doseEntryIdEdit ? lb.entries[doseEntryIdEdit] : null;
  const last = latestDoseEntry(lb, t.id);
  const suggested = oral ? '' : suggestSite(t.med?.sites, last?.v?.site);
  const today = bangkokDateKey();
  const dateVal = existing?.d || dosePrefillDate || today;
  const timeVal = existing?.tm || bangkokTimeHM(new Date(nowMs()));
  // Saved dose is treated as already set — date changes must not overwrite it.
  doseMgManuallyEdited = Boolean(existing);
  const doseVal = doseFormPrefillMg(t.med, dateVal, existing?.v?.dose);
  const siteVal = existing?.v?.site || suggested;
  const noteVal = existing?.v?.note || '';

  const siteChips = (t.med?.sites || DEFAULT_SITES).map((sid) => {
    const on = sid === siteVal;
    return `<button type="button" class="hormone-chip${on ? ' is-on' : ''}" data-dose-site="${escapeAttr(sid)}" aria-pressed="${on ? 'true' : 'false'}">${escapeHtml(siteLabel(sid))}</button>`;
  }).join('');

  const warn = !oral && sameSiteWarning(siteVal, last?.v?.site) && !existing
    ? `<span class="hormone-warn-chip" id="hormone-site-warn">ฉีดซ้ำข้างเดิม</span>`
    : `<span class="hormone-warn-chip" id="hormone-site-warn" hidden>ฉีดซ้ำข้างเดิม</span>`;

  const delBtn = existing
    ? `<button type="button" class="btn btn-secondary hormone-hit hormone-danger" id="hormone-dose-delete">ลบรายการ</button>`
    : '';

  const formTitle = existing ? 'แก้ไขโดส' : (oral ? 'บันทึกการกิน' : 'บันทึกโดส');
  return `<div class="hormone-pane hormone-form-pane">
    <header class="hormone-head">
      <button type="button" class="btn btn-secondary hormone-hit" id="hormone-form-back">‹ กลับ</button>
      <h2 class="hormone-title">${formTitle}</h2>
    </header>
    <form id="hormone-dose-form" class="hormone-form" autocomplete="off" novalidate>
      <label class="hormone-field">
        <span>วันที่ (เลือกได้ · อนาคตต้องยืนยัน)</span>
        <input id="hormone-dose-date" type="date" required value="${escapeAttr(dateVal)}">
      </label>
      <label class="hormone-field">
        <span>เวลา</span>
        <input id="hormone-dose-time" type="time" required value="${escapeAttr(timeVal)}">
      </label>
      <label class="hormone-field">
        <span>โดส (mg)</span>
        <input id="hormone-dose-mg" type="number" inputmode="decimal" min="0.1" step="any" required value="${escapeAttr(doseVal)}">
      </label>
      ${!oral ? `<fieldset class="hormone-fieldset">
        <legend>ที่ฉีด ${warn}</legend>
        <div class="hormone-chip-row" id="hormone-dose-sites">${siteChips}</div>
      </fieldset>` : ''}
      <label class="hormone-field">
        <span>โน้ต</span>
        <input id="hormone-dose-note" type="text" maxlength="200" value="${escapeAttr(noteVal)}">
      </label>
      <div class="hormone-form-actions">
        <button type="submit" class="btn btn-primary hormone-hit">${existing ? 'บันทึก' : 'บันทึกโดส'}</button>
        ${!existing ? `<button type="button" class="btn btn-secondary hormone-hit" id="hormone-dose-backdate-hint">ใช้วันที่ในช่องด้านบน</button>` : ''}
        ${delBtn}
      </div>
    </form>
    <p class="hormone-disclaimer">ข้อมูลส่วนตัว ไม่ใช่คำแนะนำทางการแพทย์ ปรึกษาแพทย์</p>
  </div>`;
}

function planMedOptions(lb, selectedId) {
  const inj = liveInjectableMeds(lb);
  const opts = inj.map((m) => ({ id: m.id, label: m.name }));
  const sel = String(selectedId || '');
  if (sel && !opts.some((o) => o.id === sel)) {
    const t = lb.types[sel];
    opts.push({ id: sel, label: t && !t.del ? t.name : 'ยาที่ลบแล้ว' });
  }
  opts.push({ id: '', label: 'ไม่ระบุยา' });
  return opts.map((o) => `<option value="${escapeAttr(o.id)}"${o.id === sel ? ' selected' : ''}>${escapeHtml(o.label)}</option>`).join('');
}

function defaultPlanMed(lb) {
  const inj = liveInjectableMeds(lb);
  return inj.find((m) => /testoviron/i.test(m.name)) || inj[0] || null;
}

function renderPlanList(lb) {
  const todayKey = bangkokDateKey();
  const rows = listPlanEntries(lb).map((p) => ({ p, status: planStatus(lb, p, todayKey) }));
  const open = rows.filter((r) => PLAN_OPEN.has(r.status));
  const past = rows.filter((r) => !PLAN_OPEN.has(r.status)).reverse().slice(0, 30);
  const fillMed = defaultPlanMed(lb);
  const fillDose = Number(fillMed?.med?.doseMg) > 0 ? Number(fillMed.med.doseMg) : 250;
  const fillChips = WEEKDAY_TH.map((label, i) => {
    const on = PLAN_FILL_DEFAULT_DAYS.includes(i);
    return `<button type="button" class="hormone-chip${on ? ' is-on' : ''}" data-weekday="${i}" aria-pressed="${on ? 'true' : 'false'}">${label}</button>`;
  }).join('');
  const openHtml = open.length
    ? `<div class="hormone-plan-rows">${open.map((r) => planRowHtml(lb, r.p, r.status, todayKey)).join('')}</div>
      <button type="button" class="hormone-link-btn hormone-hit hormone-plan-clear" id="hormone-plan-clear-open">ลบแผนที่ยังไม่ถึงทั้งหมด</button>`
    : '<p class="hormone-empty-sm">ยังไม่มีแผน · แตะ + เพิ่มแผน หรือแตะวันในปฏิทิน (ไม่มีแผนก็ใช้งานได้)</p>';
  const pastHtml = past.length
    ? `<h3 class="hormone-plan-sec">ที่ผ่านมา</h3>
      <div class="hormone-plan-rows">${past.map((r) => planRowHtml(lb, r.p, r.status, todayKey)).join('')}</div>`
    : '';
  return `<div class="hormone-pane hormone-form-pane">
    <header class="hormone-head">
      <button type="button" class="btn btn-secondary hormone-hit" id="hormone-form-back">‹ กลับ</button>
      <h2 class="hormone-title">แผนฉีด</h2>
    </header>
    <p class="hormone-empty-sm hormone-plan-intro">วางแผนเอง เพิ่ม/แก้/ลบได้ไม่จำกัด · ประวัติที่ฉีดแล้วไม่ถูกแก้</p>
    <div class="hormone-actions">
      <button type="button" class="btn btn-primary hormone-hit" data-plan-add="">+ เพิ่มแผน</button>
    </div>
    <details class="hormone-plan-helper">
      <summary class="hormone-hit">ตัวช่วยเติมแผน (ไม่บังคับ) · เช่น 2 เข็ม/สัปดาห์ อ.+ศ.</summary>
      <div class="hormone-form hormone-plan-helper-body">
        <label class="hormone-field">
          <span>ยา</span>
          <select id="hormone-plan-fill-med" class="hormone-select">${planMedOptions(lb, fillMed?.id || '')}</select>
        </label>
        <label class="hormone-field">
          <span>โดส (mg) · ไม่บังคับ</span>
          <input id="hormone-plan-fill-dose" type="number" inputmode="decimal" min="0" step="any" value="${escapeAttr(fillDose)}">
        </label>
        <fieldset class="hormone-fieldset">
          <legend>วันในสัปดาห์</legend>
          <div class="hormone-chip-row" id="hormone-plan-fill-days">${fillChips}</div>
        </fieldset>
        <label class="hormone-field">
          <span>เริ่ม</span>
          <input id="hormone-plan-fill-from" type="date" value="${escapeAttr(todayKey)}">
        </label>
        <label class="hormone-field">
          <span>จำนวนสัปดาห์</span>
          <input id="hormone-plan-fill-weeks" type="number" inputmode="numeric" min="1" max="26" step="1" value="4">
        </label>
        <button type="button" class="btn btn-secondary hormone-hit" id="hormone-plan-fill">เติมแผน (แก้/ลบทีละรายการได้ภายหลัง)</button>
      </div>
    </details>
    <h3 class="hormone-plan-sec">ถัดไป${open.length ? ` (${open.length})` : ''}</h3>
    ${openHtml}
    ${pastHtml}
    <p class="hormone-disclaimer">ข้อมูลส่วนตัว ไม่ใช่คำแนะนำทางการแพทย์ ปรึกษาแพทย์</p>
  </div>`;
}

function renderPlanForm(lb) {
  const existing = planEditId ? lb.entries[planEditId] : null;
  if (planEditId && (!existing || existing.del || existing.kind !== 'plan')) {
    planEditId = null;
    uiMode = planReturn === 'plan-list' ? 'plan-list' : 'list';
    return renderShell(lb);
  }
  const todayKey = bangkokDateKey();
  const dateVal = existing?.d || planPrefillDate || todayKey;
  const tidVal = existing ? String(existing.t || '') : (defaultPlanMed(lb)?.id || '');
  const doseRaw = Number(existing?.v?.dose);
  const doseVal = Number.isFinite(doseRaw) && doseRaw > 0 ? doseRaw : '';
  const medForPh = tidVal ? lb.types[tidVal] : null;
  const phDose = Number(medForPh?.med?.doseMg) > 0 ? `ว่างได้ · ตามยา ${medForPh.med.doseMg}` : 'ว่างได้';
  const status = existing ? planStatus(lb, existing, todayKey) : '';
  const delBtn = existing
    ? '<button type="button" class="btn btn-secondary hormone-hit hormone-danger" id="hormone-plan-delete">ลบแผน</button>'
    : '';
  return `<div class="hormone-pane hormone-form-pane">
    <header class="hormone-head">
      <button type="button" class="btn btn-secondary hormone-hit" id="hormone-form-back">‹ กลับ</button>
      <h2 class="hormone-title">${existing ? 'แก้แผนฉีด' : 'เพิ่มแผนฉีด'}</h2>
    </header>
    ${existing ? `<p class="hormone-empty-sm">สถานะ: ${escapeHtml(planStatusLabel(existing, status, todayKey))}</p>` : ''}
    <form id="hormone-plan-form" class="hormone-form" autocomplete="off" novalidate>
      <label class="hormone-field">
        <span>วันที่</span>
        <input id="hormone-plan-date" type="date" required value="${escapeAttr(dateVal)}">
      </label>
      <label class="hormone-field">
        <span>ยา · ไม่บังคับ</span>
        <select id="hormone-plan-med" class="hormone-select">${planMedOptions(lb, tidVal)}</select>
      </label>
      <label class="hormone-field">
        <span>โดส (mg) · ไม่บังคับ</span>
        <input id="hormone-plan-dose" type="number" inputmode="decimal" min="0" step="any" value="${escapeAttr(doseVal)}" placeholder="${escapeAttr(phDose)}">
      </label>
      <label class="hormone-field">
        <span>โน้ต · ไม่บังคับ</span>
        <input id="hormone-plan-note" type="text" maxlength="200" value="${escapeAttr(existing?.v?.note || '')}">
      </label>
      <div class="hormone-form-actions">
        <button type="submit" class="btn btn-primary hormone-hit">บันทึกแผน</button>
        ${delBtn}
      </div>
    </form>
    <p class="hormone-disclaimer">แผนเป็นของคุณเอง — ไม่กระทบประวัติที่บันทึกฉีดแล้ว</p>
  </div>`;
}

function backFromPlanForm({ focusDate = '' } = {}) {
  const ret = planReturn;
  planEditId = null;
  planPrefillDate = null;
  if (ret === 'plan-list') {
    uiMode = 'plan-list';
    paintHormoneSheet({ force: true });
    return;
  }
  if (ret === 'calendar' && focusDate) {
    ensureCalView();
    const ym = parseYearMonth(focusDate);
    calView.year = ym.year;
    calView.month = ym.month;
    calView.selected = focusDate;
  }
  closeToList();
}

function savePlanForm() {
  if (!api?.persistLogbook) return;
  const dateEl = document.getElementById('hormone-plan-date');
  const dateKey = String(dateEl?.value || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
    focusInvalid(dateEl, 'เลือกวันที่');
    return;
  }
  const typeId = String(document.getElementById('hormone-plan-med')?.value || '');
  const doseEl = document.getElementById('hormone-plan-dose');
  const doseRaw = String(doseEl?.value || '').trim();
  if (doseRaw && !(Number(doseRaw) > 0)) {
    focusInvalid(doseEl, 'โดสต้องเป็นตัวเลข หรือเว้นว่าง');
    return;
  }
  const note = String(document.getElementById('hormone-plan-note')?.value || '').trim();
  const lb = normalizeLogbook(api.getLogbook());
  const next = upsertPlanEntry(lb, {
    typeId,
    dateKey,
    dose: doseRaw,
    note,
    entryId: planEditId,
    at: nowMs(),
  });
  const ok = api.persistLogbook(next, { status: planEditId ? 'อัปเดตแผนแล้ว' : 'เพิ่มแผนแล้ว' });
  if (ok === false) return;
  backFromPlanForm({ focusDate: dateKey });
}

function deletePlan() {
  if (!planEditId || !api?.persistLogbook) return;
  if (!window.confirm('ลบแผนนี้? (ประวัติที่ฉีดแล้วไม่ถูกลบ)')) return;
  const lb = normalizeLogbook(api.getLogbook());
  const next = tombstoneLogbookEntry(lb, planEditId, nowMs());
  const ok = api.persistLogbook(next, { status: 'ลบแผนแล้ว' });
  if (ok === false) return;
  backFromPlanForm();
}

function fillPlanPattern() {
  if (!api?.persistLogbook) return;
  const typeId = String(document.getElementById('hormone-plan-fill-med')?.value || '');
  const doseEl = document.getElementById('hormone-plan-fill-dose');
  const doseRaw = String(doseEl?.value || '').trim();
  if (doseRaw && !(Number(doseRaw) > 0)) {
    focusInvalid(doseEl, 'โดสต้องเป็นตัวเลข หรือเว้นว่าง');
    return;
  }
  const days = [...document.querySelectorAll('#hormone-plan-fill-days [data-weekday].is-on')]
    .map((b) => Number(b.getAttribute('data-weekday')))
    .filter((d) => Number.isInteger(d));
  if (!days.length) {
    hint('เลือกวันอย่างน้อย 1 วัน');
    return;
  }
  const fromEl = document.getElementById('hormone-plan-fill-from');
  const from = String(fromEl?.value || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) {
    focusInvalid(fromEl, 'เลือกวันเริ่ม');
    return;
  }
  const weeksEl = document.getElementById('hormone-plan-fill-weeks');
  const weeks = Math.round(Number(weeksEl?.value));
  if (!(weeks >= 1 && weeks <= 26)) {
    focusInvalid(weeksEl, 'ใส่ 1–26 สัปดาห์');
    return;
  }
  const lb = normalizeLogbook(api.getLogbook());
  const taken = new Set(listPlanEntries(lb).map((p) => `${p.t || ''}|${p.d}`));
  const dates = [];
  for (let i = 0; i < weeks * 7; i += 1) {
    const k = addDays(from, i);
    if (days.includes(weekday(k)) && !taken.has(`${typeId}|${k}`)) dates.push(k);
  }
  if (!dates.length) {
    hint('มีแผนวันเหล่านี้อยู่แล้ว');
    return;
  }
  if (!window.confirm(`เพิ่มแผน ${dates.length} ครั้ง? (แก้หรือลบทีละรายการได้ภายหลัง)`)) return;
  let next = lb;
  const at = nowMs();
  for (const d of dates) {
    next = upsertPlanEntry(next, { typeId, dateKey: d, dose: doseRaw, at });
  }
  const ok = api.persistLogbook(next, { status: `เพิ่มแผน ${dates.length} ครั้งแล้ว` });
  if (ok === false) return;
  paintHormoneSheet({ force: true });
}

function clearOpenPlans() {
  if (!api?.persistLogbook) return;
  const lb = normalizeLogbook(api.getLogbook());
  const todayKey = bangkokDateKey();
  const ids = openPlans(lb, todayKey).map((r) => r.p.id);
  if (!ids.length) return;
  if (!window.confirm(`ลบแผนที่ยังไม่ถึง ${ids.length} รายการ? (ประวัติที่ฉีดแล้วไม่ถูกลบ)`)) return;
  let next = lb;
  const at = nowMs();
  for (const id of ids) next = tombstoneLogbookEntry(next, id, at);
  const ok = api.persistLogbook(next, { status: 'ลบแผนแล้ว' });
  if (ok === false) return;
  paintHormoneSheet({ force: true });
}

function labIntervalMode(every) {
  const n = Number(every);
  if (!Number.isFinite(n) || n < 1) return '';
  if (n % 7 === 0 && LAB_INTERVAL_WEEKS.includes(n / 7)) return String(n / 7);
  return 'custom';
}

function renderLabTypeForm(lb) {
  const existing = labTypeId && labTypeId !== '__new__' ? liveLabType(lb, labTypeId) : null;
  const meds = listLiveMedTypes(lb);
  const link = existing ? String(existing.lab?.linkType || '') : (meds[0]?.id || '');
  const trough = existing?.lab?.trough || 'dayBefore';
  const every = Number(existing?.sched?.every) || 0;
  const imode = labIntervalMode(every);
  const medOpts = [
    `<option value=""${!link ? ' selected' : ''}>ไม่ผูกยา</option>`,
    ...meds.map((m) => `<option value="${escapeAttr(m.id)}"${m.id === link ? ' selected' : ''}>${escapeHtml(m.name)}</option>`),
    ...(link && !meds.some((m) => m.id === link)
      ? [`<option value="${escapeAttr(link)}" selected>(ยาที่ลบแล้ว)</option>`]
      : []),
  ].join('');
  const intervalChips = [
    ['', 'ไม่ตั้ง'],
    ...LAB_INTERVAL_WEEKS.map((w) => [String(w), `${w} สัปดาห์`]),
    ['custom', 'กำหนดเอง'],
  ].map(([v, label]) => {
    const on = imode === v;
    return `<button type="button" class="hormone-chip${on ? ' is-on' : ''}" data-lab-interval="${v}" aria-pressed="${on ? 'true' : 'false'}">${label}</button>`;
  }).join('');
  const basicLabels = LAB_PRESET_HORMONE_BASIC
    .map((k) => LAB_CATALOG_BY_K[k]?.label || k)
    .join(' · ');
  const presets = existing
    ? `<p class="hormone-empty-sm lab-type-markers-note">ค่าที่ติดตาม ${(existing.lab?.markers || []).length} รายการ · เพิ่ม/แก้ได้จาก + เพิ่มค่า ในหน้าเลือด</p>`
    : `<fieldset class="hormone-fieldset">
        <legend>เริ่มจาก</legend>
        <div class="hormone-chip-row">
          <button type="button" class="hormone-chip is-on" data-lab-preset="basic" aria-pressed="true">ฮอร์โมนพื้นฐาน</button>
          <button type="button" class="hormone-chip" data-lab-preset="all" aria-pressed="false">ครบชุด (${LAB_CATALOG.length})</button>
          <button type="button" class="hormone-chip" data-lab-preset="empty" aria-pressed="false">เริ่มว่าง</button>
        </div>
        <p class="hormone-empty-sm">ฮอร์โมนพื้นฐาน: ${escapeHtml(basicLabels)} · เพิ่มค่าอื่นได้ทีหลัง</p>
      </fieldset>`;
  const delBtn = existing
    ? `<button type="button" class="btn btn-secondary hormone-hit hormone-danger" id="hormone-lab-delete">ลบการตรวจ</button>`
    : '';
  return `<div class="hormone-pane hormone-form-pane">
    <header class="hormone-head">
      <button type="button" class="btn btn-secondary hormone-hit" id="hormone-form-back">‹ กลับ</button>
      <h2 class="hormone-title">${existing ? 'แก้ไขการตรวจ' : 'เพิ่มการตรวจ'}</h2>
    </header>
    <form id="hormone-lab-type-form" class="hormone-form" novalidate>
      <label class="hormone-field">
        <span>ชื่อ</span>
        <input id="hormone-lab-name" type="text" maxlength="80" required value="${escapeAttr(existing?.name || 'ตรวจเลือด')}">
      </label>
      <label class="hormone-field">
        <span>ผูกกับยา</span>
        <select id="hormone-lab-link" class="hormone-select">${medOpts}</select>
      </label>
      <label class="hormone-field">
        <span>นัดตรวจ (trough)</span>
        <select id="hormone-lab-trough" class="hormone-select">
          <option value="dayBefore"${trough === 'dayBefore' ? ' selected' : ''}>วันก่อนฉีด</option>
          <option value="morningOf"${trough === 'morningOf' ? ' selected' : ''}>เช้าวันฉีด</option>
        </select>
      </label>
      <fieldset class="hormone-fieldset">
        <legend>ตรวจทุก</legend>
        <div class="hormone-chip-row">${intervalChips}</div>
        <label class="hormone-field lab-interval-custom"${imode === 'custom' ? '' : ' hidden'}>
          <span>ทุกกี่วัน (7–365)</span>
          <input id="hormone-lab-every" type="number" inputmode="numeric" min="7" max="365" step="1" value="${imode === 'custom' ? escapeAttr(every) : ''}">
        </label>
      </fieldset>
      ${presets}
      <div class="hormone-form-actions">
        <button type="submit" class="btn btn-primary hormone-hit">บันทึก</button>
        ${delBtn}
      </div>
    </form>
  </div>`;
}

function visibleLabMarkers(t) {
  return (t?.lab?.markers || []).filter((m) => m && m.off !== 1);
}

/** Latest non-blank value per marker from entries strictly before dateKey. */
function labPrevValues(lb, typeId, dateKey, excludeId) {
  const out = {};
  if (!dateKey) return out;
  for (const e of listLiveEntriesForType(lb, typeId)) {
    if (!isLabEntry(e) || e.id === excludeId || !(String(e.d || '') < dateKey)) continue;
    for (const [k, v] of Object.entries(e.v || {})) {
      if (k === 'note' || k in out || v == null || v === '') continue;
      out[k] = v;
    }
  }
  return out;
}

function labInputPlaceholder(k, prev, calInfo) {
  if (k === 'wt' && calInfo?.w != null) {
    const info = calInfo.info;
    if (info?.kind === 'same' && info.hm) return `จากแคล ${calInfo.w} · ${info.hm}`;
    if (info?.kind === 'carried') return `จากแคล ${calInfo.w} · ยกมา`;
    return `จากแคล ${calInfo.w}`;
  }
  if (prev[k] != null) return `ครั้งก่อน ${prev[k]}`;
  return '';
}

function defaultLabResultDate(t, lb, todayKey) {
  const due = nextLabDue(t, lb, { todayKey });
  return suggestedLabResultDate(due, todayKey, labPrefillDate || '');
}

function renderLabResultForm(lb) {
  const t = liveLabType(lb, labTypeId);
  if (!t) {
    uiMode = 'list';
    return renderShell(lb);
  }
  const rawExisting = labEntryIdEdit ? lb.entries[labEntryIdEdit] : null;
  const existing = isLabEntry(rawExisting) ? rawExisting : null;
  const todayKey = bangkokDateKey();
  const draft = labDraft;
  const dateVal = draft?.date || existing?.d || defaultLabResultDate(t, lb, todayKey);
  const noteVal = draft ? draft.note : (existing?.v?.note || '');
  const prev = labPrevValues(lb, t.id, dateVal, existing?.id);
  const calInfo = calorieWeightInfoOn(calorieDaysSafe(), dateVal);
  const ctx = labCtxText(labColumnContext(t, lb, dateVal));
  const timeVal = existing?.tm
    || (draft && typeof draft.time === 'string' ? draft.time : '')
    || (!existing && dateVal === todayKey ? bangkokTimeHM(new Date(nowMs())) : '');
  const markers = visibleLabMarkers(t);
  const byCat = new Map();
  for (const m of markers) {
    const cat = markerCat(m);
    if (!byCat.has(cat)) byCat.set(cat, []);
    byCat.get(cat).push(m);
  }
  const groups = LAB_CATS.filter((c) => byCat.has(c)).map((cat) => {
    const fields = byCat.get(cat).map((m) => {
      const liveVal = existing?.v?.[m.k];
      const val = draft && m.k in draft.values ? draft.values[m.k] : (liveVal ?? '');
      const range = labRangeText(m);
      return `<label class="hormone-field lab-form-field">
        <span>${escapeHtml(m.label || m.k)}${m.unit ? ` <small>(${escapeHtml(m.unit)})</small>` : ''}${range ? ` <small class="lab-form-range">${escapeHtml(range)}</small>` : ''}</span>
        <input class="hormone-lab-val" data-mk="${escapeAttr(m.k)}" type="text" inputmode="decimal" enterkeyhint="next" autocomplete="off" maxlength="16"
          value="${escapeAttr(val)}" placeholder="${escapeAttr(labInputPlaceholder(m.k, prev, calInfo))}">
      </label>`;
    }).join('');
    return `<details class="lab-form-cat" open data-lab-form-cat="${escapeAttr(cat)}">
      <summary class="lab-form-cat-head hormone-hit">${escapeHtml(LAB_CAT_LABELS[cat] || cat)}</summary>
      <div class="lab-form-cat-body">${fields}</div>
    </details>`;
  }).join('');
  const delBtn = existing
    ? `<button type="button" class="btn btn-secondary hormone-hit hormone-danger" id="hormone-lab-result-delete">ลบผล</button>`
    : '';
  return `<div class="hormone-pane hormone-form-pane lab-result-wrap">
    <header class="hormone-head">
      <button type="button" class="btn btn-secondary hormone-hit" id="hormone-form-back">‹ กลับ</button>
      <h2 class="hormone-title">${existing ? 'แก้ไขผลตรวจ' : 'บันทึกผลตรวจ'}</h2>
    </header>
    <form id="hormone-lab-result-form" class="hormone-form lab-result-form lab-result-scroll" novalidate>
      <label class="hormone-field">
        <span>วันที่</span>
        <input id="hormone-lab-result-date" type="date" required value="${escapeAttr(dateVal)}">
      </label>
      <label class="hormone-field">
        <span>เวลา (ไม่บังคับ)</span>
        <input id="hormone-lab-result-time" type="time" value="${escapeAttr(timeVal)}">
      </label>
      <p class="lab-form-ctx" id="hormone-lab-result-ctx"${ctx ? '' : ' hidden'}>${escapeHtml(ctx)}</p>
      <p class="hormone-empty-sm">เว้นว่างได้ · ใส่ <code>&lt;0.1</code> ได้ตามใบผล</p>
      ${groups || '<p class="hormone-empty-sm">ยังไม่มีค่าที่ติดตาม</p>'}
      <button type="button" class="btn btn-secondary hormone-hit" data-lab-add-marker>+ เพิ่มค่า</button>
      <label class="hormone-field">
        <span>โน้ต</span>
        <input id="hormone-lab-result-note" type="text" maxlength="200" value="${escapeAttr(noteVal)}">
      </label>
    </form>
    <div class="lab-save-bar">
      <button type="submit" form="hormone-lab-result-form" class="btn btn-primary hormone-hit">บันทึก</button>
      ${delBtn}
    </div>
  </div>`;
}

/** Re-derive context line + placeholders after the date changes. */
function refreshLabResultHints() {
  const form = document.getElementById('hormone-lab-result-form');
  if (!form || !labTypeId || !api?.getLogbook) return;
  const lb = normalizeLogbook(api.getLogbook());
  const t = liveLabType(lb, labTypeId);
  if (!t) return;
  const d = String(document.getElementById('hormone-lab-result-date')?.value || '').slice(0, 10);
  const ctxEl = document.getElementById('hormone-lab-result-ctx');
  if (ctxEl) {
    const txt = d ? labCtxText(labColumnContext(t, lb, d)) : '';
    ctxEl.textContent = txt;
    ctxEl.hidden = !txt;
  }
  const prev = labPrevValues(lb, t.id, d, labEntryIdEdit);
  const calInfo = calorieWeightInfoOn(calorieDaysSafe(), d);
  form.querySelectorAll('.hormone-lab-val').forEach((inp) => {
    inp.placeholder = labInputPlaceholder(inp.getAttribute('data-mk') || '', prev, calInfo);
  });
}

function focusLabMarkerInput(sheet) {
  const key = labFocusMarker;
  labFocusMarker = null;
  const inp = [...sheet.querySelectorAll('.hormone-lab-val')]
    .find((el) => el.getAttribute('data-mk') === key);
  if (!inp) return;
  const det = inp.closest('details');
  if (det) det.open = true;
  queueMicrotask(() => {
    try {
      inp.focus({ preventScroll: true });
    } catch {
      inp.focus();
    }
    inp.scrollIntoView({ block: 'center' });
  });
}

function readLabResultDraft() {
  const values = {};
  document.querySelectorAll('#hormone-lab-result-form .hormone-lab-val').forEach((inp) => {
    const k = inp.getAttribute('data-mk');
    if (k) values[k] = String(inp.value || '');
  });
  return {
    values,
    note: String(document.getElementById('hormone-lab-result-note')?.value || ''),
    date: String(document.getElementById('hormone-lab-result-date')?.value || '').slice(0, 10),
    time: String(document.getElementById('hormone-lab-result-time')?.value || ''),
  };
}

function labDigits(nums) {
  let d = 0;
  for (const n of nums) {
    const s = String(n);
    const i = s.indexOf('.');
    if (i >= 0) d = Math.max(d, s.length - i - 1);
  }
  return Math.min(2, d);
}

function renderLabTrendSheet(lb) {
  const t = liveLabType(lb, labTypeId);
  const k = labTrendKey;
  if (!t || !k) {
    uiMode = 'list';
    return renderShell(lb);
  }
  const marker = (t.lab?.markers || []).find((m) => m.k === k) || null;
  const m = marker || { k, label: k, unit: '', lo: null, hi: null };
  const series = listLiveEntriesForType(lb, t.id)
    .filter(isLabEntry)
    .filter((e) => e.v?.[k] != null && e.v[k] !== '')
    .reverse()
    .map((e) => ({ d: e.d, tm: e.tm || '', raw: e.v[k], entryId: e.id }));
  const pts = series
    .map((s) => ({ ...s, p: parseLabValue(s.raw) }))
    .filter((s) => s.p.num != null && !s.p.qual);
  let chart = '<p class="hormone-empty-sm lab-trend-empty">ยังมีข้อมูลไม่พอสำหรับกราฟ</p>';
  if (pts.length >= 2) {
    const values = pts.map((s) => s.p.num);
    const lo = m.lo == null ? null : Number(m.lo);
    const hi = m.hi == null ? null : Number(m.hi);
    const ref = Number.isFinite(hi) ? hi : (Number.isFinite(lo) ? lo : null);
    const svg = renderSeriesChartSvg(values, {
      width: Math.max(300, values.length * 44),
      height: 120,
      unit: m.unit || '',
      digits: labDigits(values),
      labels: pts.map((s) => formatThaiDate(s.d, { withWeekday: false })),
      dates: pts.map((s) => s.d),
      yLabel: m.label || m.k,
      title: m.label || m.k,
      ...(ref != null
        ? {
          referenceValues: values.map(() => ref),
          referenceLegend: Number.isFinite(hi) ? `สูงสุดที่ตั้ง ${hi}` : `ต่ำสุดที่ตั้ง ${lo}`,
        }
        : {}),
    });
    chart = `<div class="hormone-chart-block" data-chs-series="1">
      <div class="hormone-chart-scroll">${svg}</div>
    </div>`;
  }
  const rows = series.map((s, i) => {
    const cmp = compareToPrevious(series, i);
    const ctx = labCtxText(labColumnContext(t, lb, s.d));
    const delta = cmp.dir === 'eq'
      ? '＝'
      : cmp.dir ? `${cmp.dir === 'up' ? '▲' : '▼'} ${Math.abs(cmp.delta)}` : '';
    const pct = cmp.pct != null && cmp.dir && cmp.dir !== 'eq' ? `${cmp.pct > 0 ? '+' : ''}${cmp.pct}%` : '';
    const dLabel = s.tm
      ? `${formatThaiDate(s.d, { withWeekday: false })} ${s.tm}`
      : formatThaiDate(s.d, { withWeekday: false });
    return `<button type="button" class="hormone-hist-row hormone-hit lab-trend-row" data-lab-cell="${escapeAttr(s.entryId)}" data-lab-mk="${escapeAttr(k)}">
      <span class="lab-trend-d">${escapeHtml(dLabel)}</span>
      <span class="lab-trend-v">${escapeHtml(String(s.raw))}${m.unit ? ` <small>${escapeHtml(m.unit)}</small>` : ''}</span>
      <span class="lab-trend-delta">${escapeHtml([delta, pct].filter(Boolean).join(' · '))}</span>
      ${ctx ? `<span class="lab-trend-ctx">${escapeHtml(ctx)}</span>` : ''}
    </button>`;
  }).reverse().join('');
  const range = labRangeText(m);
  const editBtn = marker
    ? `<button type="button" class="btn btn-secondary hormone-hit" data-lab-marker-edit="${escapeAttr(k)}">แก้ไขค่า</button>`
    : `<button type="button" class="btn btn-secondary hormone-hit" data-lab-adopt="${escapeAttr(k)}">เพิ่มกลับเข้ารายการ</button>`;
  return `<div class="hormone-pane hormone-form-pane lab-trend-sheet">
    <header class="hormone-head">
      <button type="button" class="btn btn-secondary hormone-hit" id="hormone-form-back">‹ กลับ</button>
      <h2 class="hormone-title">${escapeHtml(m.label || m.k)}</h2>
    </header>
    <p class="hormone-empty-sm">${escapeHtml([m.unit, range ? `ช่วงที่ตั้ง ${range}` : '', marker ? '' : 'ไม่อยู่ในรายการ'].filter(Boolean).join(' · ') || t.name)}</p>
    ${chart}
    ${rows ? `<div class="hormone-hist lab-trend-list">${rows}</div>` : '<p class="hormone-empty-sm">ยังไม่มีค่าที่บันทึก</p>'}
    <div class="hormone-form-actions">
      ${editBtn}
      <button type="button" class="btn btn-secondary hormone-hit" data-lab-back>ปิด</button>
    </div>
    <p class="lab-summary-disc">${escapeHtml(LAB_DISCLAIMER)}</p>
  </div>`;
}

function renderLabMarkerSheet(lb) {
  const t = liveLabType(lb, labTypeId);
  if (!t) {
    uiMode = 'list';
    return renderShell(lb);
  }
  const marks = t.lab?.markers || [];
  const editing = labMarkerEditKey ? marks.find((m) => m.k === labMarkerEditKey) || null : null;
  if (labMarkerEditKey && !editing) labMarkerEditKey = null;
  const full = !editing && marks.length >= LAB_MARKERS_MAX;
  const onType = new Set(marks.map((m) => m.k));
  const curCat = editing ? markerCat(editing) : 'other';
  const catOpts = LAB_CATS
    .map((c) => `<option value="${c}"${c === curCat ? ' selected' : ''}>${escapeHtml(LAB_CAT_LABELS[c] || c)}</option>`)
    .join('');
  const fmt = (v) => (v == null || !Number.isFinite(Number(v)) ? '' : String(v));
  const fields = `
    <label class="hormone-field">
      <span>ชื่อค่า</span>
      <input id="hormone-lab-mk-label" type="text" maxlength="40" required autocomplete="off"
        value="${escapeAttr(editing?.label || '')}" placeholder="เช่น Vitamin D">
    </label>
    <label class="hormone-field">
      <span>หน่วย</span>
      <input id="hormone-lab-mk-unit" type="text" maxlength="16" autocomplete="off"
        value="${escapeAttr(editing?.unit || '')}" placeholder="เช่น ng/mL">
    </label>
    <div class="lab-range-row">
      <label class="hormone-field">
        <span>ต่ำสุด</span>
        <input id="hormone-lab-mk-lo" class="lab-range-inp" type="text" inputmode="decimal" enterkeyhint="next" autocomplete="off" value="${escapeAttr(fmt(editing?.lo))}">
      </label>
      <label class="hormone-field">
        <span>สูงสุด</span>
        <input id="hormone-lab-mk-hi" class="lab-range-inp" type="text" inputmode="decimal" enterkeyhint="next" autocomplete="off" value="${escapeAttr(fmt(editing?.hi))}">
      </label>
    </div>
    <p class="lab-range-warn" id="hormone-lab-mk-range-warn" hidden>ต่ำสุดมากกว่าสูงสุด · ตรวจตัวเลขอีกครั้ง</p>
    <label class="hormone-field">
      <span>หมวด</span>
      <select id="hormone-lab-mk-cat" class="hormone-select">${catOpts}</select>
    </label>
    <p class="hormone-empty-sm">เว้นว่างได้ · ใส่ตามใบผลแล็บถ้าต้องการ</p>`;

  if (editing) {
    return `<div class="hormone-pane hormone-form-pane lab-marker-sheet">
      <header class="hormone-head">
        <button type="button" class="btn btn-secondary hormone-hit" id="hormone-form-back">‹ กลับ</button>
        <h2 class="hormone-title">แก้ไขค่า · ${escapeHtml(editing.label || editing.k)}</h2>
      </header>
      <form id="hormone-lab-marker-form" class="hormone-form" novalidate>
        ${fields}
        <label class="hormone-toggle-row hormone-hit">
          <span>ซ่อนจากตาราง</span>
          <input id="hormone-lab-mk-off" type="checkbox"${editing.off === 1 ? ' checked' : ''}>
        </label>
        <div class="hormone-form-actions">
          <button type="submit" class="btn btn-primary hormone-hit">บันทึก</button>
          <button type="button" class="btn btn-secondary hormone-hit hormone-danger" id="hormone-lab-mk-remove">เอาออกจากรายการ</button>
        </div>
      </form>
    </div>`;
  }

  const catalogGroups = LAB_CATS.map((cat) => {
    const items = LAB_CATALOG.filter((c) => c.cat === cat && !onType.has(c.k));
    if (!items.length) return '';
    return `<div class="lab-catalog-group">
      <div class="hormone-subh">${escapeHtml(LAB_CAT_LABELS[cat] || cat)}</div>
      <div class="hormone-chip-row">${items.map((c) => `<button type="button" class="hormone-chip" data-lab-catalog-add="${escapeAttr(c.k)}"${full ? ' disabled' : ''}>+ ${escapeHtml(c.label)}</button>`).join('')}</div>
    </div>`;
  }).join('');
  const hidden = marks.filter((m) => m.off === 1);
  const hiddenRow = hidden.length
    ? `<div class="lab-catalog-group">
        <div class="hormone-subh">ซ่อนอยู่ (แตะเพื่อแก้ไข)</div>
        <div class="hormone-chip-row">${hidden.map((m) => `<button type="button" class="hormone-chip" data-lab-marker-edit="${escapeAttr(m.k)}">${escapeHtml(m.label || m.k)}</button>`).join('')}</div>
      </div>`
    : '';
  return `<div class="hormone-pane hormone-form-pane lab-marker-sheet">
    <header class="hormone-head">
      <button type="button" class="btn btn-secondary hormone-hit" id="hormone-form-back">‹ กลับ</button>
      <h2 class="hormone-title">เพิ่มค่า · ${escapeHtml(t.name)}</h2>
    </header>
    <p class="hormone-empty-sm">${marks.length}/${LAB_MARKERS_MAX} ค่า${full ? ' · ครบจำนวนสูงสุดแล้ว' : ''}</p>
    ${catalogGroups ? `<section class="lab-catalog">${catalogGroups}</section>` : '<p class="hormone-empty-sm">เพิ่มจากรายการครบแล้ว</p>'}
    ${hiddenRow}
    <form id="hormone-lab-marker-form" class="hormone-form lab-custom-form" novalidate>
      <div class="hormone-subh">ค่าใหม่ของฉัน</div>
      ${fields}
      <div class="hormone-form-actions">
        <button type="submit" class="btn btn-primary hormone-hit"${full ? ' disabled' : ''}>เพิ่มค่า</button>
      </div>
    </form>
  </div>`;
}

function stockAdjustHistory(lb, typeId) {
  return listLiveEntriesForType(lb, typeId)
    .filter((e) => e.kind === 'stock')
    .slice(0, 8);
}

function stockAdjustLabel(entry) {
  const v = entry?.v || {};
  if (v.recount || v.reset || v.นับใหม่) {
    const n = v.amps ?? v.qty;
    return n != null ? `ตั้งจำนวน ${n}` : 'ตั้งจำนวน';
  }
  const n = Number(v.amps ?? v.qty);
  if (Number.isFinite(n) && n > 0) return `เพิ่มของเข้า ${n}`;
  if (Number.isFinite(n) && n < 0) return `ลด ${Math.abs(n)}`;
  if (v.note) return String(v.note);
  return 'ปรับสต็อก';
}

function readStockDraftFromDom() {
  const dateEl = document.getElementById('hormone-stock-date');
  if (!dateEl) return;
  stockDraft = {
    date: String(dateEl.value || '').slice(0, 10),
    note: String(document.getElementById('hormone-stock-note')?.value || ''),
    setQty: String(document.getElementById('hormone-stock-set')?.value || ''),
    addQty: String(document.getElementById('hormone-stock-amps')?.value || ''),
  };
}

function renderStockForm(lb) {
  const t = lb.types[stockTypeId];
  if (!t || t.del) {
    uiMode = 'list';
    return renderShell(lb);
  }
  const st = stockStatus(lb, t);
  const dateVal = stockDraft.date || bangkokDateKey();
  const hist = stockAdjustHistory(lb, t.id);
  const histHtml = hist.length
    ? hist.map((e) => {
      const bits = [
        formatThaiDate(e.d, { withWeekday: false }),
        stockAdjustLabel(e),
        e.v?.note && stockAdjustLabel(e) !== e.v.note ? e.v.note : '',
      ].filter(Boolean).join(' · ');
      return `<div class="hormone-stock-hist-row">
        <span>${escapeHtml(bits)}</span>
        <button type="button" class="btn btn-secondary hormone-hit hormone-stock-undo" data-stock-undo="${escapeAttr(e.id)}">เลิกทำ</button>
      </div>`;
    }).join('')
    : '<p class="hormone-empty-sm">ยังไม่มีประวัติการปรับ</p>';
  return `<div class="hormone-pane hormone-form-pane hormone-stock-adjust">
    <header class="hormone-head">
      <button type="button" class="btn btn-secondary hormone-hit" id="hormone-form-back">‹ กลับ</button>
      <h2 class="hormone-title">สต็อก · ${escapeHtml(t.name)}</h2>
    </header>
    ${renderStockAlertBanners(lb, 'adjust', t.id)}
    <p class="hormone-stock-left" id="hormone-stock-left">${st.qtyTracked ? `คงเหลือ ${escapeHtml(String(st.ampsLeft))} ชิ้น` : 'ยังไม่นับจำนวน'}</p>
    <div class="hormone-stock-step" role="group" aria-label="ปรับทีละชิ้น">
      <button type="button" class="btn btn-secondary hormone-hit hormone-stock-step-btn" id="hormone-stock-minus" data-stock-delta="-1">−1</button>
      <button type="button" class="btn btn-secondary hormone-hit hormone-stock-step-btn" id="hormone-stock-plus" data-stock-delta="1">+1</button>
    </div>
    <form id="hormone-stock-form" class="hormone-form" novalidate>
      <label class="hormone-field">
        <span>ตั้งจำนวน</span>
        <input id="hormone-stock-set" type="number" inputmode="decimal" step="any" min="0" value="${escapeAttr(stockDraft.setQty)}" placeholder="เช่น 6">
      </label>
      <button type="button" class="btn btn-secondary hormone-hit" id="hormone-stock-recount">ตั้งจำนวน</button>
      <label class="hormone-field">
        <span>เพิ่มของเข้า</span>
        <input id="hormone-stock-amps" type="number" inputmode="decimal" step="any" min="0" value="${escapeAttr(stockDraft.addQty)}" placeholder="จำนวนที่ได้รับ">
      </label>
      <label class="hormone-field">
        <span>วันที่</span>
        <input id="hormone-stock-date" type="date" required value="${escapeAttr(dateVal)}">
      </label>
      <label class="hormone-field">
        <span>โน้ต (ไม่บังคับ)</span>
        <input id="hormone-stock-note" type="text" maxlength="200" value="${escapeAttr(stockDraft.note)}">
      </label>
      <div class="hormone-form-actions">
        <button type="submit" class="btn btn-primary hormone-hit" data-stock-mode="add">เพิ่มของเข้า</button>
      </div>
    </form>
    <section class="hormone-stock-hist" aria-label="ประวัติการปรับสต็อก">
      <h3 class="hormone-hist-title">ประวัติการปรับ</h3>
      ${histHtml}
      <button type="button" class="btn btn-secondary hormone-hit" id="hormone-stock-undo-last"${hist.length ? '' : ' disabled'}>เลิกทำรายการล่าสุด</button>
    </section>
  </div>`;
}

function renderSymptomSheet(lb) {
  const existing = symptomEditId ? lb.entries[symptomEditId] : null;
  const selected = new Set(existing?.v?.tags || []);
  const tags = DEFAULT_SYMPTOM_TAGS.slice(0, 6);
  const chips = tags.map((t) => {
    const on = selected.has(t.k);
    return `<button type="button" class="hormone-chip${on ? ' is-on' : ''}" data-sym-tag="${escapeAttr(t.k)}" aria-pressed="${on ? 'true' : 'false'}">${escapeHtml(t.label)}</button>`;
  }).join('');
  const delBtn = existing
    ? '<button type="button" class="btn btn-secondary hormone-hit hormone-danger" id="hormone-sym-delete">ลบอาการ</button>'
    : '';
  return `<div class="hormone-pane hormone-form-pane">
    <header class="hormone-head">
      <button type="button" class="btn btn-secondary hormone-hit" id="hormone-form-back">‹ กลับ</button>
      <h2 class="hormone-title">${existing ? 'แก้ไขอาการ' : 'มีอาการไหม?'}</h2>
    </header>
    <form id="hormone-symptom-form" class="hormone-form" novalidate>
      <div class="hormone-chip-row">${chips}</div>
      <label class="hormone-field">
        <span>ระดับ (ไม่บังคับ)</span>
        <div class="hormone-chip-row" id="hormone-sev-row">
          ${[1, 2, 3].map((n) => {
            const on = Number(existing?.v?.sev) === n;
            return `<button type="button" class="hormone-chip${on ? ' is-on' : ''}" data-sev="${n}" aria-pressed="${on ? 'true' : 'false'}">${n}</button>`;
          }).join('')}
        </div>
      </label>
      <label class="hormone-field">
        <span>โน้ต</span>
        <input id="hormone-sym-note" type="text" maxlength="200" placeholder="รายละเอียดสั้นๆ" value="${escapeAttr(existing?.v?.note || '')}">
      </label>
      <div class="hormone-form-actions">
        <button type="submit" class="btn btn-primary hormone-hit">บันทึกอาการ</button>
        ${existing ? '' : '<button type="button" class="btn btn-secondary hormone-hit" id="hormone-sym-skip">ไม่มี</button>'}
        ${delBtn}
      </div>
    </form>
  </div>`;
}

function renderEntryEdit(lb) {
  // Reuse dose sheet for dose entries
  const e = lb.entries[entryEditId];
  if (!e || e.del) {
    uiMode = 'list';
    return renderShell(lb);
  }
  if (e.kind === 'stock') {
    stockTypeId = e.t;
    uiMode = 'stock-form';
    return renderStockForm(lb);
  }
  const typ = lb.types[e.t];
  if (typ && (typ.tpl === 'custom' || typ.tpl === 'measure')) {
    customEntryTypeId = e.t;
    customEntryIdEdit = e.id;
    uiMode = 'custom-entry';
    return renderCustomEntryForm(lb);
  }
  doseTypeId = e.t;
  doseEntryIdEdit = e.id;
  uiMode = 'dose';
  return renderDoseSheet(lb);
}

const FIELD_TYPE_OPTS = [
  ['number', 'ตัวเลข'],
  ['text', 'ข้อความ'],
  ['select', 'ตัวเลือก'],
  ['bool', 'ใช่/ไม่'],
];

function renderTypeForm(lb) {
  const existing = customTypeId && customTypeId !== '__new__' && !String(customTypeId).startsWith('tpl_')
    ? lb.types[customTypeId]
    : null;
  const fields = existing?.fields?.length
    ? existing.fields
    : [{ k: 'val', label: 'ค่า', type: 'number' }];
  const mode = existing?.sched?.days?.length ? 'days' : (existing?.sched?.every ? 'every' : 'none');
  const days = new Set(Array.isArray(existing?.sched?.days) ? existing.sched.days : []);
  const dayChips = WEEKDAY_TH.map((label, i) => {
    const on = days.has(i);
    return `<button type="button" class="hormone-chip${on ? ' is-on' : ''}" data-weekday="${i}" aria-pressed="${on ? 'true' : 'false'}">${label}</button>`;
  }).join('');
  const defaultChart = existing?.chart || fields.find((f) => f.type === 'number')?.k || '';
  const fieldRows = fields.map((f, i) => `
    <div class="hormone-field-row" data-field-k="${escapeAttr(f.k)}" data-field-i="${i}">
      <input class="hormone-field-label" type="text" maxlength="40" value="${escapeAttr(f.label || f.k)}" placeholder="ชื่อช่อง" aria-label="ชื่อช่อง">
      <select class="hormone-field-type hormone-select" aria-label="ชนิดช่อง">
        ${FIELD_TYPE_OPTS.map(([v, lab]) => `<option value="${v}"${f.type === v ? ' selected' : ''}>${lab}</option>`).join('')}
      </select>
      <input class="hormone-field-opts" type="text" maxlength="120" value="${escapeAttr((f.options || []).join(','))}" placeholder="ตัวเลือก คั่นด้วย ," ${f.type === 'select' ? '' : 'hidden'}>
      <button type="button" class="hormone-link-btn hormone-hit" data-field-remove aria-label="ลบช่อง">ลบ</button>
    </div>
  `).join('');
  const numFields = fields.filter((f) => f.type === 'number');
  const chartOpts = [
    `<option value="">ไม่แสดงกราฟ</option>`,
    ...numFields.map((f) => `<option value="${escapeAttr(f.k)}"${defaultChart === f.k ? ' selected' : ''}>${escapeHtml(f.label || f.k)}</option>`),
  ].join('');
  const delBtn = existing
    ? `<button type="button" class="btn btn-secondary hormone-hit hormone-danger" id="hormone-type-delete">ลบประเภท</button>`
    : '';
  return `<div class="hormone-pane hormone-form-pane">
    <header class="hormone-head">
      <button type="button" class="btn btn-secondary hormone-hit" id="hormone-form-back">‹ กลับ</button>
      <h2 class="hormone-title">${existing ? 'แก้ไขประเภท' : 'ประเภทใหม่'}</h2>
    </header>
    <form id="hormone-type-form" class="hormone-form" autocomplete="off">
      <label class="hormone-field">
        <span>ชื่อ</span>
        <input id="hormone-type-name" type="text" maxlength="80" required value="${escapeAttr(existing?.name || '')}" placeholder="เช่น ความดัน">
      </label>
      <fieldset class="hormone-fieldset">
        <legend>ช่องข้อมูล</legend>
        <div id="hormone-field-list">${fieldRows}</div>
        <button type="button" class="btn btn-secondary hormone-hit" id="hormone-field-add">+ เพิ่มช่อง</button>
      </fieldset>
      <fieldset class="hormone-fieldset">
        <legend>ตาราง (ไม่บังคับ)</legend>
        <div class="hormone-seg" role="group">
          <button type="button" class="hormone-seg-btn hormone-hit${mode === 'none' ? ' is-on' : ''}" data-custom-sched="none" aria-pressed="${mode === 'none' ? 'true' : 'false'}">ไม่มี</button>
          <button type="button" class="hormone-seg-btn hormone-hit${mode === 'every' ? ' is-on' : ''}" data-custom-sched="every" aria-pressed="${mode === 'every' ? 'true' : 'false'}">ทุก N วัน</button>
          <button type="button" class="hormone-seg-btn hormone-hit${mode === 'days' ? ' is-on' : ''}" data-custom-sched="days" aria-pressed="${mode === 'days' ? 'true' : 'false'}">วันในสัปดาห์</button>
        </div>
        <label class="hormone-field hormone-every-wrap"${mode !== 'every' ? ' hidden' : ''}>
          <span>ทุกกี่วัน</span>
          <input id="hormone-type-every" type="number" min="1" max="60" step="1" value="${escapeAttr(existing?.sched?.every || 1)}">
        </label>
        <div class="hormone-chip-row hormone-days-wrap"${mode !== 'days' ? ' hidden' : ''}>${dayChips}</div>
      </fieldset>
      <label class="hormone-field">
        <span>กราฟ (ช่องตัวเลข)</span>
        <select id="hormone-type-chart" class="hormone-select">${chartOpts}</select>
      </label>
      <div class="hormone-form-actions">
        <button type="submit" class="btn btn-primary hormone-hit">บันทึกประเภท</button>
        ${delBtn}
      </div>
    </form>
  </div>`;
}

function renderCustomEntryForm(lb) {
  const t = lb.types[customEntryTypeId];
  if (!t || t.del) {
    uiMode = 'list';
    return renderShell(lb);
  }
  const existing = customEntryIdEdit ? lb.entries[customEntryIdEdit] : null;
  const today = bangkokDateKey();
  const dateVal = existing?.d || today;
  const timeVal = existing?.tm || bangkokTimeHM(new Date(nowMs()));
  const fields = (t.fields || []).map((f) => {
    const val = existing?.v?.[f.k] ?? '';
    if (f.type === 'bool') {
      const on = val === true || val === 1 || val === '1' || val === 'yes' || val === 'ใช่';
      return `<label class="hormone-field">
        <span>${escapeHtml(f.label || f.k)}</span>
        <div class="hormone-seg" role="group" data-bool-field="${escapeAttr(f.k)}">
          <button type="button" class="hormone-seg-btn hormone-hit${on ? ' is-on' : ''}" data-bool-val="1" aria-pressed="${on ? 'true' : 'false'}">ใช่</button>
          <button type="button" class="hormone-seg-btn hormone-hit${!on && val !== '' ? ' is-on' : ''}" data-bool-val="0" aria-pressed="${!on && val !== '' ? 'true' : 'false'}">ไม่</button>
        </div>
      </label>`;
    }
    if (f.type === 'select') {
      const opts = (f.options || []).map((o) => `<option value="${escapeAttr(o)}"${String(val) === String(o) ? ' selected' : ''}>${escapeHtml(o)}</option>`).join('');
      return `<label class="hormone-field">
        <span>${escapeHtml(f.label || f.k)}</span>
        <select class="hormone-select hormone-custom-val" data-fk="${escapeAttr(f.k)}"><option value="">—</option>${opts}</select>
      </label>`;
    }
    const inputType = f.type === 'number' ? 'number' : 'text';
    return `<label class="hormone-field">
      <span>${escapeHtml(f.label || f.k)}${f.unit ? ` (${escapeHtml(f.unit)})` : ''}</span>
      <input class="hormone-custom-val" data-fk="${escapeAttr(f.k)}" type="${inputType}"
        ${f.type === 'number' ? 'inputmode="decimal" step="any"' : 'maxlength="200"'}
        value="${escapeAttr(val)}">
    </label>`;
  }).join('');
  const delBtn = existing
    ? `<button type="button" class="btn btn-secondary hormone-hit hormone-danger" id="hormone-custom-entry-delete">ลบรายการ</button>`
    : '';
  return `<div class="hormone-pane hormone-form-pane">
    <header class="hormone-head">
      <button type="button" class="btn btn-secondary hormone-hit" id="hormone-form-back">‹ กลับ</button>
      <h2 class="hormone-title">${existing ? 'แก้ไข' : 'บันทึก'} · ${escapeHtml(t.name)}</h2>
    </header>
    <form id="hormone-custom-entry-form" class="hormone-form" autocomplete="off">
      <label class="hormone-field">
        <span>วันที่ (ย้อนหลังได้)</span>
        <input id="hormone-custom-date" type="date" required value="${escapeAttr(dateVal)}">
      </label>
      <label class="hormone-field">
        <span>เวลา</span>
        <input id="hormone-custom-time" type="time" required value="${escapeAttr(timeVal)}">
      </label>
      ${fields}
      <div class="hormone-form-actions">
        <button type="submit" class="btn btn-primary hormone-hit">บันทึก</button>
        ${delBtn}
      </div>
    </form>
  </div>`;
}

function renderRemindSettings() {
  const prefs = loadHormoneRemindPrefs();
  const copy = localReminderCapabilityCopy();
  const perm = copy.permission;
  const fallbackNote = (!copy.supported || perm === 'denied' || perm === 'unsupported')
    ? `<p class="hormone-remind-fallback" id="hormone-remind-fallback">ใช้จุดเตือนในแอปแทน (ปุ่มฮอร์โมน + ชิปในบันทึก)</p>`
    : `<p class="hormone-remind-fallback" id="hormone-remind-fallback" ${prefs.enabled && perm === 'granted' ? 'hidden' : ''}>ถ้ายังไม่อนุญาต จะเห็นเฉพาะจุดเตือนในแอป</p>`;
  return `<div class="hormone-pane hormone-form-pane">
    <header class="hormone-head">
      <button type="button" class="btn btn-secondary hormone-hit" id="hormone-form-back">‹ กลับ</button>
      <h2 class="hormone-title">แจ้งเตือนสุขภาพ</h2>
    </header>
    <div class="hormone-remind">
      <p class="hormone-empty-sm"><strong>${escapeHtml(copy.headline)}</strong></p>
      <p class="hormone-remind-detail" id="hormone-remind-iphone-note">${escapeHtml(copy.detail)}</p>
      <label class="hormone-toggle-row hormone-hit">
        <span>เปิดแจ้งเตือนบนเครื่อง</span>
        <input type="checkbox" id="hormone-remind-enable" ${prefs.enabled ? 'checked' : ''}>
      </label>
      <p class="hormone-empty-sm">ข้อความบนหน้าจอล็อกเป็นข้อความกลางๆ เท่านั้น เช่น 「${escapeHtml(copy.genericBody || 'ถึงเวลาบันทึกสุขภาพ')}」 — ไม่แสดงชื่อยาหรือโดส</p>
      ${fallbackNote}
      <div class="hormone-form-actions">
        <button type="button" class="btn btn-primary hormone-hit" id="hormone-remind-enable-btn">${prefs.enabled ? 'บันทึกการตั้งค่า' : 'เปิดใช้และอนุญาต'}</button>
        <button type="button" class="btn btn-secondary hormone-hit" id="hormone-remind-test">ลองแจ้งเตือน</button>
      </div>
    </div>
    <p class="hormone-disclaimer">ข้อมูลส่วนตัว ไม่ใช่คำแนะนำทางการแพทย์ ปรึกษาแพทย์</p>
  </div>`;
}

function symptomTagLabel(key) {
  const hit = DEFAULT_SYMPTOM_TAGS.find((t) => t.k === key);
  return hit?.label || String(key || '');
}

function dismissHormoneChoice() {
  document.getElementById('hormone-choice-dlg')?.remove();
}

function showHormoneChoice({ message, choices }) {
  return new Promise((resolve) => {
    dismissHormoneChoice();
    const wrap = document.createElement('div');
    wrap.id = 'hormone-choice-dlg';
    wrap.className = 'hormone-choice-dlg';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.innerHTML = `<div class="hormone-choice-card">
      <p class="hormone-choice-msg">${escapeHtml(message)}</p>
      <div class="hormone-choice-actions">${(choices || []).map((c) => `
        <button type="button" class="btn hormone-hit${c.primary ? ' btn-primary' : ' btn-secondary'}" data-hormone-choice="${escapeAttr(c.id)}">${escapeHtml(c.label)}</button>
      `).join('')}</div>
    </div>`;
    const finish = (id) => {
      wrap.remove();
      resolve(id);
    };
    wrap.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-hormone-choice]');
      if (!btn || !wrap.contains(btn)) return;
      e.preventDefault();
      e.stopPropagation();
      finish(btn.getAttribute('data-hormone-choice') || 'cancel');
    });
    document.body.appendChild(wrap);
  });
}

function hint(msg) {
  if (typeof api?.setStatus === 'function') {
    api.setStatus(msg, { forceToast: true, ms: 2200 });
  }
}

function focusInvalid(el, msg) {
  if (msg) hint(msg);
  if (!el) return;
  try {
    el.focus({ preventScroll: true });
  } catch {
    el.focus();
  }
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

function bindHormonePopstate() {
  if (hormonePopBound) return;
  hormonePopBound = true;
  window.addEventListener('popstate', () => {
    if (document.body.classList.contains('chs-chart-overlay-open')) return;
    if (calView?.sheetOpen && uiMode === 'list') {
      calView.sheetOpen = false;
      hormoneFormPushed = false;
      paintHormoneSheet({ force: true });
      return;
    }
    if (isHormoneFormOpen()) {
      closeToList({ fromPopstate: true });
    }
  });
}

function armHormoneHistory() {
  if (hormoneFormPushed) return;
  try {
    history.pushState({ pnoteHormoneUi: 1 }, '');
    hormoneFormPushed = true;
  } catch {
    hormoneFormPushed = false;
  }
}

function disarmHormoneHistory({ fromPopstate = false } = {}) {
  if (!hormoneFormPushed) return;
  hormoneFormPushed = false;
  if (!fromPopstate) {
    try { history.back(); } catch { /* ignore */ }
  }
}

function closeToList({ fromPopstate = false } = {}) {
  uiMode = 'list';
  editId = null;
  doseTypeId = null;
  doseEntryIdEdit = null;
  labTypeId = null;
  labEntryIdEdit = null;
  labDraft = null;
  labTrendKey = null;
  labMarkerEditKey = null;
  labMarkerFrom = null;
  labFocusMarker = null;
  stockTypeId = null;
  stockDraft = { date: '', note: '', setQty: '', addQty: '' };
  symptomRef = null;
  symptomTypeId = null;
  symptomDateKey = null;
  symptomEditId = null;
  entryEditId = null;
  phaseTypeId = null;
  phaseEditId = null;
  customTypeId = null;
  customEntryTypeId = null;
  customEntryIdEdit = null;
  dosePrefillDate = null;
  doseMgManuallyEdited = false;
  labPrefillDate = null;
  planEditId = null;
  planPrefillDate = null;
  planReturn = 'list';
  disarmHormoneHistory({ fromPopstate });
  paintHormoneSheet({ force: true });
}

function onSheetClick(e) {
  const t = e.target.closest([
    '[data-hormone-seg]',
    '[data-hormone-edit]',
    '[data-hormone-tick]',
    '[data-hormone-hero-log]',
    '[data-hormone-hero-detail]',
    '[data-hormone-stock]',
    '[data-hormone-entry]',
    '[data-hormone-symptom]',
    '[data-cal-day]',
    '[data-cal-nav]',
    '[data-cal-log]',
    '[data-cal-edit]',
    '[data-cal-lab]',
    '[data-cal-lab-edit]',
    '[data-plan-edit]',
    '[data-plan-add]',
    '[data-plan-list]',
    '#hormone-plan-delete',
    '#hormone-plan-fill',
    '#hormone-plan-clear-open',
    '[data-hormone-edit-lab]',
    '[data-hormone-lab-result]',
    '[data-hormone-lab-entry]',
    '[data-lab-active-type]',
    '[data-lab-col]',
    '[data-lab-cell]',
    '[data-lab-card]',
    '[data-lab-mk-trend]',
    '[data-lab-toggle-cat]',
    '[data-lab-add-result]',
    '[data-lab-add-marker]',
    '[data-lab-edit-settings]',
    '[data-lab-catalog-add]',
    '[data-lab-marker-edit]',
    '[data-lab-adopt]',
    '[data-lab-delta-mode]',
    '[data-lab-show-older]',
    '[data-lab-interval]',
    '[data-lab-preset]',
    '[data-lab-back]',
    '[data-hormone-phases]',
    '[data-hormone-phase-edit]',
    '[data-hormone-tpl]',
    '[data-hormone-edit-type]',
    '[data-hormone-custom-entry]',
    '[data-hormone-custom-edit]',
    '[data-sched-mode]',
    '[data-form-mode]',
    '[data-custom-sched]',
    '[data-weekday]',
    '[data-site]',
    '[data-dose-site]',
    '[data-sym-tag]',
    '[data-sev]',
    '[data-bool-val]',
    '[data-field-remove]',
    '#hormone-add-btn',
    '#hormone-add-lab-btn',
    '#hormone-add-vitamin-btn',
    '#hormone-add-custom-btn',
    '#hormone-form-back',
    '#hormone-delete-btn',
    '#hormone-dose-delete',
    '#hormone-lab-delete',
    '#hormone-lab-result-delete',
    '#hormone-lab-mk-remove',
    '#hormone-stock-all-btn',
    '#hormone-stock-recount',
    '#hormone-stock-plus',
    '#hormone-stock-minus',
    '#hormone-stock-undo-last',
    '[data-stock-undo]',
    '[data-stock-delta]',
    '#hormone-sym-skip',
    '#hormone-sym-delete',
    '#hormone-cal-today',
    '#hormone-day-close',
    '#hormone-cal-undo',
    '#hormone-cal-add-med',
    '#hormone-cal-add-lab',
    '#hormone-phase-add',
    '#hormone-phase-back',
    '#hormone-phase-delete',
    '#hormone-field-add',
    '#hormone-type-delete',
    '#hormone-custom-entry-delete',
    '#hormone-remind-btn',
    '#hormone-remind-enable-btn',
    '#hormone-remind-test',
  ].join(','));
  if (!t) return;

  if (t.hasAttribute('data-hormone-seg')) {
    const next = t.getAttribute('data-hormone-seg') || 'meds';
    if (next === 'calendar' && segment !== 'calendar') {
      resetCalView(bangkokDateKey());
    }
    if (segment === 'calendar' && next !== 'calendar') {
      clearHormoneCalendarLoadingFallback();
    }
    segment = next;
    uiMode = 'list';
    paintHormoneSheet({ force: true });
    return;
  }
  if (t.id === 'hormone-remind-btn') {
    uiMode = 'remind';
    paintHormoneSheet({ force: true });
    return;
  }
  if (t.id === 'hormone-add-btn') {
    editId = null;
    uiMode = 'drug-form';
    paintHormoneSheet({ force: true });
    queueMicrotask(() => document.getElementById('hormone-name')?.focus());
    return;
  }
  if (t.id === 'hormone-add-vitamin-btn') {
    editId = '__vitamin__';
    uiMode = 'drug-form';
    paintHormoneSheet({ force: true });
    return;
  }
  if (t.id === 'hormone-add-custom-btn') {
    customTypeId = '__new__';
    uiMode = 'type-form';
    paintHormoneSheet({ force: true });
    return;
  }
  if (t.id === 'hormone-add-lab-btn') {
    labTypeId = '__new__';
    uiMode = 'lab-form';
    paintHormoneSheet({ force: true });
    return;
  }
  if (t.hasAttribute('data-hormone-edit')) {
    editId = t.getAttribute('data-hormone-edit');
    uiMode = 'drug-form';
    paintHormoneSheet({ force: true });
    return;
  }
  if (t.hasAttribute('data-hormone-tick')) {
    oneTapDueTick(t.getAttribute('data-hormone-tick'));
    return;
  }
  if (t.hasAttribute('data-hormone-hero-log')) {
    oneTapDueTick(t.getAttribute('data-hormone-hero-log'));
    return;
  }
  if (t.hasAttribute('data-hormone-hero-detail')) {
    const id = t.getAttribute('data-hormone-hero-detail');
    const medType = normalizeLogbook(api.getLogbook()).types[id];
    if (!medType || medType.del) return;
    doseTypeId = id;
    doseEntryIdEdit = null;
    dosePrefillDate = null;
    uiMode = 'dose';
    paintHormoneSheet({ force: true });
    return;
  }
  if (t.hasAttribute('data-hormone-symptom')) {
    symptomEditId = t.getAttribute('data-hormone-symptom');
    const e = normalizeLogbook(api.getLogbook()).entries[symptomEditId];
    symptomRef = e?.ref || e?.v?.ref || '';
    symptomTypeId = e?.t || '';
    symptomDateKey = e?.d || bangkokDateKey();
    uiMode = 'symptom';
    paintHormoneSheet({ force: true });
    return;
  }
  if (t.hasAttribute('data-cal-day')) {
    onCalDayTap(t.getAttribute('data-cal-day'));
    return;
  }
  if (t.hasAttribute('data-cal-nav')) {
    shiftCalMonth(Number(t.getAttribute('data-cal-nav')) || 0);
    return;
  }
  if (t.id === 'hormone-cal-today') {
    resetCalView(bangkokDateKey());
    calView.sheetOpen = false;
    paintHormoneSheet({ force: true });
    return;
  }
  if (t.id === 'hormone-day-close') {
    if (calView) calView.sheetOpen = false;
    disarmHormoneHistory();
    paintHormoneSheet({ force: true });
    return;
  }
  if (t.id === 'hormone-cal-undo') {
    undoCalLog();
    return;
  }
  if (t.hasAttribute('data-cal-log')) {
    calendarLogDose(t.getAttribute('data-cal-log'), t.getAttribute('data-cal-date'));
    return;
  }
  if (t.hasAttribute('data-cal-edit')) {
    entryEditId = t.getAttribute('data-cal-edit');
    uiMode = 'entry-edit';
    paintHormoneSheet({ force: true });
    return;
  }
  if (t.hasAttribute('data-cal-lab') || t.id === 'hormone-cal-add-lab') {
    const id = t.getAttribute('data-cal-lab');
    labPrefillDate = t.getAttribute('data-cal-date') || t.getAttribute('data-cal-date') || calView?.selected;
    if (id) labTypeId = id;
    else {
      const labs = listLiveTypesByTpl(normalizeLogbook(api.getLogbook()), 'lab');
      labTypeId = labs[0]?.id || '__new__';
    }
    labEntryIdEdit = null;
    uiMode = labTypeId === '__new__' ? 'lab-form' : 'lab-result';
    paintHormoneSheet({ force: true });
    return;
  }
  if (t.hasAttribute('data-cal-lab-edit')) {
    labTypeId = t.getAttribute('data-lab-type');
    labEntryIdEdit = t.getAttribute('data-cal-lab-edit');
    uiMode = 'lab-result';
    paintHormoneSheet({ force: true });
    return;
  }
  if (t.hasAttribute('data-plan-list')) {
    uiMode = 'plan-list';
    planEditId = null;
    paintHormoneSheet({ force: true });
    return;
  }
  if (t.hasAttribute('data-plan-add') || t.hasAttribute('data-plan-edit')) {
    const fromList = uiMode === 'plan-list';
    const fromCalendar = segment === 'calendar' && uiMode === 'list';
    planReturn = fromList ? 'plan-list' : (fromCalendar ? 'calendar' : 'list');
    planEditId = t.getAttribute('data-plan-edit') || null;
    planPrefillDate = t.getAttribute('data-plan-add') || null;
    uiMode = 'plan-form';
    paintHormoneSheet({ force: true });
    return;
  }
  if (t.id === 'hormone-plan-delete') {
    deletePlan();
    return;
  }
  if (t.id === 'hormone-plan-fill') {
    fillPlanPattern();
    return;
  }
  if (t.id === 'hormone-plan-clear-open') {
    clearOpenPlans();
    return;
  }
  if (t.id === 'hormone-cal-add-med') {
    const meds = listLiveMedTypes(normalizeLogbook(api.getLogbook()));
    dosePrefillDate = t.getAttribute('data-cal-date') || calView?.selected;
    doseEntryIdEdit = null;
    if (!meds.length) {
      editId = null;
      uiMode = 'drug-form';
      paintHormoneSheet({ force: true });
      return;
    }
    if (meds.length === 1) {
      doseTypeId = meds[0].id;
      uiMode = 'dose';
      paintHormoneSheet({ force: true });
      return;
    }
    // 2+ live meds (inject / oral / vitamin) → Thai picker, then dose form.
    showHormoneChoice({
      message: 'เลือกยาที่จะบันทึก',
      choices: [
        ...meds.map((m, i) => ({ id: m.id, label: m.name, primary: i === 0 })),
        { id: 'cancel', label: 'ยกเลิก' },
      ],
    }).then((choice) => {
      if (!choice || choice === 'cancel') {
        dosePrefillDate = null;
        return;
      }
      if (!meds.some((m) => m.id === choice)) {
        dosePrefillDate = null;
        return;
      }
      doseTypeId = choice;
      uiMode = 'dose';
      paintHormoneSheet({ force: true });
    });
    return;
  }
  if (t.hasAttribute('data-hormone-entry')) {
    entryEditId = t.getAttribute('data-hormone-entry');
    uiMode = 'entry-edit';
    paintHormoneSheet({ force: true });
    return;
  }
  if (t.hasAttribute('data-hormone-stock')) {
    stockTypeId = t.getAttribute('data-hormone-stock');
    stockDraft = { date: bangkokDateKey(), note: '', setQty: '', addQty: '' };
    uiMode = 'stock-form';
    paintHormoneSheet({ force: true });
    return;
  }
  if (t.id === 'hormone-stock-all-btn') {
    uiMode = 'stock-all';
    paintHormoneSheet({ force: true });
    return;
  }
  if (t.hasAttribute('data-hormone-edit-lab')) {
    labTypeId = t.getAttribute('data-hormone-edit-lab');
    uiMode = 'lab-form';
    paintHormoneSheet({ force: true });
    return;
  }
  if (t.hasAttribute('data-hormone-lab-result')) {
    labTypeId = t.getAttribute('data-hormone-lab-result');
    labEntryIdEdit = null;
    uiMode = 'lab-result';
    paintHormoneSheet({ force: true });
    return;
  }
  if (t.hasAttribute('data-hormone-lab-entry')) {
    labTypeId = t.getAttribute('data-lab-type');
    labEntryIdEdit = t.getAttribute('data-hormone-lab-entry');
    labDraft = null;
    uiMode = 'lab-result';
    paintHormoneSheet({ force: true });
    return;
  }
  if (onLabClick(t)) return;
  if (t.hasAttribute('data-hormone-phases')) {
    phaseTypeId = t.getAttribute('data-hormone-phases');
    phaseEditId = null;
    uiMode = 'phase-list';
    paintHormoneSheet({ force: true });
    return;
  }
  if (t.id === 'hormone-phase-add') {
    phaseEditId = null;
    uiMode = 'phase-form';
    paintHormoneSheet({ force: true });
    return;
  }
  if (t.hasAttribute('data-hormone-phase-edit')) {
    phaseEditId = t.getAttribute('data-hormone-phase-edit');
    uiMode = 'phase-form';
    paintHormoneSheet({ force: true });
    return;
  }
  if (t.id === 'hormone-phase-back') {
    uiMode = 'phase-list';
    phaseEditId = null;
    paintHormoneSheet({ force: true });
    return;
  }
  if (t.id === 'hormone-phase-delete') {
    deletePhase();
    return;
  }
  if (t.hasAttribute('data-hormone-tpl')) {
    const tplId = t.getAttribute('data-hormone-tpl');
    addFromTemplate(tplId);
    return;
  }
  if (t.hasAttribute('data-hormone-edit-type')) {
    customTypeId = t.getAttribute('data-hormone-edit-type');
    uiMode = 'type-form';
    paintHormoneSheet({ force: true });
    return;
  }
  if (t.hasAttribute('data-hormone-custom-entry')) {
    customEntryTypeId = t.getAttribute('data-hormone-custom-entry');
    customEntryIdEdit = null;
    uiMode = 'custom-entry';
    paintHormoneSheet({ force: true });
    return;
  }
  if (t.hasAttribute('data-hormone-custom-edit')) {
    customEntryIdEdit = t.getAttribute('data-hormone-custom-edit');
    customEntryTypeId = t.getAttribute('data-custom-type');
    uiMode = 'custom-entry';
    paintHormoneSheet({ force: true });
    return;
  }
  if (t.id === 'hormone-form-back') {
    if (uiMode === 'lab-marker') {
      labMarkerBack();
      return;
    }
    if (uiMode === 'phase-form') {
      uiMode = 'phase-list';
      phaseEditId = null;
      paintHormoneSheet({ force: true });
      return;
    }
    if (uiMode === 'plan-form') {
      backFromPlanForm();
      return;
    }
    closeToList();
    return;
  }
  if (t.id === 'hormone-delete-btn') {
    deleteCurrentDrug();
    return;
  }
  if (t.id === 'hormone-dose-delete') {
    deleteDoseEntry();
    return;
  }
  if (t.id === 'hormone-lab-delete') {
    deleteLabType();
    return;
  }
  if (t.id === 'hormone-lab-result-delete') {
    deleteLabResult();
    return;
  }
  if (t.id === 'hormone-lab-mk-remove') {
    removeLabMarkerFromSheet();
    return;
  }
  if (t.id === 'hormone-type-delete') {
    deleteCustomType();
    return;
  }
  if (t.id === 'hormone-custom-entry-delete') {
    deleteCustomEntry();
    return;
  }
  if (t.id === 'hormone-stock-recount') {
    saveStockForm({ recount: true });
    return;
  }
  if (t.id === 'hormone-stock-plus' || t.getAttribute('data-stock-delta') === '1') {
    adjustStockBy(1);
    return;
  }
  if (t.id === 'hormone-stock-minus' || t.getAttribute('data-stock-delta') === '-1') {
    adjustStockBy(-1);
    return;
  }
  if (t.id === 'hormone-stock-undo-last') {
    undoStockAdjust();
    return;
  }
  if (t.hasAttribute('data-stock-undo')) {
    undoStockAdjust(t.getAttribute('data-stock-undo'));
    return;
  }
  if (t.id === 'hormone-sym-skip') {
    hint('บันทึกโดสแล้ว');
    closeToList();
    return;
  }
  if (t.id === 'hormone-sym-delete') {
    deleteSymptomEntry();
    return;
  }
  if (t.id === 'hormone-field-add') {
    addFieldRow();
    return;
  }
  if (t.hasAttribute('data-field-remove')) {
    t.closest('.hormone-field-row')?.remove();
    refreshTypeChartOptions();
    return;
  }
  if (t.hasAttribute('data-bool-val')) {
    const group = t.closest('[data-bool-field]');
    group?.querySelectorAll('[data-bool-val]').forEach((btn) => {
      const on = btn === t;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    return;
  }
  if (t.hasAttribute('data-custom-sched')) {
    const mode = t.getAttribute('data-custom-sched');
    document.querySelectorAll('[data-custom-sched]').forEach((btn) => {
      const on = btn.getAttribute('data-custom-sched') === mode;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const everyWrap = document.querySelector('#hormone-type-form .hormone-every-wrap');
    const daysWrap = document.querySelector('#hormone-type-form .hormone-days-wrap');
    if (everyWrap) everyWrap.hidden = mode !== 'every';
    if (daysWrap) daysWrap.hidden = mode !== 'days';
    return;
  }
  if (t.id === 'hormone-remind-enable-btn') {
    enableHormoneReminders();
    return;
  }
  if (t.id === 'hormone-remind-test') {
    testHormoneReminder();
    return;
  }
  if (t.hasAttribute('data-sched-mode')) {
    const mode = t.getAttribute('data-sched-mode');
    const everyWrap = document.querySelector('.hormone-every-wrap');
    const daysWrap = document.querySelector('.hormone-days-wrap');
    document.querySelectorAll('[data-sched-mode]').forEach((btn) => {
      const on = btn.getAttribute('data-sched-mode') === mode;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (everyWrap) everyWrap.hidden = mode !== 'every';
    if (daysWrap) daysWrap.hidden = mode !== 'days';
    return;
  }
  if (t.hasAttribute('data-form-mode')) {
    const mode = t.getAttribute('data-form-mode');
    document.querySelectorAll('[data-form-mode]').forEach((btn) => {
      const on = btn.getAttribute('data-form-mode') === mode;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const oralHidden = mode === 'oral';
    const sitesWrap = document.querySelector('.hormone-sites-wrap');
    if (sitesWrap) sitesWrap.hidden = oralHidden;
    const schedWrap = document.querySelector('#hormone-drug-form .hormone-sched-wrap');
    if (schedWrap) schedWrap.hidden = !oralHidden;
    const planHint = document.querySelector('#hormone-drug-form .hormone-plan-hint');
    if (planHint) planHint.hidden = oralHidden;
    const hidden = document.getElementById('hormone-form-oral');
    if (hidden) hidden.value = oralHidden ? '1' : '0';
    return;
  }
  if (t.hasAttribute('data-weekday') || t.hasAttribute('data-site')
    || t.hasAttribute('data-sym-tag')) {
    t.classList.toggle('is-on');
    t.setAttribute('aria-pressed', t.classList.contains('is-on') ? 'true' : 'false');
    return;
  }
  if (t.hasAttribute('data-dose-site')) {
    document.querySelectorAll('[data-dose-site]').forEach((btn) => {
      const on = btn === t;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    updateSiteWarn();
    return;
  }
  if (t.hasAttribute('data-sev')) {
    document.querySelectorAll('[data-sev]').forEach((btn) => {
      const on = btn === t;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
}

/** Lab pane / lab sheets click routing. Returns true when handled. */
function onLabClick(t) {
  if (t.hasAttribute('data-lab-active-type')) {
    labActiveTypeId = t.getAttribute('data-lab-active-type') || '';
    labShowOlder = false;
    paintHormoneSheet({ force: true });
    return true;
  }
  if (t.hasAttribute('data-lab-toggle-cat')) {
    const cat = t.getAttribute('data-lab-toggle-cat') || '';
    const ui = loadLabUi();
    if (ui.collapsed[cat]) delete ui.collapsed[cat];
    else ui.collapsed[cat] = true;
    saveLabUi(ui);
    paintHormoneSheet({ force: true });
    return true;
  }
  if (t.hasAttribute('data-lab-delta-mode')) {
    const ui = loadLabUi();
    ui.deltaMode = t.getAttribute('data-lab-delta-mode') === 'pct' ? 'pct' : 'abs';
    saveLabUi(ui);
    paintHormoneSheet({ force: true });
    return true;
  }
  if (t.hasAttribute('data-lab-show-older')) {
    labShowOlder = !labShowOlder;
    paintHormoneSheet({ force: true });
    return true;
  }
  if (t.hasAttribute('data-lab-col') || t.hasAttribute('data-lab-cell') || t.hasAttribute('data-lab-card')) {
    const lb = normalizeLogbook(api.getLogbook());
    const entryId = t.getAttribute('data-lab-col') || t.getAttribute('data-lab-cell') || t.getAttribute('data-lab-card');
    const e = lb.entries[entryId];
    if (!isLabEntry(e) || !liveLabType(lb, e.t)) return true;
    labTypeId = e.t;
    labEntryIdEdit = e.id;
    labDraft = null;
    labPrefillDate = null;
    labFocusMarker = t.getAttribute('data-lab-mk') || t.getAttribute('data-lab-card-mk') || null;
    uiMode = 'lab-result';
    paintHormoneSheet({ force: true });
    return true;
  }
  if (t.hasAttribute('data-lab-mk-trend')) {
    const { t: lt } = activeLabType(normalizeLogbook(api.getLogbook()));
    if (!lt) return true;
    labTypeId = lt.id;
    labTrendKey = t.getAttribute('data-lab-mk-trend') || null;
    uiMode = 'lab-trend';
    paintHormoneSheet({ force: true });
    return true;
  }
  if (t.hasAttribute('data-lab-add-result')) {
    const { t: lt } = activeLabType(normalizeLogbook(api.getLogbook()));
    if (!lt) return true;
    labTypeId = lt.id;
    labEntryIdEdit = null;
    labDraft = null;
    labPrefillDate = null;
    uiMode = 'lab-result';
    paintHormoneSheet({ force: true });
    return true;
  }
  if (t.hasAttribute('data-lab-add-marker')) {
    if (uiMode === 'lab-result') {
      labDraft = readLabResultDraft();
      labMarkerFrom = 'lab-result';
    } else {
      const { t: lt } = activeLabType(normalizeLogbook(api.getLogbook()));
      if (!lt) return true;
      labTypeId = lt.id;
      labMarkerFrom = 'list';
    }
    labMarkerEditKey = null;
    uiMode = 'lab-marker';
    paintHormoneSheet({ force: true });
    return true;
  }
  if (t.hasAttribute('data-lab-edit-settings')) {
    const { t: lt } = activeLabType(normalizeLogbook(api.getLogbook()));
    if (!lt) return true;
    labTypeId = lt.id;
    uiMode = 'lab-form';
    paintHormoneSheet({ force: true });
    return true;
  }
  if (t.hasAttribute('data-lab-marker-edit')) {
    if (uiMode === 'lab-trend') labMarkerFrom = 'lab-trend';
    else if (uiMode !== 'lab-marker') labMarkerFrom = 'list';
    labMarkerEditKey = t.getAttribute('data-lab-marker-edit') || null;
    uiMode = 'lab-marker';
    paintHormoneSheet({ force: true });
    return true;
  }
  if (t.hasAttribute('data-lab-catalog-add')) {
    addCatalogLabMarker(t.getAttribute('data-lab-catalog-add'));
    return true;
  }
  if (t.hasAttribute('data-lab-adopt')) {
    adoptOrphanLabMarker(t.getAttribute('data-lab-adopt'));
    return true;
  }
  if (t.hasAttribute('data-lab-interval')) {
    const v = t.getAttribute('data-lab-interval') || '';
    document.querySelectorAll('[data-lab-interval]').forEach((btn) => {
      const on = btn === t;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const wrap = document.querySelector('#hormone-lab-type-form .lab-interval-custom');
    if (wrap) wrap.hidden = v !== 'custom';
    if (v === 'custom') document.getElementById('hormone-lab-every')?.focus();
    return true;
  }
  if (t.hasAttribute('data-lab-preset')) {
    document.querySelectorAll('[data-lab-preset]').forEach((btn) => {
      const on = btn === t;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    return true;
  }
  if (t.hasAttribute('data-lab-back')) {
    if (uiMode === 'lab-marker') labMarkerBack();
    else closeToList();
    return true;
  }
  return false;
}

function labMarkerBack({ focusKey = null, toList = false } = {}) {
  const from = labMarkerFrom || 'list';
  labMarkerEditKey = null;
  labMarkerFrom = null;
  if (from === 'lab-result') {
    labFocusMarker = focusKey;
    uiMode = 'lab-result';
    paintHormoneSheet({ force: true });
    return;
  }
  if (from === 'lab-trend' && !toList) {
    uiMode = 'lab-trend';
    paintHormoneSheet({ force: true });
    return;
  }
  closeToList();
}

function labTypeHasMarker(lb, typeId, k) {
  return Boolean(lb?.types?.[typeId]?.lab?.markers?.some((m) => m.k === k));
}

function labStamp(t) {
  return Math.max(nowMs(), recordAt(t) + 1);
}

function addCatalogLabMarker(k) {
  const c = LAB_CATALOG_BY_K[k];
  if (!c || !api?.persistLogbook || !labTypeId) return;
  const lb = normalizeLogbook(api.getLogbook());
  const t = liveLabType(lb, labTypeId);
  if (!t) return;
  if ((t.lab?.markers || []).length >= LAB_MARKERS_MAX) {
    hint('ครบจำนวนสูงสุดแล้ว');
    return;
  }
  const next = addLabMarker(lb, t.id, { k: c.k, label: c.label, unit: c.unit }, labStamp(t));
  if (!labTypeHasMarker(next, t.id, c.k)) {
    hint('เพิ่มค่านี้ไม่ได้');
    return;
  }
  const ok = api.persistLogbook(next, { status: `เพิ่ม ${c.label} แล้ว` });
  if (ok === false) return;
  labMarkerBack({ focusKey: c.k });
}

function adoptOrphanLabMarker(k) {
  if (!k || !api?.persistLogbook || !labTypeId) return;
  const lb = normalizeLogbook(api.getLogbook());
  const t = liveLabType(lb, labTypeId);
  if (!t) return;
  const c = LAB_CATALOG_BY_K[k];
  const next = addLabMarker(lb, t.id, c
    ? { k, label: c.label, unit: c.unit }
    : { k, label: k, cat: 'other' }, labStamp(t));
  if (!labTypeHasMarker(next, t.id, k)) {
    hint('เพิ่มค่านี้ไม่ได้');
    return;
  }
  const ok = api.persistLogbook(next, { status: 'เพิ่มกลับเข้ารายการแล้ว' });
  if (ok === false) return;
  paintHormoneSheet({ force: true });
}

function readRangeInput(id) {
  const el = document.getElementById(id);
  const s = String(el?.value || '').trim().replace(/,/g, '');
  if (!s) return { ok: true, v: null, el };
  const n = Number(s);
  return Number.isFinite(n) ? { ok: true, v: n, el } : { ok: false, v: null, el };
}

/** lo > hi → inline hint only; never swap the user's numbers. */
function updateLabRangeWarn() {
  const warn = document.getElementById('hormone-lab-mk-range-warn');
  if (!warn) return false;
  const lo = readRangeInput('hormone-lab-mk-lo');
  const hi = readRangeInput('hormone-lab-mk-hi');
  const bad = lo.v != null && hi.v != null && lo.v > hi.v;
  warn.hidden = !bad;
  return bad;
}

function saveLabMarkerForm() {
  if (!api?.persistLogbook || !labTypeId) return;
  const labelEl = document.getElementById('hormone-lab-mk-label');
  const label = String(labelEl?.value || '').trim().slice(0, 40);
  if (!label) {
    focusInvalid(labelEl, 'ใส่ชื่อค่า');
    return;
  }
  const unit = String(document.getElementById('hormone-lab-mk-unit')?.value || '').trim().slice(0, 16);
  const lo = readRangeInput('hormone-lab-mk-lo');
  if (!lo.ok) {
    focusInvalid(lo.el, 'ต่ำสุดต้องเป็นตัวเลข');
    return;
  }
  const hi = readRangeInput('hormone-lab-mk-hi');
  if (!hi.ok) {
    focusInvalid(hi.el, 'สูงสุดต้องเป็นตัวเลข');
    return;
  }
  if (updateLabRangeWarn()) {
    focusInvalid(lo.el, 'ต่ำสุดมากกว่าสูงสุด');
    return;
  }
  const catSel = String(document.getElementById('hormone-lab-mk-cat')?.value || 'other');
  const cat = LAB_CATS.includes(catSel) ? catSel : 'other';
  const lb = normalizeLogbook(api.getLogbook());
  const t = liveLabType(lb, labTypeId);
  if (!t) return;
  const marks = t.lab?.markers || [];
  if (labMarkerEditKey) {
    const m = marks.find((x) => x.k === labMarkerEditKey);
    if (!m) {
      labMarkerBack();
      return;
    }
    const catalogCat = LAB_CATALOG_BY_K[m.k]?.cat;
    const next = updateLabMarker(lb, t.id, m.k, {
      label,
      unit,
      lo: lo.v,
      hi: hi.v,
      // Catalog markers derive cat at read time — keep them byte-identical when unchanged.
      cat: catalogCat && cat === catalogCat ? '' : cat,
      off: document.getElementById('hormone-lab-mk-off')?.checked ? 1 : 0,
    }, labStamp(t));
    const ok = api.persistLogbook(next, { status: 'บันทึกค่าแล้ว' });
    if (ok === false) return;
    labMarkerBack({ focusKey: m.k });
    return;
  }
  if (marks.length >= LAB_MARKERS_MAX) {
    hint('ครบจำนวนสูงสุดแล้ว');
    return;
  }
  const k = newCustomMarkerId();
  const next = addLabMarker(lb, t.id, { k, label, unit, lo: lo.v, hi: hi.v, cat }, labStamp(t));
  if (!labTypeHasMarker(next, t.id, k)) {
    hint('เพิ่มค่านี้ไม่ได้');
    return;
  }
  const ok = api.persistLogbook(next, { status: `เพิ่ม ${label} แล้ว` });
  if (ok === false) return;
  labMarkerBack({ focusKey: k });
}

function removeLabMarkerFromSheet() {
  if (!labMarkerEditKey || !labTypeId || !api?.persistLogbook) return;
  if (!window.confirm('เอาแถวนี้ออก? ค่าที่บันทึกไว้ยังอยู่')) return;
  const lb = normalizeLogbook(api.getLogbook());
  const t = liveLabType(lb, labTypeId);
  if (!t) return;
  const next = removeLabMarker(lb, t.id, labMarkerEditKey, labStamp(t));
  const ok = api.persistLogbook(next, { status: 'เอาออกจากรายการแล้ว' });
  if (ok === false) return;
  labMarkerBack({ toList: true });
}

function updateSiteWarn() {
  const warn = document.getElementById('hormone-site-warn');
  if (!warn || !doseTypeId) return;
  const lb = normalizeLogbook(api.getLogbook());
  const last = latestDoseEntry(lb, doseTypeId);
  const chosen = document.querySelector('[data-dose-site].is-on')?.getAttribute('data-dose-site');
  const show = sameSiteWarning(chosen, last?.v?.site) && !doseEntryIdEdit;
  warn.hidden = !show;
}

function refreshDoseMgForDateField() {
  if (!shouldRefreshDoseMg({
    editingExisting: Boolean(doseEntryIdEdit),
    mgManuallyEdited: doseMgManuallyEdited,
  })) return;
  const dateEl = document.getElementById('hormone-dose-date');
  const mgEl = document.getElementById('hormone-dose-mg');
  if (!dateEl || !mgEl || !doseTypeId || !api?.getLogbook) return;
  const lb = normalizeLogbook(api.getLogbook());
  const t = lb.types[doseTypeId];
  if (!t?.med) return;
  const d = String(dateEl.value || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
  const next = doseFormPrefillMg(t.med, d, null);
  if (next !== '' && next != null) mgEl.value = String(next);
}

function onSheetChange(e) {
  const sel = e.target;
  if (sel?.id === 'hormone-overview-type') {
    overviewTypeId = String(sel.value || '');
    paintHormoneSheet({ force: true });
    return;
  }
  if (sel?.id === 'hormone-dose-date') {
    refreshDoseMgForDateField();
    return;
  }
  if (sel?.id === 'hormone-dose-mg') {
    doseMgManuallyEdited = true;
    return;
  }
  if (sel?.id === 'hormone-lab-result-date') {
    refreshLabResultHints();
    return;
  }
  if (sel?.classList?.contains('hormone-field-type')) {
    const row = sel.closest('.hormone-field-row');
    const opts = row?.querySelector('.hormone-field-opts');
    if (opts) opts.hidden = sel.value !== 'select';
    refreshTypeChartOptions();
  }
}

function onSheetInput(e) {
  const el = e?.target;
  if (el?.id === 'hormone-dose-date') refreshDoseMgForDateField();
  else if (el?.id === 'hormone-dose-mg') doseMgManuallyEdited = true;
  else if (el?.id === 'hormone-lab-result-date') refreshLabResultHints();
  else if (el?.classList?.contains('lab-range-inp')) updateLabRangeWarn();
  else if (el?.id === 'hormone-stock-date' || el?.id === 'hormone-stock-note'
    || el?.id === 'hormone-stock-set' || el?.id === 'hormone-stock-amps') {
    readStockDraftFromDom();
  }
}

function readDrugForm() {
  const name = String(document.getElementById('hormone-name')?.value || '').trim();
  const doseMg = Number(document.getElementById('hormone-dose')?.value);
  const modeBtn = document.querySelector('[data-sched-mode].is-on');
  const mode = modeBtn?.getAttribute('data-sched-mode') === 'days' ? 'days' : 'every';
  const every = Number(document.getElementById('hormone-every')?.value);
  const days = [...document.querySelectorAll('[data-weekday].is-on')]
    .map((b) => Number(b.getAttribute('data-weekday')))
    .filter((d) => Number.isInteger(d));
  const sites = [...document.querySelectorAll('[data-site].is-on')]
    .map((b) => b.getAttribute('data-site'))
    .filter(Boolean);
  const oral = document.getElementById('hormone-form-oral')?.value === '1'
    || document.querySelector('[data-form-mode="oral"].is-on');
  const ampMg = Number(document.getElementById('hormone-amp')?.value);
  const lowStockAmps = document.getElementById('hormone-low-stock')?.value;
  const note = String(document.getElementById('hormone-note')?.value || '').trim();
  return {
    name,
    doseMg,
    mode,
    every,
    days,
    sites,
    form: oral ? 'oral' : 'inject',
    ampMg: Number.isFinite(ampMg) && ampMg > 0 ? ampMg : null,
    lowStockAmps: lowStockAmps === '' || lowStockAmps == null ? null : Number(lowStockAmps),
    note,
  };
}

function buildTypeFromForm(lb, raw) {
  const { name, doseMg, mode, every, days, sites, form, ampMg, lowStockAmps, note } = raw;
  const realEdit = editId && editId !== '__vitamin__' ? editId : null;
  const existing = realEdit ? lb.types[realEdit] : null;
  const liveExisting = existing && !existing.del ? existing : null;
  const order = liveExisting
    ? liveExisting.order
    : listLiveMedTypes(lb).length;
  const stamp = liveExisting
    ? Math.max(nowMs(), recordAt(liveExisting) + 1)
    : nowMs();

  const derivedGap = mode === 'days'
    ? defaultMinGapFromDays(days, { oral: form === 'oral' })
    : null;
  const drafted = createMedType({
    id: realEdit || undefined,
    name,
    doseMg,
    ampMg: ampMg ?? doseMg,
    every: mode === 'every' ? every : null,
    days: mode === 'days' ? days : null,
    minGap: derivedGap,
    sites: form === 'oral' ? [] : sites,
    form,
    route: form === 'oral' ? 'PO' : 'IM',
    lowStockAmps,
    note,
    order,
    at: stamp,
  });

  if (!liveExisting) return drafted;

  const formMed = drafted.med || {};
  const prevMed = liveExisting.med && typeof liveExisting.med === 'object'
    ? { ...liveExisting.med }
    : {};
  const med = {
    ...prevMed,
    ...formMed,
    doseMg: formMed.doseMg,
    sites: formMed.sites,
    form: formMed.form,
    route: formMed.route,
  };
  if (mode === 'every') {
    med.every = formMed.every;
    delete med.days;
    delete med.minGap;
  } else {
    med.days = formMed.days;
    med.minGap = formMed.minGap ?? derivedGap ?? 0;
    delete med.every;
  }
  if (ampMg != null) med.ampMg = ampMg;
  else if (prevMed.ampMg != null) med.ampMg = prevMed.ampMg;
  if (lowStockAmps != null) med.lowStockAmps = lowStockAmps;
  else if (prevMed.lowStockAmps != null) med.lowStockAmps = prevMed.lowStockAmps;
  if (note) med.note = note;
  if (Array.isArray(prevMed.phases)) med.phases = prevMed.phases;
  if (prevMed.priceThb != null) med.priceThb = prevMed.priceThb;
  if (prevMed.legDayHint) med.legDayHint = true;

  return {
    ...liveExisting,
    ...drafted,
    id: liveExisting.id,
    at: stamp,
    name: drafted.name,
    order,
    med,
    fields: liveExisting.fields || drafted.fields,
    ...(liveExisting.lab ? { lab: liveExisting.lab } : {}),
    ...(liveExisting.sched ? { sched: liveExisting.sched } : {}),
    icon: drafted.icon,
    tpl: liveExisting.tpl || drafted.tpl,
  };
}

function saveDrugForm() {
  if (!api?.persistLogbook) return;
  const raw = readDrugForm();
  if (!raw.name) {
    focusInvalid(document.getElementById('hormone-name'), 'ใส่ชื่อยา');
    return;
  }
  if (!Number.isFinite(raw.doseMg) || raw.doseMg <= 0) {
    focusInvalid(document.getElementById('hormone-dose'), 'ใส่โดสเป็นตัวเลข');
    return;
  }
  if (raw.form !== 'oral' && !raw.sites.length) {
    hint('เลือกที่ฉีดอย่างน้อย 1 จุด');
    return;
  }
  if (raw.form === 'oral' && raw.mode === 'every' && !(Number.isFinite(raw.every) && raw.every >= 1)) {
    focusInvalid(document.getElementById('hormone-every'), 'ใส่จำนวนวัน');
    return;
  }
  if (raw.form === 'oral' && raw.mode === 'days' && !raw.days.length) {
    hint('เลือกวันที่ฉีดอย่างน้อย 1 วัน');
    return;
  }

  const lb = normalizeLogbook(api.getLogbook());
  const existing = editId && editId !== '__vitamin__' ? lb.types[editId] : null;
  const nextType = buildTypeFromForm(lb, raw);
  const next = upsertLogbookType(lb, nextType);
  const ok = api.persistLogbook(next, { status: existing && !existing.del ? 'อัปเดตยาแล้ว' : 'เพิ่มยาแล้ว' });
  if (ok === false) return;
  closeToList();
}

function deleteCurrentDrug() {
  if (!editId || editId === '__vitamin__' || !api?.persistLogbook) return;
  if (!window.confirm('ลบยานี้ออกจากรายการ?')) return;
  const lb = normalizeLogbook(api.getLogbook());
  const next = tombstoneLogbookType(lb, editId, nowMs());
  const ok = api.persistLogbook(next, { status: 'ลบยาแล้ว' });
  if (ok === false) return;
  closeToList();
}

/** Live dose already on this date → same confirm the dose form uses. Cancel → false. */
function confirmSecondDose(lb, typeId, dateKey) {
  const baseId = doseEntryId(typeId, dateKey, 1);
  const existing = lb?.entries?.[baseId];
  if (!existing || existing.del) return true;
  return window.confirm('มีโดสวันนี้แล้ว — บันทึกโดสที่ 2?');
}

function saveDoseForm() {
  if (!api?.persistLogbook || !doseTypeId) return;
  const d = String(document.getElementById('hormone-dose-date')?.value || '').slice(0, 10);
  const tm = String(document.getElementById('hormone-dose-time')?.value || '').slice(0, 5);
  const dose = Number(document.getElementById('hormone-dose-mg')?.value);
  const note = String(document.getElementById('hormone-dose-note')?.value || '').trim();
  const site = document.querySelector('[data-dose-site].is-on')?.getAttribute('data-dose-site') || '';
  if (!d) {
    focusInvalid(document.getElementById('hormone-dose-date'), 'เลือกวันที่');
    return;
  }
  if (!Number.isFinite(dose) || dose <= 0) {
    focusInvalid(document.getElementById('hormone-dose-mg'), 'ใส่โดสเป็นตัวเลข');
    return;
  }
  const todayKey = bangkokDateKey();
  if (d > todayKey) {
    const okFuture = window.confirm(`วันที่ ${formatThaiDate(d)} ยังไม่ถึง — บันทึกล่วงหน้าหรือไม่?`);
    if (!okFuture) return;
  }
  const lb = normalizeLogbook(api.getLogbook());
  const t = lb.types[doseTypeId];
  if (!t || t.del) return;
  if (!isOralMed(t) && !site) {
    hint('เลือกที่ฉีด');
    return;
  }

  let entryId = doseEntryIdEdit;
  if (!entryId && !confirmSecondDose(lb, doseTypeId, d)) return;

  const next = upsertDoseEntry(lb, {
    typeId: doseTypeId,
    dateKey: d,
    time: tm,
    dose,
    site: isOralMed(t) ? '' : site,
    note,
    at: nowMs(),
    entryId,
  });
  const ok = api.persistLogbook(next, { status: doseEntryIdEdit ? 'แก้ไขโดสแล้ว' : 'บันทึกโดสแล้ว' });
  if (ok === false) return;

  if (!doseEntryIdEdit) {
    // Find the entry id we just wrote
    const after = normalizeLogbook(api.getLogbook());
    const created = Object.values(after.entries)
      .filter((e) => e && e.t === doseTypeId && e.d === d && isDoseEntry(e))
      .sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0))[0];
    symptomRef = created?.id || null;
    symptomTypeId = doseTypeId;
    symptomDateKey = d; // keep backdated dose's date on the symptom
    uiMode = 'symptom';
    doseEntryIdEdit = null;
    paintHormoneSheet({ force: true });
  } else {
    closeToList();
  }
}

function deleteDoseEntry() {
  if (!doseEntryIdEdit || !api?.persistLogbook) return;
  if (!window.confirm('ลบรายการโดสนี้? ตารางและสต็อกจะคำนวณใหม่')) return;
  const lb = normalizeLogbook(api.getLogbook());
  const next = tombstoneLogbookEntry(lb, doseEntryIdEdit, nowMs());
  const ok = api.persistLogbook(next, { status: 'ลบโดสแล้ว' });
  if (ok === false) return;
  closeToList();
}

function labPresetMarkers(preset) {
  const pick = (c) => ({ k: c.k, label: c.label, unit: c.unit });
  if (preset === 'empty') return [];
  if (preset === 'all') return LAB_CATALOG.map(pick);
  return LAB_PRESET_HORMONE_BASIC.map((k) => LAB_CATALOG_BY_K[k]).filter(Boolean).map(pick);
}

function saveLabTypeForm() {
  if (!api?.persistLogbook) return;
  const nameEl = document.getElementById('hormone-lab-name');
  const name = String(nameEl?.value || '').trim();
  const linkType = String(document.getElementById('hormone-lab-link')?.value || '');
  const trough = String(document.getElementById('hormone-lab-trough')?.value || 'dayBefore') === 'morningOf'
    ? 'morningOf'
    : 'dayBefore';
  if (!name) {
    focusInvalid(nameEl, 'ใส่ชื่อการตรวจ');
    return;
  }
  const imode = document.querySelector('[data-lab-interval].is-on')?.getAttribute('data-lab-interval') || '';
  let every = null;
  if (imode === 'custom') {
    const everyEl = document.getElementById('hormone-lab-every');
    const n = Number(everyEl?.value);
    if (!Number.isInteger(n) || n < 7 || n > 365) {
      focusInvalid(everyEl, 'ใส่จำนวนวัน 7–365');
      return;
    }
    every = n;
  } else if (imode && LAB_INTERVAL_WEEKS.includes(Number(imode))) {
    every = Number(imode) * 7;
  }

  const lb = normalizeLogbook(api.getLogbook());
  const existing = labTypeId && labTypeId !== '__new__' ? liveLabType(lb, labTypeId) : null;
  let rec;
  if (existing) {
    const sched = { ...(existing.sched || {}) };
    if (every) sched.every = every;
    else delete sched.every;
    rec = {
      ...existing,
      at: Math.max(nowMs(), recordAt(existing) + 1),
      name,
      lab: {
        ...(existing.lab || {}),
        linkType,
        trough,
        markers: (existing.lab?.markers || []).map((m) => ({ ...m })),
      },
    };
    if (Object.keys(sched).length) rec.sched = sched;
    else delete rec.sched;
  } else {
    const preset = document.querySelector('[data-lab-preset].is-on')?.getAttribute('data-lab-preset') || 'basic';
    rec = createLabType({
      name,
      linkType,
      trough,
      markers: labPresetMarkers(preset),
      order: listLiveTypesByTpl(lb, 'lab').length,
      at: nowMs(),
      sched: every ? { every } : null,
    });
  }
  const next = upsertLogbookType(lb, rec);
  const ok = api.persistLogbook(next, { status: existing ? 'อัปเดตการตรวจแล้ว' : 'เพิ่มการตรวจแล้ว' });
  if (ok === false) return;
  labActiveTypeId = rec.id;
  closeToList();
}

function deleteLabType() {
  if (!labTypeId || labTypeId === '__new__' || !api?.persistLogbook) return;
  if (!window.confirm('ลบรายการตรวจนี้?')) return;
  const lb = normalizeLogbook(api.getLogbook());
  const next = tombstoneLogbookType(lb, labTypeId, nowMs());
  const ok = api.persistLogbook(next, { status: 'ลบการตรวจแล้ว' });
  if (ok === false) return;
  closeToList();
}

function saveLabResultForm() {
  if (!api?.persistLogbook || !labTypeId) return;
  const dateEl = document.getElementById('hormone-lab-result-date');
  const d = String(dateEl?.value || '').slice(0, 10);
  const note = String(document.getElementById('hormone-lab-result-note')?.value || '').trim();
  if (!d) {
    focusInvalid(dateEl, 'เลือกวันที่');
    return;
  }
  const lb = normalizeLogbook(api.getLogbook());
  const t = liveLabType(lb, labTypeId);
  if (!t) return;
  const rawExisting = labEntryIdEdit ? lb.entries[labEntryIdEdit] : null;
  const existing = isLabEntry(rawExisting) ? rawExisting : null;
  const values = {};
  const clearKeys = [];
  document.querySelectorAll('#hormone-lab-result-form .hormone-lab-val').forEach((inp) => {
    const k = inp.getAttribute('data-mk');
    if (!k) return;
    const raw = String(inp.value || '').trim();
    if (!raw) {
      const had = existing?.v?.[k];
      if (had != null && had !== '') clearKeys.push(k);
      return;
    }
    const p = parseLabValue(raw);
    if (p.num != null) values[k] = p.qual ? `${p.qual}${p.num}` : p.num;
    else values[k] = raw.slice(0, 16);
  });
  const time = String(document.getElementById('hormone-lab-result-time')?.value || '').trim();
  // Date-only columns are allowed (all markers blank).
  const next = upsertLabEntry(lb, {
    typeId: t.id,
    dateKey: d,
    values,
    clearKeys,
    note,
    time,
    at: nowMs(),
    entryId: existing?.id || undefined,
  });
  const ok = api.persistLogbook(next, { status: 'บันทึกผลแล้ว' });
  if (ok === false) return;
  labActiveTypeId = t.id;
  closeToList();
}

function deleteLabResult() {
  if (!labEntryIdEdit || !api?.persistLogbook) return;
  if (!window.confirm('ลบผลตรวจนี้?')) return;
  const lb = normalizeLogbook(api.getLogbook());
  const next = tombstoneLogbookEntry(lb, labEntryIdEdit, nowMs());
  const ok = api.persistLogbook(next, { status: 'ลบผลแล้ว' });
  if (ok === false) return;
  closeToList();
}

function stockFormMeta() {
  readStockDraftFromDom();
  const d = String(stockDraft.date || document.getElementById('hormone-stock-date')?.value || bangkokDateKey()).slice(0, 10);
  const note = String(stockDraft.note || document.getElementById('hormone-stock-note')?.value || '').trim();
  return { dateKey: d, note };
}

function persistStockAdjust(next, status) {
  const ok = api.persistLogbook(next, { status });
  if (ok === false) return false;
  stockDraft = { ...stockDraft, setQty: '', addQty: '', note: '' };
  paintHormoneSheet({ force: true });
  return true;
}

function adjustStockBy(delta) {
  if (!api?.persistLogbook || !stockTypeId) return;
  const n = Number(delta);
  if (!Number.isFinite(n) || n === 0) return;
  const { dateKey, note } = stockFormMeta();
  const lb = normalizeLogbook(api.getLogbook());
  const t = lb.types[stockTypeId];
  if (!t || t.del) return;
  const st = stockStatus(lb, t);
  // First −1 / +1 on an untracked med starts the ledger at 0, then applies the delta.
  let next = lb;
  if (!st.qtyTracked) {
    next = upsertStockEntry(next, {
      typeId: stockTypeId,
      dateKey,
      amps: 0,
      recount: true,
      note: '',
      at: nowMs(),
    });
  }
  next = upsertStockEntry(next, {
    typeId: stockTypeId,
    dateKey,
    amps: n,
    recount: false,
    note,
    at: nowMs() + 1,
  });
  persistStockAdjust(next, n > 0 ? `เพิ่มสต็อก ${n} ชิ้น` : `ลดสต็อก ${Math.abs(n)} ชิ้น`);
}

function undoStockAdjust(entryId = '') {
  if (!api?.persistLogbook || !stockTypeId) return;
  const lb = normalizeLogbook(api.getLogbook());
  const hist = stockAdjustHistory(lb, stockTypeId);
  const id = String(entryId || hist[0]?.id || '').trim();
  if (!id) {
    hint('ไม่มีรายการให้เลิกทำ');
    return;
  }
  const next = tombstoneLogbookEntry(lb, id, nowMs());
  persistStockAdjust(next, 'เลิกทำการปรับสต็อกแล้ว');
}

function saveStockForm({ recount = false } = {}) {
  if (!api?.persistLogbook || !stockTypeId) return;
  const { dateKey, note } = stockFormMeta();
  const setRaw = String(document.getElementById('hormone-stock-set')?.value || '').trim();
  const ampsRaw = String(document.getElementById('hormone-stock-amps')?.value || '').trim();
  if (recount) {
    const raw = setRaw !== '' ? setRaw : ampsRaw;
    const counted = raw === '' ? null : Number(raw);
    if (raw === '' || !Number.isFinite(counted)) {
      focusInvalid(document.getElementById('hormone-stock-set'), 'ใส่จำนวนที่นับได้');
      return;
    }
    const lb = normalizeLogbook(api.getLogbook());
    const next = upsertStockEntry(lb, {
      typeId: stockTypeId,
      dateKey,
      amps: counted,
      recount: true,
      note,
      at: nowMs(),
    });
    persistStockAdjust(next, `ตั้งจำนวนเป็น ${counted} ชิ้น`);
    return;
  }
  const amps = ampsRaw === '' ? null : Number(ampsRaw);
  if (ampsRaw !== '' && !Number.isFinite(amps)) {
    focusInvalid(document.getElementById('hormone-stock-amps'), 'จำนวนไม่ถูกต้อง');
    return;
  }
  if (amps == null && !note) {
    focusInvalid(document.getElementById('hormone-stock-amps'), 'ใส่จำนวนที่ได้รับ');
    return;
  }
  const lb = normalizeLogbook(api.getLogbook());
  const next = upsertStockEntry(lb, {
    typeId: stockTypeId,
    dateKey,
    amps,
    recount: false,
    note,
    at: nowMs(),
  });
  persistStockAdjust(next, amps != null ? `เพิ่มของเข้า ${amps} ชิ้น` : 'เก็บโน้ตสต็อกแล้ว');
}

function saveSymptomForm() {
  if (!api?.persistLogbook) return;
  const tags = [...document.querySelectorAll('[data-sym-tag].is-on')]
    .map((b) => b.getAttribute('data-sym-tag'));
  const sevBtn = document.querySelector('[data-sev].is-on');
  const sev = sevBtn ? Number(sevBtn.getAttribute('data-sev')) : null;
  const note = String(document.getElementById('hormone-sym-note')?.value || '').trim();
  const lb = normalizeLogbook(api.getLogbook());
  let dateKey = symptomDateKey || bangkokDateKey();
  if (symptomRef && lb.entries[symptomRef]?.d) {
    dateKey = lb.entries[symptomRef].d;
  }
  const next = upsertSymptomEntry(lb, {
    typeId: symptomTypeId || '',
    ref: symptomRef || '',
    dateKey,
    tags,
    sev,
    note,
    at: nowMs(),
    entryId: symptomEditId || null,
  });
  const ok = api.persistLogbook(next, { status: 'บันทึกอาการแล้ว' });
  if (ok === false) return;
  closeToList();
}

function saveEntryEditForm() {
  /* dose form handles edits */
}

function savePhaseForm() {
  if (!api?.persistLogbook || !phaseTypeId) return;
  const label = String(document.getElementById('hormone-phase-label')?.value || '').trim();
  const from = String(document.getElementById('hormone-phase-from')?.value || '').slice(0, 10);
  const to = String(document.getElementById('hormone-phase-to')?.value || '').slice(0, 10);
  const doseMg = Number(document.getElementById('hormone-phase-dose')?.value);
  const modeBtn = document.querySelector('#hormone-phase-form [data-sched-mode].is-on');
  const mode = modeBtn?.getAttribute('data-sched-mode') === 'days' ? 'days' : 'every';
  const every = Number(document.getElementById('hormone-phase-every')?.value);
  const days = [...document.querySelectorAll('#hormone-phase-form [data-weekday].is-on')]
    .map((b) => Number(b.getAttribute('data-weekday')))
    .filter((d) => Number.isInteger(d));
  if (!label || !from || !(doseMg > 0)) {
    hint('ใส่ชื่อ วันเริ่ม และโดส');
    return;
  }
  const lb = normalizeLogbook(api.getLogbook());
  const typ = lb.types[phaseTypeId];
  if (!typ || typ.del) return;
  const oral = isOralMed(typ);
  if (oral && mode === 'every' && !(every >= 1)) {
    hint('ใส่จำนวนวัน');
    return;
  }
  if (oral && mode === 'days' && !days.length) {
    hint('เลือกอย่างน้อย 1 วัน');
    return;
  }
  const phase = {
    id: phaseEditId || newLogbookId('p'),
    label,
    from,
    doseMg,
  };
  if (to) phase.to = to;
  if (mode === 'every') phase.every = Math.round(every);
  else {
    phase.days = days;
    phase.minGap = defaultMinGapFromDays(days, { oral });
  }
  const med = upsertPhaseInMed(typ.med || {}, phase);
  const nextType = {
    ...typ,
    at: Math.max(nowMs(), recordAt(typ) + 1),
    med,
  };
  const next = upsertLogbookType(lb, nextType);
  const ok = api.persistLogbook(next, { status: phaseEditId ? 'อัปเดตช่วงแผนแล้ว' : 'เพิ่มช่วงแผนแล้ว' });
  if (ok === false) return;
  uiMode = 'phase-list';
  phaseEditId = null;
  paintHormoneSheet({ force: true });
}

function deletePhase() {
  if (!phaseEditId || !phaseTypeId || !api?.persistLogbook) return;
  if (!window.confirm('ลบช่วงแผนนี้? ตารางจะคำนวณใหม่จากช่วงที่เหลือ')) return;
  const lb = normalizeLogbook(api.getLogbook());
  const typ = lb.types[phaseTypeId];
  if (!typ || typ.del) return;
  const med = deletePhaseFromMed(typ.med || {}, phaseEditId);
  const next = upsertLogbookType(lb, {
    ...typ,
    at: Math.max(nowMs(), recordAt(typ) + 1),
    med,
  });
  const ok = api.persistLogbook(next, { status: 'ลบช่วงแผนแล้ว' });
  if (ok === false) return;
  uiMode = 'phase-list';
  phaseEditId = null;
  paintHormoneSheet({ force: true });
}

function addFromTemplate(tplId) {
  if (!api?.persistLogbook) return;
  const tpl = BUILTIN_CUSTOM_TEMPLATES.find((x) => x.id === tplId);
  if (!tpl) return;
  const lb = normalizeLogbook(api.getLogbook());
  let rec = tpl.build();
  rec = { ...rec, order: listLiveTypesByTpl(lb, rec.tpl).length + listLiveMedTypes(lb).length, at: nowMs() };
  // Supplement template is a med — keep under other/vitamins flow
  if (tplId === 'tpl_supplement') {
    rec = createSupplementType({ name: 'อาหารเสริม', order: listLiveMedTypes(lb).length, at: nowMs() });
  } else if (tplId === 'tpl_bp') {
    rec = createBpType({ order: listLiveTypesByTpl(lb, 'measure').length, at: nowMs() });
  }
  const next = upsertLogbookType(lb, rec);
  const ok = api.persistLogbook(next, { status: `เพิ่ม${rec.name}แล้ว` });
  if (ok === false) return;
  if (rec.tpl === 'med') {
    segment = 'other';
    closeToList();
  } else {
    customTypeId = rec.id;
    uiMode = 'type-form';
    paintHormoneSheet({ force: true });
  }
}

function allocFieldKey(used) {
  let n = 0;
  let k = `f${n}`;
  while (used.has(k)) {
    n += 1;
    k = `f${n}`;
  }
  used.add(k);
  return k;
}

function refreshTypeChartOptions() {
  const sel = document.getElementById('hormone-type-chart');
  if (!sel) return;
  const prev = String(sel.value || '');
  const rows = [...document.querySelectorAll('#hormone-field-list .hormone-field-row')];
  const numFields = rows
    .filter((row) => row.querySelector('.hormone-field-type')?.value === 'number')
    .map((row) => ({
      k: String(row.dataset.fieldK || '').trim(),
      label: String(row.querySelector('.hormone-field-label')?.value || '').trim()
        || String(row.dataset.fieldK || '').trim(),
    }))
    .filter((f) => f.k);
  const keep = numFields.some((f) => f.k === prev) ? prev : (numFields[0]?.k || '');
  sel.innerHTML = [
    `<option value="">ไม่แสดงกราฟ</option>`,
    ...numFields.map((f) => `<option value="${escapeAttr(f.k)}"${keep === f.k ? ' selected' : ''}>${escapeHtml(f.label || f.k)}</option>`),
  ].join('');
}

function addFieldRow() {
  const list = document.getElementById('hormone-field-list');
  if (!list) return;
  const used = new Set(
    [...list.querySelectorAll('.hormone-field-row')]
      .map((r) => String(r.dataset.fieldK || '').trim())
      .filter(Boolean),
  );
  const k = allocFieldKey(used);
  const div = document.createElement('div');
  div.className = 'hormone-field-row';
  div.dataset.fieldK = k;
  div.innerHTML = `
    <input class="hormone-field-label" type="text" maxlength="40" value="" placeholder="ชื่อช่อง" aria-label="ชื่อช่อง">
    <select class="hormone-field-type hormone-select" aria-label="ชนิดช่อง">
      ${FIELD_TYPE_OPTS.map(([v, lab]) => `<option value="${v}"${v === 'number' ? ' selected' : ''}>${lab}</option>`).join('')}
    </select>
    <input class="hormone-field-opts" type="text" maxlength="120" value="" placeholder="ตัวเลือก คั่นด้วย ," hidden>
    <button type="button" class="hormone-link-btn hormone-hit" data-field-remove aria-label="ลบช่อง">ลบ</button>`;
  list.appendChild(div);
  refreshTypeChartOptions();
}

function readTypeFieldsFromDom() {
  const lb = normalizeLogbook(api?.getLogbook?.());
  const existing = customTypeId && customTypeId !== '__new__' ? lb.types[customTypeId] : null;
  const byKey = new Map((existing?.fields || []).map((f) => [f.k, f]));
  const used = new Set();
  const rows = [...document.querySelectorAll('#hormone-field-list .hormone-field-row')];
  return rows.map((row, i) => {
    const label = String(row.querySelector('.hormone-field-label')?.value || '').trim() || `ช่อง${i + 1}`;
    const type = row.querySelector('.hormone-field-type')?.value || 'text';
    // Stable key from the row — never rebind by row index after a middle delete.
    let k = String(row.dataset.fieldK || '').trim();
    if (!k || used.has(k)) k = allocFieldKey(used);
    else used.add(k);
    row.dataset.fieldK = k;
    const prev = byKey.get(k);
    const out = { k, label, type };
    if (type === 'select') {
      const raw = String(row.querySelector('.hormone-field-opts')?.value || '');
      out.options = raw.split(/[,،]/).map((s) => s.trim()).filter(Boolean).slice(0, 24);
    }
    if (type === 'number' && prev?.unit) out.unit = prev.unit;
    return out;
  }).filter((f) => f.label);
}

function saveTypeForm() {
  if (!api?.persistLogbook) return;
  const name = String(document.getElementById('hormone-type-name')?.value || '').trim();
  if (!name) {
    document.getElementById('hormone-type-name')?.focus();
    return;
  }
  const fields = readTypeFieldsFromDom();
  if (!fields.length) {
    hint('เพิ่มอย่างน้อย 1 ช่อง');
    return;
  }
  const schedMode = document.querySelector('[data-custom-sched].is-on')?.getAttribute('data-custom-sched') || 'none';
  let sched = null;
  if (schedMode === 'every') {
    const every = Number(document.getElementById('hormone-type-every')?.value);
    if (!(every >= 1)) {
      hint('ใส่จำนวนวัน');
      return;
    }
    sched = { every: Math.round(every) };
  } else if (schedMode === 'days') {
    const days = [...document.querySelectorAll('#hormone-type-form [data-weekday].is-on')]
      .map((b) => Number(b.getAttribute('data-weekday')))
      .filter((d) => Number.isInteger(d));
    if (!days.length) {
      hint('เลือกอย่างน้อย 1 วัน');
      return;
    }
    sched = { days, minGap: defaultMinGapFromDays(days) };
  }
  refreshTypeChartOptions();
  let chart = String(document.getElementById('hormone-type-chart')?.value || '');
  if (chart && !fields.some((f) => f.k === chart && f.type === 'number')) {
    chart = '';
  }
  if (!chart) {
    chart = fields.find((f) => f.type === 'number')?.k || '';
  }
  const lb = normalizeLogbook(api.getLogbook());
  const existing = customTypeId && customTypeId !== '__new__' ? lb.types[customTypeId] : null;
  const rec = createCustomType({
    id: existing?.id,
    name,
    tpl: existing?.tpl === 'measure' ? 'measure' : 'custom',
    fields,
    sched,
    chart: chart || '',
    order: existing?.order ?? (listLiveTypesByTpl(lb, 'custom').length + listLiveTypesByTpl(lb, 'measure').length),
    at: existing ? Math.max(nowMs(), recordAt(existing) + 1) : nowMs(),
  });
  const next = upsertLogbookType(lb, rec);
  const ok = api.persistLogbook(next, { status: existing ? 'อัปเดตประเภทแล้ว' : 'เพิ่มประเภทแล้ว' });
  if (ok === false) return;
  segment = 'other';
  closeToList();
}

function deleteCustomType() {
  if (!customTypeId || customTypeId === '__new__' || !api?.persistLogbook) return;
  if (!window.confirm('ลบประเภทนี้และประวัติที่เกี่ยวข้องจะไม่ลบอัตโนมัติ — ยืนยันลบประเภท?')) return;
  const lb = normalizeLogbook(api.getLogbook());
  const next = tombstoneLogbookType(lb, customTypeId, nowMs());
  const ok = api.persistLogbook(next, { status: 'ลบประเภทแล้ว' });
  if (ok === false) return;
  closeToList();
}

function saveCustomEntryForm() {
  if (!api?.persistLogbook || !customEntryTypeId) return;
  const d = String(document.getElementById('hormone-custom-date')?.value || '').slice(0, 10);
  const tm = String(document.getElementById('hormone-custom-time')?.value || '').slice(0, 5);
  if (!d) return;
  const lb = normalizeLogbook(api.getLogbook());
  const typ = lb.types[customEntryTypeId];
  if (!typ || typ.del) return;
  const values = {};
  document.querySelectorAll('.hormone-custom-val').forEach((el) => {
    const k = el.getAttribute('data-fk');
    if (!k) return;
    const field = (typ.fields || []).find((f) => f.k === k);
    if (field?.type === 'number') {
      if (el.value !== '' && Number.isFinite(Number(el.value))) values[k] = Number(el.value);
    } else if (el.value !== '') {
      values[k] = String(el.value).slice(0, 200);
    }
  });
  document.querySelectorAll('[data-bool-field]').forEach((group) => {
    const k = group.getAttribute('data-bool-field');
    const on = group.querySelector('[data-bool-val].is-on');
    if (!k || !on) return;
    values[k] = on.getAttribute('data-bool-val') === '1';
  });
  const next = upsertGenericEntry(lb, {
    typeId: customEntryTypeId,
    dateKey: d,
    time: tm,
    values,
    at: nowMs(),
    entryId: customEntryIdEdit || undefined,
    kind: typ.tpl === 'measure' ? 'measure' : 'log',
  });
  const ok = api.persistLogbook(next, { status: customEntryIdEdit ? 'แก้ไขรายการแล้ว' : 'บันทึกแล้ว' });
  if (ok === false) return;
  segment = 'other';
  closeToList();
}

function deleteCustomEntry() {
  if (!customEntryIdEdit || !api?.persistLogbook) return;
  if (!window.confirm('ลบรายการนี้?')) return;
  const lb = normalizeLogbook(api.getLogbook());
  const next = tombstoneLogbookEntry(lb, customEntryIdEdit, nowMs());
  const ok = api.persistLogbook(next, { status: 'ลบรายการแล้ว' });
  if (ok === false) return;
  closeToList();
}

async function enableHormoneReminders() {
  const prefs = loadHormoneRemindPrefs();
  const box = document.getElementById('hormone-remind-enable');
  // "เปิดใช้และอนุญาต" is the opt-in CTA — do not save enabled:false just because
  // the checkbox starts unchecked. Once already enabled, checkbox can turn it off.
  let want;
  if (!prefs.enabled) {
    want = true;
    if (box) box.checked = true;
  } else {
    want = Boolean(box?.checked);
  }
  if (!want) {
    saveHormoneRemindPrefs({ enabled: false });
    syncHormoneLocalReminders();
    hint('ปิดแจ้งเตือนบนเครื่องแล้ว — ยังใช้จุดเตือนในแอปได้');
    paintHormoneSheet({ force: true });
    return;
  }
  if (!notificationSupported()) {
    // Keep enabled preference so in-app cues stay on; OS notify unavailable.
    saveHormoneRemindPrefs({ enabled: true });
    if (box) box.checked = true;
    const fb = document.getElementById('hormone-remind-fallback');
    if (fb) fb.hidden = false;
    hint('อุปกรณ์ไม่รองรับการแจ้งเตือนระบบ — ใช้จุดเตือนในแอปแทน');
    paintHormoneSheet({ force: true });
    return;
  }
  await registerNotifyServiceWorker();
  const perm = await requestNotificationPermission();
  if (perm !== 'granted') {
    // User opted in; keep enabled so we retry later / still show in-app cues.
    // Permission stays denied until they change OS settings.
    saveHormoneRemindPrefs({ enabled: true });
    if (box) box.checked = true;
    const fb = document.getElementById('hormone-remind-fallback');
    if (fb) {
      fb.hidden = false;
      fb.textContent = perm === 'denied'
        ? 'สิทธิ์ถูกปฏิเสธ — ใช้จุดเตือนในแอป (ปุ่มฮอร์โมน + ชิปในบันทึก) แทน'
        : 'ยังไม่อนุญาต — ใช้จุดเตือนในแอปแทน';
    }
    hint('ยังไม่ได้รับอนุญาต — ใช้จุดเตือนในแอปแทน');
    paintHormoneSheet({ force: true });
    return;
  }
  saveHormoneRemindPrefs({ enabled: true });
  if (box) box.checked = true;
  syncHormoneLocalReminders();
  hint('เปิดแจ้งเตือนบนเครื่องแล้ว');
  paintHormoneSheet({ force: true });
}

async function testHormoneReminder() {
  const res = await sendTestHealthReminder({ label: 'แคลโน้ต' });
  if (res.ok) {
    hint('ส่งการทดสอบแล้ว (ข้อความกลางๆ)');
    return;
  }
  const fb = document.getElementById('hormone-remind-fallback');
  if (fb) {
    fb.hidden = false;
    if (res.reason === 'unsupported') {
      fb.textContent = 'ไม่รองรับการแจ้งเตือน — ใช้จุดเตือนในแอปแทน';
    } else if (res.reason === 'denied' || res.reason === 'default') {
      fb.textContent = 'ยังไม่อนุญาตหรือถูกปฏิเสธ — ใช้จุดเตือนในแอปแทน';
    }
  }
  hint(res.reason === 'unsupported'
    ? 'ไม่รองรับ — ใช้จุดเตือนในแอป'
    : 'ทดสอบไม่สำเร็จ — ใช้จุดเตือนในแอปแทน');
}

function onCalDayTap(dateKey) {
  ensureCalView();
  if (calView.selected === dateKey && calView.sheetOpen) {
    calView.sheetOpen = false;
    disarmHormoneHistory();
  } else {
    calView.selected = dateKey;
    calView.sheetOpen = true;
  }
  paintHormoneSheet({ force: true });
}

function shiftCalMonth(delta) {
  const todayKey = bangkokDateKey();
  ensureCalView(todayKey);
  if (!canShiftMonth(calView.year, calView.month, delta, todayKey)) return;
  const next = shiftYearMonth(calView.year, calView.month, delta);
  calView.year = next.year;
  calView.month = next.month;
  paintHormoneSheet({ force: true });
}

function bindCalendarSwipe(sheet) {
  const grid = sheet?.querySelector('.hcal-grid');
  if (!grid || grid.dataset.swipeBound === '1') return;
  grid.dataset.swipeBound = '1';
  let x0 = 0;
  let y0 = 0;
  let tracking = false;
  grid.addEventListener('touchstart', (e) => {
    const touch = e.changedTouches[0];
    if (!touch) return;
    x0 = touch.clientX;
    y0 = touch.clientY;
    tracking = true;
  }, { passive: true });
  grid.addEventListener('touchend', (e) => {
    if (!tracking) return;
    tracking = false;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - x0;
    const dy = touch.clientY - y0;
    if (Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(dy)) {
      shiftCalMonth(dx < 0 ? 1 : -1);
    }
  }, { passive: true });
}

function persistDoseOnDate(type, dateKey, { stayCalendar = false, allowFuture = false } = {}) {
  if (!api?.persistLogbook) return false;
  const today = bangkokDateKey();
  if (dateKey > today && !allowFuture) {
    hint('ยังไม่ถึงวัน');
    return false;
  }
  const lb = normalizeLogbook(api.getLogbook());
  const t = lb.types[type.id || type];
  const med = t || type;
  if (!med || med.del) return false;
  if (!confirmSecondDose(lb, med.id, dateKey)) return false;
  const last = latestDoseEntry(lb, med.id);
  const oral = isOralMed(med);
  const site = oral ? '' : suggestSite(med.med?.sites, last?.v?.site);
  const dose = activeDoseMg(med.med, dateKey) || Number(med.med?.doseMg) || 0;
  const tm = dateKey === today
    ? bangkokTimeHM(new Date(nowMs()))
    : (dateKey > today ? bangkokTimeHM(new Date(nowMs())) : '09:00');
  if (!stayCalendar) {
    symptomTypeId = med.id;
    symptomDateKey = dateKey;
    uiMode = 'symptom';
  }
  const next = upsertDoseEntry(lb, {
    typeId: med.id,
    dateKey,
    time: tm,
    dose,
    site,
    at: nowMs(),
  });
  const ok = api.persistLogbook(next, { status: stayCalendar ? '' : 'บันทึกโดสแล้ว' });
  if (ok === false) {
    if (!stayCalendar) uiMode = 'list';
    return false;
  }
  const after = normalizeLogbook(api.getLogbook());
  const created = Object.values(after.entries)
    .filter((e) => e && e.t === med.id && e.d === dateKey && isDoseEntry(e))
    .sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0))[0];
  if (stayCalendar) {
    calToast = {
      msg: `บันทึกแล้ว · ${med.name} ${formatThaiDate(dateKey, { withWeekday: false })}`,
      entryId: created?.id || '',
    };
    setTimeout(() => {
      if (calToast?.entryId === created?.id) {
        calToast = null;
        if (segment === 'calendar') paintHormoneSheet({ force: true });
      }
    }, 5000);
    paintHormoneSheet({ force: true });
    return true;
  }
  symptomRef = created?.id || null;
  symptomTypeId = med.id;
  symptomDateKey = dateKey;
  uiMode = 'symptom';
  paintHormoneSheet({ force: true });
  return true;
}

function oneTapDueTick(typeId) {
  const lb = normalizeLogbook(api.getLogbook());
  const t = lb.types[typeId];
  if (!t || t.del) return;
  const today = bangkokDateKey();
  const upcoming = upcomingDoses(t, lb, { count: 1, typeId, todayKey: today });
  const dueDate = upcoming[0]?.date || today;
  const oral = isOralMed(t);
  if (dueDate !== today) {
    showHormoneChoice({
      message: oral
        ? `วันนี้ไม่ใช่วันกำหนด (${formatThaiDate(dueDate)})`
        : `วันนี้ไม่ได้อยู่ในแผน (แผนถัดไป ${formatThaiDate(dueDate)})`,
      choices: [
        { id: 'today', label: 'วันนี้', primary: true },
        { id: 'due', label: oral ? 'วันกำหนด' : 'วันในแผน' },
        { id: 'cancel', label: 'ยกเลิก' },
      ],
    }).then((choice) => {
      if (choice === 'today') {
        persistDoseOnDate(t, today, { stayCalendar: false });
        return;
      }
      if (choice !== 'due') return;
      if (dueDate > today) {
        const okFuture = window.confirm(`วันที่ ${formatThaiDate(dueDate)} ยังไม่ถึง — บันทึกล่วงหน้าหรือไม่?`);
        if (!okFuture) return;
      }
      persistDoseOnDate(t, dueDate, { stayCalendar: false, allowFuture: dueDate > today });
    });
    return;
  }
  const verb = oral ? 'กิน' : 'ฉีด';
  showHormoneChoice({
    message: `บันทึก${verb} ${t.name} วันที่ ${formatThaiDate(dueDate)}?`,
    choices: [
      { id: 'today', label: 'ตกลง', primary: true },
      { id: 'cancel', label: 'ยกเลิก' },
    ],
  }).then((choice) => {
    if (choice !== 'today') return;
    persistDoseOnDate(t, today, { stayCalendar: false });
  });
}

function calendarLogDose(typeId, dateKey) {
  const lb = normalizeLogbook(api.getLogbook());
  const t = lb.types[typeId];
  if (!t) return;
  persistDoseOnDate(t, dateKey, { stayCalendar: true });
}

function undoCalLog() {
  if (!calToast?.entryId || !api?.persistLogbook) return;
  const lb = normalizeLogbook(api.getLogbook());
  const next = tombstoneLogbookEntry(lb, calToast.entryId, nowMs());
  calToast = null;
  api.persistLogbook(next, { status: 'เลิกทำแล้ว' });
  paintHormoneSheet({ force: true });
}

function deleteSymptomEntry() {
  if (!symptomEditId || !api?.persistLogbook) return;
  if (!window.confirm('ลบบันทึกอาการนี้?')) return;
  const lb = normalizeLogbook(api.getLogbook());
  const next = tombstoneLogbookEntry(lb, symptomEditId, nowMs());
  const ok = api.persistLogbook(next, { status: 'ลบอาการแล้ว' });
  if (ok === false) return;
  closeToList();
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeAttr(s) {
  return escapeHtml(s).replace(/'/g, '&#39;');
}
