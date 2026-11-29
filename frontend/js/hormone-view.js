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
  DEFAULT_LAB_MARKERS,
  DEFAULT_SITES,
  DEFAULT_SYMPTOM_TAGS,
  doseEntryId,
  formatMedSchedule,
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
  upsertStockEntry,
  upsertSymptomEntry,
  WEEKDAY_TH,
  dueItems,
} from './logbook.js?v=370';
import {
  activeDoseMg,
  activePhase,
  addDays,
  bangkokDateKey,
  bangkokWallClockMs,
  daysBetween,
  defaultMinGapFromDays,
  deletePhaseFromMed,
  formatThaiDate,
  isDoseEntry,
  isOralMed,
  latestDoseEntry,
  nextDoses,
  overviewWeekly,
  reminderDueItems,
  sameSiteWarning,
  sortPhases,
  stockOverview,
  stockStatus,
  suggestSite,
  tickLabel,
  troughDate,
  upsertPhaseInMed,
} from './hormone-schedule.js?v=370';
import { nowMs } from './clock.js?v=370';
import { bindCalorieChartScrub, renderSeriesChartSvg } from './calorie.js?v=370';
import {
  buildMonthModel,
  canShiftMonth,
  daySheetItems,
  emptyDayCopy,
  parseYearMonth,
  relativeDayChip,
  shiftYearMonth,
} from './hormone-calendar.js?v=370';
import { STORAGE_KEYS } from './config.js?v=370';
import {
  localReminderCapabilityCopy,
  notificationSupported,
  registerNotifyServiceWorker,
  requestNotificationPermission,
  sendTestHealthReminder,
  syncLocalHealthReminders,
} from './note-notify.js?v=370';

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
let labPrefillDate = null;
let symptomEditId = null;
let hormoneFormPushed = false;
let hormonePopBound = false;

/** Blocking UI modes (skip external repaint while open). */
let uiMode = 'list';
// list | drug-form | dose | lab-form | lab-result | stock-form | symptom |
// entry-edit | stock-all | phase-list | phase-form | type-form | custom-entry | remind
let editId = null;
let doseTypeId = null;
let doseEntryIdEdit = null;
let labTypeId = null;
let labEntryIdEdit = null;
let stockTypeId = null;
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
        || id === 'hormone-stock-form' || id === 'hormone-symptom-form'
        || id === 'hormone-entry-edit-form'
        || id === 'hormone-phase-form'
        || id === 'hormone-type-form'
        || id === 'hormone-custom-entry-form') {
        e.preventDefault();
        if (id === 'hormone-drug-form') saveDrugForm();
        else if (id === 'hormone-dose-form') saveDoseForm();
        else if (id === 'hormone-lab-type-form') saveLabTypeForm();
        else if (id === 'hormone-lab-result-form') saveLabResultForm();
        else if (id === 'hormone-stock-form') saveStockForm();
        else if (id === 'hormone-symptom-form') saveSymptomForm();
        else if (id === 'hormone-entry-edit-form') saveEntryEditForm();
        else if (id === 'hormone-phase-form') savePhaseForm();
        else if (id === 'hormone-type-form') saveTypeForm();
        else if (id === 'hormone-custom-entry-form') saveCustomEntryForm();
      }
    });
  }
  // Arm reminders on app start (not only when the ฮอร์โมน sheet paints).
  syncHormoneLocalReminders();
  scheduleBangkokMidnightHormoneArm();
  bindHormonePopstate();
}

/** True while any sheet/form is open (skip external repaints). */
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
}

function loadHormoneRemindPrefs() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.HORMONE_REMIND);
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
    localStorage.setItem(STORAGE_KEYS.HORMONE_REMIND, JSON.stringify({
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
  if (uiMode === 'stock-form') return renderStockForm(lb);
  if (uiMode === 'symptom') return renderSymptomSheet(lb);
  if (uiMode === 'entry-edit') return renderEntryEdit(lb);
  if (uiMode === 'stock-all') return renderStockAll(lb);
  if (uiMode === 'phase-list') return renderPhaseList(lb);
  if (uiMode === 'phase-form') return renderPhaseForm(lb);
  if (uiMode === 'type-form') return renderTypeForm(lb);
  if (uiMode === 'custom-entry') return renderCustomEntryForm(lb);
  if (uiMode === 'remind') return renderRemindSettings(lb);

  const seg = renderSegments();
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
      <button type="button" class="btn btn-secondary hormone-hit hormone-head-gear" id="hormone-remind-btn" aria-label="ตั้งค่าแจ้งเตือน">ตั้งค่า</button>
    </header>
    ${seg}
    ${body}
    <p class="hormone-disclaimer">ข้อมูลส่วนตัว ไม่ใช่คำแนะนำทางการแพทย์ ปรึกษาแพทย์</p>
  </div>`;
}

function renderSegments() {
  const items = [
    ['meds', 'ยา'],
    ['calendar', 'ปฏิทิน'],
    ['labs', 'เลือด'],
    ['stock', 'สต็อก'],
    ['overview', 'ภาพรวม'],
    ['other', 'อื่นๆ'],
  ];
  return `<div class="hormone-seg hormone-main-seg" role="tablist" aria-label="หมวดฮอร์โมน">
    ${items.map(([id, label]) => {
      const on = segment === id;
      return `<button type="button" class="hormone-seg-btn hormone-hit${on ? ' is-on' : ''}" data-hormone-seg="${id}" role="tab" aria-selected="${on ? 'true' : 'false'}">${label}</button>`;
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
    <span class="hcal-leg-item"><span class="hcal-dot hcal-dot-due" aria-hidden="true"></span> ถึงกำหนด</span>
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
    ${sheet}
    ${toast}
  </div>`;
}

function renderCalendarDaySheet(lb, dateKey, todayKey) {
  const items = daySheetItems(lb, dateKey, todayKey);
  const future = dateKey > todayKey;
  const copy = emptyDayCopy(dateKey, todayKey);
  const rel = relativeDayChip(dateKey, todayKey);
  const head = `${formatThaiDate(dateKey, { withWeekday: true })}`;
  const rows = items.length
    ? items.map((it) => {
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
      return `<div class="hcal-sheet-row">
        <div class="hcal-sheet-meta">
          <strong>${escapeHtml(it.name)}</strong>
          ${it.doseMg ? `<span>${escapeHtml(String(it.doseMg))} mg</span>` : ''}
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
  return `<div class="hormone-meds">${cards}</div>
    <div class="hormone-actions">
      <button type="button" class="btn btn-primary hormone-hit" id="hormone-add-btn">+ เพิ่มยา</button>
    </div>`;
}

function renderMedCard(lb, t) {
  const med = t.med || {};
  const oral = isOralMed(t);
  const upcoming = nextDoses(t, lb, { count: 5, typeId: t.id });
  const first = upcoming[0];
  const last = latestDoseEntry(lb, t.id);
  const suggested = oral ? '' : suggestSite(med.sites, last?.v?.site);
  const st = stockStatus(lb, t);
  const today = bangkokDateKey();
  const phaseNow = activePhase(med, first?.date || today);
  const displayDose = Number(first?.doseMg) > 0
    ? Number(first.doseMg)
    : (activeDoseMg(med, today) || Number(med.doseMg) || 0);
  const phaseSched = phaseNow?.id && phaseNow.id !== '_'
    ? formatMedSchedule(phaseNow)
    : formatMedSchedule(med);
  const dates = upcoming.map((u) => {
    const cls = u.overdue ? ' is-overdue' : (u.date === today ? ' is-today' : '');
    return `<span class="hormone-date-chip${cls}">${escapeHtml(formatThaiDate(u.date))}</span>`;
  }).join('');
  const dueBlock = first
    ? `<div class="hormone-next">
        <div class="hormone-next-title">ครั้งถัดไป · ${escapeHtml(t.name)} ${displayDose ? `${displayDose} mg` : ''}</div>
        <div class="hormone-next-when">${escapeHtml(formatThaiDate(first.date))} · ${escapeHtml(first.label)}</div>
        ${!oral && suggested ? `<div class="hormone-next-site">ที่ฉีด: ${escapeHtml(siteLabel(suggested))}${last?.v?.site ? `  (ครั้งก่อน: ${escapeHtml(siteLabel(last.v.site))})` : ''}</div>` : ''}
      </div>
      <button type="button" class="btn btn-primary hormone-tick hormone-hit" data-hormone-tick="${escapeAttr(t.id)}">${escapeHtml(tickLabel(t))}</button>
      <div class="hormone-upcoming" aria-label="กำหนดถัดไป">${dates}</div>`
    : `<p class="hormone-empty-sm">ยังไม่มีตาราง</p>`;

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
        return `<button type="button" class="hormone-hist-row hormone-hit" data-hormone-symptom="${escapeAttr(e.id)}" aria-label="แก้ไขอาการ">
          <span>${escapeHtml(bits)}</span>
        </button>`;
      }
      const bits = [
        formatThaiDate(e.d),
        e.v?.dose != null ? `${e.v.dose} mg` : '',
        e.v?.site ? siteLabel(e.v.site) : '',
        e.v?.note || '',
        e.tm || '',
      ].filter(Boolean).join(' · ');
      return `<button type="button" class="hormone-hist-row hormone-hit" data-hormone-entry="${escapeAttr(e.id)}" aria-label="แก้ไขรายการ">
        <span>${escapeHtml(bits)}</span>
      </button>`;
    }).join('');

  return `<section class="hormone-med-card" data-med-id="${escapeAttr(t.id)}">
    <div class="hormone-med-card-head">
      <button type="button" class="hormone-drug-name-btn hormone-hit" data-hormone-edit="${escapeAttr(t.id)}">${escapeHtml(t.name)}</button>
      <span class="hormone-drug-meta">${escapeHtml([displayDose ? `${displayDose} mg` : '', phaseSched].filter(Boolean).join(' · '))}</span>
    </div>
    ${dueBlock}
    ${stockLine}
    ${phaseLine}
    ${hist ? `<div class="hormone-hist" aria-label="ประวัติ">${hist}</div>` : ''}
  </section>`;
}

function renderLabsPane(lb) {
  const labs = listLiveTypesByTpl(lb, 'lab');
  const meds = listLiveMedTypes(lb);
  if (!labs.length) {
    return `<p class="hormone-empty">ยังไม่มีรายการตรวจเลือด</p>
      <div class="hormone-actions">
        <button type="button" class="btn btn-primary hormone-hit" id="hormone-add-lab-btn">+ เพิ่มการตรวจ</button>
      </div>`;
  }
  const cards = labs.map((t) => {
    const td = troughDate(t, lb);
    const linkName = t.lab?.linkType && lb.types[t.lab.linkType]
      ? lb.types[t.lab.linkType].name
      : '';
    const markers = (t.lab?.markers || []).map((m) => m.label || m.k).join(' · ');
    const results = listLiveEntriesForType(lb, t.id).filter((e) => !e.kind).slice(0, 5);
    const charts = renderLabCharts(lb, t);
    const hist = results.map((e) => {
      const vals = Object.entries(e.v || {})
        .filter(([k]) => k !== 'note')
        .map(([k, v]) => `${k}:${v}`)
        .slice(0, 4)
        .join(' ');
      return `<button type="button" class="hormone-hist-row hormone-hit" data-hormone-lab-entry="${escapeAttr(e.id)}" data-lab-type="${escapeAttr(t.id)}">
        <span>${escapeHtml(formatThaiDate(e.d))} · ${escapeHtml(vals || 'ผล')}</span>
      </button>`;
    }).join('');
    return `<section class="hormone-lab-card">
      <div class="hormone-med-card-head">
        <button type="button" class="hormone-drug-name-btn hormone-hit" data-hormone-edit-lab="${escapeAttr(t.id)}">${escapeHtml(t.name)}</button>
        <span class="hormone-drug-meta">${escapeHtml(linkName ? `คู่กับ ${linkName}` : 'ไม่ผูกยา')}${td ? ` · นัด ~${formatThaiDate(td)}` : ''}</span>
      </div>
      <p class="hormone-markers-preview">${escapeHtml(markers || '—')}</p>
      <button type="button" class="btn btn-primary hormone-hit" data-hormone-lab-result="${escapeAttr(t.id)}">บันทึกผล</button>
      ${hist ? `<div class="hormone-hist">${hist}</div>` : ''}
      ${charts}
    </section>`;
  }).join('');
  return `${cards}
    <div class="hormone-actions">
      <button type="button" class="btn btn-primary hormone-hit" id="hormone-add-lab-btn">+ เพิ่มการตรวจ</button>
    </div>
    ${!meds.length ? '<p class="hormone-empty-sm">เพิ่มยาก่อน เพื่อผูก trough</p>' : ''}`;
}

function renderLabCharts(lb, labType) {
  const markers = labType.lab?.markers || [];
  const entries = listLiveEntriesForType(lb, labType.id)
    .filter((e) => !e.kind)
    .slice()
    .reverse();
  if (!entries.length || !markers.length) return '';
  const dates = entries.map((e) => e.d);
  const labels = entries.map((e) => formatThaiDate(e.d, { withWeekday: false }));
  return `<div class="hormone-lab-charts">
    ${markers.slice(0, 8).map((m) => {
      const values = entries.map((e) => {
        const v = e.v?.[m.k];
        return v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null;
      });
      if (!values.some((v) => v != null)) return '';
      const svg = renderSeriesChartSvg(values, {
        width: 300,
        height: 88,
        unit: m.unit || '',
        labels,
        dates,
        yLabel: m.label || m.k,
        title: m.label || m.k,
        compact: true,
      });
      return `<div class="hormone-chart-block" data-chs-series="1">
        <div class="hormone-chart-title">${escapeHtml(m.label || m.k)}</div>
        ${svg}
      </div>`;
    }).join('')}
  </div>`;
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
    yLabel: 'เอว',
    title: 'เอวเฉลี่ย/สัปดาห์',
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
      <div class="hormone-chart-title">เอวเฉลี่ย / สัปดาห์</div>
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
      <fieldset class="hormone-fieldset">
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
      <fieldset class="hormone-fieldset">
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
  const dateVal = existing?.d || today;
  const timeVal = existing?.tm || bangkokTimeHM(new Date(nowMs()));
  const phaseDose = activeDoseMg(t.med, dateVal);
  const doseVal = existing?.v?.dose ?? (phaseDose || t.med?.doseMg || '');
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

  return `<div class="hormone-pane hormone-form-pane">
    <header class="hormone-head">
      <button type="button" class="btn btn-secondary hormone-hit" id="hormone-form-back">‹ กลับ</button>
      <h2 class="hormone-title">${existing ? 'แก้ไขโดส' : tickLabel(t)}</h2>
    </header>
    <form id="hormone-dose-form" class="hormone-form" autocomplete="off" novalidate>
      <label class="hormone-field">
        <span>วันที่ (เลือกได้ · อนาคตต้องยืนยัน)</span>
        <input id="hormone-dose-date" type="date" required value="${escapeAttr(existing?.d || dosePrefillDate || today)}">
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

function renderLabTypeForm(lb) {
  const existing = labTypeId && labTypeId !== '__new__' ? lb.types[labTypeId] : null;
  const meds = listLiveMedTypes(lb);
  const link = existing?.lab?.linkType || meds[0]?.id || '';
  const trough = existing?.lab?.trough || 'dayBefore';
  // New labs start with nothing ticked — user picks a subset.
  const selected = new Set(
    existing?.lab?.markers?.length
      ? existing.lab.markers.map((m) => m.k)
      : [],
  );
  const marks = DEFAULT_LAB_MARKERS.map((m) => {
    const on = selected.has(m.k);
    return `<button type="button" class="hormone-chip${on ? ' is-on' : ''}" data-lab-marker="${escapeAttr(m.k)}" aria-pressed="${on ? 'true' : 'false'}">${escapeHtml(m.label)}</button>`;
  }).join('');
  const medOpts = meds.map((m) => `<option value="${escapeAttr(m.id)}"${m.id === link ? ' selected' : ''}>${escapeHtml(m.name)}</option>`).join('');
  const delBtn = existing
    ? `<button type="button" class="btn btn-secondary hormone-hit hormone-danger" id="hormone-lab-delete">ลบการตรวจ</button>`
    : '';
  return `<div class="hormone-pane hormone-form-pane">
    <header class="hormone-head">
      <button type="button" class="btn btn-secondary hormone-hit" id="hormone-form-back">‹ กลับ</button>
      <h2 class="hormone-title">${existing ? 'แก้ไขการตรวจ' : 'เพิ่มการตรวจ'}</h2>
    </header>
    <form id="hormone-lab-type-form" class="hormone-form">
      <label class="hormone-field">
        <span>ชื่อ</span>
        <input id="hormone-lab-name" type="text" maxlength="80" required value="${escapeAttr(existing?.name || 'ตรวจเลือด')}">
      </label>
      <label class="hormone-field">
        <span>ผูกกับยา</span>
        <select id="hormone-lab-link" class="hormone-select">${medOpts || '<option value="">—</option>'}</select>
      </label>
      <label class="hormone-field">
        <span>นัดตรวจ (trough)</span>
        <select id="hormone-lab-trough" class="hormone-select">
          <option value="dayBefore"${trough === 'dayBefore' ? ' selected' : ''}>วันก่อนฉีด</option>
          <option value="morningOf"${trough === 'morningOf' ? ' selected' : ''}>เช้าวันฉีด</option>
        </select>
      </label>
      <fieldset class="hormone-fieldset">
        <legend>ค่าที่ตรวจ</legend>
        <div class="hormone-chip-row">${marks}</div>
      </fieldset>
      <div class="hormone-form-actions">
        <button type="submit" class="btn btn-primary hormone-hit">บันทึก</button>
        ${delBtn}
      </div>
    </form>
  </div>`;
}

function renderLabResultForm(lb) {
  const t = lb.types[labTypeId];
  if (!t || t.del) {
    uiMode = 'list';
    return renderShell(lb);
  }
  const existing = labEntryIdEdit ? lb.entries[labEntryIdEdit] : null;
  const today = bangkokDateKey();
  const td = troughDate(t, lb);
  // Default to today, or last suggested trough that is not in the future.
  const suggest = td && td <= today ? td : today;
  const dateVal = existing?.d || suggest;
  const markers = t.lab?.markers || [];
  const fields = markers.map((m) => {
    const val = existing?.v?.[m.k] ?? '';
    return `<label class="hormone-field">
      <span>${escapeHtml(m.label || m.k)}${m.unit ? ` (${escapeHtml(m.unit)})` : ''}</span>
      <input class="hormone-lab-val" data-mk="${escapeAttr(m.k)}" type="number" inputmode="decimal" step="any" value="${escapeAttr(val)}">
    </label>`;
  }).join('');
  const delBtn = existing
    ? `<button type="button" class="btn btn-secondary hormone-hit hormone-danger" id="hormone-lab-result-delete">ลบผล</button>`
    : '';
  return `<div class="hormone-pane hormone-form-pane">
    <header class="hormone-head">
      <button type="button" class="btn btn-secondary hormone-hit" id="hormone-form-back">‹ กลับ</button>
      <h2 class="hormone-title">${existing ? 'แก้ไขผลตรวจ' : 'บันทึกผลตรวจ'}</h2>
    </header>
    <form id="hormone-lab-result-form" class="hormone-form">
      <label class="hormone-field">
        <span>วันที่</span>
        <input id="hormone-lab-result-date" type="date" required value="${escapeAttr(existing?.d || labPrefillDate || dateVal)}">
      </label>
      ${fields}
      <label class="hormone-field">
        <span>โน้ต</span>
        <input id="hormone-lab-result-note" type="text" maxlength="200" value="${escapeAttr(existing?.v?.note || '')}">
      </label>
      <div class="hormone-form-actions">
        <button type="submit" class="btn btn-primary hormone-hit">บันทึก</button>
        ${delBtn}
      </div>
    </form>
  </div>`;
}

function renderStockForm(lb) {
  const t = lb.types[stockTypeId];
  if (!t || t.del) {
    uiMode = 'list';
    return renderShell(lb);
  }
  const st = stockStatus(lb, t);
  return `<div class="hormone-pane hormone-form-pane">
    <header class="hormone-head">
      <button type="button" class="btn btn-secondary hormone-hit" id="hormone-form-back">‹ กลับ</button>
      <h2 class="hormone-title">สต็อก · ${escapeHtml(t.name)}</h2>
    </header>
    <p class="hormone-empty-sm">${st.qtyTracked ? `คงเหลือ ${escapeHtml(String(st.ampsLeft))}` : 'ยังไม่นับจำนวน'}</p>
    <form id="hormone-stock-form" class="hormone-form" novalidate>
      <label class="hormone-field">
        <span>วันที่</span>
        <input id="hormone-stock-date" type="date" required value="${escapeAttr(bangkokDateKey())}">
      </label>
      <label class="hormone-field">
        <span>จำนวน (แอมป์/เม็ด) — ไม่บังคับ</span>
        <input id="hormone-stock-amps" type="number" inputmode="decimal" step="any" value="" placeholder="เว้นว่างได้">
      </label>
      <label class="hormone-field">
        <span>โน้ต</span>
        <input id="hormone-stock-note" type="text" maxlength="200">
      </label>
      <div class="hormone-form-actions">
        <button type="submit" class="btn btn-primary hormone-hit" data-stock-mode="add">เติมสต็อก</button>
        <button type="button" class="btn btn-secondary hormone-hit" id="hormone-stock-recount">นับใหม่</button>
      </div>
    </form>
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
  stockTypeId = null;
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
  labPrefillDate = null;
  disarmHormoneHistory({ fromPopstate });
  paintHormoneSheet({ force: true });
}

function onSheetClick(e) {
  const t = e.target.closest([
    '[data-hormone-seg]',
    '[data-hormone-edit]',
    '[data-hormone-tick]',
    '[data-hormone-stock]',
    '[data-hormone-entry]',
    '[data-hormone-symptom]',
    '[data-cal-day]',
    '[data-cal-nav]',
    '[data-cal-log]',
    '[data-cal-edit]',
    '[data-cal-lab]',
    '[data-cal-lab-edit]',
    '[data-hormone-edit-lab]',
    '[data-hormone-lab-result]',
    '[data-hormone-lab-entry]',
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
    '[data-lab-marker]',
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
    '#hormone-stock-all-btn',
    '#hormone-stock-recount',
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
  if (t.id === 'hormone-cal-add-med') {
    const meds = listLiveMedTypes(normalizeLogbook(api.getLogbook()));
    doseTypeId = meds[0]?.id || null;
    dosePrefillDate = t.getAttribute('data-cal-date') || calView?.selected;
    doseEntryIdEdit = null;
    if (!doseTypeId) {
      editId = null;
      uiMode = 'drug-form';
    } else {
      uiMode = 'dose';
    }
    paintHormoneSheet({ force: true });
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
    uiMode = 'lab-result';
    paintHormoneSheet({ force: true });
    return;
  }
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
    if (uiMode === 'phase-form') {
      uiMode = 'phase-list';
      phaseEditId = null;
      paintHormoneSheet({ force: true });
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
    const hidden = document.getElementById('hormone-form-oral');
    if (hidden) hidden.value = oralHidden ? '1' : '0';
    return;
  }
  if (t.hasAttribute('data-weekday') || t.hasAttribute('data-site')
    || t.hasAttribute('data-lab-marker') || t.hasAttribute('data-sym-tag')) {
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

function updateSiteWarn() {
  const warn = document.getElementById('hormone-site-warn');
  if (!warn || !doseTypeId) return;
  const lb = normalizeLogbook(api.getLogbook());
  const last = latestDoseEntry(lb, doseTypeId);
  const chosen = document.querySelector('[data-dose-site].is-on')?.getAttribute('data-dose-site');
  const show = sameSiteWarning(chosen, last?.v?.site) && !doseEntryIdEdit;
  warn.hidden = !show;
}

function onSheetChange(e) {
  const sel = e.target;
  if (sel?.id === 'hormone-overview-type') {
    overviewTypeId = String(sel.value || '');
    paintHormoneSheet({ force: true });
    return;
  }
  if (sel?.classList?.contains('hormone-field-type')) {
    const row = sel.closest('.hormone-field-row');
    const opts = row?.querySelector('.hormone-field-opts');
    if (opts) opts.hidden = sel.value !== 'select';
    refreshTypeChartOptions();
  }
}
function onSheetInput() { /* reserved */ }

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
  if (raw.mode === 'every' && !(Number.isFinite(raw.every) && raw.every >= 1)) {
    focusInvalid(document.getElementById('hormone-every'), 'ใส่จำนวนวัน');
    return;
  }
  if (raw.mode === 'days' && !raw.days.length) {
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

function saveLabTypeForm() {
  if (!api?.persistLogbook) return;
  const name = String(document.getElementById('hormone-lab-name')?.value || '').trim();
  const linkType = String(document.getElementById('hormone-lab-link')?.value || '');
  const trough = String(document.getElementById('hormone-lab-trough')?.value || 'dayBefore');
  const keys = [...document.querySelectorAll('[data-lab-marker].is-on')]
    .map((b) => b.getAttribute('data-lab-marker'));
  if (!name) return;
  if (!keys.length) {
    hint('เลือกค่าอย่างน้อย 1 รายการ');
    return;
  }
  const markers = DEFAULT_LAB_MARKERS.filter((m) => keys.includes(m.k));
  const lb = normalizeLogbook(api.getLogbook());
  const existing = labTypeId && labTypeId !== '__new__' ? lb.types[labTypeId] : null;
  const rec = createLabType({
    id: existing?.id,
    name,
    linkType,
    trough,
    markers,
    order: existing?.order ?? listLiveTypesByTpl(lb, 'lab').length,
    at: existing ? Math.max(nowMs(), recordAt(existing) + 1) : nowMs(),
  });
  const next = upsertLogbookType(lb, rec);
  const ok = api.persistLogbook(next, { status: existing ? 'อัปเดตการตรวจแล้ว' : 'เพิ่มการตรวจแล้ว' });
  if (ok === false) return;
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
  const d = String(document.getElementById('hormone-lab-result-date')?.value || '').slice(0, 10);
  const note = String(document.getElementById('hormone-lab-result-note')?.value || '').trim();
  const values = {};
  document.querySelectorAll('.hormone-lab-val').forEach((inp) => {
    const k = inp.getAttribute('data-mk');
    const v = inp.value;
    if (k && v !== '' && Number.isFinite(Number(v))) values[k] = Number(v);
  });
  if (!d) return;
  const lb = normalizeLogbook(api.getLogbook());
  const next = upsertLabEntry(lb, {
    typeId: labTypeId,
    dateKey: d,
    values,
    note,
    at: nowMs(),
    entryId: labEntryIdEdit || undefined,
  });
  const ok = api.persistLogbook(next, { status: labEntryIdEdit ? 'แก้ไขผลแล้ว' : 'บันทึกผลแล้ว' });
  if (ok === false) return;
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

function saveStockForm({ recount = false } = {}) {
  if (!api?.persistLogbook || !stockTypeId) return;
  const d = String(document.getElementById('hormone-stock-date')?.value || bangkokDateKey()).slice(0, 10);
  const ampsRaw = String(document.getElementById('hormone-stock-amps')?.value || '').trim();
  const amps = ampsRaw === '' ? null : Number(ampsRaw);
  const note = String(document.getElementById('hormone-stock-note')?.value || '').trim();
  if (recount && ampsRaw === '') {
    focusInvalid(document.getElementById('hormone-stock-amps'), 'ใส่จำนวนที่นับได้');
    return;
  }
  if (ampsRaw !== '' && !Number.isFinite(amps)) {
    focusInvalid(document.getElementById('hormone-stock-amps'), 'จำนวนไม่ถูกต้อง');
    return;
  }
  if (amps == null && !note && !recount) {
    focusInvalid(document.getElementById('hormone-stock-note'), 'ใส่จำนวนหรือโน้ต');
    return;
  }
  const lb = normalizeLogbook(api.getLogbook());
  const next = upsertStockEntry(lb, {
    typeId: stockTypeId,
    dateKey: d,
    amps,
    recount,
    note,
    at: nowMs(),
  });
  const ok = api.persistLogbook(next, { status: recount ? 'นับใหม่แล้ว' : 'เติมสต็อกแล้ว' });
  if (ok === false) return;
  closeToList();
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
  if (mode === 'every' && !(every >= 1)) {
    hint('ใส่จำนวนวัน');
    return;
  }
  if (mode === 'days' && !days.length) {
    hint('เลือกอย่างน้อย 1 วัน');
    return;
  }
  const lb = normalizeLogbook(api.getLogbook());
  const typ = lb.types[phaseTypeId];
  if (!typ || typ.del) return;
  const oral = isOralMed(typ);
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
  const upcoming = nextDoses(t, lb, { count: 1, typeId, todayKey: today });
  const dueDate = upcoming[0]?.date || today;
  if (dueDate !== today) {
    showHormoneChoice({
      message: `วันนี้ไม่ใช่วันกำหนด (${formatThaiDate(dueDate)})`,
      choices: [
        { id: 'today', label: 'วันนี้', primary: true },
        { id: 'due', label: 'วันกำหนด' },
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
  const verb = isOralMed(t) ? 'กิน' : 'ฉีด';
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
