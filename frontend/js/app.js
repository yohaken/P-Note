import { loadNotes, saveNotes, peekLocalNotesVersion, exportNotesBlob, isCloudPending, markCloudPending, isQuotaError } from './local.js?v=406';
import { attachNoteCardInteractions, positionContextMenu, clearUiTextSelection } from './context-menu.js?v=406';
import { initGridSortable, initLongPressTap } from './sortable.js?v=406';
import { CONFIG, STORAGE_KEYS } from './config.js?v=406';
import { hasAnyNotes, hasCloudContent, tryAutoImport, importFromText, mergeNotesByUpdatedAt, localNeedsRemotePush } from './import-data.js?v=406';
import { nowIso, getClockOffsetMs, nowMs as clockNowMs, nowMs } from './clock.js?v=406';
import {
  getAllowedUser,
  handleAuthRedirect,
  startLogin,
  startGoogleLogin,
  signOut,
  watchAuth,
  isPinUnlocked,
  needsCloudRelink,
  isPinCloudFallbackEnabled,
  flushBeforeGoogleSwitch,
  setPendingWritesFlushFn,
  setStopSyncBeforeReloadFn,
  setAuthToastHandler,
  getAuthProvider,
  REJECTED_ACCOUNT_MSG,
} from './auth.js?v=406';
import {
  addTag,
  addNotepad,
  countNotesByTag,
  countNotesByPriority,
  createNote,
  deleteTag,
  deleteNotepad,
  filterNotesByPriority,
  filterNotesByStatus,
  filterNotesByTag,
  filterNotesBySearch,
  getNotepad,
  normalizeNotepads,
  renameNotepad,
  updateNotepadContent,
  TAG_FILTER_UNTAGGED,
  formatDate,
  getTagsForNote,
  markNoteActive,
  markNoteDone,
  moveNoteToTrash,
  NOTE_PRIORITY,
  NOTE_STATUS,
  notePriority,
  normalizeAttachments,
  normalizeChecklist,
  checklistProgress,
  attachmentsForPersist,
  previewText,
  PRIORITY_OPTIONS,
  priorityLabel,
  purgeNote,
  renameTag,
  restoreNoteFromTrash,
  safeTagColor,
  setTagColor,
  setTagIcon,
  sortNotes,
  sortNotesManual,
  applyManualOrder,
  toggleNoteTag,
  updateNote,
  updateNoteInData,
} from './notes.js?v=406';
import {
  addDayFromLast,
  calorieDayFingerprint,
  ageFromBirthDate,
  appendQuickExercise,
  appendQuickExercises,
  applyMuscleDayExercises,
  appendQuickMeal,
  clearDayValues,
  clearDayExercises,
  dayHasExercise,
  ensureDay,
  formatExerciseDisplay,
  formatExercisesForEdit,
  formatMealCell,
  listExercisePoseNames,
  listExerciseHistoryFrequent,
  listMealHistoryFrequent,
  MEAL_PATTERN_HINT,
  parseExerciseList,
  parseQuickExercise,
  parseMealCell,
  parseQuickMeal,
  QUICK_EXERCISE_BATCH,
  computeTotals,
  computeDayMetrics,
  computeWeekSummary as computeCalorieWeekSummary,
  computeHealthSnapshot,
  expandMealsForEdit,
  formatDateDisplay,
  formatDateTableCell,
  formatSigned,
  formatBurnMusDisplay,
  formatDerivedDisplay,
  formatCompactNumber,
  formatCompactSigned,
  formatFullNumber,
  formatTitleNumber,
  mealColumnCount,
  MIN_MEAL_SLOTS,
  CAL_TABLE_INITIAL_MONTHS,
  CAL_TABLE_LOAD_MONTHS,
  sliceRowsByMonthCount,
  monthKeyFromDate,
  normalizeCalorie,
  guardFreqList,
  withLogbook,
  normalizeMeals,
  normalizeTrendDays,
  patchDay,
  pruneFrequentMus,
  renderCalorieMealHeaderHtml,
  renderCalorieRowsHtml,
  renderCalorieTableLoadHintHtml,
  renderCalorieTotalsHtml,
  renderExerciseTableHtml,
  musCellWrapHtml,
  resolveDayBodyFat,
  renderHealthSheetHtml,
  renderHomeDashHtml,
  renderAvgChipsHtml,
  bindCalorieChartScrub,
  resolveNutritionGoals,
  normalizeGoalMode,
  lastKnownBody,
  computeBmi,
  computeLbm,
  homePinLabel,
  normalizeHomePins,
  thaiDayName,
  toDateKey,
  parseDateKey,
  totalsForMonth,
  DEFAULT_TDEE_PROTEIN_FACTOR,
  EXERCISE_BURN_STEPS,
  MAX_EXERCISE_SLOTS,
  exercisePickerCatalog,
  dayExerciseEntries,
  setDayExerciseEntries,
  exerciseEntryKey,
  parseExerciseEntryKey,
  parseExerciseCell,
  lifestyleBurnKind,
  lifestyleBurnSpec,
  lifestyleKcalFromMinutes,
  isLifestyleBurnLabel,
  mealSlotTimeLabel,
} from './calorie.js?v=406';
import {
  MEASURE_FIELDS,
  MEASURE_FIELD_LABELS,
  bodyMeasureInfo,
  formatMeasureAt,
  measureTimeToIso,
} from './measure-time.js?v=406';
import {
  mountEntryDate,
  entryDateRelativeLabel,
  formatEntryDateChip,
} from './entry-date.js?v=406';
import {
  addMuscleCategory,
  addMuscleChild,
  MUSCLE_DATE_COLS,
  muscleDateKeys,
  normalizeMuscleTree,
  oldestMuscleDate,
  removeMuscleNode,
  moveMuscleNode,
  renameMuscleNode,
  renderMuscleLogTableHtml,
  regionRestEquivDays,
  toMuscleLayout,
  regionLabel,
  setRegionName,
  groupLabel,
  setGroupName,
  isCustomGroupId,
  isCustomMuscleId,
  addCustomGroup,
  addCustomMuscle,
  setMuscleNodeEx,
  MUSCLE_EX_MAX,
  nextMark,
  markMoveMuscles,
  muscleDaySummary,
  regionOfLeaf,
  regionLeafId,
  setMoveLogNames,
  movePlanIds,
  addMovePlanId,
  setMovePlanIds,
  muscleTreeNeedsPush,
  setMuscleCellInTree,
  defaultRestScale,
  nextRestTone,
  normalizeRestScale,
  renderRestLegendHtml,
  renderRestScaleEditorHtml,
  setRestScale,
  regionRestMap,
  restStep,
  setRestProfile,
  muscleTreeLabels,
  resolveTreeMove,
  stampMuscleTreeChanges,
  recordMuscleLabelAliases,
  placeMuscleRow,
  canReparentMuscleNode,
  muscleLeafIndex,
  manageRows,
  setRowHidden,
  regionRestMaps,
  shortGroupLabel,
  weekdayShortTh,
  formatMuscleColDate,
  setMuscleSuggestOff,
  muscleSuggestOff,
  MARK_MAIN,
  CELL_NOTE_MAX,
  getCellNote,
  setCellNote,
  SETS_MAX_SETS,
  SETS_MAX_LEN,
  SETS_REPS_MAX,
  SETS_KG_MAX,
  moveSetsRowKey,
  setsKey,
  getExSets,
  setExSets,
  parseSetSpec,
  encodeSetSpec,
  expandSetList,
  formatSetSummary,
  lastSetSpec,
  summarizeSetsList,
  moveLogNames,
  labelKey,
  setMuscleTarget,
  TARGET_MAX,
} from './muscle-tree.js?v=406';
import {
  musclePhotoKeys,
  musclePhotosFor,
  hasMusclePhoto,
  refreshMusclePhotos,
  onMusclePhotosChange,
  compressPhoto,
  uploadMusclePhoto,
  beginLocalMusclePhoto,
  endLocalMusclePhoto,
  deleteMusclePhoto,
  musclePhotoUrl,
} from './muscle-photos.js?v=406';
import {
  ALL_EXERCISES,
  EQUIPMENT_TH,
  BEGINNER_GROUPS,
  beginnerGroupOfRegion,
  defaultRegionRest,
  exercisesForRegion,
  libraryExerciseByName,
  regionById,
  regionRestDays,
  restRemaining,
  renderBodyPairHtml,
  renderBodySvg,
  resolveMoveMuscles,
  BODY_FAT_MODEL_HINT,
  bodyFatHaloCaption,
  bodyFatHaloModel,
  renderBodyPairHaloHtml,
  renderBodyStatsHtml,
  exerciseImages,
  mapRegionsOf,
  exerciseByLinkId,
  exerciseDbRow,
} from './muscle-map.js?v=406';
import { parseExerciseHash } from './exercise-link.js?v=406';
import { zoneInfo } from './muscle-zones.js?v=406';
import { suggestToday, countdownLabel, readinessText } from './muscle-suggest.js?v=406';
import { progressCue } from './muscle-progress.js?v=406';
import { mountHealthTrends } from './trends-403.js?v=406';
import { groupVolumes } from './muscle-volume.js?v=406';
import { sampleListModel, sampleById, sampleMeta } from './muscle-samples.js?v=406';
import { initExercisePicker, openExercisePicker, openExerciseDetail, refreshExercisePicker } from './exercise-picker.js?v=406';
import { mountDrumPicker } from './drum-picker.js?v=406';
import { isInteractionBusy, runWhenIdle } from './interaction-gate.js?v=406';
import { mountQuickAddPad } from './quick-add-pad.js?v=406';
import {
  completeOrAdvanceNote,
  countNotesByRecurrence,
  filterNotesByRecurrence,
  fromDatetimeLocalValue,
  getScheduleStatus,
  scheduleProximity,
  normalizeRecurrence,
  normalizeRecurrenceFilter,
  normalizeRemindBefore,
  normalizeNotifyRepeat,
  remindBeforeLabel,
  notifyRepeatLabel,
  recurrenceLabel,
  monthIntervalFromId,
  buildRecurrenceSelectOptions,
  buildNotifyRepeatSelectOptions,
  buildRecurrenceChipOptions,
  buildRecurrenceFilterOptions,
  normalizeMonthPresets,
  relativeDayLabel,
  shortDate,
  sortNotesBySchedule,
  toDatetimeLocalValue,
  defaultDatetimeLocalValue,
  defaultScheduleIso,
  snoozeNote,
  snoozeNoteTo,
  snoozeScheduledAt,
  SNOOZE_OPTIONS,
  normalizeSnoozeId,
  filterNotesByDueScope,
  normalizeDueScope,
  DUE_SCOPE_OPTIONS,
  buildMonthGrid,
  monthLabel,
  monthNameOnly,
  yearLabel,
  notesOnDate,
  dateKeyFromDate,
} from './schedule.js?v=406';
import { densityToCssUnit, loadSettings, normalizeNotifyPrefs, normalizeGeminiModel, normalizeFilterOrder, normalizeAiProfile, normalizeAiTagRules, normalizeCameraQuality, normalizeCameraFacing, normalizeCameraSaveToDevice, normalizePriorityColors, normalizeDueColors, normalizeCalorieTones, normalizeCalorieTrendDays, calorieToneCssVars, normalizeCardDisplay, DEFAULT_CARD_DISPLAY, DEFAULT_PRIORITY_COLORS, DEFAULT_DUE_COLORS, DEFAULT_CALORIE_TONES, FIXED_UI, saveSettings, settingsForCloud, mergeSettingsFromCloud, thicknessStyleVars, dockScaleToCss, dockOffsetYToLiftPx, touchRecentNotepadId, ACK_NOTE_PAGES, ACK_NOTE_TEXT_MAX, ACK_NOTES_MAX, normalizeAckNotes, ackNotesForPage, normalizeCalorieMealPins, mealPinKey, upsertCalorieMealPin, removeCalorieMealPin, normalizeExerciseFavs, normalizeExerciseMedia, migrateLegacyExerciseFavs, clearLegacyExerciseFavsKey, parseYoutubeVideoId } from './settings.js?v=406';
import {
  APP_ICON_OPTIONS,
  applyAppIcon,
  appIconSrc,
  normalizeAppIconId,
} from './app-icons.js?v=406';
import {
  allIcons,
  bestIconForLabel,
  DEFAULT_PRIORITY_ICONS,
  iconSvg,
  normalizeIconId,
  normalizePriorityIcons,
  suggestIconsForLabel,
} from './icons.js?v=406';
import {
  getFilesStatus,
  uploadFileToCloud,
  getDownloadUrl,
  deleteCloudFile,
} from './files.js?v=406';
import {
  listAccounts,
  spaceForUser,
  store,
} from './account-scope.js?v=406';

/** Lazy modules — loaded on first use to speed first paint. */
let geminiModPromise = null;
let cameraModPromise = null;
let userContextModPromise = null;
function loadGeminiMod() {
  if (!geminiModPromise) geminiModPromise = import('./gemini.js?v=406');
  return geminiModPromise;
}
function loadCameraMod() {
  if (!cameraModPromise) cameraModPromise = import('./camera.js?v=406');
  return cameraModPromise;
}
function loadUserContextMod() {
  if (!userContextModPromise) userContextModPromise = import('./user-context.js?v=406');
  return userContextModPromise;
}


/** Lightweight title cleanup for list paint (avoids loading gemini.js). */
function stripLeadingEmoji(title) {
  let t = String(title || '').trim();
  if (!t) return '';
  try {
    t = t
      .replace(/^(?:\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*\s*)+/u, '')
      .trim();
  } catch {
    /* ignore */
  }
  return t.slice(0, 120);
}

function refreshUserContextLazy(data) {
  return loadUserContextMod()
    .then((m) => m.refreshUserContext(data))
    .catch(() => ({ md: '', tagCount: 0, noteCount: 0 }));
}
import { DEFAULT_BAR_LAYOUT } from './bars.js?v=406';
import {
  fetchRemoteNotes,
  fetchLegacySpaceForMigration,
  getSpaceId,
  getPreviousSpaceId,
  clearPreviousSpaceId,
  pushRemoteNotesMerged,
  watchRemoteNotes,
  anchorClockFromHttpDate,
  SHARED_SPACE_ID,
  ACTIVE_SPACE,
  __probeAnchorClock,
} from './remote.js?v=406';
import { normalizeNotesData } from './notes.js?v=406';
import { SaveManager } from './sync.js?v=406';
import { emptyDeletions } from './deletions.js?v=406';
import { NOTE_APP_VERSION, getAppBuild, formatAppBuildLabel, formatAppBuiltAt } from './version.js?v=406';
import {
  loadPendingWrites,
  savePendingWrites,
  enqueuePendingWrites,
  diffCalorieToPendingOps,
  applyPendingOpsToNotes,
  applyPendingOpsToSettings,
  makeSetExerciseFavOp,
  makeSetExerciseMediaOp,
  isSettingsPendingOp,
  markPendingOpsApplied,
} from './pending-writes.js?v=406';
import {
  diffLogbookToPendingOps,
  healCalorieLogbookFromShadow,
  logbookContentKey,
  logbookHasContent,
  logbookLiveCounts,
  logbookNeedsPush,
  normalizeLogbook,
  upsertDoseEntry,
  upsertLabEntry,
  upsertStockEntry,
  bangkokTimeHM,
} from './logbook.js?v=406';
import {
  nextDoses as nextDosesFn,
  stockStatus as stockStatusFn,
} from './hormone-schedule.js?v=406';
import {
  clearHormoneCalendarLoadingFallback,
  initHormoneView,
  isHormoneFormOpen,
  paintHormoneSheet,
  refreshHormoneDueBadge,
  refreshTodayHormoneChip,
  syncHormoneLocalReminders,
} from './hormone-view.js?v=406';
import {
  calibrateBodyFatMult,
  computeRollingBodyStats,
  normalizeBodyFatEst,
} from './body-stats.js?v=406';

const state = {
  notesData: {
    version: 9,
    updatedAt: '',
    tags: [],
    notes: [],
    workspaces: [],
    notepads: [],
    calorie: null,
    homePins: [],
    homePinsAt: '',
    deletions: emptyDeletions(),
  },
  settings: loadSettings(),
  appMode: function() {
    const m = loadSettings().appMode;
    return (m === 'note' || m === 'calendar' || m === 'calorie') ? m : 'work';
  }(),
  /** True after first successful Firestore snapshot this session — gates full-doc cloud push. */
  cloudHydrated: false,
  /** True after local paint + PIN unlock path — local edits allowed before cloud hydrate. */
  syncReady: false,
  /** True while first snapshot or pending-op flush is in flight. */
  syncBusy: false,
  /**
   * False right after adopting the first cloud snapshot. Heal/full-doc push
   * must not run until a real local user edit (normalize rewrite ≠ edit).
   */
  localEditSinceAdopt: false,
  /** Calendar view state (Apple-style: vertical months + year zoom) */
  calendarMonth: new Date().getMonth(),
  calendarYear: new Date().getFullYear(),
  calendarSelectedDate: null,
  /** 'month' | 'year' */
  calendarZoom: 'month',
  calendarScrollRange: null,
  /** Calorie sub-pane: 'log' | 'muscle' | 'health' | 'hormone' */
  caloriePane: 'log',
  /** Health trend chart window (days) — restored from settings (e.g. 90 = 3 เดือน); shared with home dash */
  calorieTrendDays: normalizeCalorieTrendDays(loadSettings().calorieTrendDays, 7),
  /** Home-dash range chip panel open */
  homeDashRangeOpen: false,
  /** Health/today rolling-avg chips: show all 6 windows when true. */
  bodyAvgExpanded: false,
  /** Active month key (YYYY-MM) for calorie summary strip */
  calorieActiveMonth: null,
  /** How many calendar months of table rows are rendered (lazy-load older on scroll). */
  calorieTableMonthsLoaded: CAL_TABLE_INITIAL_MONTHS,
  activeNotepadId: null,
  /** Draft sheet blocks while editing a notepad (insertable Excel-like modules). */
  editorSheets: [],
  sheetFocus: null, // { sheetId, key }
  activeNoteId: null,
  tagFilterId: null,
  priorityFilter: null,
  recurrenceFilter: null,
  dueScope: null,
  searchQuery: '',
  listGroup: NOTE_STATUS.ACTIVE,
  sortMode: 'updated',
  view: 'list',
  spaceId: null,
  online: false,
  authUser: null,
  syncBaseUpdatedAt: null,
  contextNoteId: null,
  draftNoteId: null,
  tagReorderMode: false,
  selectionMode: false,
  selectedIds: new Set(),
};

const saveManager = new SaveManager();
let statusTimer = null;

const els = {
  boardTopbar: document.getElementById('board-topbar'),
  listView: document.getElementById('list-view'),
  editorView: document.getElementById('editor-view'),
  notesList: document.getElementById('notes-list'),
  emptyState: document.getElementById('empty-state'),
  emptyStateText: document.getElementById('empty-state-text'),
  emptyAddBlankBtn: document.getElementById('empty-add-blank-btn'),
  emptyAddAiBtn: document.getElementById('empty-add-ai-btn'),
  searchToggleBtn: document.getElementById('search-toggle-btn'),
  noteSearchRow: document.getElementById('note-search-row'),
  noteSearchInput: document.getElementById('note-search-input'),
  noteSearchClear: document.getElementById('note-search-clear'),
  addBlankBtn: null,
  undoFabBtn: document.getElementById('undo-fab-btn'),
  actionToast: document.getElementById('action-toast'),
  actionToastMsg: document.getElementById('action-toast-msg'),
  actionToastUndo: document.getElementById('action-toast-undo'),
  snoozePickOverlay: document.getElementById('snooze-pick-overlay'),
  snoozePickInput: document.getElementById('snooze-pick-input'),
  snoozePickCancel: document.getElementById('snooze-pick-cancel'),
  snoozePickOk: document.getElementById('snooze-pick-ok'),
  filterDueBtn: document.getElementById('filter-due-btn'),
  filterDueMenu: document.getElementById('filter-due-menu'),
  addNoteBtn: document.getElementById('add-note-btn'),
  aiNoteModal: document.getElementById('ai-note-modal'),
  aiNoteSource: document.getElementById('ai-note-source'),
  aiNotePasteDraftBtn: document.getElementById('ai-note-paste-draft-btn'),
  aiNoteDraftTitle: document.getElementById('ai-note-draft-title'),
  aiNoteDraftSummary: document.getElementById('ai-note-draft-summary'),
  aiNoteDraftSchedule: document.getElementById('ai-note-draft-schedule'),
  aiNoteDraftPriority: document.getElementById('ai-note-draft-priority'),
  aiNoteDraftRecurrence: document.getElementById('ai-note-draft-recurrence'),
  aiNoteDraftRemind: document.getElementById('ai-note-draft-remind'),
  aiNoteDraftNotifyRepeat: document.getElementById('ai-note-draft-notify-repeat'),
  aiNoteNotifyRow: document.getElementById('ai-note-notify-row'),
  aiNoteTagChips: document.getElementById('ai-note-tag-chips'),
  aiNoteCameraBtn: document.getElementById('ai-note-camera-btn'),
  aiNoteCamera: document.getElementById('ai-note-camera'),
  aiNoteFileBtn: document.getElementById('ai-note-file-btn'),
  aiNoteFile: document.getElementById('ai-note-file'),
  aiNoteAttachList: document.getElementById('ai-note-attach-list'),
  aiNoteDocs: document.getElementById('ai-note-docs'),
  noteAttachments: document.getElementById('note-attachments'),
  attachViewer: document.getElementById('attach-viewer'),
  attachViewerBackdrop: document.getElementById('attach-viewer-backdrop'),
  attachViewerBody: document.getElementById('attach-viewer-body'),
  attachViewerTitle: document.getElementById('attach-viewer-title'),
  attachViewerSub: document.getElementById('attach-viewer-sub'),
  attachViewerClose: document.getElementById('attach-viewer-close'),
  attachViewerPrev: document.getElementById('attach-viewer-prev'),
  attachViewerNext: document.getElementById('attach-viewer-next'),
  attachViewerDownload: document.getElementById('attach-viewer-download'),
  inAppCamera: document.getElementById('in-app-camera'),
  inAppCameraVideo: document.getElementById('in-app-camera-video'),
  inAppCameraStatus: document.getElementById('in-app-camera-status'),
  inAppCameraClose: document.getElementById('in-app-camera-close'),
  inAppCameraSettings: document.getElementById('in-app-camera-settings'),
  inAppCameraFlip: document.getElementById('in-app-camera-flip'),
  inAppCameraShutter: document.getElementById('in-app-camera-shutter'),
  boxColorsSettingsRow: document.getElementById('box-colors-settings-row'),
  priorityColorGrid: document.getElementById('priority-color-grid'),
  dueColorGrid: document.getElementById('due-color-grid'),
  resetBoxColorsBtn: document.getElementById('reset-box-colors-btn'),
  gotoTagColorsBtn: document.getElementById('goto-tag-colors-btn'),
  aiNoteStatus: null,
  aiNoteCancelBtn: document.getElementById('ai-note-cancel-btn'),
  aiNoteDeleteBtn: document.getElementById('ai-note-delete-btn'),
  aiNoteSummarizeBtn: document.getElementById('ai-note-summarize-btn'),
  aiNoteConfirmBtn: document.getElementById('ai-note-confirm-btn'),
  settingsBtn: document.getElementById('settings-btn'),
  manageTagsBtn: document.getElementById('manage-tags-btn'),
  openDrawerBtn: document.getElementById('group-nav-btn'),
  drawer: document.getElementById('group-drawer'),
  drawerBackdrop: document.getElementById('drawer-backdrop'),
  appVersion: document.getElementById('app-version'),
  appTitle: document.getElementById('app-title'),
  appBuilt: document.getElementById('app-built'),
  tagFilterBar: null,
  priorityFilterBar: null,
  recurrenceFilterBar: null,
  editorPriority: document.getElementById('editor-priority'),
  sortBar: null,
  barsTop: null,
  barsBottom: null,
  filterDock: document.getElementById('filter-dock'),
  filterDockFilters: document.querySelector('.filter-dock-cluster'),
  filterDockFiltersWrap: document.getElementById('filter-dock-filters'),
  dockModeWork: document.getElementById('dock-mode-work'),
  dockModeNote: document.getElementById('dock-mode-note'),
  dockModeCalendar: document.getElementById('dock-mode-calendar'),
  notepadQuickBar: document.getElementById('notepad-quick-bar'),
  notepadQuickScroll: document.getElementById('notepad-quick-scroll'),
  floatTagRail: document.getElementById('float-tag-rail'),
  floatTagIcons: document.getElementById('float-tag-icons'),
  aiNoteFocusTitleBtn: document.getElementById('ai-note-focus-title-btn'),
  filterSortBtn: document.getElementById('filter-sort-btn'),
  filterSortMenu: document.getElementById('filter-sort-menu'),
  filterPriorityBtn: document.getElementById('filter-priority-btn'),
  filterPriorityMenu: document.getElementById('filter-priority-menu'),
  filterRecurrenceBtn: document.getElementById('filter-recurrence-btn'),
  filterRecurrenceMenu: document.getElementById('filter-recurrence-menu'),
  filterTagBtn: document.getElementById('filter-tag-btn'),
  filterTagMenu: document.getElementById('filter-tag-menu'),
  filterDdBackdrop: document.getElementById('filter-dd-backdrop'),
  selectionDock: document.getElementById('selection-dock'),
  selectionCancelBtn: document.getElementById('selection-cancel-btn'),
  selectionCountLabel: document.getElementById('selection-count-label'),
  selectionDockActions: document.getElementById('selection-dock-actions'),
  dockAiBtn: null,
  dockScaleSlider: document.getElementById('dock-scale-slider'),
  dockScalePreview: document.getElementById('dock-scale-preview'),
  dockOffsetYSlider: document.getElementById('dock-offset-y-slider'),
  aiNoteScheduleBtn: document.getElementById('ai-note-schedule-btn'),
  aiNoteScheduleValue: document.getElementById('ai-note-schedule-value'),
  aiNoteScheduleClear: document.getElementById('ai-note-schedule-clear'),
  bottomNav: null,
  healthModeBtn: null,
  groupNavBtn: document.getElementById('group-nav-btn'),
  sortWrap: null,
  tagWrap: null,
  priorityWrap: null,
  recurrenceWrap: null,
  resetBarsBtn: document.getElementById('reset-bars-btn'),
  sortUpdatedBtn: null,
  sortScheduleBtn: null,
  sortManualBtn: null,
  groupActiveBtn: document.getElementById('group-active-btn'),
  groupDoneBtn: document.getElementById('group-done-btn'),
  groupTrashBtn: document.getElementById('group-trash-btn'),
  backBtn: document.getElementById('back-btn'),
  deleteBtn: document.getElementById('delete-btn'),
  noteTitle: document.getElementById('note-title'),
  noteContent: document.getElementById('note-content'),
  noteTextBar: document.getElementById('note-text-bar'),
  noteTextSmaller: document.getElementById('note-text-smaller'),
  noteTextLarger: document.getElementById('note-text-larger'),
  noteTextCode: document.getElementById('note-text-code'),
  noteTextTab2: document.getElementById('note-text-tab-2'),
  noteTextTab4: document.getElementById('note-text-tab-4'),
  notepadSheetBlocks: document.getElementById('notepad-sheet-blocks'),
  notepadAddSheetBtn: document.getElementById('notepad-add-sheet-btn'),
  notepadSheetHint: document.getElementById('notepad-sheet-hint'),
  noteSchedule: document.getElementById('note-schedule'),
  noteRemindBefore: document.getElementById('note-remind-before'),
  noteNotifyRepeat: document.getElementById('note-notify-repeat'),
  noteNotifyPreview: document.getElementById('note-notify-preview'),
  noteNotifyDetails: document.getElementById('note-notify-details'),
  editorRecurrence: document.getElementById('editor-recurrence'),
  clearScheduleBtn: document.getElementById('clear-schedule-btn'),
  editorTags: document.getElementById('editor-tags'),
  editorSaveDot: document.getElementById('editor-save-dot'),
  syncStatusBtn: document.getElementById('sync-status-btn'),
  syncStatusTip: document.getElementById('sync-status-tip'),
  editorSyncStatusBtn: null,
  editorSyncStatusTip: null,
  modeSwitchBtn: document.getElementById('mode-switch-btn'),
  modeSwitchName: document.getElementById('mode-switch-name'),
  modeMenuOverlay: document.getElementById('modeMenuOverlay'),
  modeMenuWork: document.getElementById('mode-menu-work'),
  modeMenuNote: document.getElementById('mode-menu-note'),
  modeMenuCalendar: document.getElementById('mode-menu-calendar'),
  notepadMenuSection: document.getElementById('notepad-menu-section'),
  notepadMenuList: document.getElementById('notepad-menu-list'),
  notepadAddBtn: document.getElementById('notepad-add-btn'),
  listPreviewTitleBtn: document.getElementById('list-preview-title-btn'),
  listPreviewContentBtn: document.getElementById('list-preview-content-btn'),
  tagModal: null,
  iconPickerOverlay: document.getElementById('icon-picker-overlay'),
  iconPickerBackdrop: document.getElementById('icon-picker-backdrop'),
  iconPickerTitle: document.getElementById('icon-picker-title'),
  iconPickerHint: document.getElementById('icon-picker-hint'),
  iconPickerSuggest: document.getElementById('icon-picker-suggest'),
  iconPickerAll: document.getElementById('icon-picker-all'),
  iconPickerCloseBtn: document.getElementById('icon-picker-close-btn'),
  closeTagModalBtn: null,
  settingsOverlay: document.getElementById('settings-overlay'),
  settingsBackdrop: document.getElementById('settings-backdrop'),
  cardDensitySlider: document.getElementById('card-density-slider'),
  themeDarkBtn: document.getElementById('theme-dark-btn'),
  themeLightBtn: document.getElementById('theme-light-btn'),
  filterOrderList: document.getElementById('filter-order-list'),
  thicknessSort: document.getElementById('thickness-sort'),
  thicknessTag: document.getElementById('thickness-tag'),
  thicknessPriority: document.getElementById('thickness-priority'),
  thicknessRecurrence: document.getElementById('thickness-recurrence'),
  dbSyncHint: document.getElementById('db-sync-hint'),
  authAccountHint: document.getElementById('auth-account-hint'),
  signOutBtn: document.getElementById('sign-out-btn'),
  addAccountBtn: document.getElementById('add-account-btn'),
  acctCurrent: document.getElementById('acct-current'),
  acctCurrentAvatar: document.getElementById('acct-current-avatar'),
  acctCurrentEmail: document.getElementById('acct-current-email'),
  acctCurrentSub: document.getElementById('acct-current-sub'),
  acctOtherBlock: document.getElementById('acct-other-block'),
  acctOtherList: document.getElementById('acct-other-list'),
  accountSettingsGroup: document.getElementById('account-settings-group'),
  authAccountList: document.getElementById('auth-account-list'),
  authFoot: document.getElementById('auth-foot'),
  firstRunCard: document.getElementById('first-run-card'),
  firstRunAvatar: document.getElementById('first-run-avatar'),
  firstRunEmail: document.getElementById('first-run-email'),
  firstRunAddBtn: document.getElementById('first-run-add-btn'),
  firstRunSwitchBtn: document.getElementById('first-run-switch-btn'),
  exportNotesBtn: document.getElementById('export-notes-btn'),
  importNotesBtn: document.getElementById('import-notes-btn'),
  importNotesFile: document.getElementById('import-notes-file'),
  importNotesText: document.getElementById('import-notes-text'),
  importNotesPasteBtn: document.getElementById('import-notes-paste-btn'),
  importMergeSeg: document.getElementById('import-merge-seg'),
  aiChecklistList: document.getElementById('ai-checklist-list'),
  aiChecklistAdd: document.getElementById('ai-checklist-add'),
  closeSettingsBtn: document.getElementById('close-settings-btn'),
  noteContextOverlay: document.getElementById('note-context-overlay'),
  noteContextMenu: document.getElementById('note-context-menu'),
  noteConfirmOverlay: document.getElementById('note-confirm-overlay'),
  ackNoteOverlay: document.getElementById('ack-note-overlay'),
  ackNoteTitle: document.getElementById('ack-note-title'),
  ackNoteBody: document.getElementById('ack-note-body'),
  ackNoteCount: document.getElementById('ack-note-count'),
  ackNoteOk: document.getElementById('ack-note-ok'),
  ackNotesList: document.getElementById('ack-notes-list'),
  ackNotesAdd: document.getElementById('ack-notes-add'),
  noteConfirmBody: document.getElementById('note-confirm-body'),
  noteConfirmCancel: document.getElementById('note-confirm-cancel'),
  noteConfirmOk: document.getElementById('note-confirm-ok'),
  loadingOverlay: document.getElementById('loading-overlay'),
  authOverlay: document.getElementById('auth-overlay'),
  googleLoginBtn: document.getElementById('google-login-btn'),
  pinFallbackBtn: document.getElementById('pin-fallback-btn'),
  authPinBlock: document.getElementById('auth-pin-block'),
  pinLoginBtn: document.getElementById('pin-login-btn'),
  authPinInput: document.getElementById('auth-pin-input'),
  authError: document.getElementById('auth-error'),
  authTitle: document.getElementById('auth-title'),
  authCopy: document.getElementById('auth-copy'),
  authNudge: document.getElementById('auth-nudge'),
  cloudRelinkChip: document.getElementById('cloud-relink-chip'),
  syncGateOverlay: document.getElementById('sync-gate-overlay'),
  syncGateTitle: document.getElementById('sync-gate-title'),
  syncGateSub: document.getElementById('sync-gate-sub'),
  syncSavedOverlay: document.getElementById('sync-saved-overlay'),
  syncSavedMsg: document.getElementById('sync-saved-msg'),
  /* Calendar view */
  calendarView: document.getElementById('calendar-view'),
  calYearBack: document.getElementById('cal-year-back'),
  calYearLabel: document.getElementById('cal-year-label'),
  calMonthTitle: document.getElementById('cal-month-title'),
  calWeekdays: document.getElementById('cal-weekdays'),
  calScroll: document.getElementById('cal-scroll'),
  calYearView: document.getElementById('cal-year-view'),
  calNotes: document.getElementById('cal-notes'),
  calTodayBtn: document.getElementById('cal-today-btn'),
  calZoomOut: document.getElementById('cal-zoom-out'),
  calZoomIn: document.getElementById('cal-zoom-in'),
  /* Calorie spreadsheet */
  calorieView: document.getElementById('calorie-view'),
  calorieTotals: document.getElementById('calorie-totals'),
  calorieTbody: document.getElementById('calorie-tbody'),
  calorieEmpty: document.getElementById('calorie-empty'),
  calorieScroll: document.getElementById('calorie-scroll'),
  calorieAddDayBtn: null,
  calorieProteinFactor: document.getElementById('calorie-protein-factor'),
  calorieHeight: document.getElementById('calorie-height'),
  calorieBirthdate: document.getElementById('calorie-birthdate'),
  calorieAgeDisplay: document.getElementById('calorie-age-display'),
  calorieSex: document.getElementById('calorie-sex'),
  calorieGoalWaist: document.getElementById('calorie-goal-waist'),
  calorieGoalWeight: document.getElementById('calorie-goal-weight'),
  calorieGoalMode: document.getElementById('calorie-goal-mode'),
  calorieBodyFat: document.getElementById('calorie-body-fat'),
  calorieActivity: document.getElementById('calorie-activity'),
  calorieTdeeBias: document.getElementById('calorie-tdee-bias'),
  calorieTdeeProtein: document.getElementById('calorie-tdee-protein'),
  calorieTdeePreview: document.getElementById('calorie-tdee-preview'),
  calorieFixedKcal: document.getElementById('calorie-fixed-kcal'),
  calorieFixedProt: document.getElementById('calorie-fixed-prot'),
  calorieFixedCarb: document.getElementById('calorie-fixed-carb'),
  calorieFixedFat: document.getElementById('calorie-fixed-fat'),
  goalModeTdeeFields: document.getElementById('goal-mode-tdee-fields'),
  goalModeFixedFields: document.getElementById('goal-mode-fixed-fields'),
  calorieProteinFactorRow: document.getElementById('calorie-protein-factor-row'),
  calorieToneEat: document.getElementById('calorie-tone-eat'),
  calorieToneBurn: document.getElementById('calorie-tone-burn'),
  calorieToneEmpty: document.getElementById('calorie-tone-empty'),
  calorieToneLine: document.getElementById('calorie-tone-line'),
  calorieToneReset: document.getElementById('calorie-tone-reset'),
  calorieThead: document.getElementById('calorie-thead'),
  calorieQuickFreq: document.getElementById('calorie-quick-freq'),
  calorieDash: document.getElementById('calorie-dash'),
  calorieHealthSheet: document.getElementById('calorie-health-sheet'),
  calorieHormoneSheet: document.getElementById('calorie-hormone-sheet'),
  calorieMuscleSheet: document.getElementById('calorie-muscle-sheet'),
  muscleScroll: document.getElementById('muscle-scroll'),
  musclePlanToday: document.getElementById('muscle-plan-today'),
  muscleAddChild: document.getElementById('muscle-add-child'),
  muscleExpandAllBtn: document.getElementById('muscle-expand-all'),
  muscleMoveUp: document.getElementById('muscle-move-up'),
  muscleMoveDown: document.getElementById('muscle-move-down'),
  muscleAddExercise: document.getElementById('muscle-add-exercise'),
  muscleLoadOlder: document.getElementById('muscle-load-older'),
  muscleRange: document.getElementById('muscle-range'),
  muscleSettingsList: document.getElementById('muscle-settings-list'),
  muscleManageBtn: document.getElementById('muscle-manage-btn'),
  muscleManageOverlay: document.getElementById('muscle-manage-overlay'),
  muscleManageBackdrop: document.getElementById('muscle-manage-backdrop'),
  muscleManageClose: document.getElementById('muscle-manage-close'),
  muscleRestBtn: document.getElementById('muscle-rest-btn'),
  muscleRestOverlay: document.getElementById('muscle-rest-overlay'),
  muscleRestBackdrop: document.getElementById('muscle-rest-backdrop'),
  muscleRestClose: document.getElementById('muscle-rest-close'),
  muscleRestList: document.getElementById('muscle-rest-list'),
  muscleRestReset: document.getElementById('muscle-rest-reset'),
  muscleRestLegend: document.getElementById('muscle-rest-legend'),
  muscleSuggest: document.getElementById('muscle-suggest'),
  muscleSuggestOverlay: document.getElementById('muscle-suggest-overlay'),
  muscleSuggestBody: document.getElementById('muscle-suggest-body'),
  muscleSuggestPlan: document.getElementById('muscle-suggest-plan'),
  muscleSuggestDismiss: document.getElementById('muscle-suggest-dismiss'),
  muscleSuggestSwitch: document.getElementById('muscle-suggest-switch'),
  muscleMapTile: document.getElementById('muscle-map-tile'),
  muscleMapOverlay: document.getElementById('muscle-map-overlay'),
  muscleWeekTile: document.getElementById('muscle-week-tile'),
  muscleWeekOverlay: document.getElementById('muscle-week-overlay'),
  muscleWeekBody: document.getElementById('muscle-week-body'),
  muscleWeekSub: document.getElementById('muscle-week-sub'),
  muscleWeekKpi: document.getElementById('muscle-week-kpi'),
  muscleWeekTabs: document.getElementById('muscle-week-tabs'),
  musclePageLegend: document.getElementById('muscle-page-legend'),
  muscleLegendEdit: document.getElementById('muscle-legend-edit'),
  muscleBodyCard: document.getElementById('muscle-body-card'),
  muscleBodyMap: document.getElementById('muscle-body-map'),
  muscleBodyStats: document.getElementById('muscle-body-stats'),
  muscleBodyFatNote: document.getElementById('muscle-body-fat-note'),
  muscleBodyFatToggle: document.getElementById('muscle-body-fat-toggle'),
  muscleRegionOverlay: document.getElementById('muscle-region-overlay'),
  mphotoOverlay: document.getElementById('mphoto-overlay'),
  mphotoBody: document.getElementById('mphoto-body'),
  mphotoTitle: document.getElementById('mphoto-title'),
  muscleSetsOverlay: document.getElementById('muscle-sets-overlay'),
  muscleSetsBody: document.getElementById('muscle-sets-body'),
  muscleSetsTitle: document.getElementById('muscle-sets-title'),
  muscleSetsClose: document.getElementById('muscle-sets-close'),
  muscleSetsBackdrop: document.getElementById('muscle-sets-backdrop'),
  muscleRegionTitle: document.getElementById('muscle-region-title'),
  muscleRegionBody: document.getElementById('muscle-region-body'),
  cqExMap: document.getElementById('cq-ex-map'),
  dockCalorieLogBtn: document.getElementById('dock-calorie-log-btn'),
  dockCalorieMuscleBtn: document.getElementById('dock-calorie-muscle-btn'),
  dockCalorieHealthBtn: document.getElementById('dock-calorie-health-btn'),
  dockCalorieHormoneBtn: document.getElementById('dock-calorie-hormone-btn'),
  calorieTodayCard: document.getElementById('calorie-today-card'),
  calorieTodayTitle: document.getElementById('calorie-today-title'),
  calorieTodaySub: document.getElementById('calorie-today-sub'),
  calorieTodayBase: document.getElementById('calorie-today-base'),
  calorieTodayBmi: document.getElementById('calorie-today-bmi'),
  calorieTodayRemain: document.getElementById('calorie-today-remain'),
  calorieTodayRemainKcal: document.getElementById('calorie-today-remain-kcal'),
  calorieTodayRemainProt: document.getElementById('calorie-today-remain-prot'),
  calorieTodayKcalStatus: document.getElementById('calorie-today-kcal-status'),
  calorieTodayProtStatus: document.getElementById('calorie-today-prot-status'),
  calorieTodayKcalBar: document.getElementById('calorie-today-kcal-bar'),
  calorieTodayKcalBarFill: document.getElementById('calorie-today-kcal-bar-fill'),
  calorieTodayProtBar: document.getElementById('calorie-today-prot-bar'),
  calorieTodayProtBarFill: document.getElementById('calorie-today-prot-bar-fill'),
  calorieTodayChips: document.getElementById('calorie-today-chips'),
  calorieTodayBal: document.getElementById('calorie-today-bal'),
  calorieTodayBalValue: document.getElementById('calorie-today-bal-value'),
  calorieTodayBalMeta: document.getElementById('calorie-today-bal-meta'),
  calorieTodayKgValue: document.getElementById('calorie-today-kg-value'),
  calorieTodayProt: document.getElementById('calorie-today-prot'),
  calorieTodayProtValue: document.getElementById('calorie-today-prot-value'),
  calorieTodayProtMeta: document.getElementById('calorie-today-prot-meta'),
  calorieTodayWeight: document.getElementById('calorie-today-weight'),
  calorieTodayWaist: document.getElementById('calorie-today-waist'),
  calorieTodayFat: document.getElementById('calorie-today-fat'),
  calorieTodayFatLatest: document.getElementById('calorie-today-fat-latest'),
  calorieTodayNeck: document.getElementById('calorie-today-neck'),
  calorieTodayWeightAt: document.getElementById('calorie-today-weight-at'),
  calorieTodayWaistAt: document.getElementById('calorie-today-waist-at'),
  calorieTodayFatAt: document.getElementById('calorie-today-fat-at'),
  calorieTodayNeckAt: document.getElementById('calorie-today-neck-at'),
  measureTimeOverlay: document.getElementById('measure-time-overlay'),
  measureTimeBackdrop: document.getElementById('measure-time-backdrop'),
  measureTimeTitle: document.getElementById('measure-time-title'),
  measureTimeDate: document.getElementById('measure-time-date'),
  measureTimeCarry: document.getElementById('measure-time-carry'),
  measureTimeInput: document.getElementById('measure-time-input'),
  measureTimeHint: document.getElementById('measure-time-hint'),
  measureTimeNow: document.getElementById('measure-time-now'),
  measureTimeCancel: document.getElementById('measure-time-cancel'),
  measureTimeSave: document.getElementById('measure-time-save'),
  bodyEntryOverlay: document.getElementById('body-entry-overlay'),
  bodyEntryBackdrop: document.getElementById('body-entry-backdrop'),
  bodyEntryTitle: document.getElementById('body-entry-title'),
  bodyEntryDate: document.getElementById('body-entry-date'),
  bodyEntryClose: document.getElementById('body-entry-close'),
  bodyEntryCarry: document.getElementById('body-entry-carry'),
  bodyEntryCarryMeta: document.getElementById('body-entry-carry-meta'),
  bodyEntryReuse: document.getElementById('body-entry-reuse'),
  bodyEntryValue: document.getElementById('body-entry-value'),
  bodyEntryUnit: document.getElementById('body-entry-unit'),
  bodyEntryDelta: document.getElementById('body-entry-delta'),
  bodyEntryDec: document.getElementById('body-entry-dec'),
  bodyEntryInc: document.getElementById('body-entry-inc'),
  bodyEntryTime: document.getElementById('body-entry-time'),
  bodyEntryAutoPill: document.getElementById('body-entry-auto-pill'),
  bodyEntryHint: document.getElementById('body-entry-hint'),
  bodyEntryDateHost: document.getElementById('body-entry-date-host'),
  bodyEntrySave: document.getElementById('body-entry-save'),
  calorieTodayAvgs: document.getElementById('calorie-today-avgs'),
  calorieTodayMus: document.getElementById('calorie-today-mus'),
  calorieTodayBurn: document.getElementById('calorie-today-burn'),
  calorieTodayPose: document.getElementById('calorie-today-pose'),
  calorieTodayLife: document.getElementById('calorie-today-life'),
  ctcLifeSex: document.getElementById('ctc-life-sex'),
  ctcLifeMore: document.getElementById('ctc-life-more'),
  ctcLifeBadge: document.getElementById('ctc-life-badge'),
  ctcLifePicker: document.getElementById('ctc-life-picker'),
  ctcLifeMin: document.getElementById('ctc-life-min'),
  ctcLifeKcal: document.getElementById('ctc-life-kcal'),
  ctcLifeAdd: document.getElementById('ctc-life-add'),
  calorieTodayMeals: document.getElementById('calorie-today-meals'),
  calorieTodaySummary: document.getElementById('calorie-today-summary'),
  exportMonthCsvBtn: document.getElementById('export-month-csv-btn'),
  calorieFabs: document.getElementById('dock-context-calorie'),
  calorieFabMeal: document.getElementById('calorie-fab-meal'),
  calorieFabMus: document.getElementById('calorie-fab-mus'),
  dockContextRail: document.getElementById('dock-context-rail'),
  calorieQuickOverlay: document.getElementById('calorie-quick-overlay'),
  calorieQuickBackdrop: document.getElementById('calorie-quick-backdrop'),
  calorieQuickTitle: document.getElementById('calorie-quick-title'),
  calorieQuickHint: document.getElementById('calorie-quick-hint'),
  calorieQuickInput: document.getElementById('calorie-quick-input'),
  calorieQuickLabel: document.getElementById('calorie-quick-label'),
  calorieQuickPins: document.getElementById('calorie-quick-pins'),
  cqMealLabelRow: document.getElementById('cq-meal-label-row'),
  cqMealPinLabel: document.getElementById('cq-meal-pin-label'),
  calorieMealDrums: document.getElementById('calorie-meal-drums'),
  cqEntryMode: document.getElementById('cq-entry-mode'),
  calorieMealPads: document.getElementById('calorie-meal-pads'),
  cqPadKcal: document.getElementById('cq-pad-kcal'),
  cqPadProt: document.getElementById('cq-pad-prot'),
  cqDrumKcal: document.getElementById('cq-drum-kcal'),
  cqDrumProt: document.getElementById('cq-drum-prot'),
  cqDrumReadout: document.getElementById('cq-drum-readout'),
  cqDrumReadoutVal: document.getElementById('cq-drum-readout-val'),
  cqMealBar: document.getElementById('cq-meal-bar'),
  cqMealBarText: document.getElementById('cq-meal-bar-text'),
  cqMealAdd: document.getElementById('cq-meal-add'),
  cqMealList: document.getElementById('cq-meal-list'),
  calorieExDrums: document.getElementById('calorie-ex-drums'),
  cqDrumGroup: document.getElementById('cq-drum-group'),
  cqDrumMove: document.getElementById('cq-drum-move'),
  cqDrumBurn: document.getElementById('cq-drum-burn'),
  cqExBar: document.getElementById('cq-ex-bar'),
  cqExReadout: document.getElementById('cq-ex-readout'),
  cqExAdd: document.getElementById('cq-ex-add'),
  cqExList: document.getElementById('cq-ex-list'),
  cqLifestyle: document.getElementById('cq-lifestyle'),
  cqLifeSex: document.getElementById('cq-life-sex'),
  cqLifeOral: document.getElementById('cq-life-oral'),
  cqLifeMin: document.getElementById('cq-life-min'),
  cqLifeKcal: document.getElementById('cq-life-kcal'),
  cqLifeApply: document.getElementById('cq-life-apply'),
  calorieQuickClear: document.getElementById('calorie-quick-clear'),
  calorieQuickDelete: document.getElementById('calorie-quick-delete'),
  calorieQuickCancel: document.getElementById('calorie-quick-cancel'),
  calorieQuickOk: document.getElementById('calorie-quick-ok'),
  calorieEntryDateHost: document.getElementById('calorie-entry-date-host'),
  dockModeCalorie: document.getElementById('dock-mode-calorie'),
  modeMenuCalorie: document.getElementById('mode-menu-calorie'),
};

function boardHomeView() {
  return 'calorie';
}

function showView(_view) {
  // Calorie-only app — always the calorie sheet.
  const next = 'calorie';
  state.view = next;

  const onList = next === 'list';
  const onCal = next === 'calendar';
  const onCalorie = next === 'calorie';
  const onEditor = next === 'editor';

  if (els.boardTopbar) els.boardTopbar.hidden = !(onList || onCal || onCalorie);
  if (els.listView) els.listView.hidden = !onList;
  if (els.editorView) els.editorView.hidden = !onEditor;
  if (els.calendarView) els.calendarView.hidden = !onCal;
  if (els.calorieView) els.calorieView.hidden = !onCalorie;
  if (els.notesList) els.notesList.hidden = false;
  if (onCal) renderCalendar();
  if (onCalorie) renderCalorieSheet();
  updateFilterDockVisibility();
  updateUndoFab();
  if (next !== 'editor') hideEditorSaveDot();
}

function setLoading(visible, message = 'กำลังโหลด...') {
  if (!els.loadingOverlay) return;
  els.loadingOverlay.hidden = !visible;
  const msg = els.loadingOverlay.querySelector('p');
  if (msg) msg.textContent = message;
}

function emailInitial(email) {
  const ch = String(email || '').trim().charAt(0).toUpperCase();
  return /[A-Z0-9]/.test(ch) ? ch : '?';
}

function formatAccountSub(account, { current = false } = {}) {
  if (current) {
    if (account?.role === 'owner' || account?.spaceId === SHARED_SPACE_ID) {
      return getAuthProvider() === 'pin' ? 'PIN (ชั่วคราว) · พื้นที่หลัก' : 'พื้นที่หลัก · Google';
    }
    return 'พื้นที่ส่วนตัว · Google';
  }
  if (account?.spaceId === SHARED_SPACE_ID) return 'ใช้ล่าสุด · พื้นที่หลัก';
  const last = String(account?.lastAt || '');
  if (!last) return 'พื้นที่ส่วนตัว';
  try {
    const d = new Date(last);
    if (!Number.isFinite(d.getTime())) return 'พื้นที่ส่วนตัว';
    return `ใช้ล่าสุด ${d.getDate()} ${['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'][d.getMonth()]}`;
  } catch {
    return 'พื้นที่ส่วนตัว';
  }
}

function renderGateAccountList() {
  const listEl = els.authAccountList;
  if (!listEl) return;
  const accounts = listAccounts();
  listEl.innerHTML = '';
  if (!accounts.length) {
    listEl.hidden = true;
    return;
  }
  listEl.hidden = false;
  accounts.forEach((acct, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `auth-acct-btn${idx === 0 ? ' is-last' : ''}`;
    btn.dataset.email = acct.email;
    btn.dataset.uid = acct.uid;
    btn.setAttribute('aria-label', acct.email);
    btn.innerHTML = `<span class="acct-avatar${idx ? ' alt' : ''}">${emailInitial(acct.email)}</span>`
      + `<span class="acct-who"><span class="acct-email" title="${acct.email}">${acct.email}</span>`
      + `<span class="acct-sub">${formatAccountSub(acct)}</span></span>`
      + '<span class="acct-chev" aria-hidden="true">›</span>';
    btn.addEventListener('click', () => {
      handleGoogleLoginClick({ loginHint: acct.email });
    });
    listEl.appendChild(btn);
  });
}

function applyAuthOverlayChrome({ relink = false, pinMode = false } = {}) {
  const pinOn = isPinCloudFallbackEnabled();
  const overlay = els.authOverlay;
  if (overlay) {
    overlay.dataset.authMode = pinOn && pinMode ? 'pin' : 'google';
    overlay.classList.toggle('is-relink', Boolean(relink));
  }
  const accounts = listAccounts();
  const hasAccounts = accounts.length > 0 && !relink;
  if (els.authTitle) {
    els.authTitle.textContent = relink
      ? 'เชื่อมคลาวด์อีกครั้ง'
      : (hasAccounts ? 'เลือกบัญชี' : 'เข้าสู่ระบบ');
  }
  if (els.authCopy) {
    els.authCopy.textContent = relink
      ? 'เข้าสู่ระบบด้วย Google เพื่อซิงค์ข้อมูลต่อ'
      : (hasAccounts
        ? 'เลือกบัญชีที่เคยใช้ หรือเข้าสู่ระบบด้วยบัญชี Google อื่น'
        : 'เข้าสู่ระบบด้วย Google เพื่อซิงค์ข้อมูลทุกอุปกรณ์');
  }
  if (els.authNudge) {
    els.authNudge.hidden = hasAccounts;
    els.authNudge.textContent = relink
      ? (pinOn
        ? 'แนะนำให้ใช้ Google หรือใช้รหัส PIN สำรอง'
        : 'เข้าสู่ระบบด้วย Google อีกครั้งเพื่อเชื่อมต่อคลาวด์')
      : (pinOn
        ? 'ใช้ Google เพื่อให้ระบบจดจำการเข้าสู่ระบบ'
        : 'Google จะจดจำการเข้าสู่ระบบบนอุปกรณ์นี้');
  }
  renderGateAccountList();
  if (els.googleLoginBtn) {
    els.googleLoginBtn.textContent = hasAccounts ? 'ใช้บัญชี Google อื่น' : 'เข้าด้วย Google';
    els.googleLoginBtn.classList.toggle('btn-primary', !hasAccounts);
    els.googleLoginBtn.classList.toggle('btn-secondary', hasAccounts);
  }
  if (els.pinFallbackBtn) {
    els.pinFallbackBtn.hidden = !pinOn;
    els.pinFallbackBtn.setAttribute('aria-expanded', String(pinOn && pinMode));
  }
  if (els.authPinBlock) els.authPinBlock.hidden = !(pinOn && pinMode);
  if (els.authFoot) els.authFoot.hidden = false;
}

function setAuthOverlayVisible(visible, opts = {}) {
  if (!els.authOverlay) return;
  const relinkCancel = document.getElementById('auth-relink-cancel');
  if (relinkCancel) relinkCancel.hidden = true;
  els.authOverlay.hidden = !visible;
  document.body.classList.toggle('auth-required', Boolean(visible));
  if (visible) {
    applyAuthOverlayChrome({
      relink: Boolean(opts.relink),
      pinMode: Boolean(opts.pinMode),
    });
    hideSyncGate();
    void flushBeforeGoogleSwitch();
  } else {
    refreshSyncGateUi();
    if (pendingExerciseLink) queueMicrotask(applyPendingExerciseLink);
  }
  refreshCloudRelinkChip();
}

/**
 * note.html#exercise=<id> (anatomy.html exercise chips): open that move's detail over the muscle pane once the
 * user is in. Held while the login / PIN overlay is up; read-only (no persist).
 */
let pendingExerciseLink = parseExerciseHash(location.hash);
let exerciseLinkArmed = false;

function applyPendingExerciseLink() {
  if (!pendingExerciseLink || !exerciseLinkArmed) return;
  if (!isPinUnlocked() || (els.authOverlay && !els.authOverlay.hidden)) return;
  const id = pendingExerciseLink;
  pendingExerciseLink = null;
  if (parseExerciseHash(location.hash)) history.replaceState(history.state, '', location.pathname + location.search);
  try {
    if (state.caloriePane !== 'muscle') setCaloriePane('muscle');
    const move = exerciseByLinkId(id);
    if (move && openExerciseDetail(move.id)) return;
    openExercisePicker();
    const row = exerciseDbRow(id);
    const label = row ? (row.th || row.en) : '';
    setStatus(label ? `ไม่มีท่า “${label}” ในคลังท่าของแอป` : 'ไม่พบท่านี้ในแอป', { forceToast: true, ms: 3200 });
  } catch (err) {
    console.warn('exercise deep link failed', err);
  }
}

function armExerciseLink() {
  exerciseLinkArmed = true;
  applyPendingExerciseLink();
}

function onExerciseHashChange() {
  const id = parseExerciseHash(location.hash);
  if (!id) return;
  pendingExerciseLink = id;
  applyPendingExerciseLink();
}

/** Sticky after photo/file 401 — expired token may still leave auth.currentUser set. */
let forceCloudRelinkChip = false;

function refreshCloudRelinkChip() {
  const chip = els.cloudRelinkChip;
  if (!chip) return;
  const overlayOpen = Boolean(els.authOverlay && !els.authOverlay.hidden);
  const cloudOk = Boolean(state.authUser && state.authUser.uid && state.authUser.uid !== 'local');
  const show = !overlayOpen && isPinUnlocked()
    && ((!cloudOk && needsCloudRelink()) || forceCloudRelinkChip);
  chip.hidden = !show;
}

function markCloudAuthNeeded() {
  forceCloudRelinkChip = true;
  refreshCloudRelinkChip();
}

function openCloudRelink({ fromSettings = false } = {}) {
  setAuthError('');
  if (els.authPinInput) els.authPinInput.value = '';
  setAuthOverlayVisible(true, { relink: true, pinMode: false });
  const cancel = document.getElementById('auth-relink-cancel');
  if (cancel) cancel.hidden = !fromSettings;
}

let syncRetryTimer = null;
let cloudPendingTimer = null;
let syncSavedTimer = null;
let ensureCloudReadyInFlight = null;

/** Local edits are allowed once PIN is unlocked — cloud hydrate is non-blocking. */
function isSyncReady() {
  if (!isPinUnlocked()) return false;
  return Boolean(state.syncReady);
}

/** First-sync must NOT block input; gate only kept for genuine hard failures. */
function needsSyncGate() {
  return false;
}

/** @deprecated Gate removed for normal first-sync. */
function needsFirstCloudPull() {
  return false;
}

function hideSyncGate() {
  if (els.syncGateOverlay) els.syncGateOverlay.hidden = true;
  document.body.classList.remove('sync-gated');
}

function showSyncGate(title = 'กำลังซิงค์…', sub = 'รอซิงค์สำเร็จก่อนใส่ข้อมูล') {
  // Overlay DOM kept for boot/module-load failures; normal sync never gates.
  if (els.authOverlay && !els.authOverlay.hidden) {
    hideSyncGate();
    return;
  }
  hideSyncSavedPopup();
  if (els.syncGateTitle) els.syncGateTitle.textContent = title;
  if (els.syncGateSub) els.syncGateSub.textContent = sub;
  if (els.syncGateOverlay) {
    els.syncGateOverlay.hidden = false;
    els.syncGateOverlay.removeAttribute('hidden');
  }
  document.body.classList.add('sync-gated');
}

function refreshSyncGateUi() {
  hideSyncGate();
}

function pendingWriteCount() {
  return loadPendingWrites().length;
}

function refreshPendingSyncBadge() {
  const n = pendingWriteCount();
  if (n > 0) {
    setSyncStatus('pending', `รอซิงค์ · ${n} รายการ`);
    return;
  }
  if (state.syncBusy || (navigator.onLine && state.authUser && !state.cloudHydrated)) {
    setSyncStatus('busy', 'กำลังซิงค์');
    return;
  }
  if (!navigator.onLine) {
    setSyncStatus('offline', 'ออฟไลน์ · บันทึกในเครื่อง');
    return;
  }
  if (state.cloudHydrated) {
    if (isCloudPending()) setSyncStatus('offline', 'ซิงค์ไม่สำเร็จ · เก็บในเครื่องชั่วคราว');
    else setSyncStatus('ok', 'พร้อมใส่ข้อมูล');
  }
}

let stopRemoteWatch = null;
let remoteWatchStartedFor = null;

function stopSpaceRemoteWatch() {
  if (typeof stopRemoteWatch === 'function') {
    try { stopRemoteWatch(); } catch { /* ignore */ }
  }
  stopRemoteWatch = null;
  remoteWatchStartedFor = null;
}

function applySettingsFromCloudPayload(remoteRaw) {
  const sync = remoteRaw?.settingsSync;
  if (!sync) return false;
  const beforeAt = String(state.settings?.cloudUpdatedAt || '');
  const merged = mergeSettingsFromCloud(state.settings, sync);
  if (String(merged.cloudUpdatedAt || '') === beforeAt) return false;
  state.settings = merged;
  saveSettings(state.settings, { fromCloud: true });
  applyTheme();
  applyAppIcon(state.settings.appIconId);
  applyCardDensity();
  applyDockScale();
  applyFilterOrder();
  applyBarThickness();
  reapplyBarLayout();
  if (calorieQuickMode === 'meal' && els.calorieQuickOverlay && !els.calorieQuickOverlay.hidden) {
    paintCalorieMealPins();
    paintMealBatch();
    syncMealPinButton();
  }
  return true;
}

/**
 * First cloud snapshot: cloud is source of truth; replay pending ops on top.
 * Later snapshots use mergeNotesByUpdatedAt / mergeCalorieByUpdatedAt as before.
 */
function applyFirstCloudSnapshot(remoteRaw) {
  applySettingsFromCloudPayload(remoteRaw);
  const remote = normalizeNotesData(remoteRaw);
  const remoteHas = hasCloudContent(remote);
  const localHas = hasCloudContent(state.notesData);
  const pending = loadPendingWrites();

  let base;
  if (remoteHas) {
    base = (isCloudPending() || localNeedsRemotePush(normalizeNotesData(state.notesData), remote))
      ? mergeNotesByUpdatedAt(normalizeNotesData(state.notesData), remote)
      : remote;
  } else if (localHas) {
    // Empty cloud + local content → keep local (one-shot migrate via flush/heal).
    base = normalizeNotesData(state.notesData);
  } else {
    base = remote;
  }

  // Pending calorie ops already encode unsynced local meal/day edits. Replay
  // them onto the *cloud* calorie base only — merging local meals into base
  // then replaying appendMeal would take the next empty slots and duplicate
  // (PIN relink / pre-hydrate incident). Notes/non-calorie merge stays above.
  const caloriePending = pending.filter((o) => !isSettingsPendingOp(o));
  const replayBase = caloriePending.length
    ? { ...base, calorie: remote.calorie }
    : base;

  const withPending = pending.length
    ? applyPendingOpsToNotes(replayBase, pending)
    : base;

  // Replay settings favs/media ops on top of cloud settings (don't wipe newer cloud).
  if (pending.some(isSettingsPendingOp)) {
    const nextSettings = applyPendingOpsToSettings(state.settings, pending);
    if (nextSettings !== state.settings) {
      state.settings = nextSettings;
      saveSettings(state.settings);
    }
  }

  state.notesData = normalizeNotesData(withPending);
  {
    const { calorie: nextCal, pushed } = reconcileLogbookAfterSnapshot(
      state.notesData.calorie,
      remote.calorie,
    );
    state.notesData = { ...state.notesData, calorie: nextCal };
    // Heal/push = local ahead of cloud; otherwise adopt ≠ user edit.
    state.localEditSinceAdopt = pushed;
  }
  state.online = true;
  state.cloudHydrated = true;
  if (!pendingFlushInFlight) state.syncBusy = false;
  lastRemoteCalorie = remote.calorie || null;
  state.syncBaseUpdatedAt = state.notesData?.updatedAt || remote?.updatedAt || null;
  saveNotes(state.notesData);

  if (state.view === 'list' || state.view === 'calendar' || state.view === 'calorie') {
    renderModeSwitcher();
    if (state.view === 'calendar') renderCalendar();
    else if (state.view === 'calorie') renderCalorieSheet({ preserveScroll: true });
    else renderNotesList();
  }
  // Explicit: open ปฏิทิน / hormone pane must leave the pre-hydrate loading
  // state as soon as the first snapshot lands (renderCalorieSheet also paints,
  // but keep this hook if the sheet was already showing the calendar segment).
  if (state.caloriePane === 'hormone' && !isHormoneFormOpen()) {
    paintHormoneSheet({ force: true });
  }

  void flushPendingWritesToCloud();
  refreshPendingSyncBadge();
  return true;
}

/**
 * Merge an incoming cloud payload into live state and repaint if anything
 * changed. Used by onSnapshot after the first hydrate.
 * @returns {boolean} true when state actually changed.
 */
function applyRemotePayload(remoteRaw) {
  if (!state.authUser) return false;
  if (!state.cloudHydrated) {
    return applyFirstCloudSnapshot(remoteRaw);
  }
  applySettingsFromCloudPayload(remoteRaw);
  const remote = normalizeNotesData(remoteRaw);
  lastRemoteCalorie = remote.calorie || null;
  const pinsBefore = homePinsFingerprint(state.notesData);
  const beforeKey = notesContentKey(state.notesData);
  let merged = mergeNotesByUpdatedAt(state.notesData, remote);
  const { calorie: reconciledCal, pushed } = reconcileLogbookAfterSnapshot(
    merged.calorie,
    remote.calorie,
  );
  merged = { ...merged, calorie: reconciledCal };
  if (pushed) markLocalEditSinceAdopt();
  const pinsAfter = homePinsFingerprint(merged);
  const afterKey = notesContentKey(merged);
  const contentChanged = afterKey !== beforeKey;
  const pinsChanged = pinsAfter !== pinsBefore;
  maybeHealRemote(merged, remote);
  // No content change → skip hormone repaint (keeps open add/edit draft intact).
  if (!contentChanged && !pinsChanged) {
    refreshHormoneDueBadge();
    return false;
  }

  state.notesData = merged;
  saveNotes(state.notesData);

  // Repaint whatever is on screen so the other device's data shows instantly.
  if ((contentChanged || pinsChanged)
    && (state.view === 'list' || state.view === 'calendar' || state.view === 'calorie')) {
    renderModeSwitcher();
    if (state.view === 'calendar') renderCalendar();
    else if (state.view === 'calorie') renderCalorieSheet({ preserveScroll: true });
    else renderNotesList();
  } else if (pinsChanged && state.caloriePane === 'log') {
    paintCalorieDash(ensureCaloriePayload());
  } else if (contentChanged && state.caloriePane === 'health') {
    paintCalorieHealthSheet(ensureCaloriePayload());
  }
  // Hormone calendar / pane: always repaint when logbook-bearing content
  // changed (covers ปฏิทิน open after a later snapshot).
  if (contentChanged && state.caloriePane === 'hormone' && !isHormoneFormOpen()) {
    paintHormoneSheet({ force: true });
  }
  // Dock due-badge must refresh even while บันทึก / other panes are showing.
  refreshHormoneDueBadge();
  if (pinsChanged) setDbStatusMessage('ซิงค์กล่องแล้ว');
  return true;
}

let pendingFlushInFlight = null;
/** Resolvers waiting for a deferred flush while the interaction gate is busy. */
let pendingFlushWaiters = [];
let pendingFlushFollowUpTimer = 0;
/** Consecutive flush failures — after 3, stop blocking full-doc push forever. */
let pendingFlushFailStreak = 0;

/** True when pending queue should own the next cloud write (until fail streak). */
function pendingOwnsCloudPush() {
  return loadPendingWrites().length > 0 && pendingFlushFailStreak < 3;
}

/**
 * Replay queued ops inside a Firestore transaction on the latest remote.
 * Clear only the ids the committed txn contained; ops queued after the
 * resolver ran stay queued and are replayed on the cloud base once.
 */
function flushPendingWritesToCloud() {
  if (pendingFlushInFlight) return pendingFlushInFlight;
  if (isInteractionBusy()) {
    return new Promise((resolve, reject) => {
      pendingFlushWaiters.push({ resolve, reject });
      runWhenIdle('pending-flush', () => {
        const waiters = pendingFlushWaiters;
        pendingFlushWaiters = [];
        Promise.resolve(flushPendingWritesToCloud()).then(
          (v) => { waiters.forEach((w) => w.resolve(v)); },
          (e) => { waiters.forEach((w) => w.reject(e)); },
        );
      });
    });
  }
  if (!state.cloudHydrated || !navigator.onLine || !state.authUser) {
    refreshPendingSyncBadge();
    return Promise.resolve(false);
  }
  const snapshot = loadPendingWrites();
  if (!snapshot.length) {
    refreshPendingSyncBadge();
    return Promise.resolve(true);
  }

  state.syncBusy = true;
  setSyncStatus('busy', 'กำลังซิงค์');
  // Same-turn guard: test-hook pushRemoteNotesMerged can run __afterResolve
  // synchronously before the IIFE assignment lands; persistCalorie must see
  // a truthy pendingFlushInFlight so mid-flight meals enqueue instead of saveNow.
  pendingFlushInFlight = Promise.resolve(false);
  pendingFlushInFlight = (async () => {
    let result = null;
    try {
      const spaceId = state.spaceId || getSpaceId();
      result = await pushRemoteNotesMerged(spaceId, (remoteRaw) => {
        const remote = normalizeNotesData(remoteRaw);
        const livePending = loadPendingWrites();
        const flushed = livePending.length ? livePending : snapshot;
        const next = applyPendingOpsToNotes(remote, flushed);
        // Apply settings ops onto cloud settings base, then adopt into state for push blob.
        if (flushed.some(isSettingsPendingOp)) {
          applySettingsFromCloudPayload(remoteRaw);
          const patched = applyPendingOpsToSettings(state.settings, flushed);
          if (patched !== state.settings) {
            state.settings = patched;
            saveSettings(state.settings);
          }
        }
        return {
          write: true,
          data: next,
          settingsSync: settingsSyncForPush(remoteRaw),
          _flushedIds: flushed.map((o) => o.id),
        };
      });
      if (result?.written) {
        pendingFlushFailStreak = 0;
        // Clear only ops that the committed transaction actually contained.
        const writtenIds = new Set(
          Array.isArray(result.flushedIds) && result.flushedIds.length
            ? result.flushedIds
            : snapshot.map((o) => o.id),
        );
        const remain = loadPendingWrites().filter((o) => !writtenIds.has(o.id));
        savePendingWrites(remain);
        const adopted = normalizeNotesData(result.data);
        // Ops that arrived after the resolver ran are not in the cloud yet:
        // replay them once on the cloud base. Take calorie from the replayed
        // cloud+remain result verbatim (mergeDayFields can duplicate meals when
        // slot indexes diverge across devices).
        const replayed = normalizeNotesData(applyPendingOpsToNotes(adopted, remain));
        const merged = mergeNotesByUpdatedAt(normalizeNotesData(state.notesData), replayed);
        state.notesData = remain.length ? { ...merged, calorie: replayed.calorie } : merged;
        saveNotes(state.notesData);
        lastRemoteCalorie = result.data?.calorie || null;
        if (muscleTreeNeedsPush(state.notesData.calorie, lastRemoteCalorie)) {
          markLocalEditSinceAdopt();
        }
        if (logbookNeedsPush(state.notesData.calorie, lastRemoteCalorie)) {
          markLocalEditSinceAdopt();
        }
        if (state.view === 'calorie') renderCalorieSheet({ preserveScroll: true });
      }
      return Boolean(result?.written);
    } catch (err) {
      console.warn('pending flush failed', err);
      pendingFlushFailStreak += 1;
      if (err?.code === 'DOC_TOO_BIG') {
        setStatus('ข้อมูลใกล้เต็ม · สำรองแล้วลบวันเก่า', { forceToast: true, ms: 6000 });
        return false;
      }
      markCloudPending();
      return false;
    } finally {
      pendingFlushInFlight = null;
      state.syncBusy = false;
      refreshPendingSyncBadge();
      // One follow-up for leftovers that arrived after the resolver (no spin on fail).
      if (
        result?.written
        && loadPendingWrites().length > 0
        && state.cloudHydrated
        && navigator.onLine
        && state.authUser
      ) {
        if (pendingFlushFollowUpTimer) clearTimeout(pendingFlushFollowUpTimer);
        pendingFlushFollowUpTimer = setTimeout(() => {
          pendingFlushFollowUpTimer = 0;
          void flushPendingWritesToCloud();
        }, 150);
      }
    }
  })();
  return pendingFlushInFlight;
}

/**
 * When this device's merged copy holds content the cloud lacks (e.g. an
 * earlier push was lost), push it back — throttled so it can never loop.
 */
let healInFlight = false;
let lastHealAt = 0;
const HEAL_MIN_INTERVAL_MS = 15_000;

function maybeHealRemote(merged, remote) {
  // After cloud adopt, normalize may rewrite days/opLog — that is not a user edit.
  if (!state.localEditSinceAdopt) return;
  if (pendingFlushInFlight) return;
  if (healInFlight || !state.cloudHydrated || !navigator.onLine) return;
  if (pendingOwnsCloudPush()) { void flushPendingWritesToCloud(); return; }
  if (Date.now() - lastHealAt < HEAL_MIN_INTERVAL_MS) return;
  if (!localNeedsRemotePush(merged, remote)) return;
  healInFlight = true;
  lastHealAt = Date.now();
  void safePushRemote(merged)
    .catch(() => { /* next poll retries */ })
    .finally(() => { healInFlight = false; });
}

/** Mark that this device made a real user edit since the last cloud adopt. */
function markLocalEditSinceAdopt() {
  state.localEditSinceAdopt = true;
}

/** Persist device shadow of calorie.logbook (heal against stale 359 strip). */
function writeLogbookShadow(logbook) {
  try {
    const lb = normalizeLogbook(logbook);
    if (!Object.keys(lb.types).length && !Object.keys(lb.entries).length) return;
    store.setItem(STORAGE_KEYS.LOGBOOK_SHADOW, JSON.stringify(lb));
  } catch {
    /* quota / private mode */
  }
}

/** Merge shadow back into calorie when a stale save dropped logbook. */
function applyLogbookShadowHeal(calorie) {
  let shadowRaw = null;
  try {
    shadowRaw = store.getItem(STORAGE_KEYS.LOGBOOK_SHADOW);
  } catch {
    shadowRaw = null;
  }
  const { calorie: next, healed } = healCalorieLogbookFromShadow(calorie, shadowRaw);
  return { calorie: next, healed };
}

/**
 * After merge: shadow-heal local, refresh LOGBOOK_SHADOW from the merged
 * result (incl. remote tombstones), and enqueue logbookPut ops when the
 * cloud still lacks records (stale-359 strip where local already matched
 * shadow → healed:false but logbookNeedsPush is true).
 * @returns {{ calorie: object, pushed: boolean }}
 */
function reconcileLogbookAfterSnapshot(calorie, remoteCalorie) {
  const { calorie: healedCal, healed } = applyLogbookShadowHeal(calorie);
  let next = healed ? healedCal : calorie;
  // Always refresh shadow from merged logbook so this device cannot
  // resurrect a type deleted elsewhere.
  writeLogbookShadow(next?.logbook);

  let pushed = healed;
  if (logbookNeedsPush(next, remoteCalorie)) {
    const ops = diffLogbookToPendingOps(remoteCalorie?.logbook, next?.logbook);
    if (ops.length) {
      const pending = loadPendingWrites();
      const pendingKeys = new Set(
        pending
          .filter((o) => o && o.kind === 'logbookPut')
          .map((o) => `${o.coll}:${o.rec?.id}`),
      );
      const fresh = ops.filter((o) => !pendingKeys.has(`${o.coll}:${o.rec?.id}`));
      if (fresh.length) {
        try {
          enqueuePendingWrites(fresh);
          const withLog = markPendingOpsApplied(next, fresh);
          if (withLog !== next) next = withLog;
        } catch {
          /* quota / private mode */
        }
      }
    }
    pushed = true;
  }
  return { calorie: next, pushed };
}

/** Last calorie payload seen from the cloud (for online muscle-tree heal). */
let lastRemoteCalorie = null;

async function startSpaceRemoteWatch() {
  if (!state.authUser) return;
  const spaceId = state.spaceId || getSpaceId();
  const watchKey = `${state.authUser.uid || ''}::${spaceId}`;
  if (remoteWatchStartedFor === watchKey && stopRemoteWatch) return;
  stopSpaceRemoteWatch();
  state.syncBusy = !state.cloudHydrated;
  if (!state.cloudHydrated) setSyncStatus('busy', 'กำลังซิงค์');
  try {
    stopRemoteWatch = await watchRemoteNotes(
      spaceId,
      (remoteRaw) => { runWhenIdle('remote-snapshot', () => applyRemotePayload(remoteRaw)); },
      (err) => {
        console.warn('space watch failed', err);
        if (err?.code === 'SPACE_MISMATCH' || String(err?.message || '') === 'SPACE_MISMATCH') {
          stopSpaceRemoteWatch();
          stopSpacePolling();
          try { location.reload(); } catch { /* ignore */ }
          return;
        }
        // Listener died — allow restart on next ensureCloudReady / visibility.
        remoteWatchStartedFor = null;
        stopRemoteWatch = null;
      },
    );
    remoteWatchStartedFor = watchKey;
  } catch (err) {
    console.warn('startSpaceRemoteWatch failed', err);
    remoteWatchStartedFor = null;
  }
}

function stopSpacePolling() {
  // Polling removed — onSnapshot is the only live path.
}

function setSyncReady(ready) {
  state.syncReady = Boolean(ready);
  if (state.syncReady) {
    clearSyncRetryLoop();
    hideSyncGate();
    void startSpaceRemoteWatch();
    refreshPendingSyncBadge();
  } else {
    stopSpaceRemoteWatch();
    hideSyncGate();
    startSyncRetryLoop();
  }
}

function clearSyncRetryLoop() {
  if (syncRetryTimer) {
    clearInterval(syncRetryTimer);
    syncRetryTimer = null;
  }
}

function startCloudPendingRetry() {
  if (cloudPendingTimer) return;
  cloudPendingTimer = setInterval(() => {
    if (isInteractionBusy()) return;
    if (!state.authUser) {
      clearCloudPendingRetry();
      return;
    }
    if (!navigator.onLine) return;
    if (!isCloudPending()) {
      clearCloudPendingRetry();
      return;
    }
    if (!state.cloudHydrated) {
      void ensureCloudReady({ force: true, announce: false });
      return;
    }
    void saveManager.saveNow(() => state.notesData).catch(() => {});
  }, 5000);
}

function clearCloudPendingRetry() {
  if (cloudPendingTimer) {
    clearInterval(cloudPendingTimer);
    cloudPendingTimer = null;
  }
}

function startSyncRetryLoop() {
  if (syncRetryTimer) return;
  syncRetryTimer = setInterval(() => {
    if (isInteractionBusy()) return;
    if (!state.authUser) {
      clearSyncRetryLoop();
      return;
    }
    // Stop once first pull landed.
    if (state.cloudHydrated || isSyncReady()) {
      clearSyncRetryLoop();
      return;
    }
    if (spaceSyncInFlight || ensureCloudReadyInFlight) return;
    if (!navigator.onLine) {
      refreshSyncGateUi();
      return;
    }
    void ensureCloudReady({ force: true, announce: false });
  }, 4000);
}

/**
 * Confirm user-initiated saves right after the local write.
 * Cloud pushes, retries and watch echoes stay silent — sync runs behind the scenes.
 */
function hideSyncSavedPopup() {
  if (syncSavedTimer) {
    clearTimeout(syncSavedTimer);
    syncSavedTimer = null;
  }
  if (!els.syncSavedOverlay) return;
  els.syncSavedOverlay.hidden = true;
  els.syncSavedOverlay.setAttribute('hidden', '');
}

/** Brief non-blocking confirm after a local save. */
let syncPopupThisTurn = false;

function showSyncSavedPopup(message = 'อัปเดตแล้ว') {
  if (!els.syncSavedOverlay || !els.syncSavedMsg) return;
  syncPopupThisTurn = true;
  setTimeout(() => { syncPopupThisTurn = false; }, 0);
  els.syncSavedMsg.textContent = message;
  els.syncSavedOverlay.hidden = false;
  els.syncSavedOverlay.removeAttribute('hidden');
  if (syncSavedTimer) clearTimeout(syncSavedTimer);
  syncSavedTimer = setTimeout(() => {
    syncSavedTimer = null;
    hideSyncSavedPopup();
  }, 1100);
}

/** Write memory to disk now, confirm, and hand the cloud push to SaveManager. */
function saveNotesLocalFirst() {
  try {
    saveNotes(state.notesData);
    showSyncSavedPopup();
  } catch (err) {
    console.warn('local save failed', err);
    if (isQuotaError(err)) setStatus('พื้นที่เครื่องเต็ม — ข้อมูลยังไม่ถูกบันทึก', { forceToast: true, ms: 6000 });
  }
  saveManager.saveNow(() => state.notesData).catch((err) => {
    console.warn('note save failed', err);
    autosave();
  });
}

/** Allow local edits when PIN unlocked; cloud hydrate is non-blocking. */
let syncBlockedToastAt = 0;

function requireSyncReady() {
  if (isSyncReady()) return true;
  hideSyncGate();
  const now = Date.now();
  if (now - syncBlockedToastAt > 3000) {
    syncBlockedToastAt = now;
    const msg = !isPinUnlocked()
      ? 'เข้าสู่ระบบก่อนแก้ไข'
      : 'รอโหลดแอปสักครู่';
    setStatus(msg, { forceToast: true, ms: 2200 });
  }
  return false;
}

/**
 * Start onSnapshot watch and return without blocking the UI.
 * First snapshot lifts cloudHydrated and flushes the pending queue.
 */
async function ensureCloudReady({ force = true, announce = true, gateAlways = false } = {}) {
  if (ensureCloudReadyInFlight) return ensureCloudReadyInFlight;
  ensureCloudReadyInFlight = (async () => {
    void force;
    void gateAlways;
    if (!state.authUser) {
      // Still allow local edits after PIN; cloud watch waits for auth.
      setSyncReady(isPinUnlocked());
      refreshPendingSyncBadge();
      return false;
    }

    hideSyncGate();
    setSyncReady(true);

    if (!navigator.onLine) {
      state.online = false;
      refreshPendingSyncBadge();
      return true;
    }

    if (announce && !state.cloudHydrated) {
      setSyncStatus('busy', 'กำลังซิงค์');
    }

    // Legacy prev-space merge stays in background — never blocks edits.
    void mergePreviousDeviceSpace(state.notesData).then((prevMerge) => {
      if (!prevMerge?.fromPrev) return;
      // Only fold prev into live state before first shared-space snapshot.
      if (state.cloudHydrated) return;
      state.notesData = normalizeNotesData(prevMerge.data);
      saveNotes(state.notesData);
    }).catch(() => {});

    try {
      await startSpaceRemoteWatch();
    } catch (err) {
      console.warn('ensureCloudReady watch failed', err);
    }
    // HTTP Date only — never setDoc clockAt on load.
    void anchorClockFromHttpDate().catch(() => { /* client clock fallback */ });

    if (state.cloudHydrated) {
      void flushPendingWritesToCloud();
      refreshPendingSyncBadge();
      return true;
    }

    refreshPendingSyncBadge();
    return true;
  })();
  try {
    return await ensureCloudReadyInFlight;
  } finally {
    ensureCloudReadyInFlight = null;
  }
}

function setAuthError(message = '') {
  if (!els.authError) return;
  els.authError.textContent = message || '';
  els.authError.hidden = !message;
}

function refreshAccountSwitcherUi() {
  const cloudOk = state.authUser && state.authUser.uid && state.authUser.uid !== 'local';
  const email = String(state.authUser?.email || '').trim();
  const mapped = cloudOk ? spaceForUser(state.authUser) : null;
  const unlocked = isPinUnlocked();

  if (els.acctCurrent) {
    const showCard = unlocked && cloudOk && (email || mapped?.role === 'owner');
    els.acctCurrent.hidden = !showCard;
    if (showCard) {
      const displayEmail = email || (mapped?.role === 'owner' ? 'yohaken@gmail.com' : '');
      if (els.acctCurrentAvatar) els.acctCurrentAvatar.textContent = emailInitial(displayEmail);
      if (els.acctCurrentEmail) {
        els.acctCurrentEmail.textContent = displayEmail;
        els.acctCurrentEmail.title = displayEmail;
      }
      if (els.acctCurrentSub) {
        els.acctCurrentSub.textContent = formatAccountSub({
          role: mapped?.role,
          spaceId: mapped?.spaceId || ACTIVE_SPACE,
        }, { current: true });
      }
    }
  }

  const authBadge = document.getElementById('acct-auth-badge');
  const authDesc = document.getElementById('acct-auth-desc');
  const relinkBtn = document.getElementById('acct-relink-btn');
  const provider = getAuthProvider();
  let method = 'none';
  if (unlocked) {
    if (cloudOk) {
      method = String(state.authUser.uid) === 'pnote-owner' ? 'pin' : (mapped ? 'google' : 'none');
    } else if (provider === 'pin') {
      method = 'pin';
    }
  }
  if (authBadge) {
    authBadge.dataset.authMethod = method;
    authBadge.textContent = method === 'google'
      ? 'เข้าสู่ระบบด้วย Google'
      : (method === 'pin' ? 'ใช้รหัส PIN สำรอง' : (unlocked ? 'ยังไม่ได้เชื่อมคลาวด์' : 'ยังไม่ได้เข้าสู่ระบบ'));
  }
  if (authDesc) {
    authDesc.hidden = method === 'none';
    authDesc.textContent = method === 'google'
      ? 'ซิงค์ข้อมูลด้วยบัญชี Google นี้'
      : (method === 'pin'
        ? (cloudOk ? 'เชื่อมคลาวด์ด้วยรหัส PIN ชั่วคราว' : 'ปลดล็อกในเครื่อง · ยังไม่ได้เชื่อมคลาวด์')
        : '');
  }
  if (relinkBtn) relinkBtn.hidden = !(unlocked && (method === 'pin' || !cloudOk));

  if (els.authAccountHint) {
    if (els.acctCurrent && !els.acctCurrent.hidden) {
      els.authAccountHint.hidden = true;
    } else {
      els.authAccountHint.hidden = false;
      if (unlocked && needsCloudRelink()) {
        els.authAccountHint.textContent = 'ปลดล็อกแล้ว · คลาวด์ยังไม่เชื่อม — กด "เชื่อมคลาวด์อีกครั้ง"';
      } else if (unlocked) {
        els.authAccountHint.textContent = 'ปลดล็อกแล้ว · กำลังเชื่อมคลาวด์…';
      } else {
        els.authAccountHint.textContent = 'ยังไม่ได้เข้าสู่ระบบ — คลาวด์จะซิงค์หลังเข้าด้วย Google';
      }
    }
  }

  const others = listAccounts().filter((a) => a.uid !== state.authUser?.uid);
  if (els.acctOtherBlock && els.acctOtherList) {
    els.acctOtherList.innerHTML = '';
    if (!others.length || !unlocked) {
      els.acctOtherBlock.hidden = true;
    } else {
      els.acctOtherBlock.hidden = false;
      others.forEach((acct, idx) => {
        const row = document.createElement('div');
        row.className = 'acct-row';
        row.innerHTML = `<span class="acct-avatar${idx ? ' alt' : ''}">${emailInitial(acct.email)}</span>`
          + `<span class="acct-who"><span class="acct-email" title="${acct.email}">${acct.email}</span>`
          + `<span class="acct-sub">${formatAccountSub(acct)}</span></span>`;
        const sw = document.createElement('button');
        sw.type = 'button';
        sw.className = 'acct-switch-btn';
        sw.textContent = 'สลับ';
        sw.addEventListener('click', () => {
          handleGoogleLoginClick({ loginHint: acct.email });
        });
        row.appendChild(sw);
        els.acctOtherList.appendChild(row);
      });
    }
  }

  if (els.signOutBtn) els.signOutBtn.hidden = !unlocked;
  if (els.addAccountBtn) els.addAccountBtn.hidden = !unlocked;
}

function refreshAuthAccountHint() {
  refreshAccountSwitcherUi();
  refreshCloudRelinkChip();
  refreshFirstRunCard();
}

const FIRST_RUN_DISMISS_KEY = 'pnote_first_run_dismissed';

function refreshFirstRunCard() {
  const card = els.firstRunCard;
  if (!card) return;
  const mapped = spaceForUser(state.authUser);
  const email = String(state.authUser?.email || '').trim();
  const empty = !hasCloudContent(state.notesData);
  const dismissed = store.getItem(FIRST_RUN_DISMISS_KEY) === '1';
  const show = Boolean(
    mapped?.role === 'user'
    && empty
    && !dismissed
    && isPinUnlocked()
    && email,
  );
  card.hidden = !show;
  if (!show) return;
  if (els.firstRunAvatar) els.firstRunAvatar.textContent = emailInitial(email);
  if (els.firstRunEmail) {
    els.firstRunEmail.textContent = email;
    els.firstRunEmail.title = email;
  }
}

function dismissFirstRunCard() {
  try { store.setItem(FIRST_RUN_DISMISS_KEY, '1'); } catch { /* ignore */ }
  if (els.firstRunCard) els.firstRunCard.hidden = true;
}

function onSignedIn(user) {
  state.authUser = user;
  forceCloudRelinkChip = false;
  setAuthOverlayVisible(false);
  setAuthError('');
  refreshAuthAccountHint();
}

async function requireCloudAuth() {
  try {
    await handleAuthRedirect();
  } catch (err) {
    setAuthError(err?.message || 'ล็อกอินไม่สำเร็จ');
  }
  if (!isPinUnlocked()) {
    state.authUser = null;
    refreshAuthAccountHint();
    setAuthOverlayVisible(true, { relink: false, pinMode: false });
    return null;
  }
  const user = await getAllowedUser();
  if (user) {
    onSignedIn(user);
    return user;
  }
  // No cloud session. Google is the lock: show the login overlay.
  // Legacy PIN-gate devices keep local use and get the relink chip / nudge.
  state.authUser = null;
  refreshAuthAccountHint();
  if (getAuthProvider() === 'google') {
    setAuthOverlayVisible(true, { relink: true, pinMode: false });
  } else {
    setAuthOverlayVisible(false);
    refreshCloudRelinkChip();
  }
  return null;
}

function handleGoogleLoginClick(opts = {}) {
  setAuthError('');
  if (els.googleLoginBtn) els.googleLoginBtn.disabled = true;
  const prevUid = state.authUser?.uid || null;
  const loginOpts = opts.selectAccount
    ? { selectAccount: true }
    : (opts.loginHint ? { loginHint: opts.loginHint } : (listAccounts().length ? { selectAccount: true } : {}));
  let loginPromise;
  try {
    loginPromise = startGoogleLogin(loginOpts);
  } catch (err) {
    if (els.googleLoginBtn) els.googleLoginBtn.disabled = false;
    setAuthError(err?.message || 'เข้าสู่ระบบไม่สำเร็จ');
    return Promise.resolve();
  }
  return Promise.resolve(loginPromise)
    .then(async (user) => {
      if (!user) {
        if (!isPinUnlocked()) {
          setAuthError(REJECTED_ACCOUNT_MSG);
        }
        if (isPinCloudFallbackEnabled() && isStandaloneLikeFail()) {
          applyAuthOverlayChrome({ relink: els.authOverlay?.classList.contains('is-relink'), pinMode: true });
        }
        return;
      }
      onSignedIn(user);
      const email = String(user.email || '').trim();
      if (email) setStatus(`เข้าด้วย ${email} แล้ว`, { forceToast: true, ms: 2800 });
      if (prevUid && prevUid !== user.uid) {
        stopSpaceRemoteWatch();
        void flushPendingWritesToCloud();
      }
      await ensureCloudReady({ force: true, announce: true });
      refreshFirstRunCard();
    })
    .catch((err) => {
      const msg = err?.message || 'เข้าสู่ระบบไม่สำเร็จ';
      setAuthError(msg);
      if (err?.code === 'standalone_popup_failed' && isPinCloudFallbackEnabled()) {
        applyAuthOverlayChrome({ relink: els.authOverlay?.classList.contains('is-relink'), pinMode: true });
      }
    })
    .finally(() => {
      if (els.googleLoginBtn) els.googleLoginBtn.disabled = false;
    });
}

function isStandaloneLikeFail() {
  try {
    return Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches || navigator.standalone);
  } catch {
    return false;
  }
}

async function handlePinLoginClick() {
  if (!isPinCloudFallbackEnabled()) {
    setAuthError('ปิดทาง PIN แล้ว · เข้าด้วย Google');
    return;
  }
  setAuthError('');
  const pin = String(els.authPinInput?.value || '');
  if (els.pinLoginBtn) els.pinLoginBtn.disabled = true;
  try {
    const user = await startLogin(pin);
    if (!isPinUnlocked()) {
      setAuthError('เข้าไม่สำเร็จ');
      return;
    }
    onSignedIn(user || { uid: 'local', isAnonymous: true });
    if (!user) {
      setStatus('ซิงค์คลาวด์ยังไม่พร้อม · ใช้งานในเครื่องได้', { forceToast: true, ms: 2800 });
    }
    if (els.authPinInput) els.authPinInput.value = '';
    await ensureCloudReady({ force: true, announce: true });
  } catch (err) {
    setAuthError(err?.message || 'รหัสไม่ถูกต้อง');
    try {
      els.authPinInput?.focus();
      els.authPinInput?.select?.();
    } catch { /* ignore */ }
  } finally {
    if (els.pinLoginBtn) els.pinLoginBtn.disabled = false;
  }
}

let undoHandler = null;
let lastUndoAction = null; // survives toast hide — used by bottom-left undo fab
let snoozePickNoteId = null;

function hideActionToast() {
  if (statusTimer) {
    clearTimeout(statusTimer);
    statusTimer = null;
  }
  undoHandler = null;
  if (els.actionToast) {
    els.actionToast.classList.remove('visible');
    els.actionToast.hidden = true;
  }
  if (els.actionToastUndo) els.actionToastUndo.hidden = true;
}

/** Map sync/DB / save chatter → small top-right status dot (no bottom toast). */
function syncStateFromMessage(message) {
  const t = String(message || '');
  if (!t) return null;
  // Keep real errors as toasts (return null → setStatus shows action-toast).
  if (/ไม่สำเร็จ|บันทึกไม่ได้|เพิ่มไม่ได้|โหลดไม่สำเร็จ|นำเข้าไม่สำเร็จ|ไม่พบวัน|พิมพ์.+ก่อน|ใส่แคล|รูปแบบไม่ถูก|ตรวจ JSON/i.test(t)) {
    return null;
  }
  if (/กำลัง(พิมพ์|บันทึก|ซิงค์|เชื่อม|โหลด)|connecting|syncing|saving/i.test(t)) return 'busy';
  if (/ออฟไลน์|เชื่อมต่อไม่ได้|offline/i.test(t)) return 'offline';
  // Routine save / sync confirmations — never pop the bottom toast.
  if (/บันทึก|อัปเดต|เคลียร์|ซิงค์|เชื่อม|ย้ายโน้ตเข้า|ฐานข้อมูล/i.test(t)) return 'ok';
  return null;
}

let syncTipTimer = null;

function setSyncStatus(state, message = '') {
  const btn = els.syncStatusBtn;
  if (!btn) return;
  const next = state || 'idle';
  btn.dataset.state = next;
  const label = String(message || '').trim() || (
    next === 'ok' ? 'พร้อมใส่ข้อมูล'
      : next === 'busy' ? 'กำลังซิงค์'
        : next === 'pending' ? 'รอซิงค์'
          : next === 'offline' ? 'ออฟไลน์ · บันทึกในเครื่อง'
            : 'สถานะซิงค์'
  );
  btn.title = label;
  btn.setAttribute('aria-label', label);
  if (els.syncStatusTip) {
    els.syncStatusTip.textContent = label;
  }
  if (els.dbSyncHint) {
    els.dbSyncHint.textContent = `สถานะ: ${label}`;
  }
}

function flashSyncTip(ms = 1600) {
  const tip = els.syncStatusTip;
  if (!tip) return;
  tip.hidden = false;
  if (syncTipTimer) clearTimeout(syncTipTimer);
  syncTipTimer = setTimeout(() => {
    tip.hidden = true;
    syncTipTimer = null;
  }, ms);
}

function setDbStatusMessage(message) {
  const text = String(message || '').trim();
  if (!text) return;
  const state = syncStateFromMessage(text) || 'idle';
  setSyncStatus(state, text);
}

function setStatus(message, opts = {}) {
  const text = String(message || '').trim();
  if (!text) {
    hideActionToast();
    return;
  }
  // DB/sync chatter → quiet top-right dot (not a popup toast).
  if (!opts.forceToast && !opts.undo && syncStateFromMessage(text)) {
    setDbStatusMessage(text);
    return;
  }
  if (!els.actionToast || !els.actionToastMsg) {
    console.info('[status]', text);
    return;
  }
  if (statusTimer) clearTimeout(statusTimer);
  // One confirmation per save: a descriptive action toast replaces the popup.
  if (syncPopupThisTurn) hideSyncSavedPopup();
  undoHandler = typeof opts.undo === 'function' ? opts.undo : null;
  if (undoHandler) {
    lastUndoAction = { run: undoHandler, label: text };
  }
  updateUndoFab();
  els.actionToastMsg.textContent = text;
  if (els.actionToastUndo) {
    els.actionToastUndo.hidden = !undoHandler;
  }
  els.actionToast.hidden = false;
  requestAnimationFrame(() => els.actionToast?.classList.add('visible'));
  const ms = Number.isFinite(opts.ms) ? opts.ms : undoHandler ? 5200 : 2800;
  statusTimer = setTimeout(() => hideActionToast(), ms);
}

function canUndo() {
  return Boolean(undoHandler || lastUndoAction?.run);
}

function updateUndoFab() {
  const btn = els.undoFabBtn;
  if (!btn) return;
  // Calendar has its own bottom toolbar (Today / zoom); keep undo off that sheet
  const show = state.view === 'list';
  btn.hidden = !show;
  btn.disabled = !canUndo();
  btn.setAttribute('aria-disabled', btn.disabled ? 'true' : 'false');
  if (lastUndoAction?.label) {
    btn.title = `เลิกทำ: ${lastUndoAction.label}`;
  } else {
    btn.title = 'เลิกทำล่าสุด';
  }
}

function runUndo() {
  const fn = undoHandler || lastUndoAction?.run;
  hideActionToast();
  lastUndoAction = null;
  updateUndoFab();
  if (fn) fn();
}

function autosave() {
  if (!requireSyncReady()) return;
  markLocalEditSinceAdopt();
  saveManager.scheduleSave(() => state.notesData);
  refreshNoteNotifications();
  scheduleUserContextRefresh();
  flashEditorSaveDot();
}

let editorSaveDotTimer = null;
function flashEditorSaveDot() {
  if (state.view !== 'editor' || !els.editorSaveDot) return;
  els.editorSaveDot.hidden = false;
  if (editorSaveDotTimer) clearTimeout(editorSaveDotTimer);
  editorSaveDotTimer = setTimeout(() => {
    hideEditorSaveDot();
  }, 1600);
}

function hideEditorSaveDot() {
  if (editorSaveDotTimer) {
    clearTimeout(editorSaveDotTimer);
    editorSaveDotTimer = null;
  }
  if (els.editorSaveDot) els.editorSaveDot.hidden = true;
}

let userContextTimer = null;
function scheduleUserContextRefresh() {
  if (userContextTimer) clearTimeout(userContextTimer);
  userContextTimer = setTimeout(() => {
    refreshUserContextLazy(state.notesData).catch((err) => {
      console.warn('user context refresh failed', err);
    });
  }, 900);
}

async function fillAiContextPreview() {
  if (!els.aiContextPreview) return;
  try {
    const m = await loadUserContextMod();
    const learned = m.loadUserContextMd() || m.refreshUserContext(state.notesData).md;
    els.aiContextPreview.textContent =
      m.composeAiMemoryMd(learned, state.settings) || '(ยังไม่มีความจำ)';
  } catch {
    els.aiContextPreview.textContent = '(ยังไม่มีความจำ)';
  }
}

async function currentAiMemoryMd() {
  try {
    const m = await loadUserContextMod();
    const learned = m.loadUserContextMd() || m.refreshUserContext(state.notesData).md;
    return m.composeAiMemoryMd(learned, state.settings);
  } catch {
    return '';
  }
}

function renderAiTagRulesList() {
  const list = els.aiTagRulesList;
  if (!list) return;
  const rules = normalizeAiTagRules(state.settings.aiTagRules);
  state.settings.aiTagRules = rules;
  list.innerHTML = '';
  if (!rules.length) {
    const empty = document.createElement('p');
    empty.className = 'settings-hint';
    empty.style.margin = '0';
    empty.textContent = 'ยังไม่มีกฎ — เพิ่มด้านล่างได้';
    list.appendChild(empty);
    return;
  }
  rules.forEach((rule) => {
    const row = document.createElement('div');
    row.className = 'ai-tag-rule-row';
    const body = document.createElement('div');
    body.className = 'ai-tag-rule-body';
    const kw = document.createElement('p');
    kw.className = 'ai-tag-rule-keywords';
    kw.textContent = rule.keywords.join(', ');
    const tag = document.createElement('p');
    tag.className = 'ai-tag-rule-tag';
    tag.textContent = `→ ${rule.tagName}`;
    body.append(kw, tag);
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'ai-tag-rule-remove';
    rm.setAttribute('aria-label', 'ลบกฎ');
    rm.textContent = '×';
    rm.addEventListener('click', () => {
      state.settings.aiTagRules = normalizeAiTagRules(
        (state.settings.aiTagRules || []).filter((r) => r.id !== rule.id),
      );
      saveSettings(state.settings);
      renderAiTagRulesList();
      fillAiContextPreview();
    });
    row.append(body, rm);
    list.appendChild(row);
  });
}

function fillAiTagRuleDatalist() {
  const dl = els.aiTagRuleTagList;
  if (!dl) return;
  dl.innerHTML = '';
  (state.notesData.tags || []).forEach((t) => {
    const opt = document.createElement('option');
    opt.value = t.name;
    dl.appendChild(opt);
  });
}

function persistAiProfileFromUi() {
  if (!els.aiProfile) return;
  const next = normalizeAiProfile(els.aiProfile.value);
  if (next === (state.settings.aiProfile || '')) return;
  state.settings.aiProfile = next;
  saveSettings(state.settings);
  fillAiContextPreview();
}

function addAiTagRuleFromForm(event) {
  event?.preventDefault?.();
  const keywordsText = String(els.aiTagRuleKeywords?.value || '');
  const tagName = String(els.aiTagRuleTag?.value || '').trim();
  const keywords = keywordsText
    .split(/[,،、|/]+/)
    .map((k) => k.trim())
    .filter(Boolean);
  if (!tagName || !keywords.length) {
    setStatus('ใส่คำสำคัญและชื่อแท็กก่อน');
    return;
  }
  const next = normalizeAiTagRules([
    ...(state.settings.aiTagRules || []),
    { id: `r-${Date.now()}`, tagName, keywords },
  ]);
  state.settings.aiTagRules = next;
  saveSettings(state.settings);
  if (els.aiTagRuleKeywords) els.aiTagRuleKeywords.value = '';
  if (els.aiTagRuleTag) els.aiTagRuleTag.value = '';
  renderAiTagRulesList();
  fillAiContextPreview();
  setStatus(`เพิ่มกฎ → ${tagName}`);
}

function noteIsEmpty(note) {
  return (
    !(note.title || '').trim() &&
    !(note.content || '').trim() &&
    !(Array.isArray(note.attachments) && note.attachments.length)
  );
}

function flushEditorToState() {
  if (state.view !== 'editor') return;
  if (state.activeNotepadId) {
    flushNotepadToState();
    autosave();
    return;
  }
  if (!state.activeNoteId) return;
  persistLocalChanges();
  const note = getActiveNote();
  // A brand-new note is not persisted until it actually has a title/content.
  if (note && state.draftNoteId === note.id) {
    if (noteIsEmpty(note)) return;
    state.draftNoteId = null;
  }
  autosave();
}

function applyCardDensity() {
  const unit = densityToCssUnit(FIXED_UI.cardDensity);
  els.listView?.style.setProperty('--card-density', String(unit));
}

function applyDockScale() {
  const scale = dockScaleToCss(FIXED_UI.dockScale);
  const lift = dockOffsetYToLiftPx(FIXED_UI.dockOffsetY);
  if (els.filterDock) {
    els.filterDock.style.setProperty('--dock-scale', String(scale));
    els.filterDock.style.setProperty('--dock-lift', `${lift}px`);
  }
  applyDockOffset();
  requestAnimationFrame(applyDockOffset);
}

function applyTheme() {
  document.body.classList.add('light');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', '#e8f0ea');
  applyBoxColors();
  applyCalorieTones();
  applyAppIcon(state.settings?.appIconId);
}

function applyBoxColors() {
  const prio = { ...DEFAULT_PRIORITY_COLORS };
  const due = { ...DEFAULT_DUE_COLORS };
  state.settings.priorityColors = prio;
  state.settings.dueColors = due;
  const root = document.documentElement;
  root.style.setProperty('--prio-normal', prio.normal);
  root.style.setProperty('--prio-important', prio.important);
  root.style.setProperty('--prio-urgent', prio.urgent);
  root.style.setProperty('--prio-critical', prio.critical);
  root.style.setProperty('--due-far', due.far);
  root.style.setProperty('--due-mid', due.mid);
  root.style.setProperty('--due-near', due.near);
  root.style.setProperty('--due-today', due.today);
  root.style.setProperty('--due-overdue', due.overdue);
}

function calorieToneTargets() {
  return [
    document.documentElement,
    document.body,
    document.getElementById('calorie-view'),
    document.querySelector('.calorie-table'),
    document.getElementById('tone-settings-row'),
  ].filter(Boolean);
}

function applyCalorieTones() {
  const prev = state.settings?.calorieTones;
  const tones = normalizeCalorieTones(prev);
  if (state.settings) {
    const dirty = !prev
      || prev.eat !== tones.eat
      || prev.burn !== tones.burn
      || prev.empty !== tones.empty
      || prev.line !== tones.line;
    state.settings.calorieTones = tones;
    if (dirty) saveSettings(state.settings);
  }
  const vars = calorieToneCssVars(tones);
  calorieToneTargets().forEach((el) => {
    Object.entries(vars).forEach(([key, value]) => {
      el.style.setProperty(key, value);
    });
  });
  if (els.calorieToneEat && document.activeElement !== els.calorieToneEat) {
    els.calorieToneEat.value = tones.eat;
  }
  if (els.calorieToneBurn && document.activeElement !== els.calorieToneBurn) {
    els.calorieToneBurn.value = tones.burn;
  }
  if (els.calorieToneEmpty && document.activeElement !== els.calorieToneEmpty) {
    els.calorieToneEmpty.value = tones.empty;
  }
  if (els.calorieToneLine && document.activeElement !== els.calorieToneLine) {
    els.calorieToneLine.value = tones.line;
  }
  // Live swatches in Settings so the user sees the change immediately.
  document.querySelectorAll('[data-tone-swatch]').forEach((node) => {
    const key = node.getAttribute('data-tone-swatch');
    if (key && tones[key]) node.style.background = tones[key];
  });
}

function persistCalorieTonesFromUi({ reset = false } = {}) {
  const next = reset
    ? { ...DEFAULT_CALORIE_TONES }
    : normalizeCalorieTones({
      eat: els.calorieToneEat?.value,
      burn: els.calorieToneBurn?.value,
      empty: els.calorieToneEmpty?.value,
      line: els.calorieToneLine?.value,
    });
  state.settings.calorieTones = next;
  saveSettings(state.settings);
  // Re-read from disk to prove persistence round-trip.
  state.settings.calorieTones = normalizeCalorieTones(loadSettings().calorieTones);
  applyCalorieTones();
}

function applyFilterOrder() {
  const cluster = els.filterDockFilters;
  if (!cluster) return;
  const order = normalizeFilterOrder(FIXED_UI.filterOrder);
  state.settings.filterOrder = order;
  order.forEach((id) => {
    const el = cluster.querySelector(`.filter-dd[data-filter="${CSS.escape(id)}"]`);
    if (el) cluster.appendChild(el);
  });
}

function getNotifyPrefs() {
  return normalizeNotifyPrefs(
    state.settings.notifyPrefs,
    state.settings.notificationsEnabled,
  );
}

function persistNotifyPrefs(patch = {}) {
  const next = normalizeNotifyPrefs(
    { ...getNotifyPrefs(), ...patch },
    state.settings.notificationsEnabled,
  );
  state.settings.notifyPrefs = next;
  state.settings.notificationsEnabled = next.enabled;
  saveSettings(state.settings);
  applyNotifySettingsUi();
  refreshNoteNotifications();
}

function refreshNoteNotifications() {
  /* calorie-only: task notifications retired */
}

function renderNotifyTagChips() {
  if (!els.notifyTagChips) return;
  const prefs = getNotifyPrefs();
  const selected = new Set(prefs.tagIds || []);
  const tags = orderedFilterTags();
  els.notifyTagChips.innerHTML = '';
  if (!tags.length) {
    const empty = document.createElement('span');
    empty.className = 'settings-hint';
    empty.style.margin = '0';
    empty.textContent = 'ยังไม่มีแท็ก';
    els.notifyTagChips.appendChild(empty);
    return;
  }
  tags.forEach((tag) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `notify-tag-chip${selected.has(tag.id) ? ' active' : ''}`;
    btn.style.setProperty('--tag', safeTagColor(tag.color));
    btn.textContent = tag.name;
    btn.addEventListener('click', () => {
      const cur = new Set(getNotifyPrefs().tagIds || []);
      if (cur.has(tag.id)) cur.delete(tag.id);
      else cur.add(tag.id);
      persistNotifyPrefs({ tagIds: [...cur] });
    });
    els.notifyTagChips.appendChild(btn);
  });
}

function applyNotifySettingsUi() {
  const prefs = getNotifyPrefs();
  const on = Boolean(prefs.enabled);
  els.notifyOffBtn?.classList.toggle('active', !on);
  els.notifyOnBtn?.classList.toggle('active', on);
  if (els.notifyOptions) els.notifyOptions.hidden = !on;

  if (els.notifyLabel && document.activeElement !== els.notifyLabel) {
    els.notifyLabel.value = prefs.label || 'แคลโน้ต';
  }
  if (els.notifyEarly) els.notifyEarly.value = String(prefs.earlyMinutes || 0);
  if (els.notifyMinPriority) els.notifyMinPriority.value = prefs.minPriority || 'normal';
  if (els.notifyMonthPresets && document.activeElement !== els.notifyMonthPresets) {
    els.notifyMonthPresets.value = getMonthPresets().join(', ');
  }

  document.querySelectorAll('[data-notify-sound]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.notifySound === (prefs.sound ? '1' : '0'));
  });
  document.querySelectorAll('[data-notify-vibrate]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.notifyVibrate === (prefs.vibrate ? '1' : '0'));
  });
  document.querySelectorAll('[data-notify-preview]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.notifyPreview === prefs.preview);
  });
  document.querySelectorAll('[data-notify-persistent]').forEach((btn) => {
    btn.classList.toggle(
      'active',
      btn.dataset.notifyPersistent === (prefs.persistent ? '1' : '0'),
    );
  });

  renderNotifyTagChips();

  if (!els.notifyHint) return;
  els.notifyHint.textContent = 'โหมดแคลอรี่ไม่ใช้แจ้งเตือนงาน';
}

async function setNotificationsEnabled(enabled) {
  persistNotifyPrefs({ enabled: false });
  setStatus('โหมดแคลอรี่ไม่ใช้แจ้งเตือนงาน');
  applyNotifySettingsUi();
}

function barWrapper(bar) {
  return document.querySelector(`.movable-bar[data-bar="${bar}"]`);
}

function applyBarThickness() {
  const bt = FIXED_UI.barThickness;
  ['sort', 'tag', 'priority', 'recurrence'].forEach((bar) => {
    const wrap = barWrapper(bar);
    if (!wrap) return;
    const vars = thicknessStyleVars(bt[bar] || 0);
    Object.entries(vars).forEach(([key, value]) => {
      wrap.style.setProperty(key, value);
    });
    const inner = wrap.querySelector(
      '.sort-bar, .tag-filter-bar, .priority-filter-bar, .recurrence-filter-bar',
    );
    if (inner) {
      Object.entries(vars).forEach(([key, value]) => {
        inner.style.setProperty(key, value);
      });
    }
  });
}

function openDrawer() {
  els.drawer?.classList.add('open');
  els.drawerBackdrop?.classList.add('open');
  els.groupNavBtn?.classList.add('active');
}

function closeDrawer() {
  els.drawer?.classList.remove('open');
  els.drawerBackdrop?.classList.remove('open');
  els.groupNavBtn?.classList.remove('active');
}

function isDrawerOpen() {
  return Boolean(els.drawer?.classList.contains('open'));
}

function toggleDrawer() {
  if (isDrawerOpen()) closeDrawer();
  else openDrawer();
}

function getActiveNote() {
  return state.notesData.notes.find((note) => note.id === state.activeNoteId) || null;
}

function getNoteById(noteId) {
  return state.notesData.notes.find((note) => note.id === noteId) || null;
}

function persistLocalChanges() {
  const note = getActiveNote();
  if (!note) return;
  markLocalEditSinceAdopt();

  const updated = updateNote(note, {
    title: els.noteTitle.value,
    content: els.noteContent.value,
    scheduledAt: fromDatetimeLocalValue(els.noteSchedule.value),
    recurrence: normalizeRecurrence(note.recurrence),
    remindBefore: normalizeRemindBefore(els.noteRemindBefore?.value),
    notifyRepeat: normalizeNotifyRepeat(els.noteNotifyRepeat?.value),
  });

  state.notesData = updateNoteInData(state.notesData, updated);
  updateNotifyDetailsPreview();
}

function updateNotifyDetailsPreview() {
  if (!els.noteNotifyPreview) return;
  const hasSchedule = Boolean(els.noteSchedule?.value);
  const remind = normalizeRemindBefore(els.noteRemindBefore?.value);
  const repeat = normalizeNotifyRepeat(els.noteNotifyRepeat?.value);
  if (!hasSchedule) {
    els.noteNotifyPreview.textContent = 'ตั้งวันที่ก่อน';
    return;
  }
  const parts = [];
  parts.push(remindBeforeLabel(remind));
  if (repeat !== 'none') parts.push(notifyRepeatLabel(repeat));
  else parts.push('ครั้งเดียว');
  els.noteNotifyPreview.textContent = parts.join(' · ');
}

function commitData(newData) {
  state.notesData = newData;
  autosave();
  renderNotesList();
  renderEditorTags();
  renderTagManager();
  refreshNoteNotifications();
}

function isNoteMode() {
  return state.appMode === 'note';
}

function isCalendarMode() {
  return state.appMode === 'calendar';
}

function isCalorieMode() {
  return state.appMode === 'calorie';
}

function notesForCurrentGroup() {
  // งานหลัก: all task notes (workspaces no longer split the work board)
  return filterNotesByStatus(state.notesData.notes, state.listGroup);
}

function ensureCaloriePayload() {
  const cal = normalizeCalorie(state.notesData.calorie);
  if (state.notesData.calorie !== cal) {
    state.notesData = { ...state.notesData, calorie: cal };
  }
  return cal;
}

function persistCalorie(nextCalorie, { status = '', fullRender = false, immediate = true, skipSheetStamp = false } = {}) {
  if (!requireSyncReady()) return false;
  markLocalEditSinceAdopt();
  const prevCalorie = state.notesData?.calorie;
  const prevCols = mealColumnCount(prevCalorie);
  const now = nowIso();
  // Stamp calorie.updatedAt (meal/day edits) and, separately, profileAt when a
  // profile/goal field changed — so a meal edit on one device never clobbers
  // height/sex/goals set on the other, and vice versa.
  const profileChanged = calorieProfileChanged(prevCalorie, nextCalorie);
  const profileAt = profileChanged
    ? now
    : (prevCalorie?.profileAt || nextCalorie?.profileAt || '');
  const prevTree = prevCalorie?.muscleTree;
  const muscleTree = nextCalorie?.muscleTree && nextCalorie.muscleTree !== prevTree
    ? stampMuscleTreeChanges(prevTree, nextCalorie.muscleTree)
    : nextCalorie?.muscleTree;
  // normalizeCalorie normalizes logbook below.
  const logbook = nextCalorie?.logbook != null
    ? nextCalorie.logbook
    : prevCalorie?.logbook;
  const freqMeals = guardFreqList(
    prevCalorie?.freqMeals,
    nextCalorie?.freqMeals,
    nextCalorie?.freqMealsClearedAt,
  );
  const freqMus = guardFreqList(
    prevCalorie?.freqMus,
    nextCalorie?.freqMus,
    nextCalorie?.freqMusClearedAt,
  );
  const sheetUpdatedAt = skipSheetStamp
    ? (prevCalorie?.updatedAt || nextCalorie?.updatedAt || '')
    : now;
  const stamped = normalizeCalorie({
    ...nextCalorie,
    muscleTree,
    logbook,
    freqMeals,
    freqMus,
    freqMealsClearedAt: nextCalorie?.freqMealsClearedAt || prevCalorie?.freqMealsClearedAt || '',
    freqMusClearedAt: nextCalorie?.freqMusClearedAt || prevCalorie?.freqMusClearedAt || '',
    updatedAt: sheetUpdatedAt,
    profileAt,
  });
  state.notesData = {
    ...state.notesData,
    calorie: stamped,
    updatedAt: now,
  };
  // Local-first: disk sync from memory immediately, confirm, then paint from memory.
  let savedLocal = false;
  try {
    saveNotes(state.notesData);
    savedLocal = true;
    writeLogbookShadow(stamped.logbook);
  } catch (e) {
    if (isQuotaError(e)) setStatus('พื้นที่เครื่องเต็ม — ข้อมูลยังไม่ถูกบันทึก', { forceToast: true, ms: 6000 });
  }

  // Mid-flush: enqueue so leftover ops ride the finally follow-up flush;
  // saveNow would race the in-flight commit and drop the meal on adopt.
  const queueOnly = !state.cloudHydrated || !navigator.onLine || !state.authUser || !!pendingFlushInFlight;
  if (queueOnly) {
    const ops = diffCalorieToPendingOps(prevCalorie, stamped);
    if (ops.length) {
      try {
        enqueuePendingWrites(ops);
        // Record op ids on local calorie.opLog now so a later merge+replay
        // cannot double-apply the same appendMeal (hasAppliedOp skips them).
        const withLog = markPendingOpsApplied(stamped, ops);
        if (withLog !== stamped) {
          state.notesData = { ...state.notesData, calorie: withLog };
          saveNotes(state.notesData);
        }
      } catch (e) {
        savedLocal = false;
        if (isQuotaError(e)) setStatus('พื้นที่เครื่องเต็ม — ข้อมูลยังไม่ถูกบันทึก', { forceToast: true, ms: 6000 });
      }
    }
    refreshPendingSyncBadge();
  } else {
    // Cloud queue resolves getNotesData() at write time (never a stale snap).
    if (immediate) {
      void saveManager.saveNow(() => state.notesData).catch(() => false);
    } else {
      saveManager.scheduleSave(() => state.notesData);
    }
  }

  // Confirm from the local write; status adds detail (quiet ones → sync dot).
  if (savedLocal) showSyncSavedPopup();
  if (status) setStatus(status);
  if (!isCalorieMode()) return true;
  if (state.caloriePane === 'health') {
    paintCalorieHealthSheet(ensureCaloriePayload());
  } else if (state.caloriePane === 'muscle') {
    paintMuscleSheet();
  } else if (state.caloriePane === 'hormone') {
    // Don't wipe an open add/edit draft on incidental persist repaint.
    if (!isHormoneFormOpen()) paintHormoneSheet();
  } else {
    const nextCols = mealColumnCount(state.notesData.calorie);
    const needFull = fullRender || nextCols !== prevCols;
    if (needFull) renderCalorieSheet({ preserveScroll: true });
    else refreshCalorieDerived();
  }
  return true;
}

/** Persist a next logbook via the shared calorie path (hormone UI). */
function persistLogbook(nextLogbook, { status = '' } = {}) {
  const sheet = ensureCaloriePayload();
  return persistCalorie(
    withLogbook(sheet, nextLogbook),
    { status, fullRender: false, immediate: true, skipSheetStamp: true },
  );
}

/** Read body-profile / goals from Settings inputs (invalid/empty = keep sheet). */
function readCalorieProfileFromUi(sheet) {
  const pfRaw = String(els.calorieProteinFactor?.value || '').trim();
  const heightRaw = String(els.calorieHeight?.value || '').trim();
  const pf = pfRaw === '' ? NaN : Number(pfRaw);
  const height = heightRaw === '' ? NaN : Number(heightRaw);
  const birthDate = String(els.calorieBirthdate?.value || '').trim();
  const sex = els.calorieSex?.value === 'female' ? 'female' : 'male';
  const goalWaistRaw = String(els.calorieGoalWaist?.value || '').trim();
  const goalWeightRaw = String(els.calorieGoalWeight?.value || '').trim();
  const goalWaistCm = goalWaistRaw === '' ? null : Number(goalWaistRaw);
  const goalWeightKg = goalWeightRaw === '' ? null : Number(goalWeightRaw);
  const heightOk = Number.isFinite(height) && height >= 100 && height <= 250;
  const pfOk = Number.isFinite(pf) && pf >= 0.5 && pf <= 4;
  const goalMode = normalizeGoalMode(els.calorieGoalMode?.value || sheet.goalMode);
  const bfRaw = String(els.calorieBodyFat?.value || '').trim();
  const bodyFatPct = bfRaw === '' ? null : Number(bfRaw);
  const tdeePfRaw = String(els.calorieTdeeProtein?.value || '').trim();
  const tdeePf = tdeePfRaw === '' ? NaN : Number(tdeePfRaw);
  const tdeePfOk = Number.isFinite(tdeePf) && tdeePf >= 0.5 && tdeePf <= 4;
  const fixedKcalRaw = String(els.calorieFixedKcal?.value || '').trim();
  const fixedProtRaw = String(els.calorieFixedProt?.value || '').trim();
  const fixedCarbRaw = String(els.calorieFixedCarb?.value || '').trim();
  const fixedFatRaw = String(els.calorieFixedFat?.value || '').trim();
  // Empty = cleared on purpose; out of the field's min/max = typo, keep the saved value.
  const optional = (raw, min, max, prev) => {
    if (raw === '') return null;
    const n = Number(raw);
    return Number.isFinite(n) && n >= min && n <= max ? n : prev ?? null;
  };
  const birthOk = /^\d{4}-\d{2}-\d{2}$/.test(birthDate)
    && (() => {
      const age = ageFromBirthDate(birthDate, new Date());
      return Number.isFinite(age) && age >= 10 && age <= 110;
    })();
  return {
    ...sheet,
    proteinFactor: pfOk ? pf : sheet.proteinFactor,
    heightCm: heightOk ? height : sheet.heightCm,
    birthDate: birthOk ? birthDate : sheet.birthDate,
    sex,
    goalWaistCm: optional(goalWaistRaw, 40, 200, sheet.goalWaistCm),
    goalWeightKg: optional(goalWeightRaw, 30, 300, sheet.goalWeightKg),
    goalMode,
    bodyFatPct: optional(bfRaw, 3, 60, sheet.bodyFatPct),
    activityLevel: els.calorieActivity?.value || sheet.activityLevel || 'moderate',
    tdeeBias: els.calorieTdeeBias?.value || sheet.tdeeBias || 'maintain',
    tdeeProteinFactor: tdeePfOk ? tdeePf : sheet.tdeeProteinFactor,
    fixedKcal: optional(fixedKcalRaw, 800, 6000, sheet.fixedKcal),
    fixedProtG: optional(fixedProtRaw, 1, 400, sheet.fixedProtG),
    fixedCarbG: optional(fixedCarbRaw, 0, 800, sheet.fixedCarbG),
    fixedFatG: optional(fixedFatRaw, 0, 300, sheet.fixedFatG),
  };
}

function calorieProfileChanged(before, after) {
  if (!before || !after) return true;
  return (
    before.heightCm !== after.heightCm
    || before.proteinFactor !== after.proteinFactor
    || before.birthDate !== after.birthDate
    || before.sex !== after.sex
    || before.goalWaistCm !== after.goalWaistCm
    || before.goalWeightKg !== after.goalWeightKg
    || before.goalMode !== after.goalMode
    || before.bodyFatPct !== after.bodyFatPct
    || before.activityLevel !== after.activityLevel
    || before.tdeeBias !== after.tdeeBias
    || before.tdeeProteinFactor !== after.tdeeProteinFactor
    || before.fixedKcal !== after.fixedKcal
    || before.fixedProtG !== after.fixedProtG
    || before.fixedCarbG !== after.fixedCarbG
    || before.fixedFatG !== after.fixedFatG
    || JSON.stringify(before.bodyFatEst || null) !== JSON.stringify(after.bodyFatEst || null)
  );
}

function syncGoalModeFields(sheet) {
  const mode = normalizeGoalMode(sheet?.goalMode);
  if (els.goalModeTdeeFields) els.goalModeTdeeFields.hidden = mode !== 'tdee';
  if (els.goalModeFixedFields) els.goalModeFixedFields.hidden = mode !== 'fixed';
  if (els.calorieProteinFactorRow) {
    els.calorieProteinFactorRow.hidden = mode !== 'classic';
  }
  paintTdeePreview(sheet);
}

function paintTdeePreview(sheet) {
  if (!els.calorieTdeePreview) return;
  const goals = resolveNutritionGoals(sheet, { date: toDateKey(), weight: lastKnownBody(sheet).weight });
  if (goals.mode !== 'tdee') {
    els.calorieTdeePreview.textContent = '';
    return;
  }
  if (goals.goalKcal == null) {
    els.calorieTdeePreview.textContent = goals.hint || 'TDEE —';
    return;
  }
  const pf = Number(goals.tdeeProteinFactor);
  const std = DEFAULT_TDEE_PROTEIN_FACTOR;
  let protBit = null;
  if (goals.goalProtG != null && Number.isFinite(pf)) {
    const delta = Math.round((pf - std) * 100) / 100;
    const deltaTxt = delta === 0
      ? 'มาตรฐาน'
      : (delta > 0 ? `+${delta} จากมาตรฐาน` : `${delta} จากมาตรฐาน`);
    protBit = `โปรตีน ${goals.goalProtG} ก (×${pf} · ${deltaTxt})`;
  }
  const bits = [
    `BMR ${goals.bmr ?? '—'}`,
    `TDEE ${goals.tdee}`,
    `เป้าแคล ${goals.goalKcal}`,
    protBit,
    goals.goalCarbG != null ? `คาร์บ ${goals.goalCarbG} ก` : null,
    goals.goalFatG != null ? `ไขมัน ${goals.goalFatG} ก` : null,
  ].filter(Boolean);
  els.calorieTdeePreview.textContent = bits.join(' · ');
}

/**
 * Save Settings profile/goals locally; cloud sync follows in the background.
 */
function flushCalorieProfileFromUi({ status = '', force = false } = {}) {
  const sheet = ensureCaloriePayload();
  const next = readCalorieProfileFromUi(sheet);
  if (!force && !calorieProfileChanged(sheet, next)) return false;
  persistCalorie(next, { status: status || '', fullRender: true, immediate: true });
  return true;
}

function calorieToneClass(n) {
  if (n == null || !Number.isFinite(n) || n === 0) return 'is-zero';
  return n > 0 ? 'is-pos' : 'is-neg';
}

function setDerivedCell(td, text, valueForTone = null, title = '') {
  if (!td) return;
  td.textContent = text == null ? '' : String(text);
  if (title) td.setAttribute('title', title);
  else td.removeAttribute('title');
  td.classList.remove('is-pos', 'is-neg', 'is-zero');
  if (valueForTone != null) td.classList.add(calorieToneClass(valueForTone));
}

function paintCalorieMonthTotals(monthKey) {
  const sheet = ensureCaloriePayload();
  const info = totalsForMonth(sheet, monthKey);
  state.calorieActiveMonth = info.monthKey;
  if (els.calorieTotals) {
    const wk = computeCalorieWeekSummary(sheet);
    const avg7 = wk.daysLogged ? Math.round(wk.balSum / wk.daysLogged) : null;
    els.calorieTotals.innerHTML = renderCalorieTotalsHtml(info.totals, {
      monthLabel: info.label,
      avg7,
    });
  }
  return info;
}

/** Pick month from the top-most visible day row while scrolling. */
function syncCalorieMonthFromScroll() {
  if (!els.calorieScroll || !els.calorieTbody) return;
  const scrollTop = els.calorieScroll.scrollTop;
  const headerH = els.calorieScroll.querySelector('thead')?.getBoundingClientRect?.().height || 20;
  const probe = scrollTop + headerH + 8;
  const rows = els.calorieTbody.querySelectorAll('tr.cal-day-a[data-month]');
  if (!rows.length) {
    paintCalorieMonthTotals(monthKeyFromDate(toDateKey()));
    return;
  }
  let active = rows[0].dataset.month;
  for (const tr of rows) {
    if (tr.offsetTop <= probe) active = tr.dataset.month || active;
    else break;
  }
  if (active && active !== state.calorieActiveMonth) {
    paintCalorieMonthTotals(active);
  }
}

function paintCalorieTableTbody(allRows, mealCols, { appendLoadHint = true } = {}) {
  if (!els.calorieTbody) return { hasMore: false };
  const sliced = sliceRowsByMonthCount(allRows, state.calorieTableMonthsLoaded);
  const hint = appendLoadHint && sliced.hasMore ? renderCalorieTableLoadHintHtml() : '';
  els.calorieTbody.innerHTML = renderCalorieRowsHtml(sliced.rows, toDateKey(), mealCols) + hint;
  fitMealInputWidths(els.calorieTbody);
  return sliced;
}

/** Scroll near bottom → load 3 more calendar months of day rows. */
function maybeLoadOlderCalorieMonths() {
  if (!els.calorieScroll || !els.calorieTbody || state.caloriePane === 'health') return;
  const { rows } = computeTotals(ensureCaloriePayload());
  const cur = sliceRowsByMonthCount(rows, state.calorieTableMonthsLoaded);
  if (!cur.hasMore) return;
  const el = els.calorieScroll;
  if (el.scrollTop + el.clientHeight < el.scrollHeight - 96) return;
  const prev = state.calorieTableMonthsLoaded;
  state.calorieTableMonthsLoaded = Math.min(
    cur.totalMonths,
    state.calorieTableMonthsLoaded + CAL_TABLE_LOAD_MONTHS,
  );
  if (state.calorieTableMonthsLoaded === prev) return;
  const scrollTop = el.scrollTop;
  const mealCols = mealColumnCount(ensureCaloriePayload());
  paintCalorieTableTbody(rows, mealCols);
  el.scrollTop = scrollTop;
  applyCalorieTones();
}

function syncCalorieProfileInputs(sheet) {
  if (els.calorieProteinFactor && document.activeElement !== els.calorieProteinFactor) {
    els.calorieProteinFactor.value = String(sheet.proteinFactor);
  }
  if (els.calorieHeight && document.activeElement !== els.calorieHeight) {
    els.calorieHeight.value = String(sheet.heightCm ?? '');
  }
  if (els.calorieBirthdate && document.activeElement !== els.calorieBirthdate) {
    els.calorieBirthdate.value = sheet.birthDate || '';
  }
  if (els.calorieAgeDisplay) {
    const age = ageFromBirthDate(sheet.birthDate, new Date());
    els.calorieAgeDisplay.textContent =
      age != null ? `อายุ ${age} ปี (จากวันเกิด)` : 'อายุ — ปี';
  }
  if (els.calorieSex && document.activeElement !== els.calorieSex) {
    els.calorieSex.value = sheet.sex === 'female' ? 'female' : 'male';
  }
  if (els.calorieGoalWaist && document.activeElement !== els.calorieGoalWaist) {
    els.calorieGoalWaist.value =
      sheet.goalWaistCm == null ? '' : String(sheet.goalWaistCm);
  }
  if (els.calorieGoalWeight && document.activeElement !== els.calorieGoalWeight) {
    els.calorieGoalWeight.value =
      sheet.goalWeightKg == null ? '' : String(sheet.goalWeightKg);
  }
  if (els.calorieGoalMode && document.activeElement !== els.calorieGoalMode) {
    els.calorieGoalMode.value = normalizeGoalMode(sheet.goalMode);
  }
  if (els.calorieBodyFat && document.activeElement !== els.calorieBodyFat) {
    els.calorieBodyFat.value = sheet.bodyFatPct == null ? '' : String(sheet.bodyFatPct);
  }
  if (els.calorieActivity && document.activeElement !== els.calorieActivity) {
    els.calorieActivity.value = sheet.activityLevel || 'moderate';
  }
  if (els.calorieTdeeBias && document.activeElement !== els.calorieTdeeBias) {
    els.calorieTdeeBias.value = sheet.tdeeBias || 'maintain';
  }
  if (els.calorieTdeeProtein && document.activeElement !== els.calorieTdeeProtein) {
    const pf = Number.isFinite(sheet.tdeeProteinFactor) ? sheet.tdeeProteinFactor : 2;
    els.calorieTdeeProtein.value = String(pf);
  }
  if (els.calorieFixedKcal && document.activeElement !== els.calorieFixedKcal) {
    els.calorieFixedKcal.value = sheet.fixedKcal == null ? '' : String(sheet.fixedKcal);
  }
  if (els.calorieFixedProt && document.activeElement !== els.calorieFixedProt) {
    els.calorieFixedProt.value = sheet.fixedProtG == null ? '' : String(sheet.fixedProtG);
  }
  if (els.calorieFixedCarb && document.activeElement !== els.calorieFixedCarb) {
    els.calorieFixedCarb.value = sheet.fixedCarbG == null ? '' : String(sheet.fixedCarbG);
  }
  if (els.calorieFixedFat && document.activeElement !== els.calorieFixedFat) {
    els.calorieFixedFat.value = sheet.fixedFatG == null ? '' : String(sheet.fixedFatG);
  }
  syncGoalModeFields(sheet);
}

function readHomePinsFromData(data = state.notesData) {
  const root = normalizeHomePins(data?.homePins);
  if (root.length) return root;
  return normalizeHomePins(data?.calorie?.homePins);
}

function getHomePins() {
  const fromCloud = readHomePinsFromData(state.notesData);
  if (fromCloud.length) return fromCloud;
  // One-time migrate: older builds stored pins only in local settings.
  if (!state.settings) state.settings = loadSettings();
  return normalizeHomePins(state.settings.calorieHomePins);
}

function homePinsFingerprint(data = state.notesData) {
  const pins = readHomePinsFromData(data);
  const at = data?.homePinsAt || data?.calorie?.homePinsAt || '';
  return `${at}|${pins.join(',')}`;
}

async function persistHomePins(pins) {
  const next = normalizeHomePins(pins);
  if (!requireSyncReady()) {
    setStatus('รอซิงค์ก่อนส่งกล่อง', { forceToast: true, ms: 1800 });
    return next;
  }
  markLocalEditSinceAdopt();
  const sheet = ensureCaloriePayload();
  const now = nowIso();
  // Root-level fields sync via Firestore; mirror into calorie for compatibility.
  state.notesData = normalizeNotesData({
    ...state.notesData,
    homePins: next,
    homePinsAt: now,
    updatedAt: now,
    calorie: {
      ...sheet,
      homePins: next,
      homePinsAt: now,
      updatedAt: now,
    },
  });
  try {
    saveNotes(state.notesData);
  } catch (e) {
    if (isQuotaError(e)) setStatus('พื้นที่เครื่องเต็ม — ข้อมูลยังไม่ถูกบันทึก', { forceToast: true, ms: 6000 });
  }
  // Callers show their own confirm toast; cloud push stays in the background.
  saveManager.saveNow(() => state.notesData).catch(() => {
    markCloudPending();
    refreshPendingSyncBadge();
  });
  // Clear legacy local-only copy so devices don't re-migrate stale pins.
  if (!state.settings) state.settings = loadSettings();
  if (Array.isArray(state.settings.calorieHomePins) && state.settings.calorieHomePins.length) {
    state.settings.calorieHomePins = [];
    saveSettings(state.settings);
  }
  if (state.caloriePane === 'log') paintCalorieDash(ensureCaloriePayload());
  return next;
}

function paintCalorieDash(sheet) {
  const el = els.calorieDash;
  if (!el) return;
  if (state.caloriePane === 'health') {
    el.hidden = true;
    return;
  }
  const days = normalizeCalorieTrendDays(
    state.calorieTrendDays ?? state.settings?.calorieTrendDays,
    7,
  );
  state.calorieTrendDays = days;
  // Migrate legacy settings pins into synced payload once.
  const cloudPins = readHomePinsFromData(state.notesData);
  if (!cloudPins.length) {
    if (!state.settings) state.settings = loadSettings();
    const legacy = normalizeHomePins(state.settings.calorieHomePins);
    if (legacy.length) {
      void persistHomePins(legacy);
      sheet = ensureCaloriePayload();
    }
  }
  const snap = computeHealthSnapshot(sheet, toDateKey(), days, {
    avgExpanded: state.bodyAvgExpanded,
  });
  el.hidden = false;
  el.setAttribute('aria-label', 'แนวโน้มหน้าแรก');
  el.innerHTML = renderHomeDashHtml(snap, getHomePins(), {
    rangeOpen: state.homeDashRangeOpen,
  });
  bindCalorieChartScrub(el);
  ensureHomePinSortable();
}

let homePinSortableReady = false;
function ensureHomePinSortable() {
  if (homePinSortableReady || !els.calorieDash) return;
  homePinSortableReady = true;
  initGridSortable(els.calorieDash, {
    gridSelector: '.cd-pin-grid',
    itemSelector: '[data-pin-id]',
    getItemId: (el) => el?.dataset?.pinId || '',
    ignoreSelector:
      'button, a, input, [data-cd-range-toggle], [data-cd-range], [data-calorie-action], [data-chs-chart], [data-avg-expand], .chs-chart-wrap, .chs-chart-svg, .chs-avg-expand',
    isEnabled: () => state.caloriePane === 'log' && isSyncReady() && Boolean(els.calorieDash && !els.calorieDash.hidden),
    onTap: (pinId) => {
      if (pinId === 'ex-poses' || pinId === 'ex-mus') {
        void openTodayExerciseEditor();
        return;
      }
      openHomePinMenu(pinId);
    },
    onReorder: (ids) => {
      const next = normalizeHomePins(ids);
      if (!next.length) return;
      const prev = getHomePins();
      if (prev.join(',') === next.join(',')) return;
      void persistHomePins(next).then(() => {
        setStatus('จัดเรียงแล้ว', { forceToast: true, ms: 1200 });
      });
    },
  });
}

let healthPinLongPressReady = false;
function ensureHealthPinLongPress() {
  if (healthPinLongPressReady || !els.calorieHealthSheet) return;
  healthPinLongPressReady = true;
  initLongPressTap(els.calorieHealthSheet, {
    itemSelector: '[data-pin-id]',
    getItemId: (el) => el?.dataset?.pinId || '',
    ignoreSelector:
      'button, a, input, textarea, select, [data-chs-range], [data-calorie-action], [data-chs-chart], [data-avg-expand], [data-bf-calibrate], [data-bf-mult], .chs-chart-wrap, .chs-chart-svg, .chs-avg-expand, .chs-bf-cal-btn',
    isEnabled: () => state.caloriePane === 'health' && Boolean(els.calorieHealthSheet && !els.calorieHealthSheet.hidden),
    onAction: (pinId) => openHealthPinMenu(pinId),
  });
}

function applyBodyFatMultiplier(kind, raw) {
  const sheet = ensureCaloriePayload();
  const est = normalizeBodyFatEst(sheet.bodyFatEst);
  const n = Number(raw);
  if (!Number.isFinite(n)) return;
  const clamped = Math.min(2, Math.max(0.5, Math.round(n * 1000) / 1000));
  if (kind === 'navy') est.navyMult = clamped;
  else est.rfmMult = clamped;
  persistCalorie({ ...sheet, bodyFatEst: est }, { status: 'อัปเดตตัวคูณแล้ว', fullRender: false });
  if (state.caloriePane === 'health') paintCalorieHealthSheet(ensureCaloriePayload());
}

function applyBodyFatCalibration(root) {
  const sheet = ensureCaloriePayload();
  const readingEl = root.querySelector('[data-bf-cal-reading]');
  const formulaEl = root.querySelector('[data-bf-cal-formula]');
  const reading = Number(readingEl?.value);
  const formula = formulaEl?.value === 'navy' ? 'navy' : 'rfm';
  const snap = computeHealthSnapshot(sheet, toDateKey(), state.calorieTrendDays || 7);
  const bf = snap.bodyFatEstimate;
  if (!bf) return;
  const cal = calibrateBodyFatMult({
    formula,
    heightCm: bf.heightCm,
    waistCm: bf.waist,
    neckCm: bf.neck,
    reading,
  });
  if (!cal) {
    setStatus('ใส่ค่าเครื่อง 3–60% และมีสะดือ/สูงครบ', { forceToast: true, ms: 2200 });
    return;
  }
  const est = normalizeBodyFatEst(sheet.bodyFatEst);
  if (formula === 'navy') est.navyMult = cal.mult;
  else est.rfmMult = cal.mult;
  est.calibrations = [
    ...(est.calibrations || []),
    {
      date: toDateKey(),
      formula,
      reading,
      raw: cal.raw,
      mult: cal.mult,
      at: nowIso(),
    },
  ].slice(-20);
  persistCalorie({ ...sheet, bodyFatEst: est }, {
    status: `ตั้ง ×${cal.mult} จากเครื่อง ${reading}%`,
    fullRender: false,
  });
  if (state.caloriePane === 'health') paintCalorieHealthSheet(ensureCaloriePayload());
}

function persistCalorieTrendDays(days) {
  const next = normalizeCalorieTrendDays(days, state.calorieTrendDays);
  state.calorieTrendDays = next;
  if (!state.settings) state.settings = loadSettings();
  if (state.settings.calorieTrendDays === next) return next;
  state.settings.calorieTrendDays = next;
  saveSettings(state.settings);
  return next;
}

function showPinActionMenu(items) {
  if (!els.noteContextMenu || !els.noteContextOverlay) return;
  closeContextMenu();
  closeConfirm();
  state.contextNoteId = null;
  els.noteContextMenu.innerHTML = '';
  items.forEach((item) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `context-menu-item${item.danger ? ' danger' : ''}`;
    btn.textContent = item.label;
    btn.addEventListener('click', () => {
      closeContextMenu();
      item.action();
    });
    els.noteContextMenu.appendChild(btn);
  });
  els.noteContextOverlay.hidden = false;
  positionContextMenu(els.noteContextMenu);
  clearUiTextSelection();
}

function pinWidgetToHome(pinId) {
  const id = String(pinId || '').trim();
  if (!id) return;
  const pins = getHomePins();
  if (pins.includes(id)) {
    setStatus('มีในหน้าแรกแล้ว', { forceToast: true, ms: 1600 });
    return;
  }
  void persistHomePins([...pins, id]).then(() => {
    setStatus(`ส่ง ${homePinLabel(id)} แล้ว`, { forceToast: true, ms: 1400 });
  });
}

function unpinWidgetFromHome(pinId) {
  const id = String(pinId || '').trim();
  if (!id) return;
  const next = getHomePins().filter((p) => p !== id);
  void persistHomePins(next).then(() => {
    setStatus('นำออกแล้ว', { forceToast: true, ms: 1400 });
  });
}

function openHealthPinMenu(pinId) {
  const id = String(pinId || '').trim();
  if (!id) return;
  const label = homePinLabel(id) || 'กล่องนี้';
  const pinned = getHomePins().includes(id);
  showPinActionMenu([
    {
      id: 'pin',
      label: pinned ? 'มีในหน้าแรกแล้ว' : 'ส่งไปหน้าแรก',
      action: () => {
        if (pinned) {
          setStatus('มีในหน้าแรกแล้ว', { forceToast: true, ms: 1400 });
          return;
        }
        pinWidgetToHome(id);
      },
    },
  ]);
}

function openHomePinMenu(pinId) {
  const id = String(pinId || '').trim();
  if (!id) return;
  const label = homePinLabel(id) || 'กล่องนี้';
  showPinActionMenu([
    {
      id: 'unpin',
      label: `นำออก · ${label}`,
      danger: true,
      action: () => unpinWidgetFromHome(id),
    },
  ]);
}

function paintCalorieHealthSheet(sheet) {
  const el = els.calorieHealthSheet;
  if (!el) return;
  if (state.caloriePane !== 'health') {
    el.hidden = true;
    return;
  }
  const days = normalizeCalorieTrendDays(
    state.calorieTrendDays ?? state.settings?.calorieTrendDays,
    7,
  );
  state.calorieTrendDays = days;
  const snap = computeHealthSnapshot(sheet, toDateKey(), days, {
    avgExpanded: state.bodyAvgExpanded,
  });
  el.hidden = false;
  const focusedSearch = document.activeElement?.matches?.('[data-tr-search]') && el.contains(document.activeElement)
    ? document.activeElement
    : null;
  const searchSelection = focusedSearch
    ? [focusedSearch.selectionStart, focusedSearch.selectionEnd]
    : null;
  el.innerHTML = renderHealthSheetHtml(snap);
  mountHealthTrends(el, {
    getData: () => state.notesData?.calorie || sheet,
    getToday: () => toDateKey(),
  });
  if (searchSelection) {
    const input = el.querySelector('[data-tr-search]');
    if (input) {
      input.focus({ preventScroll: true });
      try { input.setSelectionRange(searchSelection[0], searchSelection[1]); } catch { /* ignore */ }
    }
  }
  bindCalorieChartScrub(el);
  ensureHealthPinLongPress();
}

function syncCaloriePaneButtons(pane) {
  [
    [els.dockCalorieLogBtn, 'log'],
    [els.dockCalorieMuscleBtn, 'muscle'],
    [els.dockCalorieHealthBtn, 'health'],
    [els.dockCalorieHormoneBtn, 'hormone'],
  ].forEach(([btn, id]) => {
    if (!btn) return;
    const on = (pane || 'log') === id;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}

function setCaloriePane(pane) {
  const next = pane === 'health'
    ? 'health'
    : pane === 'muscle'
      ? 'muscle'
      : pane === 'hormone'
        ? 'hormone'
        : 'log';
  const enteringMuscle = next === 'muscle' && state.caloriePane !== 'muscle';
  if (enteringMuscle) muscleDateCount = MUSCLE_DATE_COLS;
  state.caloriePane = next;
  if (next !== 'muscle') hideMusclePhotoPrompt();
  document.body.classList.toggle('calorie-health-pane', next === 'health');
  document.body.classList.toggle('calorie-muscle-pane', next === 'muscle');
  document.body.classList.toggle('calorie-hormone-pane', next === 'hormone');
  syncCaloriePaneButtons(next);

  if (els.calorieMuscleSheet) els.calorieMuscleSheet.hidden = next !== 'muscle';
  if (els.calorieHealthSheet) els.calorieHealthSheet.hidden = next !== 'health';
  if (els.calorieHormoneSheet) els.calorieHormoneSheet.hidden = next !== 'hormone';
  if (next !== 'hormone') clearHormoneCalendarLoadingFallback();

  if (next === 'health') {
    if (els.calorieTodayCard) els.calorieTodayCard.hidden = true;
    if (els.calorieDash) els.calorieDash.hidden = true;
    if (els.calorieScroll) els.calorieScroll.hidden = true;
    paintCalorieHealthSheet(ensureCaloriePayload());
    syncCalorieFabs();
  } else if (next === 'muscle') {
    if (els.calorieTodayCard) els.calorieTodayCard.hidden = true;
    if (els.calorieDash) els.calorieDash.hidden = true;
    if (els.calorieScroll) els.calorieScroll.hidden = true;
    paintMuscleSheet();
    syncCalorieFabs();
    if (enteringMuscle) startAckNotes('muscle');
  } else if (next === 'hormone') {
    if (els.calorieTodayCard) els.calorieTodayCard.hidden = true;
    if (els.calorieDash) els.calorieDash.hidden = true;
    if (els.calorieScroll) els.calorieScroll.hidden = true;
    paintHormoneSheet();
    syncCalorieFabs();
  } else {
    if (els.calorieScroll) els.calorieScroll.hidden = false;
    renderCalorieSheet();
    syncCalorieFabs();
  }
  applyDockOffset();
}

/** Display-only goal ratio: prefer locale grouping; fall back to compact k if pair would overflow. */
function formatGoalPair(eaten, goal, { digits = 0 } = {}) {
  const eFull = formatFullNumber(eaten ?? 0, { digits, group: true });
  const gFull = formatFullNumber(goal ?? 0, { digits, group: true });
  const pair = `${eFull} / ${gFull}`;
  // ~18 chars fits the goal column at 390; otherwise compact both sides.
  if (pair.length <= 18) return pair;
  const eC = formatCompactNumber(eaten ?? 0, { digits, tight: true });
  const gC = formatCompactNumber(goal ?? 0, { digits, tight: true });
  return `${eC} / ${gC}`;
}

function setGoalBar(barEl, fillEl, value, max) {
  if (!barEl) return;
  const v = Number.isFinite(value) ? Math.max(0, value) : 0;
  const m = Number.isFinite(max) && max > 0 ? max : 0;
  const pct = m > 0 ? Math.min(100, (v / m) * 100) : 0;
  barEl.setAttribute('aria-valuenow', String(Math.round(v)));
  barEl.setAttribute('aria-valuemax', String(Math.round(m || 0)));
  if (fillEl) fillEl.style.width = `${pct}%`;
}

/** Build 392: continuous goal ink — linear RGB between neighbouring stops. */
const GOAL_INK_KCAL = [
  [0, '#FFFFFF'], [0.5, '#FEF3C7'], [0.75, '#FEF0B4'],
  [0.9, '#FDE68A'], [1, '#FFE0B8'], [1.25, '#FFDAD3'],
];
const GOAL_INK_PROT = [
  [0, '#F0FDF4'], [0.5, '#DCFCE7'], [0.8, '#BBF7D0'], [1, '#9EF5B8'],
];
function round4(n) {
  return Math.round(Number(n) * 1e4) / 1e4;
}
function sampleGoalInk(stops, p) {
  if (!Array.isArray(stops) || !stops.length) return 'rgb(255, 255, 255)';
  const parse = (hex) => {
    const h = String(hex || '').replace('#', '');
    return [
      parseInt(h.slice(0, 2), 16),
      parseInt(h.slice(2, 4), 16),
      parseInt(h.slice(4, 6), 16),
    ];
  };
  let t = Number(p);
  if (!Number.isFinite(t)) t = stops[0][0];
  if (t <= stops[0][0]) {
    const [r, g, b] = parse(stops[0][1]);
    return `rgb(${r}, ${g}, ${b})`;
  }
  const last = stops[stops.length - 1];
  if (t >= last[0]) {
    const [r, g, b] = parse(last[1]);
    return `rgb(${r}, ${g}, ${b})`;
  }
  let i = 0;
  while (i < stops.length - 1 && stops[i + 1][0] < t) i += 1;
  const [p0, c0] = stops[i];
  const [p1, c1] = stops[i + 1];
  const f = p1 === p0 ? 0 : (t - p0) / (p1 - p0);
  const a = parse(c0);
  const b = parse(c1);
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * f)}, ${Math.round(a[1] + (b[1] - a[1]) * f)}, ${Math.round(a[2] + (b[2] - a[2]) * f)})`;
}

/**
 * Goal hero (build 375): big number = eaten (never signed-negative);
 * status เหลือ/เกิน/ถึงเป้าแล้ว outside #calorie-today-remain-kcal;
 * protein surplus never red / never is-over.
 */
function paintCalorieGoalHero(m, { useGoal, eatGoal }) {
  const addCal = Number.isFinite(m.addCal) ? m.addCal : 0;
  const prot = Number.isFinite(m.prot) ? m.prot : 0;
  const burn = m.bsum;
  const protTarget = m.protTarget;
  const hasKcalGoal = useGoal && eatGoal != null && Number.isFinite(eatGoal);
  const hasClassic = !useGoal && burn != null && Number.isFinite(burn);
  const hasProtGoal = protTarget != null && Number.isFinite(protTarget);
  const showHero = hasKcalGoal || hasClassic || hasProtGoal;
  if (els.calorieTodayRemain) els.calorieTodayRemain.hidden = !showHero;

  // —— Calories ——
  if (els.calorieTodayBal) {
    els.calorieTodayBal.classList.remove(
      'is-pos', 'is-neg', 'is-zero', 'is-empty', 'is-over-kcal',
    );
  }
  if (els.calorieTodayBalValue) {
    // Big number = eaten, never signed-negative.
    els.calorieTodayBalValue.textContent = formatFullNumber(addCal, { digits: 0, group: true })
      || formatCompactNumber(addCal, { digits: 0, tight: true })
      || '0';
    els.calorieTodayBalValue.title = formatTitleNumber(addCal, { digits: 0 });
    els.calorieTodayBalValue.classList.remove('is-over');
  }
  // remain-kcal mirrors eaten (no เหลือ) for 373 assertion / legacy readers.
  if (els.calorieTodayRemainKcal) {
    els.calorieTodayRemainKcal.classList.remove('is-over');
    els.calorieTodayRemainKcal.textContent = formatCompactNumber(addCal, {
      digits: 0,
      tight: addCal >= 1000,
      group: addCal < 1000,
    }) || '0';
    els.calorieTodayRemainKcal.title = formatTitleNumber(addCal, { digits: 0 });
  }

  const kcalDenom = hasKcalGoal ? eatGoal : (hasClassic ? burn : null);
  if (els.calorieTodayBal) {
    if (kcalDenom > 0) {
      const p = addCal / kcalDenom;
      els.calorieTodayBal.style.setProperty('--goal-p', String(round4(p)));
      els.calorieTodayBal.style.setProperty('--goal-ink', sampleGoalInk(GOAL_INK_KCAL, p));
    } else {
      els.calorieTodayBal.style.removeProperty('--goal-p');
      els.calorieTodayBal.style.removeProperty('--goal-ink');
    }
  }
  if (els.calorieTodayBalMeta) {
    if (kcalDenom != null) {
      els.calorieTodayBalMeta.textContent = formatGoalPair(addCal, kcalDenom, { digits: 0 });
    } else if (hasProtGoal) {
      els.calorieTodayBalMeta.textContent = '';
    } else {
      els.calorieTodayBalMeta.textContent = 'ใส่มื้อ / เบิร์นเพื่อดูดุล';
    }
  }
  setGoalBar(els.calorieTodayKcalBar, els.calorieTodayKcalBarFill, addCal, kcalDenom);

  if (els.calorieTodayKcalStatus) {
    els.calorieTodayKcalStatus.classList.remove('is-under', 'is-over-kcal', 'is-at');
    if (kcalDenom == null) {
      els.calorieTodayKcalStatus.textContent = '';
    } else {
      const delta = Math.round(addCal - kcalDenom);
      if (delta === 0) {
        els.calorieTodayKcalStatus.textContent = 'ถึงเป้าแล้ว';
        els.calorieTodayKcalStatus.classList.add('is-at');
        els.calorieTodayBal?.classList.add('is-zero');
      } else if (delta < 0) {
        const left = Math.abs(delta);
        const shown = formatCompactNumber(left, { digits: 0, tight: left >= 1000, group: left < 1000 });
        els.calorieTodayKcalStatus.textContent = `เหลือ ${shown}`;
        els.calorieTodayKcalStatus.classList.add('is-under');
        els.calorieTodayBal?.classList.add('is-neg');
      } else {
        const shown = formatCompactNumber(delta, { digits: 0, tight: delta >= 1000, group: delta < 1000 });
        els.calorieTodayKcalStatus.textContent = `เกิน ${shown}`;
        els.calorieTodayKcalStatus.classList.add('is-over-kcal');
        els.calorieTodayBal?.classList.add('is-over-kcal');
      }
    }
  }

  // —— Protein ——
  if (els.calorieTodayProt) {
    els.calorieTodayProt.classList.remove(
      'is-pos', 'is-neg', 'is-zero', 'is-empty', 'is-over',
    );
    if (protTarget > 0) {
      const p = prot / protTarget;
      els.calorieTodayProt.style.setProperty('--goal-p', String(round4(p)));
      els.calorieTodayProt.style.setProperty('--goal-ink', sampleGoalInk(GOAL_INK_PROT, p));
    } else {
      els.calorieTodayProt.style.removeProperty('--goal-p');
      els.calorieTodayProt.style.removeProperty('--goal-ink');
    }
  }
  if (els.calorieTodayProtValue) {
    els.calorieTodayProtValue.textContent = formatFullNumber(prot, { digits: 1, group: true })
      || formatCompactNumber(prot, { digits: 1, tight: true })
      || '0';
    els.calorieTodayProtValue.title = formatTitleNumber(prot, { digits: 1 });
  }
  if (els.calorieTodayRemainProt) {
    // Legacy mirror — never is-over for protein surplus.
    els.calorieTodayRemainProt.classList.remove('is-over');
    els.calorieTodayRemainProt.textContent = formatCompactNumber(prot, {
      digits: 1,
      tight: prot >= 1000,
      group: prot < 1000,
    }) || '0';
  }
  if (els.calorieTodayProtMeta) {
    if (hasProtGoal) {
      els.calorieTodayProtMeta.textContent = formatGoalPair(prot, protTarget, { digits: 1 });
    } else {
      els.calorieTodayProtMeta.textContent = '';
    }
  }
  // Bar fills to 100% when at/over goal (visual cap); aria keeps real eaten/max.
  if (hasProtGoal) {
    setGoalBar(els.calorieTodayProtBar, els.calorieTodayProtBarFill, Math.min(prot, protTarget), protTarget);
    if (els.calorieTodayProtBar) {
      els.calorieTodayProtBar.setAttribute('aria-valuenow', String(Math.round(prot)));
      els.calorieTodayProtBar.setAttribute('aria-valuemax', String(Math.round(protTarget)));
    }
  } else {
    setGoalBar(els.calorieTodayProtBar, els.calorieTodayProtBarFill, 0, 0);
  }

  if (els.calorieTodayProtStatus) {
    els.calorieTodayProtStatus.classList.remove('is-under', 'is-at', 'is-over');
    if (!hasProtGoal) {
      els.calorieTodayProtStatus.textContent = '';
      els.calorieTodayProt?.classList.add('is-empty');
    } else {
      const pRm = Number.isFinite(m.pRm) ? m.pRm : (prot - protTarget);
      if (pRm >= 0) {
        const extra = Math.round(Math.abs(pRm) * 10) / 10;
        els.calorieTodayProtStatus.textContent = extra > 0
          ? `ถึงเป้าแล้ว +${extra}`
          : 'ถึงเป้าแล้ว';
        els.calorieTodayProtStatus.classList.add('is-at');
        els.calorieTodayProt?.classList.add(extra > 0 ? 'is-pos' : 'is-zero');
      } else {
        const need = Math.round(Math.abs(pRm) * 10) / 10;
        els.calorieTodayProtStatus.textContent = `อีก ${need} ก.`;
        els.calorieTodayProtStatus.classList.add('is-under');
        els.calorieTodayProt?.classList.add('is-neg');
      }
    }
  }

  // Predicted kg — small line under bars (not a hero number).
  if (els.calorieTodayKgValue) {
    const blKg = m.blKg;
    if (blKg == null || !Number.isFinite(blKg)) {
      els.calorieTodayKgValue.textContent = '';
      els.calorieTodayKgValue.removeAttribute('title');
    } else {
      els.calorieTodayKgValue.textContent = `${formatCompactSigned(blKg, { digits: 2, tight: Math.abs(blKg) >= 100 })} กก`;
      els.calorieTodayKgValue.title = `${formatTitleNumber(blKg, { digits: 2, signed: true })} กก`;
    }
  }
}

/** Size meal <input>s from their value at paint — fit-content alone does not shrink inputs. */
function fitMealInputWidths(root = document) {
  const inputs = root.querySelectorAll?.('input[data-ctc-meal], input.cal-cell-meal')
    || [];
  inputs.forEach((input) => {
    const v = String(input.value || '');
    if (!v) {
      input.style.removeProperty('inline-size');
      input.style.removeProperty('width');
      input.removeAttribute('size');
      return;
    }
    // Never mutate value. Size from glyph count + pad + ≥3px iPhone slack.
    const ch = Math.max(v.length, 2);
    const padPx = input.classList.contains('cal-cell-meal') ? 12 : 18;
    input.style.inlineSize = `calc(${ch}ch + ${padPx}px)`;
    input.style.width = `calc(${ch}ch + ${padPx}px)`;
    input.setAttribute('size', String(ch));
  });
}

function paintCalorieTodayCard(rows, sheet) {
  const card = els.calorieTodayCard;
  if (!card) return;
  const todayKey = toDateKey();
  let row = rows.find((r) => r.date === todayKey);
  if (!row && rows.length) row = rows[0]; // newest day if today missing
  if (!row) {
    card.hidden = true;
    card.dataset.dayId = '';
    return;
  }
  card.hidden = false;
  card.dataset.dayId = row.id;
  card.dataset.dayDate = row.date || '';
  const isToday = row.date === todayKey;
  if (els.calorieTodayTitle) {
    els.calorieTodayTitle.textContent = isToday ? 'วันนี้' : 'วันล่าสุด';
  }
  if (els.calorieTodaySub) {
    els.calorieTodaySub.textContent = `${row.dateDisplay || formatDateDisplay(row.date)} · ${row.dayName || thaiDayName(row.date)}`;
  }
  const m = row.metrics || {};
  const useGoal = (m.goalMode === 'tdee' || m.goalMode === 'fixed') && m.goalKcal != null;
  const eatGoal = useGoal ? (m.effectiveGoalKcal ?? m.goalKcal) : null;
  const lifeHintHtml =
    useGoal && m.lifestyleKcal > 0
      ? `<span class="ctc-life-goal-hint">+${m.lifestyleKcal} ❤️</span>`
      : '';
  paintCalorieTodayChips(sheet);
  if (els.calorieTodayBase) {
    const mode = m.goalMode || 'classic';
    if (mode === 'tdee' && m.tdee != null) {
      els.calorieTodayBase.innerHTML = `TDEE ${m.tdee}${lifeHintHtml}`;
      els.calorieTodayBase.title = `เป้ากิน ${eatGoal ?? '—'} · BMR ${m.base ?? '—'}`;
    } else if (mode === 'fixed' && m.goalKcal != null) {
      els.calorieTodayBase.innerHTML = `เป้า ${eatGoal}${lifeHintHtml}`;
      els.calorieTodayBase.title = `กำหนดตายตัว · BMR ${m.base ?? '—'}`;
    } else {
      els.calorieTodayBase.textContent = `base ${m.base ?? '—'}`;
      els.calorieTodayBase.title = 'BMR อัตโนมัติ';
    }
  }
  if (els.calorieTodayBmi) {
    els.calorieTodayBmi.textContent = m.bmi != null ? `BMI ${m.bmi}` : 'BMI —';
  }
  paintCalorieGoalHero(m, { useGoal, eatGoal });
  const fillIfIdle = (input, value) => {
    if (!input || document.activeElement === input) return;
    input.value = value == null || value === '' ? '' : String(value);
  };
  fillIfIdle(els.calorieTodayWeight, row.weight);
  fillIfIdle(els.calorieTodayWaist, row.waist);
  fillIfIdle(els.calorieTodayFat, row.bodyFat);
  fillIfIdle(els.calorieTodayNeck, row.neck);
  paintTodayMeasureAt(row);
  if (els.calorieTodayFat) {
    const priorSheet = { ...sheet, days: (sheet?.days || []).filter((d) => d.date !== row.date) };
    const latest = resolveDayBodyFat({ ...row, bodyFat: null }, priorSheet);
    // Never put "ล่าสุด …" in the mini input (5ch clips). Placeholder is em dash.
    els.calorieTodayFat.placeholder = latest == null ? '' : '—';
    if (els.calorieTodayFatLatest) {
      if (latest == null || (row.bodyFat != null && row.bodyFat !== '')) {
        els.calorieTodayFatLatest.hidden = true;
        els.calorieTodayFatLatest.textContent = '';
      } else {
        els.calorieTodayFatLatest.hidden = false;
        els.calorieTodayFatLatest.textContent = `ล่าสุด ${latest}`;
      }
    }
  }
  paintTodayBodyAvgs(sheet);
  if (els.calorieTodayMus && document.activeElement !== els.calorieTodayMus) {
    const musVal = row.mus == null || row.mus === '' ? '' : String(row.mus);
    els.calorieTodayMus.value = musVal;
    els.calorieTodayMus.placeholder = '—';
  }
  if (els.calorieTodayPose) {
    const pose = formatExerciseDisplay(row);
    els.calorieTodayPose.textContent = pose || 'ยังไม่มีท่า · แตะเพื่อเพิ่ม';
    els.calorieTodayPose.title = pose
      ? `${pose}${row.mus != null ? ` · เบิร์น −${row.mus} kcal` : ' · ท่ากล้ามไม่นับแคล'} · แตะเพื่อบันทึกออกกำลัง`
      : 'แตะเพื่อบันทึกออกกำลังวันนี้';
  }
  if (els.calorieTodayBurn) {
    els.calorieTodayBurn.classList.toggle('has-value', row.mus != null && row.mus !== '');
  }
  paintTodayLifeBadge(row);
  refreshTodayHormoneChip();
  refreshHormoneDueBadge();
  const syncClearWrap = (input) => {
    const wrap = input?.closest?.('.cal-input-wrap, .ctc-field-wrap');
    if (!wrap) return;
    const has = String(input.value || '').trim() !== '';
    wrap.classList.toggle('has-value', has);
  };
  syncClearWrap(els.calorieTodayWeight);
  syncClearWrap(els.calorieTodayWaist);
  syncClearWrap(els.calorieTodayFat);
  syncClearWrap(els.calorieTodayNeck);
  syncClearWrap(els.calorieTodayMus);
  // Skip rebuild only while a meal <input> is focused (copy/chip buttons must not block paint).
  if (els.calorieTodayMeals && document.activeElement?.closest?.('input[data-ctc-meal]') == null) {
    const meals = expandMealsForEdit(row.meals);
    const cols = Math.max(meals.length, MIN_MEAL_SLOTS);
    const ydayKey = shiftDateKey(todayKey, -1);
    const yday = ydayKey && sheet?.days
      ? sheet.days.find((d) => d.date === ydayKey)
      : null;
    const ydayMeals = yday ? expandMealsForEdit(yday.meals).filter((c) => !parseMealCell(c).empty) : [];
    const todayEmpty = meals.every((c) => parseMealCell(c).empty);
    const showCopy = Boolean(isToday && todayEmpty && ydayMeals.length);
    let ydayKcal = 0;
    ydayMeals.forEach((c) => { ydayKcal += parseMealCell(c).cal || 0; });
    const copyHtml = showCopy
      ? `<button type="button" class="ctc-copy-yday" id="ctc-copy-yday" data-from="${ydayKey}">คัดลอกมื้อเมื่อวาน · ${ydayMeals.length} มื้อ · ${Math.round(ydayKcal).toLocaleString('th-TH')} แคล</button>`
      : '';
    els.calorieTodayMeals.classList.toggle('is-scrollable', cols > 7 && !showCopy);
    els.calorieTodayMeals.classList.toggle('has-copy-yday', showCopy);
    els.calorieTodayMeals.innerHTML = copyHtml + Array.from({ length: cols }, (_, i) => {
      const v = meals[i] || '';
      const has = v ? ' has-value' : '';
      const at = mealSlotTimeLabel(row, i);
      const title = at
        ? `บันทึก ${at} · แตะเพื่อแก้ / เคลียร์แล้วบันทึก`
        : 'แตะเพื่อแก้ / เคลียร์แล้วบันทึก';
      return `<label class="ctc-meal cal-input-wrap${has}" data-n="${i + 1}"><input data-ctc-meal="${i}" value="${String(v).replace(/"/g, '&quot;')}" inputmode="numeric" autocomplete="off" spellcheck="false" readonly aria-label="มื้อ ${i + 1}" placeholder="${i + 1}" title="${title}"><span class="cal-meal-at" aria-hidden="true">${at}</span></label>`;
    }).join('');
    fitMealInputWidths(els.calorieTodayMeals);
  }
  if (els.calorieTodaySummary) {
    // Big ± cards already show cal / bal / kg / P / p± — keep summary empty.
    els.calorieTodaySummary.innerHTML = '';
    els.calorieTodaySummary.hidden = true;
  }
}

const MEASURE_AT_ELS = {
  weight: () => els.calorieTodayWeightAt,
  waist: () => els.calorieTodayWaistAt,
  bodyFat: () => els.calorieTodayFatAt,
  neck: () => els.calorieTodayNeckAt,
};

const BODY_TILE_IDS = {
  weight: 'ctc-tile-weight',
  waist: 'ctc-tile-waist',
  bodyFat: 'ctc-tile-fat',
  neck: 'ctc-tile-neck',
};

/** Paint HH:MM / ยกมา buttons under today-card body inputs + tile chrome. */
function paintTodayMeasureAt(row) {
  for (const f of MEASURE_FIELDS) {
    const btn = MEASURE_AT_ELS[f]?.();
    const tile = document.getElementById(BODY_TILE_IDS[f] || '');
    const badge = tile?.querySelector?.('.ctc-tile-badge');
    const hasVal = row && row[f] != null && row[f] !== '';
    if (!hasVal) {
      if (btn) {
        btn.hidden = true;
        btn.textContent = '';
        btn.classList.remove('is-carried');
      }
      tile?.classList.remove('is-carried', 'is-logged');
      if (badge) badge.textContent = '+';
      continue;
    }
    const info = bodyMeasureInfo(row, f);
    const compact = !!tile?.classList.contains('is-mini');
    let label = formatMeasureAt(info, { compact });
    if (!label && info.kind === 'none') label = 'ใส่เวลา';
    if (btn) {
      btn.textContent = label || 'ใส่เวลา';
      btn.hidden = false;
      btn.classList.toggle('is-carried', info.kind === 'carried');
    }
    tile?.classList.toggle('is-carried', info.kind === 'carried');
    tile?.classList.toggle('is-logged', info.kind === 'same');
    if (badge) {
      if (info.kind === 'same') badge.textContent = '✓';
      else if (info.kind === 'carried') badge.textContent = tile?.classList.contains('is-mini') ? '' : '+';
      else badge.textContent = '+';
    }
  }
}

/** Update one table body-at label in place after an inline edit. */
function paintBodyAtCell(dayId, field) {
  if (!els.calorieTbody || !dayId || !field) return;
  const sheet = ensureCaloriePayload();
  const day = sheet.days.find((d) => d.id === dayId);
  if (!day) return;
  const input = els.calorieTbody.querySelector(
    `input[data-cal-field="${field}"][data-day-id="${CSS.escape(dayId)}"]`,
  );
  const wrap = input?.closest?.('.cal-body-wrap');
  if (!wrap) return;
  let at = wrap.querySelector('.cal-body-at');
  if (!at) {
    at = document.createElement('span');
    at.className = 'cal-body-at';
    at.setAttribute('aria-hidden', 'true');
    wrap.appendChild(at);
  }
  const info = bodyMeasureInfo(day, field);
  at.textContent = formatMeasureAt(info, { compact: true });
  at.classList.toggle('is-carried', info.kind === 'carried');
  const cellTitle = isPastCalorieDay(dayId)
    ? 'วันก่อน · แตะเพื่อปลดล็อกแก้'
    : 'แตะเพื่อแก้ / เคลียร์แล้วบันทึก';
  if (info.kind === 'same' && info.hm) input.title = `วัด ${info.hm} · ${cellTitle}`;
  else if (info.kind === 'carried' && info.hm && info.dateKey) {
    const d = Number(info.dateKey.slice(8, 10));
    const m = Number(info.dateKey.slice(5, 7));
    input.title = `ยกมา ${d}/${m} ${info.hm} · ${cellTitle}`;
  } else if (info.kind === 'carried') input.title = `ยกมา · ${cellTitle}`;
  else input.title = cellTitle;
}

let measureTimeEdit = null; // { dayId, field, date }
let measureTimePushed = false;

function closeMeasureTimeOverlay({ fromPopstate = false } = {}) {
  measureTimeEdit = null;
  if (els.measureTimeHint) {
    els.measureTimeHint.hidden = true;
    els.measureTimeHint.textContent = '';
  }
  if (els.measureTimeOverlay) els.measureTimeOverlay.hidden = true;
  if (measureTimePushed) {
    measureTimePushed = false;
    if (!fromPopstate) {
      try { history.back(); } catch { /* ignore */ }
    }
  }
}

async function openMeasureTimeOverlay(field) {
  if (!MEASURE_FIELDS.includes(field) || !els.measureTimeOverlay) return;
  const sheet = ensureCaloriePayload();
  const cardDay = findCalorieDay(
    sheet,
    els.calorieTodayCard?.dataset?.dayId,
    els.calorieTodayCard?.dataset?.dayDate,
  );
  if (!cardDay || cardDay[field] == null || cardDay[field] === '') return;
  if (!(await confirmPastDayEdit(cardDay.id))) return;
  const info = bodyMeasureInfo(cardDay, field);
  measureTimeEdit = { dayId: cardDay.id, field, date: cardDay.date };
  if (els.measureTimeTitle) {
    els.measureTimeTitle.textContent = `เวลาที่วัด · ${MEASURE_FIELD_LABELS[field] || field}`;
  }
  if (els.measureTimeDate) {
    const d = parseDateKey(cardDay.date);
    const thaiMo = d
      ? ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'][d.getUTCMonth()]
      : '';
    els.measureTimeDate.textContent = d
      ? `วันที่ ${d.getUTCDate()} ${thaiMo}`
      : `วันที่ ${formatDateDisplay(cardDay.date)}`;
  }
  if (els.measureTimeCarry) {
    if (info.kind === 'carried') {
      const when = formatMeasureAt(info, { compact: false }).replace(/^ยกมา(?: · )?/, '') || '';
      els.measureTimeCarry.textContent = when
        ? `ค่านี้ยกมาจาก ${when} · บันทึกเวลาเพื่อยืนยันว่าวัดวันนี้`
        : 'ค่านี้ยกมาจากวันก่อน · บันทึกเวลาเพื่อยืนยันว่าวัดวันนี้';
      els.measureTimeCarry.hidden = false;
    } else {
      els.measureTimeCarry.hidden = true;
      els.measureTimeCarry.textContent = '';
    }
  }
  if (els.measureTimeHint) {
    els.measureTimeHint.hidden = true;
    els.measureTimeHint.textContent = '';
  }
  if (els.measureTimeInput) {
    els.measureTimeInput.value = info.kind === 'same' && info.hm
      ? info.hm
      : bangkokTimeHM(new Date(nowMs()));
  }
  els.measureTimeOverlay.hidden = false;
  if (!measureTimePushed) {
    try {
      history.pushState({ pnoteMeasureTime: 1 }, '');
      measureTimePushed = true;
    } catch {
      measureTimePushed = false;
    }
  }
}

function saveMeasureTimeOverlay() {
  if (!measureTimeEdit || !els.measureTimeInput) return;
  const { dayId, field, date } = measureTimeEdit;
  const hm = String(els.measureTimeInput.value || '').trim();
  if (!/^\d{2}:\d{2}$/.test(hm)) {
    if (els.measureTimeHint) {
      els.measureTimeHint.textContent = 'เลือกเวลา';
      els.measureTimeHint.hidden = false;
    }
    return;
  }
  const iso = measureTimeToIso(date, hm);
  if (!iso) return;
  if (date === toDateKey() && new Date(iso).getTime() > nowMs() + 5 * 60 * 1000) {
    if (els.measureTimeHint) {
      els.measureTimeHint.textContent = 'เวลาเกินตอนนี้';
      els.measureTimeHint.hidden = false;
    }
    return;
  }
  const sheet = ensureCaloriePayload();
  const next = patchDay(sheet, dayId, {}, { measuredAt: { [field]: iso } });
  persistCalorie(next, { status: '', fullRender: false });
  const day = next.days.find((d) => d.id === dayId);
  paintTodayMeasureAt(day || {});
  paintBodyAtCell(dayId, field);
  setStatus('บันทึกเวลาแล้ว', { forceToast: true, ms: 1400 });
  closeMeasureTimeOverlay();
}

const BODY_ENTRY_UNITS = { weight: 'กก.', waist: 'ซม.', bodyFat: '%', neck: 'ซม.' };
const BODY_ENTRY_RANGES = {
  weight: { min: 20, max: 300, label: 'น้ำหนัก' },
  waist: { min: 40, max: 200, label: 'รอบสะดือ' },
  bodyFat: { min: 3, max: 60, label: 'ไขมัน' },
  neck: { min: 25, max: 80, label: 'รอบคอ' },
};

let bodyEntryEdit = null; // { dayId, date, field, carriedValue, carriedMeta, originalHadValue }
let bodyEntryPushed = false;
let bodyEntryAutoTime = true;
let bodyEntryReplaceOnKey = false;

function closeBodyEntrySheet({ fromPopstate = false } = {}) {
  bodyEntryEdit = null;
  bodyEntryAutoTime = true;
  bodyEntryReplaceOnKey = false;
  destroyBodyEntryDate();
  if (els.bodyEntryValue) els.bodyEntryValue.classList.remove('is-carried');
  if (els.bodyEntryHint) {
    els.bodyEntryHint.hidden = true;
    els.bodyEntryHint.textContent = '';
  }
  if (els.bodyEntrySave) els.bodyEntrySave.disabled = false;
  if (els.bodyEntryOverlay) els.bodyEntryOverlay.hidden = true;
  if (bodyEntryPushed) {
    bodyEntryPushed = false;
    if (!fromPopstate) {
      try { history.back(); } catch { /* ignore */ }
    }
  }
}

function bodyEntryFieldLabel(field) {
  return MEASURE_FIELD_LABELS[field] || field;
}

function paintBodyEntrySaveLabel() {
  if (!els.bodyEntrySave || !bodyEntryEdit) return;
  const raw = String(els.bodyEntryValue?.value || '').trim();
  const hm = String(els.bodyEntryTime?.value || '').trim() || '—';
  const unit = BODY_ENTRY_UNITS[bodyEntryEdit.field] || '';
  const had = Boolean(bodyEntryEdit.originalHadValue);
  const dateKey = bodyEntryDateCtl?.get() || bodyEntryEdit.date || toDateKey();
  const suffix = entryDateBtnSuffix(dateKey);
  if (!raw) {
    if (!had) {
      els.bodyEntrySave.textContent = 'ใส่ค่า';
      els.bodyEntrySave.disabled = true;
    } else {
      els.bodyEntrySave.textContent = `ลบค่า${suffix}`;
      els.bodyEntrySave.disabled = false;
    }
    return;
  }
  els.bodyEntrySave.disabled = false;
  els.bodyEntrySave.textContent = `บันทึก ${raw} ${unit} · ${hm}${suffix}`;
}

function syncBodyEntryFieldUi() {
  if (!bodyEntryEdit) return;
  const { field, carriedValue, carriedMeta } = bodyEntryEdit;
  document.querySelectorAll('.body-entry-tab').forEach((tab) => {
    const on = tab.getAttribute('data-body-entry-field') === field;
    tab.classList.toggle('is-on', on);
    tab.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  if (els.bodyEntryUnit) els.bodyEntryUnit.textContent = BODY_ENTRY_UNITS[field] || '';
  if (els.bodyEntryCarry) {
    const show = carriedValue != null && Number.isFinite(Number(carriedValue));
    els.bodyEntryCarry.hidden = !show;
    if (els.bodyEntryCarryMeta) {
      els.bodyEntryCarryMeta.textContent = show
        ? `${carriedValue} ${BODY_ENTRY_UNITS[field] || ''}${carriedMeta ? ` · ${carriedMeta}` : ''}`
        : '';
    }
  }
  paintBodyEntrySaveLabel();
}

function resolveBodyEntryCarry(cardDay, field, sheet) {
  const hasVal = cardDay[field] != null && cardDay[field] !== '';
  const info = bodyMeasureInfo(cardDay, field);
  if (info.kind === 'carried' && hasVal) {
    const when = formatMeasureAt(info, { compact: false }).replace(/^ยกมา(?: · )?/, '') || '';
    return { value: cardDay[field], meta: when };
  }
  // Yesterday fallback only when today's field is empty (not merely non-carried).
  if (hasVal) return { value: null, meta: '' };
  const ydayKey = shiftDateKey(cardDay.date, -1);
  const yday = ydayKey ? (sheet?.days || []).find((d) => d.date === ydayKey) : null;
  if (yday && yday[field] != null && yday[field] !== '') {
    const yInfo = bodyMeasureInfo(yday, field);
    const when = formatMeasureAt(yInfo, { compact: false }).replace(/^ยกมา(?: · )?/, '') || '';
    return { value: yday[field], meta: when || formatDateDisplay(yday.date) };
  }
  return { value: null, meta: '' };
}

function peekYesterdayField(cardDay, field, sheet) {
  const ydayKey = shiftDateKey(cardDay.date, -1);
  const yday = ydayKey ? (sheet?.days || []).find((d) => d.date === ydayKey) : null;
  if (!yday || yday[field] == null || yday[field] === '') return null;
  const n = Number(yday[field]);
  return Number.isFinite(n) ? n : null;
}

function markBodyEntryValueEdited() {
  bodyEntryReplaceOnKey = false;
  els.bodyEntryValue?.classList.remove('is-carried');
}

/** Repaint body-entry value/carry/delta for the current bodyEntryEdit date. */
function paintBodyEntryForDate() {
  if (!bodyEntryEdit) return;
  const sheet = ensureCaloriePayload();
  const key = String(bodyEntryEdit.date || toDateKey()).slice(0, 10);
  const row = sheet.days.find((d) => d.date === key) || null;
  const field = bodyEntryEdit.field;
  // Synthetic day for carry/delta when the row does not exist yet.
  const cardDay = row || { id: '', date: key, [field]: null };
  const info = bodyMeasureInfo(cardDay, field);
  const hasVal = cardDay[field] != null && cardDay[field] !== '';
  const carry = resolveBodyEntryCarry(cardDay, field, sheet);
  bodyEntryEdit = {
    ...bodyEntryEdit,
    dayId: row?.id || '',
    date: key,
    carriedValue: carry.value,
    carriedMeta: carry.meta,
    originalHadValue: hasVal,
  };
  bodyEntryReplaceOnKey = hasVal;
  if (els.bodyEntryDate) {
    els.bodyEntryDate.textContent = formatEntryDateChip(key);
  }
  if (els.bodyEntryValue) {
    els.bodyEntryValue.value = hasVal ? String(cardDay[field]) : '';
    els.bodyEntryValue.classList.toggle('is-carried', info.kind === 'carried' && hasVal);
  }
  if (els.bodyEntryDelta) {
    const yVal = peekYesterdayField(cardDay, field, sheet);
    if (hasVal && info.kind !== 'carried' && yVal != null) {
      const delta = Math.round((Number(cardDay[field]) - yVal) * 10) / 10;
      if (delta !== 0) {
        els.bodyEntryDelta.hidden = false;
        els.bodyEntryDelta.textContent = `${delta > 0 ? '▲' : '▼'} ${Math.abs(delta)} จากเมื่อวาน`;
      } else {
        els.bodyEntryDelta.hidden = true;
        els.bodyEntryDelta.textContent = '';
      }
    } else {
      els.bodyEntryDelta.hidden = true;
      els.bodyEntryDelta.textContent = '';
    }
  }
  if (els.bodyEntryTime && bodyEntryAutoTime) {
    els.bodyEntryTime.value = info.kind === 'same' && info.hm
      ? info.hm
      : bangkokTimeHM(new Date(nowMs()));
  }
  syncBodyEntryFieldUi();
}

async function openBodyEntrySheet(field) {
  if (!MEASURE_FIELDS.includes(field) || !els.bodyEntryOverlay) return;
  const sheet = ensureCaloriePayload();
  const cardDay = findCalorieDay(
    sheet,
    els.calorieTodayCard?.dataset?.dayId,
    els.calorieTodayCard?.dataset?.dayDate,
  );
  if (!cardDay) return;
  // Opening for a new log defaults to today; picking a past date is consent.
  const startKey = toDateKey();
  bodyEntryEdit = {
    dayId: '',
    date: startKey,
    field,
    carriedValue: null,
    carriedMeta: '',
    originalHadValue: false,
  };
  bodyEntryAutoTime = true;
  bodyEntryReplaceOnKey = false;
  destroyBodyEntryDate();
  if (els.bodyEntryDateHost) {
    els.bodyEntryDateHost.hidden = false;
    bodyEntryDateCtl = mountEntryDate(els.bodyEntryDateHost, {
      value: startKey,
      max: toDateKey(),
      onInvalid: entryDateToast,
      onChange: (key) => {
        if (!bodyEntryEdit) return;
        bodyEntryEdit = { ...bodyEntryEdit, date: key, dayId: '' };
        paintBodyEntryForDate();
      },
    });
  }
  if (els.bodyEntryHint) {
    els.bodyEntryHint.hidden = true;
    els.bodyEntryHint.textContent = '';
  }
  if (els.bodyEntryAutoPill) els.bodyEntryAutoPill.hidden = false;
  paintBodyEntryForDate();
  els.bodyEntryOverlay.hidden = false;
  if (!bodyEntryPushed) {
    try {
      history.pushState({ pnoteBodyEntry: 1 }, '');
      bodyEntryPushed = true;
    } catch {
      bodyEntryPushed = false;
    }
  }
}

function bodyEntryStep(delta) {
  if (!bodyEntryEdit || !els.bodyEntryValue) return;
  const raw = String(els.bodyEntryValue.value || '').trim();
  const cur = raw === '' ? (bodyEntryEdit.carriedValue != null ? Number(bodyEntryEdit.carriedValue) : 0) : Number(raw);
  if (!Number.isFinite(cur)) return;
  const next = Math.round((cur + delta) * 10) / 10;
  els.bodyEntryValue.value = String(next);
  markBodyEntryValueEdited();
  paintBodyEntrySaveLabel();
}

function bodyEntryKey(key) {
  if (!els.bodyEntryValue) return;
  if (bodyEntryReplaceOnKey && (/^\d$/.test(key) || key === '.')) {
    markBodyEntryValueEdited();
    els.bodyEntryValue.value = key === '.' ? '0.' : key;
    paintBodyEntrySaveLabel();
    return;
  }
  let cur = String(els.bodyEntryValue.value || '');
  if (key === 'back') {
    markBodyEntryValueEdited();
    cur = cur.slice(0, -1);
  } else if (key === '.') {
    markBodyEntryValueEdited();
    if (!cur.includes('.')) cur = `${cur || '0'}.`;
  } else if (/^\d$/.test(key)) {
    markBodyEntryValueEdited();
    cur = `${cur}${key}`.replace(/^0+(\d)/, '$1');
  }
  if (cur.length > 6) return;
  els.bodyEntryValue.value = cur;
  paintBodyEntrySaveLabel();
}

async function reuseBodyEntryCarried() {
  if (!bodyEntryEdit) return;
  const date = bodyEntryDateCtl?.get() || bodyEntryEdit.date;
  const { field, carriedValue } = bodyEntryEdit;
  if (carriedValue == null || carriedValue === '') return;
  // Date pick is consent — skip confirmPastDayEdit for new/backdated entry.
  const hm = String(els.bodyEntryTime?.value || '').trim() || bangkokTimeHM(new Date(nowMs()));
  const iso = measureTimeToIso(date, hm);
  if (!iso) return;
  if (date === toDateKey() && new Date(iso).getTime() > nowMs() + 5 * 60 * 1000) {
    if (els.bodyEntryHint) {
      els.bodyEntryHint.textContent = 'เวลาเกินตอนนี้';
      els.bodyEntryHint.hidden = false;
    }
    return;
  }
  const { sheet: withDay, day } = ensureDay(ensureCaloriePayload(), date);
  const next = patchDay(withDay, day.id, { [field]: Number(carriedValue) }, {
    measuredAt: { [field]: iso },
  });
  persistCalorie(next, { status: '', fullRender: true });
  const saved = next.days.find((d) => d.id === day.id);
  paintTodayMeasureAt(saved || {});
  paintBodyAtCell(day.id, field);
  const input =
    field === 'weight' ? els.calorieTodayWeight
      : field === 'waist' ? els.calorieTodayWaist
        : field === 'bodyFat' ? els.calorieTodayFat
          : els.calorieTodayNeck;
  if (input && date === toDateKey()) input.value = String(carriedValue);
  setStatus(`ใช้ค่าเดิม · ${bodyEntryFieldLabel(field)}`, { forceToast: true, ms: 1400 });
  closeBodyEntrySheet();
}

async function saveBodyEntrySheet() {
  if (!bodyEntryEdit) return;
  const date = bodyEntryDateCtl?.get() || bodyEntryEdit.date;
  const { field, originalHadValue } = bodyEntryEdit;
  // Date pick is consent for new entries; skip past-day confirm.
  const range = BODY_ENTRY_RANGES[field];
  const check = parseBodyMeasure(els.bodyEntryValue?.value ?? '', range);
  if (!check.ok) {
    if (els.bodyEntryHint) {
      els.bodyEntryHint.textContent = check.error;
      els.bodyEntryHint.hidden = false;
    }
    return;
  }
  if (check.value == null) {
    if (!originalHadValue) return; // empty→empty: do not write null
    const ok = await showConfirm(`ลบ${bodyEntryFieldLabel(field)}?`, {
      okLabel: 'ลบค่า',
      cancelLabel: 'ยกเลิก',
      danger: true,
    });
    if (!ok) return;
  }
  const hm = String(els.bodyEntryTime?.value || '').trim();
  if (check.value != null && !/^\d{2}:\d{2}$/.test(hm)) {
    if (els.bodyEntryHint) {
      els.bodyEntryHint.textContent = 'เลือกเวลา';
      els.bodyEntryHint.hidden = false;
    }
    return;
  }
  let measuredAt = undefined;
  if (check.value != null) {
    const iso = measureTimeToIso(date, hm);
    if (!iso) return;
    // Future-time guard only for today.
    if (date === toDateKey() && new Date(iso).getTime() > nowMs() + 5 * 60 * 1000) {
      if (els.bodyEntryHint) {
        els.bodyEntryHint.textContent = 'เวลาเกินตอนนี้';
        els.bodyEntryHint.hidden = false;
      }
      return;
    }
    measuredAt = { [field]: iso };
  }
  const { sheet: withDay, day } = ensureDay(ensureCaloriePayload(), date);
  const next = patchDay(withDay, day.id, { [field]: check.value }, measuredAt ? { measuredAt } : undefined);
  persistCalorie(next, { status: '', fullRender: true });
  const saved = next.days.find((d) => d.id === day.id);
  paintTodayMeasureAt(saved || {});
  paintBodyAtCell(day.id, field);
  const input =
    field === 'weight' ? els.calorieTodayWeight
      : field === 'waist' ? els.calorieTodayWaist
        : field === 'bodyFat' ? els.calorieTodayFat
          : els.calorieTodayNeck;
  if (input && date === toDateKey()) input.value = check.value == null ? '' : String(check.value);
  setStatus(check.value == null ? `ลบ${bodyEntryFieldLabel(field)}แล้ว` : `บันทึก${bodyEntryFieldLabel(field)}แล้ว`, {
    forceToast: true,
    ms: 1400,
  });
  closeBodyEntrySheet();
}

/** Compact 7-day one-liner under today-card body tiles (373). */
function paintTodayBodyAvgs(sheet) {
  const wrap = els.calorieTodayAvgs;
  if (!wrap) return;
  const endKey = toDateKey();
  const roll = computeRollingBodyStats(sheet?.days || [], endKey, {
    todayKey: endKey,
  });
  const pick7 = (rows) => (rows || []).find((r) => Number(r.days) === 7 && r.n >= 2) || null;
  const bits = [];
  const w7 = pick7(roll.weight);
  const waist7 = pick7(roll.waist);
  if (w7) {
    const arrow = w7.arrow
      ? `<span class="ctc-avg-arrow ${escapeHtml(w7.tone || '')}" aria-hidden="true">${escapeHtml(w7.arrow)}</span>`
      : '';
    bits.push(`น้ำหนัก <b>${escapeHtml(w7.display)}</b> ${arrow}`);
  }
  if (waist7) {
    const arrow = waist7.arrow
      ? `<span class="ctc-avg-arrow ${escapeHtml(waist7.tone || '')}" aria-hidden="true">${escapeHtml(waist7.arrow)}</span>`
      : '';
    bits.push(`สะดือ <b>${escapeHtml(waist7.display)}</b> ${arrow}`);
  }
  if (!bits.length) {
    wrap.hidden = true;
    wrap.innerHTML = '';
    return;
  }
  wrap.hidden = false;
  wrap.innerHTML = `<div class="ctc-avg-line"><span>เฉลี่ย 7 วัน</span>${bits.map((b) => `<span>${b}</span>`).join('')}<button type="button" class="ctc-avg-more" data-avg-goto-health="1">สรุป ›</button></div>`;
}

/** Bangkok date-key ± N days via parseDateKey (not local midnight math). */
function shiftDateKey(key, deltaDays) {
  const d = parseDateKey(key);
  if (!d) return null;
  return toDateKey(new Date(Date.UTC(
    d.getUTCFullYear(),
    d.getUTCMonth(),
    d.getUTCDate() + deltaDays,
    5, 0, 0,
  )));
}

/** Top-5 one-tap meal chips on the today card (pins first, then history). */
function paintCalorieTodayChips(sheet) {
  const wrap = els.calorieTodayChips;
  if (!wrap) return;
  const chips = [];
  const seen = new Set();
  const pushChip = (text, label) => {
    const key = String(text || '').trim();
    if (!key || seen.has(key)) return;
    seen.add(key);
    const name = String(label || '').trim();
    const short = name
      ? `${name} · ${key.replace(',', '·')}`
      : key.replace(',', '·');
    chips.push({ text: key, label: name, display: short });
  };
  getCalorieMealPins().forEach((p) => {
    pushChip(formatMealCell(p.cal, p.prot), p.name);
  });
  const labelMap = new Map();
  (Array.isArray(sheet?.freqMeals) ? sheet.freqMeals : []).forEach((fm) => {
    const text = String(fm?.text || '').trim();
    const label = String(fm?.label || '').trim();
    if (text && label) labelMap.set(text, label);
  });
  listMealHistoryFrequent(sheet, 12).forEach((item) => {
    pushChip(item.text, labelMap.get(item.text) || '');
  });
  const top = chips.slice(0, 5);
  if (!top.length) {
    wrap.hidden = true;
    wrap.innerHTML = '';
    return;
  }
  wrap.hidden = false;
  wrap.innerHTML = top.map((c) =>
    `<button type="button" class="ctc-chip" data-chip-text="${escAttr(c.text)}" data-chip-label="${escAttr(c.label)}">${escapeHtml(c.display)}</button>`
  ).join('');
}

function copyYesterdayMeals(fromKey) {
  if (!requireSyncReady()) return;
  const todayKey = toDateKey();
  const ydayKey = fromKey || shiftDateKey(todayKey, -1);
  if (!ydayKey) return;
  const sheet = ensureCaloriePayload();
  const yday = sheet.days.find((d) => d.date === ydayKey);
  const today = sheet.days.find((d) => d.date === todayKey);
  if (!yday) return;
  const ydayMeals = expandMealsForEdit(yday.meals);
  const filled = ydayMeals.filter((c) => !parseMealCell(c).empty);
  if (!filled.length) return;
  if (today) {
    const todayMeals = expandMealsForEdit(today.meals);
    if (todayMeals.some((c) => !parseMealCell(c).empty)) return;
  }
  const ydayNoteMealBits = String(yday.note || '').trim();
  const { sheet: withToday, day: todayDay } = ensureDay(sheet, todayKey);
  const next = patchDay(withToday, todayDay.id, {
    meals: normalizeMeals(ydayMeals),
    note: ydayNoteMealBits || todayDay.note,
  });
  persistCalorie(next, { status: '', fullRender: true, immediate: true });
  const todayId = todayDay.id;
  setStatus('คัดลอกมื้อเมื่อวานแล้ว', {
    forceToast: true,
    undo: () => {
      if (!requireSyncReady()) return;
      persistCalorie(
        patchDay(ensureCaloriePayload(), todayId, { meals: [] }),
        { status: '', fullRender: true, immediate: true },
      );
      setStatus('ยกเลิกแล้ว', { forceToast: true, ms: 1600 });
    },
  });
}

function appendTodayChipMeal(text, label = '') {
  if (!requireSyncReady()) return;
  const sheet = ensureCaloriePayload();
  // Today-card chips always log to today. When today has no row the card may
  // show a past "วันล่าสุด" day — never write that past day without consent.
  const todayKey = toDateKey();
  const cardKey = String(
    els.calorieTodayCard?.dataset?.dayDate
    || findCalorieDay(sheet, els.calorieTodayCard?.dataset?.dayId)?.date
    || '',
  ).slice(0, 10);
  const dateKey = cardKey === todayKey ? cardKey : todayKey;
  try {
    const { sheet: next, slot, parsed } = appendQuickMeal(
      sheet,
      text,
      dateKey,
      { label },
    );
    const slotIndex = Math.max(0, (slot || 1) - 1);
    persistCalorie(next, { status: '', fullRender: true, immediate: true });
    const name = String(label || '').trim();
    const kcal = parsed?.cal ?? '';
    const toastName = name || String(text);
    const rel = entryDateRelativeLabel(dateKey);
    setStatus(`เพิ่ม ${toastName} ${kcal} แคล · มื้อ ${slot}${dateKey === toDateKey() ? '' : ` · ${rel}`}`, {
      forceToast: true,
      undo: () => {
        if (!requireSyncReady()) return;
        const cur = ensureCaloriePayload();
        const day = cur.days.find((d) => d.date === dateKey);
        if (!day) return;
        const meals = expandMealsForEdit(day.meals);
        if (slotIndex < meals.length) meals[slotIndex] = '';
        persistCalorie(
          patchDay(cur, day.id, { meals: normalizeMeals(meals) }),
          { status: '', fullRender: true, immediate: true },
        );
        setStatus('ยกเลิกแล้ว', { forceToast: true, ms: 1600 });
      },
    });
  } catch (err) {
    if (err?.code === 'meals_full') {
      setStatus(err.message, { forceToast: true });
      return;
    }
    setStatus(err?.message || 'เพิ่มไม่ได้', { forceToast: true });
  }
}

function csvEscapeCell(value) {
  const s = value == null ? '' : String(value);
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

async function exportCalorieMonthCsv() {
  const monthKey = state.calorieActiveMonth || monthKeyFromDate(toDateKey());
  const { rows } = computeTotals(ensureCaloriePayload());
  const monthRows = rows
    .filter((r) => r.monthKey === monthKey)
    .slice()
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  if (!monthRows.length) {
    setStatus('เดือนนี้ยังไม่มีข้อมูล', { forceToast: true });
    return;
  }
  const header = 'วันที่,แคล,โปรตีน,น้ำหนัก,บาลานซ์,เบิร์น';
  const lines = [header];
  monthRows.forEach((row) => {
    const m = row.metrics || {};
    lines.push([
      row.date,
      m.addCal ?? '',
      m.prot ?? '',
      row.weight ?? '',
      m.balance ?? '',
      m.bsum ?? '',
    ].map(csvEscapeCell).join(','));
  });
  const csv = `${lines.join('\r\n')}\r\n`;
  const name = `pnote-${monthKey}.csv`;
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
  try {
    const file = new File([blob], name, { type: 'text/csv' });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: name });
      setStatus('ส่งออก CSV แล้ว', { forceToast: true });
      return;
    }
  } catch (err) {
    if (err?.name === 'AbortError') return;
    // fall through to anchor download
  }
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    setStatus('ส่งออก CSV แล้ว', { forceToast: true });
  } catch (err) {
    console.warn('csv export failed', err);
    setStatus('ส่งออกไม่สำเร็จ', { forceToast: true });
  }
}

/** Update monthly totals + derived columns without destroying inputs. */
function refreshCalorieDerived() {
  if (!els.calorieTbody) return;
  const { sheet, rows } = computeTotals(ensureCaloriePayload());
  paintCalorieMonthTotals(state.calorieActiveMonth);
  syncCalorieProfileInputs(sheet);
  paintCalorieDash(sheet);
  paintCalorieTodayCard(rows, sheet);
  if (els.calorieEmpty) els.calorieEmpty.hidden = rows.length > 0;
  const rowAById = new Map();
  const rowBById = new Map();
  els.calorieTbody.querySelectorAll('tr.cal-day-a[data-day-id]').forEach((tr) => {
    rowAById.set(tr.getAttribute('data-day-id'), tr);
  });
  els.calorieTbody.querySelectorAll('tr.cal-day-b[data-day-id]').forEach((tr) => {
    rowBById.set(tr.getAttribute('data-day-id'), tr);
  });
  rows.forEach((row, i) => {
    const trA = rowAById.get(row.id);
    const trB = rowBById.get(row.id);
    if (!trA) return;
    const m = row.metrics;
    const dayCell = trA.querySelector('.cal-col-day');
    if (dayCell) dayCell.textContent = row.dayName || '';
    const dateBtn = trA.querySelector('.cal-date-btn');
    if (dateBtn) {
      const prevRow = rows[i + 1];
      dateBtn.textContent = formatDateTableCell(row.date, prevRow?.date || '');
    }
    const cell = (tr, key) => tr?.querySelector(`[data-cal-derived="${key}"]`);
    const add = formatDerivedDisplay(m.addCal, { digits: 0, unit: 'แคล' });
    const prot = formatDerivedDisplay(m.prot, { digits: 0, unit: 'ก' });
    const pRm = formatDerivedDisplay(m.pRm, { digits: 1, signed: true, unit: 'ก' });
    const bal = formatDerivedDisplay(m.balance, { digits: 0, signed: true, unit: 'แคล' });
    const blKg = formatDerivedDisplay(m.blKg, { digits: 2, signed: true, unit: 'กก' });
    setDerivedCell(cell(trA, 'addCal'), add.text, null, add.title);
    setDerivedCell(cell(trA, 'prot'), prot.text, null, prot.title);
    setDerivedCell(cell(trA, 'pRm'), pRm.text, m.pRm, pRm.title);
    setDerivedCell(cell(trA, 'balance'), bal.text, m.balance, bal.title);
    setDerivedCell(cell(trA, 'blKg'), blKg.text, m.blKg, blKg.title);
    const baseDisp = formatDerivedDisplay(m.base, { digits: 0, unit: 'แคล' });
    const bsumDisp = formatDerivedDisplay(m.bsum, { digits: 0, unit: 'แคล' });
    setDerivedCell(cell(trB, 'base'), formatBurnMusDisplay(m.base), null, baseDisp.title);
    setDerivedCell(cell(trB, 'bsum'), formatBurnMusDisplay(m.bsum), null, bsumDisp.title);
    setDerivedCell(
      cell(trB, 'pctBl'),
      formatBurnMusDisplay(m.pctBl, { percent: true }),
      m.pctBl,
      m.pctBl == null ? '' : formatTitleNumber(Number(m.pctBl), { digits: 0, unit: '%' }),
    );
    if (trB) {
      const noteTd = trB.querySelector('.cal-col-note');
      if (noteTd) {
        const fit = noteTd.querySelector('.cal-exercise-fit');
        const html = renderExerciseTableHtml(row);
        if (html) {
          if (fit) fit.outerHTML = html;
          else noteTd.insertAdjacentHTML('afterbegin', html);
        } else if (fit) fit.remove();
      }
      const musWrap = trB.querySelector('.cal-col-burn .cal-input-wrap');
      if (musWrap) {
        const exLine = formatExerciseDisplay(row);
        const cellTitle = isPastCalorieDay(row.id)
          ? 'วันก่อน · แตะเพื่อปลดล็อกแก้'
          : 'แตะเพื่อแก้ / เคลียร์แล้วบันทึก';
        const title = exLine
          ? `${exLine}${row.mus != null ? ` · เบิร์น −${row.mus} kcal` : ''} · ${cellTitle}`
          : cellTitle;
        musWrap.outerHTML = musCellWrapHtml(row, escAttr(row.id), title);
      }
    }
  });
}

function renderCalorieSheet({ preserveScroll = false } = {}) {
  if (preserveScroll && isInteractionBusy()) {
    runWhenIdle('calorie-render', () => renderCalorieSheet({ preserveScroll: true }));
    return;
  }
  if (!els.calorieTbody) return;
  const prevScroll = els.calorieScroll?.scrollTop ?? 0;
  if (!preserveScroll) {
    state.calorieTableMonthsLoaded = CAL_TABLE_INITIAL_MONTHS;
  }
  // Keep a today row ready so the vertical card is always loggable.
  {
    const { sheet: withToday, created } = addDayFromLast(ensureCaloriePayload(), toDateKey());
    if (created) {
      state.notesData = {
        ...state.notesData,
        calorie: normalizeCalorie(withToday),
      };
      // Local only — placeholder today is not a user edit. Do not scheduleSave /
      // saveNow / safePushRemote or markLocalEditSinceAdopt; first real
      // persistCalorie will carry the day to the cloud.
      saveNotes(state.notesData);
    }
  }
  const { sheet, rows, months } = computeTotals(ensureCaloriePayload());
  const fallbackMonth = months[months.length - 1]?.key || monthKeyFromDate(toDateKey());
  if (!state.calorieActiveMonth || !months.some((m) => m.key === state.calorieActiveMonth)) {
    state.calorieActiveMonth = fallbackMonth;
  }
  paintCalorieMonthTotals(state.calorieActiveMonth);
  syncCalorieProfileInputs(sheet);
  const mealCols = mealColumnCount(sheet);
  if (els.calorieThead) els.calorieThead.innerHTML = renderCalorieMealHeaderHtml(mealCols);
  paintCalorieTableTbody(rows, mealCols);
  paintCalorieDash(sheet);
  paintCalorieTodayCard(rows, sheet);
  paintCalorieHealthSheet(sheet);
  applyCalorieTones();
  if (els.calorieEmpty) els.calorieEmpty.hidden = rows.length > 0;
  document.body.classList.toggle('calorie-health-pane', state.caloriePane === 'health');
  document.body.classList.toggle('calorie-muscle-pane', state.caloriePane === 'muscle');
  document.body.classList.toggle('calorie-hormone-pane', state.caloriePane === 'hormone');
  syncCaloriePaneButtons(state.caloriePane);
  if (els.calorieMuscleSheet) els.calorieMuscleSheet.hidden = state.caloriePane !== 'muscle';
  if (els.calorieHealthSheet) els.calorieHealthSheet.hidden = state.caloriePane !== 'health';
  if (els.calorieHormoneSheet) els.calorieHormoneSheet.hidden = state.caloriePane !== 'hormone';
  if (els.calorieScroll) {
    els.calorieScroll.hidden = state.caloriePane === 'health'
      || state.caloriePane === 'muscle'
      || state.caloriePane === 'hormone';
  }
  if (els.calorieTodayCard && (state.caloriePane === 'health' || state.caloriePane === 'muscle' || state.caloriePane === 'hormone')) {
    els.calorieTodayCard.hidden = true;
  }
  if (state.caloriePane === 'muscle') paintMuscleSheet();
  if (state.caloriePane === 'hormone' && !isHormoneFormOpen()) paintHormoneSheet();
  requestAnimationFrame(() => {
    if (els.calorieScroll && state.caloriePane === 'log') {
      els.calorieScroll.scrollTop = preserveScroll ? prevScroll : 0;
    }
    syncCalorieMonthFromScroll();
  });
}

function addCalorieDay() {
  if (!requireSyncReady()) return;
  const { sheet, created } = addDayFromLast(ensureCaloriePayload(), toDateKey(new Date()));
  state.calorieActiveMonth = monthKeyFromDate(toDateKey());
  persistCalorie(sheet, {
    status: created ? 'เพิ่มวันนี้แล้ว' : 'มีวันนี้แล้ว',
    fullRender: true,
  });
  requestAnimationFrame(() => {
    if (els.calorieScroll) els.calorieScroll.scrollTop = 0;
    syncCalorieMonthFromScroll();
  });
}

function syncCalorieFabs() {
  const pane = state.caloriePane || 'log';
  const showDock = isCalorieMode() && (pane === 'log' || pane === 'muscle');
  if (els.calorieFabs) els.calorieFabs.hidden = !showDock;
  if (els.calorieFabMeal) els.calorieFabMeal.hidden = pane !== 'log';
  if (els.calorieFabMus) els.calorieFabMus.hidden = !(pane === 'log' || pane === 'muscle');
  syncDockContextRail();
}

function syncDockContextRail() {
  const rail = els.dockContextRail;
  if (!rail) return;
  const active = Array.from(rail.children).some((el) => !el.hidden);
  rail.classList.toggle('is-active', active);
}

let calorieQuickMode = null; // 'meal' | 'mus'
/** Edit existing cell: { dayId, mealIndex? } — null = append (FAB). */
let calorieQuickEdit = null;
/** @type {ReturnType<typeof mountEntryDate>|null} */
let calorieEntryDateCtl = null;
/** @type {ReturnType<typeof mountEntryDate>|null} */
let bodyEntryDateCtl = null;
/** @type {ReturnType<typeof mountEntryDate>|null} */
let setsEntryDateCtl = null;
/** Muscle marks placed by logMoveOn for the open sets sheet (undo on date change). */
let setsSheetLoggedUndo = null;

/** Toast when entry-date rejects a future/invalid pick. */
function entryDateToast(msg) {
  setStatus(msg || 'เลือกได้ถึงวันนี้เท่านั้น', { forceToast: true, ms: 1800 });
}

/** Active log date for the calorie quick sheet (meals / wheels). */
function calorieQuickDateKey() {
  if (calorieQuickEdit?.date) return String(calorieQuickEdit.date).slice(0, 10);
  if (calorieEntryDateCtl) return calorieEntryDateCtl.get();
  return toDateKey();
}

function destroyCalorieEntryDate() {
  if (calorieEntryDateCtl) {
    try { calorieEntryDateCtl.destroy(); } catch { /* */ }
    calorieEntryDateCtl = null;
  }
  if (els.calorieEntryDateHost) els.calorieEntryDateHost.hidden = true;
}

/**
 * Mount/reset the shared date control above the quick-sheet save row.
 * New entry → today; edit from a row → that row's date (read-only).
 */
function ensureCalorieEntryDate({ dateKey = toDateKey(), readOnly = false } = {}) {
  const host = els.calorieEntryDateHost;
  if (!host) return;
  destroyCalorieEntryDate();
  host.hidden = false;
  const initial = String(dateKey || toDateKey()).slice(0, 10) || toDateKey();
  calorieEntryDateCtl = mountEntryDate(host, {
    value: initial,
    max: toDateKey(),
    readOnly: Boolean(readOnly),
    onInvalid: entryDateToast,
    onChange: (key) => {
      if (calorieQuickMode === 'mus' && !readOnly) {
        onExerciseEntryDateChange(key);
      }
      syncCalorieQuickChrome();
    },
  });
}

/** Multiset fingerprint for one wheel entry (order-sensitive lists use join). */
function exercisePickFingerprint(e) {
  return `${e?.nodeId || ''}|${e?.label}|${e?.burn}|${e?.key || ''}`;
}

/** Picks in `current` not accounted for in `saved` (multiset diff). */
function unsavedExercisePicks(current, saved) {
  const remaining = new Map();
  for (const e of saved || []) {
    const k = exercisePickFingerprint(e);
    remaining.set(k, (remaining.get(k) || 0) + 1);
  }
  const out = [];
  for (const e of current || []) {
    const k = exercisePickFingerprint(e);
    const n = remaining.get(k) || 0;
    if (n > 0) remaining.set(k, n - 1);
    else out.push(e);
  }
  return out;
}

/**
 * When the wheels date changes: reload that day, but carry only NEW unsaved
 * picks (not entries already saved on the previous day).
 */
function onExerciseEntryDateChange(nextKey) {
  const key = String(nextKey || toDateKey()).slice(0, 10);
  const prevKey = String(
    (calorieQuickEdit && calorieQuickEdit.date) || exWheelsDateKey || toDateKey(),
  ).slice(0, 10);
  if (calorieQuickEdit) calorieQuickEdit = { ...calorieQuickEdit, date: key };
  if (!key || key === prevKey) return;

  if (exDrumDirty) {
    if (!upsertExerciseFromDrums()) {
      if (calorieQuickEdit) calorieQuickEdit = { ...calorieQuickEdit, date: prevKey };
      calorieEntryDateCtl?.set(prevKey, { silent: true });
      return;
    }
  }

  const sheet = ensureCaloriePayload();
  const prevDay = sheet.days.find((d) => d.date === prevKey) || null;
  const prevSaved = prevDay ? dayExerciseEntries(sheet, prevDay) : [];
  const newPicks = unsavedExercisePicks(exEntries, prevSaved).map((e) => {
    const copy = { ...e };
    delete copy.key; // fresh key on the new day at save
    return copy;
  });

  openExerciseWheels(key);
  if (newPicks.length) {
    for (const p of newPicks) exEntries.push(p);
    paintExerciseList();
  }
}

function destroyBodyEntryDate() {
  if (bodyEntryDateCtl) {
    try { bodyEntryDateCtl.destroy(); } catch { /* */ }
    bodyEntryDateCtl = null;
  }
  if (els.bodyEntryDateHost) els.bodyEntryDateHost.hidden = true;
}

function destroySetsEntryDate() {
  if (setsEntryDateCtl) {
    try { setsEntryDateCtl.destroy(); } catch { /* */ }
    setsEntryDateCtl = null;
  }
}

/** Selected date for sets sheet (falls back to ctx). */
function setsSheetDateKey() {
  if (setsEntryDateCtl) return setsEntryDateCtl.get();
  return String(setsSheetCtx?.date || toDateKey()).slice(0, 10);
}

/** Primary-button suffix: ` · เมื่อวาน` when not today. */
function entryDateBtnSuffix(dateKey) {
  const key = String(dateKey || toDateKey()).slice(0, 10);
  const today = toDateKey();
  if (key === today) return '';
  return ` · ${entryDateRelativeLabel(key, today)}`;
}

/** Scroll the calorie table to a day row after a backdated save. */
function scrollCalorieToDate(dateKey) {
  const key = String(dateKey || '').slice(0, 10);
  if (!key || !els.calorieScroll) return;
  requestAnimationFrame(() => {
    const tr = els.calorieScroll.querySelector?.(`tr[data-date="${CSS.escape(key)}"]`);
    if (tr && typeof tr.scrollIntoView === 'function') {
      try { tr.scrollIntoView({ block: 'nearest', behavior: 'auto' }); } catch { /* */ }
    }
    syncCalorieMonthFromScroll();
  });
}

/** Selected muscle tree node id (for +ย่อย / rename). */
let muscleSelectedId = null;
/** In-memory only — resets to 7d on reload. */
let muscleWeekMode = '7d';
/** @type {{ gid: string, raw: string, unit: 'sets'|'days', err?: string } | null} */
let muscleWeekEdit = null;
/** Groups folded in the muscle table (all open by default); per device, not synced. */
const MUSCLE_COLLAPSED_KEY = 'pnote_muscle_collapsed';
const muscleCollapsedIds = new Set((() => {
  try {
    const v = JSON.parse(store.getItem(MUSCLE_COLLAPSED_KEY) || '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
})());

function saveMuscleCollapsed() {
  try { store.setItem(MUSCLE_COLLAPSED_KEY, JSON.stringify([...muscleCollapsedIds])); } catch { /* ignore */ }
}

function unfoldMuscleGroup(id) {
  if (id && muscleCollapsedIds.delete(id)) saveMuscleCollapsed();
}
/** Groups open in the manage sheet (sheet-local; reset on open). */
const muscleManageOpen = new Set();
/** Live drag in the manage list (row, pointer, drop target) — null when idle. */
let muscleDrag = null;
/** Meal drum / pad controllers (kcal / protein) — mounted while meal sheet is open. */
let mealDrumKcal = null;
let mealDrumProt = null;
/** After กดเคลียร์ in meal edit — next save deletes the meal slot. */
let mealDrumCleared = false;
/** Past days confirmed for edit this session (dayId → true). */
const unlockedPastDayIds = new Set();

const MEAL_DRUM_KCAL_DEFAULT = 0;
const MEAL_DRUM_PROT_DEFAULT = 0;
const MEAL_ENTRY_MODE_KEY = 'pnote-entry-mode';

function getMealEntryMode() {
  try {
    return store.getItem(MEAL_ENTRY_MODE_KEY) === 'slider' ? 'slider' : 'buttons';
  } catch {
    return 'buttons';
  }
}

function setMealEntryMode(mode) {
  try {
    store.setItem(MEAL_ENTRY_MODE_KEY, mode === 'slider' ? 'slider' : 'buttons');
  } catch { /* ignore */ }
}

function mealEntryCopy() {
  const buttons = getMealEntryMode() === 'buttons';
  return {
    needValue: buttons ? 'ใส่แคลหรือโปรตีนก่อน' : 'เลื่อนลูกกลิ้งแคล/โปรตีนก่อน',
    needCal: buttons ? 'ใส่แคลหรือโปรตีนก่อน' : 'เลื่อนลูกกลิ้งแคลก่อน',
    addHint: buttons
      ? 'แตะ + เพื่อบวก · แตะตัวเลขเพื่อพิมพ์ · หลายอย่างกด + ใส่รวม'
      : 'เลื่อนลูกกลิ้งแคล (ทีละ 10) และโปรตีน (ทีละ 1) · กินหลายอย่างกด + ใส่รวมเป็น 1 มื้อ',
    editHint: buttons
      ? 'แตะปุ่ม + เพื่อแก้ · กดลบเพื่อลบมื้อนี้'
      : 'เลื่อนลูกกลิ้งเพื่อแก้ · กดลบเพื่อลบมื้อนี้',
    editEmptyHint: buttons
      ? 'แตะปุ่ม + เพื่อบวกแคล/โปรตีน · ปักหมุดพักไว้รอรวมได้'
      : 'เลื่อนลูกกลิ้งแคล/โปรตีน · ปักหมุดพักไว้รอรวมได้',
    barDirty: buttons ? 'ค่าที่ใส่จะรวมด้วยตอนบันทึก' : 'ค่าบนลูกกลิ้งจะรวมด้วยตอนบันทึก',
    barClean: buttons ? 'ใส่อย่างต่อไป หรือกดบันทึก' : 'หมุนเพิ่มอย่างต่อไป หรือกดบันทึก',
    batchHintAdd: (n) => (buttons
      ? `พักไว้ ${n} อย่าง · ใส่อย่างต่อไปแล้วกด + หรือกดบันทึกรวมเป็น 1 มื้อ`
      : `พักไว้ ${n} อย่าง · หมุนอย่างต่อไปแล้วกด + หรือกดบันทึกรวมเป็น 1 มื้อ`),
  };
}

function syncMealDrumReadout() {
  if (!els.cqDrumReadoutVal) return;
  if (mealDrumCleared) {
    els.cqDrumReadoutVal.textContent = 'ว่าง · บันทึกเพื่อลบมื้อนี้';
    return;
  }
  const cal = mealDrumCal();
  const prot = mealDrumProtG();
  els.cqDrumReadoutVal.textContent = `${cal} kcal · โปรตีน ${prot} ก`;
}

/** Exact kcal/protein from a chip or saved meal, kept until the wheel is turned (wheels snap to steps). */
let mealDrumExactCal = null;
let mealDrumExactProt = null;

function mealDrumCal() {
  return mealDrumExactCal ?? mealDrumKcal?.getValue?.() ?? MEAL_DRUM_KCAL_DEFAULT;
}

function mealDrumProtG() {
  return mealDrumExactProt ?? mealDrumProt?.getValue?.() ?? MEAL_DRUM_PROT_DEFAULT;
}

function destroyMealDrums() {
  try { mealDrumKcal?.destroy?.(); } catch { /* ignore */ }
  try { mealDrumProt?.destroy?.(); } catch { /* ignore */ }
  mealDrumKcal = null;
  mealDrumProt = null;
}

function mealPadOnChange() {
  mealDrumCleared = false;
  if (els.calorieMealDrums) delete els.calorieMealDrums.dataset.cleared;
  markMealDrumDirty();
  syncMealDrumReadout();
}

function ensureMealDrums(cal = MEAL_DRUM_KCAL_DEFAULT, prot = MEAL_DRUM_PROT_DEFAULT) {
  destroyMealDrums();
  let rawCal = Math.round(Number(cal));
  if (!Number.isFinite(rawCal) || rawCal < 0) rawCal = 0;
  let rawProt = Math.round(Number(prot));
  if (!Number.isFinite(rawProt) || rawProt < 0) rawProt = 0;

  if (getMealEntryMode() === 'buttons') {
    if (!els.cqPadKcal || !els.cqPadProt) return;
    const c = Math.max(0, Math.min(5000, rawCal));
    const p = Math.max(0, Math.min(500, rawProt));
    mealDrumExactCal = null;
    mealDrumExactProt = null;
    mealDrumKcal = mountQuickAddPad(els.cqPadKcal, {
      value: c,
      max: 5000,
      steps: [1, 10, 50, 100],
      unit: 'kcal',
      label: 'แคลอรี่',
      ariaLabel: 'แคลอรี่',
      onChange: mealPadOnChange,
    });
    mealDrumProt = mountQuickAddPad(els.cqPadProt, {
      value: p,
      max: 500,
      steps: [1, 5, 10, 20],
      unit: 'ก',
      label: 'โปรตีน',
      ariaLabel: 'โปรตีนกรัม',
      onChange: mealPadOnChange,
    });
  } else {
    if (!els.cqDrumKcal || !els.cqDrumProt) return;
    // Snap kcal to nearest step of 10 within 0–1000 (0 is a valid idle state).
    const c = Math.max(0, Math.min(1000, Math.round(rawCal / 10) * 10));
    const p = Math.max(0, Math.min(500, rawProt));
    mealDrumExactCal = rawCal !== c ? rawCal : null;
    mealDrumExactProt = rawProt !== p ? rawProt : null;

    mealDrumKcal = mountDrumPicker(els.cqDrumKcal, {
      min: 0,
      max: 1000,
      step: 10,
      value: c,
      ariaLabel: 'แคลอรี่',
      flickGain: 2.2,
      onChange: (v) => {
        if (v !== c) mealDrumExactCal = null;
        mealPadOnChange();
      },
    });
    mealDrumProt = mountDrumPicker(els.cqDrumProt, {
      min: 0,
      max: 500,
      step: 1,
      value: p,
      unit: 'ก',
      ariaLabel: 'โปรตีนกรัม',
      flickGain: 1.85,
      onChange: (v) => {
        if (v !== p) mealDrumExactProt = null;
        mealPadOnChange();
      },
    });
  }
  mealDrumCleared = false;
  if (els.calorieMealDrums) delete els.calorieMealDrums.dataset.cleared;
  resetMealDrumBaseline();
  syncMealDrumReadout();
  syncMealBatchChrome();
}

/*
 * Meal batch: several foods eaten in one sitting, parked with "+ ใส่รวม" and saved as a
 * single meal (kcal / protein summed). Kept on this device so it survives closing the sheet.
 */
const MEAL_BATCH_KEY = 'pnote_meal_batch';
const MEAL_BATCH_MAX = 30;
const MEAL_LABEL_MAX = 80;
/** @type {{ cal: number, prot: number, label: string }[]} */
let mealBatch = loadMealBatch();
/**
 * Pick shown when the wheels were last reset or parked. A different pick now → saving
 * includes it (moving a wheel away and back, or typing then erasing a name, does not count).
 */
let mealDrumBaseline = '';

function loadMealBatch() {
  try {
    const raw = JSON.parse(store.getItem(MEAL_BATCH_KEY) || '[]');
    return (Array.isArray(raw) ? raw : [])
      .map((x) => ({
        cal: Math.round(Number(x?.cal)),
        prot: Math.max(0, Math.round(Number(x?.prot) || 0)),
        label: String(x?.label || '').trim().slice(0, MEAL_LABEL_MAX),
      }))
      .filter((x) => x.cal > 0 || x.prot > 0)
      .slice(0, MEAL_BATCH_MAX);
  } catch {
    return [];
  }
}

function saveMealBatch() {
  // Edit-existing uses an in-memory pending list only — never clobber the FAB parked list.
  if (calorieQuickEdit) return;
  try {
    if (mealBatch.length) store.setItem(MEAL_BATCH_KEY, JSON.stringify(mealBatch));
    else store.removeItem(MEAL_BATCH_KEY);
  } catch (e) {
    if (isQuotaError(e)) setStatus('พื้นที่เครื่องเต็ม — ข้อมูลยังไม่ถูกบันทึก', { forceToast: true, ms: 6000 });
  }
}

/** Batch / รอรวม UI applies in meal mode for both add and edit-existing. */
function mealBatchActive() {
  return calorieQuickMode === 'meal';
}

/** True when the meal slot already has a saved "cal,prot" value. */
function mealSlotHasValue(day, mealIndex) {
  if (!day || !Number.isFinite(mealIndex) || mealIndex < 0) return false;
  const meals = expandMealsForEdit(day.meals);
  const cell = meals[mealIndex];
  return cell != null && !parseMealCell(cell).empty;
}

function markMealDrumDirty() {
  syncMealBatchChrome();
}

function currentMealPick() {
  if (!mealDrumKcal) return null;
  const cal = Math.round(mealDrumCal());
  const prot = Math.max(0, Math.round(mealDrumProtG()));
  if (!(cal > 0 || prot > 0)) return null;
  return { cal, prot, label: String(els.calorieQuickLabel?.value || '').trim().slice(0, MEAL_LABEL_MAX) };
}

const mealPickKey = (p) => (p ? `${p.cal}|${p.prot}|${p.label}` : '');

function resetMealDrumBaseline() {
  mealDrumBaseline = mealPickKey(currentMealPick());
}

function mealDrumIsDirty() {
  return mealPickKey(currentMealPick()) !== mealDrumBaseline;
}

/** Foods that the next save turns into one meal (parked ± dirty positive pad/drum pick). */
function mealBatchItemsToSave() {
  const pick = currentMealPick(); // null unless cal > 0 || prot > 0
  const includePick = mealDrumIsDirty() && pick;
  if (!mealBatch.length) return includePick ? [pick] : [];
  return includePick ? [...mealBatch, pick] : [...mealBatch];
}

function mealBatchSum(items) {
  return items.reduce((s, x) => ({ cal: s.cal + x.cal, prot: s.prot + x.prot }), { cal: 0, prot: 0 });
}

/** One meal "cal,prot" from batched foods; names go to the day note separately (no length cut here). */
function mealBatchPair(items) {
  const { cal, prot } = mealBatchSum(items);
  return `${cal},${prot}`;
}

function mealBatchLabel(items) {
  return items.map((x) => x.label).filter(Boolean).join(' + ');
}

function addMealToBatch() {
  if (!mealBatchActive()) return;
  const pick = currentMealPick();
  if (!pick) {
    setStatus(mealEntryCopy().needCal, { forceToast: true, ms: 1600 });
    return;
  }
  if (mealBatch.length >= MEAL_BATCH_MAX) {
    setStatus(`พักไว้ได้สูงสุด ${MEAL_BATCH_MAX} อย่างต่อมื้อ`, { forceToast: true, ms: 1800 });
    return;
  }
  mealBatch.push(pick);
  saveMealBatch();
  if (els.calorieQuickLabel) els.calorieQuickLabel.value = '';
  // Reset drums to 0/0 so leftover values cannot ride into the next save.
  ensureMealDrums(MEAL_DRUM_KCAL_DEFAULT, MEAL_DRUM_PROT_DEFAULT);
  paintMealBatch(mealBatch.length - 1);
  syncMealBatchChrome();
  syncMealPinButton();
}

function removeMealFromBatch(i) {
  if (!Number.isInteger(i) || !mealBatch[i]) return;
  mealBatch.splice(i, 1);
  saveMealBatch();
  paintMealBatch();
  syncMealBatchChrome();
}

async function clearMealBatch() {
  if (!mealBatch.length) return;
  const ok = await showConfirm(`ล้างอาหารที่พักไว้ ${mealBatch.length} อย่าง?`, { okLabel: 'ล้าง', cancelLabel: 'ยกเลิก', danger: true });
  if (!ok) return;
  mealBatch = [];
  saveMealBatch();
  paintMealBatch();
  syncMealBatchChrome();
}

function paintMealBatch(flashIndex = -1) {
  const host = els.cqMealList;
  if (!host) return;
  if (!mealBatchActive() || !mealBatch.length) {
    host.hidden = true;
    host.innerHTML = '';
    return;
  }
  host.hidden = false;
  const pins = getCalorieMealPins();
  const pinKeys = new Set(pins.map((p) => mealPinKey(p.name)));
  const { cal, prot } = mealBatchSum(mealBatchItemsToSave());
  const rows = mealBatch.map((x, i) => {
    const name = x.label || `อย่างที่ ${i + 1}`;
    const hasName = Boolean(String(x.label || '').trim());
    const pinned = hasName && pinKeys.has(mealPinKey(x.label));
    const pinBtn = hasName
      ? `<button type="button" class="cq-ex-pin${pinned ? ' is-pinned' : ''}" data-meal-pin="${i}" aria-label="${pinned ? 'เลิกปักหมุด' : 'ปักหมุด'} ${escAttr(name)}" aria-pressed="${pinned ? 'true' : 'false'}">📌</button>`
      : '';
    return `<div class="cq-ex-row${i === flashIndex ? ' is-flash' : ''}"><span class="cq-ex-pick cq-meal-item"><span class="cq-ex-name">${escapeHtml(name)}</span><span class="cq-ex-kcal">${x.cal} · ${x.prot} ก</span></span>${pinBtn}<button type="button" class="cq-ex-del" data-meal-del="${i}" aria-label="เอา ${escAttr(name)} ออก">×</button></div>`;
  }).join('');
  host.innerHTML = `<div class="cq-ex-head"><span>พักไว้ ${mealBatch.length} อย่าง · <button type="button" class="cq-meal-clear" data-meal-clear>ล้าง</button></span><strong>${cal} kcal · ${prot} ก</strong></div>${rows}`;
  // Scroll only the list (not the sheet) so the newest row shows under the pinned header.
  if (flashIndex >= 0) {
    host.scrollTop = host.scrollHeight;
    // Short phones: lift the sheet so the list's last row isn't under the pinned save bar.
    const sheet = host.closest('.calorie-quick-sheet');
    const bar = sheet?.querySelector('.calorie-quick-actions');
    if (sheet && bar) {
      const over = host.getBoundingClientRect().bottom - bar.getBoundingClientRect().top + 6;
      if (over > 0) sheet.scrollTop += over;
    }
  }
}

function syncMealBatchChrome() {
  const active = mealBatchActive();
  if (els.cqMealBar) els.cqMealBar.hidden = !active;
  if (!active) {
    if (els.cqMealList) els.cqMealList.hidden = true;
    if (els.calorieQuickOk) els.calorieQuickOk.disabled = false;
    return;
  }
  const editing = Boolean(calorieQuickEdit);
  const items = mealBatchItemsToSave();
  const dirty = mealDrumIsDirty();
  const copy = mealEntryCopy();
  if (els.cqMealBarText) {
    els.cqMealBarText.textContent = mealBatch.length
      ? (dirty ? copy.barDirty : copy.barClean)
      : 'กินหลายอย่างใน 1 มื้อ? กด + พักไว้ก่อน';
  }
  if (els.calorieQuickHint) {
    if (mealBatch.length) {
      els.calorieQuickHint.textContent = editing
        ? `พักไว้ ${mealBatch.length} อย่าง · บันทึกจะแทนที่มื้อนี้ด้วยผลรวม`
        : copy.batchHintAdd(mealBatch.length);
    } else if (!editing) {
      els.calorieQuickHint.textContent = copy.addHint;
    }
    // editing + empty pending: keep the hint set by openCalorieCellEditor
  }
  if (els.calorieQuickOk) {
    const suffix = (!editing) ? entryDateBtnSuffix(calorieQuickDateKey()) : '';
    els.calorieQuickOk.textContent = mealBatch.length
      ? `บันทึกรวม ${items.length} อย่าง${suffix}`
      : (editing ? 'บันทึก' : `เพิ่ม${suffix}`);
    // Add mode: nothing to save until parked foods or a positive dirty pad/drum pick.
    els.calorieQuickOk.disabled = !editing && items.length === 0;
  }
  const headStrong = els.cqMealList?.querySelector?.('.cq-ex-head strong');
  if (headStrong) {
    const sum = mealBatchSum(items);
    headStrong.textContent = `${sum.cal} kcal · ${sum.prot} ก`;
  }
}

function setMealQuickChrome(visible) {
  const sheet = els.calorieQuickOverlay?.querySelector?.('.calorie-quick-sheet');
  sheet?.classList.toggle('is-meal-drums', Boolean(visible));
  const mode = getMealEntryMode();
  const slider = mode === 'slider';
  if (els.cqEntryMode) {
    els.cqEntryMode.hidden = !visible;
    els.cqEntryMode.querySelectorAll('[data-entry-mode]').forEach((btn) => {
      const on = btn.dataset.entryMode === mode;
      btn.setAttribute('aria-checked', on ? 'true' : 'false');
      btn.classList.toggle('is-active', on);
    });
  }
  if (els.calorieMealDrums) els.calorieMealDrums.hidden = !(visible && slider);
  if (els.calorieMealPads) els.calorieMealPads.hidden = !(visible && !slider);
  if (els.cqDrumReadout) els.cqDrumReadout.hidden = !visible;
  if (els.cqMealLabelRow) els.cqMealLabelRow.hidden = !visible;
  else if (els.calorieQuickLabel) els.calorieQuickLabel.hidden = !visible;
  if (els.calorieQuickInput) els.calorieQuickInput.hidden = Boolean(visible);
  if (!visible && els.calorieQuickPins) {
    els.calorieQuickPins.hidden = true;
    els.calorieQuickPins.innerHTML = '';
  }
  if (visible) syncMealPinButton();
}

function switchMealEntryMode(nextMode) {
  const next = nextMode === 'slider' ? 'slider' : 'buttons';
  if (next === getMealEntryMode()) return;
  setMealEntryMode(next);
  const baseline = mealDrumBaseline;
  const cleared = mealDrumCleared;
  const cal = mealDrumCal();
  const prot = mealDrumProtG();
  ensureMealDrums(cal, prot);
  mealDrumBaseline = baseline;
  mealDrumCleared = cleared;
  if (cleared && els.calorieMealDrums) els.calorieMealDrums.dataset.cleared = '1';
  setMealQuickChrome(true);
  syncMealDrumReadout();
  syncMealBatchChrome();
  if (els.calorieQuickHint && calorieQuickEdit && !mealBatch.length) {
    const copy = mealEntryCopy();
    const had = mealSlotHasValue(
      findCalorieDay(ensureCaloriePayload(), calorieQuickEdit.dayId, calorieQuickEdit.date),
      calorieQuickEdit.mealIndex,
    );
    els.calorieQuickHint.textContent = had ? copy.editHint : copy.editEmptyHint;
  }
}

function applyMealTextToDrums(text) {
  const parsed = parseQuickMeal(String(text || '').trim())
    || (() => {
      const m = parseMealCell(text);
      if (m.empty) return null;
      return { cal: m.cal, prot: m.prot, label: '' };
    })();
  if (!parsed) return false;
  // A chip is a new pick: keep the pre-chip baseline so it counts as changed.
  const baseline = mealDrumBaseline;
  ensureMealDrums(parsed.cal, parsed.prot);
  if (els.calorieQuickLabel) {
    els.calorieQuickLabel.value = parsed.label || '';
  }
  mealDrumBaseline = baseline;
  markMealDrumDirty();
  syncMealPinButton();
  return true;
}

function getCalorieMealPins() {
  if (!state.settings) state.settings = loadSettings();
  return normalizeCalorieMealPins(state.settings.calorieMealPins);
}

function persistCalorieMealPins(next, status) {
  if (!state.settings) state.settings = loadSettings();
  state.settings.calorieMealPins = normalizeCalorieMealPins(next);
  saveSettings(state.settings);
  paintCalorieMealPins();
  paintMealBatch();
  syncMealPinButton();
  if (status) setStatus(status, { forceToast: true, ms: 1400 });
}

function isMealNamePinned(name) {
  const key = mealPinKey(name);
  if (!key) return false;
  return getCalorieMealPins().some((p) => mealPinKey(p.name) === key);
}

function syncMealPinButton() {
  const btn = els.cqMealPinLabel;
  if (!btn) return;
  const name = String(els.calorieQuickLabel?.value || '').trim();
  const pinned = Boolean(name) && isMealNamePinned(name);
  btn.classList.toggle('is-pinned', pinned);
  btn.setAttribute('aria-pressed', pinned ? 'true' : 'false');
  btn.setAttribute('aria-label', pinned ? 'เลิกปักหมุดมื้อนี้' : 'ปักหมุดมื้อนี้');
}

function toggleCurrentMealPin() {
  const name = String(els.calorieQuickLabel?.value || '').trim();
  if (!name) {
    setStatus('ใส่ชื่อก่อนปักหมุด', { forceToast: true, ms: 1600 });
    return;
  }
  if (isMealNamePinned(name)) {
    persistCalorieMealPins(removeCalorieMealPin(getCalorieMealPins(), name), 'เลิกปักหมุดแล้ว');
    return;
  }
  const pick = currentMealPick();
  if (!pick) {
    setStatus(mealEntryCopy().needCal, { forceToast: true, ms: 1600 });
    return;
  }
  const { list, action } = upsertCalorieMealPin(getCalorieMealPins(), {
    name,
    cal: pick.cal,
    prot: pick.prot,
  });
  if (action === 'need-name') {
    setStatus('ใส่ชื่อก่อนปักหมุด', { forceToast: true, ms: 1600 });
    return;
  }
  const msg = action === 'updated' ? 'อัปเดตหมุดแล้ว' : action === 'exists' ? 'ปักหมุดไว้แล้ว' : 'ปักหมุดแล้ว';
  persistCalorieMealPins(list, msg);
}

function pinMealBatchItem(index) {
  const item = mealBatch[index];
  if (!item) return;
  const name = String(item.label || '').trim();
  if (!name) {
    setStatus('ใส่ชื่อก่อนปักหมุด', { forceToast: true, ms: 1600 });
    return;
  }
  if (isMealNamePinned(name)) {
    persistCalorieMealPins(removeCalorieMealPin(getCalorieMealPins(), name), 'เลิกปักหมุดแล้ว');
    return;
  }
  const { list, action } = upsertCalorieMealPin(getCalorieMealPins(), {
    name,
    cal: item.cal,
    prot: item.prot,
  });
  if (action === 'need-name') {
    setStatus('ใส่ชื่อก่อนปักหมุด', { forceToast: true, ms: 1600 });
    return;
  }
  const msg = action === 'updated' ? 'อัปเดตหมุดแล้ว' : action === 'exists' ? 'ปักหมุดไว้แล้ว' : 'ปักหมุดแล้ว';
  persistCalorieMealPins(list, msg);
}

function unpinMealByName(name) {
  const key = mealPinKey(name);
  if (!key) return;
  persistCalorieMealPins(removeCalorieMealPin(getCalorieMealPins(), name), 'เลิกปักหมุดแล้ว');
}

/** Pin chip → always park into the pending รอรวม list (add and edit-existing). */
function applyPinnedMeal(pin) {
  const name = String(pin?.name || '').trim();
  const cal = Math.round(Number(pin?.cal));
  const prot = Math.max(0, Math.round(Number(pin?.prot)));
  if (!name || !(cal > 0) || !Number.isFinite(prot)) return;
  if (calorieQuickMode !== 'meal') return;
  if (mealBatch.length >= MEAL_BATCH_MAX) {
    setStatus(`พักไว้ได้สูงสุด ${MEAL_BATCH_MAX} อย่างต่อมื้อ`, { forceToast: true, ms: 1800 });
    return;
  }
  mealBatch.push({
    cal,
    prot,
    label: name.slice(0, MEAL_LABEL_MAX),
  });
  saveMealBatch();
  paintMealBatch(mealBatch.length - 1);
  syncMealBatchChrome();
}

function paintCalorieMealPins() {
  const wrap = els.calorieQuickPins;
  if (!wrap) return;
  if (calorieQuickMode !== 'meal') {
    wrap.hidden = true;
    wrap.innerHTML = '';
    return;
  }
  const pins = getCalorieMealPins();
  if (!pins.length) {
    wrap.hidden = true;
    wrap.innerHTML = '';
    return;
  }
  wrap.hidden = false;
  const chips = pins.map((p) => {
    const label = `${p.name} · ${p.cal}/${p.prot}`;
    return `<div class="cq-pin-chip-wrap"><button type="button" class="cq-freq-chip cq-pin-chip" data-meal-pin-add="${escAttr(p.name)}" data-pin-cal="${p.cal}" data-pin-prot="${p.prot}" title="${escAttr(label)}" aria-label="เพิ่ม ${escAttr(p.name)}">${escapeHtml(label)}</button><button type="button" class="cq-pin-chip-x" data-meal-pin-remove="${escAttr(p.name)}" aria-label="เลิกปักหมุด ${escAttr(p.name)}">×</button></div>`;
  }).join('');
  wrap.innerHTML = `<div class="cq-freq-grid" aria-label="มื้อที่ปักหมุด">${chips}</div>`;
}

/* ---- Exercise wheels: หมวด · ท่า · แคล (same sheet/layout as meal wheels) ---- */
const EX_BURN_DEFAULT = 1;
const EX_CARDIO_DEFAULT = 100;
let exDrumGroup = null;
let exDrumMove = null;
let exDrumBurn = null;
let exCatalog = [];
/** Working list for the day being edited — saved as a whole on บันทึก. */
let exEntries = [];
/** Date key that `exEntries` was last loaded/targeted for (wheels sheet). */
let exWheelsDateKey = '';
/** Wheels moved since the last add/load → บันทึก includes the current pick. */
let exDrumDirty = false;
/** Pick the wheels showed after the last add/load; landing back on it is not a change. */
let exDrumCleanKey = '';
/** Selected lifestyle burn kind in the mus sheet (`sex` | `oral` | ''). */
let exLifestyleKind = '';
/** Index in exEntries being edited via lifestyle fields, or -1 when adding. */
let exLifestyleEditIndex = -1;
/** Skip minutes→kcal sync once after a manual kcal edit. */
let exLifestyleKcalManual = false;

function exerciseDrumKey() {
  return `${exSelectedMove()?.id || ''}|${exDrumBurn?.getValue?.() ?? ''}`;
}

function markExerciseDrumClean() {
  exDrumDirty = false;
  exDrumCleanKey = exerciseDrumKey();
}

function markExerciseDrumMoved() {
  exDrumDirty = exerciseDrumKey() !== exDrumCleanKey;
}

function exGroupById(id) {
  return exCatalog.find((g) => g.id === id) || exCatalog[0] || null;
}

function exSelectedMove() {
  const group = exGroupById(exDrumGroup?.getValue?.());
  if (!group) return null;
  const id = exDrumMove?.getValue?.();
  return group.moves.find((m) => m.id === id) || group.moves[0] || null;
}

function destroyExerciseDrums() {
  [exDrumGroup, exDrumMove, exDrumBurn].forEach((d) => {
    try { d?.destroy?.(); } catch { /* ignore */ }
  });
  exDrumGroup = null;
  exDrumMove = null;
  exDrumBurn = null;
}

function mountExerciseMoveDrum(group, moveId = '') {
  try { exDrumMove?.destroy?.(); } catch { /* ignore */ }
  exDrumMove = mountDrumPicker(els.cqDrumMove, {
    items: (group?.moves || []).map((m) => ({ value: m.id, label: m.name })),
    value: moveId || group?.moves?.[0]?.id,
    ariaLabel: 'กล้าม',
    flickGain: 1.4,
    onChange: () => {
      fitExerciseBurnToMove();
      markExerciseDrumMoved();
      syncExerciseBar();
    },
  });
}

/** Strength = mark 1 · cardio = real kcal (jump off the tiny marker values). */
function fitExerciseBurnToMove() {
  const move = exSelectedMove();
  if (!move || !exDrumBurn) return;
  const cur = Number(exDrumBurn.getValue());
  if (!move.cardio && cur !== 1) exDrumBurn.setValue(1, { quiet: true });
  else if (move.cardio && cur < 10) exDrumBurn.setValue(EX_CARDIO_DEFAULT, { quiet: true });
}

function ensureExerciseDrums({ nodeId = '', burn = EX_BURN_DEFAULT } = {}) {
  if (!els.cqDrumGroup || !els.cqDrumMove || !els.cqDrumBurn) return;
  destroyExerciseDrums();
  exCatalog = exercisePickerCatalog(ensureCaloriePayload().muscleTree);
  const group = exCatalog.find((g) => g.moves.some((m) => m.id === nodeId)) || exCatalog[0];
  exDrumGroup = mountDrumPicker(els.cqDrumGroup, {
    items: exCatalog.map((g) => ({ value: g.id, label: g.name })),
    value: group?.id,
    ariaLabel: 'หมวด',
    flickGain: 1.4,
    onChange: (gid) => {
      mountExerciseMoveDrum(exGroupById(gid));
      fitExerciseBurnToMove();
      markExerciseDrumMoved();
      syncExerciseBar();
    },
  });
  mountExerciseMoveDrum(group, nodeId);
  const b = Math.round(Number(burn)) > 0 ? Math.round(Number(burn)) : EX_BURN_DEFAULT;
  const steps = EXERCISE_BURN_STEPS.includes(b)
    ? EXERCISE_BURN_STEPS
    : [...EXERCISE_BURN_STEPS, b].sort((x, y) => x - y);
  exDrumBurn = mountDrumPicker(els.cqDrumBurn, {
    items: steps.map((v) => ({ value: v, label: String(v) })),
    value: b,
    ariaLabel: 'แคลที่เบิร์น',
    flickGain: 1.85,
    onChange: () => {
      markExerciseDrumMoved();
      syncExerciseBar();
    },
  });
  if (exSelectedMove()?.cardio === false) exDrumBurn?.setValue?.(1, { quiet: true });
  markExerciseDrumClean();
  syncExerciseBar();
}

function syncExerciseBar() {
  const move = exSelectedMove();
  const burn = exDrumBurn?.getValue?.();
  if (els.cqExReadout) {
    els.cqExReadout.textContent = !move
      ? '—'
      : move.cardio
        ? `${move.label} · ${burn} kcal · หักดุลแคล`
        : `${move.label} · เล่น · ไม่นับแคล`;
    els.cqExReadout.classList.toggle('is-cardio', Boolean(move?.cardio));
  }
  if (els.cqExAdd) {
    const exists = Boolean(move && exEntries.some((e) => e.nodeId === move.id));
    els.cqExAdd.textContent = exists ? 'อัปเดตท่านี้' : '+ เพิ่มท่านี้';
    els.cqExAdd.disabled = !move;
  }
  paintExerciseMoveMap(move);
}

/** Wheel picker: light up the muscles the selected move works. */
function paintExerciseMoveMap(move) {
  const host = els.cqExMap;
  if (!host) return;
  const bar = els.cqExBar;
  if (!move || move.cardio || (bar && bar.hidden)) {
    host.hidden = true;
    return;
  }
  const tree = ensureCaloriePayload().muscleTree;
  const node = (tree?.nodes || []).find((n) => n.id === move.id);
  const parent = node?.parentId ? tree.nodes.find((n) => n.id === node.parentId) : null;
  const m = resolveTreeMove(node || { name: move.name }, parent?.name || '');
  host.hidden = false;
  host.innerHTML = `${renderBodyPairHtml(musclePaintRoles(m.p, m.s), { compact: true })}
    <p class="cq-ex-map-cap">${m.p.length
    ? `หลัก: ${escapeHtml(m.p.map((id) => regionById(id)?.name).join(', '))}${m.s.length ? ` · รอง: ${escapeHtml(m.s.map((id) => regionById(id)?.name).join(', '))}` : ''}${m.source === 'guess' ? ' · เดาจากชื่อ' : ''}`
    : 'ยังไม่ระบุกล้าม · ตั้งได้ที่ โครงสร้าง → กล้าม'}</p>`;
}

function paintExerciseList(flashId = '') {
  const host = els.cqExList;
  if (!host) return;
  host.hidden = false;
  if (!exEntries.length) {
    exDelConfirm = null;
    host.innerHTML = `<p class="cq-ex-empty">ยังไม่มีรายการ · หมุนเลือกกล้ามแล้วกดบันทึก หรือกด + เพื่อใส่หลายกล้าม</p>${EX_MANAGE_BTN}`;
    return;
  }
  if (exDelConfirm != null && (exDelConfirm < 0 || exDelConfirm >= exEntries.length)) {
    exDelConfirm = null;
  }
  const burnsKcal = (e) => e.cardio || isLifestyleBurnLabel(e.label);
  const total = exEntries.reduce((s, e) => s + (burnsKcal(e) ? Number(e.burn) || 0 : 0), 0);
  const rows = exEntries.map((e, i) => {
    const tree = Boolean(e.nodeId);
    const life = lifestyleBurnKind(e.label);
    const kcal = burnsKcal(e);
    const flash = (tree && e.nodeId === flashId)
      || (!tree && flashId === `life:${i}`)
      || (!tree && life && flashId === `life:${life}`);
    const lifeCls = life === 'sex' ? ' is-lifestyle is-sex' : life === 'oral' ? ' is-lifestyle is-oral' : '';
    const cls = `cq-ex-row${flash ? ' is-flash' : ''}${tree ? '' : ' is-free'}${e.cardio && !life ? ' is-cardio' : ''}${lifeCls}${exDelConfirm === i ? ' is-confirm' : ''}`;
    if (exDelConfirm === i) {
      return `<div class="${cls}" data-ex-i="${i}">
        <p class="cq-ex-del-ask">ลบท่านี้?</p>
        <div class="cq-ex-del-actions">
          <button type="button" class="btn btn-secondary cq-ex-del-cancel" data-ex-del-cancel="${i}">ยกเลิก</button>
          <button type="button" class="btn btn-danger cq-ex-del-ok" data-ex-del-ok="${i}">ลบ</button>
        </div>
      </div>`;
    }
    const tip = life
      ? `${e.label} · เบิร์นไลฟ์สไตล์ · หักดุลแคล · แตะเพื่อแก้`
      : !tree
        ? `ท่าพิมพ์เอง (ไม่อยู่ในตารางกล้ามเนื้อ) · ${e.cardio ? 'คาดิโอ · หักดุลแคล' : 'ไม่นับแคล'} · ลบได้`
        : e.cardio ? 'คาดิโอ · หักดุลแคล · แตะเพื่อแก้' : 'ท่ากล้าม · ไม่นับแคล · แตะเพื่อแก้';
    const val = kcal ? (e.burn > 0 ? `−${e.burn}` : '0') : '✓';
    const canPick = tree || Boolean(life);
    const upDis = i === 0 ? ' disabled' : '';
    const downDis = i === exEntries.length - 1 ? ' disabled' : '';
    return `<div class="${cls}" data-ex-i="${i}"><button type="button" class="cq-ex-pick" data-ex-pick="${i}" title="${escAttr(tip)}"${canPick ? '' : ' disabled'}><span class="cq-ex-name">${escapeHtml(e.label)}</span><span class="cq-ex-kcal">${val}</span></button><button type="button" class="cq-ex-up" data-ex-up="${i}" aria-label="เลื่อนขึ้น"${upDis}>↑</button><button type="button" class="cq-ex-down" data-ex-down="${i}" aria-label="เลื่อนลง"${downDis}>↓</button><button type="button" class="cq-ex-del" data-ex-del="${i}" aria-label="ลบ ${escAttr(e.label)}">🗑 ลบ</button></div>`;
  }).join('');
  const head = total > 0 ? `เบิร์น −${total} kcal จากดุล` : 'ไม่หักแคล';
  host.innerHTML = `<div class="cq-ex-head"><span>${exEntries.length} ท่า</span><strong>${head}</strong></div>${rows}${EX_MANAGE_BTN}`;
}

/**
 * Order keys for a wheel list. Unkeyed rows get the next label#n after the
 * existing keys (mutates e.key) — stored keys are never renumbered.
 */
function exerciseOrderKeys(list) {
  const keyCounts = new Map();
  for (const e of list) {
    if (!e?.key) continue;
    const { label, n } = parseExerciseEntryKey(e.key);
    keyCounts.set(label, Math.max(keyCounts.get(label) || 0, n));
  }
  return list.map((e) => {
    if (e.key) return e.key;
    const lab = String(e.label || '').trim().slice(0, 40);
    const n = (keyCounts.get(lab) || 0) + 1;
    keyCounts.set(lab, n);
    const key = exerciseEntryKey(lab, n);
    e.key = key;
    return key;
  });
}

function exerciseListSig(list) {
  return (list || []).map((e) => `${e.nodeId || ''}|${e.label}|${e.burn}`).join('\n');
}

/**
 * Remove one wheel-list entry. A stored entry is removed from storage right away
 * (other unsaved picks stay in memory only); an unsaved pick is dropped locally.
 * Snackbar undo puts it back in both places.
 * @param {number} i
 */
function deleteExerciseEntryAt(i) {
  const removed = Number.isInteger(i) && i >= 0 ? exEntries[i] : null;
  if (!removed) return false;
  const dateKey = calorieQuickDateKey();
  const sheet = ensureCaloriePayload();
  const day = calorieQuickEdit
    ? findCalorieDay(sheet, calorieQuickEdit.dayId, dateKey)
    : sheet.days.find((d) => d.date === dateKey);
  const saved = day ? dayExerciseEntries(sheet, day) : [];
  const savedIdx = removed.key ? saved.findIndex((e) => e.key === removed.key) : -1;
  const stored = savedIdx >= 0;
  if (stored && !requireSyncReady()) return false;
  const dayId = day?.id || '';
  const dayDate = day?.date || dateKey;
  const nextSaved = stored ? saved.filter((_, idx) => idx !== savedIdx) : saved;
  if (stored) {
    let next = setDayExerciseEntries(sheet, dayDate, nextSaved, { order: nextSaved.map((e) => e.key) });
    if (!nextSaved.length) next = pruneFrequentMus(next);
    persistCalorie(next, { status: '', fullRender: true, immediate: true });
  }
  exEntries.splice(i, 1);
  const applyKeys = (map) => {
    exEntries = exEntries.map((e) => (e.key && map.has(e.key) ? { ...e, key: map.get(e.key) } : e));
  };
  let unkey = null;
  if (stored) {
    // Stored freeform keys can renumber (label#2 → label#1); keep memory in step.
    const cur = ensureCaloriePayload();
    const curDay = cur.days.find((d) => d.id === dayId) || cur.days.find((d) => d.date === dayDate);
    const fresh = curDay ? dayExerciseEntries(cur, curDay) : [];
    if (exerciseListSig(fresh) === exerciseListSig(nextSaved)) {
      applyKeys(new Map(nextSaved.map((e, j) => [e.key, fresh[j].key])));
      unkey = new Map(nextSaved.map((e, j) => [fresh[j].key, e.key]));
    }
  }
  exDelConfirm = null;
  if (exLifestyleEditIndex === i) {
    exLifestyleEditIndex = -1;
    syncLifestyleChrome();
  } else if (exLifestyleEditIndex > i) {
    exLifestyleEditIndex -= 1;
  }
  paintExerciseList();
  syncExerciseBar();
  syncCalorieQuickChrome();
  const listOpen = () => Boolean(els.calorieQuickOverlay && !els.calorieQuickOverlay.hidden
    && calorieQuickMode === 'mus' && calorieQuickDateKey() === dayDate);
  setStatus('ลบท่าแล้ว · เลิกทำ', {
    forceToast: true,
    ms: 6500,
    undo: () => {
      let restoredKey = removed.key;
      if (stored) {
        if (!requireSyncReady()) return;
        const cur = ensureCaloriePayload();
        const curDay = cur.days.find((d) => d.id === dayId) || cur.days.find((d) => d.date === dayDate);
        const curList = curDay ? dayExerciseEntries(cur, curDay) : [];
        let list;
        let order;
        if (exerciseListSig(curList) === exerciseListSig(nextSaved)) {
          list = saved;
          order = saved.map((e) => e.key);
          if (unkey && listOpen()) applyKeys(unkey);
        } else {
          // Day changed since the delete: re-insert without clobbering the newer edits.
          list = curList.map((e) => ({ ...e }));
          list.splice(Math.min(savedIdx, list.length), 0, { ...saved[savedIdx], key: '' });
          order = exerciseOrderKeys(list);
          restoredKey = '';
        }
        persistCalorie(setDayExerciseEntries(cur, dayDate, list, { order }), {
          status: '',
          fullRender: true,
          immediate: true,
        });
      }
      if (listOpen()) {
        const at = Math.min(i, exEntries.length);
        exEntries.splice(at, 0, { ...removed, key: restoredKey });
        if (exLifestyleEditIndex >= at) exLifestyleEditIndex += 1;
        paintExerciseList();
        syncExerciseBar();
        syncCalorieQuickChrome();
      }
      setStatus('คืนท่าแล้ว', { forceToast: true, ms: 1600 });
    },
  });
  return true;
}

function syncLifestyleChrome() {
  const kind = exLifestyleKind === 'sex' || exLifestyleKind === 'oral' ? exLifestyleKind : '';
  els.cqLifeSex?.classList.toggle('is-active', kind === 'sex');
  els.cqLifeOral?.classList.toggle('is-active', kind === 'oral');
  if (els.cqLifeApply) {
    const editing = exLifestyleEditIndex >= 0;
    els.cqLifeApply.textContent = editing ? 'อัปเดต' : '+ เพิ่ม';
    els.cqLifeApply.disabled = !kind;
  }
}

/** Today-card lifestyle quick-add (build 349) — persists immediately, not the overlay list. */
let ctcLifePickerKind = 'sex';
let ctcLifeKcalManual = false;
let ctcLifeLongPressTimer = 0;
let ctcLifeLongPressFired = false;

function countLifestyleBurnEntries(dayOrEntries) {
  if (Array.isArray(dayOrEntries)) {
    return dayOrEntries.filter((e) => isLifestyleBurnLabel(e?.label)).length;
  }
  const exercises = Array.isArray(dayOrEntries?.exercises) ? dayOrEntries.exercises : [];
  return exercises.reduce((n, cell) => {
    const p = parseExerciseCell(cell);
    return n + (isLifestyleBurnLabel(p.label) ? 1 : 0);
  }, 0);
}

function paintTodayLifeBadge(day) {
  const badge = els.ctcLifeBadge;
  if (!badge) return;
  const n = countLifestyleBurnEntries(day);
  if (n > 0) {
    badge.hidden = false;
    badge.textContent = `❤️ ×${n}`;
  } else {
    badge.hidden = true;
    badge.textContent = '';
  }
}

function setTodayLifePickerOpen(open) {
  const picker = els.ctcLifePicker;
  if (!picker) return;
  picker.hidden = !open;
  if (els.ctcLifeMore) els.ctcLifeMore.setAttribute('aria-expanded', open ? 'true' : 'false');
  if (open) {
    ctcLifeKcalManual = false;
    selectTodayLifePickerKind(ctcLifePickerKind || 'sex', { prefill: true });
  }
}

function selectTodayLifePickerKind(kind, { prefill = true } = {}) {
  const spec = lifestyleBurnSpec(kind);
  if (!spec) return;
  ctcLifePickerKind = spec.kind;
  els.ctcLifePicker?.querySelectorAll?.('[data-ctc-kind]')?.forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.ctcKind === spec.kind);
  });
  if (prefill) {
    if (els.ctcLifeMin) {
      els.ctcLifeMin.value = spec.defaultMin != null ? String(spec.defaultMin) : '';
    }
    if (els.ctcLifeKcal) {
      els.ctcLifeKcal.value = String(spec.defaultKcal);
    }
    ctcLifeKcalManual = false;
  }
}

/**
 * Shared gate for both lifestyle entry points (today card + exercise sheet).
 * @returns {{spec: object, burn: number}|null}
 */
function resolveLifestyleBurn(kind, burnOverride, currentCount) {
  if (!requireSyncReady()) return null;
  const spec = lifestyleBurnSpec(kind);
  if (!spec) return null;
  if (currentCount >= MAX_EXERCISE_SLOTS) {
    setStatus(`ได้สูงสุด ${MAX_EXERCISE_SLOTS} ท่าต่อวัน`, { forceToast: true, ms: 1800 });
    return null;
  }
  let burn = Math.round(Number(burnOverride != null ? burnOverride : spec.defaultKcal));
  if (!(burn > 0)) {
    setStatus('ใส่ kcal หรือนาทีก่อน', { forceToast: true, ms: 1600 });
    return null;
  }
  return { spec, burn: Math.min(5000, burn) };
}

/** Persist one lifestyle freeform cell; toast + undo restores the prior list. */
function appendTodayLifestyleBurn(kind, burnOverride = null, dateKey = null) {
  const key = dateKey || toDateKey();
  const sheet = ensureCaloriePayload();
  const day = sheet.days.find((d) => d.date === key) || null;
  const before = day ? dayExerciseEntries(sheet, day).map((e) => ({ ...e })) : [];
  const res = resolveLifestyleBurn(kind, burnOverride, before.length);
  if (!res) return false;
  const { spec, burn } = res;
  const nextEntries = [
    ...before,
    { nodeId: null, label: spec.label, burn, cardio: true },
  ];
  const next = setDayExerciseEntries(sheet, key, nextEntries);
  persistCalorie(next, { status: '', fullRender: true, immediate: true });
  setTodayLifePickerOpen(false);
  const prevUndo = lastUndoAction;
  setStatus(`บันทึก${spec.label} แล้ว · เลิกทำ`, {
    forceToast: true,
    ms: 6500,
    undo: () => {
      if (!requireSyncReady()) return;
      const cur = ensureCaloriePayload();
      const curDay = cur.days.find((d) => d.date === key) || null;
      const curEntries = curDay ? dayExerciseEntries(cur, curDay) : [];
      // Drop only the appended cell: restoring `before` would tombstone
      // anything synced in meanwhile (deletes are sticky).
      let idx = -1;
      for (let i = curEntries.length - 1; i >= 0; i -= 1) {
        const e = curEntries[i];
        if (!e.nodeId && e.label === spec.label && Math.round(Number(e.burn)) === burn) {
          idx = i;
          break;
        }
      }
      if (idx >= 0) {
        const restored = setDayExerciseEntries(cur, key, curEntries.filter((_, i) => i !== idx));
        persistCalorie(restored, { status: '', fullRender: true, immediate: true });
      }
      // Re-offer prior lifestyle undo on the toast (fab is hidden outside list view).
      if (prevUndo?.run) {
        setStatus('ยกเลิกแล้ว', { forceToast: true, ms: 6500, undo: prevUndo.run });
      } else {
        setStatus('ยกเลิกแล้ว', { forceToast: true, ms: 1600 });
      }
    },
  });
  return true;
}

function applyTodayLifeCustomFields() {
  const spec = lifestyleBurnSpec(ctcLifePickerKind);
  if (!spec) {
    setStatus('เลือกเซ็กส์หรือถูกออรัลก่อน', { forceToast: true, ms: 1600 });
    return false;
  }
  let burn = Math.round(Number(els.ctcLifeKcal?.value));
  const minRaw = String(els.ctcLifeMin?.value || '').trim();
  if (!(burn > 0) && minRaw) {
    const fromMin = lifestyleKcalFromMinutes(spec.kind, Number(minRaw));
    if (fromMin != null) burn = fromMin;
  }
  return appendTodayLifestyleBurn(spec.kind, burn);
}

function selectLifestyleKind(kind, { prefill = true, editIndex = -1 } = {}) {
  const spec = lifestyleBurnSpec(kind);
  if (!spec) return;
  exLifestyleKind = spec.kind;
  exLifestyleEditIndex = Number.isInteger(editIndex) ? editIndex : -1;
  exLifestyleKcalManual = false;
  if (prefill) {
    if (els.cqLifeMin) {
      els.cqLifeMin.value = spec.defaultMin != null ? String(spec.defaultMin) : '';
    }
    if (els.cqLifeKcal) {
      els.cqLifeKcal.value = String(spec.defaultKcal);
    }
  }
  syncLifestyleChrome();
}

function appendLifestyleEntry(kind, burnOverride = null) {
  const res = resolveLifestyleBurn(kind, burnOverride, exEntries.length);
  if (!res) return false;
  // Always append — never merge identical lifestyle labels (multiple per day OK).
  exEntries.push({
    nodeId: null,
    label: res.spec.label,
    burn: res.burn,
    cardio: true,
  });
  exLifestyleEditIndex = -1;
  selectLifestyleKind(res.spec.kind, { prefill: true, editIndex: -1 });
  paintExerciseList(`life:${exEntries.length - 1}`);
  setStatus(`${res.spec.label} · −${res.burn} kcal`, { forceToast: true, ms: 1400 });
  return true;
}

function applyLifestyleFields() {
  const spec = lifestyleBurnSpec(exLifestyleKind);
  if (!spec) {
    setStatus('เลือกเซ็กส์หรือถูกออรัลก่อน', { forceToast: true, ms: 1600 });
    return false;
  }
  let burn = Math.round(Number(els.cqLifeKcal?.value));
  const minRaw = String(els.cqLifeMin?.value || '').trim();
  if (!(burn > 0) && minRaw) {
    const fromMin = lifestyleKcalFromMinutes(spec.kind, Number(minRaw));
    if (fromMin != null) burn = fromMin;
  }
  if (!(burn > 0)) {
    setStatus('ใส่ kcal หรือนาทีก่อน', { forceToast: true, ms: 1600 });
    return false;
  }
  burn = Math.min(5000, burn);
  if (exLifestyleEditIndex >= 0 && exEntries[exLifestyleEditIndex]) {
    exEntries[exLifestyleEditIndex] = {
      nodeId: null,
      label: spec.label,
      burn,
      cardio: true,
    };
    const idx = exLifestyleEditIndex;
    exLifestyleEditIndex = -1;
    syncLifestyleChrome();
    paintExerciseList(`life:${idx}`);
    return true;
  }
  return appendLifestyleEntry(spec.kind, burn);
}

function loadLifestyleEntryForEdit(index) {
  const entry = exEntries[index];
  const kind = lifestyleBurnKind(entry?.label);
  const spec = lifestyleBurnSpec(kind);
  if (!entry || !spec) return;
  exLifestyleKind = spec.kind;
  exLifestyleEditIndex = index;
  exLifestyleKcalManual = true;
  if (els.cqLifeKcal) els.cqLifeKcal.value = String(entry.burn || spec.defaultKcal);
  if (els.cqLifeMin) {
    els.cqLifeMin.value = spec.defaultMin != null ? String(spec.defaultMin) : '';
  }
  syncLifestyleChrome();
  paintExerciseList(`life:${index}`);
}

const EX_MANAGE_BTN = '<button type="button" class="cq-ex-manage" data-ex-manage>ตารางกล้ามเนื้อ · ท่าไกด์ ›</button>';

function upsertExerciseFromDrums() {
  const move = exSelectedMove();
  const burn = Math.round(Number(exDrumBurn?.getValue?.()));
  if (!move || !(burn > 0)) return false;
  const i = exEntries.findIndex((e) => e.nodeId === move.id);
  if (i < 0 && exEntries.length >= MAX_EXERCISE_SLOTS) {
    setStatus(`ได้สูงสุด ${MAX_EXERCISE_SLOTS} ท่าต่อวัน`, { forceToast: true, ms: 1800 });
    return false;
  }
  const entry = { nodeId: move.id, label: move.label, burn: move.cardio ? burn : 1, cardio: move.cardio };
  if (i >= 0) exEntries[i] = entry;
  else exEntries.push(entry);
  markExerciseDrumClean();
  paintExerciseList(move.id);
  syncExerciseBar();
  return true;
}

/** Most-used tree move from history — where the wheels start. */
function topFrequentExercise() {
  const sheet = ensureCaloriePayload();
  const byLabel = new Map();
  exercisePickerCatalog(sheet.muscleTree).forEach((g) => g.moves.forEach((m) => byLabel.set(m.label, m.id)));
  for (const item of listExerciseHistoryFrequent(sheet, 40)) {
    const m = String(item.text || '').match(/^(.+),(\d+)$/);
    if (m && byLabel.has(m[1])) return { nodeId: byLabel.get(m[1]), burn: Number(m[2]) || EX_BURN_DEFAULT };
  }
  return { nodeId: '', burn: EX_BURN_DEFAULT };
}

function setExerciseQuickChrome(visible) {
  const sheet = els.calorieQuickOverlay?.querySelector?.('.calorie-quick-sheet');
  sheet?.classList.toggle('is-ex-drums', Boolean(visible));
  if (els.calorieExDrums) els.calorieExDrums.hidden = !visible;
  if (els.cqExBar) els.cqExBar.hidden = !visible;
  if (els.cqExList) els.cqExList.hidden = !visible;
  if (els.cqLifestyle) els.cqLifestyle.hidden = !visible;
  if (els.calorieQuickInput) els.calorieQuickInput.hidden = Boolean(visible) || calorieQuickMode === 'meal';
  if (!visible) {
    exLifestyleKind = '';
    exLifestyleEditIndex = -1;
    exLifestyleKcalManual = false;
  }
}

/** Open the wheels for one date's exercise list (today when adding from the dock). */
function openExerciseWheels(dateKey) {
  ensureMuscleLayout();
  destroyMealDrums();
  setMealQuickChrome(false);
  const sheet = ensureCaloriePayload();
  const day = sheet.days.find((d) => d.date === dateKey) || null;
  exWheelsDateKey = String(dateKey || toDateKey()).slice(0, 10);
  exEntries = day ? dayExerciseEntries(sheet, day) : [];
  setExerciseQuickChrome(true);
  exLifestyleKind = '';
  exLifestyleEditIndex = -1;
  exLifestyleKcalManual = false;
  if (els.cqLifeMin) els.cqLifeMin.value = '';
  if (els.cqLifeKcal) els.cqLifeKcal.value = '';
  syncLifestyleChrome();
  const start = exEntries.find((e) => e.nodeId) || topFrequentExercise();
  ensureExerciseDrums(start);
  paintExerciseList();
  if (els.calorieQuickTitle) {
    els.calorieQuickTitle.textContent = dateKey === toDateKey()
      ? 'ออกกำลัง · วันนี้'
      : `ออกกำลัง · ${formatDateDisplay(dateKey)}`;
  }
  if (els.calorieQuickHint) {
    els.calorieQuickHint.textContent = 'ไลฟ์สไตล์กดเพิ่มได้เลย · หรือหมุนกลุ่ม→กล้ามแล้วกดบันทึก (คาร์ดิโอใส่ kcal) · แตะรายการเพื่อแก้';
  }
}

function sameExerciseEntries(a, b) {
  // Order matters (exOrder) — do not sort.
  const key = (list) => (list || [])
    .map((e) => `${e.nodeId || ''}|${e.label}|${e.burn}|${e.key || ''}`)
    .join('\n');
  return key(a) === key(b);
}

function submitExerciseWheels() {
  if (exDrumDirty && !upsertExerciseFromDrums()) return false;
  const dateKey = calorieQuickDateKey();
  const sheet = ensureCaloriePayload();
  const day = calorieQuickEdit
    ? findCalorieDay(sheet, calorieQuickEdit.dayId, dateKey)
    : sheet.days.find((d) => d.date === dateKey);
  if (calorieQuickEdit && !day) {
    setStatus('ไม่พบวัน');
    return false;
  }
  const before = day ? dayExerciseEntries(sheet, day) : [];
  if (!exEntries.length && !before.length) {
    setStatus('หมุนเลือกท่าก่อน', { forceToast: true });
    return false;
  }
  if (sameExerciseEntries(before, exEntries)) {
    closeCalorieQuick();
    return true;
  }
  if (!requireSyncReady()) return false;
  const tableKey = (list) => list.filter((e) => e.nodeId).map((e) => `${e.nodeId}|${e.burn}`).sort().join('\n');
  if (tableKey(before) !== tableKey(exEntries) && !muscleLayoutForEdit()) return false;
  const order = exerciseOrderKeys(exEntries);
  let next = setDayExerciseEntries(sheet, day?.date || dateKey, exEntries, { order });
  if (!exEntries.length) next = pruneFrequentMus(next);
  const total = exEntries.reduce((s, e) => s + (e.cardio ? Number(e.burn) || 0 : 0), 0);
  state.calorieActiveMonth = monthKeyFromDate(day?.date || dateKey);
  persistCalorie(next, {
    status: exEntries.length
      ? `บันทึกออกกำลัง ${exEntries.length} ท่า · รวม ${total} kcal`
      : 'ลบออกกำลังแล้ว',
    fullRender: true,
  });
  closeCalorieQuick();
  return true;
}

/** Leaving the wheels for the muscle table would drop picks not saved yet — offer to save them first. */
async function onExerciseManage() {
  const dateKey = calorieQuickDateKey();
  const sheet = ensureCaloriePayload();
  const day = calorieQuickEdit
    ? findCalorieDay(sheet, calorieQuickEdit.dayId, dateKey)
    : sheet.days.find((d) => d.date === dateKey);
  const before = day ? dayExerciseEntries(sheet, day) : [];
  if (exDrumDirty || !sameExerciseEntries(before, exEntries)) {
    const ok = await showConfirm('รายการยังไม่บันทึก\nบันทึกก่อนไปตารางกล้าม?', {
      okLabel: 'บันทึกแล้วไปต่อ',
      cancelLabel: 'อยู่ต่อ',
    });
    if (!ok || !submitExerciseWheels()) return;
  }
  openMusclePane();
}

function mealDrumPayloadText() {
  if (!mealDrumKcal) return '';
  const cal = mealDrumCal();
  const prot = mealDrumProtG();
  if (!(cal > 0 || prot > 0)) return '';
  const label = String(els.calorieQuickLabel?.value || '').trim();
  const pair = `${cal},${prot > 0 ? prot : 0}`;
  return label ? `${label} ${pair}` : pair;
}

function calorieDayDate(dayId) {
  const id = String(dayId || '');
  if (!id) return '';
  const sheet = ensureCaloriePayload();
  const day = sheet.days.find((d) => d.id === id);
  return String(day?.date || '').trim();
}

function isPastCalorieDay(dayId) {
  const date = calorieDayDate(dayId);
  if (!date) return false;
  return date < toDateKey();
}

/** Confirm before editing a past day. Returns true if allowed. */
async function confirmPastDayEdit(dayId) {
  const id = String(dayId || '');
  if (!id || !isPastCalorieDay(id)) return true;
  if (unlockedPastDayIds.has(id)) return true;
  const date = calorieDayDate(id);
  const label = date ? formatDateDisplay(date) : 'วันก่อน';
  const ok = await showConfirm(`วันก่อน (${label})\nต้องการแก้ไขข้อมูลนี้?`, {
    okLabel: 'แก้ไข',
    cancelLabel: 'ปิด',
  });
  if (ok) unlockedPastDayIds.add(id);
  return ok;
}

function paintCalorieQuickFreq() {
  const wrap = els.calorieQuickFreq;
  if (!wrap) return;
  const sheet = ensureCaloriePayload();
  const freqChip = (item) =>
    `<button type="button" class="cq-freq-chip" data-freq-text="${escAttr(item.text)}" title="${escAttr(item.text)} · ${item.count || 0} ครั้ง">${escapeHtml(String(item.label || item.text).slice(0, 22))}</button>`;

  if (calorieQuickMode === 'mus') {
    if (els.calorieQuickPins) {
      els.calorieQuickPins.hidden = true;
      els.calorieQuickPins.innerHTML = '';
    }
    const moves = new Map();
    exercisePickerCatalog(sheet.muscleTree).forEach((g) => g.moves.forEach((m) => moves.set(m.label, m)));
    const chips = [];
    const seenMoves = new Set();
    for (const item of listExerciseHistoryFrequent(sheet, 60)) {
      const m = String(item.text || '').match(/^(.+),(\d+)$/);
      const move = m && moves.get(m[1]);
      if (!move || seenMoves.has(move.id)) continue;
      seenMoves.add(move.id);
      const burn = move.cardio ? Number(m[2]) : 1;
      const text = move.cardio ? `${move.name} ${burn}` : move.name;
      const tip = move.cardio ? `${move.label} · ${burn} kcal · หักดุลแคล` : `${move.label} · ไม่นับแคล`;
      chips.push(`<button type="button" class="cq-freq-chip cq-pose-chip${move.cardio ? ' is-cardio' : ''}" data-ex-node="${escAttr(move.id)}" data-ex-burn="${burn}" title="${escAttr(`${tip} · ${item.count || 0} ครั้ง`)}">${escapeHtml(text)}</button>`);
      if (chips.length >= 9) break;
    }
    wrap.hidden = !chips.length;
    wrap.innerHTML = chips.length
      ? `<div class="cq-freq-grid" aria-label="ท่าที่ใช้บ่อย">${chips.join('')}</div>`
      : '';
    return;
  }
  paintCalorieMealPins();
  const list = listMealHistoryFrequent(sheet, 18);
  if (!list.length) {
    wrap.hidden = true;
    wrap.innerHTML = '';
    return;
  }
  wrap.hidden = false;
  wrap.innerHTML = `<div class="cq-freq-grid" aria-label="มื้อที่ใช้บ่อยจากประวัติ">${list.map(freqChip).join('')}</div>`;
}

function escAttr(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;');
}

function syncCalorieQuickInputMode() {
  const el = els.calorieQuickInput;
  if (!el) return;
  const mus = calorieQuickMode === 'mus';
  el.rows = mus ? 3 : 1;
  el.classList.toggle('is-multiline', mus);
  el.setAttribute('enterkeyhint', mus ? 'enter' : 'done');
}

/** Insert a known pose name into the exercise textarea (avoid typo → new pose). */
function insertExercisePoseName(name) {
  const el = els.calorieQuickInput;
  const pose = String(name || '').trim();
  if (!el || !pose) return;
  const lines = String(el.value || '').split('\n');
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  const last = (lines[lines.length - 1] || '').trim();
  const lastComplete = last
    && (parseExerciseList(last).length > 0 || /,\s*\d+\s*$/.test(last) || /\d+\s*$/.test(last));
  if (!last) {
    lines.push(`${pose},`);
  } else if (lastComplete) {
    if (lines.length >= QUICK_EXERCISE_BATCH) {
      setStatus(`บันทึกได้ทีละ ${QUICK_EXERCISE_BATCH} ท่า`, { forceToast: true, ms: 1600 });
      return;
    }
    lines.push(`${pose},`);
  } else {
    lines[lines.length - 1] = `${pose},`;
  }
  el.value = lines.join('\n');
  try {
    el.focus();
    const end = el.value.length;
    el.setSelectionRange?.(end, end);
  } catch { /* ignore */ }
}

function syncCalorieQuickChrome() {
  const editing = Boolean(calorieQuickEdit);
  const day = editing && calorieQuickEdit?.dayId
    ? ensureCaloriePayload().days.find((d) => d.id === calorieQuickEdit.dayId)
    : null;
  const mus = calorieQuickMode === 'mus';
  const meal = calorieQuickMode === 'meal';
  const canDelete = editing && (
    (mus && dayHasExercise(day))
    || (meal && mealSlotHasValue(day, Number(calorieQuickEdit?.mealIndex)))
  );
  if (els.calorieQuickClear) {
    els.calorieQuickClear.hidden = !editing && !mus;
    els.calorieQuickClear.textContent = mus ? 'ล้างทั้งหมด' : 'เคลียร์';
  }
  if (els.calorieQuickDelete) {
    els.calorieQuickDelete.hidden = !canDelete;
    if (mus) els.calorieQuickDelete.textContent = 'ลบทั้งวัน';
    else els.calorieQuickDelete.textContent = 'ลบ';
  }
  if (els.calorieQuickOk) {
    const suffix = (!editing && !mus) ? entryDateBtnSuffix(calorieQuickDateKey()) : '';
    els.calorieQuickOk.textContent = editing || mus ? 'บันทึก' : `เพิ่ม${suffix}`;
  }
  syncMealBatchChrome();
}

function musQuickHintText() {
  const sheet = ensureCaloriePayload();
  const day = sheet.days.find((d) => d.date === toDateKey());
  const list = day ? formatExerciseDisplay(day) : '';
  const mus = day?.mus;
  const base = `ท่า,1 · มีแค่คาดิโอที่นับแคล · ได้สูงสุด ${QUICK_EXERCISE_BATCH} บรรทัด · แตะชื่อท่าเก่าเพื่อลดพิมพ์ผิด`;
  if (list) {
    return `วันนี้: ${list}${mus != null ? ` · รวม ${mus} kcal` : ''} · ${base}`;
  }
  return base;
}

/** Date columns shown (newest → oldest); grows by a page when scrolled to the far right. */
const MUSCLE_DATE_MAX = 400;
let muscleDateCount = MUSCLE_DATE_COLS;
let muscleHasOlder = false;

function loadOlderMuscleDates() {
  if (!muscleHasOlder) return;
  muscleDateCount = Math.min(MUSCLE_DATE_MAX, muscleDateCount + MUSCLE_DATE_COLS);
  paintMuscleSheet();
}

function onMuscleScrollLoadOlder() {
  const host = els.muscleScroll;
  if (!host || !muscleHasOlder) return;
  if (host.scrollLeft + host.clientWidth < host.scrollWidth - 48) return;
  loadOlderMuscleDates();
}

function syncMuscleRangeUi(dates) {
  if (els.muscleLoadOlder) els.muscleLoadOlder.hidden = !muscleHasOlder;
  if (els.muscleRange) {
    const last = dates[dates.length - 1];
    els.muscleRange.textContent = last
      ? `แสดง ${dates.length} วัน · ถึง ${formatDateDisplay(last)} · “รวม…วัน” นับทุกเดือน`
      : '';
  }
}

const MUSCLE_LAYOUT_BACKUP_KEY = 'pnote_muscle_tree_pre_layout_backup';

/**
 * The muscle tree in the fixed muscle-row layout. Once synced, a tree that still has move
 * rows is folded and saved (a copy of it is kept on this device first).
 * `pending`: the folded tree is only a view — editing and saving it would push the fold from
 * possibly stale data, so callers that save must stop.
 * @returns {{ tree: object, saved: boolean, pending: boolean }}
 */
function ensureMuscleLayout() {
  const tree = normalizeMuscleTree(ensureCaloriePayload().muscleTree);
  const r = toMuscleLayout(tree);
  if (!r.changed) return { tree: r.tree, saved: false, pending: false };
  if (!state.cloudHydrated || !navigator.onLine || !isSyncReady()) return { tree: r.tree, saved: false, pending: true };
  try {
    if (!store.getItem(MUSCLE_LAYOUT_BACKUP_KEY)) {
      store.setItem(MUSCLE_LAYOUT_BACKUP_KEY, JSON.stringify({ savedAt: nowIso(), tree }));
    }
  } catch { /* storage full / private mode */ }
  persistMuscleTree(r.tree, {
    touchDates: r.touchDates,
    status: r.folded ? `เปลี่ยนเป็นตารางกล้ามแล้ว · ย้าย ${r.folded} ท่าเข้ากล้ามครบ` : '',
  });
  return { tree: r.tree, saved: true, pending: false };
}

/** The layout tree to edit, or null (with a toast) while the fold still waits for sync. */
function muscleLayoutForEdit() {
  const { tree, pending } = ensureMuscleLayout();
  if (!pending) return tree;
  setStatus('ต่อเน็ตแล้วรอซิงก์ก่อน จึงจะแก้ตารางกล้ามได้', { forceToast: true, ms: 2600 });
  return null;
}

/** Read-only layout view of the stored tree (never saves). */
function muscleLayoutView() {
  return toMuscleLayout(ensureCaloriePayload().muscleTree).tree;
}

function paintMuscleSheet() {
  const host = els.muscleScroll;
  if (!host) return;
  const restored = state.cloudHydrated && navigator.onLine
    ? restoreMusclePins(normalizeMuscleTree(ensureCaloriePayload().muscleTree))
    : null;
  if (restored && isSyncReady()) persistMuscleTree(restored, { status: '' });
  ensureMuscleLayout();
  const prevLeft = host.scrollLeft;
  const prevTop = host.scrollTop;
  const active = document.activeElement;
  const focusNode = active?.classList?.contains('mt-kcal') ? active.dataset.nodeId : '';
  const focusDate = active?.classList?.contains('mt-kcal') ? active.dataset.date : '';
  const tree = normalizeMuscleTree(ensureCaloriePayload().muscleTree);
  const todayKey = toDateKey();
  const dates = muscleDateKeys({ today: todayKey, count: muscleDateCount });
  const oldest = oldestMuscleDate(tree);
  muscleHasOlder = Boolean(oldest && oldest < dates[dates.length - 1]) && muscleDateCount < MUSCLE_DATE_MAX;
  const vol = groupVolumes(tree, todayKey, { mode: '7d' });
  const volumeByGroup = new Map(
    vol.groups.filter((g) => g.row).map((g) => [g.id, { html: volumeCueHtml(g), text: g.aria }]),
  );
  host.innerHTML = renderMuscleLogTableHtml(tree, {
    dates,
    selectedId: muscleSelectedId || '',
    todayKey,
    expandAll: false,
    expandedIds: muscleOpenGroupIds(),
    volumeByGroup,
    ...(() => {
      const { rows, cells } = musclePhotoKeys();
      return { photoRows: rows, photoCells: cells };
    })(),
  });
  fitMuscleNameColumn(host);
  fitMuscleScrollHeight();
  syncMuscleExpandBtn();
  if (host.offsetParent && navigator.onLine) void refreshMusclePhotos({ minAgeMs: 60000 });
  syncMuscleRangeUi(dates);
  host.scrollLeft = prevLeft;
  host.scrollTop = prevTop;
  if (els.muscleRestLegend) els.muscleRestLegend.innerHTML = renderRestLegendHtml(tree.restScale);
  paintMusclePlanToday(tree, todayKey);
  paintMuscleSuggest(tree, todayKey);
  paintMuscleMapTile(tree, todayKey);
  paintMuscleWeekTile(vol);
  if (els.muscleWeekOverlay && !els.muscleWeekOverlay.hidden) paintMuscleWeekSheet();
  if (els.musclePageLegend) els.musclePageLegend.innerHTML = renderPageLegendHtml(tree.restScale);
  if (els.muscleMapOverlay && !els.muscleMapOverlay.hidden) paintMuscleBodyMap(tree, todayKey);
  if (els.muscleSuggestOverlay && !els.muscleSuggestOverlay.hidden) paintMuscleSuggestSheet();
  if (els.muscleRegionOverlay && !els.muscleRegionOverlay.hidden) paintMuscleRegionSheet();
  if (focusNode && focusDate) {
    const next = host.querySelector(
      `input.mt-kcal[data-node-id="${CSS.escape(focusNode)}"][data-date="${CSS.escape(focusDate)}"]`,
    );
    try { next?.focus({ preventScroll: true }); } catch { /* ignore */ }
  }
  host.classList.toggle('is-managing', Boolean(els.muscleManageOverlay && !els.muscleManageOverlay.hidden));
  if (els.muscleManageOverlay && !els.muscleManageOverlay.hidden) {
    paintMuscleSettingsList();
  }
}

/** Table box = screen minus the sticky top bar and the bottom shortcut bar, so its last row can sit above the bar. */
function fitMuscleScrollHeight() {
  const host = els.muscleScroll;
  if (!host || !host.offsetParent) return;
  const topbar = document.querySelector('.topbar');
  const topH = topbar && getComputedStyle(topbar).position === 'sticky' ? topbar.getBoundingClientRect().height : 0;
  const nav = document.getElementById('calorie-topnav');
  const navH = nav ? nav.getBoundingClientRect().height : 0;
  const vh = window.visualViewport?.height || window.innerHeight;
  host.style.setProperty('--muscle-scroll-max', `${Math.max(220, Math.floor(vh - topH - navH - 14))}px`);
  const fab = els.calorieFabMus;
  const fabH = fab && fab.getClientRects().length ? fab.getBoundingClientRect().height : 0;
  host.style.setProperty('--mt-fab-clear', `${Math.ceil(fabH ? fabH + 16 : 0)}px`);
  const table = host.querySelector('.muscle-table');
  host.classList.toggle('is-vscroll', Boolean(table && table.offsetHeight > host.clientHeight + 1));
}

/** Sticky name block: 206px, wider only for a long name or pill, capped so ≥3 date columns stay in view. */
function fitMuscleNameColumn(host) {
  const table = host?.querySelector?.('.muscle-table');
  if (!table) return;
  fitMuscleRestColumn(table);
  table.classList.add('is-measuring');
  let need = 0;
  table.querySelectorAll('tbody .mt-row-name').forEach((th) => {
    const main = th.querySelector('.mt-row-main');
    if (!main) return;
    const lead = th.classList.contains('is-group') ? 8 + 20 + 6 : 34;
    const side = th.querySelector('.mt-row-side')?.getBoundingClientRect().width || 0;
    // Leaves keep the real 44px 📷 tap box beside the name.
    const photo = th.querySelector('.mt-photo-btn') ? 44 + 2 : 0;
    need = Math.max(need, lead + main.getBoundingClientRect().width + (side ? 6 + side : 4) + photo + 8);
  });
  table.classList.remove('is-measuring');
  const col = 44;
  const hostW = host.clientWidth || 320;
  // Prefer 4×44 at 390 (cap 206); when wider, leave room for 5×44 if possible.
  let roomCap = Math.max(206, hostW - 4 * col - 8);
  const for5 = hostW - 5 * col - 8;
  if (for5 >= 180) roomCap = Math.min(roomCap, for5);
  table.style.setProperty('--mt-name-w', `${Math.round(Math.min(roomCap, Math.max(206, need)))}px`);
}

/** Right zone of group rows = widest rest pill / cardio tag, so pills line up under พัก. */
function fitMuscleRestColumn(table) {
  let max = 0;
  table.querySelectorAll('.mt-row-side').forEach((el) => { max = Math.max(max, el.scrollWidth); });
  if (max) table.style.setProperty('--mt-side-w', `${Math.ceil(max)}px`);
}

/** Table groups that can fold (roots with rows under them). */
function muscleFoldableGroupIds() {
  const nodes = muscleLayoutView().nodes;
  const withKids = new Set(nodes.filter((n) => n.parentId).map((n) => n.parentId));
  return nodes.filter((n) => !n.parentId && withKids.has(n.id)).map((n) => n.id);
}

function muscleOpenGroupIds() {
  return new Set(muscleFoldableGroupIds().filter((id) => !muscleCollapsedIds.has(id)));
}

function syncMuscleExpandBtn() {
  if (!els.muscleExpandAllBtn) return;
  const anyOpen = muscleOpenGroupIds().size > 0;
  els.muscleExpandAllBtn.textContent = anyOpen ? 'หุบทั้งหมด' : 'กางทั้งหมด';
  els.muscleExpandAllBtn.title = anyOpen ? 'หุบเหลือแค่หัวกลุ่ม · แตะชื่อกลุ่มเพื่อกางทีละกลุ่ม' : 'กางกล้ามย่อยทุกกลุ่ม';
  els.muscleExpandAllBtn.setAttribute('aria-expanded', String(anyOpen));
}

function onMuscleToggleExpandAll() {
  if (muscleOpenGroupIds().size) muscleFoldableGroupIds().forEach((id) => muscleCollapsedIds.add(id));
  else muscleCollapsedIds.clear();
  saveMuscleCollapsed();
  paintMuscleSheet();
}

function onMuscleToggleGroup(nodeId) {
  const id = String(nodeId || '');
  if (!id) return;
  if (muscleCollapsedIds.has(id)) muscleCollapsedIds.delete(id);
  else muscleCollapsedIds.add(id);
  saveMuscleCollapsed();
  paintMuscleSheet();
}

function onMuscleMove(direction) {
  if (!requireSyncReady()) return;
  if (!muscleSelectedId) {
    setStatus('เลือกแถวก่อน แล้วกด ↑↓', { forceToast: true, ms: 1400 });
    return;
  }
  const base = muscleLayoutForEdit();
  if (!base) return;
  const { tree, changed } = moveMuscleNode(base, muscleSelectedId, direction);
  if (!changed) {
    setStatus('เลื่อนต่อไม่ได้', { forceToast: true, ms: 1200 });
    return;
  }
  persistMuscleTree(tree, { touchDates: [], status: 'จัดลำดับแล้ว' });
  paintMuscleSheet();
  paintMuscleSettingsList();
}

const MUSCLE_TREE_BACKUP_KEY = 'pnote_muscle_tree_v1_backup';
const MUSCLE_PINS_KEY = 'pnote_muscle_pins';
const MUSCLE_PINS_RESTORED_KEY = 'pnote_muscle_pins_restored';

/** One-time copy of the tree as it was before this build first saved it. */
function backupMuscleTreeOnce(tree) {
  try {
    if (store.getItem(MUSCLE_TREE_BACKUP_KEY)) return;
    store.setItem(MUSCLE_TREE_BACKUP_KEY, JSON.stringify({ savedAt: nowIso(), tree }));
  } catch {
    /* storage full / private mode */
  }
}

/** Local mirror of pinned muscles + per-muscle rest; older builds drop them on save. */
function saveMusclePins(tree) {
  try {
    const pins = {};
    tree.nodes.forEach((n) => {
      if (n.p || n.s) pins[n.id] = { name: n.name, p: n.p || [], s: n.s || [] };
    });
    store.setItem(MUSCLE_PINS_KEY, JSON.stringify({ pins, restProfile: tree.restProfile }));
  } catch {
    /* ignore */
  }
}

/** Put pins back on nodes that arrive without them (same id + name). */
function restoreMusclePins(tree) {
  let saved = null;
  try {
    saved = JSON.parse(store.getItem(MUSCLE_PINS_KEY) || 'null');
  } catch {
    saved = null;
  }
  if (!saved?.pins || store.getItem(MUSCLE_PINS_RESTORED_KEY)) return null;
  // Only undo an old-build wipe (no pins and no rest settings at all), never a deliberate edit.
  const hasPins = tree.nodes.some((n) => n.p || n.s);
  const hasRest = Object.keys(tree.restProfile?.days || {}).length > 0;
  if (hasPins || hasRest) return null;
  let changed = false;
  const nodes = tree.nodes.map((n) => {
    const pin = saved.pins[n.id];
    if (!pin || n.p || n.s || pin.name !== n.name) return n;
    changed = true;
    return { ...n, p: pin.p, s: pin.s };
  });
  let restProfile = tree.restProfile;
  const savedDays = saved.restProfile?.days || {};
  if (!Object.keys(restProfile?.days || {}).length && Object.keys(savedDays).length) {
    restProfile = saved.restProfile;
    changed = true;
  }
  if (!changed) return null;
  // Once per device: a later all-unpinned tree is a deliberate edit from another device.
  store.setItem(MUSCLE_PINS_RESTORED_KEY, '1');
  const base = Date.parse(tree.updatedAt || '') || Date.now();
  return normalizeMuscleTree({ ...tree, nodes, restProfile, updatedAt: new Date(base + 1).toISOString() });
}

function persistMuscleTree(nextTree, { touchDates = [], status = '' } = {}) {
  markLocalEditSinceAdopt();
  const sheet = ensureCaloriePayload();
  const prev = normalizeMuscleTree(sheet.muscleTree);
  backupMuscleTreeOnce(prev);
  const tree = recordMuscleLabelAliases(prev, nextTree);
  let next = {
    ...sheet,
    muscleTree: tree,
    muscleTreeAt: tree.updatedAt || nowIso(),
  };
  const newLabels = muscleTreeLabels(tree);
  const staleLabels = new Map();
  muscleLeafIndex(prev).byLabel.forEach((leaves, label) => {
    if (!newLabels.has(label) && !tree.aliases?.[label]) staleLabels.set(label, leaves.map((l) => l.id));
  });
  const dates = new Set(touchDates);
  (next.days || []).forEach((day) => {
    const hit = (day.exercises || []).some((cell) => {
      const label = parseExerciseCell(cell).label;
      return staleLabels.has(label) || (tree.aliases?.[label] && !newLabels.has(label));
    });
    if (hit) dates.add(day.date);
  });
  dates.forEach((d) => {
    if (d) next = applyMuscleDayExercises(next, tree, d, { staleLabels, prevTree: prev });
  });
  saveMusclePins(tree);
  return persistCalorie(next, { status, fullRender: false, immediate: true });
}

function openMusclePane() {
  if (!requireSyncReady()) return;
  closeCalorieQuick();
  setCaloriePane('muscle');
}

/** Cardio group new moves go under (the selected one, else the first; made when missing). */
function cardioParentFor(tree, selectedId) {
  const layoutIds = new Set(BEGINNER_GROUPS.map((g) => g.id));
  const roots = tree.nodes.filter((n) => !n.parentId && !layoutIds.has(n.id) && !isCustomGroupId(n.id));
  const usable = (n) => tree.nodes.some((c) => c.parentId === n.id)
    || !Object.keys(tree.cells).some((k) => k.startsWith(`${n.id}|`));
  const selected = tree.nodes.find((n) => n.id === selectedId && !isCustomGroupId(n.id) && !isCustomMuscleId(n.id));
  const pick = roots.find((n) => n.id === (selected?.parentId || selected?.id) && usable(n))
    || roots.find(usable);
  if (pick) return { tree, parent: pick };
  const { tree: next, node } = addMuscleCategory(tree, 'คาร์ดิโอ');
  return { tree: next, parent: node };
}

let muscleNameResolve = null;
/**
 * Samples mode of the name sheet (user-added muscle rows only), null = plain name sheet.
 * picked = sample ids to save; pinned = the ones listed on top (refreshed when the text changes,
 * so a tapped row never jumps).
 */
let muscleNameSamples = null;

/** Sample ids this build can show (ids from a newer catalog are kept in the row, not counted). */
const sampleCount = (ex) => (ex || []).filter((id) => sampleById(id)).length;

function closeMuscleNameSheet(value) {
  const ov = document.getElementById('muscle-name-overlay');
  if (ov) ov.hidden = true;
  const r = muscleNameResolve;
  const s = muscleNameSamples;
  muscleNameResolve = null;
  muscleNameSamples = null;
  if (!r) return;
  // Samples mode resolves { name, ex }; the plain sheet still resolves the name string.
  r(s && value != null ? { name: value, ex: [...s.picked] } : value);
}

/** Name-sheet sample list: picked moves on top, then search results or suggestions for the typed name. */
function paintMuscleSamples() {
  const s = muscleNameSamples;
  const list = document.getElementById('muscle-sample-list');
  const save = document.getElementById('muscle-name-save');
  if (!s || !list) {
    if (list) list.innerHTML = '';
    if (save) save.textContent = 'บันทึก';
    return;
  }
  const m = sampleListModel({
    picked: s.pinned,
    name: document.getElementById('muscle-name-input')?.value || '',
    groupId: s.groupId,
    groupName: s.groupName,
    query: document.getElementById('muscle-sample-search')?.value || '',
    showAll: s.showAll,
  });
  const on = new Set(s.picked);
  const row = (e) => {
    const id = escapeHtml(e.id);
    const picked = on.has(e.id);
    return `<div class="mn-ex${picked ? ' is-on' : ''}">
      <button type="button" class="mn-ex-pick" data-ex-toggle="${id}" aria-pressed="${picked}">
        <span class="mn-ex-mark" aria-hidden="true">${picked ? '✓' : '+'}</span>
        <span class="mn-ex-text"><span class="mn-ex-name">${escapeHtml(e.name)}</span><span class="mn-ex-meta">${escapeHtml(sampleMeta(e))}</span></span>
      </button>
      <button type="button" class="mn-ex-info" data-ex-info="${id}" aria-label="${escapeHtml(`ดูท่า ${e.name}`)}">ดูท่า</button>
    </div>`;
  };
  const top = list.scrollTop;
  list.innerHTML = [
    m.pinned.length
      ? `<h4 class="mn-ex-head">ท่าในกล้ามนี้ · ${m.pinned.filter((e) => on.has(e.id)).length} ท่า</h4>${m.pinned.map(row).join('')}`
      : '',
    m.head ? `<h4 class="mn-ex-head">${escapeHtml(m.head)}</h4>` : '',
    m.rows.map(row).join(''),
    m.more > 0 ? `<button type="button" class="mn-ex-more" data-ex-more>ดูเพิ่มอีก ${m.more} ท่า</button>` : '',
    m.hint ? `<p class="mn-ex-hint">${escapeHtml(m.hint)}</p>` : '',
  ].join('');
  list.scrollTop = top;
  const n = sampleCount(s.picked);
  if (save) save.textContent = n ? `บันทึก · ${n} ท่า` : 'บันทึก';
}

/**
 * In-app name sheet replacing window.prompt for muscle add/rename.
 * samples = { groupId, groupName, ex, foot, focus } adds the sample-move picker and resolves
 * { name, ex } instead of the name string (null on cancel either way).
 */
function askMuscleName({ title, where, value = '', placeholder = 'ชื่อท่า', samples = null } = {}) {
  if (muscleNameResolve) closeMuscleNameSheet(null);
  const ov = document.getElementById('muscle-name-overlay');
  const titleEl = document.getElementById('muscle-name-title');
  const whereEl = document.getElementById('muscle-name-where');
  const input = document.getElementById('muscle-name-input');
  const count = document.getElementById('muscle-name-count');
  if (!ov || !input) return Promise.resolve(null);
  if (titleEl) titleEl.textContent = title || 'เพิ่มท่าคาร์ดิโอ';
  if (whereEl) whereEl.textContent = where || '';
  input.value = String(value || '');
  input.placeholder = placeholder || 'ชื่อท่า';
  const box = document.getElementById('muscle-name-samples');
  const search = document.getElementById('muscle-sample-search');
  muscleNameSamples = samples && box
    ? {
      groupId: samples.groupId || '',
      groupName: samples.groupName || '',
      picked: [...(samples.ex || [])],
      pinned: [...(samples.ex || [])],
      showAll: false,
    }
    : null;
  const foot = document.getElementById('muscle-sample-foot');
  if (foot) foot.textContent = samples?.foot || '';
  ov.querySelector('.mn-sheet')?.classList.toggle('has-samples', Boolean(muscleNameSamples));
  if (box) box.hidden = !muscleNameSamples;
  if (search) search.value = '';
  paintMuscleSamples();
  const list = document.getElementById('muscle-sample-list');
  if (list) list.scrollTop = 0;
  const syncCount = () => {
    const len = String(input.value || '').length;
    if (count) {
      count.textContent = `${len}/40`;
      count.classList.toggle('is-max', len >= 40);
    }
  };
  syncCount();
  ov.hidden = false;
  return new Promise((resolve) => {
    muscleNameResolve = resolve;
    // Editing a row opens on its sample list, without the keyboard.
    if (samples?.focus === false) return;
    // Focus sync so iOS raises the keyboard; rAF focus often fails.
    try {
      input.focus();
      if (value) input.select();
    } catch { /* ignore */ }
  });
}

function wireMuscleNameSheet() {
  const input = document.getElementById('muscle-name-input');
  const count = document.getElementById('muscle-name-count');
  const save = document.getElementById('muscle-name-save');
  const cancel = document.getElementById('muscle-name-cancel');
  const syncCount = () => {
    const len = String(input?.value || '').length;
    if (count) {
      count.textContent = `${len}/40`;
      count.classList.toggle('is-max', len >= 40);
    }
  };
  const search = document.getElementById('muscle-sample-search');
  const list = document.getElementById('muscle-sample-list');
  // The typed name or the search changed: list again, with the picked moves on top.
  const relistSamples = () => {
    const s = muscleNameSamples;
    if (!s) return;
    s.pinned = [...s.picked];
    s.showAll = false;
    paintMuscleSamples();
    if (list) list.scrollTop = 0;
  };
  input?.addEventListener('input', () => {
    syncCount();
    relistSamples();
  });
  search?.addEventListener('input', relistSamples);
  search?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      search.blur();
    }
  });
  list?.addEventListener('click', (e) => {
    const s = muscleNameSamples;
    if (!s) return;
    const info = e.target?.closest?.('[data-ex-info]');
    if (info) {
      openExerciseDetail(info.dataset.exInfo);
      return;
    }
    if (e.target?.closest?.('[data-ex-more]')) {
      s.showAll = true;
      paintMuscleSamples();
      return;
    }
    const pick = e.target?.closest?.('[data-ex-toggle]');
    if (!pick) return;
    const id = pick.dataset.exToggle;
    if (s.picked.includes(id)) {
      s.picked = s.picked.filter((x) => x !== id);
    } else if (s.picked.length >= MUSCLE_EX_MAX) {
      setStatus(`ใส่ได้สูงสุด ${MUSCLE_EX_MAX} ท่าต่อกล้าม`, { forceToast: true, ms: 1800 });
      return;
    } else {
      s.picked = [...s.picked, id];
    }
    paintMuscleSamples();
    if (e.detail === 0) {
      try { list.querySelector(`[data-ex-toggle="${CSS.escape(id)}"]`)?.focus({ preventScroll: true }); } catch { /* ignore */ }
    }
  });
  save?.addEventListener('click', () => {
    if (!muscleNameResolve) return;
    if (muscleNameSamples && !String(input?.value || '').trim()) {
      // Keep the sheet (and the picked moves) open until the row has a name.
      setStatus('ใส่ชื่อกล้ามก่อน', { forceToast: true, ms: 1400 });
      try { input.focus(); } catch { /* ignore */ }
      return;
    }
    closeMuscleNameSheet(String(input?.value || ''));
  });
  cancel?.addEventListener('click', () => closeMuscleNameSheet(null));
  input?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!muscleNameResolve) return;
      // Samples mode: Enter only puts the keyboard away so the list shows; บันทึก saves.
      if (muscleNameSamples) {
        input.blur();
        return;
      }
      closeMuscleNameSheet(String(input.value || ''));
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeMuscleNameSheet(null);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const ov = document.getElementById('muscle-name-overlay');
    if (!ov || ov.hidden || !muscleNameResolve) return;
    e.preventDefault();
    closeMuscleNameSheet(null);
  });
}

function noteCommaToast(raw) {
  if (/,/.test(String(raw || ''))) {
    setStatus('ใช้ , ไม่ได้ · เปลี่ยนเป็นช่องว่าง', { forceToast: true, ms: 1800 });
  }
}

async function onMuscleAddChild() {
  if (!requireSyncReady()) return;
  const tree0 = muscleLayoutForEdit();
  if (!tree0) return;
  const { parent } = cardioParentFor(tree0, muscleSelectedId);
  if (!parent) return;
  const parentId = parent.id;
  let draft = '';
  while (true) {
    const name = await askMuscleName({
      title: 'เพิ่มท่าคาร์ดิโอ',
      where: `อยู่ใน「${parent.name}」 · ใส่ kcal ที่เบิร์นได้ในตารางภายหลัง`,
      value: draft,
      placeholder: 'ชื่อท่า',
    });
    if (name == null) return;
    noteCommaToast(name);
    // Re-read after await: a snapshot may have landed while the sheet was open.
    const cur = muscleLayoutForEdit();
    if (!cur) return;
    const { tree, node, dup } = addMuscleChild(cur, parentId, name);
    if (dup) {
      draft = name;
      setStatus('มีท่านี้แล้ว', { forceToast: true, ms: 1600 });
      continue;
    }
    if (!node) {
      setStatus('ใส่ชื่อท่าก่อน', { forceToast: true, ms: 1400 });
      return;
    }
    muscleSelectedId = node.id;
    muscleManageOpen.add(parentId);
    unfoldMuscleGroup(parentId);
    persistMuscleTree(tree, { status: `เพิ่ม ${node.name}` });
    paintMuscleSheet();
    paintMuscleSettingsList();
    return;
  }
}

async function onMuscleAddGroup() {
  if (!requireSyncReady()) return;
  if (!muscleLayoutForEdit()) return;
  let draft = '';
  while (true) {
    const name = await askMuscleName({
      title: 'เพิ่มกลุ่มกล้าม',
      where: '',
      value: draft,
      placeholder: 'ชื่อกลุ่ม',
    });
    if (name == null) return;
    noteCommaToast(name);
    const cur = muscleLayoutForEdit();
    if (!cur) return;
    const { tree, node, dup } = addCustomGroup(cur, name);
    if (dup) {
      draft = name;
      setStatus('มีท่านี้แล้ว', { forceToast: true, ms: 1600 });
      continue;
    }
    if (!node) {
      setStatus('ใส่ชื่อกลุ่มก่อน', { forceToast: true, ms: 1400 });
      return;
    }
    muscleSelectedId = node.id;
    muscleManageOpen.add(node.id);
    unfoldMuscleGroup(node.id);
    persistMuscleTree(tree, { status: `เพิ่มกลุ่ม ${node.name} · กด + ในกลุ่มเพื่อใส่กล้าม` });
    paintMuscleSheet();
    paintMuscleSettingsList();
    return;
  }
}

/** Manage-sheet "+" on a group row: muscle group → custom muscle, cardio group → cardio move. */
async function onMuscleAddIn(parentId) {
  if (!requireSyncReady()) return;
  const base = muscleLayoutForEdit();
  if (!base) return;
  const row = manageRows(base).find((r) => r.id === parentId && r.canAddChild);
  if (!row) return;
  const cardio = row.kind === 'cardioGroup';
  let draft = '';
  let draftEx = [];
  while (true) {
    const answer = await askMuscleName({
      title: cardio ? 'เพิ่มท่าคาร์ดิโอ' : 'เพิ่มกล้ามเนื้อ',
      where: cardio
        ? `อยู่ใน「${row.name}」 · ใส่ kcal ที่เบิร์นได้ในตารางภายหลัง`
        : `อยู่ใน「${row.name}」`,
      value: draft,
      placeholder: cardio ? 'ชื่อท่า' : 'ชื่อกล้าม',
      samples: cardio ? null : {
        groupId: parentId,
        groupName: row.name,
        ex: draftEx,
        foot: 'ไม่เลือกก็ได้ · เพิ่มทีหลังได้โดยแตะชื่อกล้ามในตาราง',
      },
    });
    if (answer == null) return;
    const name = cardio ? answer : answer.name;
    const ex = cardio ? [] : answer.ex;
    noteCommaToast(name);
    const cur = muscleLayoutForEdit();
    if (!cur) return;
    const res = cardio ? addMuscleChild(cur, parentId, name) : addCustomMuscle(cur, parentId, name, ex);
    if (res.dup) {
      draft = name;
      draftEx = ex;
      setStatus('มีท่านี้แล้ว', { forceToast: true, ms: 1600 });
      continue;
    }
    if (!res.node) {
      setStatus(cardio ? 'ใส่ชื่อท่าก่อน' : 'ใส่ชื่อกล้ามก่อน', { forceToast: true, ms: 1400 });
      return;
    }
    muscleSelectedId = res.node.id;
    muscleManageOpen.add(parentId);
    unfoldMuscleGroup(parentId);
    persistMuscleTree(res.tree, {
      status: `เพิ่ม ${res.node.name}${sampleCount(res.node.ex) ? ` · ${sampleCount(res.node.ex)} ท่าตัวอย่าง` : ''}`,
    });
    paintMuscleSheet();
    paintMuscleSettingsList();
    return;
  }
}

/** Edit a user-added muscle row: its name and its sample moves, saved together (nothing changed = no write). */
async function editCustomMuscle(id) {
  if (!isCustomMuscleId(id) || !requireSyncReady()) return;
  const tree0 = muscleLayoutForEdit();
  const node0 = tree0?.nodes.find((n) => n.id === id);
  if (!node0) return;
  const groupName = manageRows(tree0).find((r) => r.id === node0.parentId)?.name || '';
  let draft = node0.name;
  let draftEx = node0.ex || [];
  while (true) {
    const answer = await askMuscleName({
      title: 'แก้ไขกล้ามเนื้อ',
      where: groupName ? `อยู่ใน「${groupName}」` : '',
      value: draft,
      placeholder: 'ชื่อกล้าม',
      samples: {
        groupId: node0.parentId || '',
        groupName,
        ex: draftEx,
        foot: 'แตะ + เพื่อเพิ่ม · แตะ ✓ เพื่อเอาออก',
        focus: false,
      },
    });
    if (answer == null) return;
    noteCommaToast(answer.name);
    // Re-read after await so a mid-sheet snapshot is not wiped by stamp diffs.
    const cur = muscleLayoutForEdit();
    const before = cur?.nodes.find((n) => n.id === id);
    if (!before) return;
    const named = renameMuscleNode(cur, id, answer.name);
    if (named.dup) {
      draft = answer.name;
      draftEx = answer.ex;
      setStatus('มีท่านี้แล้ว', { forceToast: true, ms: 1600 });
      continue;
    }
    const renamed = named.changed && named.tree.nodes.find((n) => n.id === id)?.name !== before.name;
    const sampled = setMuscleNodeEx(renamed ? named.tree : cur, id, answer.ex);
    if (!renamed && !sampled.changed) return;
    const tree = sampled.tree;
    const touch = renamed
      ? [...new Set(Object.keys(tree.cells).filter((k) => k.split('|')[0] === id).map((k) => k.split('|')[1]))]
      : [];
    const after = tree.nodes.find((n) => n.id === id);
    const count = sampleCount(after?.ex);
    // No "บันทึก" in these: setStatus would file them under the quiet sync dot instead of a toast.
    const status = !sampled.changed
      ? 'เปลี่ยนชื่อแล้ว'
      : count ? `${after.name} · ${count} ท่าตัวอย่าง` : `${after.name} · ไม่มีท่าตัวอย่างแล้ว`;
    persistMuscleTree(tree, { touchDates: touch, status });
    paintMuscleSheet();
    paintMuscleSettingsList();
    return;
  }
}

function muscleDayText(tree, dk) {
  const d = muscleDaySummary(tree, dk);
  const parts = [];
  if (d.main.length) parts.push(`หลัก: ${d.main.join(', ')}`);
  if (d.secondary.length) parts.push(`รอง: ${d.secondary.join(', ')}`);
  if (d.cardio.length) parts.push(d.cardio.map((c) => `${c.name} −${c.kcal}`).join(', '));
  if (d.moves.length) parts.push(`ท่า: ${d.moves.join(', ')}`);
  if (d.sets?.length) parts.push(d.sets.join(' · '));
  return parts.join(' · ') || '–';
}

async function onMuscleMarkTap(nodeId, dateKey) {
  if (!requireSyncReady() || !(regionOfLeaf(nodeId) || isCustomMuscleId(nodeId))) return;
  if (!(await confirmPastMuscleDate(dateKey))) return;
  const tree = muscleLayoutForEdit();
  if (!tree) return;
  const next = nextMark(tree.cells[`${nodeId}|${dateKey}`]);
  const { tree: updated, changed } = setMuscleCellInTree(tree, nodeId, dateKey, next);
  if (!changed) return;
  muscleSelectedId = nodeId;
  persistMuscleTree(updated, { touchDates: [dateKey], status: '' });
  paintMuscleSheet();
  if (next === MARK_MAIN && !hasMusclePhoto(nodeId, dateKey)) showMusclePhotoPrompt(nodeId, dateKey);
  else if (mphotoTarget?.rowId === nodeId && mphotoTarget?.date === dateKey) hideMusclePhotoPrompt();
}

/* ---- Gym photos (weight stack per muscle row / day), stored in Cloud Storage ---- */

/** Row + day the next picked photo belongs to. */
let mphotoTarget = null;
let mphotoPromptTimer = 0;
/** Viewer: row shown, position in its newest-first entries, and a day opened just to write a note. */
const mphotoView = { rowId: '', index: 0, noteDate: '' };

/* Row/day notes ("4 sets × 10"): stored in muscleTree.cellNotes, synced with the rest of the log. */
/** Unsaved text by "rowId|date", kept across repaints until saved or discarded. */
const mnoteDrafts = new Map();
/** Last save result by key: 'cloud' | 'local'. */
const mnoteSaveState = new Map();

const mnoteKey = (rowId, date) => `${rowId}|${date}`;

/** Structured sets drafts: key → [{count,reps,kg,bw,sec}, ...] */
const setsDrafts = new Map();
const setsSaveState = new Map();
/** Prefill-only baseline (encoded): not dirty until the user edits away from it. */
const setsPrefillClean = new Map();
/** Active day-sheet context: { rowKey, date, skippable, label, list? }. */
let setsSheetCtx = null;
/** Inline delete confirm: { key, i } — only one sets row at a time. */
let setsDelConfirm = null;
/** Inline exercise-list delete confirm index (or null). */
let exDelConfirm = null;

const NOTE_SETS_RE = /(\d+)\s*เซ็ต.*?(\d+)\s*ครั้ง.*?(\d+(?:\.\d+)?)\s*กก/;

function savedMuscleNote(rowId, date) {
  return getCellNote(ensureCaloriePayload().muscleTree, rowId, date);
}

function mnoteDirty(key) {
  const draft = mnoteDrafts.get(key);
  if (draft == null) return false;
  const [rowId, date] = key.split('|');
  return draft.trim() !== savedMuscleNote(rowId, date);
}

function savedExSets(rowKey, date) {
  return getExSets(ensureCaloriePayload().muscleTree, rowKey, date);
}

function ensureSetsDraft(rowKey, date, { prefillLast = false } = {}) {
  const key = setsKey(rowKey, date);
  if (setsDrafts.has(key)) return setsDrafts.get(key);
  const saved = savedExSets(rowKey, date);
  let v = saved;
  if (!v && prefillLast) {
    v = lastSetSpec(ensureCaloriePayload().muscleTree, rowKey);
  }
  const list = expandSetList(parseSetSpec(v));
  const draft = list.length
    ? list
    : (prefillLast ? [{ count: 1, reps: 10, kg: 20, sec: null, bw: false }] : []);
  setsDrafts.set(key, draft);
  if (prefillLast && !saved) setsPrefillClean.set(key, encodeSetSpec(draft));
  return draft;
}

function setsDirty(key) {
  if (!setsDrafts.has(key)) return false;
  const [rowKey, date] = key.split('|');
  const saved = encodeSetSpec(parseSetSpec(savedExSets(rowKey, date)));
  const cur = encodeSetSpec(setsDrafts.get(key));
  if (cur === saved) {
    setsPrefillClean.delete(key);
    return false;
  }
  if (setsPrefillClean.has(key) && cur === setsPrefillClean.get(key)) return false;
  return true;
}

function markSetsEdited(key) {
  setsPrefillClean.delete(key);
}

function parseSetsFromNoteText(text) {
  const m = String(text || '').match(NOTE_SETS_RE);
  if (!m) return null;
  const count = Math.min(SETS_MAX_SETS, Math.max(1, Math.round(Number(m[1])) || 1));
  const reps = Math.min(SETS_REPS_MAX, Math.max(0, Math.round(Number(m[2])) || 0));
  const kg = Math.min(SETS_KG_MAX, Math.max(0, Math.round(Number(m[3]) * 2) / 2));
  if (kg === 0) return expandSetList([{ count, reps, kg: null, sec: null, bw: true }]);
  return expandSetList([{ count, reps, kg, sec: null, bw: false }]);
}

function formatSetsSumThai(list) {
  const s = summarizeSetsList(list);
  const kgStr = Math.round(s.kg).toLocaleString('th-TH');
  return `${s.sets} เซ็ต · ${s.reps} ครั้ง · ${kgStr} กก.`;
}

function cueHtml(p) {
  if (!p) return '';
  const series = p.series;
  const trend = series ? `<span class="sets-cue-t">${escapeHtml(series.trend)}</span>` : '';
  const spark = series
    ? `<svg class="sets-spark" viewBox="0 0 96 44" role="img" aria-label="${escapeHtml(series.aria)}">
      <polyline points="${escapeHtml(series.points)}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="${escapeHtml(String(series.last.x))}" cy="${escapeHtml(String(series.last.y))}" r="3" fill="currentColor"/>
    </svg>`
    : '';
  return `<div class="sets-cue" data-sets-cue>
    <div class="sets-cue-text">
      <span class="sets-cue-k">${escapeHtml(p.k)}</span>
      <span class="sets-cue-v">${escapeHtml(p.v)}</span>
      ${trend}
    </div>
    ${spark}
  </div>`;
}

function setsEditorHtml(rowKey, date, idPrefix, { cue = false } = {}) {
  const key = setsKey(rowKey, date);
  const draft = ensureSetsDraft(rowKey, date);
  const last = lastSetSpec(ensureCaloriePayload().muscleTree, rowKey);
  const lastSum = last ? formatSetSummary(last) : '';
  const progress = cue ? progressCue(ensureCaloriePayload().muscleTree, rowKey, date) : null;
  const noteText = savedMuscleNote(rowKey, date);
  const fromNote = !savedExSets(rowKey, date) && parseSetsFromNoteText(noteText);
  const confirmI = setsDelConfirm && setsDelConfirm.key === key ? setsDelConfirm.i : -1;
  const rows = draft.map((s, i) => {
    if (confirmI === i) {
      const lastSet = draft.length === 1;
      const ask = !lastSet
        ? 'ลบเซ็ตนี้?'
        : lastSetDropsMove(rowKey, date)
          ? 'ลบเซ็ตสุดท้าย? · ท่านี้จะถูกเอาออกจากวันนี้'
          : 'ลบเซ็ตสุดท้าย?';
      return `<div class="sets-row is-confirm" data-sets-i="${i}">
        <p class="sets-del-ask">${escapeHtml(ask)}</p>
        <div class="sets-del-actions">
          <button type="button" class="btn btn-secondary sets-del-cancel" data-sets-del-cancel>ยกเลิก</button>
          <button type="button" class="btn btn-danger sets-del-ok" data-sets-del-ok>ลบ</button>
        </div>
      </div>`;
    }
    const kgVal = s.bw || s.kg == null ? '' : s.kg;
    return `<div class="sets-row" data-sets-i="${i}">
      <span class="sets-row-label">เซ็ต ${i + 1}</span>
      <button type="button" class="btn btn-secondary sets-del" data-sets-del aria-label="ลบเซ็ต ${i + 1}">🗑 ลบ</button>
      <div class="sets-step-wrap sets-reps">
        <button type="button" class="btn btn-secondary sets-step" data-sets-step="reps" data-sets-dir="-1" aria-label="ลดครั้ง">−</button>
        <input class="sets-num" type="text" inputmode="numeric" data-sets-field="reps" value="${escapeHtml(String(s.reps ?? 0))}" aria-label="ครั้ง" maxlength="3">
        <button type="button" class="btn btn-secondary sets-step" data-sets-step="reps" data-sets-dir="1" aria-label="เพิ่มครั้ง">+</button>
      </div>
      <div class="sets-step-wrap sets-kg">
        <button type="button" class="btn btn-secondary sets-step" data-sets-step="kg" data-sets-dir="-1" aria-label="ลดกก.">−</button>
        <input class="sets-num" type="text" inputmode="decimal" data-sets-field="kg" value="${escapeHtml(String(kgVal))}" aria-label="กก." maxlength="6" placeholder="กก.">
        <button type="button" class="btn btn-secondary sets-step" data-sets-step="kg" data-sets-dir="1" aria-label="เพิ่มกก.">+</button>
      </div>
    </div>`;
  }).join('');
  const lastSpan = lastSum && !progress?.last
    ? `<span class="sets-last">ครั้งก่อน: ${escapeHtml(lastSum)}</span>`
    : '';
  const prefBtn = last
    ? `<button type="button" class="btn btn-secondary sets-note-chip" data-sets-pref-last>ใส่ครั้งก่อน</button>`
    : '';
  return `<div class="sets-block" data-sets-key="${escapeHtml(key)}" data-sets-prefix="${escapeHtml(idPrefix)}">
      ${cueHtml(progress)}
      <div class="sets-block-head">
        <strong>บันทึกเซ็ต</strong>
        ${lastSpan}
        ${prefBtn}
        ${fromNote ? `<button type="button" class="btn btn-secondary sets-note-chip" data-sets-from-note>ใช้ตัวเลขจากโน้ต</button>` : ''}
        <button type="button" class="btn btn-secondary sets-note-chip" data-sets-bw>น้ำหนักตัว</button>
      </div>
      <div class="sets-rows">${rows}</div>
      <button type="button" class="btn btn-secondary sets-add" data-sets-add>+ เซ็ต</button>
      <button type="button" class="btn btn-secondary sets-add" data-sets-dup style="margin-top:0.25rem">ทำซ้ำเซ็ตก่อนหน้า</button>
      <p class="sets-sum" data-sets-sum>${escapeHtml(formatSetsSumThai(draft))}</p>
      <div class="sets-actions">
        <span class="mnote-status sets-status" role="status" aria-live="polite"></span>
        <button type="button" class="btn btn-primary" data-sets-save>บันทึกเซ็ต</button>
      </div>
    </div>`;
}

function syncSetsUi() {
  document.querySelectorAll('.sets-block[data-sets-key]').forEach((box) => {
    const key = box.dataset.setsKey;
    const dirty = setsDirty(key);
    const st = setsSaveState.get(key);
    const status = box.querySelector('.sets-status');
    const btn = box.querySelector('[data-sets-save]');
    const sum = box.querySelector('[data-sets-sum]');
    const draft = setsDrafts.get(key);
    if (sum && draft) sum.textContent = formatSetsSumThai(draft);
    let msg = '';
    let cls = '';
    if (dirty) [msg, cls] = ['ยังไม่บันทึก', 'is-dirty'];
    else if (st === 'cloud') [msg, cls] = ['บันทึกแล้ว', 'is-ok'];
    else if (st === 'local') [msg, cls] = ['บันทึกในเครื่องแล้ว · จะซิงค์เมื่อต่อเน็ต', 'is-warn'];
    if (status) {
      status.textContent = msg;
      status.className = `mnote-status sets-status${cls ? ` ${cls}` : ''}`;
    }
    if (btn) btn.disabled = !dirty;
  });
}

/** Day sheet listing moveLog names so past `m:` sets stay reachable (build 398). */
function openMuscleDayMovesSheet(dateKey) {
  if (!dateKey || !els.muscleSetsOverlay) return;
  hideMusclePhotoPrompt();
  destroySetsEntryDate();
  setsSheetLoggedUndo = null;
  setsDelConfirm = null;
  setsSheetCtx = { rowKey: '', date: dateKey, skippable: false, label: '', list: true };
  paintSetsEditor();
  els.muscleSetsOverlay.hidden = false;
}

function paintMuscleDayMovesList(dateKey) {
  if (!els.muscleSetsBody) return;
  const tree = muscleLayoutView();
  const names = moveLogNames(tree, dateKey);
  if (els.muscleSetsTitle) {
    els.muscleSetsTitle.textContent = `ท่า · ${formatDateDisplay(dateKey)}`;
  }
  if (!names.length) {
    const text = muscleDayText(tree, dateKey);
    els.muscleSetsBody.innerHTML = `<p class="sets-day-empty">${escapeHtml(text)}</p>
      <div class="sets-actions"><button type="button" class="btn btn-secondary" data-sets-done>ปิด</button></div>`;
    return;
  }
  const rows = names.map((name) => {
    const v = getExSets(tree, moveSetsRowKey(name), dateKey);
    const sum = v ? formatSetSummary(v) : 'ยังไม่มีเซ็ต';
    return `<button type="button" class="sets-day-move" data-day-move="${escAttr(name)}">
      <span class="sets-day-move-name">${escapeHtml(name)}</span>
      <span class="sets-day-move-sum">${escapeHtml(sum)}</span>
    </button>`;
  }).join('');
  els.muscleSetsBody.innerHTML = `<div class="sets-day-moves">${rows}</div>
    <div class="sets-actions"><button type="button" class="btn btn-secondary" data-sets-done>ปิด</button></div>`;
}

function paintSetsEditor() {
  if (!setsSheetCtx || !els.muscleSetsBody) return;
  if (setsSheetCtx.list) {
    paintMuscleDayMovesList(setsSheetCtx.date);
    return;
  }
  const { rowKey, date, skippable, label } = setsSheetCtx;
  if (els.muscleSetsTitle) {
    els.muscleSetsTitle.textContent = label
      ? `บันทึกเซ็ต · ${label}`
      : `บันทึกเซ็ต · ${formatDateDisplay(date)}`;
  }
  const realRow = !String(rowKey).startsWith('m:');
  const photo = realRow ? setsPhotoRowHtml(rowKey, date) : '';
  const skip = skippable
    ? `<button type="button" class="btn btn-secondary" data-sets-skip>ข้าม</button>`
    : '';
  els.muscleSetsBody.innerHTML = `<div id="sets-entry-date-host" class="entry-date-host"></div>
    ${setsEditorHtml(rowKey, date, 'msets', { cue: true })}
    ${muscleNoteHtml(rowKey, date, 'msets', { skipSets: true })}
    ${photo}
    <div class="sets-actions">${skip}<button type="button" class="btn btn-primary" data-sets-done>เสร็จ</button></div>`;
  mountSetsEntryDate(date);
  syncSetsUi();
  syncMuscleNoteUi();
  if (realRow) void loadSetsPhotoThumbs(rowKey, date);
}

function setsPhotoRowHtml(rowKey, date) {
  const all = musclePhotosFor(rowKey);
  const dayPhotos = all.filter((p) => p.date === date);
  const thumbs = dayPhotos.length
    ? `<div class="sets-photo-thumbs">${dayPhotos.map((p, i) =>
        `<button type="button" class="sets-photo-thumb" data-mphoto-open="${escapeHtml(rowKey)}" data-mphoto-date="${escapeHtml(date)}" aria-label="ดูรูปวันที่ ${escapeHtml(formatDateDisplay(date))}${dayPhotos.length > 1 ? ` · รูปที่ ${i + 1}` : ''}">
          <img alt="" data-mphoto-path="${escapeHtml(p.storagePath)}">
          <span class="sets-photo-thumb-loading">…</span>
        </button>`).join('')}</div>`
    : '';
  const viewAll = all.some((p) => p.date !== date)
    ? `<button type="button" class="btn btn-secondary" data-mphoto-open="${escapeHtml(rowKey)}">ดูรูปทั้งหมด</button>`
    : '';
  return `<div class="sets-photo-row">
        ${thumbs}
        <button type="button" class="btn btn-secondary" data-sets-photo="camera">📷 ถ่าย</button>
        <button type="button" class="btn btn-secondary" data-sets-photo="album">🖼 อัลบั้ม</button>
        ${viewAll}
      </div>`;
}

/** Refresh just the photo row so open set drafts and focus stay put. */
function repaintSetsPhotoRow() {
  if (!setsSheetCtx || setsSheetCtx.list || els.muscleSetsOverlay?.hidden) return;
  const row = els.muscleSetsBody?.querySelector('.sets-photo-row');
  if (!row) return;
  const { rowKey, date } = setsSheetCtx;
  row.outerHTML = setsPhotoRowHtml(rowKey, date);
  void loadSetsPhotoThumbs(rowKey, date);
}

/** Mount / remount the sets-sheet date control; locks while upload is busy. */
function mountSetsEntryDate(dateKey) {
  destroySetsEntryDate();
  const host = els.muscleSetsBody?.querySelector?.('#sets-entry-date-host');
  if (!host || !setsSheetCtx) return;
  const initial = String(dateKey || setsSheetCtx.date || toDateKey()).slice(0, 10);
  setsEntryDateCtl = mountEntryDate(host, {
    value: initial,
    max: toDateKey(),
    onInvalid: entryDateToast,
    onChange: (key) => { void onSetsEntryDateChange(key); },
  });
  syncSetsEntryDateLock();
}

function syncSetsEntryDateLock() {
  if (!setsEntryDateCtl) return;
  setsEntryDateCtl.setDisabled(mphotoUpBusy());
}

/**
 * Retarget unsaved draft + muscle marks when the sets date changes.
 * Never changes date while a photo upload is in progress.
 */
function onSetsEntryDateChange(nextKey) {
  if (!setsSheetCtx) return;
  const newDate = String(nextKey || toDateKey()).slice(0, 10);
  const oldDate = String(setsSheetCtx.date || '').slice(0, 10);
  if (!newDate || newDate === oldDate) return;
  if (mphotoUpBusy()) {
    setsEntryDateCtl?.set(oldDate, { silent: true });
    entryDateToast('รออัปโหลดรูปให้เสร็จก่อน');
    return;
  }
  const rowKey = setsSheetCtx.rowKey;
  const oldKey = setsKey(rowKey, oldDate);
  const newKey = setsKey(rowKey, newDate);
  // Retarget ctx first so remounts / photo picks see the new date immediately.
  setsSheetCtx = { ...setsSheetCtx, date: newDate };
  setsDelConfirm = null;
  // Move draft only when dirty; a clean draft is just the old day's saved sets
  // and must not be copied onto the new date.
  if (setsDirty(oldKey)) {
    const draft = setsDrafts.get(oldKey);
    setsDrafts.set(newKey, draft);
    setsDrafts.delete(oldKey);
    if (setsPrefillClean.has(oldKey)) {
      setsPrefillClean.set(newKey, setsPrefillClean.get(oldKey));
      setsPrefillClean.delete(oldKey);
    }
    if (setsSaveState.has(oldKey)) {
      setsSaveState.set(newKey, setsSaveState.get(oldKey));
      setsSaveState.delete(oldKey);
    }
  } else {
    setsDrafts.delete(oldKey);
    setsPrefillClean.delete(oldKey);
    setsSaveState.delete(oldKey);
    if (!setsDrafts.has(newKey)) ensureSetsDraft(rowKey, newDate);
  }
  const oldNote = mnoteKey(rowKey, oldDate);
  const newNote = mnoteKey(rowKey, newDate);
  if (mnoteDrafts.has(oldNote)) {
    mnoteDrafts.set(newNote, mnoteDrafts.get(oldNote));
    mnoteDrafts.delete(oldNote);
  }
  // Undo muscle marks logMoveOn placed on the old date; re-mark on the new date
  // only for move rows (`m:<label>`). Muscle-id cells are date-keyed already via draft.
  if (typeof setsSheetLoggedUndo === 'function') {
    try { setsSheetLoggedUndo(); } catch { /* */ }
    setsSheetLoggedUndo = null;
  }
  if (String(rowKey).startsWith('m:') && setsSheetCtx.label) {
    try {
      const res = logMoveOn(setsSheetCtx.label, newDate, { openSetsSheet: false });
      if (res?.logged) setsSheetLoggedUndo = res.undo;
    } catch { /* keep date switch even if re-mark fails */ }
  }
  paintSetsEditor();
}

/** Short label for 44px day-sheet thumbs (full copy lives in the photo viewer). */
function setsThumbFailLabel(err) {
  if (err?.code === 'cloud_auth' || err?.status === 401 || err?.status === 403) return 'เซสชัน';
  if (err?.name === 'AbortError' || err?.name === 'TypeError' || err?.code === 'network') return 'เน็ต';
  if (err?.status) return `HTTP ${err.status}`;
  if (err?.code === 'decode') return 'เปิดไม่ได้';
  return 'โหลดไม่ได้';
}

/** Load signed URLs into day-sheet thumbs; no-op if the sheet context changed. */
async function loadSetsPhotoThumbs(rowKey, date) {
  const body = els.muscleSetsBody;
  if (!body) return;
  const imgs = [...body.querySelectorAll('img[data-mphoto-path]')];
  await Promise.all(imgs.map(async (img) => {
    const path = img.getAttribute('data-mphoto-path');
    if (!path) return;
    const setFail = (err) => {
      if (!setsSheetCtx || setsSheetCtx.rowKey !== rowKey || setsSheetCtx.date !== date || !body.contains(img)) return;
      if (err?.code === 'cloud_auth' || err?.status === 401 || err?.status === 403) markCloudAuthNeeded();
      const msg = img.closest('.sets-photo-thumb')?.querySelector('.sets-photo-thumb-loading');
      if (msg) {
        msg.textContent = setsThumbFailLabel(err);
        msg.title = mphotoLoadFailMessage(err);
      }
    };
    try {
      const url = await musclePhotoUrl(path);
      if (!setsSheetCtx || setsSheetCtx.rowKey !== rowKey || setsSheetCtx.date !== date || !body.contains(img)) return;
      img.onload = () => img.closest('.sets-photo-thumb')?.classList.add('is-loaded');
      img.onerror = () => setFail(Object.assign(new Error('image_decode'), { code: 'decode' }));
      img.src = url;
    } catch (err) {
      setFail(err);
    }
  }));
}

/**
 * Open the day sheet for a muscle row id or move key `m:<label>`.
 * @param {string} rowKey
 * @param {string} date
 * @param {{ prefillLast?: boolean, skippable?: boolean, label?: string }} [opts]
 */
function openMuscleDaySheet(rowKey, date, opts = {}) {
  if (!rowKey || !date || !els.muscleSetsOverlay) return;
  hideMusclePhotoPrompt();
  const key = setsKey(rowKey, date);
  if (opts.prefillLast && !savedExSets(rowKey, date)) {
    setsDrafts.delete(key);
    ensureSetsDraft(rowKey, date, { prefillLast: true });
  } else if (!setsDrafts.has(key)) {
    ensureSetsDraft(rowKey, date);
  }
  let label = opts.label || '';
  if (!label && String(rowKey).startsWith('m:')) label = String(rowKey).slice(2);
  else if (!label) label = musclePhotoRowLabel(rowKey) || rowKey;
  setsSheetLoggedUndo = typeof opts.loggedUndo === 'function' ? opts.loggedUndo : null;
  setsDelConfirm = null;
  setsSheetCtx = { rowKey, date, skippable: Boolean(opts.skippable), label, list: false };
  paintSetsEditor();
  els.muscleSetsOverlay.hidden = false;
}

async function closeMuscleSetsSheet({ discard = false } = {}) {
  if (setsSheetCtx?.list) {
    destroySetsEntryDate();
    setsSheetLoggedUndo = null;
    setsDelConfirm = null;
    if (els.muscleSetsOverlay) els.muscleSetsOverlay.hidden = true;
    setsSheetCtx = null;
    return true;
  }
  if (!discard) {
    if (!(await settleMuscleNotes())) return false;
    if (!(await settleExSets())) return false;
  } else if (setsSheetCtx) {
    const skipKey = setsKey(setsSheetCtx.rowKey, setsSheetCtx.date);
    setsDrafts.delete(skipKey);
    setsPrefillClean.delete(skipKey);
    mnoteDrafts.delete(mnoteKey(setsSheetCtx.rowKey, setsSheetCtx.date));
  }
  destroySetsEntryDate();
  setsSheetLoggedUndo = null;
  setsDelConfirm = null;
  if (els.muscleSetsOverlay) els.muscleSetsOverlay.hidden = true;
  setsSheetCtx = null;
  return true;
}

async function saveExSets(key, { force = false } = {}) {
  if (force) markSetsEdited(key);
  if (!setsDirty(key)) return true;
  if (!requireSyncReady()) return false;
  const tree = muscleLayoutForEdit();
  if (!tree) return false;
  const [rowKey, date] = key.split('|');
  const v = encodeSetSpec(setsDrafts.get(key) || []);
  const ok = persistMuscleTree(setExSets(tree, rowKey, date, v), { status: '' });
  setsDrafts.set(key, expandSetList(parseSetSpec(v)));
  setsPrefillClean.delete(key);
  setsSaveState.set(key, ok && navigator.onLine ? 'cloud' : 'local');
  syncSetsUi();
  syncSetsEntryDateLock();
  repaintMuscleAfterPersist();
  return true;
}

/** persistCalorie already repaints the muscle pane. */
function repaintMuscleAfterPersist() {
  if (isCalorieMode() && state.caloriePane === 'muscle') return;
  paintMuscleSheet();
}

/**
 * Last saved set on an `m:` row drops the move from that day's moveLog —
 * unless the day still has a note or photo on it (they'd become unreachable).
 */
function lastSetDropsMove(rowKey, date) {
  if (!String(rowKey).startsWith('m:') || !savedExSets(rowKey, date)) return false;
  if (savedMuscleNote(rowKey, date)) return false;
  if (String(mnoteDrafts.get(mnoteKey(rowKey, date)) || '').trim()) return false;
  return !hasMusclePhoto(rowKey, date);
}

/**
 * Delete one draft set at index; persist immediately when the key was saved.
 * Last set on an `m:` row also drops that name from moveLog (cells untouched).
 */
async function deleteSetAt(key, i) {
  const [rowKey, date] = String(key || '').split('|');
  if (!rowKey || !date) return false;
  const draft = [...(ensureSetsDraft(rowKey, date) || [])];
  if (!Number.isInteger(i) || i < 0 || i >= draft.length) return false;
  const set = { ...draft[i], count: 1 };
  const savedV = savedExSets(rowKey, date);
  const wasSaved = Boolean(savedV);
  const tree = wasSaved && requireSyncReady() ? muscleLayoutForEdit() : null;
  if (wasSaved && !tree) {
    setsDelConfirm = null;
    paintSetsEditorInPlace(key);
    return false;
  }
  const dropMove = draft.length === 1 && lastSetDropsMove(rowKey, date);
  const namesNow = dropMove ? [...moveLogNames(tree, date)] : [];
  // moveLog stores display names; rowKey is m:<labelKey>.
  const moveNameIndex = namesNow.findIndex((n) => moveSetsRowKey(n) === rowKey);
  const moveName = moveNameIndex >= 0 ? namesNow[moveNameIndex] : '';
  const snap = { key, i, set, wasSaved, moveName, moveNameIndex };
  draft.splice(i, 1);
  setsDrafts.set(key, draft);
  markSetsEdited(key);
  setsDelConfirm = null;
  setsSaveState.delete(key);
  if (wasSaved) {
    let next = setExSets(tree, rowKey, date, encodeSetSpec(draft));
    if (moveName) {
      next = setMoveLogNames(next, date, namesNow.filter((n) => moveSetsRowKey(n) !== rowKey));
    }
    const ok = persistMuscleTree(next, { status: '' });
    // A newer delete/undo may have replaced the draft while this one saved.
    if (setsDrafts.get(key) === draft) setsDrafts.set(key, expandSetList(parseSetSpec(encodeSetSpec(draft))));
    setsPrefillClean.delete(key);
    setsSaveState.set(key, ok && navigator.onLine ? 'cloud' : 'local');
    syncSetsUi();
    syncSetsEntryDateLock();
    repaintMuscleAfterPersist();
  }
  paintSetsEditorInPlace(key);
  setStatus('ลบเซ็ตแล้ว', {
    forceToast: true,
    ms: 6500,
    undo: () => { void restoreSetAt(snap); },
  });
  return true;
}

/** Undo for deleteSetAt — restores set at min(i, len) and moveLog name when needed. */
async function restoreSetAt(snap) {
  if (!snap?.key || !snap.set) return false;
  const [rowKey, date] = String(snap.key).split('|');
  if (!rowKey || !date) return false;
  const tree = snap.wasSaved && requireSyncReady() ? muscleLayoutForEdit() : null;
  if (snap.wasSaved && !tree) return false;
  // Open sheet → restore into what the user sees; closed → into the stored value
  // (a leftover draft from an earlier visit may be stale).
  const sheetOpen = Boolean(setsSheetCtx && !setsSheetCtx.list
    && setsKey(setsSheetCtx.rowKey, setsSheetCtx.date) === snap.key);
  // A never-saved draft is gone once its sheet closed; nothing to restore into.
  if (!snap.wasSaved && !sheetOpen) return false;
  const draft = sheetOpen && setsDrafts.has(snap.key)
    ? [...setsDrafts.get(snap.key)]
    : expandSetList(parseSetSpec(getExSets(ensureCaloriePayload().muscleTree, rowKey, date)));
  const at = Math.min(Math.max(0, snap.i), draft.length);
  draft.splice(at, 0, { ...snap.set, count: 1 });
  setsDrafts.set(snap.key, draft);
  markSetsEdited(snap.key);
  setsDelConfirm = null;
  setsSaveState.delete(snap.key);
  if (snap.wasSaved) {
    let next = setExSets(tree, rowKey, date, encodeSetSpec(draft));
    if (snap.moveName) {
      const curNames = moveLogNames(next, date);
      if (!curNames.some((n) => moveSetsRowKey(n) === rowKey)) {
        const names = [...curNames];
        names.splice(Math.min(snap.moveNameIndex, names.length), 0, snap.moveName);
        next = setMoveLogNames(next, date, names);
      }
    }
    const ok = persistMuscleTree(next, { status: '' });
    if (setsDrafts.get(snap.key) === draft) setsDrafts.set(snap.key, expandSetList(parseSetSpec(encodeSetSpec(draft))));
    setsPrefillClean.delete(snap.key);
    setsSaveState.set(snap.key, ok && navigator.onLine ? 'cloud' : 'local');
    syncSetsUi();
    syncSetsEntryDateLock();
    repaintMuscleAfterPersist();
  }
  paintSetsEditorInPlace(snap.key);
  setStatus('คืนเซ็ตแล้ว', { forceToast: true, ms: 2200 });
  return true;
}

function dirtySetsKeys() {
  return [...setsDrafts.keys()].filter(setsDirty);
}

async function settleExSets() {
  const keys = dirtySetsKeys();
  if (!keys.length) return true;
  const save = await showConfirm('มีเซ็ตที่ยังไม่บันทึก\nบันทึกก่อนปิดไหม?', { okLabel: 'บันทึก', cancelLabel: 'ไม่บันทึก' });
  if (save) {
    for (const key of keys) {
      if (!(await saveExSets(key))) return false;
    }
  } else {
    keys.forEach((key) => setsDrafts.delete(key));
  }
  return true;
}

function onSetsStep(rowKey, date, index, field, dir) {
  const key = setsKey(rowKey, date);
  const draft = ensureSetsDraft(rowKey, date);
  const s = draft[index];
  if (!s) return;
  if (field === 'reps') {
    s.reps = Math.max(0, Math.min(SETS_REPS_MAX, (s.reps || 0) + dir));
  } else if (field === 'kg') {
    if (s.bw) s.bw = false;
    const cur = s.kg == null ? 0 : Number(s.kg);
    const next = Math.round((cur + dir * 2.5) * 2) / 2;
    const kg = Math.max(0, Math.min(SETS_KG_MAX, next));
    if (kg === 0) {
      s.bw = true;
      s.kg = null;
    } else {
      s.bw = false;
      s.kg = kg;
    }
  }
  setsDrafts.set(key, draft);
  markSetsEdited(key);
  setsSaveState.delete(key);
  paintSetsEditorInPlace(key);
}

function paintSetsEditorInPlace(key) {
  const box = [...document.querySelectorAll('.sets-block[data-sets-key]')]
    .find((el) => el.dataset.setsKey === key);
  if (!box) {
    if (setsSheetCtx && setsKey(setsSheetCtx.rowKey, setsSheetCtx.date) === key) paintSetsEditor();
    return;
  }
  // Rebuild when structure or inline-confirm changes; otherwise sync values.
  const draft = setsDrafts.get(key) || [];
  const host = box.querySelector('.sets-rows');
  const confirming = setsDelConfirm?.key === key;
  const hasConfirmUi = Boolean(host?.querySelector?.('.sets-row.is-confirm'));
  if (!host || host.children.length !== draft.length || confirming || hasConfirmUi) {
    if (setsSheetCtx && setsKey(setsSheetCtx.rowKey, setsSheetCtx.date) === key) paintSetsEditor();
    else {
      const [rowKey, date] = key.split('|');
      const prefix = box.dataset.setsPrefix || 'msets';
      box.outerHTML = setsEditorHtml(rowKey, date, prefix);
      syncSetsUi();
    }
    return;
  }
  draft.forEach((s, i) => {
    const row = host.children[i];
    if (!row) return;
    const reps = row.querySelector('[data-sets-field="reps"]');
    const kg = row.querySelector('[data-sets-field="kg"]');
    if (reps && document.activeElement !== reps) reps.value = String(s.reps ?? 0);
    if (kg && document.activeElement !== kg) kg.value = s.bw || s.kg == null ? '' : String(s.kg);
  });
  syncSetsUi();
}

function muscleNoteHtml(rowId, date, idPrefix, { skipSets = false } = {}) {
  const key = mnoteKey(rowId, date);
  const text = mnoteDrafts.get(key) ?? savedMuscleNote(rowId, date);
  const sets = skipSets ? '' : setsEditorHtml(rowId, date, idPrefix);
  return `${sets}<div class="mnote" data-mnote-key="${escapeHtml(key)}">
      <label class="mnote-label" for="${idPrefix}-note">📝 โน้ต · ${escapeHtml(formatDateDisplay(date))}</label>
      <textarea id="${idPrefix}-note" class="mnote-input" rows="3" maxlength="${CELL_NOTE_MAX}"
        placeholder="เช่น 4 เซ็ต × 10 ครั้ง · 50 กก. · เซ็ตสุดท้ายหนัก">${escapeHtml(text)}</textarea>
      <div class="mnote-foot">
        <span class="mnote-status" role="status" aria-live="polite"></span>
        <button type="button" class="btn btn-primary mnote-save" data-mnote-save>บันทึกโน้ต</button>
      </div>
    </div>`;
}

function syncMuscleNoteUi() {
  document.querySelectorAll('.mnote[data-mnote-key]').forEach((box) => {
    const key = box.dataset.mnoteKey;
    const dirty = mnoteDirty(key);
    const st = mnoteSaveState.get(key);
    const status = box.querySelector('.mnote-status');
    const btn = box.querySelector('[data-mnote-save]');
    let msg = '';
    let cls = '';
    if (dirty) [msg, cls] = ['ยังไม่บันทึก', 'is-dirty'];
    else if (st === 'cloud') [msg, cls] = ['✓ บันทึกแล้ว', 'is-ok'];
    else if (st === 'local') [msg, cls] = ['บันทึกในเครื่องแล้ว · จะซิงค์เมื่อต่อเน็ต', 'is-warn'];
    if (status) {
      status.textContent = msg;
      status.className = `mnote-status${cls ? ` ${cls}` : ''}`;
    }
    if (btn) btn.disabled = !dirty;
  });
}

function onMuscleNoteInput(e) {
  if (onSetsUiInput(e)) return;
  const input = e.target?.closest?.('.mnote-input');
  const key = input?.closest('.mnote')?.dataset.mnoteKey;
  if (!key) return;
  mnoteDrafts.set(key, input.value);
  mnoteSaveState.delete(key);
  syncMuscleNoteUi();
}

/** @returns {Promise<boolean>} false when nothing could be saved (sync not ready) */
async function saveMuscleNote(key) {
  if (!mnoteDirty(key)) return true;
  if (!requireSyncReady()) return false;
  const tree = muscleLayoutForEdit();
  if (!tree) return false;
  const [rowId, date] = key.split('|');
  const text = mnoteDrafts.get(key).trim();
  mnoteDrafts.delete(key);
  const ok = persistMuscleTree(setCellNote(tree, rowId, date, text), { status: '' });
  mnoteSaveState.set(key, ok && navigator.onLine ? 'cloud' : 'local');
  syncMuscleNoteUi();
  return true;
}

function dirtyMuscleNoteKeys() {
  return [...mnoteDrafts.keys()].filter(mnoteDirty);
}

/** Before a sheet with note boxes closes: save or drop unsaved text. Resolves false to stay open. */
async function settleMuscleNotes() {
  const keys = dirtyMuscleNoteKeys();
  if (!keys.length) return true;
  const save = await showConfirm('มีโน้ตที่ยังไม่บันทึก\nบันทึกก่อนปิดไหม?', { okLabel: 'บันทึก', cancelLabel: 'ไม่บันทึก' });
  if (save) {
    for (const key of keys) {
      if (!(await saveMuscleNote(key))) return false;
    }
  } else {
    keys.forEach((key) => mnoteDrafts.delete(key));
  }
  return true;
}

async function closeMusclePhotoViewer() {
  if (!(await settleMuscleNotes())) return;
  if (!(await settleExSets())) return;
  if (els.mphotoOverlay) els.mphotoOverlay.hidden = true;
  mphotoView.noteDate = '';
}

/** Note-only path: open the day sheet (sets + note). */
function openMuscleNote(rowId, date) {
  hideMusclePhotoPrompt();
  openMuscleDaySheet(rowId, date);
}

function musclePhotoRowLabel(rowId) {
  const view = muscleLayoutView();
  const rid = regionOfLeaf(rowId);
  return rid ? regionLabel(view, rid) : view.nodes.find((n) => n.id === rowId)?.name || '';
}

function hideMusclePhotoPrompt() {
  clearTimeout(mphotoPromptTimer);
  const el = document.getElementById('mphoto-prompt');
  if (el) el.hidden = true;
}

/** Non-blocking ask after a tick; fades by itself so quick ticking isn't interrupted. */
function showMusclePhotoPrompt(rowId, date) {
  const el = document.getElementById('mphoto-prompt');
  const text = document.getElementById('mphoto-prompt-text');
  if (!el || !text) return;
  mphotoTarget = { rowId, date };
  const day = date === toDateKey() ? '' : ` (${formatDateDisplay(date)})`;
  text.textContent = `เก็บรูปแผ่นน้ำหนักหรือโน้ต「${musclePhotoRowLabel(rowId)}」${day}ไว้ไหม?`;
  el.hidden = false;
  clearTimeout(mphotoPromptTimer);
  mphotoPromptTimer = setTimeout(hideMusclePhotoPrompt, 7000);
}

/** Must run inside a tap so iOS opens the camera / photo library. */
function pickMusclePhoto(rowId, date, source = 'camera') {
  if (mphotoUpBusy()) {
    // A background upload is still running — bring its progress back.
    if (mphotoUp.background) showMusclePhotoUploadSheet();
    return;
  }
  mphotoTarget = { rowId, date, source };
  hideMusclePhotoPrompt();
  const input = document.getElementById(source === 'album' ? 'mphoto-album-input' : 'mphoto-input');
  if (!input) return;
  input.value = '';
  input.click();
}

/**
 * Add-photo sheet: preview → upload (progress) → verified on the server.
 * phase: 'preparing' | 'preview' | 'uploading' | 'verifying' | 'done' | 'error'
 */
let mphotoUp = null;

function mphotoUpBusy() {
  return mphotoUp?.phase === 'uploading' || mphotoUp?.phase === 'verifying';
}

function showMusclePhotoUploadSheet() {
  if (!mphotoUp) return;
  mphotoUp.background = false;
  const overlay = document.getElementById('mphoto-up-overlay');
  if (overlay) overlay.hidden = false;
  paintMusclePhotoUpload();
}

function releaseMusclePhotoUpload() {
  if (mphotoUp?.url) URL.revokeObjectURL(mphotoUp.url);
  mphotoUp = null;
}

async function onMusclePhotoPicked(file) {
  const target = mphotoTarget;
  if (!file || !target) return;
  const overlay = document.getElementById('mphoto-up-overlay');
  if (!overlay) return;
  releaseMusclePhotoUpload();
  const job = { ...target, phase: 'preparing', blob: null, url: '', progress: 0, error: '', controller: null, photo: null };
  job.url = URL.createObjectURL(file);
  mphotoUp = job;
  overlay.hidden = false;
  paintMusclePhotoUpload();
  try {
    const blob = await compressPhoto(file);
    if (mphotoUp !== job) return;
    URL.revokeObjectURL(job.url);
    job.blob = blob;
    job.url = URL.createObjectURL(blob);
    job.phase = 'preview';
  } catch (err) {
    console.warn('muscle photo decode failed', err);
    if (mphotoUp !== job) return;
    URL.revokeObjectURL(job.url);
    job.url = '';
    job.phase = 'error';
    job.error = 'เปิดรูปนี้ไม่ได้ · ลองเลือกรูป JPG/PNG หรือถ่ายใหม่';
  }
  paintMusclePhotoUpload();
}

async function startMusclePhotoUpload() {
  const job = mphotoUp;
  if (!job?.blob || mphotoUpBusy()) return;
  if (!navigator.onLine) {
    job.phase = 'error';
    job.error = 'ยังไม่ได้ต่อเน็ต · ต่อเน็ตแล้วกด "ลองใหม่" (รูปยังอยู่ ไม่ต้องถ่ายใหม่)';
    paintMusclePhotoUpload();
    return;
  }
  const noteKey = mnoteKey(job.rowId, job.date);
  if (mnoteDirty(noteKey)) void saveMuscleNote(noteKey);
  job.controller = new AbortController();
  job.phase = 'uploading';
  job.progress = 0;
  job.error = '';
  paintMusclePhotoUpload();
  beginLocalMusclePhoto({ rowId: job.rowId, date: job.date, url: job.url });
  try {
    const { photo, verified } = await uploadMusclePhoto(job.blob, job, {
      signal: job.controller.signal,
      onProgress: (p) => {
        if (mphotoUp !== job) return;
        job.progress = p;
        syncMusclePhotoUploadProgress();
      },
      onStage: (stage) => {
        if (mphotoUp !== job || stage !== 'verify') return;
        job.phase = 'verifying';
        paintMusclePhotoUpload();
      },
    });
    if (mphotoUp !== job) return;
    job.photo = photo;
    job.verified = verified;
    job.phase = 'done';
  } catch (err) {
    if (mphotoUp !== job) return;
    if (err?.name === 'AbortError') {
      job.phase = 'preview';
    } else {
      console.warn('muscle photo upload failed', err);
      job.phase = 'error';
      job.error = err?.message === 'upload_not_listed'
        ? 'อัปโหลดแล้วแต่ระบบไม่พบรูปบนคลาวด์ · กด "ลองใหม่"'
        : 'อัปโหลดไม่สำเร็จ · ตรวจเน็ตแล้วกด "ลองใหม่" (รูปยังอยู่ ไม่ต้องถ่ายใหม่)';
    }
  } finally {
    if (mphotoUp === job) job.controller = null;
    endLocalMusclePhoto();
  }
  if (mphotoUp !== job) return;
  if (!job.background) {
    paintMusclePhotoUpload();
    return;
  }
  if (job.phase === 'done') {
    releaseMusclePhotoUpload();
    syncSetsEntryDateLock();
    setStatus(job.verified ? 'อัปโหลดรูปขึ้นคลาวด์แล้ว' : 'อัปโหลดรูปแล้ว', { forceToast: true, ms: 1800 });
    return;
  }
  // Failed in the background: reopen so the photo can be retried.
  showMusclePhotoUploadSheet();
}

function syncMusclePhotoUploadProgress() {
  const pct = Math.round((mphotoUp?.progress || 0) * 100);
  const bar = document.getElementById('mphoto-up-bar');
  const txt = document.getElementById('mphoto-up-pct');
  if (bar) bar.style.width = `${pct}%`;
  if (txt) txt.textContent = `${pct}%`;
}

function paintMusclePhotoUpload() {
  const body = document.getElementById('mphoto-up-body');
  const title = document.getElementById('mphoto-up-title');
  const closeBtn = document.getElementById('mphoto-up-close');
  const job = mphotoUp;
  if (!body || !job) return;
  const label = musclePhotoRowLabel(job.rowId);
  if (title) title.textContent = `เพิ่มรูป · ${label} · ${formatDateDisplay(job.date)}`;
  if (closeBtn) closeBtn.textContent = 'ปิด';
  const busy = mphotoUpBusy();
  const preview = job.url
    ? `<div class="mphoto-frame is-loaded${busy ? ' is-busy' : ''}"><img src="${escapeHtml(job.url)}" alt="พรีวิวรูป ${escapeHtml(label)}"></div>`
    : `<div class="mphoto-frame"><span class="mphoto-loading">${job.phase === 'preparing' ? 'กำลังเตรียมรูป…' : 'ไม่มีพรีวิว'}</span></div>`;
  const kb = job.blob ? `${Math.max(1, Math.round(job.blob.size / 1024))} KB` : '';
  const changeLabel = job.source === 'album' ? '🖼 เลือกรูปอื่น' : '📷 ถ่ายใหม่';
  let status = '';
  let actions = '';
  if (job.phase === 'preparing') {
    status = '<p class="mphoto-up-status" role="status">กำลังย่อรูปให้พร้อมอัปโหลด…</p>';
  } else if (job.phase === 'preview') {
    status = `<p class="mphoto-up-status">ตรวจรูปให้เห็นแผ่นน้ำหนักชัดก่อนอัปโหลด · ${escapeHtml(kb)}</p>`;
    actions = `<button type="button" class="btn btn-secondary" data-mphoto-up="change">${changeLabel}</button>
      <button type="button" class="btn btn-primary" data-mphoto-up="upload">⬆ อัปโหลด</button>`;
  } else if (busy) {
    const verifying = job.phase === 'verifying';
    const pct = verifying ? 100 : Math.round(job.progress * 100);
    status = `<div class="mphoto-up-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}">
        <div class="mphoto-up-track"><div class="mphoto-up-bar${verifying ? ' is-verify' : ''}" id="mphoto-up-bar" style="width:${pct}%"></div></div>
        <p class="mphoto-up-status" role="status">${verifying ? 'อัปโหลดแล้ว · กำลังตรวจว่ารูปอยู่บนคลาวด์…' : `กำลังอัปโหลด… <span id="mphoto-up-pct">${pct}%</span>`}</p>
      </div>`;
    actions = `${verifying ? '' : '<button type="button" class="btn btn-secondary" data-mphoto-up="cancel">ยกเลิกการอัปโหลด</button>'}
      <button type="button" class="btn btn-primary" data-mphoto-up="background">ทำต่อเบื้องหลัง</button>`;
  } else if (job.phase === 'done') {
    status = job.verified
      ? '<p class="mphoto-up-status is-ok" role="status">✓ บันทึกแล้ว · ซิงค์ขึ้นคลาวด์เรียบร้อย ดูได้ทุกเครื่อง</p>'
      : '<p class="mphoto-up-status is-ok" role="status">✓ อัปโหลดแล้ว · ยังตรวจซ้ำไม่ได้ (เน็ตหลุด) ระบบจะเช็กอีกครั้งเมื่อเปิดตาราง</p>';
    actions = `<button type="button" class="btn btn-secondary" data-mphoto-up="view">ดูรูปทั้งหมด</button>
      <button type="button" class="btn btn-primary" data-mphoto-up="close">เสร็จ</button>`;
  } else if (job.phase === 'error') {
    status = `<p class="mphoto-up-status is-err" role="alert">${escapeHtml(job.error)}</p>`;
    actions = job.blob
      ? `<button type="button" class="btn btn-secondary" data-mphoto-up="change">${changeLabel}</button>
        <button type="button" class="btn btn-primary" data-mphoto-up="upload">ลองใหม่</button>`
      : `<button type="button" class="btn btn-primary" data-mphoto-up="change">${changeLabel}</button>`;
  }
  let note = '';
  if (job.phase === 'preview' || job.phase === 'error' || job.phase === 'done') {
    note = muscleNoteHtml(job.rowId, job.date, 'mphoto-up');
  } else if (busy) {
    const text = savedMuscleNote(job.rowId, job.date);
    if (text) note = `<p class="mnote-static">📝 ${escapeHtml(text)}</p>`;
  }
  body.innerHTML = `${preview}${status}${note}${actions ? `<div class="mphoto-actions">${actions}</div>` : ''}`;
  syncMuscleNoteUi();
  syncSetsUi();
  syncSetsEntryDateLock();
}

async function closeMusclePhotoUpload({ keepNote = false } = {}) {
  const overlay = document.getElementById('mphoto-up-overlay');
  if (mphotoUpBusy()) {
    mphotoUp.background = true;
    if (overlay) overlay.hidden = true;
    setStatus('เพิ่มรูปแล้ว · กำลังอัปโหลดเบื้องหลัง', { forceToast: true, ms: 1600 });
    return;
  }
  if (!keepNote && !(await settleMuscleNotes())) return;
  if (overlay) overlay.hidden = true;
  releaseMusclePhotoUpload();
  syncSetsEntryDateLock();
}

function onMusclePhotoUploadClick(e) {
  const btn = e.target?.closest?.('[data-mphoto-up]');
  if (!btn || !mphotoUp) return;
  const act = btn.getAttribute('data-mphoto-up');
  if (act === 'upload') void startMusclePhotoUpload();
  else if (act === 'cancel') mphotoUp.controller?.abort();
  else if (act === 'change') pickMusclePhoto(mphotoUp.rowId, mphotoUp.date, mphotoUp.source);
  else if (act === 'close' || act === 'background') void closeMusclePhotoUpload();
  else if (act === 'view') {
    const { rowId, photo } = mphotoUp;
    void closeMusclePhotoUpload({ keepNote: true });
    openMusclePhotos(rowId);
    const i = musclePhotoEntries(rowId).findIndex((e) => e.photo?.storagePath === photo?.storagePath);
    if (i > 0) {
      mphotoView.index = i;
      void paintMusclePhotoViewer();
    }
  }
}

/**
 * Viewer entries for a row, newest first: every photo, plus days that only have a note
 * (and the day opened to write one). Each day's note shows with its photos.
 */
function musclePhotoEntries(rowId) {
  const photos = musclePhotosFor(rowId);
  const notes = normalizeMuscleTree(ensureCaloriePayload().muscleTree).cellNotes || {};
  const photoDays = new Set(photos.map((p) => p.date));
  const noteDays = new Set(Object.keys(notes)
    .filter((k) => notes[k].text && k.startsWith(`${rowId}|`))
    .map((k) => k.slice(rowId.length + 1)));
  if (mphotoView.noteDate) noteDays.add(mphotoView.noteDate);
  const entries = [
    ...photos.map((p) => ({ date: p.date, at: p.at || 0, photo: p })),
    ...[...noteDays].filter((d) => !photoDays.has(d)).map((date) => ({ date, at: 0, photo: null })),
  ];
  return entries.sort((a, b) => (b.date === a.date ? b.at - a.at : b.date < a.date ? -1 : 1));
}

function openMusclePhotos(rowId, date = '', { note = false } = {}) {
  if (!rowId || !els.mphotoOverlay) return;
  mphotoView.noteDate = note ? date : '';
  mphotoView.repaintOnBlur = false;
  mphotoView.rowId = rowId;
  mphotoView.index = date ? Math.max(0, musclePhotoEntries(rowId).findIndex((e) => e.date === date)) : 0;
  void paintMusclePhotoViewer();
  els.mphotoOverlay.hidden = false;
  void refreshMusclePhotos({ minAgeMs: 30000 });
}

/** Friendly Thai reason for muscle-photo load failures (no stack traces). */
function mphotoLoadFailMessage(err) {
  if (err?.code === 'cloud_auth' || err?.status === 401 || err?.status === 403) {
    return 'เซสชันคลาวด์หมดอายุ · รูปยังอยู่ในคลาวด์ ไม่ได้ถูกลบ · กด「เชื่อมคลาวด์อีกครั้ง」แล้วใส่รหัส';
  }
  if (err?.name === 'AbortError' || err?.code === 'network' || err?.name === 'TypeError') {
    return 'โหลดรูปไม่ได้ · ต่อเน็ตแล้วกด「ลองใหม่」';
  }
  if (err?.status) {
    return `โหลดรูปไม่ได้ · เซิร์ฟเวอร์ตอบ ${err.status} · กด「ลองใหม่」`;
  }
  if (err?.code === 'decode') {
    return 'โหลดรูปไม่ได้ · เปิดไฟล์รูปไม่สำเร็จ · กด「ลองใหม่」';
  }
  return 'โหลดรูปไม่ได้ · ต่อเน็ตแล้วกด「ลองใหม่」';
}

function showMphotoLoadError(msgEl, err) {
  if (!msgEl) return;
  if (err?.code === 'cloud_auth' || err?.status === 401 || err?.status === 403) markCloudAuthNeeded();
  const text = mphotoLoadFailMessage(err);
  const relinkHint = (err?.code === 'cloud_auth' || err?.status === 401 || err?.status === 403)
    ? '<p class="mphoto-loading-hint">หรือกด「เชื่อมคลาวด์อีกครั้ง」ด้านล่างแล้วใส่รหัส</p>'
    : '';
  msgEl.innerHTML = `<span class="mphoto-loading-text">${escapeHtml(text)}</span>${relinkHint}<button type="button" class="btn btn-secondary mphoto-retry" data-mphoto-retry>ลองใหม่</button>`;
  msgEl.closest('.mphoto-frame')?.classList.add('is-error');
}

async function paintMusclePhotoViewer() {
  const body = els.mphotoBody;
  if (!body) return;
  const { rowId } = mphotoView;
  const list = musclePhotoEntries(rowId);
  const label = musclePhotoRowLabel(rowId);
  if (els.mphotoTitle) els.mphotoTitle.textContent = `รูปและโน้ต · ${label}`;
  const takeBtn = `<button type="button" class="btn btn-primary mphoto-take" data-mphoto-take="${escapeHtml(rowId)}">📷 ถ่ายรูป</button>
    <button type="button" class="btn btn-secondary mphoto-take" data-mphoto-take="${escapeHtml(rowId)}" data-src="album">🖼 อัลบั้ม</button>`;
  if (!list.length) {
    body.innerHTML = `<p class="settings-hint">ยังไม่มีรูปหรือโน้ตของ${escapeHtml(label)} · ติ๊กช่องหลักในตารางแล้วกด "ถ่ายรูป" หรือ "โน้ต"</p>
      <div class="mphoto-actions">${takeBtn}<button type="button" class="btn btn-secondary mphoto-take" data-mnote-open="${escapeHtml(rowId)}">📝 โน้ตวันนี้</button></div>`;
    return;
  }
  mphotoView.index = Math.max(0, Math.min(mphotoView.index, list.length - 1));
  const idx = mphotoView.index;
  const entry = list[idx];
  const { photo } = entry;
  const sameDay = (e) => list.filter((q) => q.date === e.date).length > 1;
  const when = (e) => {
    const d = formatDateDisplay(e.date);
    if (!sameDay(e) || !e.at) return d;
    const t = new Date(e.at);
    return `${d} ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
  };
  const dates = list.map((e, i) => `<button type="button" class="mphoto-chip${i === idx ? ' is-on' : ''}" data-mphoto-go="${i}">${e.photo ? '' : '📝 '}${escapeHtml(when(e))}</button>`).join('');
  const frame = photo
    ? `<div class="mphoto-frame"><img id="mphoto-img" alt="${escapeHtml(`${label} ${entry.date}`)}"><span class="mphoto-loading">กำลังโหลดรูป…</span></div>`
    : '<div class="mphoto-noimg">ไม่มีรูปของวันนี้ · มีแต่โน้ต</div>';
  body.innerHTML = `
    <figure class="mphoto-figure">
      ${frame}
      <figcaption>${escapeHtml(when(entry))}${idx === 0 ? ' · ล่าสุด' : ''} · ${idx + 1}/${list.length}${photo?.local ? ' · กำลังอัปโหลด' : ''}</figcaption>
    </figure>
    <div class="mphoto-nav">
      <button type="button" class="btn btn-secondary" data-mphoto-step="-1"${idx === 0 ? ' disabled' : ''}>‹ ใหม่กว่า</button>
      <button type="button" class="btn btn-secondary" data-mphoto-step="1"${idx >= list.length - 1 ? ' disabled' : ''}>เก่ากว่า ›</button>
    </div>
    ${list.length > 1 ? `<div class="mphoto-chips">${dates}</div>` : ''}
    ${muscleNoteHtml(rowId, entry.date, 'mphoto')}
    <div class="mphoto-actions">${takeBtn}${photo && !photo.local ? `<button type="button" class="btn btn-secondary mphoto-del" data-mphoto-del="${escapeHtml(photo.storagePath)}">ลบรูปนี้</button>` : ''}</div>`;
  syncMuscleNoteUi();
  syncSetsUi();
  body.querySelector('.mphoto-chip.is-on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  if (!photo) return;
  try {
    const url = await musclePhotoUrl(photo.storagePath);
    const img = document.getElementById('mphoto-img');
    if (!img || mphotoView.rowId !== rowId || musclePhotoEntries(rowId)[mphotoView.index]?.photo?.storagePath !== photo.storagePath) return;
    img.onload = () => img.closest('.mphoto-frame')?.classList.add('is-loaded');
    img.onerror = () => {
      const msg = img.closest('.mphoto-frame')?.querySelector('.mphoto-loading');
      showMphotoLoadError(msg, Object.assign(new Error('image_decode'), { code: 'decode' }));
    };
    img.src = url;
  } catch (err) {
    const msg = body.querySelector('.mphoto-loading');
    showMphotoLoadError(msg, err);
  }
}

async function onMusclePhotoDelete(storagePath) {
  const ok = await showConfirm('ลบรูปนี้?\nลบแล้วกู้คืนไม่ได้', { okLabel: 'ลบ', danger: true });
  if (!ok) return;
  try {
    await deleteMusclePhoto(storagePath);
    setStatus('ลบรูปแล้ว', { forceToast: true, ms: 1400 });
  } catch (err) {
    console.warn('muscle photo delete failed', err);
    setStatus('ลบรูปไม่สำเร็จ · ต่อเน็ตแล้วลองใหม่', { forceToast: true, ms: 2800 });
  }
  void paintMusclePhotoViewer();
}

function onSetsUiClick(e) {
  const t = e.target;
  const dayMove = t?.closest?.('[data-day-move]');
  if (dayMove && els.muscleSetsBody?.contains(dayMove) && setsSheetCtx?.list) {
    const name = dayMove.getAttribute('data-day-move') || '';
    if (name) {
      openMuscleDaySheet(moveSetsRowKey(name), setsSheetCtx.date, { label: name });
    }
    return true;
  }
  const box = t?.closest?.('.sets-block[data-sets-key]');
  const sheetHit = t?.closest?.('[data-sets-skip],[data-sets-done],[data-sets-photo]');
  if (sheetHit && !box) {
    if (t.closest('[data-sets-skip]')) {
      void closeMuscleSetsSheet({ discard: true });
      return true;
    }
    if (t.closest('[data-sets-done]')) {
      void (async () => {
        if (setsSheetCtx?.list) {
          await closeMuscleSetsSheet({ discard: true });
          return;
        }
        if (setsSheetCtx) {
          const key = setsKey(setsSheetCtx.rowKey, setsSheetCtx.date);
          if (setsDirty(key)) await saveExSets(key);
          const nkey = mnoteKey(setsSheetCtx.rowKey, setsSheetCtx.date);
          if (mnoteDirty(nkey)) await saveMuscleNote(nkey);
        }
        await closeMuscleSetsSheet({ discard: false });
      })();
      return true;
    }
    const photoBtn = t.closest('[data-sets-photo]');
    if (photoBtn && setsSheetCtx && !String(setsSheetCtx.rowKey).startsWith('m:')) {
      pickMusclePhoto(setsSheetCtx.rowKey, setsSheetCtx.date, photoBtn.getAttribute('data-sets-photo') || 'camera');
      return true;
    }
  }
  if (!box) return false;
  const key = box.dataset.setsKey;
  const [rowKey, date] = key.split('|');
  const draft = ensureSetsDraft(rowKey, date);

  if (t.closest('[data-sets-save]')) {
    void saveExSets(key, { force: true });
    return true;
  }
  if (t.closest('[data-sets-add]') || t.closest('[data-sets-dup]')) {
    if (draft.length >= SETS_MAX_SETS) {
      setStatus('สูงสุด 12 เซ็ต', { forceToast: true, ms: 2000 });
      return true;
    }
    const last = draft[draft.length - 1] || { count: 1, reps: 10, kg: 20, sec: null, bw: false };
    draft.push({ count: 1, reps: last.reps, kg: last.kg, sec: last.sec, bw: last.bw });
    setsDrafts.set(key, draft);
    markSetsEdited(key);
    setsSaveState.delete(key);
    paintSetsEditorInPlace(key);
    return true;
  }
  if (t.closest('[data-sets-del-cancel]')) {
    setsDelConfirm = null;
    paintSetsEditorInPlace(key);
    return true;
  }
  if (t.closest('[data-sets-del-ok]')) {
    const row = t.closest('[data-sets-i]');
    const i = Number(row?.dataset.setsI);
    if (Number.isInteger(i) && i >= 0) void deleteSetAt(key, i);
    return true;
  }
  if (t.closest('[data-sets-del]')) {
    const row = t.closest('[data-sets-i]');
    const i = Number(row?.dataset.setsI);
    if (Number.isInteger(i) && i >= 0) {
      setsDelConfirm = { key, i };
      paintSetsEditorInPlace(key);
    }
    return true;
  }
  const step = t.closest('[data-sets-step]');
  if (step) {
    const row = t.closest('[data-sets-i]');
    const i = Number(row?.dataset.setsI);
    const dir = Number(step.dataset.setsDir) || 0;
    const field = step.dataset.setsStep;
    if (Number.isInteger(i) && field) onSetsStep(rowKey, date, i, field, dir);
    return true;
  }
  if (t.closest('[data-sets-bw]')) {
    const row = t.closest('[data-sets-i]') || box.querySelector('[data-sets-i]');
    const i = Number(row?.dataset.setsI) || 0;
    if (draft[i]) {
      draft[i].bw = true;
      draft[i].kg = null;
      setsDrafts.set(key, draft);
      markSetsEdited(key);
      setsSaveState.delete(key);
      paintSetsEditorInPlace(key);
    }
    return true;
  }
  if (t.closest('[data-sets-pref-last]')) {
    const last = lastSetSpec(ensureCaloriePayload().muscleTree, rowKey);
    if (last) {
      setsDrafts.set(key, expandSetList(parseSetSpec(last)));
      markSetsEdited(key);
      setsSaveState.delete(key);
      setsDelConfirm = null;
      paintSetsEditorInPlace(key);
    }
    return true;
  }
  if (t.closest('[data-sets-from-note]')) {
    const parsed = parseSetsFromNoteText(savedMuscleNote(rowKey, date) || mnoteDrafts.get(mnoteKey(rowKey, date)) || '');
    if (parsed) {
      setsDrafts.set(key, expandSetList(parsed));
      markSetsEdited(key);
      setsSaveState.delete(key);
      setsDelConfirm = null;
      paintSetsEditorInPlace(key);
    }
    return true;
  }
  return false;
}

function onSetsUiInput(e) {
  const input = e.target?.closest?.('[data-sets-field]');
  const box = input?.closest?.('.sets-block[data-sets-key]');
  if (!input || !box) return false;
  const key = box.dataset.setsKey;
  const [rowKey, date] = key.split('|');
  const draft = ensureSetsDraft(rowKey, date);
  const row = input.closest('[data-sets-i]');
  const i = Number(row?.dataset.setsI);
  if (!Number.isInteger(i) || !draft[i]) return true;
  const field = input.dataset.setsField;
  if (field === 'reps') {
    draft[i].reps = Math.max(0, Math.min(SETS_REPS_MAX, Math.round(Number(input.value)) || 0));
  } else if (field === 'kg') {
    const raw = String(input.value || '').trim();
    if (!raw) {
      draft[i].bw = true;
      draft[i].kg = null;
    } else {
      const kg = Math.max(0, Math.min(SETS_KG_MAX, Math.round(Number(raw) * 2) / 2 || 0));
      if (kg === 0) {
        draft[i].bw = true;
        draft[i].kg = null;
      } else {
        draft[i].bw = false;
        draft[i].kg = kg;
      }
    }
  }
  setsDrafts.set(key, draft);
  markSetsEdited(key);
  setsSaveState.delete(key);
  syncSetsUi();
  return true;
}

function onMusclePhotoClick(e) {
  if (onSetsUiClick(e)) return;
  const t = e.target;
  const retry = t?.closest?.('[data-mphoto-retry]');
  if (retry) {
    void paintMusclePhotoViewer();
    return;
  }
  const save = t?.closest?.('[data-mnote-save]');
  if (save) {
    const key = save.closest('.mnote')?.dataset.mnoteKey;
    if (key) {
      void saveMuscleNote(key).then(() => {
        if (!mphotoView.repaintOnBlur || dirtyMuscleNoteKeys().length || els.mphotoOverlay?.hidden) return;
        mphotoView.repaintOnBlur = false;
        void paintMusclePhotoViewer();
      });
    }
    return;
  }
  const noteOpen = t?.closest?.('[data-mnote-open]');
  if (noteOpen) {
    openMuscleNote(noteOpen.getAttribute('data-mnote-open'), toDateKey());
    return;
  }
  const take = t?.closest?.('[data-mphoto-take]');
  if (take) {
    pickMusclePhoto(take.getAttribute('data-mphoto-take'), toDateKey(), take.getAttribute('data-src') || 'camera');
    return;
  }
  const open = t?.closest?.('[data-mphoto-open]');
  if (open) {
    openMusclePhotos(open.getAttribute('data-mphoto-open'), open.getAttribute('data-mphoto-date') || '');
    return;
  }
  const step = t?.closest?.('[data-mphoto-step]');
  if (step) {
    mphotoView.index += Number(step.getAttribute('data-mphoto-step')) || 0;
    void paintMusclePhotoViewer();
    return;
  }
  const go = t?.closest?.('[data-mphoto-go]');
  if (go) {
    mphotoView.index = Number(go.getAttribute('data-mphoto-go')) || 0;
    void paintMusclePhotoViewer();
    return;
  }
  const del = t?.closest?.('[data-mphoto-del]');
  if (del && !del.disabled) {
    del.disabled = true;
    void onMusclePhotoDelete(del.getAttribute('data-mphoto-del')).finally(() => { del.disabled = false; });
  }
}

function onMusclePhotosChanged() {
  if (els.muscleScroll?.offsetParent) paintMuscleSheet();
  if (els.muscleRegionOverlay && !els.muscleRegionOverlay.hidden) paintMuscleRegionSheet();
  if (els.mphotoOverlay && !els.mphotoOverlay.hidden) repaintMusclePhotoViewer();
  repaintSetsPhotoRow();
}

/** Repainting replaces the note box, which would drop the keyboard mid-typing; wait until it's left. */
function repaintMusclePhotoViewer() {
  if (document.activeElement?.id === 'mphoto-note') {
    mphotoView.repaintOnBlur = true;
    return;
  }
  mphotoView.repaintOnBlur = false;
  void paintMusclePhotoViewer();
}

function onMuscleScrollClick(e) {
  const photoRow = e.target?.closest?.('[data-photo-row]');
  if (photoRow && els.muscleScroll?.contains(photoRow)) {
    e.preventDefault();
    const rowId = photoRow.dataset.photoRow;
    const date = photoRow.dataset.photoDate || '';
    if (!date) {
      openMusclePhotos(rowId);
    } else if (musclePhotosFor(rowId).some((p) => p.date === date)) {
      openMusclePhotos(rowId, date);
    } else {
      openMuscleDaySheet(rowId, date);
    }
    return;
  }
  const mark = e.target?.closest?.('[data-mark-node]');
  if (mark && els.muscleScroll?.contains(mark)) {
    e.preventDefault();
    void onMuscleMarkTap(mark.dataset.markNode, mark.dataset.date);
    return;
  }
  const daySum = e.target?.closest?.('[data-day-sum]');
  if (daySum && els.muscleScroll?.contains(daySum)) {
    const dk = daySum.dataset.date;
    if (dk) openMuscleDayMovesSheet(dk);
    return;
  }
  const hit = e.target?.closest?.('[data-mv-group]');
  if (hit && els.muscleScroll?.contains(hit)) {
    const dk = hit.dataset.date;
    const gid = hit.dataset.mvGroup;
    const view = muscleLayoutView();
    const d = muscleDaySummary(view, dk);
    const names = new Set(view.nodes
      .filter((n) => n.parentId === gid)
      .map((n) => (regionOfLeaf(n.id) ? regionLabel(view, regionOfLeaf(n.id)) : n.name)));
    const list = [
      ...d.main.filter((n) => names.has(n)),
      ...d.secondary.filter((n) => names.has(n)).map((n) => `${n} (รอง)`),
    ].join(', ');
    setStatus(`${groupLabel(view, gid)} ${formatDateDisplay(dk)}: ${list || '–'}`, { forceToast: true, ms: 4000 });
    return;
  }
  const region = e.target?.closest?.('[data-muscle-region]');
  if (region && els.muscleScroll?.contains(region)) {
    e.preventDefault();
    muscleSelectedId = region.dataset.nodeId;
    openMuscleRegion(region.dataset.muscleRegion);
    return;
  }
  const nameBtn = e.target?.closest?.('.mt-name-btn[data-node-id]');
  if (nameBtn && els.muscleScroll?.contains(nameBtn)) {
    e.preventDefault();
    const id = nameBtn.dataset.nodeId;
    // Group name tap → expand / collapse. Rename/delete only in Settings.
    if (nameBtn.dataset.groupToggle === '1') {
      const byKey = e.detail === 0;
      muscleSelectedId = id;
      onMuscleToggleGroup(id);
      if (byKey) {
        const next = els.muscleScroll?.querySelector?.(`.mt-name-btn[data-node-id="${CSS.escape(id)}"]`);
        try { next?.focus({ preventScroll: true }); } catch { /* ignore */ }
      }
      return;
    }
    muscleSelectedId = id;
    paintMuscleSheet();
    // User-added muscle row: the name opens its edit sheet (name + sample moves), like ท่าไกด์ on fixed rows.
    if (isCustomMuscleId(id)) void editCustomMuscle(id);
  }
}

/** Manage-sheet rename for any row: fixed group / fixed muscle keep a standard name to fall back to. */
async function onMuscleManageRename(id) {
  if (isCustomMuscleId(id)) {
    await editCustomMuscle(id);
    return;
  }
  if (!requireSyncReady()) return;
  const tree0 = muscleLayoutForEdit();
  if (!tree0) return;
  const row = manageRows(tree0).find((r) => r.id === id);
  if (!row) return;
  const fixedGroup = BEGINNER_GROUPS.find((g) => g.id === id);
  const rid = regionOfLeaf(id);
  const where = row.fixed ? `ว่าง = ${row.stdName}` : (row.parentId
    ? `อยู่ใน「${manageRows(tree0).find((r) => r.id === row.parentId)?.name || ''}」`
    : '');
  let draft = row.name;
  while (true) {
    const input = await askMuscleName({
      title: 'แก้ชื่อ',
      where,
      value: draft,
      placeholder: row.depth ? 'ชื่อแถว' : 'ชื่อกลุ่ม',
    });
    if (input == null) return;
    noteCommaToast(input);
    // Re-read after await so a mid-sheet snapshot is not wiped by stamp diffs.
    const cur = muscleLayoutForEdit();
    if (!cur) return;
    let tree;
    let leaves;
    if (fixedGroup) {
      tree = setGroupName(cur, id, input.trim());
      if (groupLabel(tree, id) === groupLabel(cur, id)) return;
      leaves = new Set([
        ...fixedGroup.regions.map((r) => regionLeafId(r)),
        ...tree.nodes.filter((n) => n.parentId === id).map((n) => n.id),
      ]);
    } else if (rid) {
      tree = setRegionName(cur, rid, input.trim());
      if (regionLabel(tree, rid) === regionLabel(cur, rid)) return;
      leaves = new Set([id]);
    } else {
      const res = renameMuscleNode(cur, id, input);
      if (res.dup) {
        draft = input;
        setStatus('มีท่านี้แล้ว', { forceToast: true, ms: 1600 });
        continue;
      }
      if (!res.changed) return;
      tree = res.tree;
      leaves = new Set([id, ...tree.nodes.filter((n) => n.parentId === id).map((n) => n.id)]);
    }
    const touch = [...new Set(Object.keys(tree.cells).filter((k) => leaves.has(k.split('|')[0])).map((k) => k.split('|')[1]))];
    persistMuscleTree(tree, { touchDates: touch, status: fixedGroup ? 'เปลี่ยนชื่อกลุ่มแล้ว' : 'เปลี่ยนชื่อแล้ว' });
    paintMuscleSheet();
    paintMuscleSettingsList();
    return;
  }
}

/** Bring back every deleted fixed row / fixed group (their cells were kept). */
function onMuscleRestoreDeleted() {
  if (!requireSyncReady()) return;
  const tree0 = muscleLayoutForEdit();
  if (!tree0) return;
  const ids = manageRows(tree0).filter((r) => r.ownHidden).map((r) => r.id);
  if (!ids.length) return;
  let tree = tree0;
  ids.forEach((id) => { tree = setRowHidden(tree, id, false); });
  persistMuscleTree(tree, { touchDates: [], status: `คืน ${ids.length} แถว` });
  paintMuscleSheet();
  paintMuscleSettingsList();
}

/**
 * Delete any row. A group must be empty first. Fixed rows / fixed groups can't leave the
 * model, so they're dropped from the table via the hidden flag (cells kept, "คืนแถวที่ลบ").
 */
async function onMuscleDeleteNode(nodeId) {
  if (!requireSyncReady()) return;
  const tree0 = muscleLayoutForEdit();
  if (!tree0) return;
  const row = manageRows(tree0).find((r) => r.id === nodeId);
  if (!row) return;
  const liveKids = (tree) => manageRows(tree).filter((r) => r.parentId === nodeId && !r.hidden);
  const kids = liveKids(tree0);
  if (!row.depth && kids.length) {
    setStatus(`ลบ「${row.name}」ไม่ได้ · ย้ายหรือลบ ${kids.length} รายการในกลุ่มออกก่อน`, { forceToast: true, ms: 2600 });
    return;
  }
  const detail = row.fixed ? 'ค่าที่บันทึกไว้ยังเก็บไว้ · กดคืนได้ท้ายรายการ' : 'ค่าที่บันทึกไว้ในแถวนี้จะหาย';
  const ok = await showConfirm(`ลบ「${row.name}」?\n${detail}`, {
    okLabel: 'ลบ',
    danger: true,
  });
  if (!ok) return;
  // Re-read after the dialog: a sync may have landed meanwhile, and saving the old copy would erase it.
  const fresh = muscleLayoutForEdit();
  if (!fresh) return;
  if (!row.depth && liveKids(fresh).length) {
    setStatus(`ลบ「${row.name}」ไม่ได้ · มีรายการในกลุ่มแล้ว`, { forceToast: true, ms: 2200 });
    paintMuscleSettingsList();
    return;
  }
  if (row.fixed) {
    if (muscleSelectedId === nodeId) muscleSelectedId = null;
    muscleManageOpen.delete(nodeId);
    persistMuscleTree(setRowHidden(fresh, nodeId, true), { touchDates: [], status: '' });
    setStatus(`ลบ ${row.name}`, {
      undo: () => {
        const cur = muscleLayoutForEdit();
        if (!cur) return;
        persistMuscleTree(setRowHidden(cur, nodeId, false), { status: 'คืนแถวแล้ว' });
        paintMuscleSheet();
        paintMuscleSettingsList();
      },
    });
    paintMuscleSheet();
    paintMuscleSettingsList();
    return;
  }
  const removedNode = fresh.nodes.find((n) => n.id === nodeId);
  const savedCells = {};
  Object.keys(fresh.cells || {}).forEach((k) => {
    if (k.split('|')[0] === nodeId) savedCells[k] = fresh.cells[k];
  });
  const node = { name: row.name };
  const { tree, changed, touchDates } = removeMuscleNode(fresh, nodeId);
  if (!changed || !removedNode) return;
  if (muscleSelectedId === nodeId || !tree.nodes.some((n) => n.id === muscleSelectedId)) muscleSelectedId = null;
  muscleManageOpen.delete(nodeId);
  persistMuscleTree(tree, { touchDates: touchDates || [], status: '' });
  setStatus(`ลบ ${node.name}`, {
    undo: () => {
      const cur = muscleLayoutForEdit();
      if (!cur) return;
      if (cur.nodes.some((n) => n.id === nodeId)) {
        paintMuscleSheet();
        paintMuscleSettingsList();
        return;
      }
      const next = normalizeMuscleTree({
        ...cur,
        nodes: [...cur.nodes, removedNode],
        cells: { ...cur.cells, ...savedCells },
      });
      persistMuscleTree(next, {
        touchDates: Object.keys(savedCells).map((k) => k.split('|')[1]),
        status: 'คืนแถวแล้ว',
      });
      paintMuscleSheet();
      paintMuscleSettingsList();
    },
  });
  paintMuscleSheet();
  paintMuscleSettingsList();
}

function paintMuscleSettingsList() {
  const list = els.muscleSettingsList;
  if (!list) return;
  if (muscleDrag) endMuscleDrag();
  let tree;
  let rows;
  try {
    tree = muscleLayoutView();
    rows = manageRows(tree);
  } catch {
    list.innerHTML = '<p class="settings-hint">ยังไม่มีข้อมูล</p>';
    return;
  }
  if (!rows.length) {
    list.innerHTML = '<p class="settings-hint">ยังไม่มี — กด + กลุ่มกล้าม หรือ + ท่าคาร์ดิโอ</p>';
    return;
  }
  const KIND = { group: 'กลุ่ม', muscle: 'กล้าม', cardioGroup: 'คาร์ดิโอ', cardioMove: 'ท่า' };
  const byId = new Map(rows.map((r) => [r.id, r]));
  const groups = rows.filter((r) => !r.depth && r.canAddChild && !r.hidden);
  const childCount = new Map();
  rows.forEach((r) => {
    if (r.parentId && !r.hidden) childCount.set(r.parentId, (childCount.get(r.parentId) || 0) + 1);
  });
  const movable = (r) => r.depth > 0;
  const groupOptions = (r) => {
    const targets = groups.filter((g) => g.id !== r.parentId && canReparentMuscleNode(tree, r.id, g.id));
    if (!targets.length) return [];
    return ['<option value="" selected>ย้าย</option>', ...targets.map((g) => `<option value="${escapeHtml(g.id)}">ไป ${escapeHtml(g.name)}</option>`)];
  };
  const deletedCount = rows.filter((r) => r.ownHidden).length;
  const restore = deletedCount
    ? `<button type="button" class="btn btn-secondary muscle-settings-restore" data-muscle-restore>คืนแถวที่ลบ (${deletedCount})</button>`
    : '';
  list.innerHTML = rows
    .filter((r) => !r.hidden && (!r.depth || muscleManageOpen.has(r.parentId)))
    .map((r) => {
      const id = escapeHtml(r.id);
      const name = escapeHtml(r.name);
      const open = !r.depth && muscleManageOpen.has(r.id);
      const cls = [
        'muscle-settings-row',
        r.depth ? 'is-child' : 'is-parent',
        r.fixed ? 'is-fixed' : '',
        open ? 'is-open' : '',
        r.id === muscleSelectedId ? 'is-selected' : '',
      ].filter(Boolean).join(' ');
      const custom = isCustomMuscleId(r.id);
      const exCount = custom ? sampleCount(tree.nodes.find((n) => n.id === r.id)?.ex) : 0;
      const exChip = exCount ? `<span class="muscle-settings-ex">${exCount} ท่า</span>` : '';
      const chev = r.depth ? '' : `<span class="muscle-settings-chev" aria-hidden="true">${open ? '▾' : '▸'}</span>`;
      const count = !r.depth && childCount.get(r.id) ? `<span class="muscle-settings-count">${childCount.get(r.id)}</span>` : '';
      const add = r.canAddChild
        ? `<button type="button" class="btn btn-secondary muscle-settings-add" data-muscle-add-in="${id}" title="${r.kind === 'cardioGroup' ? 'เพิ่มท่าคาร์ดิโอในกลุ่มนี้' : 'เพิ่มกล้ามในกลุ่มนี้'}" aria-label="เพิ่มใน ${name}">+</button>`
        : '';
      const opts = movable(r) ? groupOptions(r) : [];
      const move = opts.length > 1
        ? `<select class="muscle-settings-move" data-muscle-reparent="${id}" aria-label="ย้าย ${name} ไปกลุ่มอื่น" title="ย้ายไปกลุ่มอื่น">${opts.join('')}</select>`
        : '';
      const blocked = !r.depth && childCount.get(r.id) > 0;
      const del = `<button type="button" class="btn btn-secondary muscle-settings-del${blocked ? ' is-blocked' : ''}" data-muscle-del="${id}" title="${blocked ? 'ย้ายหรือลบรายการในกลุ่มออกก่อน' : 'ลบ'}">ลบ</button>`;
      const grip = r.movable === false
        ? '<span class="muscle-settings-grip" aria-hidden="true"></span>'
        : `<button type="button" class="muscle-settings-grip" data-drag-handle="${id}" aria-label="ลากเพื่อย้าย" title="ลากเพื่อย้าย">⋮⋮</button>`;
      return `<div class="${cls}" data-node-id="${id}" data-parent-id="${escapeHtml(r.parentId || '')}" data-kind="${escapeHtml(r.kind)}">
        ${grip}
        <button type="button" class="muscle-settings-pick" data-muscle-pick="${id}"${r.depth ? '' : ` aria-expanded="${open}"`} title="${r.depth ? 'เลือก' : 'เลือก · เปิด/ปิดกลุ่ม'}">
          ${chev}<span class="muscle-settings-kind">${KIND[r.kind] || ''}</span>
          <span class="muscle-settings-name">${name}</span>${count}${exChip}
        </button>
        ${add}
        <button type="button" class="btn btn-secondary muscle-settings-rename${custom ? ' is-edit' : ''}" data-muscle-rename="${id}" title="${custom ? 'แก้ชื่อ · ท่าตัวอย่าง' : 'แก้ชื่อ'}">${custom ? 'แก้ไข' : 'แก้ชื่อ'}</button>
        ${del}
        ${move}
      </div>`;
    })
    .join('') + restore;
}

/** Manage-list row tap: select (synced with the table); group rows also open/close in the sheet. */
function onMuscleManagePick(id) {
  const row = manageRows(muscleLayoutView()).find((r) => r.id === id);
  if (!row) return;
  if (!row.depth) {
    if (muscleManageOpen.has(id)) muscleManageOpen.delete(id);
    else muscleManageOpen.add(id);
  } else if (row.parentId) {
    muscleManageOpen.add(row.parentId);
  }
  muscleSelectedId = id;
  paintMuscleSettingsList();
  paintMuscleSheet();
}

function onMuscleReparent(nodeId, parentId) {
  return onMusclePlaceRow(nodeId, parentId, null);
}

/** Put a row into `parentId` before `beforeId` (null = end); `parentId` null reorders a root. Shared by drag-drop and the move select. */
async function onMusclePlaceRow(nodeId, parentId, beforeId) {
  if (!requireSyncReady()) return;
  const before = muscleLayoutForEdit();
  if (!before) {
    paintMuscleSettingsList();
    return;
  }
  const rows = manageRows(before);
  const label = (id) => rows.find((r) => r.id === id)?.name || before.nodes.find((n) => n.id === id)?.name || '';
  const fromId = before.nodes.find((n) => n.id === nodeId)?.parentId || '';
  let { tree, changed } = placeMuscleRow(before, nodeId, parentId || null, beforeId || null);
  if (!changed) {
    paintMuscleSettingsList();
    return;
  }
  const from = fromId && fromId !== parentId ? tree.nodes.find((n) => n.id === fromId) : null;
  // An emptied group would turn into a loggable move of its own.
  if (from && !BEGINNER_GROUPS.some((g) => g.id === from.id) && !isCustomGroupId(from.id) && !tree.nodes.some((n) => n.parentId === from.id)) {
    const drop = await showConfirm(`「${from.name}」ไม่มีท่าเหลือแล้ว\nลบกลุ่มนี้ด้วยไหม?`, {
      okLabel: 'ลบกลุ่ม',
      cancelLabel: 'ยกเลิกการย้าย',
      danger: true,
    });
    if (!drop) {
      paintMuscleSettingsList();
      return;
    }
    const fresh = muscleLayoutForEdit();
    if (!fresh) return;
    ({ tree, changed } = placeMuscleRow(fresh, nodeId, parentId || null, beforeId || null));
    if (!changed) {
      paintMuscleSettingsList();
      return;
    }
    ({ tree } = removeMuscleNode(tree, from.id));
    unfoldMuscleGroup(from.id);
    muscleManageOpen.delete(from.id);
  }
  const moved = new Set([nodeId]);
  if (!fromId) before.nodes.forEach((n) => { if (n.parentId === nodeId) moved.add(n.id); });
  const touchDates = [...new Set(Object.keys(before.cells)
    .filter((k) => moved.has(k.split('|')[0]))
    .map((k) => k.split('|')[1]))];
  let where;
  if (parentId) where = label(parentId);
  else where = beforeId ? `ก่อน ${label(beforeId)}` : 'ท้ายสุด';
  muscleSelectedId = nodeId;
  if (parentId) {
    muscleManageOpen.add(parentId);
    unfoldMuscleGroup(parentId);
  }
  persistMuscleTree(tree, { touchDates, status: `ย้าย ${label(nodeId)} ไป ${where}` });
  paintMuscleSheet();
  paintMuscleSettingsList();
}

/** Nearest ancestor (or the list itself) with vertical overflow scrolling; never the page behind the sheet. */
function muscleScrollParent(el) {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    const oy = getComputedStyle(n).overflowY;
    if (oy === 'auto' || oy === 'scroll') return n;
  }
  return null;
}

function onMuscleDragStart(e) {
  const handle = e.target?.closest?.('[data-drag-handle]');
  if (!handle || muscleDrag || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
  const list = els.muscleSettingsList;
  const row = handle.closest('.muscle-settings-row');
  if (!list || !row || !list.contains(row)) return;
  e.preventDefault();
  let rows;
  let tree;
  try {
    tree = muscleLayoutView();
    rows = manageRows(tree);
  } catch {
    return;
  }
  const src = rows.find((r) => r.id === row.dataset.nodeId);
  if (!src) return;
  const isGroup = !src.depth;
  const scroller = muscleScrollParent(list);
  if (isGroup) {
    // Groups reorder among roots only: fold children away and keep the grabbed row under the finger.
    const top0 = row.getBoundingClientRect().top;
    list.classList.add('is-dragging-group');
    if (scroller) scroller.scrollTop += row.getBoundingClientRect().top - top0;
  }
  const indicator = document.createElement('div');
  indicator.className = 'muscle-drop-line';
  indicator.hidden = true;
  list.appendChild(indicator);
  const listRect = list.getBoundingClientRect();
  const rowRect = row.getBoundingClientRect();
  const rowTop = rowRect.top - listRect.top + list.scrollTop;
  muscleDrag = {
    id: src.id,
    src,
    isGroup,
    tree,
    rows,
    allowed: new Map(),
    pointerId: e.pointerId,
    handle,
    row,
    list,
    scroller,
    indicator,
    startY: e.clientY,
    startScroll: scroller?.scrollTop || 0,
    minDy: -rowTop,
    maxDy: Math.max(0, list.scrollHeight - rowTop - rowRect.height),
    x: e.clientX,
    y: e.clientY,
    moved: false,
    target: null,
    intoRow: null,
    raf: 0,
  };
  try { handle.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  handle.addEventListener('pointermove', onMuscleDragMove);
  handle.addEventListener('pointerup', onMuscleDragUp);
  handle.addEventListener('pointercancel', onMuscleDragCancel);
  handle.addEventListener('lostpointercapture', onMuscleDragCancel);
  window.addEventListener('keydown', onMuscleDragKey, true);
  document.addEventListener('selectstart', preventMuscleDragSelect, true);
  document.body.classList.add('muscle-dragging');
  row.classList.add('is-dragging');
  muscleDrag.raf = requestAnimationFrame(muscleDragTick);
}

function preventMuscleDragSelect(e) {
  e.preventDefault();
}

function onMuscleDragMove(e) {
  const d = muscleDrag;
  if (!d || e.pointerId !== d.pointerId) return;
  e.preventDefault();
  d.x = e.clientX;
  d.y = e.clientY;
  if (!d.moved && Math.abs(d.y - d.startY) > 4) d.moved = true;
  updateMuscleDrag();
}

function onMuscleDragKey(e) {
  if (!muscleDrag || e.key !== 'Escape') return;
  e.preventDefault();
  e.stopImmediatePropagation();
  endMuscleDrag();
}

function onMuscleDragCancel(e) {
  if (!muscleDrag || (e.pointerId != null && e.pointerId !== muscleDrag.pointerId)) return;
  endMuscleDrag();
}

function onMuscleDragUp(e) {
  const d = muscleDrag;
  if (!d || e.pointerId !== d.pointerId) return;
  e.preventDefault();
  d.x = e.clientX;
  d.y = e.clientY;
  if (d.moved) updateMuscleDrag();
  const target = d.moved ? d.target : null;
  endMuscleDrag();
  if (target) void onMusclePlaceRow(d.id, target.parentId, target.beforeId);
}

/** Auto-scroll near the scroller's top/bottom edge while the finger rests there. */
function muscleDragTick() {
  const d = muscleDrag;
  if (!d) return;
  if (d.moved && d.scroller) {
    const sc = d.scroller;
    const { top, bottom } = sc.getBoundingClientRect();
    const edge = Math.min(44, (bottom - top) / 4);
    let step = 0;
    if (d.y < top + edge) step = -Math.ceil(((top + edge - d.y) / edge) * 12);
    else if (d.y > bottom - edge) step = Math.ceil(((d.y - (bottom - edge)) / edge) * 12);
    if (step) {
      const prev = sc.scrollTop;
      sc.scrollTop = prev + step;
      if (sc.scrollTop !== prev) updateMuscleDrag();
    }
  }
  d.raf = requestAnimationFrame(muscleDragTick);
}

/** Move the lifted row with the finger and work out where it would land. */
function updateMuscleDrag() {
  const d = muscleDrag;
  if (!d) return;
  const dy = Math.min(d.maxDy, Math.max(d.minDy, d.y - d.startY + ((d.scroller?.scrollTop || 0) - d.startScroll)));
  d.row.style.transform = `translateY(${dy}px)`;
  const target = d.moved ? muscleDropTarget(d) : null;
  d.target = target;
  if (d.intoRow && d.intoRow !== target?.intoRow) d.intoRow.classList.remove('is-drop-into');
  d.intoRow = target?.intoRow || null;
  d.intoRow?.classList.add('is-drop-into');
  const line = d.indicator;
  if (!target?.lineRow) {
    line.hidden = true;
    return;
  }
  const listRect = d.list.getBoundingClientRect();
  const r = target.lineRow.getBoundingClientRect();
  const pick = target.lineRow.querySelector('.muscle-settings-pick') || target.lineRow;
  const y = (target.after ? r.bottom : r.top) - listRect.top + d.list.scrollTop;
  line.style.top = `${Math.round(y - 1.5)}px`;
  line.style.left = `${Math.round(pick.getBoundingClientRect().left - listRect.left + d.list.scrollLeft)}px`;
  line.hidden = false;
}

/** `{ parentId, beforeId, lineRow?, after?, intoRow? }` for the row under the pointer, or null when the drop isn't allowed. */
function muscleDropTarget(d) {
  const over = document.elementsFromPoint(d.x, d.y)
    .map((el) => el.closest?.('.muscle-settings-row'))
    .find((el) => el && el !== d.row && d.list.contains(el));
  if (!over) return null;
  const hit = d.rows.find((r) => r.id === over.dataset.nodeId);
  if (!hit) return null;
  const rect = over.getBoundingClientRect();
  const after = d.y > rect.top + rect.height / 2;
  const nextOf = (peers, id) => {
    const i = peers.findIndex((r) => r.id === id);
    return peers.slice(i + 1).find((r) => r.id !== d.id)?.id || null;
  };
  // Landing right where the row already sits is a no-op: show nothing.
  const place = (parentId, peers) => {
    const beforeId = after ? nextOf(peers, hit.id) : hit.id;
    if ((parentId || null) === (d.src.parentId || null) && beforeId === nextOf(peers, d.id)) return null;
    return { parentId, beforeId, lineRow: over, after };
  };
  if (d.isGroup) {
    if (hit.depth || hit.kind !== d.src.kind) return null;
    return place(null, d.rows.filter((r) => !r.depth && r.kind === d.src.kind));
  }
  const allowed = (gid) => {
    if (gid === d.src.parentId) return true;
    if (!d.allowed.has(gid)) d.allowed.set(gid, canReparentMuscleNode(d.tree, d.id, gid));
    return d.allowed.get(gid);
  };
  if (!hit.depth) {
    if (!hit.canAddChild || !allowed(hit.id)) return null;
    if (hit.id === d.src.parentId && !nextOf(d.rows.filter((r) => r.parentId === hit.id), d.id)) return null;
    return { parentId: hit.id, beforeId: null, intoRow: over };
  }
  if (!allowed(hit.parentId)) return null;
  return place(hit.parentId, d.rows.filter((r) => r.parentId === hit.parentId));
}

/** Drop the lifted state without saving (also used after a drop, before the save repaints). */
function endMuscleDrag() {
  const d = muscleDrag;
  if (!d) return;
  muscleDrag = null;
  cancelAnimationFrame(d.raf);
  d.handle.removeEventListener('pointermove', onMuscleDragMove);
  d.handle.removeEventListener('pointerup', onMuscleDragUp);
  d.handle.removeEventListener('pointercancel', onMuscleDragCancel);
  d.handle.removeEventListener('lostpointercapture', onMuscleDragCancel);
  window.removeEventListener('keydown', onMuscleDragKey, true);
  document.removeEventListener('selectstart', preventMuscleDragSelect, true);
  try { d.handle.releasePointerCapture(d.pointerId); } catch { /* ignore */ }
  document.body.classList.remove('muscle-dragging');
  d.row.classList.remove('is-dragging');
  d.row.style.transform = '';
  d.intoRow?.classList.remove('is-drop-into');
  d.indicator.remove();
  if (d.isGroup) {
    const top0 = d.row.getBoundingClientRect().top;
    d.list.classList.remove('is-dragging-group');
    if (d.scroller) d.scroller.scrollTop += d.row.getBoundingClientRect().top - top0;
  }
}

function openMuscleManage() {
  if (!requireSyncReady()) return;
  if (!els.muscleManageOverlay) return;
  muscleManageOpen.clear();
  const sel = muscleSelectedId ? manageRows(muscleLayoutView()).find((r) => r.id === muscleSelectedId) : null;
  if (sel) muscleManageOpen.add(sel.parentId || sel.id);
  paintMuscleSettingsList();
  if (els.muscleSuggestSwitch) {
    const off = muscleSuggestOff(normalizeMuscleTree(ensureCaloriePayload().muscleTree));
    els.muscleSuggestSwitch.setAttribute('aria-checked', off ? 'false' : 'true');
  }
  els.muscleManageOverlay.hidden = false;
  els.muscleScroll?.classList.add('is-managing');
}

function closeMuscleManage() {
  endMuscleDrag();
  if (els.muscleManageOverlay) els.muscleManageOverlay.hidden = true;
  els.muscleScroll?.classList.remove('is-managing');
}

/* ---------- Body map (รูปกล้าม) ---------- */

let muscleRegionId = '';
let muscleRegionExName = '';

function musclePaintRoles(p = [], s = [], focus = '') {
  return (id) => {
    const cls = [];
    if (p.includes(id)) cls.push('bm-p');
    else if (s.includes(id)) cls.push('bm-s');
    if (id === focus) cls.push('bm-focus');
    return { cls: cls.join(' ') };
  };
}

function musclePaintRest(tree, restMap, focus = '') {
  return (id) => {
    const info = restMap.get(id);
    const cls = [];
    let style = '';
    if (info) {
      const step = restStep(tree.restScale, regionRestEquivDays(info));
      cls.push(`rest-tone-${step.tone}`, 'bm-rest');
      if (step.fade > 0) {
        cls.push('is-fading');
        style = `--rest-fade:${Math.round(step.fade * 100)}%`;
      }
    }
    if (id === focus) cls.push('bm-focus');
    return { cls: cls.join(' '), style };
  };
}

const BODY_FAT_OVERLAY_KEY = 'pnote_body_fat_overlay';
let lastBodyMapArgs = null;

function bodyFatOverlayOn() {
  try {
    return store.getItem(BODY_FAT_OVERLAY_KEY) !== '0';
  } catch {
    return true;
  }
}

function muscleBodySnapshot(todayKey) {
  const sheet = ensureCaloriePayload();
  const days = (Array.isArray(sheet.days) ? sheet.days : [])
    .filter((d) => d?.date && d.date <= todayKey)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const latest = (key) => days.find((d) => Number.isFinite(d[key]) && d[key] > 0) || null;
  const wDay = latest('weight');
  const waDay = latest('waist');
  const fDay = latest('bodyFat');
  const heightCm = sheet.heightCm;
  const weight = wDay ? wDay.weight : lastKnownBody(sheet).weight;
  const waist = waDay ? waDay.waist : null;
  const age = ageFromBirthDate(sheet.birthDate, new Date(`${todayKey}T12:00:00`)) ?? sheet.age;
  const bmi = computeBmi(weight, heightCm);
  const measuredFat = fDay ? fDay.bodyFat : resolveDayBodyFat({ date: todayKey }, sheet);
  const model = bodyFatHaloModel({ weight, bodyFatPct: measuredFat, bmi, age, sex: sheet.sex });
  if (model && !model.estimated) {
    const lbm = computeLbm(weight, model.bodyFatPct);
    if (lbm != null) model.ffm = Math.round(lbm * 10) / 10;
  }
  const whtr = Number.isFinite(waist) && heightCm > 0 ? waist / heightCm : null;
  return {
    heightCm, age, sex: sheet.sex, weight, waist, bmi, whtr, model,
    weightDay: wDay, waistDay: waDay, fatDay: fDay,
    weightAt: wDay?.date || '', waistAt: waDay?.date || '', fatAt: fDay?.date || '',
  };
}

function paintMuscleBodyMap(tree, todayKey) {
  if (!els.muscleBodyMap) return;
  lastBodyMapArgs = [tree, todayKey];
  const restMap = regionRestMap(tree, todayKey);
  const paint = musclePaintRest(tree, restMap);
  let snap = null;
  try {
    snap = muscleBodySnapshot(todayKey);
  } catch {
    snap = null;
  }
  const on = bodyFatOverlayOn();
  const model = snap?.model || null;
  els.muscleBodyMap.innerHTML = on && model
    ? renderBodyPairHaloHtml(paint, { halo: { sx: model.sx } })
    : renderBodyPairHtml(paint);
  if (els.muscleBodyStats) els.muscleBodyStats.innerHTML = snap ? renderBodyStatsHtml(snap) : '';
  if (els.muscleBodyFatToggle) {
    els.muscleBodyFatToggle.setAttribute('aria-pressed', on ? 'true' : 'false');
    els.muscleBodyFatToggle.classList.toggle('is-on', on);
  }
  if (els.muscleBodyFatNote) {
    els.muscleBodyFatNote.hidden = !on;
    els.muscleBodyFatNote.textContent = on ? bodyFatHaloCaption(model) : '';
    els.muscleBodyFatNote.title = BODY_FAT_MODEL_HINT;
  }
}

function toggleBodyFatOverlay() {
  try {
    store.setItem(BODY_FAT_OVERLAY_KEY, bodyFatOverlayOn() ? '0' : '1');
  } catch { /* storage blocked */ }
  if (lastBodyMapArgs) paintMuscleBodyMap(...lastBodyMapArgs);
}

function fmtDays(n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function openMuscleRegion(regionId) {
  if (!regionById(regionId)) return;
  muscleRegionId = regionId;
  muscleRegionExName = '';
  paintMuscleRegionSheet();
  if (els.muscleRegionOverlay) els.muscleRegionOverlay.hidden = false;
}

function paintMuscleRegionSheet() {
  const region = regionById(muscleRegionId);
  if (!region || !els.muscleRegionBody) return;
  const sheet = ensureCaloriePayload();
  const tree = toMuscleLayout(sheet.muscleTree).tree;
  const todayKey = toDateKey();
  const restMap = regionRestMap(tree, todayKey);
  const info = restMap.get(region.id);
  const rest = regionRestDays(tree.restProfile, region.id);
  const def = defaultRegionRest(region.id);
  const overridden = tree.restProfile.days[region.id] != null;
  const step = info ? restStep(tree.restScale, regionRestEquivDays(info)) : null;
  const status = info
    ? `<span class="mr-badge rest-tone-${escapeHtml(step.tone)}">${info.days} วัน · ${escapeHtml(step.label)}</span>
       <span class="mr-status-sub">ล่าสุด ${escapeHtml(info.last.slice(8, 10).replace(/^0/, ''))}/${escapeHtml(String(Number(info.last.slice(5, 7))))}${info.via === 's' ? ' · โดนเป็นกล้ามรอง (พักครึ่งเดียว)' : ''} · ${restRemaining(info.days, info.rest) > 0 ? `อีก ${fmtDays(restRemaining(info.days, info.rest))} วันครบพัก` : 'พักครบแล้ว'}</span>`
    : '<span class="mr-status-sub">ยังไม่มีบันทึกที่โดนกล้ามนี้</span>';
  const today = tree.cells[`${regionLeafId(region.id)}|${todayKey}`] || 0;
  const todayBtn = (v, label) => {
    const on = v === 0 ? !(today > 0) : v === 2 ? today === 2 : today > 0 && today !== 2;
    return `<button type="button" class="mr-today-btn${on ? ' is-on' : ''}" data-region-today="${v}" aria-pressed="${on}">${label}</button>`;
  };
  const zone = zoneInfo(region.id);
  const all = exercisesForRegion(region.id);
  const main = all.filter((e) => e.role === 'p');
  const exs = main.length ? main : all.length ? all : (zone?.moves || []).map((e) => ({ ...e, role: 'p' }));
  const selected = exs.find((e) => e.name === muscleRegionExName) || null;
  const mapP = selected ? selected.p : mapRegionsOf(region.id);
  const mapS = selected ? selected.s : [];
  const exRows = exs
    .map((e) => {
      const sel = e.name === muscleRegionExName ? ' is-selected' : '';
      const img = exerciseImages(e)[0];
      const thumb = img
        ? `<button type="button" class="mr-ex-thumb" data-ex-detail="${escapeHtml(e.name)}" aria-label="${escapeHtml(`ดูท่า ${e.name}`)}"><img src="${escapeHtml(img)}" alt="" loading="lazy" decoding="async"></button>`
        : '<span class="mr-ex-thumb is-empty" aria-hidden="true"></span>';
      const meta = [
        e.role === 'p' ? '<b class="me-key is-p">หลัก</b>' : '<b class="me-key is-s">รอง</b>',
        escapeHtml(EQUIPMENT_TH[e.eq] || ''),
      ].filter(Boolean).join(' · ');
      return `<div class="mr-ex-row${sel}">
        ${thumb}
        <button type="button" class="mr-ex-pick" data-ex-pick="${escapeHtml(e.name)}">
          <span class="mr-ex-name">${escapeHtml(e.name)}</span>
          <span class="mr-ex-meta">${meta}</span>
        </button>
        <button type="button" class="btn btn-secondary mr-ex-log" data-ex-log="${escapeHtml(e.name)}" title="ติ๊กกล้ามของท่านี้ว่าเล่นแล้ววันนี้">เล่นแล้ว</button>
      </div>`;
    })
    .join('');
  const label = regionLabel(tree, region.id);
  const leafId = regionLeafId(region.id);
  const photos = musclePhotosFor(leafId);
  const photoBar = `<div class="mr-photo">
      ${photos.length
    ? `<button type="button" class="btn btn-secondary mr-photo-open" data-mphoto-open="${escapeHtml(leafId)}">📷 รูปล่าสุด ${escapeHtml(formatDateDisplay(photos[0].date))}${photos.length > 1 ? ` · ทั้งหมด ${photos.length}` : ''}</button>`
    : '<span class="mr-status-sub">ยังไม่มีรูปแผ่นน้ำหนัก</span>'}
      <button type="button" class="btn btn-secondary mr-photo-take" data-mphoto-take="${escapeHtml(leafId)}" aria-label="ถ่ายรูปวันนี้">📷 ถ่าย</button>
      <button type="button" class="btn btn-secondary mr-photo-take" data-mphoto-take="${escapeHtml(leafId)}" data-src="album" aria-label="เลือกรูปจากอัลบั้ม">🖼 อัลบั้ม</button>
      <button type="button" class="btn btn-secondary mr-photo-take" data-mnote-open="${escapeHtml(leafId)}" aria-label="เขียนโน้ตวันนี้">📝 โน้ต</button>
    </div>`;
  const zonePic = zone?.img
    ? `<button type="button" class="mr-zone-pic" data-ex-detail="${escapeHtml(zone.moves[0].id)}" aria-label="${escapeHtml(`ดูท่า ${zone.moves[0].name}`)}"><img src="${escapeHtml(zone.img)}" alt="" loading="lazy" decoding="async"></button>`
    : '';
  const zoneCard = zone
    ? `<div class="mr-zone">
      ${zonePic}
      <div class="mr-zone-text">
        <p class="mr-zone-job"><b>หน้าที่</b> ${escapeHtml(zone.job)}${zone.aka ? ` · เรียกอีกชื่อ ${escapeHtml(zone.aka)}` : ''}</p>
        <p class="mr-zone-k">ท่าแนะนำ · แตะเพื่อดูท่า</p>
        <div class="mr-zone-moves">${zone.moves.map((e) => `<button type="button" class="mr-zone-move" data-ex-detail="${escapeHtml(e.id)}">${escapeHtml(e.name)}</button>`).join('')}</div>
      </div>
    </div>`
    : '';
  if (els.muscleRegionTitle) els.muscleRegionTitle.textContent = label;
  const scrollTop = els.muscleRegionBody.scrollTop;
  els.muscleRegionBody.innerHTML = `
    <p class="mr-sci">${label !== region.name ? `ชื่อมาตรฐาน ${escapeHtml(region.name)} · ` : ''}${escapeHtml(region.sci)} · กลุ่ม${escapeHtml(groupLabel(tree, tree.nodes.find((n) => n.id === regionLeafId(region.id))?.parentId || beginnerGroupOfRegion(region.id)?.id || ''))}
      <button type="button" class="btn btn-secondary mr-step mr-rename" data-region-rename="1" title="ตั้งชื่อแถวกล้ามนี้เอง · ว่าง = กลับชื่อมาตรฐาน">แก้ชื่อ</button></p>
    ${zoneCard}
    <div class="mr-today" role="group" aria-label="วันนี้">
      <span class="mr-rest-label">วันนี้</span>
      ${todayBtn(1, '● หลัก')}${todayBtn(2, '• รอง')}${todayBtn(0, 'ไม่ได้เล่น')}
    </div>
    ${photoBar}
    <div class="mr-status">${status}</div>
    <div class="mr-rest">
      <span class="mr-rest-label">พักให้พร้อม</span>
      <button type="button" class="btn btn-secondary mr-step" data-region-rest="-0.5" aria-label="ลดวันพัก">−</button>
      <strong class="mr-rest-val">${fmtDays(rest)} วัน</strong>
      <button type="button" class="btn btn-secondary mr-step" data-region-rest="0.5" aria-label="เพิ่มวันพัก">+</button>
      ${overridden
    ? `<button type="button" class="btn btn-secondary mr-step mr-rest-reset" data-region-rest="reset" title="กลับไปใช้ค่าตั้งต้น">ค่าตั้งต้น ${fmtDays(def)}</button>`
    : '<span class="mr-rest-def">ค่าตั้งต้น · กด − / + ปรับให้เข้ากับตัวเอง</span>'}
    </div>
    ${renderBodyPairHtml(musclePaintRoles(mapP, mapS, region.id), { compact: true })}
    <p class="cq-ex-map-cap">${selected
    ? `${escapeHtml(selected.name)} · หลัก: ${escapeHtml(selected.p.map((id) => regionById(id)?.name).join(', '))}${selected.s.length ? ` · รอง: ${escapeHtml(selected.s.map((id) => regionById(id)?.name).join(', '))}` : ''}`
    : 'แตะชื่อท่าเพื่อดูว่าโดนกล้ามไหนบ้าง'}</p>
    <h4 class="mr-ex-head">ท่าไกด์ ${main.length ? 'ที่ใช้กล้ามนี้เป็นหลัก' : 'ที่โดนกล้ามนี้'} (${exs.length})</h4>
    <p class="mr-status-sub">เป็นแค่แนวทาง เล่นท่าอื่นก็ได้ · แตะรูปเพื่อดูท่า · "เล่นแล้ว" ติ๊กกล้ามของท่านั้นให้</p>
    <div class="mr-ex-list">${exRows || '<p class="settings-hint">ยังไม่มีท่า</p>'}</div>`;
  els.muscleRegionBody.scrollTop = scrollTop;
}

function onMuscleRegionToday(value) {
  if (!requireSyncReady()) return;
  const todayKey = toDateKey();
  const tree = muscleLayoutForEdit();
  if (!tree) return;
  const v = Number(value);
  const leafId = regionLeafId(muscleRegionId);
  const { tree: next, changed } = setMuscleCellInTree(tree, leafId, todayKey, v > 0 ? v : null);
  if (!changed) return;
  persistMuscleTree(next, { touchDates: [todayKey], status: '' });
  paintMuscleSheet();
  if (v === MARK_MAIN && !hasMusclePhoto(leafId, todayKey)) showMusclePhotoPrompt(leafId, todayKey);
}

function onMuscleRegionRename() {
  if (!requireSyncReady()) return;
  const region = regionById(muscleRegionId);
  if (!region) return;
  const tree0 = normalizeMuscleTree(ensureCaloriePayload().muscleTree);
  const input = window.prompt(`ชื่อแถวกล้าม (ว่าง = ${region.name})`, regionLabel(tree0, region.id));
  if (input == null) return;
  const tree = setRegionName(tree0, region.id, input.trim());
  if (regionLabel(tree, region.id) === regionLabel(tree0, region.id)) return;
  const leaf = regionLeafId(region.id);
  const touch = [...new Set(Object.keys(tree.cells).filter((k) => k.startsWith(`${leaf}|`)).map((k) => k.split('|')[1]))];
  persistMuscleTree(tree, { touchDates: touch, status: 'เปลี่ยนชื่อแล้ว' });
  paintMuscleSheet();
}

function onMuscleRegionRest(delta) {
  if (!requireSyncReady()) return;
  const sheet = ensureCaloriePayload();
  const tree = normalizeMuscleTree(sheet.muscleTree);
  const profile = { ...tree.restProfile, days: { ...tree.restProfile.days } };
  if (delta === 'reset') delete profile.days[muscleRegionId];
  else {
    const cur = regionRestDays(profile, muscleRegionId);
    profile.days[muscleRegionId] = Math.min(14, Math.max(0.5, cur + Number(delta)));
  }
  persistMuscleTree(setRestProfile(tree, profile), { status: '' });
  paintMuscleSheet();
}

/**
 * Put a library exercise id into today's movePlan — does NOT tick muscles / moveLog.
 * @returns {{ added: boolean, full: boolean, already: boolean, name?: string }|null}
 */
function planMoveToday(exerciseId) {
  if (!requireSyncReady()) return null;
  const id = String(exerciseId || '').trim();
  const lib = ALL_EXERCISES.find((e) => e.id === id) || null;
  if (!id || !lib) {
    setStatus('ไม่พบท่าในคลัง', { forceToast: true, ms: 2000 });
    return null;
  }
  const todayKey = toDateKey();
  const tree = muscleLayoutForEdit();
  if (!tree) return null;
  const beforeCells = JSON.stringify(tree.cells || {});
  const beforeLog = JSON.stringify(tree.moveLog?.[todayKey] || null);
  const result = addMovePlanId(tree, todayKey, id);
  if (result.full) {
    setStatus('แผนวันนี้เต็มแล้ว (สูงสุด 30 ท่า)', { forceToast: true, ms: 2400 });
    return { added: false, full: true, already: false, name: lib.name };
  }
  if (result.already) {
    return { added: false, full: false, already: true, name: lib.name };
  }
  // Guard: plan must not mutate cells / moveLog.
  if (JSON.stringify(result.tree.cells || {}) !== beforeCells
    || JSON.stringify(result.tree.moveLog?.[todayKey] || null) !== beforeLog) {
    console.warn('planMoveToday unexpectedly touched muscles');
  }
  persistMuscleTree(result.tree, { touchDates: [], status: `ใส่ ${lib.name} ในแผนวันนี้` });
  paintMuscleSheet();
  return { added: true, full: false, already: false, name: lib.name };
}

function getExerciseFavSet() {
  if (!state.settings) state.settings = loadSettings();
  const before = normalizeExerciseFavs(state.settings.exerciseFavs);
  const merged = migrateLegacyExerciseFavs(before);
  if (merged.length !== before.length || merged.some((id, i) => id !== before[i])) {
    state.settings.exerciseFavs = merged;
    saveSettings(state.settings);
  } else {
    clearLegacyExerciseFavsKey();
  }
  return new Set(merged);
}

function persistExerciseFav(exerciseId, on) {
  const id = String(exerciseId || '').trim();
  if (!id) return;
  if (!state.settings) state.settings = loadSettings();
  const favs = new Set(normalizeExerciseFavs(state.settings.exerciseFavs));
  if (on) favs.add(id);
  else favs.delete(id);
  state.settings.exerciseFavs = normalizeExerciseFavs([...favs]);
  saveSettings(state.settings);
  clearLegacyExerciseFavsKey();
  queueOrPushSettingsChange(makeSetExerciseFavOp(id, on));
  refreshExercisePicker();
}

const EXERCISE_MEDIA_ITEMS_MAX = 12;
const EXERCISE_MEDIA_IMG_MAX_SIDE = 1280;
const EXERCISE_MEDIA_IMG_QUALITY = 0.82;
const EXERCISE_MEDIA_IMG_FALLBACK_BYTES = 2.5 * 1024 * 1024;
const EXERCISE_MEDIA_DEFAULT_MAX_BYTES = 40 * 1024 * 1024;

function getExerciseMediaEntry(exerciseId) {
  if (!state.settings) state.settings = loadSettings();
  const media = normalizeExerciseMedia(state.settings.exerciseMedia);
  return media[String(exerciseId || '').trim()] || null;
}

function persistExerciseMediaEntry(exerciseId, entryOrNull) {
  const id = String(exerciseId || '').trim();
  if (!id) return { ok: false, error: 'ไม่พบท่า' };
  if (!state.settings) state.settings = loadSettings();
  const media = { ...normalizeExerciseMedia(state.settings.exerciseMedia) };
  if (entryOrNull == null) {
    delete media[id];
  } else {
    const next = normalizeExerciseMedia({ [id]: entryOrNull })[id];
    if (!next) delete media[id];
    else media[id] = next;
  }
  state.settings.exerciseMedia = normalizeExerciseMedia(media);
  saveSettings(state.settings);
  const entry = state.settings.exerciseMedia[id] || null;
  queueOrPushSettingsChange(makeSetExerciseMediaOp(id, entry));
  refreshExercisePicker();
  return { ok: true };
}

/** Update only .yt; preserve .items. Empty yt drops .yt; delete id only if no items. */
function persistExerciseMedia(exerciseId, ytUrl) {
  const id = String(exerciseId || '').trim();
  if (!id) return { ok: false, error: 'ไม่พบท่า' };
  if (!state.settings) state.settings = loadSettings();
  const media = { ...normalizeExerciseMedia(state.settings.exerciseMedia) };
  const prev = media[id] && typeof media[id] === 'object' ? media[id] : {};
  const items = Array.isArray(prev.items) ? [...prev.items] : [];
  const raw = ytUrl == null ? '' : String(ytUrl).trim();
  if (raw) {
    if (!parseYoutubeVideoId(raw)) {
      return { ok: false, error: 'ลิงก์ YouTube ไม่ถูกต้อง' };
    }
    media[id] = { ...prev, yt: raw, items, at: nowIso() };
  } else if (!items.length) {
    delete media[id];
  } else {
    media[id] = { items, at: nowIso() };
  }
  state.settings.exerciseMedia = normalizeExerciseMedia(media);
  saveSettings(state.settings);
  const entry = state.settings.exerciseMedia[id] || null;
  queueOrPushSettingsChange(makeSetExerciseMediaOp(id, entry));
  refreshExercisePicker();
  return { ok: true };
}

/** JPEG compress for exercise media (does not touch muscle-photos compressPhoto). */
async function compressExerciseMediaImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('image_decode'));
      el.src = url;
    });
    const w = img.naturalWidth || 0;
    const h = img.naturalHeight || 0;
    if (!w || !h) throw new Error('image_decode');
    const scale = Math.min(1, EXERCISE_MEDIA_IMG_MAX_SIDE / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('image_encode');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => {
      canvas.toBlob(resolve, 'image/jpeg', EXERCISE_MEDIA_IMG_QUALITY);
    });
    if (!blob) throw new Error('image_encode');
    return new File([blob], String(file.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg', {
      type: 'image/jpeg',
      lastModified: Date.now(),
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function uploadExerciseMediaFile(exerciseId, file, opts = {}) {
  const id = String(exerciseId || '').trim();
  if (!id) return { ok: false, error: 'ไม่พบท่า' };
  if (!file) return { ok: false, error: 'ไม่พบไฟล์' };
  const mime = String(file.type || '').toLowerCase();
  const isImage = mime.startsWith('image/');
  const isVideo = mime.startsWith('video/');
  if (!isImage && !isVideo) {
    return { ok: false, error: 'รองรับเฉพาะรูปหรือคลิปวิดีโอ' };
  }
  const status = await getFilesStatus();
  if (!status?.enabled) {
    return { ok: false, error: 'อัปโหลดยังไม่พร้อมใช้งาน' };
  }
  const maxBytes = Number(status.maxBytes) > 0
    ? Number(status.maxBytes)
    : EXERCISE_MEDIA_DEFAULT_MAX_BYTES;
  const entry = getExerciseMediaEntry(id) || {};
  const items = Array.isArray(entry.items) ? [...entry.items] : [];
  if (items.length >= EXERCISE_MEDIA_ITEMS_MAX) {
    return { ok: false, error: `แนบได้สูงสุด ${EXERCISE_MEDIA_ITEMS_MAX} รายการ` };
  }

  let uploadFile = file;
  if (isImage) {
    try {
      uploadFile = await compressExerciseMediaImage(file);
    } catch (err) {
      console.warn('exercise media image compress failed', err);
      if (!(file.size > 0 && file.size <= EXERCISE_MEDIA_IMG_FALLBACK_BYTES && isImage)) {
        return { ok: false, error: 'บีบอัดรูปไม่สำเร็จ' };
      }
      uploadFile = file;
    }
  } else if (file.size > maxBytes) {
    const mb = Math.max(1, Math.round(maxBytes / (1024 * 1024)));
    return {
      ok: false,
      error: `คลิปใหญ่เกิน ${mb} MB กรุณาตัดให้สั้นลงหรือบีบอัดก่อนอัปโหลด`,
    };
  }

  try {
    const result = await uploadFileToCloud(uploadFile, {
      name: uploadFile.name || file.name || (isImage ? 'photo.jpg' : 'clip.mp4'),
      onProgress: typeof opts.onProgress === 'function' ? opts.onProgress : undefined,
    });
    const item = {
      id: String(result.fileId || `em_${Date.now().toString(36)}`),
      kind: isImage ? 'image' : 'video',
      storagePath: String(result.storagePath || ''),
      mime: String(result.mimeType || uploadFile.type || mime),
      name: String(result.name || uploadFile.name || '').slice(0, 120),
      size: Number(result.size) || uploadFile.size || 0,
      at: nowIso(),
    };
    if (!item.storagePath) return { ok: false, error: 'อัปโหลดไม่สำเร็จ' };
    if (isImage) exerciseMediaLocalUrls.set(item.storagePath, URL.createObjectURL(uploadFile));
    // Re-read: other edits may have landed while the upload ran.
    const latest = getExerciseMediaEntry(id) || {};
    const next = {
      ...(latest.yt ? { yt: latest.yt } : {}),
      items: [...(Array.isArray(latest.items) ? latest.items : []), item],
      at: nowIso(),
    };
    return persistExerciseMediaEntry(id, next);
  } catch (err) {
    console.warn('exercise media upload failed', err);
    return { ok: false, error: 'อัปโหลดไม่สำเร็จ' };
  }
}

async function removeExerciseMediaItem(exerciseId, itemId) {
  const id = String(exerciseId || '').trim();
  const dropId = String(itemId || '').trim();
  if (!id || !dropId) return { ok: false, error: 'ไม่พบรายการ' };
  const entry = getExerciseMediaEntry(id);
  if (!entry) return { ok: true };
  const items = Array.isArray(entry.items) ? entry.items : [];
  const victim = items.find((it) => it.id === dropId);
  const nextItems = items.filter((it) => it.id !== dropId);
  if (victim?.storagePath) {
    const local = exerciseMediaLocalUrls.get(victim.storagePath);
    if (local) {
      URL.revokeObjectURL(local);
      exerciseMediaLocalUrls.delete(victim.storagePath);
    }
    deleteCloudFile(victim.storagePath).catch((err) => {
      console.warn('exercise media delete cloud failed', err);
    });
  }
  if (!nextItems.length && !entry.yt) {
    return persistExerciseMediaEntry(id, null);
  }
  return persistExerciseMediaEntry(id, {
    ...(entry.yt ? { yt: entry.yt } : {}),
    items: nextItems,
    at: nowIso(),
  });
}

function addExerciseMediaLink(exerciseId, url) {
  const id = String(exerciseId || '').trim();
  if (!id) return { ok: false, error: 'ไม่พบท่า' };
  const raw = String(url || '').trim();
  if (!raw) return { ok: false, error: 'ใส่ลิงก์ก่อน' };
  let parsed;
  try {
    parsed = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
  } catch {
    return { ok: false, error: 'ลิงก์ไม่ถูกต้อง' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'รองรับเฉพาะลิงก์ http(s)' };
  }
  const href = parsed.href;
  if (parseYoutubeVideoId(href) || parseYoutubeVideoId(raw)) {
    return persistExerciseMedia(id, href);
  }
  const entry = getExerciseMediaEntry(id) || {};
  const items = Array.isArray(entry.items) ? [...entry.items] : [];
  if (items.length >= EXERCISE_MEDIA_ITEMS_MAX) {
    return { ok: false, error: `แนบได้สูงสุด ${EXERCISE_MEDIA_ITEMS_MAX} รายการ` };
  }
  items.push({
    id: `lnk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'link',
    url: href.slice(0, 500),
    name: href.slice(0, 120),
    at: nowIso(),
  });
  return persistExerciseMediaEntry(id, {
    ...(entry.yt ? { yt: entry.yt } : {}),
    items,
    at: nowIso(),
  });
}

const exerciseMediaLocalUrls = new Map();

async function resolveExerciseMediaUrl(storagePath) {
  const path = String(storagePath || '').trim();
  if (!path) return '';
  if (exerciseMediaLocalUrls.has(path)) return exerciseMediaLocalUrls.get(path);
  try {
    return await getDownloadUrl(path);
  } catch (err) {
    console.warn('exercise media url failed', err);
    return '';
  }
}

/** Offline / pre-hydrate: enqueue settings op; else persist already done + push settings now. */
function queueOrPushSettingsChange(op) {
  if (!op) return;
  markLocalEditSinceAdopt();
  const queueOnly = !state.cloudHydrated || !navigator.onLine || !state.authUser
    || !!pendingFlushInFlight || pendingOwnsCloudPush();
  if (queueOnly) {
    try {
      enqueuePendingWrites([op]);
    } catch (e) {
      if (isQuotaError(e)) setStatus('พื้นที่เครื่องเต็ม — ข้อมูลยังไม่ถูกบันทึก', { forceToast: true, ms: 6000 });
    }
    refreshPendingSyncBadge();
    return;
  }
  void (async () => {
    try {
      const spaceId = state.spaceId || getSpaceId();
      await pushRemoteNotesMerged(spaceId, (remoteRaw) => {
        const remote = normalizeNotesData(remoteRaw);
        const live = normalizeNotesData(state.notesData);
        const merged = hasCloudContent(remote)
          ? mergeNotesByUpdatedAt(live, remote)
          : live;
        return {
          write: true,
          data: merged,
          settingsSync: settingsSyncForPush(remoteRaw),
        };
      });
    } catch (err) {
      console.warn('settings push failed', err);
      enqueuePendingWrites([op]);
      refreshPendingSyncBadge();
    }
  })();
}

function paintMusclePlanToday(tree, todayKey) {
  const host = els.musclePlanToday;
  if (!host) return;
  const ids = movePlanIds(tree, todayKey);
  if (!ids.length) {
    host.hidden = true;
    host.innerHTML = '';
    return;
  }
  const logged = new Set(tree.moveLog?.[todayKey]?.names || []);
  const chips = ids.map((id) => {
    const ex = ALL_EXERCISES.find((e) => e.id === id);
    const name = ex?.name || id;
    const done = logged.has(name);
    const setsV = done ? getExSets(tree, moveSetsRowKey(name), todayKey) : '';
    const sub = setsV ? formatSetSummary(setsV) : '';
    return `<span class="mt-plan-item"><button type="button" class="mt-plan-chip${done ? ' is-done' : ''}" data-plan-ex="${escapeHtml(id)}" data-plan-name="${escapeHtml(name)}" title="${escapeHtml(name)}">${done ? '✓ ' : ''}<span class="mt-plan-name">${escapeHtml(name)}</span>${sub ? `<span class="mt-plan-sub">${escapeHtml(sub)}</span>` : ''}</button><button type="button" class="mt-plan-x" data-plan-del="${escapeHtml(id)}" aria-label="เอาออก">✕</button></span>`;
  }).join('');
  host.hidden = false;
  host.innerHTML = `<div class="mt-plan-head"><span>แผนวันนี้</span><button type="button" class="mt-plan-clear" data-plan-clear>ล้างแผน</button></div><div class="mt-plan-chips">${chips}</div>`;
}

const MUSCLE_SUGGEST_DISMISS_KEY = 'pnote_muscle_suggest_dismissed';
let suggestSel = new Set();
let lastSuggestArgs = null;

function suggestDismissedToday(todayKey) {
  try { return store.getItem(MUSCLE_SUGGEST_DISMISS_KEY) === todayKey; } catch { return false; }
}

function renderPageLegendHtml(scale) {
  return `${renderRestLegendHtml(scale)}`
    + '<span class="mrl-chip is-neutral" title="โดนเป็นกล้ามรอง"><b>•</b> โดนรอง</span>'
    + '<span class="mrl-chip is-neutral" title="ยังไม่เคยเป็นกล้ามหลัก"><b>–</b> ยังไม่เล่น</span>';
}

function paintMuscleSuggest(tree, todayKey) {
  const host = els.muscleSuggest;
  if (!host) return;
  if (muscleSuggestOff(tree)) {
    host.hidden = true;
    host.innerHTML = '';
    return;
  }
  host.hidden = false;
  const planIds = movePlanIds(tree, todayKey);
  const data = suggestToday(tree, todayKey, { planIds });
  lastSuggestArgs = { tree, todayKey, data, planIds };

  if (suggestDismissedToday(todayKey)) {
    const sum = muscleDaySummary(tree, todayKey);
    const parts = [...(sum.main || [])];
    const cardioKcal = (sum.cardio || []).reduce((s, c) => s + (c.kcal || 0), 0);
    if (cardioKcal > 0) parts.push(`คาร์ดิโอ ${cardioKcal} kcal`);
    const status = parts.length ? `วันนี้: ${parts.join(' · ')}` : 'วันนี้ยังไม่ได้บันทึก';
    host.classList.add('is-quiet');
    host.innerHTML = `<div class="ms-quiet-row"><span class="ms-quiet">${escapeHtml(status)}</span>`
      + '<button type="button" class="ms-undismiss" data-suggest-undismiss>แสดงคำแนะนำ</button></div>';
    return;
  }

  host.classList.remove('is-quiet');
  if (data.empty) {
    host.innerHTML = '<p class="ms-quiet">ยังไม่มีบันทึกพอให้แนะนำ · ติ๊กกล้ามที่เล่นในตาราง</p>';
    return;
  }

  const dateLabel = `${weekdayShortTh(todayKey)} ${formatMuscleColDate(todayKey)}`;
  const why = (data.picks.length || data.waits.length)
    ? '<button type="button" class="ms-why" data-suggest-why>ดูเหตุผล ›</button>'
    : '';
  const picks = data.picks.length
    ? `<div class="ms-picks">${data.picks.map((p) => {
      const tone = p.step?.tone ? ` rest-tone-${escapeHtml(p.step.tone)}` : '';
      return `<button type="button" class="ms-pick" data-suggest-group="${escapeHtml(p.groupId)}" `
        + `aria-label="${escapeHtml(p.name)}" title="${escapeHtml(p.name)}">`
        + `<span class="ms-dot${tone}" aria-hidden="true"></span>`
        + `<span class="ms-pick-text"><b>${escapeHtml(p.short)}</b><small>พัก ${p.days} วัน</small></span>`
        + '</button>';
    }).join('')}</div>`
    : (() => {
      const near = data.waits[0];
      if (!near) return '<p class="ms-quiet">ยังไม่มีกลุ่มที่พักครบ</p>';
      return `<p class="ms-quiet">ยังไม่มีกลุ่มที่พักครบ · ใกล้สุด ${escapeHtml(near.short)} ${escapeHtml(countdownLabel(near.daysLeft))}</p>`;
    })();
  const waits = data.waits.length
    ? `<div class="ms-wait"><span class="ms-wait-k">รอพัก</span>${data.waits.slice(0, 3).map((w) => {
      const tone = w.step?.tone ? ` rest-tone-${escapeHtml(w.step.tone)}` : '';
      return `<span title="${escapeHtml(w.name)}" aria-label="${escapeHtml(w.name)}">`
        + `<span class="ms-dot${tone}" aria-hidden="true"></span>`
        + `${escapeHtml(w.short)} ${escapeHtml(countdownLabel(w.daysLeft))}</span>`;
    }).join('')}</div>`
    : '';

  host.innerHTML = `<div class="ms-top"><span class="ms-kicker">✦ แนะนำวันนี้</span>`
    + `<span class="ms-date">${escapeHtml(dateLabel)}</span>${why}</div>${picks}${waits}`;
  fitSuggestWaits(host, data.waits.length);
}

function fitSuggestWaits(host, total) {
  const line = host?.querySelector?.('.ms-wait');
  if (!line || line.clientWidth === 0) return;
  line.querySelector('.ms-wait-more')?.remove();
  const items = [...line.querySelectorAll(':scope > span[title]')];
  items.forEach((el) => { el.hidden = false; });
  const visibleCount = () => items.filter((el) => !el.hidden).length;
  while (line.scrollWidth > line.clientWidth + 1 && visibleCount() > 1) {
    const last = [...items].reverse().find((el) => !el.hidden);
    if (!last) break;
    last.hidden = true;
  }
  const applyMore = (n) => {
    line.querySelector('.ms-wait-more')?.remove();
    if (n <= 0) return null;
    const more = document.createElement('span');
    more.className = 'ms-wait-more';
    more.textContent = `+${n}`;
    line.appendChild(more);
    return more;
  };
  let more = applyMore(Math.max(0, (total || items.length) - visibleCount()));
  if (more && line.scrollWidth > line.clientWidth + 1 && visibleCount() > 1) {
    const last = [...items].reverse().find((el) => !el.hidden);
    if (last) last.hidden = true;
    more = applyMore(Math.max(0, (total || items.length) - visibleCount()));
  }
}

function openMuscleSuggestSheet() {
  const todayKey = toDateKey();
  const tree = normalizeMuscleTree(ensureCaloriePayload().muscleTree);
  const planIds = movePlanIds(tree, todayKey);
  const data = suggestToday(tree, todayKey, { planIds });
  lastSuggestArgs = { tree, todayKey, data, planIds };
  suggestSel = new Set();
  const first = data.picks[0]?.move;
  if (first && !planIds.includes(first.id)) suggestSel.add(first.id);
  paintMuscleSuggestSheet();
  if (els.muscleSuggestOverlay) els.muscleSuggestOverlay.hidden = false;
}

function paintMuscleSuggestSheet() {
  const body = els.muscleSuggestBody;
  if (!body || !lastSuggestArgs) return;
  const { data, planIds } = lastSuggestArgs;
  const cards = data.picks.map((p, i) => {
    const tone = p.step?.tone ? ` rest-tone-${escapeHtml(p.step.tone)}` : '';
    const reasons = (p.reasons || []).map((r) => `<span class="ms-reason">${escapeHtml(r)}</span>`).join('');
    const move = p.move;
    let moveHtml = '<p class="ms-quiet">ยังไม่มีท่าแนะนำ</p>';
    if (move) {
      const inPlan = planIds.includes(move.id);
      const pressed = inPlan || suggestSel.has(move.id);
      const imgs = exerciseImages(move) || [];
      const thumb = imgs[0]
        ? `<img class="ms-thumb" src="${escapeHtml(imgs[0])}" alt="" width="44" height="44" loading="lazy" decoding="async">`
        : '<span class="ms-thumb is-empty" aria-hidden="true"></span>';
      const eq = EQUIPMENT_TH[move.eq] || move.eq || '';
      const prim = (move.p || []).map((rid) => regionById(rid)?.name || rid).filter(Boolean).join(', ');
      const sub = [eq, prim ? `หลัก: ${prim}` : ''].filter(Boolean).join(' · ');
      const tickDis = inPlan ? ' disabled' : '';
      const tickLabel = inPlan ? 'อยู่ในแผนแล้ว' : 'เลือกใส่แผน';
      moveHtml = `<div class="ms-move">`
        + `<button type="button" class="ms-detail" data-suggest-detail="${escapeHtml(move.id)}" aria-label="${escapeHtml(move.name)}">${thumb}</button>`
        + `<div class="ms-move-text"><b>${escapeHtml(move.name)}</b><span>${escapeHtml(sub)}</span></div>`
        + `<button type="button" class="ms-tick" data-suggest-tick="${escapeHtml(move.id)}" aria-pressed="${pressed ? 'true' : 'false'}"`
        + `${tickDis} title="${escapeHtml(tickLabel)}" aria-label="${escapeHtml(tickLabel)}"><span class="ms-tick-box" aria-hidden="true">✓</span></button>`
        + '</div>';
    }
    return `<article class="ms-card${i === 0 ? ' is-top' : ''}">`
      + `<div class="ms-card-top"><span class="ms-rank">${i + 1}</span>`
      + `<b class="ms-card-name">${escapeHtml(p.name)}</b>`
      + `<span class="mt-rest-pill${tone}"><b class="mt-rest-n">${p.days}</b><span class="mt-rest-lb">${escapeHtml(p.step?.label || '')}</span></span>`
      + `</div><div class="ms-reasons">${reasons}</div>${moveHtml}</article>`;
  }).join('');

  const readiness = (data.readiness || []).length
    ? `<section class="ms-ready" aria-labelledby="ms-ready-h">`
      + '<div class="ms-ready-head"><h4 id="ms-ready-h">ความพร้อมรายกลุ่ม</h4><span>ราว ๆ จากวันพักที่ตั้งไว้</span></div>'
      + `<ul class="ms-ready-list">${data.readiness.map((g) => {
        const { status, sub } = readinessText(g);
        const tone = g.step?.tone ? ` rest-tone-${escapeHtml(g.step.tone)}` : '';
        const bar = g.state === 'none'
          ? ''
          : `<span class="ms-rd-bar" aria-hidden="true"><i style="width:${Math.round((g.pct ?? 0) * 100)}%"></i></span>`;
        return `<li class="ms-rd is-${escapeHtml(g.state)}${tone}" data-ready-group="${escapeHtml(g.groupId)}" data-ready-state="${escapeHtml(g.state)}">`
          + `<span class="ms-dot${tone}" aria-hidden="true"></span>`
          + '<div class="ms-rd-main">'
          + `<div class="ms-rd-top"><b class="ms-rd-name">${escapeHtml(g.name)}</b><span class="ms-rd-status">${escapeHtml(status)}</span></div>`
          + bar
          + `<span class="ms-rd-sub">${escapeHtml(sub)}</span>`
          + '</div></li>';
      }).join('')}</ul></section>`
    : '';

  body.innerHTML = `${cards || '<p class="ms-quiet">ยังไม่มีกลุ่มที่พักครบ</p>'}${readiness}`;
  if (els.muscleSuggestPlan) {
    const n = suggestSel.size;
    els.muscleSuggestPlan.disabled = n === 0;
    els.muscleSuggestPlan.textContent = n ? `เพิ่มในแผนวันนี้ · ${n} ท่า` : 'เพิ่มในแผนวันนี้';
  }
}

function planMovesToday(ids) {
  if (!requireSyncReady()) return null;
  const list = [...new Set((ids || []).map((id) => String(id || '').trim()).filter(Boolean))];
  if (!list.length) return null;
  const todayKey = toDateKey();
  const tree = muscleLayoutForEdit();
  if (!tree) return null;
  const beforeCells = JSON.stringify(tree.cells || {});
  const beforeLog = JSON.stringify(tree.moveLog?.[todayKey] || null);
  const prevIds = movePlanIds(tree, todayKey);
  let next = tree;
  const added = [];
  let full = 0;
  list.forEach((id) => {
    const lib = ALL_EXERCISES.find((e) => e.id === id);
    if (!lib) return;
    const result = addMovePlanId(next, todayKey, id);
    if (result.added) {
      next = result.tree;
      added.push(lib.name);
    } else if (result.full) {
      full += 1;
    }
  });
  if (JSON.stringify(next.cells || {}) !== beforeCells
    || JSON.stringify(next.moveLog?.[todayKey] || null) !== beforeLog) {
    console.warn('planMovesToday unexpectedly touched muscles');
  }
  if (!added.length) {
    if (full > 0) {
      setStatus('แผนวันนี้เต็มแล้ว (สูงสุด 30 ท่า)', { forceToast: true, ms: 2400 });
      return { added: 0, full };
    }
    setStatus('อยู่ในแผนแล้ว', { forceToast: true, ms: 1800 });
    return { added: 0, full: 0 };
  }
  persistMuscleTree(next, { touchDates: [], status: '' });
  paintMuscleSheet();
  const msg = full > 0
    ? `ใส่ ${added.length} ท่าในแผนวันนี้ · แผนเต็มแล้ว (สูงสุด 30 ท่า)`
    : `ใส่ ${added.length} ท่าในแผนวันนี้`;
  setStatus(msg, {
    forceToast: true,
    ms: 2600,
    undo: () => {
      const cur = muscleLayoutForEdit();
      if (!cur) return;
      persistMuscleTree(setMovePlanIds(cur, todayKey, prevIds), { touchDates: [], status: 'คืนแผนวันนี้แล้ว' });
      paintMuscleSheet();
    },
  });
  return { added: added.length, full };
}

function dismissMuscleSuggestToday() {
  const todayKey = toDateKey();
  try { store.setItem(MUSCLE_SUGGEST_DISMISS_KEY, todayKey); } catch { /* */ }
  if (els.muscleSuggestOverlay) els.muscleSuggestOverlay.hidden = true;
  paintMuscleSheet();
  setStatus('ซ่อนคำแนะนำวันนี้แล้ว', {
    forceToast: true,
    ms: 2400,
    undo: () => {
      try { store.removeItem(MUSCLE_SUGGEST_DISMISS_KEY); } catch { /* */ }
      paintMuscleSheet();
    },
  });
}

function paintMuscleMapTile(tree, todayKey) {
  const host = els.muscleMapTile;
  if (!host) return;
  const paint = musclePaintRest(tree, regionRestMap(tree, todayKey));
  const fig = `<span class="mmt-fig" aria-hidden="true">${renderBodySvg('front', paint, { mini: true })}${renderBodySvg('back', paint, { mini: true })}</span>`;
  let sub = 'สีตามวันพัก';
  try {
    const snap = muscleBodySnapshot(todayKey);
    const bits = [];
    if (snap?.model && Number.isFinite(snap.model.bodyFatPct)) {
      bits.push(`ไขมัน ${snap.model.estimated ? '~' : ''}${snap.model.bodyFatPct}%`);
    }
    if (Number.isFinite(snap?.waist) && snap.waist > 0) bits.push(`สะดือ ${snap.waist} ซม.`);
    if (bits.length) sub = bits.join(' · ');
  } catch { /* */ }
  host.innerHTML = `${fig}<span class="mmt-text"><b class="mmt-title">รูปกล้าม</b><span class="mmt-sub">${escapeHtml(sub)}</span></span><span class="mmt-chev" aria-hidden="true">›</span>`;
}

const MWT_TARGET_SVG = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">'
  + '<circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.75"/>'
  + '<circle cx="12" cy="12" r="5" stroke="currentColor" stroke-width="1.75"/>'
  + '<circle cx="12" cy="12" r="1.5" fill="currentColor"/></svg>';

function volumeCueHtml(g) {
  const metCls = g.met ? ' is-met' : '';
  const ring = g.ring != null
    ? `<i class="mt-ring" style="--p:${Math.round(g.ring)}"></i>`
    : '';
  const den = g.den != null ? `/${escapeHtml(String(g.den))}` : '';
  const num = escapeHtml(String(g.num > 99 ? '99+' : g.num));
  return `<span class="mt-vol${metCls}" data-vol-group="${escapeHtml(g.id)}" aria-hidden="true">${ring}`
    + `<span class="mt-vol-t"><b>${num}</b>${den} ${escapeHtml(g.unitLabel)}</span></span>`;
}

function paintMuscleWeekTile(vol) {
  const host = els.muscleWeekTile;
  if (!host) return;
  const sub = vol?.tileSub || '0 เซ็ต';
  host.setAttribute('aria-label', vol?.tileAria || `ปริมาณ 7 วันล่าสุด · ${sub}`);
  host.innerHTML = `<span class="mwt-ico" aria-hidden="true">${MWT_TARGET_SVG}</span>`
    + `<span class="mmt-text"><b class="mmt-title">7 วันล่าสุด</b><span class="mmt-sub">${escapeHtml(sub)}</span></span>`
    + '<span class="mmt-chev" aria-hidden="true">›</span>';
}

function openMuscleWeekSheet() {
  muscleWeekEdit = null;
  paintMuscleWeekSheet();
  if (els.muscleWeekOverlay) els.muscleWeekOverlay.hidden = false;
}

function closeMuscleWeekSheet() {
  muscleWeekEdit = null;
  if (els.muscleWeekOverlay) els.muscleWeekOverlay.hidden = true;
}

function paintMuscleWeekSheet() {
  if (!els.muscleWeekBody) return;
  const tree = normalizeMuscleTree(ensureCaloriePayload().muscleTree);
  const vol = groupVolumes(tree, toDateKey(), { mode: muscleWeekMode });
  if (els.muscleWeekSub) els.muscleWeekSub.textContent = vol.sub || '';
  if (els.muscleWeekKpi) els.muscleWeekKpi.textContent = vol.kpi || '';
  if (els.muscleWeekTabs) {
    els.muscleWeekTabs.querySelectorAll('[data-week-mode]').forEach((btn) => {
      const on = btn.getAttribute('data-week-mode') === muscleWeekMode;
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
      btn.tabIndex = on ? 0 : -1;
    });
  }
  const editGid = muscleWeekEdit?.gid || '';
  els.muscleWeekBody.innerHTML = vol.groups.map((g) => {
    const live = g.target;
    const editing = editGid === g.id;
    const bar = g.ring != null
      ? `<div class="mw-bar${g.met ? ' is-met' : ''}" aria-hidden="true"><i style="width:${Math.round(g.ring)}%"></i></div>`
      : '';
    const editLabel = live
      ? `แก้หรือล้างเป้าของ ${g.name}`
      : `ตั้งเป้าให้ ${g.name}`;
    const editIcon = live ? '✎' : '+';
    const valCls = g.met ? ' mw-val is-met' : ' mw-val';
    const den = g.den != null ? `/${escapeHtml(String(g.den))}` : '';
    const num = escapeHtml(String(g.num > 99 ? '99+' : (g.num ?? 0)));
    let editor = '';
    if (editing) {
      const unit = muscleWeekEdit.unit === 'days' ? 'days' : 'sets';
      const max = TARGET_MAX[unit];
      const err = muscleWeekEdit.err
        ? `<p class="mw-err" role="alert">${escapeHtml(muscleWeekEdit.err)}</p>`
        : '';
      const clearBtn = live
        ? '<button type="button" class="btn btn-secondary" data-week-clear>ล้างเป้า</button>'
        : '';
      editor = `<div class="mw-editor" id="mw-ed-${escapeHtml(g.id)}">
        <div class="mw-ed-row">
          <button type="button" class="mw-step" data-week-step="-1" aria-label="ลด">−</button>
          <input class="mw-input" type="text" inputmode="numeric" maxlength="2" value="${escapeHtml(muscleWeekEdit.raw)}" aria-label="เป้า">
          <button type="button" class="mw-step" data-week-step="1" aria-label="เพิ่ม">+</button>
          <span class="mw-unit" role="group" aria-label="หน่วย">
            <button type="button" data-week-unit="sets" aria-pressed="${unit === 'sets' ? 'true' : 'false'}">เซ็ต</button>
            <button type="button" data-week-unit="days" aria-pressed="${unit === 'days' ? 'true' : 'false'}">วัน</button>
          </span>
        </div>
        <p class="mw-hint">เว้นว่างแล้วกดบันทึก = ไม่ตั้งเป้า · เซ็ต 1–${TARGET_MAX.sets} · วัน 1–${TARGET_MAX.days}</p>
        ${err}
        <div class="mw-ed-actions">
          <button type="button" class="btn btn-primary" data-week-save>บันทึก</button>
          <button type="button" class="btn btn-secondary" data-week-cancel>ยกเลิก</button>
          ${clearBtn}
        </div>
      </div>`;
    }
    return `<div class="mw-row" data-week-row="${escapeHtml(g.id)}">
      <div class="mw-main">
        <div class="mw-name">${escapeHtml(g.name)}</div>
        <div class="mw-sub">${escapeHtml(g.sheetSub)}</div>
        ${bar}
      </div>
      <div class="${valCls.trim()}" aria-label="${escapeHtml(g.aria)}"><b>${num}</b>${den} ${escapeHtml(g.unitLabel)}</div>
      <button type="button" class="mw-edit" data-week-edit="${escapeHtml(g.id)}"
        aria-label="${escapeHtml(editLabel)}" aria-expanded="${editing ? 'true' : 'false'}"
        aria-controls="mw-ed-${escapeHtml(g.id)}">${editIcon}</button>
    </div>${editor}`;
  }).join('');
  if (editGid) {
    const input = els.muscleWeekBody.querySelector('.mw-input');
    try { input?.focus({ preventScroll: true }); } catch { /* */ }
  }
}

function saveMuscleWeekTarget({ clear = false } = {}) {
  if (!muscleWeekEdit) return;
  const gid = muscleWeekEdit.gid;
  const tree = normalizeMuscleTree(ensureCaloriePayload().muscleTree);
  const live = tree.targets?.[gid];
  const liveN = live && live.n != null ? live.n : null;
  const liveUnit = live?.unit === 'days' ? 'days' : 'sets';
  let n;
  let unit = muscleWeekEdit.unit === 'days' ? 'days' : 'sets';
  if (clear) {
    if (liveN == null) {
      muscleWeekEdit = null;
      paintMuscleWeekSheet();
      return;
    }
    n = null;
    unit = liveUnit;
  } else {
    const raw = String(muscleWeekEdit.raw || '').trim();
    if (raw === '') {
      n = null;
    } else if (/^\d{1,2}$/.test(raw)) {
      n = Number(raw);
      const max = TARGET_MAX[unit];
      if (!(n >= 1 && n <= max)) {
        muscleWeekEdit = {
          ...muscleWeekEdit,
          err: unit === 'days' ? 'ใส่ตัวเลข 1–7' : 'ใส่ตัวเลข 1–99',
        };
        // Update error in place without full repaint when possible
        const errEl = els.muscleWeekBody?.querySelector('.mw-err');
        if (errEl) {
          errEl.textContent = muscleWeekEdit.err;
        } else {
          paintMuscleWeekSheet();
        }
        return;
      }
    } else {
      muscleWeekEdit = {
        ...muscleWeekEdit,
        err: unit === 'days' ? 'ใส่ตัวเลข 1–7' : 'ใส่ตัวเลข 1–99',
      };
      const errEl = els.muscleWeekBody?.querySelector('.mw-err');
      if (errEl) errEl.textContent = muscleWeekEdit.err;
      else paintMuscleWeekSheet();
      return;
    }
  }
  if (n == null && liveN == null) {
    muscleWeekEdit = null;
    paintMuscleWeekSheet();
    return;
  }
  if (liveN != null && n === liveN && unit === liveUnit) {
    muscleWeekEdit = null;
    paintMuscleWeekSheet();
    return;
  }
  if (!requireSyncReady()) return;
  persistMuscleTree(setMuscleTarget(tree, gid, n, unit), {
    status: n == null ? 'ล้างเป้าแล้ว' : 'บันทึกเป้าแล้ว',
  });
  muscleWeekEdit = null;
  paintMuscleSheet();
  paintMuscleWeekSheet();
  const btn = els.muscleWeekBody?.querySelector(`[data-week-edit="${CSS.escape(gid)}"]`);
  try { btn?.focus({ preventScroll: true }); } catch { /* */ }
}

function openMuscleMapSheet() {
  const todayKey = toDateKey();
  const tree = normalizeMuscleTree(ensureCaloriePayload().muscleTree);
  paintMuscleBodyMap(tree, todayKey);
  if (els.muscleMapOverlay) els.muscleMapOverlay.hidden = false;
}

/**
 * Mark a move's muscles on a given date (default today) and optionally open the sets sheet.
 * @param {string} name
 * @param {string} [dateKey]
 * @param {{ openSetsSheet?: boolean }} [opts]
 * @returns {{ node: { name: string }, created: boolean, logged: boolean, undo: () => void, date: string }|null}
 */
function logMoveOn(name, dateKey = toDateKey(), opts = {}) {
  if (!requireSyncReady()) return null;
  const lib = libraryExerciseByName(name);
  const move = lib || { name, ...resolveMoveMuscles({ name }, '') };
  if (!move.p?.length) {
    setStatus(`ไม่รู้ว่า ${name} ใช้กล้ามไหน · แตะช่องกล้ามในตารางเอง`, { forceToast: true, ms: 2600 });
    return null;
  }
  const key = String(dateKey || toDateKey()).slice(0, 10) || toDateKey();
  const before = muscleLayoutForEdit();
  if (!before) return null;
  const { tree, changed } = markMoveMuscles(before, move, key);
  const rel = entryDateRelativeLabel(key);
  if (!changed) {
    setStatus(`${move.name} บันทึกไว้แล้ว${key === toDateKey() ? 'วันนี้' : ` · ${rel}`}`);
    return { node: { name: move.name }, created: false, logged: false, undo: () => {}, date: key };
  }
  const beforeNames = before.moveLog?.[key]?.names || [];
  const loggedName = (tree.moveLog?.[key]?.names || []).find((n) => !beforeNames.includes(n)) || '';
  persistMuscleTree(tree, {
    touchDates: [key],
    status: `เล่น ${move.name}${key === toDateKey() ? ' วันนี้' : ` · ${rel}`} · ติ๊กกล้ามให้แล้ว`,
  });
  paintMuscleSheet();
  const undo = () => {
    const cur = normalizeMuscleTree(ensureCaloriePayload().muscleTree);
    const cells = { ...cur.cells };
    let touched = false;
    Object.keys(tree.cells).forEach((k) => {
      if (!k.endsWith(`|${key}`) || tree.cells[k] === before.cells[k] || cur.cells[k] !== tree.cells[k]) return;
      if (before.cells[k] == null) delete cells[k];
      else cells[k] = before.cells[k];
      touched = true;
    });
    const names = (cur.moveLog?.[key]?.names || []).filter((n) => n !== loggedName);
    let next = touched ? normalizeMuscleTree({ ...cur, cells, updatedAt: nowIso() }) : cur;
    if (loggedName && names.length !== (cur.moveLog?.[key]?.names || []).length) {
      next = setMoveLogNames(next, key, names);
      touched = true;
    }
    if (!touched) {
      setStatus('ไม่มีอะไรให้ยกเลิกแล้ว', { forceToast: true, ms: 2200 });
      return;
    }
    persistMuscleTree(next, { touchDates: [key], status: 'ยกเลิกแล้ว' });
    paintMuscleSheet();
  };
  if (opts.openSetsSheet !== false) {
    openMuscleDaySheet(moveSetsRowKey(move.name), key, {
      prefillLast: true,
      skippable: true,
      label: move.name,
      loggedUndo: undo,
    });
  }
  return { node: { name: move.name }, created: false, logged: true, undo, date: key };
}

/**
 * "เล่นแล้ว" on a guide move: marks muscles today (wrapper around logMoveOn).
 * @param {string} name
 * @param {{ openSetsSheet?: boolean }} [opts]
 */
function logMoveToday(name, opts = {}) {
  return logMoveOn(name, toDateKey(), opts);
}

function paintMuscleRestEditor() {
  if (!els.muscleRestList) return;
  els.muscleRestList.innerHTML = renderRestScaleEditorHtml(ensureCaloriePayload().muscleTree?.restScale);
}

function openMuscleRest() {
  if (!requireSyncReady()) return;
  if (!els.muscleRestOverlay) return;
  paintMuscleRestEditor();
  els.muscleRestOverlay.hidden = false;
}

function closeMuscleRest() {
  if (els.muscleRestOverlay) els.muscleRestOverlay.hidden = true;
}

function saveRestScale(scale, status) {
  const sheet = ensureCaloriePayload();
  persistMuscleTree(setRestScale(sheet.muscleTree, scale), { status });
  paintMuscleSheet();
}

function onMuscleRestLabelChange(e) {
  const input = e.target?.closest?.('input[data-rest-idx]');
  if (!input) return;
  const i = Number(input.dataset.restIdx);
  const scale = normalizeRestScale(ensureCaloriePayload().muscleTree?.restScale);
  if (!scale[i]) return;
  const label = input.value.trim();
  if (!label || label === scale[i].label) {
    input.value = scale[i].label;
    return;
  }
  scale[i] = { ...scale[i], label };
  saveRestScale(scale, 'บันทึกวันพักแล้ว');
}

function onMuscleRestToneClick(e) {
  const btn = e.target?.closest?.('[data-rest-tone]');
  if (!btn) return;
  const i = Number(btn.dataset.restTone);
  const scale = normalizeRestScale(ensureCaloriePayload().muscleTree?.restScale);
  if (!scale[i]) return;
  scale[i] = { ...scale[i], tone: nextRestTone(scale[i].tone) };
  saveRestScale(scale, '');
  paintMuscleRestEditor();
}

function onMuscleRestReset() {
  if (!window.confirm('คืนชื่อและสีวันพักเป็นค่าเริ่มต้น?')) return;
  saveRestScale(defaultRestScale(), 'คืนค่าวันพักแล้ว');
  paintMuscleRestEditor();
}

/** Confirm once per past date before a muscle-table edit. Returns true if allowed. */
async function confirmPastMuscleDate(dateKey) {
  if (!dateKey || dateKey >= toDateKey()) return true;
  const unlockKey = `date:${dateKey}`;
  if (unlockedPastDayIds.has(unlockKey)) return true;
  const label = formatDateDisplay(dateKey);
  const ok = await showConfirm(`วันก่อน (${label})\nต้องการแก้ไขข้อมูลนี้?`, {
    okLabel: 'แก้ไข',
    cancelLabel: 'ปิด',
  });
  if (ok) unlockedPastDayIds.add(unlockKey);
  return ok;
}

async function onMuscleScrollFocusIn(e) {
  const input = e.target?.closest?.('input.mt-kcal');
  if (!input || !els.muscleScroll?.contains(input)) return;
  if (await confirmPastMuscleDate(input.dataset.date || '')) return;
  try { input.blur(); } catch { /* ignore */ }
}

function onMuscleScrollChange(e) {
  const input = e.target?.closest?.('input.mt-kcal');
  if (!input || !els.muscleScroll?.contains(input)) return;
  const nodeId = input.dataset.nodeId;
  const dateKey = input.dataset.date;
  if (!nodeId || !dateKey) return;
  const sheet = ensureCaloriePayload();
  const before = normalizeMuscleTree(sheet.muscleTree);
  const prevCell = before.cells?.[`${nodeId}|${dateKey}`];
  const raw = String(input.value || '').trim();
  const rawNum = Number(raw);
  if (raw && Number.isFinite(rawNum) && rawNum > 5000) {
    setStatus('สูงสุด 5000', { forceToast: true, ms: 1600 });
  }
  const { tree, changed } = setMuscleCellInTree(sheet.muscleTree, nodeId, dateKey, input.value);
  if (!changed) {
    paintMuscleSheet();
    return;
  }
  const cleared = prevCell != null && (raw === '' || !Number.isFinite(rawNum) || rawNum <= 0);
  persistMuscleTree(tree, { touchDates: [dateKey], status: '' });
  if (cleared) {
    setStatus('ล้างค่าแล้ว', {
      undo: () => {
        const cur = muscleLayoutForEdit();
        if (!cur) return;
        const { tree: restored } = setMuscleCellInTree(cur, nodeId, dateKey, prevCell);
        persistMuscleTree(restored, { touchDates: [dateKey], status: 'คืนค่าแล้ว' });
        paintMuscleSheet();
      },
    });
  }
  paintMuscleSheet();
}

function openCalorieQuick(mode, opts = {}) {
  if (!requireSyncReady()) return;
  if (mode === 'mus' && calorieQuickMode === 'mus' && !calorieQuickEdit
    && els.calorieQuickOverlay && !els.calorieQuickOverlay.hidden) return;
  calorieQuickMode = mode === 'mus' ? 'mus' : 'meal';
  calorieQuickEdit = null;
  if (!els.calorieQuickOverlay) return;
  // New entry always resets the date control to today (picking past = consent).
  ensureCalorieEntryDate({ dateKey: toDateKey(), readOnly: false });
  if (els.calorieQuickTitle) {
    els.calorieQuickTitle.textContent = calorieQuickMode === 'mus'
      ? 'เพิ่มออกกำลัง'
      : 'เพิ่มมื้อ';
  }
  if (calorieQuickMode === 'meal') {
    setMealQuickChrome(true);
    if (els.calorieQuickLabel) els.calorieQuickLabel.value = '';
    mealBatch = loadMealBatch();
    ensureMealDrums(MEAL_DRUM_KCAL_DEFAULT, MEAL_DRUM_PROT_DEFAULT);
    paintMealBatch();
  } else {
    openExerciseWheels(toDateKey());
  }
  syncCalorieQuickInputMode();
  syncCalorieQuickChrome();
  paintCalorieMealPins();
  paintCalorieQuickFreq();
  syncMealPinButton();
  els.calorieQuickOverlay.hidden = false;
  // Meal mode: do not autofocus #calorie-quick-label (avoids soft keyboard on phones).
  if (calorieQuickMode === 'meal' || calorieQuickMode === 'mus') return;
  requestAnimationFrame(() => {
    try {
      const el = els.calorieQuickInput;
      if (!el) return;
      el.focus({ preventScroll: false });
      if (el.value) {
        const end = el.value.length;
        el.setSelectionRange?.(end, end);
      }
    } catch { /* ignore */ }
  });
}

/**
 * Tap a calorie number cell → edit sheet: เคลียร์ → บันทึก → data updates.
 * Past days require confirm (แก้ไข / ปิด) first.
 * @param {{ mode: 'meal'|'mus', dayId: string, mealIndex?: number, value?: string }} opts
 */
async function openTodayExerciseEditor() {
  openCalorieQuick('mus');
}

/**
 * Tap a calorie number cell → edit sheet: เคลียร์ → บันทึก → data updates.
 * Past days require confirm (แก้ไข / ปิด) first.
 * @param {{ mode: 'meal'|'mus', dayId: string, mealIndex?: number, value?: string }} opts
 */
async function openCalorieCellEditor(opts) {
  if (!requireSyncReady()) return;
  const mode = opts?.mode === 'mus' ? 'mus' : 'meal';
  const dayId = String(opts?.dayId || '');
  if (!dayId || !els.calorieQuickOverlay) return;
  if (!(await confirmPastDayEdit(dayId))) return;
  // Avoid double-open from focusin + click on the same cell.
  if (
    !els.calorieQuickOverlay.hidden &&
    calorieQuickEdit?.dayId === dayId &&
    calorieQuickMode === mode &&
    (mode === 'mus' || calorieQuickEdit?.mealIndex === Number(opts?.mealIndex))
  ) {
    return;
  }
  const sheet = ensureCaloriePayload();
  const day = sheet.days.find((d) => d.id === dayId);
  if (!day) return;

  calorieQuickMode = mode;
  let value = String(opts?.value ?? '').trim();
  let mealIndex = Number.isFinite(opts?.mealIndex) ? Number(opts.mealIndex) : null;

  if (mode === 'meal') {
    const meals = expandMealsForEdit(day.meals);
    if (mealIndex == null || mealIndex < 0) {
      mealIndex = meals.findIndex((c) => !String(c || '').trim());
      if (mealIndex < 0) mealIndex = meals.length;
    }
    while (meals.length <= mealIndex) meals.push('');
    if (!value) value = String(meals[mealIndex] || '').trim();
    calorieQuickEdit = { dayId, mealIndex, date: day.date };
    // Edit uses an empty in-memory pending list; FAB parked items stay in localStorage.
    mealBatch = [];
    // Edit from a row: date is fixed (read-only) — no moving between days.
    ensureCalorieEntryDate({ dateKey: day.date, readOnly: true });
    if (els.calorieQuickTitle) {
      els.calorieQuickTitle.textContent = value ? `แก้มื้อ ${mealIndex + 1}` : `มื้อ ${mealIndex + 1}`;
    }
    if (els.calorieQuickHint) {
      const copy = mealEntryCopy();
      els.calorieQuickHint.textContent = value ? copy.editHint : copy.editEmptyHint;
    }
    setMealQuickChrome(true);
    const cell = parseMealCell(value);
    if (!cell.empty) {
      ensureMealDrums(cell.cal, cell.prot > 0 ? cell.prot : 0);
      if (els.calorieQuickLabel) els.calorieQuickLabel.value = '';
    } else {
      ensureMealDrums(MEAL_DRUM_KCAL_DEFAULT, MEAL_DRUM_PROT_DEFAULT);
      if (els.calorieQuickLabel) els.calorieQuickLabel.value = '';
    }
    paintMealBatch();
  } else {
    calorieQuickEdit = { dayId, mealIndex: null, date: day.date };
    ensureCalorieEntryDate({ dateKey: day.date, readOnly: true });
    openExerciseWheels(day.date);
  }

  syncCalorieQuickInputMode();
  syncCalorieQuickChrome();
  paintCalorieMealPins();
  paintCalorieQuickFreq();
  syncMealPinButton();
  els.calorieQuickOverlay.hidden = false;
}

/** Last tap on the sheet's save button (ms) — see afterSheetClose in init. */
let calorieQuickClosedAt = 0;

function closeCalorieQuick() {
  calorieQuickMode = null;
  calorieQuickEdit = null;
  mealDrumCleared = false;
  destroyMealDrums();
  setMealQuickChrome(false);
  destroyExerciseDrums();
  exEntries = [];
  exWheelsDateKey = '';
  exDrumDirty = false;
  exDelConfirm = null;
  setExerciseQuickChrome(false);
  destroyCalorieEntryDate();
  if (els.cqExList) els.cqExList.innerHTML = '';
  if (els.calorieQuickLabel) els.calorieQuickLabel.value = '';
  if (els.calorieQuickOverlay) els.calorieQuickOverlay.hidden = true;
  // Restore FAB parked list (edit pending was in-memory only).
  mealBatch = loadMealBatch();
  paintMealBatch();
  syncCalorieQuickChrome();
}

function parseBodyMeasure(raw, { min, max, label }) {
  const text = String(raw ?? '').trim();
  if (text === '') return { ok: true, value: null };
  const num = Number(text);
  if (!Number.isFinite(num)) return { ok: false, error: `${label}ต้องเป็นตัวเลข` };
  if (num < min || num > max) return { ok: false, error: `${label}อยู่นอกช่วง` };
  return { ok: true, value: Math.round(num * 10) / 10 };
}

async function clearCalorieQuickInput() {
  if (calorieQuickMode === 'meal') {
    mealDrumCleared = Boolean(calorieQuickEdit);
    if (mealDrumCleared) {
      syncMealDrumReadout();
      setStatus('ว่างแล้ว · กดบันทึกเพื่อลบมื้อ', { forceToast: true, ms: 1600 });
    } else {
      if (els.calorieQuickLabel) els.calorieQuickLabel.value = '';
      ensureMealDrums(MEAL_DRUM_KCAL_DEFAULT, MEAL_DRUM_PROT_DEFAULT);
    }
    return;
  }
  if (calorieQuickMode === 'mus') {
    const dateKey = calorieQuickDateKey();
    const sheet = ensureCaloriePayload();
    const day = calorieQuickEdit
      ? findCalorieDay(sheet, calorieQuickEdit.dayId, dateKey)
      : sheet.days.find((d) => d.date === dateKey);
    const saved = day ? dayExerciseEntries(sheet, day) : [];
    if (saved.length) {
      const label = dateKey === toDateKey() ? 'วันนี้' : formatDateDisplay(dateKey);
      const ok = await showConfirm(`ลบท่าทั้งหมดของ${label}?`, { okLabel: 'ลบ', cancelLabel: 'ยกเลิก', danger: true });
      if (!ok) return;
    }
    exEntries = [];
    exDrumDirty = false;
    if (saved.length) {
      submitExerciseWheels();
      return;
    }
    paintExerciseList();
    syncExerciseBar();
  }
}

async function deleteCalorieExercise(dayId) {
  if (!requireSyncReady()) return;
  const id = String(dayId || calorieQuickEdit?.dayId || '');
  if (!id) return;
  if (!(await confirmPastDayEdit(id))) return;
  const sheet = ensureCaloriePayload();
  const day = sheet.days.find((d) => d.id === id);
  if (!dayHasExercise(day)) {
    setStatus('ไม่มีออกกำลังให้ลบ', { forceToast: true, ms: 1600 });
    return;
  }
  const dateKey = day.date;
  const entries = dayExerciseEntries(sheet, day);
  const n = entries.length || (dayHasExercise(day) ? 1 : 0);
  const label = dateKey ? formatDateDisplay(dateKey) : 'วันนี้';
  const ok = await showConfirm(`ลบ ${n} ท่าของ ${label}?`, {
    okLabel: 'ลบทั้งวัน',
    cancelLabel: 'ยกเลิก',
    danger: true,
  });
  if (!ok) return;
  if (entries.some((e) => e.nodeId) && !muscleLayoutForEdit()) return;
  // Snapshot for undo: day exercises + tree cells / moveLog for that date only
  // (same layout tree setDayExerciseEntries clears).
  const tree = toMuscleLayout(sheet.muscleTree).tree;
  const cellSnap = {};
  Object.keys(tree.cells || {}).forEach((k) => {
    if (k.endsWith(`|${dateKey}`)) cellSnap[k] = tree.cells[k];
  });
  const moveSnap = tree.moveLog?.[dateKey]
    ? { names: [...(tree.moveLog[dateKey].names || [])], at: tree.moveLog[dateKey].at }
    : null;
  const daySnap = {
    exercises: Array.isArray(day.exercises) ? [...day.exercises] : [],
    mus: day.mus ?? null,
    note: day.note || '',
    exOrder: Array.isArray(day.exOrder) ? [...day.exOrder] : null,
  };
  let next = setDayExerciseEntries(sheet, dateKey, [], { order: [] });
  next = pruneFrequentMus(clearDayExercises(next, id));
  persistCalorie(next, {
    status: `ลบออกกำลัง ${label} แล้ว`,
    fullRender: true,
  });
  closeCalorieQuick();
  setStatus(`ลบ ${n} ท่าแล้ว · เลิกทำ`, {
    forceToast: true,
    ms: 6500,
    undo: () => {
      if (!requireSyncReady()) return;
      const cur = ensureCaloriePayload();
      const curDay = cur.days.find((d) => d.id === id) || cur.days.find((d) => d.date === dateKey);
      if (!curDay) return;
      // Tree first (normalizeCalorie rebuilds tree slots from cells), then the day row.
      // Fresh stamps: the delete stamped this date newer, so old `at`s would lose on sync.
      let t = normalizeMuscleTree(cur.muscleTree);
      const cells = { ...t.cells };
      Object.keys(cells).forEach((k) => {
        if (k.endsWith(`|${dateKey}`)) delete cells[k];
      });
      Object.assign(cells, cellSnap);
      t = normalizeMuscleTree({ ...t, cells, updatedAt: nowIso() });
      if (moveSnap) t = setMoveLogNames(t, dateKey, [...moveSnap.names]);
      const withTree = { ...cur, muscleTree: t, muscleTreeAt: nowIso() };
      const restored = patchDay(withTree, curDay.id, {
        exercises: daySnap.exercises,
        mus: daySnap.mus,
        note: daySnap.note,
        ...(daySnap.exOrder ? { exOrder: daySnap.exOrder } : {}),
      });
      persistCalorie(restored, { status: 'คืนท่าทั้งวันแล้ว', fullRender: true, immediate: true });
    },
  });
}

async function onCalorieQuickDelete() {
  if (!calorieQuickEdit) return;
  if (calorieQuickMode === 'mus') {
    const day = findCalorieDay(ensureCaloriePayload(), calorieQuickEdit.dayId, calorieQuickEdit.date);
    if (!day) return;
    await deleteCalorieExercise(day.id);
    return;
  }
  if (calorieQuickMode !== 'meal') return;
  if (!requireSyncReady()) return;
  const sheet = ensureCaloriePayload();
  const day = findCalorieDay(sheet, calorieQuickEdit.dayId, calorieQuickEdit.date);
  if (!day) return;
  const idx = Number(calorieQuickEdit.mealIndex);
  if (!Number.isFinite(idx) || idx < 0) return;
  const meals = expandMealsForEdit(day.meals);
  while (meals.length <= idx) meals.push('');
  if (parseMealCell(meals[idx]).empty) {
    setStatus('ไม่มีมื้อให้ลบ', { forceToast: true, ms: 1600 });
    return;
  }
  const n = idx + 1;
  const ok = await showConfirm(`ลบมื้อ ${n}?`, {
    okLabel: 'ลบ',
    cancelLabel: 'ยกเลิก',
    danger: true,
  });
  if (!ok) return;
  meals[idx] = '';
  persistCalorie(patchDay(sheet, day.id, { meals: normalizeMeals(meals) }), {
    status: `ลบมื้อ ${n} แล้ว`,
    fullRender: true,
  });
  closeCalorieQuick();
}

/**
 * Look up a day by id, falling back to its date — a background sync can
 * converge two devices' ids for the same day while an editor is open.
 */
function findCalorieDay(sheet, dayId, dateKey = '') {
  const days = sheet?.days || [];
  return days.find((d) => d.id === dayId)
    || (dateKey ? days.find((d) => d.date === dateKey) : null)
    || null;
}

function submitCalorieQuick() {
  // A second tap that arrives after the first already saved and closed the sheet.
  if (!calorieQuickMode || els.calorieQuickOverlay?.hidden) return;
  calorieQuickClosedAt = Date.now();
  if (!requireSyncReady()) return;
  if (calorieQuickMode === 'mus') {
    submitExerciseWheels();
    return;
  }
  const editing = Boolean(calorieQuickEdit);
  const text = calorieQuickMode === 'meal'
    ? (mealDrumCleared ? '' : mealDrumPayloadText())
    : String(els.calorieQuickInput?.value || '').trim();

  // Edit path: เคลียร์แล้วกดบันทึก = ลบค่าในช่องนั้น · พิมพ์ใหม่แล้วบันทึก = อัปเดต
  if (editing) {
    const { mealIndex } = calorieQuickEdit;
    const sheet = ensureCaloriePayload();
    const day = findCalorieDay(sheet, calorieQuickEdit.dayId, calorieQuickEdit.date);
    if (!day) {
      setStatus('ไม่พบวัน');
      return;
    }
    const dayId = day.id;
    try {
      if (calorieQuickMode === 'mus') {
        if (!text) {
          persistCalorie(pruneFrequentMus(clearDayExercises(sheet, dayId)), {
            status: 'ลบออกกำลังแล้ว',
            fullRender: true,
          });
        } else {
          const exercises = parseExerciseList(text);
          if (!exercises.length) throw new Error('ใส่ท่า,1 หรือ คาดิโอ,แคล เช่น\nอก,1\nคาดิโอ,200');
          persistCalorie(patchDay(sheet, dayId, { exercises }), {
            status: `บันทึกออกกำลัง ${exercises.length} รายการแล้ว`,
            fullRender: true,
          });
        }
      } else {
        const meals = expandMealsForEdit(day.meals);
        const idx = Number.isFinite(mealIndex) ? mealIndex : 0;
        while (meals.length <= idx) meals.push('');
        // Pending รอรวม → replace this slot with the combined sum (same as add batch).
        if (mealBatch.length) {
          const items = mealBatchItemsToSave();
          if (!items.length) {
            setStatus(mealEntryCopy().needValue, { forceToast: true });
            return;
          }
          meals[idx] = mealBatchPair(items);
          const label = mealBatchLabel(items);
          const patch = { meals: normalizeMeals(meals) };
          if (label) {
            const note = String(day.note || '');
            patch.note = (note ? `${note} · ${label}` : label).slice(0, 200);
          }
          const sum = mealBatchSum(items);
          persistCalorie(patchDay(sheet, dayId, patch), {
            status: `บันทึกมื้อ ${idx + 1} แล้ว · รวม ${items.length} อย่าง ${sum.cal} kcal`,
            fullRender: true,
          });
          mealBatch = [];
        } else if (!text) {
          meals[idx] = '';
          persistCalorie(patchDay(sheet, dayId, { meals: normalizeMeals(meals) }), {
            status: `เคลียร์มื้อ ${idx + 1} แล้ว · อัปเดตแล้ว`,
            fullRender: true,
          });
        } else {
          const parsed = parseQuickMeal(text);
          if (!parsed) {
            setStatus(MEAL_PATTERN_HINT, { forceToast: true, ms: 4200 });
            return;
          }
          meals[idx] = formatMealCell(parsed.cal, parsed.prot);
          persistCalorie(patchDay(sheet, dayId, { meals: normalizeMeals(meals) }), {
            status: `บันทึกมื้อ ${idx + 1} แล้ว`,
            fullRender: true,
          });
        }
      }
      closeCalorieQuick();
    } catch (err) {
      setStatus(err?.message || 'บันทึกไม่ได้', { forceToast: true });
    }
    return;
  }

  // Meal append (non-edit): parked ± dirty positive drum pick only (untouched 0/0 never saves).
  try {
    const items = mealBatchItemsToSave();
    if (!items.length) {
      setStatus(mealEntryCopy().needValue, { forceToast: true });
      return;
    }
    const dateKey = calorieQuickDateKey();
    const { sheet, slot } = appendQuickMeal(
      ensureCaloriePayload(),
      mealBatchPair(items),
      dateKey,
      { label: mealBatchLabel(items) },
    );
    state.calorieActiveMonth = monthKeyFromDate(dateKey);
    const sum = mealBatchSum(items);
    const rel = entryDateRelativeLabel(dateKey);
    // Toast style: `เพิ่มมื้อ 2 · เมื่อวาน 8 ธ.ค.`
    const pastLabel = dateKey === toDateKey()
      ? ''
      : ` · ${rel} ${(() => {
        const d = parseDateKey(dateKey);
        return d ? `${d.getUTCDate()} ${['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'][d.getUTCMonth()]}` : dateKey;
      })()}`;
    persistCalorie(sheet, {
      status: items.length > 1
        ? `เพิ่มมื้อ ${slot} แล้ว · รวม ${items.length} อย่าง ${sum.cal} kcal${pastLabel}`
        : `เพิ่มมื้อ ${slot}${pastLabel}`,
      fullRender: true,
    });
    mealBatch = [];
    saveMealBatch();
    closeCalorieQuick();
    scrollCalorieToDate(dateKey);
  } catch (err) {
    setStatus(err?.message || 'เพิ่มไม่ได้', { forceToast: true, ms: 4200 });
  }
}

function setAppMode(_mode, { persist = true } = {}) {
  // Product is calorie-only — ignore requests for retired work/note/calendar modes.
  const next = 'calorie';
  if (state.activeNotepadId && state.view === 'editor') {
    flushNotepadToState();
    saveManager.saveNow(() => state.notesData);
  }
  state.appMode = next;
  document.body.classList.remove('note-mode', 'calendar-mode', 'notepad-editing');
  document.body.classList.add('calorie-mode', 'calorie-only');
  if (persist) {
    state.settings.appMode = next;
    saveSettings(state.settings);
  }
  closeCalorieQuick();
  closeModeMenu();
  renderModeSwitcher();
  showView('calorie');
  updateFilterDockVisibility();
  updateUndoFab();
  syncCalorieFabs();
}

function monthKey(year, month) {
  return `${year}-${String(month + 1).padStart(2, '0')}`;
}

function parseMonthKey(key) {
  const [y, m] = String(key || '').split('-').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return null;
  return { year: y, month: m - 1 };
}

function shiftMonth(year, month, delta) {
  const d = new Date(year, month + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}

function ensureCalendarScrollRange() {
  if (state.calendarScrollRange) return state.calendarScrollRange;
  const center = { year: state.calendarYear, month: state.calendarMonth };
  const start = shiftMonth(center.year, center.month, -12);
  const end = shiftMonth(center.year, center.month, 12);
  state.calendarScrollRange = { start, end };
  return state.calendarScrollRange;
}

function setCalendarZoom(zoom) {
  state.calendarZoom = zoom === 'year' ? 'year' : 'month';
  if (els.calendarView) els.calendarView.dataset.calZoom = state.calendarZoom;
  const yearMode = state.calendarZoom === 'year';
  if (els.calWeekdays) els.calWeekdays.hidden = yearMode;
  if (els.calScroll) els.calScroll.hidden = yearMode;
  if (els.calYearView) els.calYearView.hidden = !yearMode;
  if (els.calZoomOut) els.calZoomOut.disabled = yearMode;
  if (els.calZoomIn) els.calZoomIn.disabled = !yearMode;
  // Day sheet only on month zoom
  if (yearMode) collapseCalendarNotes();
  updateCalendarChrome();
}

function updateCalendarChrome() {
  const y = state.calendarYear;
  const m = state.calendarMonth;
  if (els.calYearLabel) els.calYearLabel.textContent = yearLabel(y);
  if (els.calMonthTitle) {
    if (state.calendarZoom === 'year') {
      els.calMonthTitle.textContent = yearLabel(y);
    } else {
      els.calMonthTitle.textContent = monthNameOnly(y, m);
    }
  }
  if (els.calYearBack) {
    els.calYearBack.setAttribute(
      'aria-label',
      state.calendarZoom === 'year' ? 'ปีก่อนหน้าในมุมมองปี' : `มุมมองรายปี ${yearLabel(y)}`,
    );
  }
}

function renderCalendar() {
  if (!els.calScroll && !els.calYearView) return;
  setCalendarZoom(state.calendarZoom || 'month');
  if (state.calendarZoom === 'year') {
    renderCalendarYearView();
  } else {
    renderCalendarMonthScroll({ scrollToCurrent: !els.calScroll?.dataset.ready });
  }
  if (state.calendarSelectedDate && state.calendarZoom === 'month') {
    renderCalendarNotes(state.calendarSelectedDate);
  }
}

function buildCalCellEl(cell, year, month, { mini = false } = {}) {
  const div = document.createElement('div');
  div.className = mini ? 'cal-cell cal-cell-mini' : 'cal-cell';
  if (cell.empty) {
    div.classList.add('empty');
    return div;
  }
  if (cell.isToday) div.classList.add('today');
  if (state.calendarSelectedDate && cell.dateKey === state.calendarSelectedDate) {
    div.classList.add('selected');
  }
  div.setAttribute('role', 'button');
  div.setAttribute('tabindex', mini ? '-1' : '0');
  div.setAttribute(
    'aria-label',
    `${cell.day} ${monthNameOnly(year, month)}`,
  );
  div.dataset.dateKey = cell.dateKey;
  div.innerHTML = `<span class="cal-cell-day">${cell.day}</span>`;

  if (!mini && cell.count > 0) {
    const dateNotes = notesOnDate(state.notesData.notes, cell.dateKey);
    const hasHot = dateNotes.some((n) => {
      const prox = scheduleProximity(n.scheduledAt);
      return prox.level === 'overdue' || prox.level === 'today';
    });
    const dots = document.createElement('div');
    dots.className = 'cal-cell-dots';
    if (hasHot) div.classList.add('overdue');
    const dotCount = Math.min(cell.count, 3);
    for (let i = 0; i < dotCount; i += 1) {
      const dot = document.createElement('span');
      dot.className = 'cal-cell-dot';
      dots.appendChild(dot);
    }
    div.appendChild(dots);
  } else if (mini && cell.count > 0) {
    div.classList.add('has-notes');
  }
  return div;
}

function renderMonthBlock(year, month, notes) {
  const section = document.createElement('section');
  section.className = 'cal-month-block';
  section.dataset.monthKey = monthKey(year, month);
  section.dataset.year = String(year);
  section.dataset.month = String(month);

  const title = document.createElement('h3');
  title.className = 'cal-month-block-title';
  title.textContent = monthLabel(year, month);
  section.appendChild(title);

  const grid = document.createElement('div');
  grid.className = 'cal-grid';
  const built = buildMonthGrid(year, month, notes);
  built.cells.forEach((cell) => {
    const el = buildCalCellEl(cell, year, month);
    if (!cell.empty) {
      el.addEventListener('click', () => selectCalendarDate(cell.dateKey));
    }
    grid.appendChild(el);
  });
  section.appendChild(grid);
  return section;
}

function renderCalendarMonthScroll({ scrollToCurrent = false } = {}) {
  if (!els.calScroll) return;
  const notes = state.notesData.notes || [];
  const range = ensureCalendarScrollRange();
  const targetYear = state.calendarYear;
  const targetMonth = state.calendarMonth;
  els.calScroll.innerHTML = '';

  let cursor = { ...range.start };
  const endKey = monthKey(range.end.year, range.end.month);
  while (true) {
    const key = monthKey(cursor.year, cursor.month);
    els.calScroll.appendChild(renderMonthBlock(cursor.year, cursor.month, notes));
    if (key === endKey) break;
    cursor = shiftMonth(cursor.year, cursor.month, 1);
  }
  els.calScroll.dataset.ready = '1';
  // Keep chrome on the intended month until scroll settles (observer can fire early)
  state.calendarYear = targetYear;
  state.calendarMonth = targetMonth;
  updateCalendarChrome();

  if (scrollToCurrent) {
    scrollCalendarToMonth(targetYear, targetMonth, 'auto');
    requestAnimationFrame(() => {
      bindCalendarScrollObserver();
      highlightCalendarSelection();
    });
  } else {
    bindCalendarScrollObserver();
    highlightCalendarSelection();
  }
}

let calScrollObserver = null;

function bindCalendarScrollObserver() {
  if (!els.calScroll || typeof IntersectionObserver === 'undefined') return;
  if (calScrollObserver) {
    calScrollObserver.disconnect();
    calScrollObserver = null;
  }
  calScrollObserver = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter((e) => e.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
      const top = visible[0]?.target;
      if (!top) return;
      const y = Number(top.dataset.year);
      const m = Number(top.dataset.month);
      if (!Number.isFinite(y) || !Number.isFinite(m)) return;
      if (y === state.calendarYear && m === state.calendarMonth) return;
      state.calendarYear = y;
      state.calendarMonth = m;
      updateCalendarChrome();
    },
    { root: els.calScroll, threshold: [0.35, 0.55, 0.75] },
  );
  els.calScroll.querySelectorAll('.cal-month-block').forEach((block) => {
    calScrollObserver.observe(block);
  });
}

function scrollCalendarToMonth(year, month, behavior = 'smooth') {
  if (!els.calScroll) return;
  const key = monthKey(year, month);
  const block = els.calScroll.querySelector(`.cal-month-block[data-month-key="${key}"]`);
  if (!block) return;
  state.calendarYear = year;
  state.calendarMonth = month;
  updateCalendarChrome();
  const top = block.offsetTop;
  if (behavior === 'smooth' && typeof els.calScroll.scrollTo === 'function') {
    els.calScroll.scrollTo({ top, behavior: 'smooth' });
  } else {
    els.calScroll.scrollTop = top;
  }
  highlightCalendarSelection();
}

function renderCalendarYearView() {
  if (!els.calYearView) return;
  const notes = state.notesData.notes || [];
  const year = state.calendarYear;
  els.calYearView.innerHTML = '';

  const head = document.createElement('div');
  head.className = 'cal-year-nav';
  const prev = document.createElement('button');
  prev.type = 'button';
  prev.className = 'cal-nav-btn';
  prev.setAttribute('aria-label', 'ปีก่อน');
  prev.textContent = '‹';
  prev.addEventListener('click', () => {
    state.calendarYear -= 1;
    renderCalendarYearView();
    updateCalendarChrome();
  });
  const next = document.createElement('button');
  next.type = 'button';
  next.className = 'cal-nav-btn';
  next.setAttribute('aria-label', 'ปีถัดไป');
  next.textContent = '›';
  next.addEventListener('click', () => {
    state.calendarYear += 1;
    renderCalendarYearView();
    updateCalendarChrome();
  });
  const label = document.createElement('h3');
  label.className = 'cal-year-nav-title';
  label.textContent = yearLabel(year);
  head.append(prev, label, next);
  els.calYearView.appendChild(head);

  const grid = document.createElement('div');
  grid.className = 'cal-year-grid';
  for (let month = 0; month < 12; month += 1) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'cal-year-month';
    card.dataset.month = String(month);
    if (year === new Date().getFullYear() && month === new Date().getMonth()) {
      card.classList.add('is-current');
    }
    const name = document.createElement('span');
    name.className = 'cal-year-month-name';
    name.textContent = monthNameOnly(year, month, { short: true });
    card.appendChild(name);

    const mini = document.createElement('div');
    mini.className = 'cal-grid cal-grid-mini';
    const built = buildMonthGrid(year, month, notes);
    built.cells.forEach((cell) => {
      mini.appendChild(buildCalCellEl(cell, year, month, { mini: true }));
    });
    card.appendChild(mini);
    card.addEventListener('click', () => {
      state.calendarMonth = month;
      state.calendarYear = year;
      state.calendarScrollRange = null;
      setCalendarZoom('month');
      renderCalendarMonthScroll({ scrollToCurrent: true });
    });
    grid.appendChild(card);
  }
  els.calYearView.appendChild(grid);
  updateCalendarChrome();
}

function highlightCalendarSelection() {
  if (!els.calScroll) return;
  els.calScroll.querySelectorAll('.cal-cell.selected').forEach((c) => c.classList.remove('selected'));
  if (!state.calendarSelectedDate) return;
  els.calScroll
    .querySelectorAll(`.cal-cell[data-date-key="${state.calendarSelectedDate}"]`)
    .forEach((c) => c.classList.add('selected'));
}

function collapseCalendarNotes() {
  if (!els.calNotes) return;
  els.calNotes.hidden = true;
  els.calendarView?.classList.remove('cal-notes-open');
}

function selectCalendarDate(dateKey) {
  // Tap same day again → collapse sheet
  if (state.calendarSelectedDate === dateKey && els.calNotes && !els.calNotes.hidden) {
    state.calendarSelectedDate = null;
    highlightCalendarSelection();
    collapseCalendarNotes();
    return;
  }
  state.calendarSelectedDate = dateKey;
  const parsed = parseMonthKey(dateKey.slice(0, 7));
  if (parsed) {
    state.calendarYear = parsed.year;
    state.calendarMonth = parsed.month;
    updateCalendarChrome();
  }
  highlightCalendarSelection();
  renderCalendarNotes(dateKey);
}

function renderCalendarNotes(dateKey) {
  if (!els.calNotes) return;

  const notes = state.notesData.notes;
  const dateNotes = notesOnDate(notes, dateKey);

  const d = new Date(`${dateKey}T00:00:00`);
  const dateLabel = d.toLocaleDateString('th-TH', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  els.calNotes.hidden = false;
  els.calendarView?.classList.add('cal-notes-open');

  if (dateNotes.length === 0) {
    els.calNotes.innerHTML = `
      <div class="cal-notes-handle" aria-hidden="true"></div>
      <p class="cal-notes-empty">${dateLabel} — ไม่มีงาน</p>`;
    return;
  }

  const sorted = [...dateNotes].sort((a, b) => {
    const aHasTime = !!a.scheduledAt;
    const bHasTime = !!b.scheduledAt;
    if (aHasTime && !bHasTime) return -1;
    if (!aHasTime && bHasTime) return 1;
    if (aHasTime && bHasTime) return new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime();
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  });

  let html = `
    <div class="cal-notes-handle" aria-hidden="true"></div>
    <p class="cal-notes-title">${dateLabel}</p>`;

  sorted.forEach((note) => {
    const priority = notePriority(note);
    const prioColors = loadSettings().priorityColors || DEFAULT_PRIORITY_COLORS;
    const prioColor = prioColors[priority] || prioColors.normal;
    const tags = getTagsForNote(note, state.notesData.tags || []);
    const titleText = stripLeadingEmoji(note.title || '') || 'ไม่มีหัวข้อ';
    const metaHtml = cardMetaInlineHtml(note, tags);
    const leadHtml = cardLeadingIconHtml(note, tags);

    html += `<div class="note-card note-card-split note-card-compact" data-note-id="${escapeHtml(note.id)}" role="button" tabindex="0">
      <div class="card-compact-body" style="--prio:${escapeHtml(prioColor)}">
        <div class="card-compact-row">
          ${leadHtml}
          <h3 class="card-title">${escapeHtml(titleText)}</h3>
          ${metaHtml}
        </div>
      </div>
    </div>`;
  });

  els.calNotes.innerHTML = html;

  els.calNotes.querySelectorAll('.note-card').forEach((card) => {
    card.addEventListener('click', () => {
      const noteId = card.dataset.noteId;
      if (noteId) openEditor(noteId);
    });
  });
}

function goCalendarToday() {
  const now = new Date();
  state.calendarYear = now.getFullYear();
  state.calendarMonth = now.getMonth();
  state.calendarSelectedDate = dateKeyFromDate(now);
  state.calendarScrollRange = null;
  if (state.calendarZoom === 'year') {
    setCalendarZoom('month');
  }
  renderCalendarMonthScroll({ scrollToCurrent: true });
  renderCalendarNotes(state.calendarSelectedDate);
}

function calendarZoomOut() {
  if (state.calendarZoom === 'year') return;
  setCalendarZoom('year');
  renderCalendarYearView();
}

function calendarZoomIn() {
  if (state.calendarZoom !== 'year') return;
  state.calendarScrollRange = null;
  setCalendarZoom('month');
  renderCalendarMonthScroll({ scrollToCurrent: true });
}

function renderModeSwitcher() {
  if (els.modeSwitchName) {
    if (isCalorieMode()) els.modeSwitchName.textContent = 'แคลโน้ต';
    else if (isCalendarMode()) els.modeSwitchName.textContent = 'ปฏิทิน';
    else els.modeSwitchName.textContent = isNoteMode() ? 'Note' : 'งานหลัก';
  }
  if (els.modeSwitchBtn) {
    let ariaLabel = 'โหมดงานหลัก';
    if (isCalorieMode()) ariaLabel = 'แคลโน้ต';
    else if (isCalendarMode()) ariaLabel = 'โหมดปฏิทิน';
    else if (isNoteMode()) ariaLabel = 'โหมด Note';
    els.modeSwitchBtn.setAttribute('aria-label', ariaLabel);
  }
  const onWork = !isNoteMode() && !isCalendarMode() && !isCalorieMode();
  if (els.modeMenuWork) {
    els.modeMenuWork.setAttribute('aria-current', onWork ? 'page' : 'false');
  }
  if (els.modeMenuNote) {
    els.modeMenuNote.setAttribute('aria-current', isNoteMode() ? 'page' : 'false');
  }
  if (els.modeMenuCalendar) {
    els.modeMenuCalendar.setAttribute('aria-current', isCalendarMode() ? 'page' : 'false');
  }
  if (els.modeMenuCalorie) {
    els.modeMenuCalorie.setAttribute('aria-current', isCalorieMode() ? 'page' : 'false');
  }
  if (els.dockModeWork) {
    els.dockModeWork.setAttribute('aria-pressed', onWork ? 'true' : 'false');
  }
  if (els.dockModeNote) {
    els.dockModeNote.setAttribute('aria-pressed', isNoteMode() ? 'true' : 'false');
  }
  if (els.dockModeCalendar) {
    els.dockModeCalendar.setAttribute('aria-pressed', isCalendarMode() ? 'true' : 'false');
  }
  if (els.dockModeCalorie) {
    els.dockModeCalorie.setAttribute('aria-pressed', isCalorieMode() ? 'true' : 'false');
  }
  if (els.notepadMenuSection) {
    els.notepadMenuSection.hidden = !isNoteMode();
  }
  if (isNoteMode()) renderNotepadMenuList();
}

function focusAiNoteTitle({ select = true } = {}) {
  const input = els.aiNoteDraftTitle;
  if (!input) return;
  try {
    input.focus({ preventScroll: false });
  } catch {
    input.focus();
  }
  try {
    input.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  } catch {
    /* ignore */
  }
  if (select) {
    try {
      const len = String(input.value || '').length;
      input.setSelectionRange(0, len);
    } catch {
      /* ignore */
    }
  }
}

function closeModeMenu() {
  if (els.modeMenuOverlay) els.modeMenuOverlay.hidden = true;
  els.modeSwitchBtn?.setAttribute('aria-expanded', 'false');
}

function openModeMenu() {
  renderModeSwitcher();
  renderNotepadMenuList();
  if (els.modeMenuOverlay) els.modeMenuOverlay.hidden = false;
  els.modeSwitchBtn?.setAttribute('aria-expanded', 'true');
}

function renderNotepadMenuList() {
  const list = els.notepadMenuList;
  if (!list) return;
  const pads = normalizeNotepads(state.notesData.notepads);
  if (!pads.length) {
    list.innerHTML = '<p class="settings-hint" style="margin:0.25rem 0.35rem">ยังไม่มี Note — กด + Note ใหม่</p>';
    return;
  }
  list.innerHTML = pads
    .map((p) => {
      const current = p.id === state.activeNotepadId;
      return `<div class="workspace-menu-row">
        <button type="button" class="workspace-menu-item" role="menuitem" data-notepad-id="${escapeHtml(p.id)}"${current ? ' aria-current="page"' : ''}>
          <span>${escapeHtml(p.name)}</span>
          <span class="ws-sub">${current ? 'เปิดอยู่' : ''}</span>
        </button>
        <button type="button" class="workspace-menu-del" data-notepad-delete="${escapeHtml(p.id)}" aria-label="ลบ Note">ลบ</button>
      </div>`;
    })
    .join('');
}

function promptNewNotepad() {
  const name = window.prompt('ชื่อ Note ใหม่', '');
  if (name == null) return;
  const trimmed = String(name).trim();
  if (!trimmed) {
    setStatus('ใส่ชื่อ Note');
    return;
  }
  const { data, notepad } = addNotepad(state.notesData, trimmed);
  state.notesData = data;
  rememberRecentNotepad(notepad.id);
  autosave();
  setAppMode('note');
  closeModeMenu();
  openNotepadEditor(notepad.id, { focusTitle: true });
  setStatus(`สร้าง Note「${notepad.name}」แล้ว`);
}

function promptRenameNotepad(notepadId) {
  const pad = getNotepad(state.notesData, notepadId);
  if (!pad) return;
  const name = window.prompt('เปลี่ยนชื่อ Note', pad.name);
  if (name == null) return;
  const trimmed = String(name).trim();
  if (!trimmed || trimmed === pad.name) return;
  state.notesData = renameNotepad(state.notesData, notepadId, trimmed);
  autosave();
  renderModeSwitcher();
  if (state.activeNotepadId === notepadId && els.noteTitle) {
    els.noteTitle.value = trimmed;
  }
  renderNotesList();
  renderNotepadQuickBar();
  setStatus('เปลี่ยนชื่อ Note แล้ว');
}

function tryDeleteNotepad(notepadId) {
  const pad = getNotepad(state.notesData, notepadId);
  if (!pad) return;
  if (!window.confirm(`ลบ Note「${pad.name}」?`)) return;
  try {
    state.notesData = deleteNotepad(state.notesData, notepadId);
    if (state.activeNotepadId === notepadId) {
      state.activeNotepadId = null;
      document.body.classList.remove('notepad-editing');
      showView('list');
    }
    const recent = Array.isArray(state.settings.recentNotepadIds)
      ? state.settings.recentNotepadIds.filter((id) => id !== notepadId)
      : [];
    state.settings.recentNotepadIds = recent;
    if (state.settings.lastNotepadId === notepadId) {
      state.settings.lastNotepadId = recent[0] || null;
    }
    saveSettings(state.settings);
    autosave();
    renderNotepadMenuList();
    renderNotesList();
    renderNotepadQuickBar();
    setStatus('ลบ Note แล้ว');
  } catch (err) {
    setStatus(err.message || 'ลบ Note ไม่ได้');
  }
}

function rememberRecentNotepad(notepadId) {
  state.settings = touchRecentNotepadId(state.settings, notepadId);
  saveSettings(state.settings);
}

function openNotepadEditor(notepadId, { focusTitle = false } = {}) {
  const pad = getNotepad(state.notesData, notepadId);
  if (!pad) return;
  if (state.activeNotepadId && state.activeNotepadId !== notepadId) {
    flushNotepadToState();
    saveManager.saveNow(() => state.notesData);
  }
  state.appMode = 'note';
  state.activeNotepadId = notepadId;
  state.activeNoteId = null;
  state.settings.appMode = 'note';
  rememberRecentNotepad(notepadId);
  document.body.classList.add('note-mode');
  document.body.classList.add('notepad-editing');
  if (els.noteTitle) els.noteTitle.value = pad.name || '';
  if (els.noteContent) els.noteContent.value = pad.content || '';
  state.editorSheets = normalizeSheetBlocks(pad.sheets);
  state.editorTextPrefs = normalizeTextPrefs(pad.textPrefs);
  state.sheetFocus = null;
  showView('editor');
  renderModeSwitcher();
  renderNotepadQuickBar();
  renderNotepadSheets();
  renderNoteTextBar();
  hideEditorSaveDot();
  queueMicrotask(() => {
    const target = focusTitle ? els.noteTitle : els.noteContent;
    try { target?.focus({ preventScroll: false }); }
    catch { target?.focus(); }
    if (focusTitle && els.noteTitle) {
      try {
        const len = String(els.noteTitle.value || '').length;
        els.noteTitle.setSelectionRange(0, len);
      } catch {
        /* ignore */
      }
    }
  });
}

function flushNotepadToState() {
  if (!state.activeNotepadId) return;
  const name = els.noteTitle?.value ?? '';
  const content = els.noteContent?.value ?? '';
  state.notesData = updateNotepadContent(state.notesData, state.activeNotepadId, {
    name,
    content,
    sheets: state.editorSheets,
    textPrefs: state.editorTextPrefs,
  });
}

function clearNotepadSheetUi() {
  state.editorSheets = [];
  state.editorTextPrefs = { ...DEFAULT_TEXT_PREFS };
  state.sheetFocus = null;
  if (els.notepadSheetBlocks) els.notepadSheetBlocks.innerHTML = '';
  if (els.notepadAddSheetBtn) els.notepadAddSheetBtn.hidden = true;
  if (els.notepadSheetHint) els.notepadSheetHint.hidden = true;
  if (els.noteTextBar) els.noteTextBar.hidden = true;
  applyTextPrefsToTextarea(els.noteContent, DEFAULT_TEXT_PREFS);
}

function renderNoteTextBar() {
  const editing = Boolean(state.activeNotepadId) && document.body.classList.contains('notepad-editing');
  const prefs = normalizeTextPrefs(state.editorTextPrefs);
  state.editorTextPrefs = prefs;
  if (els.noteTextBar) els.noteTextBar.hidden = !editing;
  if (els.noteTextCode) els.noteTextCode.setAttribute('aria-pressed', prefs.codeMode ? 'true' : 'false');
  if (els.noteTextTab2) els.noteTextTab2.setAttribute('aria-pressed', prefs.tabWidth === 2 ? 'true' : 'false');
  if (els.noteTextTab4) els.noteTextTab4.setAttribute('aria-pressed', prefs.tabWidth === 4 ? 'true' : 'false');
  applyTextPrefsToTextarea(els.noteContent, prefs);
  if (els.noteContent) {
    els.noteContent.spellcheck = !prefs.codeMode;
  }
}

function patchEditorTextPrefs(patch) {
  if (!state.activeNotepadId) return;
  state.editorTextPrefs = normalizeTextPrefs({
    ...normalizeTextPrefs(state.editorTextPrefs),
    ...patch,
  });
  renderNoteTextBar();
  flushNotepadToState();
  autosave();
}

function renderNotepadSheets() {
  const host = els.notepadSheetBlocks;
  const addBtn = els.notepadAddSheetBtn;
  const hint = els.notepadSheetHint;
  const editing = Boolean(state.activeNotepadId) && document.body.classList.contains('notepad-editing');
  if (addBtn) addBtn.hidden = !editing;
  if (hint) hint.hidden = !editing;
  if (!host) return;
  if (!editing) {
    host.innerHTML = '';
    return;
  }
  const sheets = normalizeSheetBlocks(state.editorSheets);
  state.editorSheets = sheets;
  host.innerHTML = '';
  sheets.forEach((sheet, index) => {
    host.appendChild(buildNotepadSheetBlockEl(sheet, index));
  });
}

function buildNotepadSheetBlockEl(sheet, index) {
  const { values, errors } = evaluateSheet(sheet);
  const wrap = document.createElement('section');
  wrap.className = 'notepad-sheet-block';
  wrap.dataset.sheetId = sheet.id;

  const focusKey =
    state.sheetFocus?.sheetId === sheet.id ? state.sheetFocus.key : null;
  const focusRaw = focusKey ? String(sheet.cells[focusKey] || '') : '';
  const activeEl = document.activeElement;
  const activeCellKey =
    activeEl?.classList?.contains('notepad-sheet-cell') &&
    activeEl?.dataset?.sheetId === sheet.id
      ? activeEl.dataset.cellKey
      : null;

  const head = document.createElement('div');
  head.className = 'notepad-sheet-head';
  head.innerHTML = `
    <span class="notepad-sheet-head-title">ตารางคำนวณ ${index + 1}</span>
    <button type="button" class="notepad-sheet-remove" data-sheet-remove="${escapeHtml(sheet.id)}">ลบตาราง</button>
  `;

  const formulaRow = document.createElement('div');
  formulaRow.className = 'notepad-sheet-formula';
  formulaRow.innerHTML = `
    <span class="notepad-sheet-formula-ref">${escapeHtml(focusKey || 'A1')}</span>
    <input class="notepad-sheet-formula-input" type="text" spellcheck="false" autocomplete="off"
      data-sheet-formula="${escapeHtml(sheet.id)}"
      placeholder="พิมพ์ค่า หรือ =A1+B1 / =SUM(A1:A10)"
      value="${escapeHtml(focusRaw)}">
  `;

  const scroll = document.createElement('div');
  scroll.className = 'notepad-sheet-scroll';
  const table = document.createElement('table');
  table.className = 'notepad-sheet-table';
  table.setAttribute('aria-label', `ตารางคำนวณ ${index + 1}`);

  const thead = document.createElement('thead');
  const hr = document.createElement('tr');
  hr.innerHTML = `<th class="sheet-corner"></th>`;
  for (let c = 0; c < sheet.cols; c += 1) {
    hr.innerHTML += `<th>${colIndexToLetter(c)}</th>`;
  }
  thead.appendChild(hr);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  for (let r = 0; r < sheet.rows; r += 1) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<th class="sheet-row-head">${r + 1}</th>`;
    for (let c = 0; c < sheet.cols; c += 1) {
      const key = cellKey(c, r);
      const raw = String(sheet.cells[key] || '');
      const err = errors[key];
      const display = raw.startsWith('=')
        ? formatSheetDisplay(values[key], err)
        : raw;
      const td = document.createElement('td');
      if (focusKey === key) td.classList.add('is-selected');
      const input = document.createElement('input');
      input.className = 'notepad-sheet-cell';
      input.type = 'text';
      input.spellcheck = false;
      input.autocomplete = 'off';
      input.dataset.sheetId = sheet.id;
      input.dataset.cellKey = key;
      // Only the actively focused input shows raw formula; others show computed value.
      const editingHere = activeCellKey === key;
      input.value = editingHere ? raw : display;
      if (!raw.startsWith('=') && Number.isNaN(Number(String(raw).replace(/,/g, ''))) && raw) {
        input.classList.add('is-text');
      }
      if (raw.startsWith('=') && !editingHere) input.classList.add('is-formula-result');
      if (err && !editingHere) input.classList.add('is-error');
      input.addEventListener('focus', () => {
        focusSheetCell(sheet.id, key, { select: true, revealRaw: true, input });
      });
      input.addEventListener('blur', () => {
        setSheetCellValue(sheet.id, key, input.value, { silentFocus: true });
      });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          input.blur();
          const nextKey = cellKey(c, Math.min(sheet.rows - 1, r + 1));
          state.sheetFocus = { sheetId: sheet.id, key: nextKey };
          queueMicrotask(() => {
            const next = els.notepadSheetBlocks?.querySelector(
              `input.notepad-sheet-cell[data-sheet-id="${CSS.escape(sheet.id)}"][data-cell-key="${nextKey}"]`,
            );
            next?.focus();
            next?.select?.();
          });
        }
      });
      td.appendChild(input);
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  scroll.appendChild(table);

  wrap.append(head, formulaRow, scroll);

  const formulaInput = formulaRow.querySelector('.notepad-sheet-formula-input');
  formulaInput?.addEventListener('change', () => {
    const key =
      state.sheetFocus?.sheetId === sheet.id ? state.sheetFocus.key : 'A1';
    setSheetCellValue(sheet.id, key, formulaInput.value);
  });
  formulaInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      formulaInput.blur();
    }
  });

  return wrap;
}

function focusSheetCell(sheetId, key, { select = false, revealRaw = false, input = null } = {}) {
  state.sheetFocus = { sheetId, key };
  const block = els.notepadSheetBlocks?.querySelector(`[data-sheet-id="${CSS.escape(sheetId)}"]`);
  if (!block) return;
  block.querySelectorAll('td.is-selected').forEach((td) => td.classList.remove('is-selected'));
  const cellInput =
    input ||
    block.querySelector(
      `input.notepad-sheet-cell[data-cell-key="${key}"]`,
    );
  cellInput?.closest('td')?.classList.add('is-selected');
  const sheet = normalizeSheetBlocks(state.editorSheets).find((s) => s.id === sheetId);
  const raw = sheet ? String(sheet.cells[key] || '') : '';
  if (revealRaw && cellInput && raw.startsWith('=')) {
    cellInput.value = raw;
    cellInput.classList.remove('is-formula-result', 'is-error');
  }
  const refEl = block.querySelector('.notepad-sheet-formula-ref');
  const formulaInput = block.querySelector('.notepad-sheet-formula-input');
  if (refEl) refEl.textContent = key;
  if (formulaInput && document.activeElement !== formulaInput) {
    formulaInput.value = raw;
  }
  if (select) {
    try {
      cellInput?.select?.();
    } catch {
      /* ignore */
    }
  }
}

function setSheetCellValue(sheetId, key, rawValue, { silentFocus = false } = {}) {
  const ref = parseCellRef(key);
  if (!ref) return;
  const sheets = normalizeSheetBlocks(state.editorSheets);
  const idx = sheets.findIndex((s) => s.id === sheetId);
  if (idx < 0) return;
  const prev = String(sheets[idx].cells[key] || '');
  const val = String(rawValue ?? '').slice(0, 200);
  if (prev === val) {
    if (!silentFocus) renderNotepadSheets();
    return;
  }
  const sheet = { ...sheets[idx], cells: { ...sheets[idx].cells } };
  if (!val) delete sheet.cells[key];
  else sheet.cells[key] = val;
  sheets[idx] = sheet;
  state.editorSheets = sheets;
  state.sheetFocus = { sheetId, key };
  flushNotepadToState();
  autosave();
  renderNotepadSheets();
}

function addNotepadSheetBlock() {
  if (!state.activeNotepadId) return;
  if (state.editorSheets.length >= 8) {
    setStatus('เพิ่มตารางได้สูงสุด 8 ต่อโน้ต');
    return;
  }
  const block = createSheetBlock();
  // Tiny starter example so formulas are discoverable.
  block.cells = {
    A1: 'รายการ',
    B1: 'จำนวน',
    C1: 'ราคา',
    D1: 'รวม',
    A2: '1',
    B2: '2',
    C2: '50',
    D2: '=B2*C2',
    A3: '2',
    B3: '3',
    C3: '20',
    D3: '=B3*C3',
    C11: 'ผลรวม',
    D11: '=SUM(D2:D10)',
  };
  state.editorSheets = [...normalizeSheetBlocks(state.editorSheets), block];
  state.sheetFocus = { sheetId: block.id, key: 'D2' };
  flushNotepadToState();
  autosave();
  renderNotepadSheets();
  setStatus('เพิ่มตารางคำนวณแล้ว');
  queueMicrotask(() => {
    els.notepadSheetBlocks
      ?.querySelector(`[data-sheet-id="${block.id}"]`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
}

function removeNotepadSheetBlock(sheetId) {
  if (!sheetId) return;
  state.editorSheets = normalizeSheetBlocks(state.editorSheets).filter((s) => s.id !== sheetId);
  if (state.sheetFocus?.sheetId === sheetId) state.sheetFocus = null;
  flushNotepadToState();
  autosave();
  renderNotepadSheets();
  setStatus('ลบตารางแล้ว');
}

function sortedFilteredNotes() {
  let notes = notesForCurrentGroup();
  notes = filterNotesByPriority(notes, state.priorityFilter);
  notes = filterNotesByRecurrence(notes, state.recurrenceFilter);
  notes = filterNotesByTag(notes, state.tagFilterId);
  notes = filterNotesByDueScope(notes, state.dueScope);
  notes = filterNotesBySearch(notes, state.searchQuery, state.notesData.tags || []);
  if (state.sortMode === 'schedule') return sortNotesBySchedule(notes);
  if (state.sortMode === 'manual') return sortNotesManual(notes);
  return sortNotes(notes);
}

function renderGroupNav() {
  els.groupActiveBtn?.classList.toggle('active', state.listGroup === NOTE_STATUS.ACTIVE);
  els.groupDoneBtn?.classList.toggle('active', state.listGroup === NOTE_STATUS.DONE);
  els.groupTrashBtn?.classList.toggle('active', state.listGroup === NOTE_STATUS.TRASH);

  const isActiveGroup = state.listGroup === NOTE_STATUS.ACTIVE;
  if (isCalorieMode()) {
    // Table days are created automatically — no manual +วัน control.
    if (els.addNoteBtn) els.addNoteBtn.hidden = true;
    if (els.addBlankBtn) els.addBlankBtn.hidden = true;
  } else if (isNoteMode()) {
    if (els.addNoteBtn) els.addNoteBtn.hidden = false;
    if (els.addBlankBtn) els.addBlankBtn.hidden = true;
  } else {
    if (els.addNoteBtn) els.addNoteBtn.hidden = !isActiveGroup;
    if (els.addBlankBtn) els.addBlankBtn.hidden = !isActiveGroup;
  }
  if (els.addNoteBtn) {
    els.addNoteBtn.setAttribute(
      'aria-label',
      isNoteMode() ? 'เพิ่ม Note' : 'เพิ่มงาน',
    );
    els.addNoteBtn.title = isNoteMode() ? 'เพิ่ม Note' : 'เพิ่มงาน';
  }
  updateFilterDockVisibility();
  renderModeSwitcher();

  const build = getAppBuild();
  const groupTitle =
    state.listGroup === NOTE_STATUS.DONE
      ? 'ทำแล้ว'
      : state.listGroup === NOTE_STATUS.TRASH
        ? 'ถังขยะ'
        : 'งานหลัก';
  const name = isCalorieMode()
    ? 'แคลโน้ต'
    : isNoteMode()
      ? 'Note'
      : groupTitle === 'งานหลัก'
        ? 'งานหลัก'
        : `งานหลัก · ${groupTitle}`;
  if (els.appTitle) {
    els.appTitle.textContent = `${name} · ${NOTE_APP_VERSION} · b${build}`;
  }
}

const SORT_FILTER_OPTIONS = [
  { id: 'updated', label: 'ล่าสุด', button: 'ล่าสุด' },
  { id: 'schedule', label: 'ตามกำหนด', button: 'ตามกำหนด' },
  { id: 'manual', label: 'อิสระ', button: 'อิสระ' },
];

function updateFilterDockVisibility() {
  const onBoard = state.view === 'list' || state.view === 'calendar' || state.view === 'calorie';
  const onList = state.view === 'list';
  const selecting = onList && state.selectionMode && !isNoteMode() && !isCalorieMode();
  const notepadEditing = isNoteMode() && state.view === 'editor' && Boolean(state.activeNotepadId);
  const calMode = isCalendarMode();
  const calorieMode = isCalorieMode();
  if (els.filterDock) {
    const showDock = (onBoard && !state.selectionMode) || notepadEditing;
    els.filterDock.hidden = !showDock;
    // Filters are work-list only — not on calendar/calorie sheets
    const showFilters = showDock && onList && !isNoteMode() && !calMode && !calorieMode && state.listGroup === NOTE_STATUS.ACTIVE;
    if (els.filterDockFiltersWrap) els.filterDockFiltersWrap.hidden = !showFilters;
    // In Note/Calendar/Calorie mode: hide group drawer, keep left slot so mode switch stays centered
    if (els.groupNavBtn) {
      const hideGroup = isNoteMode() || calMode || calorieMode;
      els.groupNavBtn.hidden = false;
      els.groupNavBtn.classList.toggle('is-slot-empty', hideGroup);
      els.groupNavBtn.tabIndex = hideGroup ? -1 : 0;
      els.groupNavBtn.setAttribute('aria-hidden', hideGroup ? 'true' : 'false');
    }
    if (!showFilters) closeFilterMenus();
    renderNotepadQuickBar();
    syncCalorieFabs();
    syncDockContextRail();
  }
  document.body.classList.toggle('notepad-dock', Boolean(notepadEditing));
  if (els.selectionDock) {
    els.selectionDock.hidden = !selecting;
  }
  document.body.classList.toggle('selection-mode', Boolean(selecting));
  applyDockOffset();
  renderFloatTagIcons();
  if (selecting) renderSelectionDock();
}

function orderedNotepadsForQuickBar() {
  const pads = normalizeNotepads(state.notesData.notepads);
  if (!pads.length) return [];
  const byId = new Map(pads.map((p) => [p.id, p]));
  const recent = Array.isArray(state.settings.recentNotepadIds)
    ? state.settings.recentNotepadIds
    : [];
  const ordered = [];
  const seen = new Set();
  const pushId = (id) => {
    const pad = byId.get(id);
    if (!pad || seen.has(pad.id)) return;
    seen.add(pad.id);
    ordered.push(pad);
  };
  pushId(state.activeNotepadId);
  pushId(state.settings.lastNotepadId);
  recent.forEach(pushId);
  pads
    .slice()
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
    .forEach((p) => pushId(p.id));
  return ordered;
}

function truncateQuickTitle(name, max = 18) {
  const t = String(name || '').trim() || 'Note';
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1)}…`;
}

function renderNotepadQuickBar() {
  const bar = els.notepadQuickBar;
  const scroll = els.notepadQuickScroll;
  if (!bar || !scroll) return;
  const show =
    isNoteMode() &&
    !state.selectionMode &&
    els.filterDock &&
    !els.filterDock.hidden;
  if (!show) {
    bar.hidden = true;
    scroll.innerHTML = '';
    return;
  }
  const pads = orderedNotepadsForQuickBar();
  bar.hidden = false;
  if (!pads.length) {
    scroll.innerHTML = '<span class="notepad-quick-empty">ยังไม่มีหัวข้อ — กด + เพื่อสร้าง</span>';
    return;
  }
  const activeId = state.activeNotepadId || state.settings.lastNotepadId || '';
  scroll.innerHTML = pads
    .map((pad) => {
      const active = pad.id === activeId ? ' is-active' : '';
      const label = truncateQuickTitle(pad.name);
      return `<button type="button" class="notepad-quick-chip${active}" data-notepad-quick-id="${escapeHtml(pad.id)}" title="${escapeHtml(pad.name || 'Note')}" aria-current="${pad.id === activeId ? 'page' : 'false'}">${escapeHtml(label)}</button>`;
    })
    .join('');
  // Keep the active chip near the left edge for thumb reach.
  queueMicrotask(() => {
    const activeChip = scroll.querySelector('.notepad-quick-chip.is-active');
    if (!activeChip) return;
    try {
      activeChip.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
    } catch {
      /* ignore */
    }
  });
}

function onNotepadQuickChipClick(notepadId) {
  if (!notepadId) return;
  if (state.activeNotepadId === notepadId && state.view === 'editor') {
    // Already open — jump to content for writing.
    try { els.noteContent?.focus({ preventScroll: false }); }
    catch { els.noteContent?.focus(); }
    return;
  }
  // Selecting a note title opens the pad focused on content (not the title field).
  openNotepadEditor(notepadId, { focusTitle: false });
}

function cloneNoteSnapshot(note) {
  if (!note) return null;
  try {
    return structuredClone(note);
  } catch {
    return JSON.parse(JSON.stringify(note));
  }
}

function selectionCount() {
  return state.selectedIds?.size || 0;
}

function isNoteSelected(noteId) {
  return Boolean(state.selectedIds?.has(noteId));
}

function enterSelectionMode(noteId) {
  closeContextMenu();
  closeFilterMenus();
  state.selectionMode = true;
  state.selectedIds = new Set(noteId ? [noteId] : []);
  updateFilterDockVisibility();
  renderNotesList();
  setStatus(noteId ? 'เลือกแล้ว · แตะรายการอื่นต่อ' : 'โหมดเลือก');
}

function exitSelectionMode({ silent = false } = {}) {
  if (!state.selectionMode && !(state.selectedIds?.size)) return;
  state.selectionMode = false;
  state.selectedIds = new Set();
  updateFilterDockVisibility();
  renderNotesList();
  if (!silent) setStatus('');
}

function toggleNoteSelected(noteId) {
  if (!noteId) return;
  if (!state.selectionMode) {
    enterSelectionMode(noteId);
    return;
  }
  if (state.selectedIds.has(noteId)) state.selectedIds.delete(noteId);
  else state.selectedIds.add(noteId);
  if (state.selectedIds.size === 0) {
    exitSelectionMode({ silent: true });
    return;
  }
  renderSelectionDock();
  // Update card chrome without full list rebuild when possible
  const safeId = String(noteId).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const card = els.notesList?.querySelector(`.note-card[data-note-id="${safeId}"]`);
  if (card) card.classList.toggle('is-selected', isNoteSelected(noteId));
  else renderNotesList();
}

function batchActionsForGroup() {
  if (state.listGroup === NOTE_STATUS.ACTIVE) {
    return [
      { id: 'done', label: 'ทำแล้ว', className: 'primary' },
      { id: 'trash', label: 'ลบ', className: 'danger' },
    ];
  }
  if (state.listGroup === NOTE_STATUS.DONE) {
    return [
      { id: 'restore', label: 'คืนเป็นงาน', className: 'primary' },
      { id: 'trash', label: 'ลบ', className: 'danger' },
    ];
  }
  return [
    { id: 'restore', label: 'กู้คืน', className: 'primary' },
    { id: 'purge', label: 'ลบถาวร', className: 'danger' },
  ];
}

function renderSelectionDock() {
  if (!els.selectionDock) return;
  const n = selectionCount();
  if (els.selectionCountLabel) {
    els.selectionCountLabel.textContent = `${n} รายการ`;
  }
  if (!els.selectionDockActions) return;
  els.selectionDockActions.innerHTML = '';
  batchActionsForGroup().forEach((a) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `selection-dock-btn${a.className ? ` ${a.className}` : ''}`;
    btn.textContent = a.label;
    btn.disabled = n === 0;
    btn.addEventListener('click', () => applyBatchAction(a.id));
    els.selectionDockActions.appendChild(btn);
  });
}

async function applyBatchAction(action) {
  const ids = [...(state.selectedIds || [])];
  if (!ids.length) return;

  if (action === 'trash' && ids.length >= 2) {
    const ok = await showConfirm(`ลบ ${ids.length} รายการไปถังขยะ?`, {
      okLabel: 'ลบ',
      danger: true,
    });
    if (!ok) return;
  }
  if (action === 'purge') {
    const ok = await showConfirm(`ลบถาวร ${ids.length} รายการ? กู้คืนไม่ได้`, {
      okLabel: 'ลบถาวร',
      danger: true,
    });
    if (!ok) return;
  }

  const snapshots = ids.map((id) => cloneNoteSnapshot(getNoteById(id))).filter(Boolean);
  let data = state.notesData;
  let advancedCount = 0;
  let changed = 0;

  if (action === 'purge') {
    ids.forEach((id) => {
      data = purgeNote(id, data);
      changed += 1;
    });
    state.notesData = data;
    autosave();
    exitSelectionMode({ silent: true });
    renderNotesList();
    refreshNoteNotifications();
    setStatus(`ลบถาวร ${changed} รายการ`);
    return;
  }

  for (const id of ids) {
    const note = data.notes.find((n) => n.id === id);
    if (!note) continue;
    let updated = note;
    if (action === 'done') {
      const result = completeOrAdvanceNote(note, markNoteDone);
      updated = result.note;
      if (result.advanced) advancedCount += 1;
    } else if (action === 'trash') {
      updated = moveNoteToTrash(note);
    } else if (action === 'restore') {
      updated =
        state.listGroup === NOTE_STATUS.TRASH
          ? restoreNoteFromTrash(note)
          : markNoteActive(note);
    } else {
      continue;
    }
    data = updateNoteInData(data, updated);
    changed += 1;
  }

  if (!changed) return;

  state.notesData = data;
  autosave();
  exitSelectionMode({ silent: true });
  renderNotesList();
  refreshNoteNotifications();

  const undo = () => {
    let restored = state.notesData;
    snapshots.forEach((snap) => {
      restored = updateNoteInData(restored, snap);
    });
    state.notesData = restored;
    autosave();
    renderNotesList();
    refreshNoteNotifications();
    setStatus('เลิกทำแล้ว');
  };

  if (action === 'done') {
    const msg =
      advancedCount && advancedCount === changed
        ? `เลื่อนรอบถัดไป ${changed} รายการ`
        : advancedCount
          ? `ทำแล้ว ${changed} รายการ (ซ้ำ ${advancedCount})`
          : `ย้ายไปทำแล้ว ${changed} รายการ`;
    setStatus(msg, { undo });
  } else if (action === 'trash') {
    setStatus(`ย้ายไปถังขยะ ${changed} รายการ`, { undo });
  } else {
    setStatus(`กู้คืน ${changed} รายการ`, { undo });
  }
}

function initSelectionDock() {
  els.selectionCancelBtn?.addEventListener('click', () => exitSelectionMode());
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.selectionMode) {
      e.preventDefault();
      exitSelectionMode();
    }
  });
}

function syncFilterMenuChrome(open) {
  document.body.classList.toggle('filter-menu-open', Boolean(open));
}

function closeFilterMenus() {
  ['filterSortMenu', 'filterPriorityMenu', 'filterRecurrenceMenu', 'filterDueMenu'].forEach((key) => {
    const menu = els[key];
    if (menu) menu.hidden = true;
  });
  ['filterSortBtn', 'filterPriorityBtn', 'filterRecurrenceBtn', 'filterDueBtn'].forEach((key) => {
    const btn = els[key];
    if (btn) btn.setAttribute('aria-expanded', 'false');
  });
  if (els.filterDdBackdrop) els.filterDdBackdrop.hidden = true;
  syncFilterMenuChrome(false);
}

function positionFilterMenu(menuEl, btnEl) {
  if (!menuEl || !btnEl) return;
  const rect = btnEl.getBoundingClientRect();
  const gap = 8;
  const vw = window.innerWidth || document.documentElement.clientWidth || 320;
  const alignEnd = menuEl.classList.contains('filter-dd-menu-end');

  menuEl.style.left = '0px';
  menuEl.style.right = 'auto';
  menuEl.style.top = '0px';
  menuEl.style.bottom = 'auto';
  menuEl.hidden = false;

  const menuRect = menuEl.getBoundingClientRect();
  let left = alignEnd ? rect.right - menuRect.width : rect.left;
  left = Math.max(8, Math.min(left, vw - menuRect.width - 8));
  const bottom = Math.max(8, window.innerHeight - rect.top + gap);

  menuEl.style.left = `${Math.round(left)}px`;
  menuEl.style.bottom = `${Math.round(bottom)}px`;
  menuEl.style.top = 'auto';
}

function openFilterMenu(menuEl, btnEl) {
  const wasOpen = menuEl && !menuEl.hidden;
  closeFilterMenus();
  if (!menuEl || !btnEl || wasOpen) return;
  btnEl.setAttribute('aria-expanded', 'true');
  if (els.filterDdBackdrop) els.filterDdBackdrop.hidden = false;
  syncFilterMenuChrome(true);
  positionFilterMenu(menuEl, btnEl);
  clearUiTextSelection();
  requestAnimationFrame(clearUiTextSelection);
}

function fillFilterMenu(menuEl, items) {
  if (!menuEl) return;
  menuEl.innerHTML = '';
  items.forEach((item) => {
    if (item.sep) {
      const sep = document.createElement('div');
      sep.className = 'filter-dd-sep';
      sep.setAttribute('role', 'separator');
      menuEl.appendChild(sep);
      return;
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `filter-dd-item${item.selected ? ' is-selected' : ''}`;
    btn.setAttribute('role', 'option');
    btn.setAttribute('aria-selected', item.selected ? 'true' : 'false');
    const label = document.createElement('span');
    label.textContent = item.label;
    btn.appendChild(label);
    if (item.selected) {
      const check = document.createElement('span');
      check.className = 'filter-dd-item-check';
      check.textContent = '✓';
      btn.appendChild(check);
    }
    btn.addEventListener('click', () => {
      closeFilterMenus();
      item.onSelect?.();
    });
    menuEl.appendChild(btn);
  });
}

function renderSortBar() {
  const opt = SORT_FILTER_OPTIONS.find((o) => o.id === state.sortMode) || SORT_FILTER_OPTIONS[0];
  if (els.filterSortBtn) {
    els.filterSortBtn.textContent = opt.button;
    els.filterSortBtn.classList.toggle('is-active', state.sortMode !== 'updated');
    els.filterSortBtn.title = `กำหนดเวลา · ${opt.label} · กดค้าง = ล่าสุด`;
  }
  fillFilterMenu(
    els.filterSortMenu,
    SORT_FILTER_OPTIONS.map((o) => ({
      label: o.label,
      selected: state.sortMode === o.id,
      onSelect: () => setSortMode(o.id),
    })),
  );
}

function isManualMode() {
  return state.sortMode === 'manual';
}

function persistFilters() {
  state.settings.tagFilterId = state.tagFilterId || null;
  state.settings.priorityFilter = state.priorityFilter || null;
  state.settings.recurrenceFilter = state.recurrenceFilter || null;
  state.settings.dueScope = state.dueScope || null;
  state.settings.sortMode = state.sortMode || 'updated';
  saveSettings(state.settings);
}

function snapshotListViewPrefs() {
  return {
    tagFilterId: state.tagFilterId || null,
    priorityFilter: state.priorityFilter || null,
    recurrenceFilter: state.recurrenceFilter || null,
    dueScope: state.dueScope || null,
    sortMode: state.sortMode || 'updated',
  };
}

function sameListViewPrefs(a, b) {
  return (
    a.tagFilterId === b.tagFilterId &&
    a.priorityFilter === b.priorityFilter &&
    a.recurrenceFilter === b.recurrenceFilter &&
    a.dueScope === b.dueScope &&
    a.sortMode === b.sortMode
  );
}

function restoreListViewPrefs(snap) {
  if (!snap) return;
  state.tagFilterId = snap.tagFilterId;
  state.priorityFilter = snap.priorityFilter;
  state.recurrenceFilter = snap.recurrenceFilter;
  state.dueScope = snap.dueScope;
  state.sortMode = snap.sortMode || 'updated';
  persistFilters();
  renderNotesList();
}

/** Apply list filter/sort change with Undo (bottom-left ↩). */
function commitListViewChange(mutator, statusMsg, { silent = false } = {}) {
  const prev = snapshotListViewPrefs();
  mutator();
  const next = snapshotListViewPrefs();
  if (sameListViewPrefs(prev, next)) return false;
  persistFilters();
  renderNotesList();
  if (silent) return true;
  const text = String(statusMsg || 'อัปเดตตัวกรอง').trim();
  if (!text) return true;
  setStatus(text, {
    undo: () => {
      restoreListViewPrefs(prev);
      setStatus('เลิกทำตัวกรองแล้ว');
    },
  });
  return true;
}

/** Restore last filters from settings; drop stale tag ids. */
function applySavedFilters() {
  const s = state.settings || loadSettings();
  const tags = state.notesData?.tags || [];
  const tagIds = new Set(tags.map((t) => t.id));
  let tagId = null;
  if (s.tagFilterId === TAG_FILTER_UNTAGGED) tagId = TAG_FILTER_UNTAGGED;
  else if (s.tagFilterId && tagIds.has(s.tagFilterId)) tagId = s.tagFilterId;
  state.tagFilterId = tagId;
  state.priorityFilter = s.priorityFilter || null;
  state.recurrenceFilter = normalizeRecurrenceFilter(s.recurrenceFilter);
  state.dueScope = normalizeDueScope(s.dueScope);
  // Keep settings in sync if a deleted tag was dropped
  if (s.tagFilterId && s.tagFilterId !== TAG_FILTER_UNTAGGED && !tagId) {
    state.settings.tagFilterId = null;
    saveSettings(state.settings);
  }
}

function setSortMode(mode) {
  const opt = SORT_FILTER_OPTIONS.find((o) => o.id === mode);
  const label = opt?.label || mode;
  commitListViewChange(() => {
    state.sortMode = mode;
  }, `เรียง · ${label}`);
}

function countNotesByDueScope(notes, scope) {
  return filterNotesByDueScope(notes, scope).length;
}

function renderDueScopeBar() {
  const current = normalizeDueScope(state.dueScope);
  const opt = DUE_SCOPE_OPTIONS.find((o) => o.id === current);
  const isFiltered = Boolean(current);
  if (els.filterDueBtn) {
    els.filterDueBtn.textContent = isFiltered && opt ? opt.label : 'กำหนด';
    els.filterDueBtn.classList.toggle('is-active', isFiltered);
    els.filterDueBtn.title = isFiltered && opt
      ? `กำหนด · ${opt.label} · กดค้าง = ทั้งหมด`
      : 'กำหนด · กดค้าง = ทั้งหมด';
  }
  const groupNotes = notesForCurrentGroup();
  fillFilterMenu(
    els.filterDueMenu,
    DUE_SCOPE_OPTIONS.map((o) => {
      let label = o.label;
      if (o.id) {
        const n = countNotesByDueScope(groupNotes, o.id);
        if (n) label = `${o.label} (${n})`;
      }
      return {
        label,
        selected: current === o.id,
        onSelect: () => {
          const label = o.id && DUE_SCOPE_OPTIONS.find((x) => x.id === o.id)?.label;
          commitListViewChange(() => {
            state.dueScope = o.id;
          }, label ? `กำหนด · ${label}` : 'กำหนด · ทั้งหมด');
        },
      };
    }),
  );
}

function renderPriorityFilterBar() {
  const current = state.priorityFilter || null;
  const opt = PRIORITY_OPTIONS.find((o) => o.id === current);
  if (els.filterPriorityBtn) {
    els.filterPriorityBtn.textContent = opt ? opt.short : 'ความสำคัญ';
    els.filterPriorityBtn.classList.toggle('is-active', Boolean(current));
    els.filterPriorityBtn.title = opt
      ? `ความสำคัญ · ${opt.label} · กดค้าง = ทั้งหมด`
      : 'ความสำคัญ · กดค้าง = ทั้งหมด';
  }
  const items = [
    {
      label: 'ทั้งหมด',
      selected: !current,
      onSelect: () => {
        commitListViewChange(() => {
          state.priorityFilter = null;
        }, 'ความสำคัญ · ทั้งหมด');
      },
    },
    ...PRIORITY_OPTIONS.map((o) => ({
      label: o.label,
      selected: current === o.id,
      onSelect: () => {
        commitListViewChange(() => {
          state.priorityFilter = o.id;
        }, `ความสำคัญ · ${o.label}`);
      },
    })),
  ];
  fillFilterMenu(els.filterPriorityMenu, items);
}

function priorityBadgeHtml(note) {
  const priority = notePriority(note);
  if (priority === NOTE_PRIORITY.NORMAL || state.listGroup !== NOTE_STATUS.ACTIVE) return '';
  return `<span class="priority-badge priority-${priority}">${escapeHtml(priorityLabel(priority, { short: true }))}</span>`;
}

function renderEditorPriority() {
  if (!els.editorPriority) return;
  els.editorPriority.innerHTML = '';
  const note = getActiveNote();
  if (!note) return;

  const current = notePriority(note);
  PRIORITY_OPTIONS.forEach((opt) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = `priority-chip priority-${opt.id}${current === opt.id ? ' active' : ''}`;
    chip.textContent = opt.label;
    chip.addEventListener('click', () => setActiveNotePriority(opt.id));
    els.editorPriority.appendChild(chip);
  });
}

function setActiveNotePriority(priority) {
  const note = getActiveNote();
  if (!note) return;
  const updated = updateNote(note, { priority });
  state.notesData = updateNoteInData(state.notesData, updated);
  autosave();
  renderEditorPriority();
}

function getMonthPresets() {
  return normalizeMonthPresets(state.settings?.notifyMonthPresets);
}

function fillSelectOptions(select, options, preferredValue) {
  if (!select) return;
  const cur = preferredValue !== undefined ? preferredValue : select.value;
  select.innerHTML = '';
  options.forEach((item) => {
    const opt = document.createElement('option');
    opt.value = item.id == null ? '' : String(item.id);
    opt.textContent = item.label;
    select.appendChild(opt);
  });
  const values = new Set([...select.options].map((o) => o.value));
  if (cur != null && cur !== '' && !values.has(String(cur))) {
    const opt = document.createElement('option');
    opt.value = String(cur);
    const months = monthIntervalFromId(cur);
    opt.textContent = months ? `ทุก ${months} เดือน` : String(cur);
    select.appendChild(opt);
  }
  if (cur != null && cur !== undefined) {
    select.value = String(cur);
  }
}

function refreshScheduleSelectOptions() {
  const presets = getMonthPresets();
  const notifyOpts = buildNotifyRepeatSelectOptions(presets);
  const recurOpts = buildRecurrenceSelectOptions(presets);
  fillSelectOptions(els.noteNotifyRepeat, notifyOpts, els.noteNotifyRepeat?.value || 'none');
  fillSelectOptions(els.aiNoteDraftNotifyRepeat, notifyOpts, els.aiNoteDraftNotifyRepeat?.value || 'none');
  fillSelectOptions(els.aiNoteDraftRecurrence, recurOpts, els.aiNoteDraftRecurrence?.value || '');
}

/** If recurrence / notify-repeat needs an anchor and schedule is empty → today 09:00. */
function ensureAiScheduleAnchor() {
  if (!els.aiNoteDraftSchedule) return;
  if (els.aiNoteDraftSchedule.value) return;
  const recurrence = normalizeRecurrence(els.aiNoteDraftRecurrence?.value);
  const notifyRepeat = normalizeNotifyRepeat(els.aiNoteDraftNotifyRepeat?.value);
  if (!recurrence && notifyRepeat === 'none') return;
  els.aiNoteDraftSchedule.value = defaultDatetimeLocalValue();
  syncAiScheduleDisplay();
}

function renderEditorRecurrence() {
  if (!els.editorRecurrence) return;
  els.editorRecurrence.innerHTML = '';
  const note = getActiveNote();
  if (!note) return;

  const current = normalizeRecurrence(note.recurrence);
  const options = buildRecurrenceChipOptions(getMonthPresets());
  // Keep a custom everyNmo chip visible if not in presets.
  if (current && !options.some((o) => o.id === current)) {
    const months = monthIntervalFromId(current);
    if (months) {
      options.splice(options.length - 1, 0, {
        id: current,
        label: `ทุก ${months} เดือน`,
        short: `${months} ด.`,
      });
    }
  }
  options.forEach((opt) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = `recurrence-chip${current === opt.id ? ' active' : ''}`;
    chip.textContent = opt.label;
    chip.addEventListener('click', () => setActiveNoteRecurrence(opt.id));
    els.editorRecurrence.appendChild(chip);
  });
}

function setActiveNoteRecurrence(recurrence) {
  const note = getActiveNote();
  if (!note) return;
  const nextRecurrence = normalizeRecurrence(recurrence);
  const patch = { recurrence: nextRecurrence };
  // Choosing a repeat without a date → default to today 09:00 (มาตรฐานแจ้งเตือน).
  if (nextRecurrence && !fromDatetimeLocalValue(els.noteSchedule.value) && !note.scheduledAt) {
    const local = defaultDatetimeLocalValue();
    els.noteSchedule.value = local;
    patch.scheduledAt = fromDatetimeLocalValue(local);
  }
  const updated = updateNote(note, patch);
  state.notesData = updateNoteInData(state.notesData, updated);
  autosave();
  renderEditorRecurrence();
}

function renderRecurrenceFilterBar() {
  const current = normalizeRecurrenceFilter(state.recurrenceFilter);
  const filterOptions = buildRecurrenceFilterOptions(getMonthPresets());
  const opt = filterOptions.find((o) => o.id === current);
  const isFiltered = Boolean(current);
  if (els.filterRecurrenceBtn) {
    els.filterRecurrenceBtn.textContent = isFiltered && opt ? opt.label : 'การซ้ำ';
    els.filterRecurrenceBtn.classList.toggle('is-active', isFiltered);
    els.filterRecurrenceBtn.title = isFiltered && opt
      ? `การซ้ำ · ${opt.label} · กดค้าง = ทั้งหมด`
      : 'การซ้ำ · กดค้าง = ทั้งหมด';
  }
  const groupNotes = notesForCurrentGroup();
  fillFilterMenu(
    els.filterRecurrenceMenu,
    filterOptions.map((o) => {
      let label = o.label;
      if (o.id) {
        const n = countNotesByRecurrence(groupNotes, o.id);
        if (n) label = `${o.label} (${n})`;
      }
      return {
        label,
        selected: current === o.id,
        onSelect: () => {
          const label = o.id
            ? filterOptions.find((x) => x.id === o.id)?.label
            : 'ทั้งหมด';
          commitListViewChange(() => {
            state.recurrenceFilter = o.id;
          }, `การซ้ำ · ${label || 'ทั้งหมด'}`);
        },
      };
    }),
  );
}

/** Tags in saved filter-bar order (unknown ids appended). */
function orderedFilterTags() {
  const tags = state.notesData.tags || [];
  const order = Array.isArray(state.settings.tagOrder) ? state.settings.tagOrder : [];
  if (!order.length) return tags.slice();
  const byId = new Map(tags.map((tag) => [tag.id, tag]));
  const out = [];
  order.forEach((id) => {
    if (byId.has(id)) {
      out.push(byId.get(id));
      byId.delete(id);
    }
  });
  byId.forEach((tag) => out.push(tag));
  return out;
}

function persistTagOrder(ids) {
  state.settings.tagOrder = ids.slice();
  saveSettings(state.settings);
}

function closeTagBarMenu() {
  closeContextMenu();
}

function enableTagReorderMode() {
  state.tagReorderMode = true;
  setStatus('จัดลำดับแท็กได้ในตั้งค่า');
  openTagManager();
  state.tagReorderMode = false;
}

function disableTagReorderMode() {
  if (!state.tagReorderMode) return;
  state.tagReorderMode = false;
}

function openTagBarMenu(tagId) {
  const tag = tagId ? (state.notesData.tags || []).find((t) => t.id === tagId) : null;
  const items = [];

  items.push({
    id: 'add',
    label: 'เพิ่มแท็ก',
    action: () => openTagManager(),
  });

  if (tag) {
    items.push({
      id: 'delete',
      label: `ลบแท็ก “${tag.name}”`,
      danger: true,
      action: async () => {
        const ok = await showConfirm(`ลบแท็ก "${tag.name}"?`, { okLabel: 'ลบ', danger: true });
        if (!ok) return;
        if (state.tagFilterId === tag.id) {
          state.tagFilterId = null;
          persistFilters();
        }
        commitData(deleteTag(state.notesData, tag.id));
        setStatus('ลบแท็กแล้ว');
      },
    });
  }

  items.push({
    id: 'manage',
    label: 'จัดการแท็กทั้งหมด',
    action: () => openTagManager(),
  });

  state.contextNoteId = null;
  els.noteContextMenu.innerHTML = '';
  items.forEach((item) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `context-menu-item${item.danger ? ' danger' : ''}`;
    btn.textContent = item.label;
    btn.addEventListener('click', () => {
      closeTagBarMenu();
      item.action();
    });
    els.noteContextMenu.appendChild(btn);
  });

  if (els.noteContextOverlay) els.noteContextOverlay.hidden = false;
  positionContextMenu(els.noteContextMenu);
  clearUiTextSelection();
}

function renderTagFilterBar() {
  /* Dock tag button retired — floating tag icons handle filtering. */
}

function initFilterDock() {
  const bindings = [
    [
      els.filterDueBtn,
      els.filterDueMenu,
      () => {
        if (!normalizeDueScope(state.dueScope)) {
          setStatus('กำหนด · ทั้งหมดอยู่แล้ว');
          return;
        }
        commitListViewChange(() => {
          state.dueScope = null;
        }, 'กำหนด · ทั้งหมด');
      },
    ],
    [
      els.filterSortBtn,
      els.filterSortMenu,
      () => {
        if (state.sortMode === 'updated') {
          setStatus('เรียงล่าสุดอยู่แล้ว');
          return;
        }
        setSortMode('updated');
      },
    ],
    [
      els.filterPriorityBtn,
      els.filterPriorityMenu,
      () => {
        if (!state.priorityFilter) {
          setStatus('ความสำคัญ · ทั้งหมดอยู่แล้ว');
          return;
        }
        commitListViewChange(() => {
          state.priorityFilter = null;
        }, 'ความสำคัญ · ทั้งหมด');
      },
    ],
    [
      els.filterRecurrenceBtn,
      els.filterRecurrenceMenu,
      () => {
        if (!normalizeRecurrenceFilter(state.recurrenceFilter)) {
          setStatus('การซ้ำ · ทั้งหมดอยู่แล้ว');
          return;
        }
        commitListViewChange(() => {
          state.recurrenceFilter = null;
        }, 'การซ้ำ · ทั้งหมด');
      },
    ],
  ];

  bindings.forEach(([btn, menu, resetFn]) => {
    if (!btn || !menu) return;
    let suppressClick = false;
    let openedByPointer = false;
    let timer = null;
    let pointerId = null;
    let startX = 0;
    let startY = 0;
    let moved = false;
    const LONG_MS = 420;
    const MOVE_PX = 12;

    const clearTimer = () => {
      clearTimeout(timer);
      timer = null;
    };

    const detachWindow = () => {
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onWinUp, true);
      window.removeEventListener('pointercancel', onWinUp, true);
    };

    const onMove = (e) => {
      if (pointerId == null || e.pointerId !== pointerId) return;
      if (Math.hypot(e.clientX - startX, e.clientY - startY) > MOVE_PX) {
        moved = true;
        clearTimer();
      }
    };

    const onWinUp = (e) => {
      if (pointerId == null || e.pointerId !== pointerId) return;
      const wasMoved = moved;
      const longPressed = suppressClick;
      clearTimer();
      pointerId = null;
      detachWindow();
      if (longPressed || wasMoved) return;
      const r = btn.getBoundingClientRect();
      const pad = 10;
      if (
        e.clientX < r.left - pad ||
        e.clientX > r.right + pad ||
        e.clientY < r.top - pad ||
        e.clientY > r.bottom + pad
      ) {
        return;
      }
      openedByPointer = true;
      openFilterMenu(menu, btn);
    };

    btn.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      clearTimer();
      detachWindow();
      pointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      moved = false;
      openedByPointer = false;
      // Do not setPointerCapture — on iOS it often swallows the following click.
      window.addEventListener('pointermove', onMove, true);
      window.addEventListener('pointerup', onWinUp, true);
      window.addEventListener('pointercancel', onWinUp, true);
      timer = setTimeout(() => {
        timer = null;
        suppressClick = true;
        openedByPointer = true;
        btn.classList.add('is-filter-reset');
        closeFilterMenus();
        resetFn();
        if (navigator.vibrate) {
          try {
            navigator.vibrate(12);
          } catch {
            /* ignore */
          }
        }
        setTimeout(() => btn.classList.remove('is-filter-reset'), 220);
      }, LONG_MS);
    });

    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (openedByPointer) {
        openedByPointer = false;
        suppressClick = false;
        return;
      }
      if (suppressClick) {
        suppressClick = false;
        return;
      }
      openFilterMenu(menu, btn);
    });
  });

  els.filterDdBackdrop?.addEventListener('click', closeFilterMenus);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeFilterMenus();
  });
}

/**
 * Long-press: menu (no move) or drag-reorder (move, tag chips only).
 * @param {HTMLElement} chip
 * @param {string|null} tagId null = "ทั้งหมด"
 */
function bindTagChipGestures(chip, tagId) {
  const LONG_MS = 420;
  const MOVE_PX = 10;
  let timer = null;
  let armed = false;
  let dragging = false;
  let startX = 0;
  let startY = 0;
  let pointerId = null;
  let suppressClick = false;

  const clearTimer = () => {
    clearTimeout(timer);
    timer = null;
  };

  chip.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    armed = false;
    dragging = false;
    suppressClick = false;
    startX = e.clientX;
    startY = e.clientY;
    pointerId = e.pointerId;
    clearTimer();
    // In reorder mode, tag chips arm immediately for drag
    const armDelay = state.tagReorderMode && tagId ? 0 : LONG_MS;
    timer = setTimeout(() => {
      armed = true;
      chip.classList.add('is-tag-drag-armed');
      if (armDelay > 0) {
        try {
          if (navigator.vibrate) navigator.vibrate(10);
        } catch (_) {}
      }
    }, armDelay);
  });

  chip.addEventListener('pointermove', (e) => {
    if (pointerId == null || e.pointerId !== pointerId) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (!armed && !dragging) {
      if (Math.hypot(dx, dy) > MOVE_PX) clearTimer();
      return;
    }
    // Only tag chips (not ทั้งหมด) can drag-reorder
    if (armed && !dragging && tagId && Math.abs(dx) > MOVE_PX) {
      dragging = true;
      suppressClick = true;
      chip.classList.add('is-tag-dragging');
      chip.classList.remove('is-tag-drag-armed');
      try {
        chip.setPointerCapture(e.pointerId);
      } catch (_) {}
    }
    if (!dragging || !els.tagFilterBar) return;
    e.preventDefault();
    const x = e.clientX;
    const chips = [...els.tagFilterBar.querySelectorAll('.tag-filter-chip[data-tag-id]')];
    let beforeId = null;
    for (const other of chips) {
      if (other === chip) continue;
      const r = other.getBoundingClientRect();
      const mid = r.left + r.width / 2;
      if (x < mid) {
        beforeId = other.dataset.tagId;
        break;
      }
    }
    const currentBefore = chip.nextElementSibling?.dataset?.tagId || null;
    if (beforeId !== currentBefore) {
      if (beforeId) {
        const target = els.tagFilterBar.querySelector(`[data-tag-id="${beforeId}"]`);
        if (target) els.tagFilterBar.insertBefore(chip, target);
      } else {
        els.tagFilterBar.appendChild(chip);
      }
    }
  });

  const end = (e) => {
    if (pointerId == null || (e && e.pointerId != null && e.pointerId !== pointerId)) return;
    const wasArmed = armed;
    const wasDragging = dragging;
    clearTimer();
    chip.classList.remove('is-tag-drag-armed', 'is-tag-dragging');
    if (wasDragging) {
      const ids = [...els.tagFilterBar.querySelectorAll('.tag-filter-chip[data-tag-id]')].map(
        (el) => el.dataset.tagId,
      );
      persistTagOrder(ids);
      renderTagManager();
      suppressClick = true;
    } else if (wasArmed) {
      // Long-press without drag → config menu (skip while actively reordering a tag chip)
      if (!(state.tagReorderMode && tagId)) {
        suppressClick = true;
        openTagBarMenu(tagId);
      }
    }
    pointerId = null;
    armed = false;
    dragging = false;
    if (suppressClick) {
      setTimeout(() => {
        suppressClick = false;
      }, 0);
    }
  };

  chip.addEventListener('pointerup', end);
  chip.addEventListener('pointercancel', end);
  chip.addEventListener(
    'click',
    (e) => {
      if (suppressClick) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true,
  );
}

function scheduleBadgeHtml(note) {
  if (state.listGroup !== NOTE_STATUS.ACTIVE) return '';
  const recur = recurrenceLabel(note.recurrence, { short: true });
  if (!note.scheduledAt && !recur) return '';
  if (!note.scheduledAt) {
    return `<span class="schedule-badge upcoming">${escapeHtml(recur)}</span>`;
  }
  const status = getScheduleStatus(note.scheduledAt);
  const rel = relativeDayLabel(note.scheduledAt);
  const date = shortDate(note.scheduledAt);
  const prefix = recur ? `${escapeHtml(recur)} · ` : '';
  return `<span class="schedule-badge ${status}">${prefix}${escapeHtml(rel)} · ${escapeHtml(date)}</span>`;
}

/** Compact proximity cell for list row (right column) — legacy 3-col layout. */
function proximityCellHtml(note) {
  if (state.listGroup !== NOTE_STATUS.ACTIVE || !note.scheduledAt) {
    return `<div class="card-col card-col-due is-empty" aria-hidden="true"></div>`;
  }
  const prox = scheduleProximity(note.scheduledAt);
  if (prox.level === 'none' || !prox.label) {
    return `<div class="card-col card-col-due is-empty" aria-hidden="true"></div>`;
  }
  return `
    <div class="card-col card-col-due due-${escapeHtml(prox.level)}" title="${escapeHtml(relativeDayLabel(note.scheduledAt))}">
      <span class="due-count">${escapeHtml(prox.label)}</span>
    </div>
  `;
}

/** Short label for floating circular tag icons. */
function tagAbbrev(name) {
  const t = String(name || '').trim();
  if (!t) return '?';
  if (/^[A-Za-z0-9]/.test(t)) {
    const compact = t.replace(/[^A-Za-z0-9]/g, '');
    return (compact.slice(0, 2) || t.slice(0, 2)).toUpperCase();
  }
  return t.slice(0, 2);
}

let iconPickerTarget = null; // { type: 'tag'|'priority', id: string, label: string }

function getPriorityIcons() {
  return normalizePriorityIcons(state.settings?.priorityIcons || DEFAULT_PRIORITY_ICONS);
}

function getCardDisplay() {
  return normalizeCardDisplay(state.settings?.cardDisplay || DEFAULT_CARD_DISPLAY);
}

function metaShowsText(mode) {
  return mode === 'text' || mode === 'both';
}
function metaShowsIcon(mode) {
  return mode === 'icon' || mode === 'both';
}

function priorityIconColor(prio) {
  const display = getCardDisplay();
  const defaults = normalizePriorityColors(state.settings.priorityColors);
  if (display.iconColorMode === 'custom') {
    const custom = display.priorityIconColors?.[prio];
    if (custom) return custom;
  }
  return defaults[prio] || defaults.normal;
}

function cardLeadingIconHtml(note, tags) {
  const display = getCardDisplay();
  if (!display.leadIcon) return '';
  const firstTag = (tags || [])[0];
  const prio = notePriority(note);
  const prioIcons = getPriorityIcons();
  if (firstTag) {
    const iconId = normalizeIconId(firstTag.icon || bestIconForLabel(firstTag.name), 'doc');
    const color = safeTagColor(firstTag.color);
    return `<span class="card-lead-icon" style="--lead:${color}" title="${escapeHtml(firstTag.name)}">${iconSvg(iconId, { size: 16, className: 'card-lead-svg' })}</span>`;
  }
  const iconId = prioIcons[prio] || DEFAULT_PRIORITY_ICONS[prio] || 'circle';
  const color = priorityIconColor(prio);
  return `<span class="card-lead-icon is-prio" style="--lead:${color}" title="${escapeHtml(priorityLabel(prio))}">${iconSvg(iconId, { size: 16, className: 'card-lead-svg' })}</span>`;
}

function closeIconPicker() {
  iconPickerTarget = null;
  if (els.iconPickerOverlay) els.iconPickerOverlay.hidden = true;
}

function fillIconPickerGrid(host, icons, selectedId) {
  if (!host) return;
  host.innerHTML = icons
    .map((icon) => {
      const on = icon.id === selectedId ? ' is-on' : '';
      return `<button type="button" class="icon-pick-btn${on}" data-icon-id="${icon.id}" title="${escapeHtml(icon.label)}" aria-label="${escapeHtml(icon.label)}" aria-pressed="${icon.id === selectedId ? 'true' : 'false'}">${iconSvg(icon.id, { size: 20, className: 'icon-pick-svg' })}<span class="icon-pick-label">${escapeHtml(icon.label)}</span></button>`;
    })
    .join('');
}

function openIconPicker(target) {
  iconPickerTarget = target;
  if (!els.iconPickerOverlay) return;
  const label = target.label || '';
  const selected = normalizeIconId(target.iconId, 'doc');
  if (els.iconPickerTitle) {
    els.iconPickerTitle.textContent =
      target.type === 'priority' ? `ไอคอน · ${label}` : `ไอคอนแท็ก · ${label || 'แท็ก'}`;
  }
  if (els.iconPickerHint) {
    els.iconPickerHint.textContent = label
      ? `แนะนำจากชื่อ「${label}」`
      : 'ไอคอนที่แนะนำ';
  }
  const suggest = suggestIconsForLabel(label, { limit: 8 });
  fillIconPickerGrid(els.iconPickerSuggest, suggest, selected);
  fillIconPickerGrid(els.iconPickerAll, allIcons(), selected);
  els.iconPickerOverlay.hidden = false;
}

function applyPickedIcon(iconId) {
  if (!iconPickerTarget) return;
  const id = normalizeIconId(iconId, 'doc');
  if (iconPickerTarget.type === 'tag') {
    commitData(setTagIcon(state.notesData, iconPickerTarget.id, id));
  } else if (iconPickerTarget.type === 'priority') {
    const next = { ...getPriorityIcons(), [iconPickerTarget.id]: id };
    state.settings.priorityIcons = normalizePriorityIcons(next);
    saveSettings(state.settings);
    renderPriorityIconSettings();
    renderNotesList();
  }
  closeIconPicker();
}


function applyCardDisplaySettingsUi() {
  const display = getCardDisplay();
  state.settings.cardDisplay = display;
  els.cardLeadIconSeg?.querySelectorAll('[data-card-lead]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.cardLead === (display.leadIcon ? '1' : '0'));
  });
  ['tag', 'priority', 'due', 'recurrence'].forEach((key) => {
    const seg = document.querySelector(`[data-card-meta="${key}"]`);
    seg?.querySelectorAll('[data-meta-show]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.metaShow === display[key]);
    });
  });
  els.cardIconColorSeg?.querySelectorAll('[data-icon-color-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.iconColorMode === display.iconColorMode);
  });
  if (els.cardIconColorCustom) {
    els.cardIconColorCustom.hidden = display.iconColorMode !== 'custom';
  }
  const defaults = normalizePriorityColors(state.settings.priorityColors);
  els.priorityIconColorGrid?.querySelectorAll('[data-prio-icon-color]').forEach((input) => {
    const key = input.dataset.prioIconColor;
    input.value = display.priorityIconColors?.[key] || defaults[key] || '#8b929a';
  });
}

function persistCardDisplayPatch(patch) {
  const next = normalizeCardDisplay({ ...getCardDisplay(), ...patch });
  state.settings.cardDisplay = next;
  saveSettings(state.settings);
  applyCardDisplaySettingsUi();
  renderNotesList();
}

function renderPriorityIconSettings() {
  const grid = els.priorityIconGrid;
  if (!grid) return;
  const icons = getPriorityIcons();
  grid.innerHTML = PRIORITY_OPTIONS.map((opt) => {
    const iconId = icons[opt.id] || DEFAULT_PRIORITY_ICONS[opt.id];
    return `<button type="button" class="priority-icon-row" data-priority-icon="${opt.id}" title="เลือกไอคอน ${escapeHtml(opt.label)}">
      <span class="priority-icon-swatch">${iconSvg(iconId, { size: 18 })}</span>
      <span class="priority-icon-name">${escapeHtml(opt.label)}</span>
      <span class="priority-icon-chev">›</span>
    </button>`;
  }).join('');
}

/**
 * Inside-card meta: tag · priority · recurrence · due as plain colored text,
 * horizontal, top-right — no hang badges.
 */
function cardMetaInlineHtml(note, tags) {
  if (state.listGroup !== NOTE_STATUS.ACTIVE) return '';
  const display = getCardDisplay();
  const parts = [];
  const firstTag = (tags || [])[0];
  if (firstTag && display.tag !== 'off') {
    const color = safeTagColor(firstTag.color);
    const iconId = normalizeIconId(firstTag.icon || bestIconForLabel(firstTag.name), 'doc');
    const iconPart = metaShowsIcon(display.tag)
      ? `<span class="meta-ico" aria-hidden="true">${iconSvg(iconId, { size: 12, className: 'meta-ico-svg' })}</span>`
      : '';
    const textPart = metaShowsText(display.tag)
      ? `<span class="meta-txt">${escapeHtml(firstTag.name)}</span>`
      : '';
    parts.push(
      `<span class="meta-bit meta-tag" style="--tag:${color}" title="${escapeHtml(firstTag.name)}">${iconPart}${textPart}</span>`,
    );
  }
  const priority = notePriority(note);
  if (priority !== NOTE_PRIORITY.NORMAL && display.priority !== 'off') {
    const prioIcons = getPriorityIcons();
    const iconId = prioIcons[priority] || DEFAULT_PRIORITY_ICONS[priority] || 'circle';
    const color = priorityIconColor(priority);
    const iconPart = metaShowsIcon(display.priority)
      ? `<span class="meta-ico" style="color:${color}" aria-hidden="true">${iconSvg(iconId, { size: 12, className: 'meta-ico-svg' })}</span>`
      : '';
    const textPart = metaShowsText(display.priority)
      ? `<span class="meta-txt">${escapeHtml(priorityLabel(priority, { short: true }))}</span>`
      : '';
    parts.push(
      `<span class="meta-bit meta-prio priority-${escapeHtml(priority)}" style="--prio-meta:${color}" title="${escapeHtml(priorityLabel(priority))}">${iconPart}${textPart}</span>`,
    );
  }
  const recur = recurrenceLabel(note.recurrence, { short: true });
  if (recur && display.recurrence !== 'off') {
    const iconPart = metaShowsIcon(display.recurrence)
      ? `<span class="meta-ico" aria-hidden="true">${iconSvg('clock', { size: 12, className: 'meta-ico-svg' })}</span>`
      : '';
    const textPart = metaShowsText(display.recurrence)
      ? `<span class="meta-txt">${escapeHtml(recur)}</span>`
      : '';
    parts.push(
      `<span class="meta-bit meta-recur" title="ทำซ้ำ">${iconPart}${textPart}</span>`,
    );
  }
  if (note.scheduledAt && display.due !== 'off') {
    const prox = scheduleProximity(note.scheduledAt);
    if (prox.level !== 'none' && prox.label) {
      const tip = relativeDayLabel(note.scheduledAt);
      const iconPart = metaShowsIcon(display.due)
        ? `<span class="meta-ico" aria-hidden="true">${iconSvg('calendar', { size: 12, className: 'meta-ico-svg' })}</span>`
        : '';
      const textPart = metaShowsText(display.due)
        ? `<span class="meta-txt">${escapeHtml(prox.label)}</span>`
        : '';
      parts.push(
        `<span class="meta-bit meta-due due-${escapeHtml(prox.level)}" title="${escapeHtml(tip)}">${iconPart}${textPart}</span>`,
      );
    }
  }
  if (!parts.length) return '';
  return `<div class="card-meta-inline">${parts.join('')}</div>`;
}

function renderFloatTagIcons() {
  const rail = els.floatTagRail;
  const host = els.floatTagIcons;
  if (!rail || !host) return;
  const show =
    state.view === 'list' &&
    !isNoteMode() &&
    !state.selectionMode &&
    state.listGroup === NOTE_STATUS.ACTIVE &&
    els.filterDock &&
    !els.filterDock.hidden;
  if (!show) {
    rail.hidden = true;
    host.innerHTML = '';
    return;
  }
  rail.hidden = false;
  const tags = orderedFilterTags();
  const currentId = state.tagFilterId || null;
  const allActive = !currentId ? ' is-active' : '';
  const noneActive = currentId === TAG_FILTER_UNTAGGED ? ' is-active' : '';
  const mid = tags
    .slice(0, 8)
    .map((tag) => {
      const active = currentId === tag.id ? ' is-active' : '';
      const iconId = normalizeIconId(tag.icon || bestIconForLabel(tag.name), 'doc');
      const glyph = iconSvg(iconId, { size: 15, className: 'float-tag-svg' });
      return `<button type="button" class="float-tag-icon has-svg${active}" data-float-tag-id="${escapeHtml(tag.id)}" title="${escapeHtml(tag.name)}" aria-label="แท็ก ${escapeHtml(tag.name)}" aria-pressed="${currentId === tag.id ? 'true' : 'false'}" style="--tag:${safeTagColor(tag.color)}">${glyph}</button>`;
    })
    .join('');
  host.innerHTML = `
    <button type="button" class="float-tag-icon is-edge${allActive}" data-float-tag-id="all" title="แท็กทั้งหมด" aria-label="แท็กทั้งหมด" aria-pressed="${!currentId ? 'true' : 'false'}">ทั้งหมด</button>
    ${mid}
    <button type="button" class="float-tag-icon is-edge${noneActive}" data-float-tag-id="${TAG_FILTER_UNTAGGED}" title="ไม่มีแท็ก" aria-label="ไม่มีแท็ก" aria-pressed="${currentId === TAG_FILTER_UNTAGGED ? 'true' : 'false'}">ไม่มีแท็ก</button>
  `;
}

function applyFloatTagFilter(tagId) {
  if (!tagId || state.selectionMode) return;
  if (state.listGroup !== NOTE_STATUS.ACTIVE) return;
  if (tagId === 'all') {
    if (!state.tagFilterId) return;
    commitListViewChange(() => {
      state.tagFilterId = null;
    }, '', { silent: true });
    return;
  }
  if (tagId === TAG_FILTER_UNTAGGED) {
    if (state.tagFilterId === TAG_FILTER_UNTAGGED) {
      commitListViewChange(() => {
        state.tagFilterId = null;
      }, '', { silent: true });
      return;
    }
    commitListViewChange(() => {
      state.tagFilterId = TAG_FILTER_UNTAGGED;
    }, '', { silent: true });
    return;
  }
  applyTagFilterFromCard(tagId);
}

function tagsCellHtml(tags) {
  if (!tags.length) {
    return `
      <div class="card-col card-col-tags is-empty" aria-hidden="true">
        <span class="card-tag-name is-muted">—</span>
      </div>
    `;
  }
  const names = tags
    .slice(0, 2)
    .map((tag) => {
      const active = state.tagFilterId === tag.id ? ' is-filter-active' : '';
      return `<button type="button" class="card-tag-name${active}" data-tag-id="${escapeHtml(tag.id)}" style="--tag:${safeTagColor(tag.color)}" title="กรองแท็ก ${escapeHtml(tag.name)}">${escapeHtml(tag.name)}</button>`;
    })
    .join('');
  const more = tags.length > 2 ? `<span class="card-tag-more">+${tags.length - 2}</span>` : '';
  return `<div class="card-col card-col-tags">${names}${more}</div>`;
}

function tagsInlineHtml(tags) {
  if (!tags.length) return '';
  const chips = tags
    .slice(0, 3)
    .map((tag) => {
      const active = state.tagFilterId === tag.id ? ' is-filter-active' : '';
      return `<button type="button" class="card-tag-inline${active}" data-tag-id="${escapeHtml(tag.id)}" style="--tag:${safeTagColor(tag.color)}" title="กรองแท็ก ${escapeHtml(tag.name)}">${escapeHtml(tag.name)}</button>`;
    })
    .join('');
  const more = tags.length > 3 ? `<span class="card-tag-more">+${tags.length - 3}</span>` : '';
  return `<div class="card-tags-inline">${chips}${more}</div>`;
}

function syncTitlesOnlyListClass() {
  const titlesOnly = state.settings.listShowContent !== true;
  const compactWork = !isNoteMode();
  els.notesList?.classList.toggle('notes-list--titles', titlesOnly);
  els.notesList?.classList.toggle('notes-list--compact', compactWork);
  document.body.classList.toggle('list-titles-only', titlesOnly);
}

/** Tap left tag column → filter list by that tag (tap again to clear). */
function applyTagFilterFromCard(tagId) {
  if (!tagId || state.selectionMode) return;
  if (state.listGroup !== NOTE_STATUS.ACTIVE) return;
  const tags = state.notesData?.tags || [];
  const tag = tags.find((t) => t.id === tagId);
  if (!tag) return;

  if (state.tagFilterId === tagId) {
    commitListViewChange(() => {
      state.tagFilterId = null;
    }, '', { silent: true });
    return;
  }
  commitListViewChange(() => {
    state.tagFilterId = tagId;
  }, '', { silent: true });
}

function initNotesListTagFilter() {
  els.notesList?.addEventListener(
    'click',
    (event) => {
      const btn = event.target.closest?.(
        '.card-tag-name[data-tag-id], .card-tag-inline[data-tag-id], .card-hang-tag[data-tag-id]',
      );
      if (!btn || !els.notesList.contains(btn)) return;
      event.preventDefault();
      event.stopPropagation();
      applyTagFilterFromCard(btn.dataset.tagId);
    },
    true,
  );
}

function emptyMessageForGroup() {
  if (state.listGroup === NOTE_STATUS.DONE) return 'ยังไม่มีโน้ตที่ทำแล้ว';
  if (state.listGroup === NOTE_STATUS.TRASH) return 'ถังขยะว่าง';
  return 'ยังไม่มีโน้ต';
}

function closeContextMenu() {
  if (els.noteContextOverlay) els.noteContextOverlay.hidden = true;
  if (els.noteContextMenu) els.noteContextMenu.hidden = true;
  state.contextNoteId = null;
}

let confirmResolver = null;

function closeConfirm() {
  if (els.noteConfirmOverlay) els.noteConfirmOverlay.hidden = true;
  if (els.noteConfirmOk) {
    els.noteConfirmOk.classList.remove('danger');
    els.noteConfirmOk.textContent = 'ตกลง';
  }
}

/** Centered confirm — same place as the long-press menu. */
function showConfirm(message, { okLabel = 'ตกลง', cancelLabel = 'ยกเลิก', danger = false } = {}) {
  return new Promise((resolve) => {
    if (confirmResolver) {
      confirmResolver(false);
      confirmResolver = null;
    }
    closeContextMenu();
    if (!els.noteConfirmOverlay || !els.noteConfirmBody) {
      resolve(window.confirm(message));
      return;
    }
    confirmResolver = resolve;
    els.noteConfirmBody.textContent = message;
    if (els.noteConfirmOk) {
      els.noteConfirmOk.textContent = okLabel;
      els.noteConfirmOk.classList.toggle('danger', Boolean(danger));
    }
    if (els.noteConfirmCancel) {
      els.noteConfirmCancel.textContent = cancelLabel;
    }
    els.noteConfirmOverlay.hidden = false;
  });
}

function finishConfirm(ok) {
  const resolve = confirmResolver;
  confirmResolver = null;
  closeConfirm();
  if (resolve) resolve(Boolean(ok));
}

function contextMenuActions(note) {
  const selectItem = {
    id: 'select',
    label: 'เลือก',
    action: () => enterSelectionMode(note.id),
  };
  if (state.listGroup === NOTE_STATUS.ACTIVE) {
    return [
      selectItem,
      { id: 'done', label: 'ทำแล้ว', action: () => applyNoteAction(note.id, 'done') },
      { id: 'snooze', label: 'เลื่อน…', action: () => openSnoozeMenu(note.id) },
      { id: 'trash', label: 'ลบ', danger: true, action: () => applyNoteAction(note.id, 'trash') },
    ];
  }
  if (state.listGroup === NOTE_STATUS.DONE) {
    return [
      selectItem,
      { id: 'restore', label: 'คืนเป็นงาน', action: () => applyNoteAction(note.id, 'restore') },
      { id: 'trash', label: 'ลบ', danger: true, action: () => applyNoteAction(note.id, 'trash') },
    ];
  }
  return [
    selectItem,
    { id: 'restore', label: 'กู้คืน', action: () => applyNoteAction(note.id, 'restore') },
    {
      id: 'purge',
      label: 'ลบถาวร',
      danger: true,
      action: () => applyNoteAction(note.id, 'purge'),
    },
  ];
}

function formatScheduleWhen(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('th-TH', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function openSnoozeMenu(noteId) {
  const note = getNoteById(noteId);
  if (!note) return;

  state.contextNoteId = noteId;
  els.noteContextMenu.innerHTML = '';

  const hint = document.createElement('div');
  hint.className = 'context-menu-hint';
  hint.textContent = 'เลื่อนนัดครั้งนี้ · งานยังไม่เสร็จ · เตือนตามวันใหม่';
  els.noteContextMenu.appendChild(hint);

  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'context-menu-item';
  back.textContent = '← กลับ';
  back.addEventListener('click', () => openContextMenu(noteId));
  els.noteContextMenu.appendChild(back);

  SNOOZE_OPTIONS.forEach((opt) => {
    const at = snoozeScheduledAt(note.scheduledAt, opt.id);
    const when = formatScheduleWhen(at);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'context-menu-item';
    btn.textContent = when ? `${opt.label} · ${when}` : opt.label;
    btn.addEventListener('click', () => {
      closeContextMenu();
      applyNoteAction(noteId, 'snooze', { snoozeId: opt.id });
    });
    els.noteContextMenu.appendChild(btn);
  });

  const custom = document.createElement('button');
  custom.type = 'button';
  custom.className = 'context-menu-item';
  custom.textContent = 'เลือกวันเวลา…';
  custom.addEventListener('click', () => {
    closeContextMenu();
    openSnoozePicker(noteId);
  });
  els.noteContextMenu.appendChild(custom);

  if (els.noteContextOverlay) els.noteContextOverlay.hidden = false;
  positionContextMenu(els.noteContextMenu);
  clearUiTextSelection();
}

function openSnoozePicker(noteId) {
  const note = getNoteById(noteId);
  if (!note || !els.snoozePickOverlay) return;
  snoozePickNoteId = noteId;
  const base = snoozeScheduledAt(note.scheduledAt, '1d') || defaultScheduleIso();
  if (els.snoozePickInput) {
    els.snoozePickInput.value = toDatetimeLocalValue(base);
  }
  els.snoozePickOverlay.hidden = false;
  queueMicrotask(() => {
    try {
      els.snoozePickInput?.focus();
      els.snoozePickInput?.showPicker?.();
    } catch {
      /* ignore */
    }
  });
}

function closeSnoozePicker() {
  snoozePickNoteId = null;
  if (els.snoozePickOverlay) els.snoozePickOverlay.hidden = true;
}

function confirmSnoozePicker() {
  const noteId = snoozePickNoteId;
  const iso = fromDatetimeLocalValue(els.snoozePickInput?.value);
  closeSnoozePicker();
  if (!noteId || !iso) {
    setStatus('เลือกวันเวลาก่อน');
    return;
  }
  applyNoteAction(noteId, 'snooze', { at: iso });
}

function openContextMenu(noteId) {
  const note = getNoteById(noteId);
  if (!note) return;

  state.contextNoteId = noteId;
  els.noteContextMenu.innerHTML = '';
  contextMenuActions(note).forEach((item) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `context-menu-item${item.danger ? ' danger' : ''}`;
    btn.textContent = item.label;
    btn.addEventListener('click', () => {
      if (item.id === 'snooze') {
        item.action();
        return;
      }
      closeContextMenu();
      item.action();
    });
    els.noteContextMenu.appendChild(btn);
  });

  if (els.noteContextOverlay) els.noteContextOverlay.hidden = false;
  positionContextMenu(els.noteContextMenu);
  clearUiTextSelection();
}

async function applyNoteAction(noteId, action, extra = {}) {
  const note = getNoteById(noteId);
  if (!note) return;

  const snapshot = { ...note };
  let updated = note;
  let advanced = false;
  if (action === 'done') {
    const result = completeOrAdvanceNote(note, markNoteDone);
    updated = result.note;
    advanced = result.advanced;
  } else if (action === 'snooze') {
    if (extra.at) {
      updated = snoozeNoteTo(note, extra.at);
    } else {
      const snoozeId = normalizeSnoozeId(extra.snoozeId);
      if (!snoozeId) {
        openSnoozeMenu(noteId);
        return;
      }
      updated = snoozeNote(note, snoozeId);
    }
  } else if (action === 'trash') updated = moveNoteToTrash(note);
  else if (action === 'restore') {
    updated = state.listGroup === NOTE_STATUS.TRASH ? restoreNoteFromTrash(note) : markNoteActive(note);
  } else if (action === 'purge') {
    const ok = await showConfirm('ลบโน้ตนี้ถาวร?', { okLabel: 'ลบถาวร', danger: true });
    if (!ok) return;
    commitData(purgeNote(noteId, state.notesData));
    setStatus('ลบถาวรแล้ว');
    return;
  }

  state.notesData = updateNoteInData(state.notesData, updated);
  autosave();
  renderNotesList();
  refreshNoteNotifications();

  const undo = () => {
    state.notesData = updateNoteInData(state.notesData, snapshot);
    autosave();
    renderNotesList();
    refreshNoteNotifications();
    setStatus('เลิกทำแล้ว');
  };

  if (action === 'done') {
    setStatus(advanced ? 'เลื่อนไปรอบถัดไป' : 'ย้ายไปทำแล้ว', { undo });
  } else if (action === 'snooze') {
    const when = formatScheduleWhen(updated.scheduledAt);
    setStatus(when ? `เลื่อนแล้ว · จะเตือน ${when}` : 'เลื่อนนัดแล้ว', { undo });
  } else if (action === 'trash') {
    setStatus('ย้ายไปถังขยะ', { undo });
  } else {
    setStatus('กู้คืนแล้ว', { undo });
  }
}

function cardActionsFor(note) {
  if (state.listGroup === NOTE_STATUS.ACTIVE) {
    return [
      { label: 'เลือก', title: 'เลือก', action: 'select' },
      { label: 'ทำแล้ว', title: 'ทำแล้ว', action: 'done' },
      { label: 'เลื่อน', title: 'เลื่อน', action: 'snooze' },
      { label: 'ลบ', title: 'ลบ', danger: true, action: 'trash' },
    ];
  }
  if (state.listGroup === NOTE_STATUS.DONE) {
    return [
      { label: 'เลือก', title: 'เลือก', action: 'select' },
      { label: 'คืน', title: 'คืนเป็นงาน', action: 'restore' },
      { label: 'ลบ', title: 'ลบ', danger: true, action: 'trash' },
    ];
  }
  return [
    { label: 'เลือก', title: 'เลือก', action: 'select' },
    { label: 'กู้คืน', title: 'กู้คืน', action: 'restore' },
    { label: 'ลบถาวร', title: 'ลบถาวร', danger: true, action: 'purge' },
  ];
}

function appendCardActions(item, note) {
  const wrap = document.createElement('div');
  wrap.className = 'card-actions';
  cardActionsFor(note).forEach((a) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `card-action${a.danger ? ' danger' : ''}`;
    btn.textContent = a.label;
    btn.title = a.title;
    btn.setAttribute('aria-label', a.title);
    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      if (a.action === 'select') {
        toggleNoteSelected(note.id);
        return;
      }
      applyNoteAction(note.id, a.action);
    });
    wrap.appendChild(btn);
  });
  item.appendChild(wrap);
}

function reorderNotes(orderedIds) {
  state.notesData = applyManualOrder(state.notesData, orderedIds);
  autosave();
}

function applyDockOffset() {
  const dock =
    state.selectionMode && els.selectionDock && !els.selectionDock.hidden
      ? els.selectionDock
      : els.filterDock;
  if (!dock || dock.hidden) {
    document.documentElement.style.setProperty('--filters-dock-h', '0px');
    return;
  }
  const h = Math.ceil(dock.getBoundingClientRect().height || dock.offsetHeight || 0);
  document.documentElement.style.setProperty('--filters-dock-h', `${h}px`);
}

let filtersDockObserver = null;
function ensureFiltersDockObserver() {
  if (filtersDockObserver || typeof ResizeObserver === 'undefined') return;
  const targets = [els.filterDock, els.selectionDock].filter(Boolean);
  if (!targets.length) return;
  filtersDockObserver = new ResizeObserver(() => applyDockOffset());
  targets.forEach((el) => filtersDockObserver.observe(el));
}

function renderNotepadList() {
  if (!els.notesList) return;
  renderGroupNav();
  applyCardDensity();
  ensureFiltersDockObserver();
  applyDockScale();
  renderNotepadQuickBar();
  applyDockOffset();
  requestAnimationFrame(applyDockOffset);

  const pads = normalizeNotepads(state.notesData.notepads);
  const q = String(state.searchQuery || '').trim().toLowerCase();
  const filtered = q
    ? pads.filter(
        (p) =>
          String(p.name || '').toLowerCase().includes(q) ||
          String(p.content || '').toLowerCase().includes(q),
      )
    : pads;

  els.notesList.innerHTML = '';
  els.notesList.classList.remove('manual-sort');
  syncTitlesOnlyListClass();

  filtered.forEach((pad) => {
    const item = document.createElement('div');
    item.className = 'note-card note-card-split notepad-card';
    item.dataset.notepadId = pad.id;
    item.setAttribute('role', 'button');
    item.tabIndex = 0;
    const preview = String(pad.content || '').trim().slice(0, 160);
    item.innerHTML = `
      <div class="card-split-row card-split-title-first">
        <div class="card-col card-col-body">
          <h3 class="card-title">${escapeHtml(pad.name || 'Note')}</h3>
          ${preview ? `<p class="card-preview">${escapeHtml(preview)}</p>` : '<p class="card-preview" style="opacity:.55">ว่าง</p>'}
        </div>
      </div>`;
    attachNoteCardInteractions(item, {
      noteId: pad.id,
      onTap: () => openNotepadEditor(pad.id),
      onLongPress: () => promptRenameNotepad(pad.id),
    });
    item.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openNotepadEditor(pad.id);
      }
    });
    els.notesList.appendChild(item);
  });

  if (!filtered.length && q) {
    els.emptyStateText.textContent = `ไม่พบ “${q}”`;
  } else {
    els.emptyStateText.textContent = 'ยังไม่มี Note';
  }
  const hint = els.emptyState?.querySelector('.empty-state-hint');
  if (hint) {
    hint.textContent = 'Note = ข้อความล้วน · แยกจากงานหลัก · เพิ่มได้เรื่อยๆ เช่น ที่ดิน ร้านชา';
  }
  els.emptyState.hidden = filtered.length > 0;
  if (els.emptyAddBlankBtn) {
    els.emptyAddBlankBtn.hidden = false;
    els.emptyAddBlankBtn.textContent = '+ Note ใหม่';
  }
  if (els.emptyAddAiBtn) els.emptyAddAiBtn.hidden = true;
}

function renderNotesList() {
  if (isCalendarMode()) {
    if (state.view === 'calendar') renderCalendar();
    return;
  }
  if (isNoteMode()) {
    renderNotepadList();
    return;
  }
  if (!els.notesList) return;

  renderGroupNav();
  renderDueScopeBar();
  renderSortBar();
  renderPriorityFilterBar();
  renderRecurrenceFilterBar();
  renderTagFilterBar();
  applyCardDensity();
  ensureFiltersDockObserver();
  applyDockScale();
  applyDockOffset();
  requestAnimationFrame(applyDockOffset);

  // restore work empty actions labels
  if (els.emptyAddBlankBtn) els.emptyAddBlankBtn.textContent = 'จดโน้ตว่าง';
  if (els.emptyAddAiBtn) els.emptyAddAiBtn.hidden = false;
  const workHint = els.emptyState?.querySelector('.empty-state-hint');
  if (workHint) {
    workHint.textContent = 'ข้อมูลถูกเก็บบนเซิร์ฟเวอร์อัตโนมัติ · แตะ + เพื่อจดเร็ว หรือใช้ AI ช่วย';
  }

  const notes = sortedFilteredNotes();
  els.notesList.innerHTML = '';
  syncTitlesOnlyListClass();

  const manual = isManualMode();
  els.notesList.classList.toggle('manual-sort', manual);

  notes.forEach((note) => {
    const item = document.createElement('div');
    item.className = 'note-card note-card-split';
    item.dataset.noteId = note.id;
    item.setAttribute('role', 'button');
    item.tabIndex = 0;
    if (state.listGroup === NOTE_STATUS.DONE) item.classList.add('done-card');
    if (state.listGroup === NOTE_STATUS.TRASH) item.classList.add('trash-card');
    if (state.selectionMode) item.classList.add('is-select-mode');
    if (state.selectionMode && isNoteSelected(note.id)) item.classList.add('is-selected');

    const priority = notePriority(note);
    const prioColors = normalizePriorityColors(state.settings.priorityColors);
    const prioColor = prioColors[priority] || prioColors.normal;
    const tags = getTagsForNote(note, state.notesData.tags || []);
    const showContent = state.settings.listShowContent === true;
    const preview = showContent ? previewText(note) : '';
    const previewHtml = preview
      ? `<p class="card-preview">${escapeHtml(preview)}</p>`
      : '';
    const titleText = stripLeadingEmoji(note.title || '') || 'ไม่มีหัวข้อ';
    const metaHtml = cardMetaInlineHtml(note, tags);
    const leadHtml = cardLeadingIconHtml(note, tags);

    item.classList.add('note-card-compact');
    item.innerHTML = `
      ${manual ? '<span class="drag-hint" aria-hidden="true">⠿</span>' : ''}
      <div class="card-compact-body" style="--prio:${escapeHtml(prioColor)}">
        <div class="card-compact-row">
          ${leadHtml}
          <h3 class="card-title">${escapeHtml(titleText)}</h3>
          ${metaHtml}
        </div>
        ${previewHtml}
      </div>
    `;

    appendCardAttachments(item, note);

    if (state.selectionMode) {
      attachNoteCardInteractions(item, {
        noteId: note.id,
        onTap: () => toggleNoteSelected(note.id),
        onLongPress: () => toggleNoteSelected(note.id),
      });
      item.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggleNoteSelected(note.id);
        }
      });
    } else if (manual) {
      appendCardActions(item, note);
      // Tap + long-press drag handled by the list-level sortable.
    } else {
      attachNoteCardInteractions(item, {
        noteId: note.id,
        onTap: () => openEditor(note.id),
        onLongPress: () => openContextMenu(note.id),
      });
      item.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openEditor(note.id);
        }
      });
    }

    els.notesList.appendChild(item);
  });

  const q = String(state.searchQuery || '').trim();
  if (!notes.length && q) {
    els.emptyStateText.textContent = `ไม่พบ “${q}”`;
  } else {
    els.emptyStateText.textContent = emptyMessageForGroup();
  }
  els.emptyState.hidden = notes.length > 0;
  const emptyPrimary = els.emptyState.querySelector('.btn-primary');
  if (emptyPrimary) emptyPrimary.hidden = state.listGroup !== NOTE_STATUS.ACTIVE;
  if (els.emptyAddBlankBtn) els.emptyAddBlankBtn.hidden = state.listGroup !== NOTE_STATUS.ACTIVE;
  renderFloatTagIcons();
}

function renderEditorTags() {
  const note = getActiveNote();
  els.editorTags.innerHTML = '';
  if (!note) return;

  orderedFilterTags().forEach((tag) => {
    const selected = (note.tagIds || []).includes(tag.id);
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = `editor-tag-chip${selected ? ' selected' : ''}`;
    chip.style.setProperty('--tag', safeTagColor(tag.color));
    chip.textContent = tag.name;
    chip.addEventListener('click', () => toggleActiveNoteTag(tag.id));
    els.editorTags.appendChild(chip);
  });

  const addBtn = document.createElement('button');
  addBtn.type = 'button';
  addBtn.className = 'editor-tag-chip add-tag';
  addBtn.textContent = '+ แท็ก';
  addBtn.addEventListener('click', openTagManager);
  els.editorTags.appendChild(addBtn);
}

function toggleActiveNoteTag(tagId) {
  const note = getActiveNote();
  if (!note) return;

  const updated = toggleNoteTag(note, tagId);
  state.notesData = updateNoteInData(state.notesData, updated);
  autosave();
  renderEditorTags();
}

function openTagManager() {
  openSettings();
  const group = els.tagsSettingsRow;
  if (group) {
    group.open = true;
    requestAnimationFrame(() => {
      group.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      els.newTagInput?.focus();
    });
  } else {
    els.newTagInput?.focus();
  }
}

function closeTagManager() {
  /* Tag manager lives in Settings — closing settings is enough. */
}

function openSettings() {
  els.settingsOverlay.hidden = false;
  applyDockScale();
  // Body profile (rare-change) — keep in sync when opening settings.
  try {
    syncCalorieProfileInputs(ensureCaloriePayload());
  } catch {
    /* calorie payload may be empty before hydrate */
  }
  applyCalorieTones();
  if (els.geminiApiKey) els.geminiApiKey.value = state.settings.geminiApiKey || '';
  fillGeminiModelSelect(state.settings.geminiModel);
  if (els.aiProfile) els.aiProfile.value = state.settings.aiProfile || '';
  fillAiTagRuleDatalist();
  renderAiTagRulesList();
  fillAiContextPreview();
  applyCameraSettingsUi();
  applyTheme();
  renderAppIconSettings();
  applyCardDisplaySettingsUi();
  renderTagManager();
  renderPriorityIconSettings();
  applyNotifySettingsUi();
  applyBarThickness();
  refreshScheduleSelectOptions();
  syncTitlesOnlyListClass();
  renderAckNotesSettings();
  refreshAuthAccountHint();
  void flushBeforeGoogleSwitch();
}

/* ---- Must-ack page notes (settings → popup on enter) ---- */

/** @type {{ pageId: string, notes: {id:string,text:string}[], index: number }|null} */
let ackNoteQueue = null;

function persistAckNotes(next, { quiet = false } = {}) {
  state.settings.ackNotes = normalizeAckNotes(next);
  saveSettings(state.settings);
  try {
    saveManager.scheduleSave(() => state.notesData);
  } catch { /* save manager may not be ready */ }
  if (!quiet) renderAckNotesSettings();
}

function newAckNoteId() {
  return `ack${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function renderAckNotesSettings() {
  const list = els.ackNotesList;
  if (!list) return;
  const notes = normalizeAckNotes(state.settings.ackNotes);
  state.settings.ackNotes = notes;
  if (!notes.length) {
    list.innerHTML = '<p class="settings-hint" style="margin:0">ยังไม่มีโน้ต — กด "+ เพิ่มโน้ต" ได้ · ไม่มีโน้ต = ไม่ขึ้นป๊อปอัพ</p>';
    return;
  }
  const pageOpts = Object.entries(ACK_NOTE_PAGES)
    .map(([id, label]) => {
      return { id, label };
    });
  list.innerHTML = notes.map((note) => {
    const pages = pageOpts.map(({ id, label }) => {
      const on = note.pages.includes(id) ? ' checked' : '';
      return `<label class="ack-note-page"><input type="checkbox" data-ack-page="${escapeHtml(id)}"${on}>${escapeHtml(label)}</label>`;
    }).join('');
    return `<div class="ack-note-row" data-ack-id="${escapeHtml(note.id)}">
      <div class="ack-note-row-head">
        <textarea class="ack-note-text" rows="2" maxlength="${ACK_NOTE_TEXT_MAX}" aria-label="ข้อความโน้ตตอบรับ">${escapeHtml(note.text)}</textarea>
        <button type="button" class="ack-note-remove" data-ack-remove aria-label="ลบโน้ต">×</button>
      </div>
      <div class="ack-note-pages" role="group" aria-label="แสดงที่หน้า">${pages}</div>
    </div>`;
  }).join('');
}

function readAckNotesFromUi() {
  const rows = [...(els.ackNotesList?.querySelectorAll('.ack-note-row') || [])];
  return normalizeAckNotes(rows.map((row) => {
    const text = row.querySelector('.ack-note-text')?.value || '';
    const pages = [...row.querySelectorAll('[data-ack-page]:checked')].map((el) => el.getAttribute('data-ack-page'));
    return { id: row.dataset.ackId, text, pages };
  }));
}

function onAckNotesSettingsClick(e) {
  const rm = e.target?.closest?.('[data-ack-remove]');
  if (!rm) return;
  const row = rm.closest('.ack-note-row');
  if (!row) return;
  const id = row.dataset.ackId;
  persistAckNotes((state.settings.ackNotes || []).filter((n) => n.id !== id));
}

function onAckNotesSettingsChange(e) {
  if (!e.target?.closest?.('.ack-note-row')) return;
  persistAckNotes(readAckNotesFromUi(), { quiet: true });
}

function onAckNotesSettingsInput(e) {
  if (!e.target?.classList?.contains('ack-note-text')) return;
  persistAckNotes(readAckNotesFromUi(), { quiet: true });
}

function addAckNoteFromSettings() {
  const cur = normalizeAckNotes(state.settings.ackNotes);
  if (cur.length >= ACK_NOTES_MAX) {
    setStatus(`ตั้งโน้ตตอบรับได้สูงสุด ${ACK_NOTES_MAX} ข้อ`, { forceToast: true, ms: 2000 });
    return;
  }
  persistAckNotes([...cur, { id: newAckNoteId(), text: 'โน้ตใหม่', pages: ['muscle'] }]);
  const last = els.ackNotesList?.querySelector('.ack-note-row:last-child .ack-note-text');
  last?.focus();
  last?.select();
}

function paintAckNotePopup() {
  const q = ackNoteQueue;
  if (!q || !els.ackNoteOverlay) return;
  const note = q.notes[q.index];
  if (!note) {
    closeAckNotes();
    return;
  }
  const pageLabel = ACK_NOTE_PAGES[q.pageId] || q.pageId;
  if (els.ackNoteTitle) els.ackNoteTitle.textContent = `โน้ตตอบรับ · ${pageLabel}`;
  if (els.ackNoteBody) els.ackNoteBody.textContent = note.text;
  if (els.ackNoteCount) {
    const many = q.notes.length > 1;
    els.ackNoteCount.hidden = !many;
    els.ackNoteCount.textContent = many ? `${q.index + 1} / ${q.notes.length}` : '';
  }
  els.ackNoteOverlay.hidden = false;
  els.ackNoteOk?.focus();
}

function closeAckNotes() {
  ackNoteQueue = null;
  if (els.ackNoteOverlay) els.ackNoteOverlay.hidden = true;
}

/** Show must-ack notes for a page, one at a time. No-op when none are configured. */
function startAckNotes(pageId) {
  const notes = ackNotesForPage(state.settings, pageId);
  if (!notes.length) {
    closeAckNotes();
    return;
  }
  ackNoteQueue = { pageId, notes, index: 0 };
  paintAckNotePopup();
}

function onAckNoteOk() {
  if (!ackNoteQueue) return;
  ackNoteQueue.index += 1;
  if (ackNoteQueue.index >= ackNoteQueue.notes.length) {
    closeAckNotes();
    return;
  }
  paintAckNotePopup();
}

function renderAppIconSettings() {
  const grid = document.getElementById('app-icon-grid');
  if (!grid) return;
  const selected = normalizeAppIconId(state.settings?.appIconId);
  grid.innerHTML = APP_ICON_OPTIONS.map((opt) => {
    const on = opt.id === selected ? ' is-on' : '';
    const src = appIconSrc(opt.id, 192);
    return `<button type="button" class="app-icon-pick${on}" role="option" aria-selected="${opt.id === selected ? 'true' : 'false'}" data-app-icon="${opt.id}" title="${escapeHtml(opt.label)}" aria-label="${escapeHtml(opt.label)}"><img src="${src}" width="40" height="40" alt="" decoding="async"><span class="app-icon-pick-label">${escapeHtml(opt.label)}</span></button>`;
  }).join('');
}

function selectAppIcon(iconId) {
  const id = normalizeAppIconId(iconId);
  if (normalizeAppIconId(state.settings.appIconId) === id) {
    applyAppIcon(id);
    renderAppIconSettings();
    return;
  }
  state.settings.appIconId = id;
  saveSettings(state.settings);
  applyAppIcon(id);
  renderAppIconSettings();
  try {
    saveManager.scheduleSave(() => state.notesData);
  } catch {
    /* save manager may not be ready yet */
  }
}

function applyCameraSettingsUi() {
  if (els.cameraQuality) {
    els.cameraQuality.value = normalizeCameraQuality(state.settings.cameraQuality);
  }
  if (els.cameraFacing) {
    els.cameraFacing.value = normalizeCameraFacing(state.settings.cameraFacing);
  }
  const saveOn = normalizeCameraSaveToDevice(state.settings.cameraSaveToDevice);
  els.cameraSaveSeg?.querySelectorAll('[data-camera-save]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.cameraSave === (saveOn ? '1' : '0'));
  });
}

function persistCameraSettingsFromUi() {
  const quality = normalizeCameraQuality(els.cameraQuality?.value);
  const facing = normalizeCameraFacing(els.cameraFacing?.value);
  const saveBtn = els.cameraSaveSeg?.querySelector('[data-camera-save].active');
  const saveToDevice = normalizeCameraSaveToDevice(saveBtn?.dataset.cameraSave !== '0');
  const same =
    quality === state.settings.cameraQuality &&
    facing === state.settings.cameraFacing &&
    saveToDevice === state.settings.cameraSaveToDevice;
  if (same) return;
  state.settings.cameraQuality = quality;
  state.settings.cameraFacing = facing;
  state.settings.cameraSaveToDevice = saveToDevice;
  saveSettings(state.settings);
  inAppCameraCtl?.reloadFromSettings?.();
}

function openCameraSettingsFromOverlay() {
  persistCameraSettingsFromUi();
  openSettings();
  const row = els.cameraSettingsRow;
  if (row) {
    row.open = true;
    row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
}

/** @type {any} */
let inAppCameraCtl = null;

async function initInAppCamera() {
  if (!els.inAppCamera || !els.inAppCameraVideo) return;
  if (inAppCameraCtl) return inAppCameraCtl;
  const { createInAppCamera } = await loadCameraMod();
  inAppCameraCtl = createInAppCamera({
    root: els.inAppCamera,
    video: els.inAppCameraVideo,
    statusEl: els.inAppCameraStatus,
    getSettings: () => ({
      cameraSaveToDevice: state.settings.cameraSaveToDevice,
      cameraFacing: state.settings.cameraFacing,
      cameraQuality: state.settings.cameraQuality,
    }),
    onCaptured: (file, meta) => {
      addAiMediaFiles([file]);
      const dim = meta?.width && meta?.height ? `${meta.width}×${meta.height}` : '';
      if (meta?.saved) {
        setStatus(dim ? `ถ่าย ${dim} · บันทึกลงเครื่องแล้ว` : 'ถ่ายแล้ว · บันทึกลงเครื่อง');
      } else if (dim) {
        setStatus(`ถ่าย ${dim}`);
      }
      setAiNoteStatus('แนบรูปแล้ว', { kind: 'done', restoreMs: 2000 });
    },
    onFallback: () => {
      setAiNoteStatus('ใช้กล้องระบบแทน', { kind: 'working', restoreMs: 1600 });
      els.aiNoteCamera?.click();
    },
    onOpenSettings: openCameraSettingsFromOverlay,
  });

  els.inAppCameraClose?.addEventListener('click', () => inAppCameraCtl?.close());
  els.inAppCameraShutter?.addEventListener('click', () => inAppCameraCtl?.capture());
  els.inAppCameraFlip?.addEventListener('click', async () => {
    await inAppCameraCtl?.flip();
    const facing = inAppCameraCtl?.getFacing?.();
    if (facing && facing !== state.settings.cameraFacing) {
      state.settings.cameraFacing = normalizeCameraFacing(facing);
      saveSettings(state.settings);
      applyCameraSettingsUi();
    }
  });
  els.inAppCameraSettings?.addEventListener('click', () => {
    openCameraSettingsFromOverlay();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (inAppCameraCtl?.isOpen?.()) {
      if (els.settingsOverlay && !els.settingsOverlay.hidden) return;
      inAppCameraCtl.close();
    }
  });
}

async function openInAppCameraOrFallback() {
  await initInAppCamera();
  if (inAppCameraCtl) {
    inAppCameraCtl.open();
    return;
  }
  els.aiNoteCamera?.click();
}

function closeSettings() {
  persistGeminiSettingsFromUi();
  persistAiProfileFromUi();
  persistCameraSettingsFromUi();
  // Number inputs may not have fired `change` yet — flush profile before hide.
  flushCalorieProfileFromUi({ status: '' });
  els.settingsOverlay.hidden = true;
}

function persistGeminiSettingsFromUi() {
  if (!els.geminiApiKey && !els.geminiModel) return;
  const key = String(els.geminiApiKey?.value || '').trim().slice(0, 200);
  const model = normalizeGeminiModel(els.geminiModel?.value);
  if (key === (state.settings.geminiApiKey || '') && model === state.settings.geminiModel) return;
  state.settings.geminiApiKey = key;
  state.settings.geminiModel = model;
  saveSettings(state.settings);
}

/** @type {Array<{ id: string, label: string }>|null} */
let geminiModelsCache = null;

function fillGeminiModelSelect(selectedId) {
  const sel = els.geminiModel;
  if (!sel) return;
  const wanted = normalizeGeminiModel(selectedId || state.settings.geminiModel);
  const list =
    geminiModelsCache && geminiModelsCache.length
      ? geminiModelsCache
      : [
          { id: 'gemini-2.5-flash', label: 'gemini-2.5-flash' },
          { id: 'gemini-2.5-pro', label: 'gemini-2.5-pro' },
        ];
  sel.innerHTML = '';
  let hasWanted = false;
  list.forEach((m) => {
    const opt = document.createElement('option');
    opt.value = m.id;
    opt.textContent = m.label || m.id;
    if (m.id === wanted) {
      opt.selected = true;
      hasWanted = true;
    }
    sel.appendChild(opt);
  });
  if (!hasWanted && wanted) {
    const opt = document.createElement('option');
    opt.value = wanted;
    opt.textContent = wanted;
    opt.selected = true;
    sel.appendChild(opt);
  }
}

async function loadGeminiModelsFromApi() {
  persistGeminiSettingsFromUi();
  const key = String(state.settings.geminiApiKey || els.geminiApiKey?.value || '').trim();
  if (!key) {
    if (els.geminiModelHint) els.geminiModelHint.textContent = 'ใส่ API key ก่อน แล้วกดโหลดโมเดล';
    setStatus('ใส่ Gemini API key ก่อน');
    els.geminiApiKey?.focus();
    return;
  }
  if (els.geminiLoadModelsBtn) els.geminiLoadModelsBtn.disabled = true;
  if (els.geminiModelHint) els.geminiModelHint.textContent = 'กำลังโหลดโมเดลจาก API…';
  try {
    const { listGeminiModels } = await loadGeminiMod();
    const models = await listGeminiModels(key);
    if (!models.length) {
      geminiModelsCache = null;
      fillGeminiModelSelect(state.settings.geminiModel);
      if (els.geminiModelHint) els.geminiModelHint.textContent = 'ไม่พบโมเดล generateContent — ใช้รายการสำรอง';
      return;
    }
    geminiModelsCache = models;
    const keep = state.settings.geminiModel;
    fillGeminiModelSelect(keep);
    persistGeminiSettingsFromUi();
    if (els.geminiModelHint) {
      els.geminiModelHint.textContent = `โหลดแล้ว ${models.length} โมเดล · เลือกตัวที่ฉลาดกว่าได้ (เช่น pro)`;
    }
    setStatus(`โหลดโมเดล Gemini ${models.length} รายการ`);
  } catch (err) {
    const code = err?.code || '';
    const msg =
      code === 'bad_key'
        ? 'API key ไม่ถูกต้องหรือถูกจำกัด'
        : code === 'network'
          ? 'เชื่อมต่อโหลดโมเดลไม่ได้'
          : err?.message
            ? String(err.message).slice(0, 100)
            : 'โหลดโมเดลไม่สำเร็จ';
    if (els.geminiModelHint) els.geminiModelHint.textContent = msg;
    setStatus(msg);
  } finally {
    if (els.geminiLoadModelsBtn) els.geminiLoadModelsBtn.disabled = false;
  }
}

let aiNoteBusy = false;
/** @type {'create'|'edit'} */
let aiFormMode = 'create';
let aiEditNoteId = null;
/** @type {ReturnType<typeof captureAiFormSnapshot>|null} */
let aiEditBaseline = null;
/** @type {Array<{ attachment: object, aiPart: object|null, sourceFile?: File|Blob|null, uploadState?: string, uploadProgress?: number }>} */
let aiPendingMedia = [];
/** @type {{ id: string, text: string, done: boolean }[]} */
let aiChecklistDraft = [];
let importMergePreferred = true;

const attachUrlCache = new Map(); // storagePath -> object/https url

function attachmentDataUrl(a) {
  if (!a?.data) return '';
  return `data:${a.mimeType};base64,${a.data}`;
}

function attachmentToBlob(a) {
  const bin = atob(String(a.data || ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: a.mimeType || 'application/octet-stream' });
}

/** Resolve a display/download URL: preview → base64 → GCS signed URL. */
async function resolveAttachmentUrl(a) {
  if (!a) return '';
  if (a.previewUrl) return a.previewUrl;
  if (a.data) return attachmentDataUrl(a);
  const path = a.storagePath;
  if (!path) return '';
  const cached = attachUrlCache.get(path);
  if (cached) return cached;
  try {
    const url = await getDownloadUrl(path);
    attachUrlCache.set(path, url);
    return url;
  } catch (err) {
    console.warn('attachment url failed', err);
    return '';
  }
}

function setAiMediaUpload(index, patch) {
  const item = aiPendingMedia[index];
  if (!item) return;
  aiPendingMedia[index] = { ...item, ...patch };
  if (patch.attachment) {
    aiPendingMedia[index].attachment = { ...item.attachment, ...patch.attachment };
  }
  renderAiAttachList();
}

async function startCloudUpload(index) {
  const item = aiPendingMedia[index];
  if (!item?.sourceFile || !item.attachment) return;
  if (item.uploadState === 'uploading' || item.uploadState === 'done') return;
  setAiMediaUpload(index, { uploadState: 'uploading', uploadProgress: 0 });
  try {
    const result = await uploadFileToCloud(item.sourceFile, {
      fileId: item.attachment.id,
      name: item.attachment.name,
      onProgress: (pct) => {
        const cur = aiPendingMedia[index];
        if (!cur || cur.uploadState !== 'uploading') return;
        aiPendingMedia[index] = { ...cur, uploadProgress: pct };
        const id = item.attachment.id;
        document.querySelectorAll('.ai-note-attach-shell').forEach((shell) => {
          if (shell.dataset.attachId !== id) return;
          const sub = shell.querySelector('.ai-note-attach-sub');
          const bar = shell.querySelector('.ai-note-upload-bar-fill');
          if (sub) sub.textContent = `กำลังอัปโหลด… ${pct}%`;
          if (bar) bar.style.width = `${pct}%`;
        });
      },
    });
    const cur = aiPendingMedia[index];
    if (!cur) return;
    aiPendingMedia[index] = {
      ...cur,
      uploadState: 'done',
      uploadProgress: 100,
      sourceFile: null,
      attachment: {
        ...cur.attachment,
        storagePath: result.storagePath,
        name: result.name || cur.attachment.name,
        mimeType: result.mimeType || cur.attachment.mimeType,
        size: result.size || cur.attachment.size,
        fullRes: true,
      },
    };
    renderAiAttachList();
  } catch (err) {
    console.warn('cloud upload failed — keeping local fallback', err);
    const cur = aiPendingMedia[index];
    if (!cur) return;
    if (cur.attachment?.needsCloud && !cur.attachment?.data) {
      aiPendingMedia[index] = { ...cur, uploadState: 'error', uploadProgress: 0 };
      setAiNoteStatus('อัปโหลดไม่สำเร็จ', { kind: 'error', restoreMs: 2400 });
    } else {
      aiPendingMedia[index] = { ...cur, uploadState: 'fallback', uploadProgress: 0 };
    }
    renderAiAttachList();
  }
}

async function waitForPendingUploads() {
  const pending = aiPendingMedia.filter((m) => m.uploadState === 'uploading');
  if (!pending.length) return;
  setAiNoteStatus('รออัปโหลดไฟล์…', { kind: 'working' });
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    if (!aiPendingMedia.some((m) => m.uploadState === 'uploading')) return;
    await new Promise((r) => setTimeout(r, 200));
  }
}
/** @type {Array<{ name: string, isNew: boolean, on: boolean }>} */
let aiTagDraft = [];

const AI_SUMMARIZE_LABEL = 'สรุป';
let aiStatusResetTimer = null;

function setAiSummarizeLabel(text) {
  const btn = els.aiNoteSummarizeBtn;
  if (!btn) return;
  const label = btn.querySelector('.ai-sum-label');
  if (label) label.textContent = text;
  else btn.textContent = text;
}

/** Short status on the summarize button (no external status line). */
function setAiNoteStatus(message, { kind = 'idle', restoreMs = 0 } = {}) {
  const btn = els.aiNoteSummarizeBtn;
  if (!btn) return;
  if (aiStatusResetTimer) {
    clearTimeout(aiStatusResetTimer);
    aiStatusResetTimer = null;
  }
  btn.classList.remove('is-working', 'is-done', 'is-error');
  if (!message || kind === 'idle') {
    setAiSummarizeLabel(AI_SUMMARIZE_LABEL);
    return;
  }
  const short = String(message).length > 10 ? `${String(message).slice(0, 9)}…` : String(message);
  setAiSummarizeLabel(short);
  if (kind === 'working') btn.classList.add('is-working');
  else if (kind === 'done') btn.classList.add('is-done');
  else if (kind === 'error') btn.classList.add('is-error');
  if (restoreMs > 0) {
    aiStatusResetTimer = setTimeout(() => {
      if (aiNoteBusy) return;
      setAiSummarizeLabel(AI_SUMMARIZE_LABEL);
      btn.classList.remove('is-working', 'is-done', 'is-error');
      aiStatusResetTimer = null;
    }, restoreMs);
  }
}

function formatAiScheduleLabel(localValue) {
  if (!localValue) return '';
  const iso = fromDatetimeLocalValue(localValue);
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const day = d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });
    const time = d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', hour12: false });
    return `${day} · ${time}`;
  } catch {
    return shortDate(iso) || '';
  }
}

function syncAiScheduleDisplay() {
  const raw = els.aiNoteDraftSchedule?.value || '';
  const label = formatAiScheduleLabel(raw);
  if (els.aiNoteScheduleValue) {
    els.aiNoteScheduleValue.textContent = label || 'ยังไม่ตั้ง';
    els.aiNoteScheduleValue.classList.toggle('is-empty', !label);
  }
  if (els.aiNoteScheduleClear) els.aiNoteScheduleClear.hidden = !raw;
  if (els.aiNoteScheduleBtn) {
    els.aiNoteScheduleBtn.classList.toggle('has-value', Boolean(raw));
  }
  if (els.aiNoteNotifyRow) {
    els.aiNoteNotifyRow.classList.toggle('is-disabled', !raw);
  }
  updateAiCancelBtn();
}

function initAiScheduleControls() {
  // Tap lands on the datetime-local itself (label + overlay input).
  els.aiNoteDraftSchedule?.addEventListener('change', syncAiScheduleDisplay);
  els.aiNoteDraftSchedule?.addEventListener('input', syncAiScheduleDisplay);
  els.aiNoteScheduleClear?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (els.aiNoteDraftSchedule) els.aiNoteDraftSchedule.value = '';
    syncAiScheduleDisplay();
  });
  syncAiScheduleDisplay();
}

function captureAiFormSnapshot() {
  return {
    source: String(els.aiNoteSource?.value || ''),
    title: String(els.aiNoteDraftTitle?.value || ''),
    summary: String(els.aiNoteDraftSummary?.value || ''),
    schedule: els.aiNoteDraftSchedule?.value || '',
    priority: els.aiNoteDraftPriority?.value || NOTE_PRIORITY.NORMAL,
    recurrence: els.aiNoteDraftRecurrence?.value || '',
    remindBefore: normalizeRemindBefore(els.aiNoteDraftRemind?.value),
    notifyRepeat: normalizeNotifyRepeat(els.aiNoteDraftNotifyRepeat?.value),
    tagOns: aiTagDraft
      .filter((t) => t.on)
      .map((t) => t.name.toLowerCase())
      .sort()
      .join('|'),
    mediaIds: aiPendingMedia
      .map((m) => m.attachment?.id)
      .filter(Boolean)
      .join('|'),
    checklist: checklistDraftForSave()
      .map((c) => `${c.id}:${c.done ? 1 : 0}:${c.text}`)
      .join('|'),
  };
}

function isAiFormDirty() {
  if (aiFormMode === 'edit' && aiEditBaseline) {
    return JSON.stringify(captureAiFormSnapshot()) !== JSON.stringify(aiEditBaseline);
  }
  const source = String(els.aiNoteSource?.value || '').trim();
  const title = String(els.aiNoteDraftTitle?.value || '').trim();
  const summary = String(els.aiNoteDraftSummary?.value || '').trim();
  const schedule = els.aiNoteDraftSchedule?.value || '';
  const priority = els.aiNoteDraftPriority?.value || NOTE_PRIORITY.NORMAL;
  const recurrence = els.aiNoteDraftRecurrence?.value || '';
  const remindBefore = normalizeRemindBefore(els.aiNoteDraftRemind?.value);
  const notifyRepeat = normalizeNotifyRepeat(els.aiNoteDraftNotifyRepeat?.value);
  const tagsOn = aiTagDraft.some((t) => t.on);
  return Boolean(
    source ||
      title ||
      summary ||
      schedule ||
      aiPendingMedia.length ||
      checklistDraftForSave().length ||
      tagsOn ||
      (priority && priority !== NOTE_PRIORITY.NORMAL) ||
      recurrence ||
      remindBefore !== 'default' ||
      notifyRepeat !== 'none',
  );
}

function updateAiFormChrome() {
  const titleEl = document.getElementById('ai-note-title');
  if (titleEl) {
    titleEl.textContent = aiFormMode === 'edit' ? 'แก้ไขงาน · AI' : 'เพิ่มงานด้วย AI';
  }
  if (els.aiNoteConfirmBtn) {
    els.aiNoteConfirmBtn.textContent = aiFormMode === 'edit' ? 'บันทึก' : 'สร้าง';
  }
  if (els.aiNoteDeleteBtn) {
    els.aiNoteDeleteBtn.hidden = aiFormMode !== 'edit';
  }
  updateAiCancelBtn();
}

async function trashNoteFromAiEdit() {
  if (aiFormMode !== 'edit' || !aiEditNoteId) return;
  const note = getNoteById(aiEditNoteId);
  if (!note) return;
  const ok = await showConfirm('ย้ายโน้ตไปถังขยะ?', { okLabel: 'ย้ายไปถังขยะ', danger: true });
  if (!ok) return;
  closeAiNoteModal();
  await applyNoteAction(note.id, 'trash');
}

function updateAiCancelBtn() {
  const btn = els.aiNoteCancelBtn;
  if (!btn) return;
  const dirty = isAiFormDirty();
  const resetLabel = aiFormMode === 'edit' ? 'คืนค่าเดิม' : 'เริ่มใหม่';
  btn.textContent = dirty ? resetLabel : 'ยกเลิก';
  btn.dataset.mode = dirty ? 'reset' : 'cancel';
  btn.setAttribute('aria-label', dirty ? resetLabel : 'ยกเลิก');
}

function clearAiFormFields() {
  refreshScheduleSelectOptions();
  if (els.aiNoteSource) els.aiNoteSource.value = '';
  if (els.aiNoteDraftTitle) els.aiNoteDraftTitle.value = '';
  if (els.aiNoteDraftSummary) els.aiNoteDraftSummary.value = '';
  if (els.aiNoteDraftSchedule) els.aiNoteDraftSchedule.value = '';
  if (els.aiNoteDraftPriority) els.aiNoteDraftPriority.value = NOTE_PRIORITY.NORMAL;
  if (els.aiNoteDraftRecurrence) els.aiNoteDraftRecurrence.value = '';
  if (els.aiNoteDraftRemind) els.aiNoteDraftRemind.value = 'default';
  if (els.aiNoteDraftNotifyRepeat) els.aiNoteDraftNotifyRepeat.value = 'none';
  clearAiPendingMedia();
  aiChecklistDraft = [];
  renderAiChecklist();
  seedExistingTagChips();
  syncAiScheduleDisplay();
  setAiNoteStatus('');
}

function newChecklistItem(text = '', done = false) {
  return {
    id: crypto.randomUUID(),
    text: String(text || ''),
    done: Boolean(done),
  };
}

function renderAiChecklist() {
  const list = els.aiChecklistList;
  if (!list) return;
  list.innerHTML = '';
  aiChecklistDraft.forEach((item, index) => {
    const row = document.createElement('div');
    row.className = `ai-checklist-row${item.done ? ' is-done' : ''}`;
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = Boolean(item.done);
    cb.addEventListener('change', () => {
      aiChecklistDraft[index] = { ...item, done: cb.checked };
      renderAiChecklist();
      updateAiCancelBtn();
    });
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 200;
    input.placeholder = 'รายการย่อย…';
    input.value = item.text || '';
    input.addEventListener('input', () => {
      aiChecklistDraft[index] = { ...item, text: input.value, done: aiChecklistDraft[index]?.done };
      updateAiCancelBtn();
    });
    input.addEventListener('keydown', (e) => {
      // Desktop Thai/IME: Enter often confirms composition (keyCode 229 / isComposing).
      // Do not insert a row or re-render while composing — that drops mid-syllable text.
      if (e.key !== 'Enter') return;
      if (e.isComposing || e.keyCode === 229 || e.which === 229) return;
      e.preventDefault();
      aiChecklistDraft[index] = { ...item, text: input.value, done: aiChecklistDraft[index]?.done };
      aiChecklistDraft.splice(index + 1, 0, newChecklistItem());
      renderAiChecklist();
      const next = list.querySelectorAll('input[type="text"]')[index + 1];
      next?.focus();
    });
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'ai-checklist-remove';
    rm.setAttribute('aria-label', 'ลบข้อ');
    rm.textContent = '×';
    rm.addEventListener('click', () => {
      aiChecklistDraft.splice(index, 1);
      renderAiChecklist();
      updateAiCancelBtn();
    });
    row.append(cb, input, rm);
    list.appendChild(row);
  });
}

function checklistDraftForSave() {
  return normalizeChecklist(
    aiChecklistDraft
      .map((c) => ({ ...c, text: String(c.text || '').trim() }))
      .filter((c) => c.text),
  );
}

function exportNotesBackup() {
  const blob = exportNotesBlob(state.notesData);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `p-note-backup-${stamp}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  setStatus('ดาวน์โหลดสำรองแล้ว');
}

async function applyImportedNotes(text, { merge } = {}) {
  if (!requireSyncReady()) return false;
  const useMerge = merge ?? importMergePreferred;
  let next;
  try {
    next = importFromText(text, state.notesData, { merge: useMerge });
  } catch (err) {
    console.warn('import failed', err);
    setStatus('นำเข้าไม่สำเร็จ · ตรวจ JSON');
    return false;
  }
  if (!hasCloudContent(next)) {
    setStatus('ไฟล์ว่างหรือไม่ใช่ข้อมูลแคลโน้ต');
    return false;
  }
  const calDays = Array.isArray(next.calorie?.days) ? next.calorie.days.length : 0;
  const ok = await showConfirm(
    useMerge
      ? `รวมข้อมูลเข้าของเดิม? วันแคล ${calDays} · โน้ต ${next.notes.length}`
      : `แทนที่ข้อมูลทั้งหมดด้วยสำรองนี้? วันแคล ${calDays} · โน้ต ${next.notes.length}`,
    { okLabel: useMerge ? 'รวม' : 'แทนที่', danger: !useMerge },
  );
  if (!ok) return false;
  state.notesData = next;
  state.syncBaseUpdatedAt = next.updatedAt || null;
  saveNotesLocalFirst();
  renderNotesList();
  renderTagManager();
  refreshNoteNotifications();
  scheduleUserContextRefresh();
  if (!state.authUser) {
    setStatus(useMerge ? 'รวมแล้วในเครื่อง · ล็อกอินเพื่อบันทึกคลาวด์' : 'นำเข้าแล้วในเครื่อง · ล็อกอินเพื่อบันทึกคลาวด์');
    setAuthOverlayVisible(true, { relink: false, pinMode: false });
  } else {
    setStatus(useMerge ? 'รวมสำรองแล้ว' : 'นำเข้าแทนที่แล้ว');
  }
  return true;
}

/**
 * Cloud write standard: always merge inside a Firestore transaction.
 * Never getDoc → setDoc outside a txn — phone/desktop concurrent saves
 * would otherwise replace the whole shared doc and drop the other device's
 * newer notes / meals.
 */
/**
 * Settings blob for a cloud write. Adopt the cloud copy first when it is newer, so a device
 * pushing meals with stale local settings can't overwrite another device's newer settings.
 */
function settingsSyncForPush(remoteRaw) {
  if (remoteRaw?.settingsSync) applySettingsFromCloudPayload(remoteRaw);
  return settingsForCloud(state.settings);
}

async function safePushRemote(data) {
  if (pendingOwnsCloudPush()) return flushPendingWritesToCloud();
  const spaceId = state.spaceId || getSpaceId();
  let result;
  try {
    result = await pushRemoteNotesMerged(spaceId, (remoteRaw) => {
      const remote = normalizeNotesData(remoteRaw);
      // Live memory wins over any queued snapshot (local-first).
      const live = normalizeNotesData(state.notesData || data);
      const remoteHas = hasCloudContent(remote);
      const liveHas = hasCloudContent(live);

      // Sparse/empty local must never overwrite a filled Firestore space.
      if (!liveHas && remoteHas) {
        return { write: false, data: remote };
      }
      if (!liveHas) {
        return { write: false, data: live };
      }
      if (remoteHas) {
        const merged = mergeNotesByUpdatedAt(live, remote);
        const freshest = mergeNotesByUpdatedAt(normalizeNotesData(state.notesData), merged);
        return {
          write: true,
          data: freshest,
          settingsSync: settingsSyncForPush(remoteRaw),
        };
      }
      return {
        write: true,
        data: live,
        settingsSync: settingsSyncForPush(remoteRaw),
      };
    });
  } catch (err) {
    // Never setDoc-blind when we cannot read/merge cloud — keep local until retry.
    if (err?.code === 'DOC_TOO_BIG') {
      setStatus('ข้อมูลใกล้เต็ม · สำรองแล้วลบวันเก่า', { forceToast: true, ms: 6000 });
    }
    throw err;
  }

  const saved = result?.data;
  const savedNorm = normalizeNotesData(saved);
  const pushedKey = notesContentKey(savedNorm);
  const liveNow = normalizeNotesData(state.notesData);
  const liveKey = notesContentKey(liveNow);

  if (!result?.written) {
    state.syncBaseUpdatedAt = saved?.updatedAt || state.syncBaseUpdatedAt;
    return saved;
  }

  // Same content as pushed (typical watch echo) — adopt memory, never re-queue.
  if (liveKey === pushedKey) {
    state.syncBaseUpdatedAt = saved?.updatedAt || liveNow.updatedAt;
    return saved;
  }
  // Adopt the committed union first; only edits that landed mid-push remain
  // "newer" and get a quiet background retry (no toast, no re-push loop).
  const adopted = mergeNotesByUpdatedAt(liveNow, savedNorm);
  state.notesData = adopted;
  saveNotes(state.notesData);
  if (localNeedsRemotePush(adopted, savedNorm)) {
    saveManager.scheduleSave(() => state.notesData);
  }
  state.syncBaseUpdatedAt = saved?.updatedAt || liveNow.updatedAt;
  return saved;
}

function fillAiFormFromNote(note) {
  if (!note) return;
  refreshScheduleSelectOptions();
  if (els.aiNoteSource) els.aiNoteSource.value = '';
  if (els.aiNoteDraftTitle) els.aiNoteDraftTitle.value = note.title || '';
  if (els.aiNoteDraftSummary) els.aiNoteDraftSummary.value = note.content || '';
  if (els.aiNoteDraftSchedule) {
    els.aiNoteDraftSchedule.value = toDatetimeLocalValue(note.scheduledAt);
  }
  if (els.aiNoteDraftPriority) els.aiNoteDraftPriority.value = notePriority(note);
  if (els.aiNoteDraftRecurrence) {
    fillSelectOptions(
      els.aiNoteDraftRecurrence,
      buildRecurrenceSelectOptions(getMonthPresets()),
      normalizeRecurrence(note.recurrence) || '',
    );
  }
  if (els.aiNoteDraftRemind) {
    els.aiNoteDraftRemind.value = normalizeRemindBefore(note.remindBefore);
  }
  if (els.aiNoteDraftNotifyRepeat) {
    fillSelectOptions(
      els.aiNoteDraftNotifyRepeat,
      buildNotifyRepeatSelectOptions(getMonthPresets()),
      normalizeNotifyRepeat(note.notifyRepeat),
    );
  }

  const noteTagIds = new Set(note.tagIds || []);
  const tags = state.notesData.tags || [];
  aiTagDraft = tags.map((t) => ({
    name: t.name,
    isNew: false,
    on: noteTagIds.has(t.id),
  }));
  // Keep selected tags first for visibility
  aiTagDraft.sort((a, b) => Number(b.on) - Number(a.on));
  renderAiTagChips();

  aiPendingMedia = normalizeAttachments(note.attachments).map((a) => ({
    attachment: { ...a },
    aiPart: null,
  }));
  renderAiAttachList();
  aiChecklistDraft = normalizeChecklist(note.checklist);
  renderAiChecklist();
  syncAiScheduleDisplay();
  setAiNoteStatus('');
}

function resetAiAddForm() {
  if (aiFormMode === 'edit' && aiEditNoteId) {
    const note = getNoteById(aiEditNoteId);
    if (note) {
      fillAiFormFromNote(note);
      aiEditBaseline = captureAiFormSnapshot();
      updateAiFormChrome();
      focusAiSourceField();
      return;
    }
  }
  clearAiFormFields();
  updateAiFormChrome();
  focusAiSourceField();
}

function pasteDraftDetailsIntoSource() {
  const title = String(els.aiNoteDraftTitle?.value || '').trim();
  const summary = String(els.aiNoteDraftSummary?.value || '').trim();
  if (!title && !summary) {
    setAiNoteStatus('ยังไม่มีรายละเอียดสรุป', { kind: 'error', restoreMs: 2200 });
    return;
  }
  const parts = [];
  if (title) parts.push(title);
  if (summary) parts.push(summary);
  const block = `${parts.join('\n\n')}\n\n`;
  if (!els.aiNoteSource) return;
  els.aiNoteSource.value = block;
  try {
    els.aiNoteSource.focus({ preventScroll: false });
    const end = els.aiNoteSource.value.length;
    els.aiNoteSource.setSelectionRange(end, end);
  } catch {
    els.aiNoteSource.focus();
  }
  updateAiCancelBtn();
  setAiNoteStatus('วางแล้ว · ใส่คำสั่งเพิ่มแล้วกดสรุป', { kind: 'done', restoreMs: 2600 });
}

function focusAiSourceField() {
  const el = els.aiNoteSource;
  if (!el) return;
  const run = () => {
    try {
      el.focus({ preventScroll: false });
    } catch {
      el.focus();
    }
  };
  run();
  queueMicrotask(run);
  requestAnimationFrame(() => setTimeout(run, 40));
}

function onAiCancelOrReset() {
  if (els.aiNoteCancelBtn?.dataset.mode === 'reset') {
    resetAiAddForm();
    setStatus(
      aiFormMode === 'edit' ? 'คืนค่าเดิมของโน้ตแล้ว' : 'เคลียร์ฟอร์มแล้ว · พร้อมกรอกใหม่',
    );
    return;
  }
  requestCloseAiNoteModal();
}

/** Close AI form; ask before discarding typed work (desktop click-outside / Esc). */
async function requestCloseAiNoteModal() {
  if (!els.aiNoteModal || els.aiNoteModal.hidden) return;
  if (aiNoteBusy) return;
  if (isAiFormDirty()) {
    const ok = await showConfirm('ทิ้งสิ่งที่พิมพ์ไว้?', {
      okLabel: 'ทิ้ง',
      cancelLabel: 'กลับไปแก้',
      danger: true,
    });
    if (!ok) return;
  }
  closeAiNoteModal();
}

function bindAiFormDirtyWatchers() {
  const bump = () => updateAiCancelBtn();
  [
    els.aiNoteSource,
    els.aiNoteDraftTitle,
    els.aiNoteDraftSummary,
    els.aiNoteDraftPriority,
    els.aiNoteDraftRecurrence,
    els.aiNoteDraftRemind,
    els.aiNoteDraftNotifyRepeat,
  ]
    .filter(Boolean)
    .forEach((el) => {
      el.addEventListener('input', bump);
      el.addEventListener('change', bump);
    });
  els.aiNoteDraftRecurrence?.addEventListener('change', ensureAiScheduleAnchor);
  els.aiNoteDraftNotifyRepeat?.addEventListener('change', ensureAiScheduleAnchor);
}

function seedExistingTagChips() {
  const existing = state.notesData.tags || [];
  aiTagDraft = existing.slice(0, 12).map((t) => ({
    name: t.name,
    isNew: false,
    on: false,
  }));
  renderAiTagChips();
}

function formatBytes(n) {
  const b = Number(n) || 0;
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

function clearAiPendingMedia() {
  aiPendingMedia.forEach((m) => {
    const url = m?.attachment?.previewUrl;
    if (url && String(url).startsWith('blob:')) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        /* ignore */
      }
    }
  });
  aiPendingMedia = [];
  if (els.aiNoteCamera) els.aiNoteCamera.value = '';
  if (els.aiNoteFile) els.aiNoteFile.value = '';
  renderAiAttachList();
}

/** @type {{ list: object[], index: number, blobUrl: string|null, gen: number }} */
let attachViewerState = { list: [], index: 0, blobUrl: null, gen: 0 };

function revokeAttachViewerBlob() {
  if (attachViewerState.blobUrl) {
    try {
      URL.revokeObjectURL(attachViewerState.blobUrl);
    } catch {
      /* ignore */
    }
    attachViewerState.blobUrl = null;
  }
}

function fileKindLabel(a) {
  const mime = String(a?.mimeType || '');
  if (mime.startsWith('image/')) return 'รูปภาพ';
  if (mime === 'application/pdf' || /\.pdf$/i.test(a?.name || '')) return 'PDF';
  if (mime.startsWith('text/')) return 'ข้อความ';
  return 'ไฟล์';
}

function canInlinePreview(a) {
  const mime = String(a?.mimeType || '');
  if (mime.startsWith('image/')) return 'image';
  if (mime === 'application/pdf' || /\.pdf$/i.test(a?.name || '')) return 'pdf';
  if (mime.startsWith('text/')) return 'text';
  return null;
}

async function renderAttachViewerContent() {
  const wrap = els.attachViewerBody;
  if (!wrap) return;
  revokeAttachViewerBlob();
  wrap.innerHTML = '';
  const list = attachViewerState.list;
  const a = list[attachViewerState.index];
  if (!a) return;
  const gen = ++attachViewerState.gen;

  if (els.attachViewerTitle) els.attachViewerTitle.textContent = a.name || 'เอกสาร';
  if (els.attachViewerSub) {
    els.attachViewerSub.textContent = [
      fileKindLabel(a),
      formatBytes(a.size),
      list.length > 1 ? `${attachViewerState.index + 1}/${list.length}` : '',
      'กำลังโหลด…',
    ]
      .filter(Boolean)
      .join(' · ');
  }

  let url = '';
  try {
    if (a.data) {
      const blob = attachmentToBlob(a);
      url = URL.createObjectURL(blob);
      attachViewerState.blobUrl = url;
    } else {
      url = await resolveAttachmentUrl(a);
    }
  } catch (err) {
    console.warn('viewer resolve failed', err);
  }
  if (gen !== attachViewerState.gen) return;

  if (!url) {
    wrap.innerHTML = '<p class="attach-viewer-fallback">โหลดไฟล์ไม่สำเร็จ</p>';
    return;
  }

  if (els.attachViewerSub) {
    els.attachViewerSub.textContent = [
      fileKindLabel(a),
      formatBytes(a.size),
      a.storagePath ? 'เต็ม' : '',
      list.length > 1 ? `${attachViewerState.index + 1}/${list.length}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }
  if (els.attachViewerDownload) {
    els.attachViewerDownload.href = url;
    els.attachViewerDownload.download = a.name || 'file';
  }
  const multi = list.length > 1;
  if (els.attachViewerPrev) els.attachViewerPrev.hidden = !multi;
  if (els.attachViewerNext) els.attachViewerNext.hidden = !multi;

  const mode = canInlinePreview(a);
  if (mode === 'image') {
    const img = document.createElement('img');
    img.className = 'attach-viewer-image';
    img.src = url;
    img.alt = a.name || 'รูปแนบ';
    wrap.appendChild(img);
    return;
  }
  if (mode === 'pdf' && String(a?.mimeType || '') === 'application/pdf') {
    const frame = document.createElement('iframe');
    frame.className = 'attach-viewer-frame';
    frame.title = a.name || 'PDF';
    frame.sandbox = '';
    frame.src = url;
    wrap.appendChild(frame);
    const fallback = document.createElement('p');
    fallback.className = 'attach-viewer-fallback';
    fallback.innerHTML =
      'ถ้าดู PDF ไม่ได้ในเครื่องนี้ ใช้ปุ่ม <strong>↓</strong> เพื่อดาวน์โหลด/เปิดภายนอก';
    wrap.appendChild(fallback);
    return;
  }
  if (mode === 'text') {
    const pre = document.createElement('pre');
    pre.className = 'attach-viewer-text';
    if (a.data) {
      try {
        const bin = atob(String(a.data || ''));
        let text = '';
        for (let i = 0; i < bin.length; i += 1) text += bin[i];
        pre.textContent = text.slice(0, 200000) || '(ว่าง)';
      } catch {
        pre.textContent = '(อ่านข้อความไม่สำเร็จ — ลองดาวน์โหลด)';
      }
    } else {
      pre.textContent = 'กำลังโหลดข้อความ…';
      fetch(url)
        .then((r) => r.text())
        .then((t) => {
          if (gen !== attachViewerState.gen) return;
          pre.textContent = String(t).slice(0, 200000) || '(ว่าง)';
        })
        .catch(() => {
          if (gen !== attachViewerState.gen) return;
          pre.textContent = '(อ่านข้อความไม่สำเร็จ — ลองดาวน์โหลด)';
        });
    }
    wrap.appendChild(pre);
    return;
  }

  const box = document.createElement('div');
  box.className = 'attach-viewer-file';
  box.innerHTML = `
    <div class="attach-viewer-file-icon" aria-hidden="true">ไฟล์</div>
    <p class="attach-viewer-file-name">${escapeHtml(a.name || 'ไฟล์')}</p>
    <p class="attach-viewer-file-meta">${escapeHtml(fileKindLabel(a))} · ${escapeHtml(formatBytes(a.size))}</p>
  `;
  const openBtn = document.createElement('a');
  openBtn.className = 'btn btn-primary';
  openBtn.href = url;
  openBtn.download = a.name || 'file';
  openBtn.target = '_blank';
  openBtn.rel = 'noopener';
  openBtn.textContent = 'ดาวน์โหลด / เปิดไฟล์';
  box.appendChild(openBtn);
  wrap.appendChild(box);
}

function openAttachViewer(list, index = 0) {
  const items = normalizeAttachments(list);
  if (!items.length || !els.attachViewer) return;
  attachViewerState.list = items;
  attachViewerState.index = Math.max(0, Math.min(index, items.length - 1));
  els.attachViewer.hidden = false;
  renderAttachViewerContent();
}

function closeAttachViewer() {
  if (!els.attachViewer) return;
  els.attachViewer.hidden = true;
  if (els.attachViewerBody) els.attachViewerBody.innerHTML = '';
  revokeAttachViewerBlob();
  attachViewerState = { list: [], index: 0, blobUrl: null, gen: attachViewerState.gen + 1 };
}

function stepAttachViewer(delta) {
  const n = attachViewerState.list.length;
  if (n < 2) return;
  attachViewerState.index = (attachViewerState.index + delta + n) % n;
  renderAttachViewerContent();
}

function initAttachViewer() {
  els.attachViewerClose?.addEventListener('click', closeAttachViewer);
  els.attachViewerBackdrop?.addEventListener('click', closeAttachViewer);
  els.attachViewerPrev?.addEventListener('click', () => stepAttachViewer(-1));
  els.attachViewerNext?.addEventListener('click', () => stepAttachViewer(1));
  document.addEventListener('keydown', (e) => {
    if (!els.attachViewer || els.attachViewer.hidden) return;
    if (e.key === 'Escape') closeAttachViewer();
    if (e.key === 'ArrowLeft') stepAttachViewer(-1);
    if (e.key === 'ArrowRight') stepAttachViewer(1);
  });
}

function renderAiAttachList() {
  const wrap = els.aiNoteAttachList;
  const docs = els.aiNoteDocs;
  if (!wrap) return;
  wrap.innerHTML = '';
  if (!aiPendingMedia.length) {
    if (docs) docs.hidden = true;
    return;
  }
  if (docs) docs.hidden = false;
  const list = aiPendingMedia.map((m) => m.attachment).filter(Boolean);
  aiPendingMedia.forEach((item, index) => {
    const a = item.attachment;
    const uploading = item.uploadState === 'uploading';
    const shell = document.createElement('div');
    shell.className = 'ai-note-attach-shell';
    shell.dataset.attachId = a.id || '';
    if (uploading) shell.classList.add('is-uploading');

    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'ai-note-attach-item';
    row.setAttribute('aria-label', `ดู ${a.name || 'เอกสาร'}`);
    if (a.kind === 'image' && (a.previewUrl || a.data)) {
      const img = document.createElement('img');
      img.alt = '';
      img.src = a.previewUrl || attachmentDataUrl(a);
      row.appendChild(img);
    } else if (a.kind === 'image' && a.storagePath) {
      const img = document.createElement('img');
      img.alt = '';
      img.src = '';
      row.appendChild(img);
      resolveAttachmentUrl(a).then((url) => {
        if (url) img.src = url;
      });
    } else {
      const icon = document.createElement('span');
      icon.className = 'ai-note-attach-file-icon';
      icon.textContent = canInlinePreview(a) === 'pdf' ? 'PDF' : 'ไฟล์';
      row.appendChild(icon);
    }
    const meta = document.createElement('div');
    meta.className = 'ai-note-attach-meta';
    const name = document.createElement('span');
    name.className = 'ai-note-attach-name';
    name.textContent = a.name || 'ไฟล์';
    const sub = document.createElement('span');
    sub.className = 'ai-note-attach-sub';
    let statusBit = 'แตะเพื่อดู';
    if (uploading) statusBit = `กำลังอัปโหลด… ${item.uploadProgress || 0}%`;
    else if (item.uploadState === 'done' || a.storagePath) statusBit = 'อัปโหลดแล้ว · เต็ม';
    else if (item.uploadState === 'fallback') statusBit = 'เก็บในเครื่อง';
    else if (item.uploadState === 'error') statusBit = 'อัปโหลดไม่สำเร็จ';
    else if (a.kind === 'image' && a.fullRes) statusBit = 'เต็ม · แตะเพื่อดู';
    const bits = [fileKindLabel(a), formatBytes(a.size), statusBit];
    sub.textContent = bits.join(' · ');
    meta.append(name, sub);
    if (uploading) {
      const bar = document.createElement('div');
      bar.className = 'ai-note-upload-bar';
      bar.setAttribute('aria-hidden', 'true');
      const fill = document.createElement('div');
      fill.className = 'ai-note-upload-bar-fill';
      fill.style.width = `${item.uploadProgress || 0}%`;
      bar.appendChild(fill);
      meta.appendChild(bar);
    }
    row.appendChild(meta);
    const chev = document.createElement('span');
    chev.className = 'ai-note-attach-open';
    chev.setAttribute('aria-hidden', 'true');
    chev.textContent = '›';
    row.appendChild(chev);
    row.addEventListener('click', () => openAttachViewer(list, index));
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'ai-note-attach-remove';
    rm.setAttribute('aria-label', 'ลบเอกสาร');
    rm.textContent = '×';
    rm.addEventListener('click', (e) => {
      e.stopPropagation();
      const removed = aiPendingMedia[index];
      if (removed?.attachment?.storagePath) {
        deleteCloudFile(removed.attachment.storagePath).catch(() => {});
      }
      if (removed?.attachment?.previewUrl?.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(removed.attachment.previewUrl);
        } catch {
          /* ignore */
        }
      }
      aiPendingMedia.splice(index, 1);
      renderAiAttachList();
      setAiNoteStatus(
        aiPendingMedia.length ? `แนบ ${aiPendingMedia.length}` : '',
        { kind: aiPendingMedia.length ? 'done' : 'idle', restoreMs: 1600 },
      );
    });
    shell.append(row, rm);
    wrap.appendChild(shell);
  });
  updateAiCancelBtn();
}

function appendCardAttachments(item, note) {
  const atts = normalizeAttachments(note.attachments);
  if (!atts.length) return;
  const strip = document.createElement('div');
  strip.className = 'card-attach-strip';
  strip.setAttribute('aria-label', `เอกสารแนบ ${atts.length} รายการ`);
  atts.slice(0, 4).forEach((a, i) => {
    const thumb = document.createElement('button');
    thumb.type = 'button';
    thumb.className = 'card-attach-thumb';
    thumb.title = a.name || 'เอกสาร';
    thumb.setAttribute('aria-label', `ดู ${a.name || 'เอกสาร'}`);
    if (a.kind === 'image') {
      const img = document.createElement('img');
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      if (a.previewUrl || a.data) {
        img.src = a.previewUrl || attachmentDataUrl(a);
      } else if (a.storagePath) {
        img.src = '';
        resolveAttachmentUrl(a).then((url) => {
          if (url) img.src = url;
        });
      }
      thumb.appendChild(img);
    } else {
      thumb.classList.add('is-file');
      thumb.textContent = canInlinePreview(a) === 'pdf' ? 'PDF' : 'ไฟล์';
    }
    thumb.addEventListener('pointerdown', (e) => e.stopPropagation());
    thumb.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openAttachViewer(atts, i);
    });
    strip.appendChild(thumb);
  });
  if (atts.length > 4) {
    const more = document.createElement('span');
    more.className = 'card-attach-more';
    more.textContent = `+${atts.length - 4}`;
    strip.appendChild(more);
  }
  item.appendChild(strip);
}

function renderAiTagChips() {
  const wrap = els.aiNoteTagChips;
  if (!wrap) return;
  wrap.innerHTML = '';
  aiTagDraft.forEach((item, index) => {
    const existing = (state.notesData.tags || []).find(
      (t) => t.name.toLowerCase() === item.name.toLowerCase(),
    );
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `ai-note-tag-chip${item.on ? ' is-on' : ''}${item.isNew ? ' is-new' : ''}`;
    btn.textContent = item.name;
    if (item.on) btn.style.setProperty('--tag', safeTagColor(existing?.color));
    else btn.style.removeProperty('--tag');
    btn.addEventListener('click', () => {
      aiTagDraft[index].on = !aiTagDraft[index].on;
      renderAiTagChips();
    });
    wrap.appendChild(btn);
  });
  updateAiCancelBtn();
}

function applyAiDraftToForm(draft) {
  if (els.aiNoteDraftTitle) els.aiNoteDraftTitle.value = draft.title || '';
  if (els.aiNoteDraftSummary) els.aiNoteDraftSummary.value = draft.summary || '';
  if (els.aiNoteDraftSchedule) {
    els.aiNoteDraftSchedule.value = toDatetimeLocalValue(draft.scheduledAt);
  }
  syncAiScheduleDisplay();
  if (els.aiNoteDraftPriority) {
    const p = draft.priority;
    els.aiNoteDraftPriority.value = Object.values(NOTE_PRIORITY).includes(p)
      ? p
      : NOTE_PRIORITY.NORMAL;
  }
  if (els.aiNoteDraftRecurrence) {
    els.aiNoteDraftRecurrence.value = normalizeRecurrence(draft.recurrence) || '';
  }
  const existingNames = new Set(
    (state.notesData.tags || []).map((t) => t.name.toLowerCase()),
  );
  const suggested = (draft.tags || []).map((name) => ({
    name,
    isNew: !existingNames.has(name.toLowerCase()),
    on: true,
  }));
  // Keep other existing tags (off) so user can tap to add
  const suggestedKeys = new Set(suggested.map((s) => s.name.toLowerCase()));
  const extras = (state.notesData.tags || [])
    .filter((t) => !suggestedKeys.has(t.name.toLowerCase()))
    .slice(0, 10)
    .map((t) => ({ name: t.name, isNew: false, on: false }));
  aiTagDraft = [...suggested, ...extras];
  renderAiTagChips();
  updateAiCancelBtn();
}

function renderEditorAttachments(note) {
  const wrap = els.noteAttachments;
  if (!wrap) return;
  const list = normalizeAttachments(note?.attachments);
  wrap.innerHTML = '';
  if (!list.length) {
    wrap.hidden = true;
    return;
  }
  wrap.hidden = false;
  list.forEach((a, index) => {
    const row = document.createElement('div');
    row.className = 'note-attach-item';
    if (a.kind === 'image') {
      const img = document.createElement('img');
      if (a.previewUrl || a.data) {
        img.src = a.previewUrl || attachmentDataUrl(a);
      } else if (a.storagePath) {
        img.src = '';
        resolveAttachmentUrl(a).then((url) => {
          if (url) img.src = url;
        });
      }
      img.alt = a.name || 'รูปแนบ';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.addEventListener('click', () => openAttachViewer(list, index));
      row.appendChild(img);
    }
    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'note-attach-link';
    openBtn.textContent = a.kind === 'image' ? (a.name || 'รูป') : (a.name || 'ไฟล์');
    openBtn.addEventListener('click', () => openAttachViewer(list, index));
    row.appendChild(openBtn);
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'btn btn-text';
    rm.textContent = 'ลบ';
    rm.addEventListener('click', () => {
      const active = getActiveNote();
      if (!active) return;
      if (a.storagePath) deleteCloudFile(a.storagePath).catch(() => {});
      const next = {
        ...active,
        attachments: (active.attachments || []).filter((x) => x.id !== a.id),
        updatedAt: new Date().toISOString(),
      };
      state.notesData = updateNoteInData(state.notesData, next);
      renderEditorAttachments(next);
      autosave();
    });
    row.appendChild(rm);
    wrap.appendChild(row);
  });
}

function openAddNoteModal() {
  if (!els.aiNoteModal) return;
  aiFormMode = 'create';
  aiEditNoteId = null;
  aiEditBaseline = null;
  clearAiFormFields();
  updateAiFormChrome();
  const titleEl = document.getElementById('ai-note-title');
  if (titleEl) titleEl.textContent = 'เพิ่มงาน';
  const more = document.getElementById('ai-note-more');
  if (more) more.open = false;
  els.aiNoteModal.hidden = false;
  queueMicrotask(() => focusAiNoteTitle({ select: false }));
}

/** Blank note — same form, jump straight to title (no AI step required). */
function openQuickNoteModal() {
  if (!els.aiNoteModal) return;
  openAddNoteModal();
  const titleEl = document.getElementById('ai-note-title');
  if (titleEl) titleEl.textContent = 'จดโน้ตว่าง';
  queueMicrotask(() => focusAiNoteTitle({ select: false }));
}

function setSearchOpen(open, { focus = true } = {}) {
  if (!els.noteSearchRow) return;
  els.noteSearchRow.hidden = !open;
  els.searchToggleBtn?.setAttribute('aria-expanded', open ? 'true' : 'false');
  els.searchToggleBtn?.classList.toggle('is-active', open || Boolean(state.searchQuery));
  if (open && focus) {
    queueMicrotask(() => els.noteSearchInput?.focus());
  }
}

function applySearchQuery(raw) {
  state.searchQuery = String(raw || '');
  if (els.noteSearchClear) {
    els.noteSearchClear.hidden = !String(state.searchQuery).trim();
  }
  els.searchToggleBtn?.classList.toggle(
    'is-active',
    Boolean(String(state.searchQuery).trim()) || !(els.noteSearchRow?.hidden),
  );
  renderNotesList();
}

function openEditNoteModal(noteId) {
  if (!els.aiNoteModal) return;
  const note = getNoteById(noteId);
  if (!note) return;
  aiFormMode = 'edit';
  aiEditNoteId = noteId;
  fillAiFormFromNote(note);
  aiEditBaseline = captureAiFormSnapshot();
  updateAiFormChrome();
  els.aiNoteModal.hidden = false;
  // Prefer title for edit; fall back to source for voice dictation.
  queueMicrotask(() => {
    if (els.aiNoteDraftTitle) focusAiNoteTitle({ select: true });
    else focusAiSourceField();
  });
}

function closeAiNoteModal() {
  if (!els.aiNoteModal) return;
  els.aiNoteModal.hidden = true;
  aiNoteBusy = false;
  aiFormMode = 'create';
  aiEditNoteId = null;
  aiEditBaseline = null;
  clearAiPendingMedia();
  if (els.aiNoteSummarizeBtn) els.aiNoteSummarizeBtn.disabled = false;
  if (els.aiNoteConfirmBtn) els.aiNoteConfirmBtn.disabled = false;
  setAiNoteStatus('');
  updateAiFormChrome();
}

async function addAiMediaFiles(fileList) {
  const files = Array.from(fileList || []).filter(Boolean);
  if (!files.length) return;
  setAiNoteStatus('เตรียมไฟล์…', { kind: 'working' });
  for (const file of files) {
    if (aiPendingMedia.length >= 6) {
      setAiNoteStatus('แนบได้สูงสุด 6', { kind: 'error', restoreMs: 2200 });
      break;
    }
    try {
      const { prepareAiMedia } = await loadGeminiMod();
      const prepared = await prepareAiMedia(file);
      const index = aiPendingMedia.length;
      aiPendingMedia.push({
        ...prepared,
        uploadState: 'pending',
        uploadProgress: 0,
      });
      renderAiAttachList();
      // Upload original bytes in background — UI already shows preview
      startCloudUpload(index);
    } catch (err) {
      const code = err?.code || '';
      if (code === 'too_large') setAiNoteStatus('ไฟล์ใหญ่เกิน 40MB', { kind: 'error', restoreMs: 2200 });
      else setAiNoteStatus('ใช้ไฟล์ไม่ได้', { kind: 'error', restoreMs: 2200 });
      console.warn('ai media failed', err);
    }
  }
  renderAiAttachList();
  if (aiPendingMedia.length) {
    const uploading = aiPendingMedia.some((m) => m.uploadState === 'uploading');
    setAiNoteStatus(
      uploading ? `แนบ ${aiPendingMedia.length} · กำลังอัปโหลด…` : `แนบ ${aiPendingMedia.length}`,
      { kind: uploading ? 'working' : 'done', restoreMs: uploading ? 0 : 2000 },
    );
  }
}

async function runAiSummarize() {
  if (aiNoteBusy) return;
  const source = String(els.aiNoteSource?.value || '').trim();
  const titleHint = String(els.aiNoteDraftTitle?.value || '').trim();
  const summaryHint = String(els.aiNoteDraftSummary?.value || '').trim();
  const combined = [source, titleHint, summaryHint].filter(Boolean).join('\n');
  if (!combined && !aiPendingMedia.length) {
    setAiNoteStatus('ใส่ข้อความก่อน', { kind: 'error', restoreMs: 2200 });
    return;
  }
  const apiKey = String(state.settings.geminiApiKey || '').trim();
  if (!apiKey) {
    setAiNoteStatus('ตั้งค่า API key', { kind: 'error', restoreMs: 2400 });
    openSettings();
    els.geminiApiKey?.focus();
    return;
  }
  aiNoteBusy = true;
  if (els.aiNoteSummarizeBtn) els.aiNoteSummarizeBtn.disabled = true;
  const aiImages = aiPendingMedia.map((m) => m.aiPart).filter(Boolean);
  setAiNoteStatus(aiImages.length ? 'กำลังอ่าน…' : 'กำลังสรุป…', { kind: 'working' });
  try {
    const [{ summarizeToNoteDraft }, uc] = await Promise.all([
      loadGeminiMod(),
      loadUserContextMod(),
    ]);
    const ctx = uc.refreshUserContext(state.notesData);
    const memory =
      (await currentAiMemoryMd()) || ctx.md || uc.loadUserContextMd() || '';
    let draft = await summarizeToNoteDraft(apiKey, combined || source, {
      model: state.settings.geminiModel,
      existingTags: state.notesData.tags || [],
      images: aiImages,
      userContextMd: memory,
      now: new Date(),
    });
    draft = uc.refineDraftWithContext(
      draft,
      state.notesData,
      `${combined}\n${draft.title || ''}\n${draft.summary || ''}`,
      { aiTagRules: state.settings.aiTagRules },
    );
    applyAiDraftToForm(draft);
    setAiNoteStatus('สรุปแล้ว', { kind: 'done', restoreMs: 2600 });
    els.aiNoteDraftTitle?.focus();
  } catch (err) {
    const code = err?.code || '';
    if (code === 'missing_api_key') setAiNoteStatus('ยังไม่มี API key', { kind: 'error', restoreMs: 2600 });
    else if (code === 'empty_input') setAiNoteStatus('ใส่ข้อความก่อน', { kind: 'error', restoreMs: 2200 });
    else if (code === 'too_long') setAiNoteStatus('ข้อความยาวเกิน', { kind: 'error', restoreMs: 2200 });
    else if (code === 'bad_key') setAiNoteStatus('API key ไม่ถูก', { kind: 'error', restoreMs: 2600 });
    else if (code === 'network') setAiNoteStatus('เชื่อมต่อไม่ได้', { kind: 'error', restoreMs: 2600 });
    else setAiNoteStatus('สรุปไม่สำเร็จ', { kind: 'error', restoreMs: 2600 });
  } finally {
    aiNoteBusy = false;
    if (els.aiNoteSummarizeBtn) els.aiNoteSummarizeBtn.disabled = false;
  }
}

async function confirmAiNoteDraft() {
  // Desktop double-click on สร้าง/บันทึก used to create duplicate notes.
  if (aiNoteBusy) return;
  const title = stripLeadingEmoji(String(els.aiNoteDraftTitle?.value || '').trim() || 'โน้ต');
  const content = String(els.aiNoteDraftSummary?.value || '').trim();

  if (aiPendingMedia.some((m) => m.uploadState === 'error' && m.attachment?.needsCloud && !m.attachment?.data)) {
    setAiNoteStatus('มีไฟล์อัปโหลดไม่สำเร็จ', { kind: 'error', restoreMs: 2400 });
    return;
  }

  aiNoteBusy = true;
  if (els.aiNoteConfirmBtn) els.aiNoteConfirmBtn.disabled = true;
  if (els.aiNoteSummarizeBtn) els.aiNoteSummarizeBtn.disabled = true;

  try {
    await waitForPendingUploads();

    const attachments = attachmentsForPersist(
      aiPendingMedia.map((m) => m.attachment).filter(Boolean),
    );
    const checklist = checklistDraftForSave();
    if (!title && !content && !attachments.length && !checklist.length) {
      setAiNoteStatus('ใส่หัวข้อก่อน', { kind: 'error', restoreMs: 2200 });
      return;
    }

    let data = state.notesData;
    const tagIds = [];
    for (const item of aiTagDraft) {
      if (!item.on) continue;
      const result = addTag(data, item.name);
      data = result.data;
      if (result.tag) tagIds.push(result.tag.id);
    }

    let scheduleAt = fromDatetimeLocalValue(els.aiNoteDraftSchedule?.value);
    const priority = els.aiNoteDraftPriority?.value;
    const recurrence = normalizeRecurrence(els.aiNoteDraftRecurrence?.value);
    const remindBefore = normalizeRemindBefore(els.aiNoteDraftRemind?.value);
    const notifyRepeat = normalizeNotifyRepeat(els.aiNoteDraftNotifyRepeat?.value);
    if ((recurrence || notifyRepeat !== 'none') && !scheduleAt) {
      scheduleAt = defaultScheduleIso();
    }

    if (aiFormMode === 'edit' && aiEditNoteId) {
      const existing = getNoteById(aiEditNoteId);
      if (!existing) {
        setAiNoteStatus('ไม่พบโน้ต', { kind: 'error', restoreMs: 2200 });
        return;
      }
      let note = updateNote(existing, {
        title,
        content,
        scheduledAt: scheduleAt,
        priority,
        recurrence,
        remindBefore,
        notifyRepeat,
        checklist,
      });
      note = { ...note, tagIds, attachments };
      state.notesData = updateNoteInData(data, note);
      state.draftNoteId = null;
      closeAiNoteModal();
      saveNotesLocalFirst();
      renderNotesList();
      renderTagFilterBar();
      renderTagManager();
      refreshNoteNotifications();
      scheduleUserContextRefresh();
      setStatus('บันทึกแล้ว');
      return;
    }

    let note = createNote(
      title || (checklist.length ? 'เช็กลิสต์' : ''),
      content,
    );
    note = updateNote(note, {
      scheduledAt: scheduleAt,
      priority,
      recurrence,
      remindBefore,
      notifyRepeat,
      checklist,
    });
    note = { ...note, tagIds, attachments };

    state.notesData = {
      ...data,
      notes: [note, ...data.notes],
      updatedAt: new Date().toISOString(),
    };
    state.draftNoteId = null;
    closeAiNoteModal();
    saveNotesLocalFirst();
    renderNotesList();
    renderTagFilterBar();
    renderTagManager();
    refreshNoteNotifications();
    scheduleUserContextRefresh();
    setStatus(attachments.length ? 'สร้างโน้ตพร้อมไฟล์แนบ' : 'สร้างโน้ตแล้ว');
  } finally {
    aiNoteBusy = false;
    if (els.aiNoteConfirmBtn) els.aiNoteConfirmBtn.disabled = false;
    if (els.aiNoteSummarizeBtn) els.aiNoteSummarizeBtn.disabled = false;
  }
}

function openNewNote() {
  openAddNoteModal();
}

function moveTagOrder(index, delta) {
  const tags = orderedFilterTags();
  const next = index + delta;
  if (next < 0 || next >= tags.length) return;
  const ids = tags.map((t) => t.id);
  const tmp = ids[index];
  ids[index] = ids[next];
  ids[next] = tmp;
  persistTagOrder(ids);
  renderTagManager();
  renderTagFilterBar();
}

function bindTagManagerListReorder() {
  const list = els.tagManagerList;
  if (!list || list.dataset.tagReorderBound === '1') return;
  list.dataset.tagReorderBound = '1';

  let row = null;
  let dragging = false;
  let pointerId = null;
  let startY = 0;

  list.addEventListener('pointerdown', (e) => {
    const grip = e.target.closest('.tag-manager-grip');
    if (!grip) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    row = grip.closest('.tag-manager-row');
    if (!row) return;
    dragging = true;
    pointerId = e.pointerId;
    startY = e.clientY;
    row.classList.add('is-tag-row-dragging');
    try {
      list.setPointerCapture(e.pointerId);
    } catch (_) {}
    e.preventDefault();
  });

  list.addEventListener(
    'pointermove',
    (e) => {
      if (!dragging || !row || e.pointerId !== pointerId) return;
      e.preventDefault();
      const y = e.clientY;
      const others = [...list.querySelectorAll('.tag-manager-row')].filter((r) => r !== row);
      let before = null;
      for (const other of others) {
        const r = other.getBoundingClientRect();
        if (y < r.top + r.height / 2) {
          before = other;
          break;
        }
      }
      if (before) list.insertBefore(row, before);
      else list.appendChild(row);
    },
    { passive: false },
  );

  const end = (e) => {
    if (!dragging || (e && e.pointerId != null && e.pointerId !== pointerId)) return;
    dragging = false;
    if (row) row.classList.remove('is-tag-row-dragging');
    const ids = [...list.querySelectorAll('.tag-manager-row')]
      .map((el) => el.dataset.tagId)
      .filter(Boolean);
    row = null;
    pointerId = null;
    if (ids.length) {
      persistTagOrder(ids);
      renderTagFilterBar();
    }
  };

  list.addEventListener('pointerup', end);
  list.addEventListener('pointercancel', end);
}

function renderTagManager() {
  const list = els.tagManagerList;
  if (!list) return;
  list.innerHTML = '';
  const tags = orderedFilterTags();
  tags.forEach((tag, index) => {
    const row = document.createElement('div');
    row.className = 'tag-manager-row';
    row.dataset.tagId = tag.id;

    const grip = document.createElement('button');
    grip.type = 'button';
    grip.className = 'tag-manager-grip';
    grip.title = 'ลากเพื่อจัดลำดับ';
    grip.setAttribute('aria-label', 'ลากจัดลำดับ');
    grip.textContent = '⋮⋮';

    const ord = document.createElement('div');
    ord.className = 'tag-manager-ord';
    const up = document.createElement('button');
    up.type = 'button';
    up.textContent = '↑';
    up.title = 'เลื่อนขึ้น';
    up.disabled = index === 0;
    up.addEventListener('click', () => moveTagOrder(index, -1));
    const down = document.createElement('button');
    down.type = 'button';
    down.textContent = '↓';
    down.title = 'เลื่อนลง';
    down.disabled = index === tags.length - 1;
    down.addEventListener('click', () => moveTagOrder(index, 1));
    ord.append(up, down);

    const iconBtn = document.createElement('button');
    iconBtn.type = 'button';
    iconBtn.className = 'tag-icon-btn';
    const iconId = normalizeIconId(tag.icon || bestIconForLabel(tag.name), 'doc');
    iconBtn.innerHTML = iconSvg(iconId, { size: 18 });
    iconBtn.title = 'เลือกไอคอน';
    iconBtn.setAttribute('aria-label', `ไอคอนแท็ก ${tag.name}`);
    iconBtn.style.setProperty('--tag', safeTagColor(tag.color));
    iconBtn.addEventListener('click', () => {
      openIconPicker({
        type: 'tag',
        id: tag.id,
        label: tag.name,
        iconId,
      });
    });

    const color = document.createElement('input');
    color.type = 'color';
    color.className = 'tag-color-input';
    color.value = safeTagColor(tag.color);
    color.addEventListener('change', () => {
      commitData(setTagColor(state.notesData, tag.id, color.value));
    });

    const name = document.createElement('input');
    name.type = 'text';
    name.className = 'tag-manager-name';
    name.value = tag.name;
    name.maxLength = 40;
    name.addEventListener('change', () => {
      const value = name.value.trim();
      if (value) commitData(renameTag(state.notesData, tag.id, value));
      else name.value = tag.name;
    });

    const count = document.createElement('span');
    count.className = 'tag-manager-count';
    const n = countNotesByTag(state.notesData.notes, tag.id);
    count.textContent = String(n);
    count.title = `${n} โน้ต`;

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'tag-delete-btn';
    del.textContent = '✕';
    del.setAttribute('aria-label', `ลบแท็ก ${tag.name}`);
    del.addEventListener('click', async () => {
      const ok = await showConfirm(`ลบแท็ก "${tag.name}"?`, { okLabel: 'ลบ', danger: true });
      if (ok) commitData(deleteTag(state.notesData, tag.id));
    });

    row.append(grip, iconBtn, color, name, count, ord, del);
    list.appendChild(row);
  });
  bindTagManagerListReorder();
}

function openEditor(noteId) {
  exitSelectionMode({ silent: true });
  // Unified AI form is the editor for all notes.
  openEditNoteModal(noteId);
}

function discardDraftIfEmpty() {
  const note = getActiveNote();
  if (note && state.draftNoteId === note.id && noteIsEmpty(note)) {
    state.notesData.notes = state.notesData.notes.filter((n) => n.id !== note.id);
    state.draftNoteId = null;
    return true;
  }
  return false;
}

function backToList() {
  if (state.activeNotepadId) {
    flushNotepadToState();
    saveManager.saveNow(() => state.notesData);
    state.activeNotepadId = null;
    document.body.classList.remove('notepad-editing');
    clearNotepadSheetUi();
    renderNotesList();
    showView(boardHomeView());
    return;
  }
  persistLocalChanges();
  if (discardDraftIfEmpty()) {
    setStatus('');
  } else {
    state.draftNoteId = null;
    saveManager.saveNow(() => state.notesData);
  }
  state.activeNoteId = null;
  document.body.classList.remove('notepad-editing');
  if (isCalendarMode()) {
    showView('calendar');
  } else {
    renderNotesList();
    showView('list');
  }
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function updateAppVersionLabel() {
  const build = getAppBuild();
  const builtLabel = formatAppBuiltAt();
  const verLabel = `${NOTE_APP_VERSION} · b${build}`;
  if (els.appBuilt) {
    els.appBuilt.textContent = builtLabel ? `อัปเดต ${builtLabel}` : '';
  }
  if (els.appTitle && !els.appTitle.querySelector('.title-version')) {
    els.appTitle.innerHTML = `แคลโน้ต <span class="title-version">${escapeHtml(verLabel)}</span>`;
  } else if (els.appTitle) {
    const ver = els.appTitle.querySelector('.title-version');
    if (ver) ver.textContent = verLabel;
  }
  const barVer = document.getElementById('mode-switch-ver');
  if (barVer) barVer.textContent = formatAppBuildLabel(build);
  const calVer = document.getElementById('calorie-app-ver');
  if (calVer) calVer.textContent = formatAppBuildLabel(build);
  const shellVer = document.getElementById('shellNoteVersion');
  if (shellVer) shellVer.textContent = verLabel;
}

function persistBarLayout(layout) {
  state.settings.barLayout = layout;
  saveSettings(state.settings);
}

function reapplyBarLayout() {
  /* Filter dock is fixed; movable bar layout is retired. */
}

function setListGroup(group) {
  exitSelectionMode({ silent: true });
  state.listGroup = group;
  if (group === NOTE_STATUS.ACTIVE) {
    applySavedFilters();
  } else {
    // Other groups ignore list filters; keep saved filters for when we return.
    state.tagFilterId = null;
    state.priorityFilter = null;
    state.recurrenceFilter = null;
    state.dueScope = null;
  }
  closeContextMenu();
  closeDrawer();
  renderNotesList();
}

/**
 * One-shot: pull notes from the old per-device space id into the shared space
 * payload so phone/desktop data is not orphaned after removing sync codes.
 */
async function mergePreviousDeviceSpace(localData) {
  if (ACTIVE_SPACE !== SHARED_SPACE_ID) return { data: localData, fromPrev: false };
  const prevId = getPreviousSpaceId();
  if (!prevId) return { data: localData, fromPrev: false };
  try {
    const prevRaw = await fetchLegacySpaceForMigration(prevId);
    const prev = normalizeNotesData(prevRaw);
    if (!hasCloudContent(prev)) {
      clearPreviousSpaceId();
      return { data: localData, fromPrev: false };
    }
    const merged = mergeNotesByUpdatedAt(localData, prev);
    return { data: merged, fromPrev: true };
  } catch (err) {
    console.warn('previous space migrate skipped', err);
    return { data: localData, fromPrev: false };
  }
}

async function loadSpaceData(spaceId, localData) {
  // Returns { data, online, migrated, scheduleSnap }
  let remoteRaw = null;
  try {
    remoteRaw = await fetchRemoteNotes(spaceId);
  } catch {
    remoteRaw = null;
  }

  if (!remoteRaw) {
    const auto = await tryAutoImport(localData);
    // localData may already be normalized to v5; scheduleSnap handled by caller via peek
    return {
      data: auto.data,
      online: false,
      migrated: false,
      autoSource: auto.imported ? auto.source : null,
      scheduleSnap: false,
    };
  }

  const remoteVer = Number(remoteRaw.version) || 1;
  const remote = normalizeNotesData(remoteRaw);
  const remoteHas = hasCloudContent(remote);
  const localHas = hasCloudContent(localData);

  if (!remoteHas && localHas) {
    // Empty cloud + local content: still use a txn so a concurrent device
    // write mid-migrate is merged instead of wiped.
    try {
      const tx = await pushRemoteNotesMerged(spaceId, (latestRaw) => {
        const latest = normalizeNotesData(latestRaw);
        if (hasCloudContent(latest)) {
          return {
            write: true,
            data: mergeNotesByUpdatedAt(localData, latest),
            settingsSync: settingsSyncForPush(latestRaw),
          };
        }
        return {
          write: true,
          data: normalizeNotesData(localData),
          settingsSync: settingsSyncForPush(latestRaw),
        };
      });
      return {
        data: normalizeNotesData(tx.data),
        settingsSync: remoteRaw?.settingsSync || null,
        online: true,
        migrated: true,
        scheduleSnap: remoteVer < 5,
      };
    } catch {
      return {
        data: normalizeNotesData(localData),
        settingsSync: remoteRaw?.settingsSync || null,
        online: false,
        migrated: false,
        scheduleSnap: remoteVer < 5,
      };
    }
  }

  if (remoteHas && localHas) {
    const merged = mergeNotesByUpdatedAt(localData, remote);
    if (localNeedsRemotePush(localData, remote)) {
      try {
        const tx = await pushRemoteNotesMerged(spaceId, (latestRaw) => {
          const latest = normalizeNotesData(latestRaw);
          const live = normalizeNotesData(state.notesData || localData);
          return {
            write: true,
            data: mergeNotesByUpdatedAt(live, latest),
            settingsSync: settingsSyncForPush(latestRaw),
          };
        });
        return {
          data: normalizeNotesData(tx.data),
          settingsSync: remoteRaw?.settingsSync || null,
          online: true,
          migrated: false,
          merged: true,
          scheduleSnap: remoteVer < 5,
        };
      } catch {
        return {
          data: merged,
          settingsSync: remoteRaw?.settingsSync || null,
          online: false,
          migrated: false,
          merged: true,
          scheduleSnap: remoteVer < 5,
        };
      }
    }
    return {
      data: merged,
      settingsSync: remoteRaw?.settingsSync || null,
      online: true,
      migrated: false,
      merged: true,
      scheduleSnap: remoteVer < 5,
    };
  }

  return {
    data: remote,
    settingsSync: remoteRaw?.settingsSync || null,
    online: true,
    migrated: false,
    scheduleSnap: remoteVer < 5,
  };
}

/** cyrb53 — short synchronous content hash (not crypto; no async subtle). */
function hashString(str) {
  const s = String(str);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i += 1) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** Fingerprint note/tag content (ignore top-level updatedAt churn). */
function notesContentKey(data) {
  const notes = Array.isArray(data?.notes) ? data.notes : [];
  const tags = Array.isArray(data?.tags) ? data.tags : [];
  const notepads = Array.isArray(data?.notepads) ? data.notepads : [];
  const notePart = notes
    .map((n) => `${n.id}:${n.updatedAt || ''}:${n.status || ''}`)
    .sort()
    .join(',');
  const tagPart = tags
    .map((t) => `${t.id}:${t.label || ''}:${t.color || ''}`)
    .sort()
    .join(',');
  const padPart = notepads.length ? hashString(JSON.stringify(notepads)) : '';
  const calDays = Array.isArray(data?.calorie?.days) ? data.calorie.days : [];
  const calPart = `${data?.calorie?.updatedAt || ''}:${calDays
    .map((d) => `${d.id}:${d.updatedAt || ''}:${calorieDayFingerprint(d)}`)
    .sort()
    .join(',')}`;
  const pinPart = homePinsFingerprint(data);
  const tree = data?.calorie?.muscleTree;
  const treePart = tree ? `${data.calorie.muscleTreeAt || ''}:${hashString(JSON.stringify(tree))}` : '';
  const lb = data?.calorie?.logbook;
  const logbookPart = lb ? hashString(logbookContentKey(lb)) : '';
  return `${notePart}|${tagPart}|${padPart}|${calPart}|${pinPart}|${treePart}|${logbookPart}`;
}

function paintNotesFromLocal(data) {
  state.notesData = normalizeNotesData(data);
  state.syncBaseUpdatedAt = state.notesData?.updatedAt || null;
  state.appMode = 'calorie';
  state.settings.appMode = 'calorie';
  document.body.classList.remove('note-mode', 'calendar-mode', 'notepad-editing');
  document.body.classList.add('calorie-mode', 'calorie-only');
  state.sortMode = state.settings.sortMode || 'updated';
  applySavedFilters();
  saveNotes(state.notesData);
  applyTheme();
  applyCardDensity();
  applyDockScale();
  applyFilterOrder();
  reapplyBarLayout();
  applyBarThickness();
  renderModeSwitcher();
  showView('calorie');
  updateAppVersionLabel();
  syncCalorieFabs();
}

/**
 * Apply a remote sync result without blocking UI.
 * Re-merges with current state so edits during the fetch are kept.
 */
async function applySpaceSyncResult(result, { localVerBefore = null, announce = true } = {}) {
  if (state.view === 'editor') flushEditorToState();

  if (result.settingsSync) {
    applySettingsFromCloudPayload({ settingsSync: result.settingsSync });
  }

  const beforeKey = notesContentKey(state.notesData);
  const pinsBefore = homePinsFingerprint(state.notesData);
  const merged = mergeNotesByUpdatedAt(state.notesData, result.data);
  state.notesData = merged;
  state.online = result.online;
  if (result.online) state.cloudHydrated = true;
  state.syncBaseUpdatedAt = merged?.updatedAt || result.data?.updatedAt || null;
  saveNotes(state.notesData);

  const didScheduleSnap =
    (localVerBefore != null && localVerBefore < 5) || Boolean(result.scheduleSnap);
  const hadScheduled = Array.isArray(state.notesData?.notes)
    && state.notesData.notes.some((n) => n?.scheduledAt);

  if (didScheduleSnap) {
    try {
      await saveManager.saveNow(() => state.notesData);
    } catch (err) {
      console.warn('schedule snap save failed', err);
    }
  } else if (result.online && localNeedsRemotePush(state.notesData, result.data)) {
    // Local edits landed while fetch/merge was in flight — push the union.
    try {
      await safePushRemote(state.notesData);
    } catch {
      /* offline race; next save/sync will retry */
    }
  }

  const contentChanged = notesContentKey(state.notesData) !== beforeKey;
  const pinsChanged = homePinsFingerprint(state.notesData) !== pinsBefore;
  if ((contentChanged || pinsChanged) && (state.view === 'list' || state.view === 'calendar' || state.view === 'calorie')) {
    renderModeSwitcher();
    if (state.view === 'calendar') renderCalendar();
    else if (state.view === 'calorie') renderCalorieSheet();
    else renderNotesList();
  } else if (pinsChanged && state.caloriePane === 'log') {
    paintCalorieDash(ensureCaloriePayload());
  } else if (contentChanged && state.activeNotepadId) {
    const pad = getNotepad(state.notesData, state.activeNotepadId);
    if (pad) {
      if (els.noteTitle) els.noteTitle.value = pad.name || '';
      if (els.noteContent) els.noteContent.value = pad.content || '';
    }
  }

  if (!announce) return contentChanged;

  if (didScheduleSnap && hadScheduled) {
    setStatus('ปรับเวลาแจ้งเตือนเป็น 09:00 แล้ว');
  } else if (result.migrated) {
    setDbStatusMessage('ย้ายเข้าคลาวด์แล้ว');
  } else if (!result.online) {
    setDbStatusMessage('รอซิงค์…');
  } else if (contentChanged) {
    setDbStatusMessage('ซิงค์ล่าสุดแล้ว');
  } else {
    setDbStatusMessage('พร้อมใส่ข้อมูล');
  }
  return contentChanged;
}

let spaceSyncInFlight = null;
let lastSpaceSyncAt = 0;
const BG_SYNC_MIN_INTERVAL_MS = 20_000;

/**
 * Warm Firestore in the background. Local UI is already painted.
 * Throttled so returning to the tab doesn't spam the API.
 * Resolves to true when note/tag content changed.
 */
function syncSpaceInBackground({ localVerBefore = null, force = false, announce = true } = {}) {
  if (!state.spaceId) return Promise.resolve(false);
  if (spaceSyncInFlight) return spaceSyncInFlight;
  const now = Date.now();
  if (!force && lastSpaceSyncAt && now - lastSpaceSyncAt < BG_SYNC_MIN_INTERVAL_MS) {
    return Promise.resolve(false);
  }

  spaceSyncInFlight = (async () => {
    try {
      if (announce) {
        setSyncStatus('busy', 'กำลังซิงค์…');
        if (needsSyncGate()) showSyncGate('กำลังซิงค์…', 'รอซิงค์สำเร็จก่อนใส่ข้อมูล');
        else hideSyncGate();
      }
      const prevMerge = await mergePreviousDeviceSpace(state.notesData);
      if (prevMerge.fromPrev) {
        state.notesData = normalizeNotesData(prevMerge.data);
        saveNotes(state.notesData);
        if (announce) setSyncStatus('busy', 'กำลังรวมข้อมูล…');
      }
      const result = await loadSpaceData(state.spaceId || getSpaceId(), state.notesData);
      const changed = await applySpaceSyncResult(result, { localVerBefore, announce });
      if (result.online && getPreviousSpaceId()) {
        clearPreviousSpaceId();
      }
      lastSpaceSyncAt = Date.now();
      return Boolean(changed) || Boolean(prevMerge.fromPrev);
    } catch (err) {
      if (err?.code === 'SPACE_MISMATCH' || String(err?.message || '') === 'SPACE_MISMATCH') {
        stopSpaceRemoteWatch();
        stopSpacePolling();
        try { location.reload(); } catch { /* ignore */ }
        return false;
      }
      console.warn('background sync failed', err);
      state.online = false;
      if (announce) setDbStatusMessage('รอซิงค์…');
      return false;
    } finally {
      spaceSyncInFlight = null;
    }
  })();
  return spaceSyncInFlight;
}

async function bootstrapData() {
  // Local-first: paint last-known immediately; cloud watch hydrates in background.
  try {
    state.spaceId = getSpaceId();
    state.settings = loadSettings();
    state.listGroup = NOTE_STATUS.ACTIVE;

    let localData = loadNotes().data;
    // Only when cache is empty — recover legacy/bundled before first paint.
    if (!hasCloudContent(localData)) {
      const auto = await tryAutoImport(localData);
      localData = auto.data;
    }

    // Pending queue survives reload; localStorage already holds the unsynced
    // meals (saved at enqueue time). Do NOT re-apply ops onto local here —
    // that would duplicate appendMeal slots. Ops replay only onto cloud base.

    saveManager.configure({
      onStatus: (message) => {
        // Cloud failures live on the quiet sync dot (onCloudFailed).
        if (message === 'ซิงค์ไม่สำเร็จ') return;
        setStatus(message);
      },
      remotePush: async (data) => {
        if (!state.authUser) {
          throw new Error('Not signed in');
        }
        // Never full-doc push before first cloud snapshot — pending queue owns that window.
        if (!state.cloudHydrated) {
          throw new Error('Sync not ready');
        }
        if (!navigator.onLine) {
          throw new Error('Offline');
        }
        if (pendingOwnsCloudPush()) {
          void flushPendingWritesToCloud();
          throw new Error('Pending queue owns this write');
        }
        if (!pendingWriteCount()) setSyncStatus('busy', 'กำลังซิงค์');
        return safePushRemote(data);
      },
      onCloudSaved: () => {
        refreshPendingSyncBadge();
      },
      onCloudFailed: () => {
        state.online = false;
        markCloudPending();
        setSyncStatus('offline', 'ซิงค์ไม่สำเร็จ · เก็บในเครื่องชั่วคราว');
        hideSyncGate();
        startCloudPendingRetry();
      },
    });

    paintNotesFromLocal(localData);
    setLoading(false);
    refreshAuthAccountHint();
    hideSyncGate();

    // Edits allowed as soon as PIN is unlocked — do not wait for cloud.
    if (!isPinUnlocked()) {
      setSyncReady(false);
      setAuthOverlayVisible(true, { relink: false, pinMode: false });
      setSyncStatus('offline', 'รอเข้าสู่ระบบ');
    } else {
      setSyncReady(true);
      refreshPendingSyncBadge();
    }

    const user = await requireCloudAuth();
    watchAuth((nextUser) => {
      if (!nextUser) {
        const wasSignedIn = Boolean(state.authUser && state.authUser.uid !== 'local');
        state.authUser = null;
        state.online = false;
        state.cloudHydrated = false;
        // Google is the lock: if the session dropped, show the login overlay.
        // Legacy PIN-gate devices (fallback still on) keep local use + relink chip.
        setSyncReady(isPinUnlocked() && getAuthProvider() !== 'google');
        refreshAuthAccountHint();
        if (!isPinUnlocked() || getAuthProvider() === 'google') {
          setAuthOverlayVisible(true, { relink: getAuthProvider() === 'google', pinMode: false });
        } else {
          refreshCloudRelinkChip();
        }
        if (wasSignedIn) setSyncStatus('offline', 'ออกจากระบบแล้ว');
        return;
      }
      if (!isPinUnlocked()) {
        return;
      }
      const prevUid = state.authUser?.uid || null;
      const first = !state.authUser;
      const uidChanged = Boolean(prevUid && prevUid !== nextUser.uid);
      onSignedIn(nextUser);
      if (uidChanged) stopSpaceRemoteWatch();
      if (first || uidChanged) {
        void ensureCloudReady({ force: true, announce: true });
        if (uidChanged) void flushPendingWritesToCloud();
      }
    });

    if (!user) {
      refreshPendingSyncBadge();
      return;
    }

    // Non-blocking: start watch, return immediately.
    void ensureCloudReady({ force: true, announce: true });
    if (isCloudPending()) startCloudPendingRetry();
  } catch (err) {
    console.warn('bootstrap failed', err);
    try {
      state.notesData = loadNotes().data;
      state.settings = state.settings || loadSettings();
      applyTheme();
      showView(boardHomeView());
      if (!isCalendarMode()) renderNotesList();
      setSyncReady(isPinUnlocked());
      hideSyncGate();
      refreshPendingSyncBadge();
      if (state.authUser) {
        startSyncRetryLoop();
        if (isCloudPending()) startCloudPendingRetry();
      }
    } catch (fallbackErr) {
      console.warn('bootstrap fallback failed', fallbackErr);
      setDbStatusMessage('รอซิงค์…');
    }
  } finally {
    setLoading(false);
  }
}

// Editor: swipe left OR right → save & leave editor.
// Overlays/drawer: keep close gestures.
function initSwipeBack() {
  let startX = 0;
  let startY = 0;
  let tracking = false;
  let mode = null; // 'editor' | 'edge' | 'drawer'

  document.addEventListener(
    'touchstart',
    (event) => {
      if (event.touches.length !== 1) {
        tracking = false;
        mode = null;
        return;
      }
      const t = event.touches[0];
      startX = t.clientX;
      startY = t.clientY;

      if (isDrawerOpen()) {
        tracking = true;
        mode = 'drawer';
        return;
      }
      if (
        !els.settingsOverlay.hidden ||
        (els.aiNoteModal && !els.aiNoteModal.hidden) ||
        (els.noteContextOverlay && !els.noteContextOverlay.hidden) ||
        (els.noteConfirmOverlay && !els.noteConfirmOverlay.hidden)
      ) {
        tracking = startX <= 36;
        mode = 'edge';
        return;
      }
      if (state.view === 'editor') {
        const target = event.target;
        if (target && target.closest && target.closest('input[type="datetime-local"], input[type="color"], .topbar, .topbar-actions, #settings-btn, .btn-mini')) {
          tracking = false;
          mode = null;
          return;
        }
        tracking = true;
        mode = 'editor';
        return;
      }
      tracking = false;
      mode = null;
    },
    { passive: true },
  );

  document.addEventListener(
    'touchend',
    (event) => {
      if (!tracking) return;
      tracking = false;
      const t = event.changedTouches[0];
      const dx = t.clientX - startX;
      const dy = Math.abs(t.clientY - startY);
      const absDx = Math.abs(dx);
      const currentMode = mode;
      mode = null;

      if (currentMode === 'drawer') {
        if (dx < -60 && dy < 55) closeDrawer();
        return;
      }
      if (currentMode === 'edge') {
        if (dx > 70 && dy < 55) {
          if (!els.settingsOverlay.hidden) closeSettings();
          else if (inAppCameraCtl?.isOpen?.()) inAppCameraCtl.close();
          else if (els.attachViewer && !els.attachViewer.hidden) closeAttachViewer();
          else if (els.aiNoteModal && !els.aiNoteModal.hidden) requestCloseAiNoteModal();
          else if (els.noteConfirmOverlay && !els.noteConfirmOverlay.hidden) finishConfirm(false);
          else if (els.noteContextOverlay && !els.noteContextOverlay.hidden) closeContextMenu();
          else if (!els.noteContextMenu.hidden) closeContextMenu();
        }
        return;
      }
      if (currentMode === 'editor') {
        // Swipe either direction to leave editor (saves via backToList)
        if (absDx > 64 && absDx > dy * 1.15) {
          backToList();
        }
      }
    },
    { passive: true },
  );
}

async function init({ fromBoot = false } = {}) {
  setAuthToastHandler((msg) => setStatus(msg, { forceToast: true, ms: 3200 }));
  setPendingWritesFlushFn(() => flushPendingWritesToCloud());
  setStopSyncBeforeReloadFn(() => {
    stopSpaceRemoteWatch();
    stopSpacePolling();
  });
  window.addEventListener('storage', (ev) => {
    if (ev.key === 'pnote_active_space' && ev.newValue && ev.newValue !== ACTIVE_SPACE) {
      stopSpaceRemoteWatch();
      stopSpacePolling();
      try { location.reload(); } catch { /* ignore */ }
    }
  });
  if (els.authOverlay && !els.authOverlay.hidden) {
    applyAuthOverlayChrome({ relink: false, pinMode: false });
    void flushBeforeGoogleSwitch();
  }
  applyTheme();
  refreshScheduleSelectOptions();
  // Search always visible on notes home
  setSearchOpen(true, { focus: false });
  // Camera / attach viewer / AI-heavy wiring: after list is usable

  initHormoneView({
    getLogbook: () => ensureCaloriePayload().logbook,
    getCalorieDays: () => ensureCaloriePayload().days || [],
    persistLogbook,
    setStatus: (msg, opts) => setStatus(msg, opts),
    isCloudHydrated: () => Boolean(state.cloudHydrated),
    // Same readiness window as refreshPendingSyncBadge — only then can a
    // first snapshot arrive; offline / signed-out must not spin forever.
    isAwaitingFirstSnapshot: () => Boolean(
      navigator.onLine && state.authUser && !state.cloudHydrated,
    ),
    sheetEl: els.calorieHormoneSheet,
    dockBtn: els.dockCalorieHormoneBtn,
    todayChipEl: document.getElementById('calorie-today-hormone-chip'),
  });

  els.addNoteBtn?.addEventListener('click', () => {
    if (isCalorieMode()) return; // days auto-create
    dismissFirstRunCard();
    if (isNoteMode()) promptNewNotepad();
    else openAddNoteModal();
  });
  els.emptyAddAiBtn?.addEventListener('click', openAddNoteModal);
  els.emptyAddBlankBtn?.addEventListener('click', () => {
    if (isNoteMode()) promptNewNotepad();
    else openQuickNoteModal();
  });
  els.undoFabBtn?.addEventListener('click', () => {
    if (!canUndo()) return;
    runUndo();
  });
  els.actionToastUndo?.addEventListener('click', (e) => {
    e.stopPropagation();
    runUndo();
  });
  els.snoozePickCancel?.addEventListener('click', closeSnoozePicker);
  els.snoozePickOk?.addEventListener('click', confirmSnoozePicker);
  els.snoozePickOverlay?.addEventListener('click', (e) => {
    if (e.target === els.snoozePickOverlay) closeSnoozePicker();
  });
  els.searchToggleBtn?.addEventListener('click', () => {
    const open = Boolean(els.noteSearchRow?.hidden);
    setSearchOpen(open);
    if (!open && !String(state.searchQuery || '').trim()) {
      applySearchQuery('');
    }
  });
  els.noteSearchInput?.addEventListener('input', () => {
    applySearchQuery(els.noteSearchInput.value);
  });
  els.noteSearchClear?.addEventListener('click', () => {
    if (els.noteSearchInput) els.noteSearchInput.value = '';
    applySearchQuery('');
    els.noteSearchInput?.focus();
  });
  els.syncStatusBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    flashSyncTip();
  });
  els.aiNoteCancelBtn?.addEventListener('click', onAiCancelOrReset);
  els.aiNoteDeleteBtn?.addEventListener('click', () => {
    trashNoteFromAiEdit();
  });
  els.aiNotePasteDraftBtn?.addEventListener('click', pasteDraftDetailsIntoSource);
  els.aiNoteSummarizeBtn?.addEventListener('click', () => {
    runAiSummarize();
  });
  els.aiNoteConfirmBtn?.addEventListener('click', confirmAiNoteDraft);
  els.aiNoteModal?.addEventListener('click', (e) => {
    if (e.target === els.aiNoteModal) requestCloseAiNoteModal();
  });
  // Esc on desktop: same dirty-check close as backdrop click
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!els.aiNoteModal || els.aiNoteModal.hidden) return;
    if (els.noteConfirmOverlay && !els.noteConfirmOverlay.hidden) return;
    e.preventDefault();
    requestCloseAiNoteModal();
  });
  els.aiNoteCameraBtn?.addEventListener('click', () => {
    openInAppCameraOrFallback();
  });
  els.aiNoteFileBtn?.addEventListener('click', () => {
    els.aiNoteFile?.click();
  });
  els.aiNoteCamera?.addEventListener('change', () => {
    const file = els.aiNoteCamera.files?.[0];
    if (file) addAiMediaFiles([file]);
    if (els.aiNoteCamera) els.aiNoteCamera.value = '';
  });
  els.aiNoteFile?.addEventListener('change', () => {
    const files = els.aiNoteFile.files;
    if (files?.length) addAiMediaFiles(files);
    if (els.aiNoteFile) els.aiNoteFile.value = '';
  });
  els.ackNotesAdd?.addEventListener('click', addAckNoteFromSettings);
  els.ackNotesList?.addEventListener('click', onAckNotesSettingsClick);
  els.ackNotesList?.addEventListener('change', onAckNotesSettingsChange);
  els.ackNotesList?.addEventListener('input', onAckNotesSettingsInput);
  els.ackNoteOk?.addEventListener('click', onAckNoteOk);
  // Only รับทราบ is reachable while the popup is up (Tab would reach controls behind it).
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab' || !els.ackNoteOverlay || els.ackNoteOverlay.hidden) return;
    e.preventDefault();
    els.ackNoteOk?.focus();
  }, true);
  els.iconPickerCloseBtn?.addEventListener('click', closeIconPicker);
  els.iconPickerBackdrop?.addEventListener('click', closeIconPicker);
  const onIconPickClick = (e) => {
    const btn = e.target.closest('[data-icon-id]');
    if (!btn) return;
    applyPickedIcon(btn.dataset.iconId);
  };
  els.iconPickerSuggest?.addEventListener('click', onIconPickClick);
  els.iconPickerAll?.addEventListener('click', onIconPickClick);

  els.settingsBtn.addEventListener('click', openSettings);
  els.dockCalorieHealthBtn?.addEventListener('click', () => setCaloriePane('health'));
  els.dockCalorieLogBtn?.addEventListener('click', () => setCaloriePane('log'));
  els.dockCalorieHormoneBtn?.addEventListener('click', () => setCaloriePane('hormone'));
  els.closeSettingsBtn.addEventListener('click', closeSettings);
  els.settingsBackdrop.addEventListener('click', closeSettings);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || els.settingsOverlay.hidden) return;
    // Dialogs stacked above settings (confirm / PIN / camera) close first.
    if (els.noteConfirmOverlay && !els.noteConfirmOverlay.hidden) return;
    if (inAppCameraCtl?.isOpen?.()) return;
    if (document.getElementById('auth-overlay')?.hidden === false) return;
    e.preventDefault();
    closeSettings();
  });
  document.getElementById('app-icon-grid')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-app-icon]');
    if (!btn) return;
    selectAppIcon(btn.dataset.appIcon);
  });

  applyFilterOrder();
  syncTitlesOnlyListClass();

  /* Calendar — Apple-style year back / today / zoom */
  els.calYearBack?.addEventListener('click', () => {
    if (state.calendarZoom === 'year') {
      state.calendarYear -= 1;
      renderCalendarYearView();
      updateCalendarChrome();
    } else {
      calendarZoomOut();
    }
  });
  els.calTodayBtn?.addEventListener('click', () => goCalendarToday());
  els.calZoomOut?.addEventListener('click', () => calendarZoomOut());
  els.calZoomIn?.addEventListener('click', () => calendarZoomIn());
  // Swipe-down on day sheet handle collapses it
  els.calNotes?.addEventListener('click', (e) => {
    if (e.target.closest?.('.cal-notes-handle')) {
      state.calendarSelectedDate = null;
      highlightCalendarSelection();
      collapseCalendarNotes();
    }
  });
  // The dock buttons sit right under the sheet's save button: a fast second tap on save
  // must not land on them and reopen the sheet (cancel is not guarded).
  const afterSheetClose = () => Date.now() - calorieQuickClosedAt < 450;
  els.calorieFabMeal?.addEventListener('click', () => {
    if (!afterSheetClose()) openCalorieQuick('meal');
  });
  els.calorieFabMus?.addEventListener('click', () => {
    if (!afterSheetClose()) openCalorieQuick('mus');
  });
  els.dockCalorieMuscleBtn?.addEventListener('click', () => setCaloriePane('muscle'));
  els.muscleAddChild?.addEventListener('click', () => {
    void onMuscleAddChild();
  });
  document.getElementById('muscle-add-group')?.addEventListener('click', () => { void onMuscleAddGroup(); });
  els.muscleManageBtn?.addEventListener('click', () => openMuscleManage());
  els.muscleManageClose?.addEventListener('click', () => closeMuscleManage());  els.muscleManageBackdrop?.addEventListener('click', () => closeMuscleManage());
  els.muscleRestBtn?.addEventListener('click', () => openMuscleRest());
  wireMuscleNameSheet();
  document.querySelectorAll('[data-close-overlay]').forEach((el) => {
    el.addEventListener('click', () => {
      const id = el.getAttribute('data-close-overlay');
      if (id === 'mphoto-overlay') {
        void closeMusclePhotoViewer();
        return;
      }
      if (id === 'muscle-name-overlay') {
        closeMuscleNameSheet(null);
        return;
      }
      if (id === 'body-entry-overlay') {
        closeBodyEntrySheet();
        return;
      }
      if (id === 'measure-time-overlay') {
        closeMeasureTimeOverlay();
        return;
      }
      if (id === 'muscle-week-overlay') {
        closeMuscleWeekSheet();
        return;
      }
      const ov = document.getElementById(id);
      if (ov) ov.hidden = true;
    });
  });
  els.mphotoBody?.addEventListener('click', onMusclePhotoClick);
  els.mphotoBody?.addEventListener('input', onMuscleNoteInput);
  els.mphotoBody?.addEventListener('focusout', () => {
    if (!mphotoView.repaintOnBlur) return;
    setTimeout(() => {
      if (mphotoView.repaintOnBlur && !els.mphotoOverlay?.hidden) repaintMusclePhotoViewer();
    }, 400);
  });
  els.muscleSetsBody?.addEventListener('click', (e) => {
    if (onSetsUiClick(e)) return;
    const open = e.target?.closest?.('[data-mphoto-open]');
    if (open) {
      openMusclePhotos(open.getAttribute('data-mphoto-open'), open.getAttribute('data-mphoto-date') || '');
      return;
    }
    const save = e.target?.closest?.('[data-mnote-save]');
    if (save) {
      const key = save.closest('.mnote')?.dataset.mnoteKey;
      if (key) void saveMuscleNote(key);
    }
  });
  els.muscleSetsBody?.addEventListener('input', onMuscleNoteInput);
  els.muscleSetsClose?.addEventListener('click', () => { void closeMuscleSetsSheet(); });
  els.muscleSetsBackdrop?.addEventListener('click', () => { void closeMuscleSetsSheet(); });
  els.muscleRegionBody?.addEventListener('click', onMusclePhotoClick);
  document.getElementById('mphoto-prompt-take')?.addEventListener('click', () => {
    if (mphotoTarget) pickMusclePhoto(mphotoTarget.rowId, mphotoTarget.date, 'camera');
  });
  document.getElementById('mphoto-prompt-album')?.addEventListener('click', () => {
    if (mphotoTarget) pickMusclePhoto(mphotoTarget.rowId, mphotoTarget.date, 'album');
  });
  document.getElementById('mphoto-prompt-note')?.addEventListener('click', () => {
    if (mphotoTarget) openMuscleNote(mphotoTarget.rowId, mphotoTarget.date);
  });
  document.getElementById('mphoto-prompt-skip')?.addEventListener('click', hideMusclePhotoPrompt);
  ['mphoto-input', 'mphoto-album-input'].forEach((id) => {
    document.getElementById(id)?.addEventListener('change', (e) => {
      void onMusclePhotoPicked(e.target.files?.[0] || null);
    });
  });
  document.getElementById('mphoto-up-body')?.addEventListener('click', onMusclePhotoUploadClick);
  document.getElementById('mphoto-up-body')?.addEventListener('input', onMuscleNoteInput);
  document.getElementById('mphoto-up-close')?.addEventListener('click', () => { void closeMusclePhotoUpload(); });
  document.getElementById('mphoto-up-backdrop')?.addEventListener('click', () => {
    void closeMusclePhotoUpload();
  });
  onMusclePhotosChange(onMusclePhotosChanged);
  els.muscleBodyCard?.addEventListener('click', (e) => {
    const part = e.target?.closest?.('[data-region]');
    if (part) openMuscleRegion(part.getAttribute('data-region'));
  });
  els.muscleBodyFatToggle?.addEventListener('click', toggleBodyFatOverlay);
  try { store.removeItem('pnote_muscle_body_collapsed'); } catch { /* */ }
  els.muscleMapTile?.addEventListener('click', () => openMuscleMapSheet());
  els.muscleWeekTile?.addEventListener('click', () => openMuscleWeekSheet());
  els.muscleWeekTabs?.addEventListener('click', (e) => {
    const tab = e.target?.closest?.('[data-week-mode]');
    if (!tab) return;
    const mode = tab.getAttribute('data-week-mode') === 'week' ? 'week' : '7d';
    if (mode === muscleWeekMode) return;
    muscleWeekMode = mode;
    muscleWeekEdit = null;
    paintMuscleWeekSheet();
  });
  els.muscleWeekBody?.addEventListener('click', (e) => {
    const edit = e.target?.closest?.('[data-week-edit]');
    if (edit) {
      const gid = edit.getAttribute('data-week-edit') || '';
      const tree = normalizeMuscleTree(ensureCaloriePayload().muscleTree);
      const live = tree.targets?.[gid];
      muscleWeekEdit = {
        gid,
        raw: live && live.n != null ? String(live.n) : '',
        unit: live?.unit === 'days' ? 'days' : 'sets',
      };
      paintMuscleWeekSheet();
      return;
    }
    const step = e.target?.closest?.('[data-week-step]');
    if (step && muscleWeekEdit) {
      const dir = Number(step.getAttribute('data-week-step')) || 0;
      const unit = muscleWeekEdit.unit === 'days' ? 'days' : 'sets';
      const max = TARGET_MAX[unit];
      const def = unit === 'days' ? 2 : 10;
      let raw = String(muscleWeekEdit.raw || '').trim();
      let n = /^\d{1,2}$/.test(raw) ? Number(raw) : null;
      if (n == null) {
        muscleWeekEdit = { ...muscleWeekEdit, raw: dir > 0 ? String(def) : '', err: undefined };
      } else {
        n = Math.min(max, Math.max(1, n + dir));
        muscleWeekEdit = { ...muscleWeekEdit, raw: String(n), err: undefined };
      }
      const input = els.muscleWeekBody?.querySelector('.mw-input');
      if (input) input.value = muscleWeekEdit.raw;
      const err = els.muscleWeekBody?.querySelector('.mw-err');
      if (err) err.remove();
      return;
    }
    const unitBtn = e.target?.closest?.('[data-week-unit]');
    if (unitBtn && muscleWeekEdit) {
      const unit = unitBtn.getAttribute('data-week-unit') === 'days' ? 'days' : 'sets';
      const max = TARGET_MAX[unit];
      let raw = String(muscleWeekEdit.raw || '').trim();
      if (/^\d{1,2}$/.test(raw)) {
        const n = Math.min(max, Math.max(1, Number(raw)));
        raw = String(n);
      }
      muscleWeekEdit = { ...muscleWeekEdit, unit, raw, err: undefined };
      paintMuscleWeekSheet();
      return;
    }
    if (e.target?.closest?.('[data-week-save]')) {
      saveMuscleWeekTarget();
      return;
    }
    if (e.target?.closest?.('[data-week-clear]')) {
      saveMuscleWeekTarget({ clear: true });
      return;
    }
    if (e.target?.closest?.('[data-week-cancel]')) {
      muscleWeekEdit = null;
      paintMuscleWeekSheet();
    }
  });
  els.muscleWeekBody?.addEventListener('input', (e) => {
    const input = e.target?.closest?.('.mw-input');
    if (!input || !muscleWeekEdit) return;
    muscleWeekEdit = { ...muscleWeekEdit, raw: input.value, err: undefined };
    const err = els.muscleWeekBody?.querySelector('.mw-err');
    if (err) err.remove();
  });
  els.muscleWeekBody?.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    if (!e.target?.closest?.('.mw-input')) return;
    e.preventDefault();
    saveMuscleWeekTarget();
  });
  els.muscleLegendEdit?.addEventListener('click', () => openMuscleRest());
  els.muscleSuggest?.addEventListener('click', (e) => {
    const g = e.target?.closest?.('[data-suggest-group]');
    if (g) {
      openExercisePicker({ groupId: g.getAttribute('data-suggest-group') });
      return;
    }
    if (e.target?.closest?.('[data-suggest-why]')) {
      openMuscleSuggestSheet();
      return;
    }
    if (e.target?.closest?.('[data-suggest-undismiss]')) {
      try { store.removeItem(MUSCLE_SUGGEST_DISMISS_KEY); } catch { /* */ }
      paintMuscleSheet();
    }
  });
  els.muscleSuggestBody?.addEventListener('click', (e) => {
    const tick = e.target?.closest?.('[data-suggest-tick]');
    if (tick && !tick.disabled) {
      const id = tick.getAttribute('data-suggest-tick');
      if (suggestSel.has(id)) suggestSel.delete(id);
      else suggestSel.add(id);
      paintMuscleSuggestSheet();
      return;
    }
    const detail = e.target?.closest?.('[data-suggest-detail]');
    if (detail) openExerciseDetail(detail.getAttribute('data-suggest-detail'));
  });
  els.muscleSuggestPlan?.addEventListener('click', () => {
    planMovesToday([...suggestSel]);
    if (els.muscleSuggestOverlay) els.muscleSuggestOverlay.hidden = true;
  });
  els.muscleSuggestDismiss?.addEventListener('click', () => dismissMuscleSuggestToday());
  els.muscleSuggestSwitch?.addEventListener('click', () => {
    if (!requireSyncReady()) return;
    const tree = normalizeMuscleTree(ensureCaloriePayload().muscleTree);
    const off = !muscleSuggestOff(tree);
    persistMuscleTree(setMuscleSuggestOff(tree, off), {
      status: off ? 'ปิดคำแนะนำถาวรแล้ว' : 'เปิดคำแนะนำแล้ว',
    });
    if (els.muscleSuggestSwitch) els.muscleSuggestSwitch.setAttribute('aria-checked', off ? 'false' : 'true');
    paintMuscleSheet();
  });
  els.muscleRegionBody?.addEventListener('click', (e) => {
    const step = e.target?.closest?.('[data-region-rest]');
    if (step) {
      onMuscleRegionRest(step.dataset.regionRest);
      return;
    }
    if (e.target?.closest?.('[data-region-rename]')) {
      onMuscleRegionRename();
      return;
    }
    const today = e.target?.closest?.('[data-region-today]');
    if (today) {
      onMuscleRegionToday(today.dataset.regionToday);
      return;
    }
    const log = e.target?.closest?.('[data-ex-log]');
    if (log) {
      const res = logMoveToday(log.dataset.exLog);
      if (res?.logged) {
        setStatus(`ติ๊กกล้ามของ ${res.node.name} วันนี้แล้ว`, { undo: res.undo, forceToast: true });
        if (els.muscleRegionOverlay) els.muscleRegionOverlay.hidden = true;
      }
      return;
    }
    const detail = e.target?.closest?.('[data-ex-detail]');
    if (detail) {
      openExerciseDetail(detail.dataset.exDetail);
      return;
    }
    const pick = e.target?.closest?.('[data-ex-pick]');
    if (pick) {
      muscleRegionExName = muscleRegionExName === pick.dataset.exPick ? '' : pick.dataset.exPick;
      paintMuscleRegionSheet();
      return;
    }
    const part = e.target?.closest?.('[data-region]');
    if (part && part.getAttribute('data-region') !== muscleRegionId) openMuscleRegion(part.getAttribute('data-region'));
  });
  els.muscleRestClose?.addEventListener('click', () => closeMuscleRest());
  els.muscleRestBackdrop?.addEventListener('click', () => closeMuscleRest());
  els.muscleRestReset?.addEventListener('click', () => onMuscleRestReset());
  els.muscleRestList?.addEventListener('change', onMuscleRestLabelChange);
  els.muscleRestList?.addEventListener('click', onMuscleRestToneClick);
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (els.noteConfirmOverlay && !els.noteConfirmOverlay.hidden) return;
    if (els.ackNoteOverlay && !els.ackNoteOverlay.hidden) {
      e.preventDefault();
      return;
    }
    const upOverlay = document.getElementById('mphoto-up-overlay');
    if (upOverlay && !upOverlay.hidden) {
      e.preventDefault();
      void closeMusclePhotoUpload();
      return;
    }
    if (els.mphotoOverlay && !els.mphotoOverlay.hidden) {
      e.preventDefault();
      void closeMusclePhotoViewer();
      return;
    }
    if (els.muscleSetsOverlay && !els.muscleSetsOverlay.hidden) {
      e.preventDefault();
      if (setsDelConfirm) {
        const key = setsDelConfirm.key;
        setsDelConfirm = null;
        paintSetsEditorInPlace(key);
        return;
      }
      void closeMuscleSetsSheet();
      return;
    }
    if (els.muscleWeekOverlay && !els.muscleWeekOverlay.hidden) {
      e.preventDefault();
      if (muscleWeekEdit) {
        muscleWeekEdit = null;
        paintMuscleWeekSheet();
      } else {
        closeMuscleWeekSheet();
      }
      return;
    }
    if (els.muscleRegionOverlay && !els.muscleRegionOverlay.hidden) {
      e.preventDefault();
      els.muscleRegionOverlay.hidden = true;
      return;
    }
    if (els.muscleMapOverlay && !els.muscleMapOverlay.hidden) {
      e.preventDefault();
      els.muscleMapOverlay.hidden = true;
      return;
    }
    if (els.muscleSuggestOverlay && !els.muscleSuggestOverlay.hidden) {
      e.preventDefault();
      els.muscleSuggestOverlay.hidden = true;
      return;
    }
    if (els.muscleRestOverlay && !els.muscleRestOverlay.hidden) {
      e.preventDefault();
      closeMuscleRest();
      return;
    }
    if (els.muscleManageOverlay && !els.muscleManageOverlay.hidden) {
      e.preventDefault();
      closeMuscleManage();
      return;
    }
    if (els.calorieQuickOverlay && !els.calorieQuickOverlay.hidden) {
      if (exDelConfirm != null) {
        e.preventDefault();
        exDelConfirm = null;
        paintExerciseList();
        return;
      }
    }
  });
  els.muscleSettingsList?.addEventListener('pointerdown', onMuscleDragStart);
  els.muscleSettingsList?.addEventListener('change', (e) => {
    const sel = e.target?.closest?.('select[data-muscle-reparent]');
    if (sel?.value) onMuscleReparent(sel.dataset.muscleReparent, sel.value);
  });
  els.muscleSettingsList?.addEventListener('click', (e) => {
    const pick = e.target?.closest?.('[data-muscle-pick]');
    if (pick) {
      onMuscleManagePick(pick.getAttribute('data-muscle-pick'));
      return;
    }
    const addIn = e.target?.closest?.('[data-muscle-add-in]');
    if (addIn) {
      void onMuscleAddIn(addIn.getAttribute('data-muscle-add-in'));
      return;
    }
    const rename = e.target?.closest?.('[data-muscle-rename]');
    if (rename) {
      void onMuscleManageRename(rename.getAttribute('data-muscle-rename'));
      return;
    }
    if (e.target?.closest?.('[data-muscle-restore]')) {
      onMuscleRestoreDeleted();
      return;
    }
    const del = e.target?.closest?.('[data-muscle-del]');
    if (del) {
      void onMuscleDeleteNode(del.getAttribute('data-muscle-del'));
    }
  });
  els.muscleExpandAllBtn?.addEventListener('click', () => onMuscleToggleExpandAll());
  els.muscleMoveUp?.addEventListener('click', () => onMuscleMove(-1));
  els.muscleMoveDown?.addEventListener('click', () => onMuscleMove(1));
  initExercisePicker({
    getTree: muscleLayoutView,
    getTodayKey: toDateKey,
    onAdd: (name) => logMoveToday(name, { openSetsSheet: false }),
    onLoggedSets: (label) => {
      openMuscleDaySheet(moveSetsRowKey(label), toDateKey(), {
        prefillLast: true,
        skippable: true,
        label,
      });
    },
    onPlanToday: planMoveToday,
    getFavs: () => getExerciseFavSet(),
    setFav: persistExerciseFav,
    getMedia: getExerciseMediaEntry,
    setMedia: persistExerciseMedia,
    uploadMediaFile: uploadExerciseMediaFile,
    removeMediaItem: removeExerciseMediaItem,
    addMediaLink: addExerciseMediaLink,
    resolveMediaUrl: resolveExerciseMediaUrl,
    setStatus,
  });
  els.muscleAddExercise?.addEventListener('click', () => {
    openExercisePicker();
  });
  els.musclePlanToday?.addEventListener('click', (e) => {
    const clearBtn = e.target?.closest?.('[data-plan-clear]');
    if (clearBtn && els.musclePlanToday.contains(clearBtn)) {
      void (async () => {
        const ok = await showConfirm('ล้างแผนวันนี้?', { okLabel: 'ล้าง', danger: true });
        if (!ok) return;
        const todayKey = toDateKey();
        const tree0 = muscleLayoutForEdit();
        if (!tree0) return;
        const prevIds = movePlanIds(tree0, todayKey);
        if (!prevIds.length) return;
        persistMuscleTree(setMovePlanIds(tree0, todayKey, []), { status: '' });
        paintMuscleSheet();
        setStatus('ล้างแผนแล้ว', {
          undo: () => {
            const cur = muscleLayoutForEdit();
            if (!cur) return;
            persistMuscleTree(setMovePlanIds(cur, todayKey, prevIds), { status: 'คืนแผนแล้ว' });
            paintMuscleSheet();
          },
        });
      })();
      return;
    }
    const del = e.target?.closest?.('[data-plan-del]');
    if (del && els.musclePlanToday.contains(del)) {
      e.preventDefault();
      e.stopPropagation();
      const id = del.getAttribute('data-plan-del');
      const todayKey = toDateKey();
      const tree0 = muscleLayoutForEdit();
      if (!tree0 || !id) return;
      const prevIds = movePlanIds(tree0, todayKey);
      const nextIds = prevIds.filter((x) => x !== id);
      if (nextIds.length === prevIds.length) return;
      persistMuscleTree(setMovePlanIds(tree0, todayKey, nextIds), { status: '' });
      paintMuscleSheet();
      setStatus('เอาออกจากแผนแล้ว', {
        undo: () => {
          const cur = muscleLayoutForEdit();
          if (!cur) return;
          persistMuscleTree(setMovePlanIds(cur, todayKey, prevIds), { status: 'คืนแผนแล้ว' });
          paintMuscleSheet();
        },
      });
      return;
    }
    const chip = e.target?.closest?.('[data-plan-ex]');
    if (!chip) return;
    if (chip.classList.contains('is-done')) {
      const name = chip.getAttribute('data-plan-name') || chip.getAttribute('title') || '';
      openMuscleDaySheet(moveSetsRowKey(name), toDateKey(), { label: name });
      return;
    }
    openExerciseDetail(chip.getAttribute('data-plan-ex'));
  });
  els.muscleScroll?.addEventListener('click', onMuscleScrollClick);
  const onMuscleResize = () => {
    fitMuscleScrollHeight();
    fitSuggestWaits(els.muscleSuggest, lastSuggestArgs?.data?.waits?.length || 0);
  };
  window.addEventListener('resize', onMuscleResize, { passive: true });
  window.visualViewport?.addEventListener('resize', onMuscleResize, { passive: true });
  els.muscleScroll?.addEventListener('scroll', onMuscleScrollLoadOlder, { passive: true });
  els.muscleLoadOlder?.addEventListener('click', loadOlderMuscleDates);
  els.muscleScroll?.addEventListener('change', onMuscleScrollChange);
  els.muscleScroll?.addEventListener('focusin', onMuscleScrollFocusIn);

  els.measureTimeCancel?.addEventListener('click', () => closeMeasureTimeOverlay());
  els.measureTimeBackdrop?.addEventListener('click', () => closeMeasureTimeOverlay());
  els.measureTimeNow?.addEventListener('click', () => {
    if (els.measureTimeInput) els.measureTimeInput.value = bangkokTimeHM(new Date(nowMs()));
    if (els.measureTimeHint) {
      els.measureTimeHint.hidden = true;
      els.measureTimeHint.textContent = '';
    }
  });
  els.measureTimeSave?.addEventListener('click', () => saveMeasureTimeOverlay());
  els.measureTimeInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveMeasureTimeOverlay();
    }
  });
  els.bodyEntryClose?.addEventListener('click', () => closeBodyEntrySheet());
  els.bodyEntryBackdrop?.addEventListener('click', () => closeBodyEntrySheet());
  els.bodyEntryReuse?.addEventListener('click', () => { void reuseBodyEntryCarried(); });
  els.bodyEntrySave?.addEventListener('click', () => { void saveBodyEntrySheet(); });
  els.bodyEntryDec?.addEventListener('click', () => bodyEntryStep(-0.1));
  els.bodyEntryInc?.addEventListener('click', () => bodyEntryStep(0.1));
  els.bodyEntryValue?.addEventListener('input', () => {
    markBodyEntryValueEdited();
    paintBodyEntrySaveLabel();
  });
  els.bodyEntryTime?.addEventListener('input', () => {
    bodyEntryAutoTime = false;
    if (els.bodyEntryAutoPill) els.bodyEntryAutoPill.hidden = true;
    paintBodyEntrySaveLabel();
  });
  document.querySelectorAll('.body-entry-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const field = tab.getAttribute('data-body-entry-field') || '';
      if (!MEASURE_FIELDS.includes(field)) return;
      void openBodyEntrySheet(field);
    });
  });
  document.querySelector('.body-entry-keypad')?.addEventListener('click', (e) => {
    const key = e.target?.closest?.('[data-key]')?.getAttribute('data-key');
    if (!key) return;
    bodyEntryKey(key);
  });
  window.addEventListener('popstate', () => {
    if (els.bodyEntryOverlay && !els.bodyEntryOverlay.hidden) {
      closeBodyEntrySheet({ fromPopstate: true });
    }
    if (els.measureTimeOverlay && !els.measureTimeOverlay.hidden) {
      closeMeasureTimeOverlay({ fromPopstate: true });
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (els.bodyEntryOverlay && !els.bodyEntryOverlay.hidden) {
      e.preventDefault();
      closeBodyEntrySheet();
      return;
    }
    if (els.measureTimeOverlay && !els.measureTimeOverlay.hidden) {
      e.preventDefault();
      closeMeasureTimeOverlay();
    }
  });
  els.calorieQuickCancel?.addEventListener('click', closeCalorieQuick);
  els.calorieQuickBackdrop?.addEventListener('click', closeCalorieQuick);
  els.calorieQuickClear?.addEventListener('click', clearCalorieQuickInput);
  els.cqMealAdd?.addEventListener('click', addMealToBatch);
  els.cqEntryMode?.addEventListener('click', (e) => {
    const btn = e.target?.closest?.('[data-entry-mode]');
    if (!btn || !els.cqEntryMode.contains(btn)) return;
    switchMealEntryMode(btn.dataset.entryMode);
  });
  els.cqMealPinLabel?.addEventListener('click', () => toggleCurrentMealPin());
  els.calorieQuickLabel?.addEventListener('input', () => {
    if (mealBatchActive()) markMealDrumDirty();
    syncMealPinButton();
  });
  els.cqMealList?.addEventListener('click', (e) => {
    if (e.target?.closest?.('[data-meal-clear]')) {
      void clearMealBatch();
      return;
    }
    const pin = e.target?.closest?.('[data-meal-pin]');
    if (pin && els.cqMealList.contains(pin)) {
      pinMealBatchItem(Number(pin.dataset.mealPin));
      return;
    }
    const del = e.target?.closest?.('[data-meal-del]');
    if (del) removeMealFromBatch(Number(del.dataset.mealDel));
  });
  // Long-press a pin chip to unpin (× still works as the primary control).
  {
    let pinHoldTimer = 0;
    let pinHoldName = '';
    let pinHoldFired = false;
    const clearPinHold = () => {
      if (pinHoldTimer) window.clearTimeout(pinHoldTimer);
      pinHoldTimer = 0;
      pinHoldName = '';
    };
    els.calorieQuickPins?.addEventListener('pointerdown', (e) => {
      if (calorieQuickMode !== 'meal') return;
      if (e.target?.closest?.('[data-meal-pin-remove]')) return;
      const chip = e.target?.closest?.('[data-meal-pin-add]');
      if (!chip || !els.calorieQuickPins.contains(chip)) return;
      pinHoldFired = false;
      pinHoldName = chip.dataset.mealPinAdd || '';
      pinHoldTimer = window.setTimeout(() => {
        const name = pinHoldName;
        pinHoldFired = true;
        clearPinHold();
        if (name) unpinMealByName(name);
      }, 550);
    });
    els.calorieQuickPins?.addEventListener('pointerup', clearPinHold);
    els.calorieQuickPins?.addEventListener('pointercancel', clearPinHold);
    els.calorieQuickPins?.addEventListener('pointerleave', (e) => {
      if (e.target === els.calorieQuickPins) clearPinHold();
    });
    els.calorieQuickPins?.addEventListener('click', (e) => {
      if (calorieQuickMode !== 'meal') return;
      const removeBtn = e.target?.closest?.('[data-meal-pin-remove]');
      if (removeBtn && els.calorieQuickPins.contains(removeBtn)) {
        e.preventDefault();
        unpinMealByName(removeBtn.dataset.mealPinRemove || '');
        return;
      }
      const addBtn = e.target?.closest?.('[data-meal-pin-add]');
      if (!addBtn || !els.calorieQuickPins.contains(addBtn)) return;
      e.preventDefault();
      if (pinHoldFired) {
        pinHoldFired = false;
        return;
      }
      applyPinnedMeal({
        name: addBtn.dataset.mealPinAdd || '',
        cal: Number(addBtn.dataset.pinCal),
        prot: Number(addBtn.dataset.pinProt),
      });
    });
  }
  els.cqExAdd?.addEventListener('click', () => {
    if (calorieQuickMode === 'mus') upsertExerciseFromDrums();
  });
  els.cqLifestyle?.addEventListener('click', (e) => {
    if (calorieQuickMode !== 'mus') return;
    const btn = e.target?.closest?.('[data-life-kind]');
    if (btn && els.cqLifestyle.contains(btn)) {
      const kind = btn.dataset.lifeKind;
      // One tap = append default entry; leave kind selected with prefills for optional custom add.
      appendLifestyleEntry(kind);
      return;
    }
    if (e.target?.closest?.('#cq-life-apply')) {
      e.preventDefault();
      applyLifestyleFields();
    }
  });
  els.cqLifeMin?.addEventListener('input', () => {
    if (calorieQuickMode !== 'mus' || exLifestyleKcalManual) return;
    const kind = exLifestyleKind || 'sex';
    if (!exLifestyleKind) selectLifestyleKind(kind, { prefill: false });
    const kcal = lifestyleKcalFromMinutes(exLifestyleKind || kind, Number(els.cqLifeMin.value));
    if (kcal != null && els.cqLifeKcal) els.cqLifeKcal.value = String(kcal);
  });
  els.cqLifeKcal?.addEventListener('input', () => {
    if (calorieQuickMode !== 'mus') return;
    exLifestyleKcalManual = true;
    // Manual kcal: leave minutes as a hint (do not clear unless empty kcal).
    if (!String(els.cqLifeKcal.value || '').trim() && els.cqLifeMin) els.cqLifeMin.value = '';
  });
  els.cqExList?.addEventListener('click', (e) => {
    if (calorieQuickMode !== 'mus') return;
    if (e.target?.closest?.('[data-ex-manage]')) {
      void onExerciseManage();
      return;
    }
    const up = e.target?.closest?.('[data-ex-up]');
    if (up && els.cqExList.contains(up) && !up.disabled) {
      const i = Number(up.dataset.exUp);
      if (Number.isInteger(i) && i > 0 && exEntries[i]) {
        const tmp = exEntries[i - 1];
        exEntries[i - 1] = exEntries[i];
        exEntries[i] = tmp;
        if (exLifestyleEditIndex === i) exLifestyleEditIndex = i - 1;
        else if (exLifestyleEditIndex === i - 1) exLifestyleEditIndex = i;
        paintExerciseList();
        syncExerciseBar();
      }
      return;
    }
    const down = e.target?.closest?.('[data-ex-down]');
    if (down && els.cqExList.contains(down) && !down.disabled) {
      const i = Number(down.dataset.exDown);
      if (Number.isInteger(i) && i >= 0 && i < exEntries.length - 1 && exEntries[i]) {
        const tmp = exEntries[i + 1];
        exEntries[i + 1] = exEntries[i];
        exEntries[i] = tmp;
        if (exLifestyleEditIndex === i) exLifestyleEditIndex = i + 1;
        else if (exLifestyleEditIndex === i + 1) exLifestyleEditIndex = i;
        paintExerciseList();
        syncExerciseBar();
      }
      return;
    }
    const delCancel = e.target?.closest?.('[data-ex-del-cancel]');
    if (delCancel && els.cqExList.contains(delCancel)) {
      exDelConfirm = null;
      paintExerciseList();
      return;
    }
    const delOk = e.target?.closest?.('[data-ex-del-ok]');
    if (delOk && els.cqExList.contains(delOk)) {
      const i = Number(delOk.dataset.exDelOk);
      if (Number.isInteger(i)) deleteExerciseEntryAt(i);
      return;
    }
    const del = e.target?.closest?.('[data-ex-del]');
    if (del && els.cqExList.contains(del)) {
      const i = Number(del.dataset.exDel);
      if (Number.isInteger(i) && exEntries[i]) {
        exDelConfirm = i;
        paintExerciseList();
      }
      return;
    }
    const pick = e.target?.closest?.('[data-ex-pick]');
    if (pick && els.cqExList.contains(pick)) {
      const i = Number(pick.dataset.exPick);
      const entry = exEntries[i];
      if (!entry) return;
      if (lifestyleBurnKind(entry.label)) {
        loadLifestyleEntryForEdit(i);
        return;
      }
      if (!entry.nodeId) return;
      ensureExerciseDrums({ nodeId: entry.nodeId, burn: entry.burn });
      paintExerciseList(entry.nodeId);
    }
  });
  els.calorieQuickDelete?.addEventListener('click', () => {
    void onCalorieQuickDelete();
  });
  els.calorieQuickOk?.addEventListener('click', submitCalorieQuick);
  els.calorieQuickInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeCalorieQuick();
      return;
    }
    if (e.key !== 'Enter') return;
    // Exercise multiline: Enter = new line · Ctrl/Cmd+Enter = submit
    if (calorieQuickMode === 'mus' && !e.metaKey && !e.ctrlKey) return;
    e.preventDefault();
    submitCalorieQuick();
  });
  const onCalorieProfileChange = () => {
    flushCalorieProfileFromUi({ status: '' });
  };
  const profileInputs = [
    els.calorieProteinFactor,
    els.calorieHeight,
    els.calorieBirthdate,
    els.calorieSex,
    els.calorieGoalWaist,
    els.calorieGoalWeight,
    els.calorieGoalMode,
    els.calorieBodyFat,
    els.calorieActivity,
    els.calorieTdeeBias,
    els.calorieTdeeProtein,
    els.calorieFixedKcal,
    els.calorieFixedProt,
    els.calorieFixedCarb,
    els.calorieFixedFat,
  ];
  profileInputs.forEach((el) => {
    el?.addEventListener('change', onCalorieProfileChange);
    // Mobile: value often commits on blur without a reliable change in some WebViews.
    el?.addEventListener('blur', onCalorieProfileChange);
  });
  els.calorieGoalMode?.addEventListener('change', () => {
    const draft = readCalorieProfileFromUi(ensureCaloriePayload());
    syncGoalModeFields(draft);
  });
  const onCalorieToneChange = () => persistCalorieTonesFromUi();
  [els.calorieToneEat, els.calorieToneBurn, els.calorieToneEmpty, els.calorieToneLine].forEach((el) => {
    if (!el) return;
    el.addEventListener('input', onCalorieToneChange);
    el.addEventListener('change', onCalorieToneChange);
    // Some mobile WebViews only commit the native color picker on blur.
    el.addEventListener('blur', onCalorieToneChange);
  });
  els.calorieToneReset?.addEventListener('click', () => {
    persistCalorieTonesFromUi({ reset: true });
  });
  els.calorieQuickFreq?.addEventListener('click', (e) => {
    const exChip = e.target?.closest?.('[data-ex-node]');
    if (exChip && els.calorieQuickFreq.contains(exChip)) {
      e.preventDefault();
      if (calorieQuickMode !== 'mus') return;
      ensureExerciseDrums({ nodeId: exChip.dataset.exNode, burn: Number(exChip.dataset.exBurn) });
      exDrumDirty = true;
      syncExerciseBar();
      return;
    }
    const pose = e.target?.closest?.('[data-pose-name]');
    if (pose && els.calorieQuickFreq.contains(pose)) {
      e.preventDefault();
      insertExercisePoseName(pose.dataset.poseName || '');
      return;
    }
    const chip = e.target?.closest?.('[data-freq-text]');
    if (!chip || !els.calorieQuickFreq.contains(chip)) return;
    e.preventDefault();
    const freqText = chip.dataset.freqText || '';
    if (calorieQuickMode === 'meal') {
      applyMealTextToDrums(freqText);
      return;
    }
    if (els.calorieQuickInput) {
      els.calorieQuickInput.value = freqText;
      try { els.calorieQuickInput.focus(); } catch { /* ignore */ }
    }
  });

  const applyTodayCardField = (input) => {
    if (!input) return;
    const sheet = ensureCaloriePayload();
    const cardDay = findCalorieDay(
      sheet,
      els.calorieTodayCard?.dataset?.dayId,
      els.calorieTodayCard?.dataset?.dayDate,
    );
    if (!cardDay) return;
    const dayId = cardDay.id;
    if (input.hasAttribute('data-ctc-meal')) {
      const idx = Number(input.getAttribute('data-ctc-meal'));
      const day = cardDay;
      if (!Number.isFinite(idx)) return;
      const meals = expandMealsForEdit(day.meals);
      while (meals.length <= idx) meals.push('');
      meals[idx] = String(input.value || '').trim().slice(0, 32);
      persistCalorie(patchDay(sheet, dayId, { meals: normalizeMeals(meals) }), {
        status: '',
        fullRender: true,
      });
      return;
    }
    const field =
      input === els.calorieTodayWeight
        ? 'weight'
        : input === els.calorieTodayWaist
          ? 'waist'
          : input === els.calorieTodayFat
            ? 'bodyFat'
            : input === els.calorieTodayNeck
              ? 'neck'
              : input === els.calorieTodayMus
                ? 'mus'
                : null;
    if (!field) return;
    const num = String(input.value || '').trim();
    let parsed = num === '' ? null : Number(num);
    if (num !== '' && !Number.isFinite(parsed)) return;
    if (field === 'weight' || field === 'waist' || field === 'bodyFat' || field === 'neck') {
      const check = parseBodyMeasure(num, field === 'weight'
        ? { min: 20, max: 300, label: 'น้ำหนัก' }
        : field === 'waist'
          ? { min: 40, max: 200, label: 'รอบสะดือ' }
          : field === 'neck'
            ? { min: 25, max: 80, label: 'รอบคอ' }
            : { min: 3, max: 60, label: 'ไขมัน' });
      if (!check.ok) {
        setStatus(check.error, { forceToast: true });
        input.value = cardDay[field] ?? '';
        return;
      }
      parsed = check.value;
    }
    let next = patchDay(sheet, dayId, { [field]: parsed });
    if (field === 'mus' && (parsed == null || parsed === 0)) {
      next = pruneFrequentMus(clearDayExercises(next, dayId));
    }
    // Derived refresh is enough for body/burn — avoid full table rebuild flicker.
    const toast =
      field === 'weight' ? 'บันทึกน้ำหนักแล้ว'
        : field === 'waist' ? 'บันทึกรอบสะดือแล้ว'
          : field === 'bodyFat' ? 'บันทึกไขมัน% แล้ว'
            : field === 'neck' ? 'บันทึกรอบคอแล้ว'
              : '';
    persistCalorie(next, { status: '', fullRender: false });
    if (field === 'weight' || field === 'waist' || field === 'bodyFat' || field === 'neck') {
      const day = next.days.find((d) => d.id === dayId);
      paintTodayMeasureAt(day || {});
      paintBodyAtCell(dayId, field);
    }
    if (toast) setStatus(toast, { forceToast: true, ms: 1400 });
  };
  const onTodayCardChange = (e) => {
    const input = e.target?.closest?.('input');
    if (!input || !els.calorieTodayCard?.contains(input)) return;
    applyTodayCardField(input);
  };
  els.calorieTodayCard?.addEventListener('input', (e) => {
    const input = e.target?.closest?.('input');
    if (!input || !els.calorieTodayCard?.contains(input)) return;
    const wrap = input.closest('.cal-input-wrap, .ctc-field-wrap');
    if (wrap) wrap.classList.toggle('has-value', String(input.value || '').trim() !== '');
  });
  document.getElementById('calorie-today-hormone-chip')?.addEventListener('click', () => {
    setCaloriePane('hormone');
    paintHormoneSheet();
  });
  els.calorieTodayCard?.addEventListener('change', onTodayCardChange);
  // Tap the number → body-entry sheet (not inline edit). Playwright fill() skips pointerdown.
  els.calorieTodayCard?.addEventListener('pointerdown', (e) => {
    const input = e.target?.closest?.('.ctc-body-tile input');
    if (!input || !els.calorieTodayCard.contains(input)) return;
    if (e.target?.closest?.('.ctc-measure-at')) return;
    e.preventDefault();
    const tile = input.closest('.ctc-body-tile');
    const field = tile?.getAttribute('data-body-field') || '';
    void openBodyEntrySheet(field);
  });
  els.calorieTodayCard?.addEventListener('keydown', (e) => {
    const tile = e.target?.closest?.('.ctc-body-tile');
    if (
      tile
      && e.target === tile
      && els.calorieTodayCard.contains(tile)
      && (e.key === 'Enter' || e.key === ' ')
    ) {
      e.preventDefault();
      const field = tile.getAttribute('data-body-field') || '';
      void openBodyEntrySheet(field);
      return;
    }
    if (e.key !== 'Enter') return;
    const input = e.target?.closest?.('input');
    if (!input || !els.calorieTodayCard.contains(input)) return;
    e.preventDefault();
    input.blur();
  });
  els.calorieTodayCard?.addEventListener('click', (e) => {
    const measureBtn = e.target?.closest?.('.ctc-measure-at');
    if (measureBtn && els.calorieTodayCard.contains(measureBtn)) {
      e.preventDefault();
      const field = measureBtn.getAttribute('data-measure-field') || '';
      void openMeasureTimeOverlay(field);
      return;
    }
    const bodyTile = e.target?.closest?.('.ctc-body-tile');
    // Open sheet from tile chrome (label/badge/unit). Keep <input> fillable for 372 e2e.
    if (
      bodyTile
      && els.calorieTodayCard.contains(bodyTile)
      && !e.target?.closest?.('.ctc-measure-at')
      && e.target?.tagName !== 'INPUT'
    ) {
      e.preventDefault();
      const field = bodyTile.getAttribute('data-body-field') || '';
      void openBodyEntrySheet(field);
      return;
    }
    const avgGoto = e.target?.closest?.('[data-avg-goto-health]');
    if (avgGoto && els.calorieTodayCard.contains(avgGoto)) {
      e.preventDefault();
      setCaloriePane('health');
      return;
    }
    const avgExpand = e.target?.closest?.('[data-avg-expand]');
    if (avgExpand && els.calorieTodayCard.contains(avgExpand)) {
      e.preventDefault();
      state.bodyAvgExpanded = !state.bodyAvgExpanded;
      paintTodayBodyAvgs(ensureCaloriePayload());
      if (state.caloriePane === 'health') paintCalorieHealthSheet(ensureCaloriePayload());
      else if (state.caloriePane === 'log') paintCalorieDash(ensureCaloriePayload());
      return;
    }
    const copyBtn = e.target?.closest?.('#ctc-copy-yday, .ctc-copy-yday');
    if (copyBtn && els.calorieTodayCard.contains(copyBtn)) {
      e.preventDefault();
      try { copyBtn.blur(); } catch { /* ignore */ }
      copyYesterdayMeals(copyBtn.getAttribute('data-from') || '');
      return;
    }
    const chip = e.target?.closest?.('.ctc-chip');
    if (chip && els.calorieTodayCard.contains(chip)) {
      e.preventDefault();
      try { chip.blur(); } catch { /* ignore */ }
      appendTodayChipMeal(
        chip.getAttribute('data-chip-text') || '',
        chip.getAttribute('data-chip-label') || '',
      );
      return;
    }
    // Today lifestyle bar — stop before burn-box → muscle pane.
    if (e.target?.closest?.('#calorie-today-life') && els.calorieTodayCard.contains(e.target)) {
      const more = e.target.closest('#ctc-life-more');
      if (more) {
        e.preventDefault();
        setTodayLifePickerOpen(Boolean(els.ctcLifePicker?.hidden));
        return;
      }
      const opt = e.target.closest('[data-ctc-life]');
      if (opt) {
        e.preventDefault();
        appendTodayLifestyleBurn(opt.dataset.ctcLife);
        return;
      }
      const kindBtn = e.target.closest('[data-ctc-kind]');
      if (kindBtn) {
        e.preventDefault();
        selectTodayLifePickerKind(kindBtn.dataset.ctcKind, { prefill: true });
        return;
      }
      if (e.target.closest('#ctc-life-add')) {
        e.preventDefault();
        applyTodayLifeCustomFields();
        return;
      }
      const lifeBadge = e.target.closest('#ctc-life-badge');
      if (lifeBadge) {
        e.preventDefault();
        openCalorieQuick('mus');
        return;
      }
      const sexBtn = e.target.closest('#ctc-life-sex');
      if (sexBtn) {
        e.preventDefault();
        if (ctcLifeLongPressFired) {
          ctcLifeLongPressFired = false;
          return;
        }
        appendTodayLifestyleBurn('sex');
        return;
      }
      return;
    }
    // แตะตัวเลขมื้อ/mus → แผ่นเคลียร์+บันทึก (ไม่มี ×)
    const mealInput = e.target?.closest?.('input[data-ctc-meal]');
    if (mealInput && els.calorieTodayCard.contains(mealInput)) {
      e.preventDefault();
      const dayId = els.calorieTodayCard.dataset.dayId;
      const idx = Number(mealInput.dataset.ctcMeal);
      if (!dayId || !Number.isFinite(idx)) return;
      void openCalorieCellEditor({
        mode: 'meal',
        dayId,
        mealIndex: idx,
        value: mealInput.value,
      });
      return;
    }
    const burnBox = e.target?.closest?.('#calorie-today-burn, #calorie-today-mus, #calorie-today-pose');
    if (burnBox && els.calorieTodayCard.contains(burnBox)) {
      e.preventDefault();
      openCalorieQuick('mus');
      return;
    }
  });
  // Long-press เซ็กส์ ❤️ → open mini picker (▾ also opens it).
  els.ctcLifeSex?.addEventListener('pointerdown', (e) => {
    if (e.button != null && e.button !== 0) return;
    ctcLifeLongPressFired = false;
    if (ctcLifeLongPressTimer) clearTimeout(ctcLifeLongPressTimer);
    ctcLifeLongPressTimer = setTimeout(() => {
      ctcLifeLongPressTimer = 0;
      ctcLifeLongPressFired = true;
      setTodayLifePickerOpen(true);
    }, 480);
  });
  const clearCtcLifeLongPress = () => {
    if (ctcLifeLongPressTimer) {
      clearTimeout(ctcLifeLongPressTimer);
      ctcLifeLongPressTimer = 0;
    }
  };
  els.ctcLifeSex?.addEventListener('pointerup', clearCtcLifeLongPress);
  els.ctcLifeSex?.addEventListener('pointercancel', clearCtcLifeLongPress);
  els.ctcLifeSex?.addEventListener('pointerleave', clearCtcLifeLongPress);
  els.ctcLifeMin?.addEventListener('input', () => {
    if (ctcLifeKcalManual) return;
    const kcal = lifestyleKcalFromMinutes(ctcLifePickerKind || 'sex', Number(els.ctcLifeMin.value));
    if (kcal != null && els.ctcLifeKcal) els.ctcLifeKcal.value = String(kcal);
  });
  els.ctcLifeKcal?.addEventListener('input', () => {
    ctcLifeKcalManual = true;
    if (!String(els.ctcLifeKcal.value || '').trim() && els.ctcLifeMin) els.ctcLifeMin.value = '';
  });
  document.addEventListener('pointerdown', (e) => {
    if (!els.ctcLifePicker || els.ctcLifePicker.hidden) return;
    if (e.target?.closest?.('#calorie-today-life')) return;
    setTodayLifePickerOpen(false);
  }, true);
  els.calorieTodayCard?.addEventListener('focusin', (e) => {
    const mealInput = e.target?.closest?.('input[data-ctc-meal]');
    if (mealInput && els.calorieTodayCard.contains(mealInput)) {
      mealInput.blur();
      const dayId = els.calorieTodayCard.dataset.dayId;
      const idx = Number(mealInput.dataset.ctcMeal);
      if (!dayId || !Number.isFinite(idx)) return;
      void openCalorieCellEditor({
        mode: 'meal',
        dayId,
        mealIndex: idx,
        value: mealInput.value,
      });
      return;
    }
    const musInput = e.target?.closest?.('#calorie-today-mus');
    if (musInput && els.calorieTodayCard.contains(musInput)) {
      musInput.blur();
      openCalorieQuick('mus');
    }
  });
  els.calorieHealthSheet?.addEventListener('click', (e) => {
    const openGoals = e.target?.closest?.('[data-calorie-action="open-settings"]');
    if (openGoals && els.calorieHealthSheet.contains(openGoals)) {
      e.preventDefault();
      openSettings();
      const goalRow = document.getElementById('goal-settings-row');
      if (goalRow) {
        goalRow.open = true;
        try {
          goalRow.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        } catch { /* ignore */ }
      }
      try {
        els.calorieGoalWaist?.focus();
      } catch { /* ignore */ }
      return;
    }
    const btn = e.target?.closest?.('[data-chs-range]');
    if (btn && els.calorieHealthSheet.contains(btn)) {
      e.preventDefault();
      const days = normalizeTrendDays(btn.dataset.chsRange, state.calorieTrendDays);
      if (days === state.calorieTrendDays) return;
      persistCalorieTrendDays(days);
      paintCalorieHealthSheet(ensureCaloriePayload());
      return;
    }
    const avgExpand = e.target?.closest?.('[data-avg-expand]');
    if (avgExpand && els.calorieHealthSheet.contains(avgExpand)) {
      e.preventDefault();
      state.bodyAvgExpanded = !state.bodyAvgExpanded;
      paintCalorieHealthSheet(ensureCaloriePayload());
      return;
    }
    const calBtn = e.target?.closest?.('[data-bf-calibrate]');
    if (calBtn && els.calorieHealthSheet.contains(calBtn)) {
      e.preventDefault();
      applyBodyFatCalibration(els.calorieHealthSheet);
      return;
    }
    const exCard = e.target?.closest?.('[data-pin-id="ex-poses"], [data-pin-id="ex-mus"]');
    if (exCard && els.calorieHealthSheet.contains(exCard)) {
      e.preventDefault();
      void openTodayExerciseEditor();
    }
  });
  els.calorieHealthSheet?.addEventListener('change', (e) => {
    if (!els.calorieHealthSheet || els.calorieHealthSheet.hidden) return;
    const mult = e.target?.closest?.('[data-bf-mult]');
    if (mult && els.calorieHealthSheet.contains(mult)) {
      applyBodyFatMultiplier(mult.getAttribute('data-bf-mult'), mult.value);
    }
  });
  els.calorieDash?.addEventListener('click', (e) => {
    if (!els.calorieDash || els.calorieDash.hidden) return;
    const openGoals = e.target?.closest?.('[data-calorie-action="open-settings"]');
    if (openGoals && els.calorieDash.contains(openGoals)) {
      e.preventDefault();
      openSettings();
      return;
    }
    const toggle = e.target?.closest?.('[data-cd-range-toggle]');
    if (toggle && els.calorieDash.contains(toggle)) {
      e.preventDefault();
      state.homeDashRangeOpen = !state.homeDashRangeOpen;
      paintCalorieDash(ensureCaloriePayload());
      return;
    }
    const avgExpand = e.target?.closest?.('[data-avg-expand]');
    if (avgExpand && els.calorieDash.contains(avgExpand)) {
      e.preventDefault();
      state.bodyAvgExpanded = !state.bodyAvgExpanded;
      paintCalorieDash(ensureCaloriePayload());
      return;
    }
    const rangeBtn = e.target?.closest?.('[data-cd-range]');
    if (rangeBtn && els.calorieDash.contains(rangeBtn)) {
      e.preventDefault();
      const days = normalizeTrendDays(rangeBtn.dataset.cdRange, state.calorieTrendDays);
      persistCalorieTrendDays(days);
      state.homeDashRangeOpen = false;
      paintCalorieDash(ensureCaloriePayload());
      return;
    }
    // Pin cards: short tap / long-press-drag handled by initGridSortable
    // (click alone would fight long-press reorder).
  });
  ensureHomePinSortable();
  ensureHealthPinLongPress();
  let calorieScrollTick = 0;
  els.calorieScroll?.addEventListener('scroll', () => {
    if (calorieScrollTick) return;
    calorieScrollTick = requestAnimationFrame(() => {
      calorieScrollTick = 0;
      syncCalorieMonthFromScroll();
      maybeLoadOlderCalorieMonths();
    });
  }, { passive: true });
  const applyCalorieField = (input) => {
    if (!input || !els.calorieTbody?.contains(input)) return;
    const field = input.dataset.calField;
    if (!input.dataset.dayId || !field || field === 'base') return;
    const rowDay = findCalorieDay(
      ensureCaloriePayload(),
      input.dataset.dayId,
      input.closest('tr')?.dataset?.date,
    );
    if (!rowDay) return;
    const dayId = rowDay.id;
    if (isPastCalorieDay(dayId) && !unlockedPastDayIds.has(dayId)) {
      if (field === 'waist' || field === 'weight' || field === 'note' || field === 'date') {
        try { input.blur(); } catch { /* ignore */ }
      }
      return;
    }
    const sheet = ensureCaloriePayload();
    if (field === 'meal') {
      const idx = Number(input.dataset.mealIndex);
      const day = sheet.days.find((d) => d.id === dayId);
      if (!day || !Number.isFinite(idx)) return;
      const meals = expandMealsForEdit(day.meals);
      while (meals.length <= idx) meals.push('');
      meals[idx] = String(input.value || '').trim().slice(0, 32);
      persistCalorie(patchDay(sheet, dayId, { meals: normalizeMeals(meals) }), {
        status: '',
        fullRender: true,
      });
      return;
    }
    if (field === 'note') {
      persistCalorie(patchDay(sheet, dayId, { note: String(input.value || '').slice(0, 200) }), { status: '' });
      return;
    }
    if (field === 'date') {
      const v = String(input.value || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
      const next = patchDay(sheet, dayId, { date: v });
      state.calorieActiveMonth = monthKeyFromDate(v);
      persistCalorie(next, { status: '', fullRender: true });
      return;
    }
    const num = String(input.value || '').trim();
    const parsed = num === '' ? null : Number(num);
    if (num !== '' && !Number.isFinite(parsed)) return;
    let next = patchDay(sheet, dayId, { [field]: parsed });
    if (field === 'mus' && (parsed == null || parsed === 0)) {
      next = pruneFrequentMus(clearDayExercises(next, dayId));
    }
    persistCalorie(next, { status: '', fullRender: false });
    if (field === 'weight' || field === 'waist' || field === 'bodyFat' || field === 'neck') {
      paintBodyAtCell(dayId, field);
      const cardId = els.calorieTodayCard?.dataset?.dayId;
      if (cardId === dayId) {
        const day = next.days.find((d) => d.id === dayId);
        paintTodayMeasureAt(day || {});
      }
    }
  };
  const markClearWrap = (input) => {
    const wrap = input?.closest?.('.cal-input-wrap, .ctc-field-wrap');
    if (!wrap) return;
    wrap.classList.toggle('has-value', String(input.value || '').trim() !== '');
  };
  els.calorieTbody?.addEventListener('input', (e) => {
    const input = e.target?.closest?.('input[data-cal-field]');
    if (input) markClearWrap(input);
  });
  els.calorieTbody?.addEventListener('change', (e) => {
    const input = e.target?.closest?.('input[data-cal-field]');
    if (input) applyCalorieField(input);
  });
  els.calorieTbody?.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const input = e.target?.closest?.('input[data-cal-field]');
    if (!input) return;
    e.preventDefault();
    input.blur();
  });
  els.calorieTbody?.addEventListener('focusin', (e) => {
    const mealInput = e.target?.closest?.('input[data-cal-field="meal"]');
    if (mealInput && els.calorieTbody.contains(mealInput)) {
      mealInput.blur();
      void openCalorieCellEditor({
        mode: 'meal',
        dayId: mealInput.dataset.dayId,
        mealIndex: Number(mealInput.dataset.mealIndex),
        value: mealInput.value,
      });
      return;
    }
    const musInput = e.target?.closest?.('input[data-cal-field="mus"]');
    if (musInput && els.calorieTbody.contains(musInput)) {
      musInput.blur();
      void openCalorieCellEditor({
        mode: 'mus',
        dayId: musInput.dataset.dayId,
        value: musInput.value,
      });
      return;
    }
    const locked = e.target?.closest?.(
      'input[data-cal-field="waist"], input[data-cal-field="weight"], input[data-cal-field="note"]',
    );
    if (locked && els.calorieTbody.contains(locked) && locked.dataset.pastLock === '1') {
      const dayId = locked.dataset.dayId;
      locked.blur();
      void (async () => {
        if (!(await confirmPastDayEdit(dayId))) return;
        els.calorieTbody
          ?.querySelectorAll(`input[data-day-id="${CSS.escape(dayId)}"][data-past-lock]`)
          .forEach((el) => {
            el.removeAttribute('readonly');
            el.removeAttribute('data-past-lock');
          });
        try { locked.focus(); } catch { /* ignore */ }
      })();
    }
  });
  els.calorieTbody?.addEventListener('click', (e) => {
    const mealWrap = e.target?.closest?.('.cal-input-wrap-meal');
    const mealInput = e.target?.closest?.('input[data-cal-field="meal"]')
      || mealWrap?.querySelector?.('input[data-cal-field="meal"]');
    if (mealInput && els.calorieTbody.contains(mealInput)) {
      e.preventDefault();
      void openCalorieCellEditor({
        mode: 'meal',
        dayId: mealInput.dataset.dayId,
        mealIndex: Number(mealInput.dataset.mealIndex),
        value: mealInput.value,
      });
      return;
    }
    const musInput = e.target?.closest?.('input[data-cal-field="mus"]');
    if (musInput && els.calorieTbody.contains(musInput)) {
      e.preventDefault();
      void openCalorieCellEditor({
        mode: 'mus',
        dayId: musInput.dataset.dayId,
        value: musInput.value,
      });
      return;
    }
    const exFit = e.target?.closest?.('.cal-exercise-fit[data-cal-exercise-day]');
    if (exFit && els.calorieTbody.contains(exFit)) {
      e.preventDefault();
      const dayId = exFit.dataset.calExerciseDay;
      if (!dayId) return;
      void openCalorieCellEditor({ mode: 'mus', dayId, value: '' });
      return;
    }
    const dateOpen = e.target?.closest?.('[data-cal-date-open]');
    if (dateOpen && els.calorieTbody.contains(dateOpen)) {
      e.preventDefault();
      const id = dateOpen.dataset.calDateOpen;
      void (async () => {
        if (!(await confirmPastDayEdit(id))) return;
        const picker = els.calorieTbody.querySelector(
          `input.cal-date-picker[data-day-id="${CSS.escape(id)}"]`,
        );
        if (!picker) return;
        picker.removeAttribute('readonly');
        picker.removeAttribute('data-past-lock');
        try {
          if (typeof picker.showPicker === 'function') picker.showPicker();
          else {
            picker.style.pointerEvents = 'auto';
            picker.focus();
            picker.click();
          }
        } catch {
          picker.focus();
        }
      })();
    }
  });

  els.notepadQuickScroll?.addEventListener('click', (e) => {
    const chip = e.target.closest?.('[data-notepad-quick-id]');
    if (!chip || !els.notepadQuickScroll.contains(chip)) return;
    e.preventDefault();
    onNotepadQuickChipClick(chip.dataset.notepadQuickId);
  });
  els.aiNoteFocusTitleBtn?.addEventListener('click', () => {
    focusAiNoteTitle({ select: true });
  });
  els.modeMenuOverlay?.addEventListener('click', (e) => {
    if (e.target === els.modeMenuOverlay) {
      closeModeMenu();
      return;
    }
    const modeBtn = e.target.closest('[data-app-mode]');
    if (modeBtn) {
      setAppMode(modeBtn.dataset.appMode);
      return;
    }
    const del = e.target.closest('[data-notepad-delete]');
    if (del) {
      tryDeleteNotepad(del.dataset.notepadDelete);
      return;
    }
    const item = e.target.closest('[data-notepad-id]');
    if (!item) return;
    const id = item.dataset.notepadId;
    if (!id) return;
    closeModeMenu();
    openNotepadEditor(id);
  });
  let npLongTimer = null;
  let npLongId = null;
  els.notepadMenuList?.addEventListener('pointerdown', (e) => {
    const item = e.target.closest('[data-notepad-id]');
    if (!item) return;
    npLongId = item.dataset.notepadId;
    clearTimeout(npLongTimer);
    npLongTimer = setTimeout(() => {
      if (!npLongId) return;
      promptRenameNotepad(npLongId);
      npLongId = null;
    }, 480);
  });
  const clearNpLong = () => {
    clearTimeout(npLongTimer);
    npLongTimer = null;
    npLongId = null;
  };
  els.notepadMenuList?.addEventListener('pointerup', clearNpLong);
  els.notepadMenuList?.addEventListener('pointercancel', clearNpLong);
  els.notepadMenuList?.addEventListener('pointerleave', clearNpLong);
  els.notepadAddBtn?.addEventListener('click', () => promptNewNotepad());
  els.notepadAddSheetBtn?.addEventListener('click', () => addNotepadSheetBlock());
  els.notepadSheetBlocks?.addEventListener('click', (e) => {
    const removeBtn = e.target.closest?.('[data-sheet-remove]');
    if (!removeBtn || !els.notepadSheetBlocks.contains(removeBtn)) return;
    e.preventDefault();
    removeNotepadSheetBlock(removeBtn.dataset.sheetRemove);
  });
  els.floatTagIcons?.addEventListener('click', (e) => {
    const btn = e.target.closest?.('[data-float-tag-id]');
    if (!btn || !els.floatTagIcons.contains(btn)) return;
    e.preventDefault();
    applyFloatTagFilter(btn.dataset.floatTagId);
  });


  initAiScheduleControls();
  bindAiFormDirtyWatchers();
  els.googleLoginBtn?.addEventListener('click', () => {
    const hasAccounts = listAccounts().length > 0;
    void handleGoogleLoginClick(hasAccounts ? { selectAccount: true } : {});
  });
  els.addAccountBtn?.addEventListener('click', () => {
    void flushBeforeGoogleSwitch();
    void handleGoogleLoginClick({ selectAccount: true });
  });
  els.firstRunAddBtn?.addEventListener('click', () => {
    dismissFirstRunCard();
    if (isNoteMode()) promptNewNotepad();
    else openAddNoteModal();
  });
  els.firstRunSwitchBtn?.addEventListener('click', () => {
    dismissFirstRunCard();
    openSettings();
    try {
      const group = els.accountSettingsGroup;
      if (group && !group.open) group.open = true;
      group?.scrollIntoView?.({ block: 'nearest' });
    } catch { /* ignore */ }
  });
  els.pinFallbackBtn?.addEventListener('click', () => {
    if (!isPinCloudFallbackEnabled()) return;
    applyAuthOverlayChrome({
      relink: els.authOverlay?.classList.contains('is-relink'),
      pinMode: true,
    });
    try { els.authPinInput?.focus(); } catch { /* ignore */ }
  });
  els.pinLoginBtn?.addEventListener('click', () => {
    void handlePinLoginClick();
  });
  els.cloudRelinkChip?.addEventListener('click', () => {
    openCloudRelink();
  });
  document.getElementById('acct-relink-btn')?.addEventListener('click', () => {
    openCloudRelink({ fromSettings: true });
  });
  document.getElementById('auth-relink-cancel')?.addEventListener('click', () => {
    const cancel = document.getElementById('auth-relink-cancel');
    if (!cancel || cancel.hidden || !isPinUnlocked() || els.googleLoginBtn?.disabled) return;
    setAuthError('');
    if (els.authPinInput) els.authPinInput.value = '';
    setAuthOverlayVisible(false);
    refreshAuthAccountHint();
    document.getElementById('acct-relink-btn')?.focus({ preventScroll: true });
  });
  els.authPinInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void handlePinLoginClick();
    }
  });
  els.signOutBtn?.addEventListener('click', async () => {
    const email = String(state.authUser?.email || '').trim();
    const ok = await showConfirm(
      email
        ? `ออกจากระบบ ${email}? ข้อมูลในเครื่องของทุกบัญชียังอยู่`
        : 'ออกจากระบบ? ข้อมูลในเครื่องของทุกบัญชียังอยู่',
      {
        okLabel: 'ออกจากระบบ',
        danger: true,
      },
    );
    if (!ok) return;
    // Stop cloud work before tearing down auth (settings sits above old PIN z-index).
    state.authUser = null;
    state.online = false;
    state.cloudHydrated = false;
    setSyncReady(false);
    clearSyncRetryLoop();
    clearCloudPendingRetry();
    stopSpaceRemoteWatch();
    stopSpacePolling();
    try { closeSettings(); } catch { /* ignore */ }
    hideSyncGate();
    hideSyncSavedPopup();
    await signOut();
    refreshAuthAccountHint();
    setAuthOverlayVisible(true, { relink: false, pinMode: false });
    setSyncStatus('offline', 'ออกจากระบบแล้ว');
    if (els.authPinInput) els.authPinInput.value = '';
  });
  els.exportNotesBtn?.addEventListener('click', exportNotesBackup);
  els.exportMonthCsvBtn?.addEventListener('click', () => { void exportCalorieMonthCsv(); });
  els.importNotesBtn?.addEventListener('click', () => els.importNotesFile?.click());
  els.importNotesFile?.addEventListener('change', async () => {
    const file = els.importNotesFile.files?.[0];
    if (els.importNotesFile) els.importNotesFile.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      await applyImportedNotes(text);
    } catch (err) {
      console.warn('import file failed', err);
      setStatus('อ่านไฟล์ไม่สำเร็จ');
    }
  });
  els.importNotesPasteBtn?.addEventListener('click', async () => {
    const text = String(els.importNotesText?.value || '').trim();
    if (!text) {
      setStatus('วาง JSON ก่อน');
      return;
    }
    const ok = await applyImportedNotes(text);
    if (ok && els.importNotesText) els.importNotesText.value = '';
  });
  els.importMergeSeg?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-import-merge]');
    if (!btn) return;
    importMergePreferred = btn.dataset.importMerge === '1';
    els.importMergeSeg.querySelectorAll('[data-import-merge]').forEach((b) => {
      b.classList.toggle('active', b === btn);
    });
  });
  els.aiChecklistAdd?.addEventListener('click', () => {
    aiChecklistDraft.push(newChecklistItem());
    renderAiChecklist();
    updateAiCancelBtn();
    const inputs = els.aiChecklistList?.querySelectorAll('input[type="text"]');
    inputs?.[inputs.length - 1]?.focus();
  });

  document.addEventListener('pointerdown', (event) => {
    if (
      els.noteContextOverlay &&
      !els.noteContextOverlay.hidden &&
      event.target === els.noteContextOverlay
    ) {
      closeContextMenu();
    }
    if (
      state.tagReorderMode &&
      els.tagFilterBar &&
      !els.tagFilterBar.contains(event.target) &&
      !(els.noteContextOverlay && !els.noteContextOverlay.hidden)
    ) {
      disableTagReorderMode();
    }
  });

  // Block iOS/system text callout on our custom menus & filter dock.
  const blockNativeContext = (event) => {
    const t = event.target;
    if (
      t?.closest?.(
        '.context-menu, .note-center-overlay, .filter-dock, .filter-dd-menu, .note-card',
      )
    ) {
      event.preventDefault();
    }
  };
  document.addEventListener('contextmenu', blockNativeContext, { capture: true });

  if (els.noteConfirmCancel) {
    els.noteConfirmCancel.addEventListener('click', () => finishConfirm(false));
  }
  if (els.noteConfirmOk) {
    els.noteConfirmOk.addEventListener('click', () => finishConfirm(true));
  }
  if (els.noteConfirmOverlay) {
    els.noteConfirmOverlay.addEventListener('click', (event) => {
      if (event.target === els.noteConfirmOverlay) finishConfirm(false);
    });
  }
  // Ack overlay: backdrop / Esc must not dismiss — only รับทราบ advances.

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') { flushOnLeave(); return; }
    refreshNoteNotifications();
    // Midnight / day rollover: refresh hormone due badge + today chip + local reminders.
    refreshHormoneDueBadge();
    refreshTodayHormoneChip();
    syncHormoneLocalReminders();
    if (!state.authUser || !isPinUnlocked()) return;
    hideSyncGate();
    if (!navigator.onLine) {
      refreshPendingSyncBadge();
      return;
    }
    // Restart watch if the listener died; never re-raise a blocking gate.
    if (!stopRemoteWatch || remoteWatchStartedFor == null) {
      void ensureCloudReady({ force: true, announce: false });
    } else if (state.cloudHydrated && pendingWriteCount()) {
      void flushPendingWritesToCloud();
    }
  });
  /** Leaving the page: write local state to disk and kick a cloud flush. */
  let leaveFlushAt = 0;
  function flushOnLeave() {
    const now = Date.now();
    if (now - leaveFlushAt < 500) return; // pagehide + hidden can both fire
    leaveFlushAt = now;
    try { if (state.notesData) saveNotes(state.notesData); } catch { /* quota */ }
    if (!state.authUser || !isPinUnlocked() || !navigator.onLine) return;
    if (state.cloudHydrated && pendingWriteCount()) void flushPendingWritesToCloud();
  }
  window.addEventListener('pagehide', flushOnLeave);
  window.addEventListener('pageshow', () => refreshNoteNotifications());
  window.addEventListener('focus', () => refreshNoteNotifications());
  window.addEventListener('online', () => {
    refreshNoteNotifications();
    if (!state.authUser || !isPinUnlocked()) return;
    hideSyncGate();
    state.online = true;
    if (muscleTreeNeedsPush(ensureCaloriePayload(), lastRemoteCalorie)) {
      markLocalEditSinceAdopt();
    }
    if (logbookNeedsPush(ensureCaloriePayload(), lastRemoteCalorie)) {
      markLocalEditSinceAdopt();
    }
    void ensureCloudReady({ force: true, announce: true });
    if (state.cloudHydrated) void flushPendingWritesToCloud();
  });
  window.addEventListener('offline', () => {
    state.online = false;
    hideSyncGate();
    setSyncReady(isPinUnlocked());
    refreshPendingSyncBadge();
  });

  // Block iOS pinch/gesture zoom so the fixed layout never overflows its edges.
  document.addEventListener('gesturestart', (event) => event.preventDefault());
  document.addEventListener('gesturechange', (event) => event.preventDefault());

  initSwipeBack();
  initFilterDock();
  initSelectionDock();
  initNotesListTagFilter();
  const afterPaint = () => {
    initAttachViewer();
    // Camera only when user opens it — do not prefetch on boot.
    const idle = window.requestIdleCallback || ((cb) => setTimeout(cb, 800));
    idle(() => {
      // Warm user-context in background only if AI profile exists
      if (String(state.settings?.aiProfile || '').trim()) {
        refreshUserContextLazy(state.notesData);
      }
    }, { timeout: 2500 });
  };

  bootstrapData().then(() => {
    afterPaint();
    armExerciseLink();
  });
  window.addEventListener('hashchange', onExerciseHashChange);
}

function attachSyncTestApi() {
  try {
    const hook = window.__PNOTE_SYNC_TEST__;
    if (!hook || typeof hook !== 'object') return;
    hook.app = {
      startGoogleLogin: () => startGoogleLogin(),
      flushBeforeGoogleSwitch: () => flushBeforeGoogleSwitch(),
      isPinUnlocked: () => isPinUnlocked(),
      getAuthProvider: () => getAuthProvider(),
      refreshMusclePhotos: (opts) => refreshMusclePhotos(opts),
      isSyncGated: () => document.body.classList.contains('sync-gated'),
      cloudHydrated: () => Boolean(state.cloudHydrated),
      isAwaitingFirstSnapshot: () => Boolean(
        navigator.onLine && state.authUser && !state.cloudHydrated,
      ),
      logbookHasContent: () => logbookHasContent(ensureCaloriePayload().logbook),
      logbookLiveCounts: () => logbookLiveCounts(ensureCaloriePayload().logbook),
      pendingCount: () => loadPendingWrites().length,
      pendingOps: () => loadPendingWrites(),
      pendingFlushFailStreak: () => pendingFlushFailStreak,
      pendingOwnsCloudPush: () => pendingOwnsCloudPush(),
      /** Test: set fail streak (e.g. simulate 3 DOC_TOO_BIG flushes). */
      __setPendingFlushFailStreak: (n) => {
        pendingFlushFailStreak = Math.max(0, Math.round(Number(n) || 0));
      },
      getCalorie: () => state.notesData?.calorie || null,
      getSettings: () => state.settings || null,
      getMovePlan: (dateKey) => movePlanIds(ensureCaloriePayload().muscleTree, dateKey || toDateKey()),
      getMoveLog: (dateKey) => (ensureCaloriePayload().muscleTree?.moveLog?.[dateKey || toDateKey()]?.names || []),
      planMove: (exerciseId) => planMoveToday(exerciseId),
      logMove: (name) => logMoveToday(name),
      setFav: (id, on) => persistExerciseFav(id, on),
      getMedia: (id) => getExerciseMediaEntry(id),
      setMedia: (id, yt) => persistExerciseMedia(id, yt),
      uploadMediaFile: (id, file, opts) => uploadExerciseMediaFile(id, file, opts),
      removeMediaItem: (id, itemId) => removeExerciseMediaItem(id, itemId),
      openDetail: (nameOrId) => openExerciseDetail(nameOrId),
      openMusclePane: () => { setCaloriePane('muscle'); paintMuscleSheet(); },
      openHormonePane: () => { setCaloriePane('hormone'); paintHormoneSheet(); },
      paintMuscle: () => paintMuscleSheet(),
      paintHormone: () => paintHormoneSheet(),
      getLogbook: () => ensureCaloriePayload().logbook,
      persistLogbook: (lb, opts) => persistLogbook(lb, opts),
      /** Test helpers for hormone schedule / stock seeding (fake data only). */
      upsertDoseEntry: (lb, opts) => upsertDoseEntry(lb, opts),
      upsertStockEntry: (lb, opts) => upsertStockEntry(lb, opts),
      upsertLabEntry: (lb, opts) => upsertLabEntry(lb, opts),
      stockStatus: (lb, type, opts) => stockStatusFn(lb, type, opts),
      nextDoses: (type, lb, opts) => nextDosesFn(type, lb, opts),
      muscleDayText: (tree, dk) => muscleDayText(tree || muscleLayoutView(), dk),
      getDay: (dateKey) => {
        const days = state.notesData?.calorie?.days || [];
        return days.find((d) => d.date === dateKey || d.id === dateKey) || null;
      },
      /** Build 397 — entry-date helpers for tests. */
      entryDateKey: () => calorieQuickDateKey(),
      entryDateCtl: () => calorieEntryDateCtl,
      bodyEntryDateCtl: () => bodyEntryDateCtl,
      setsEntryDateCtl: () => setsEntryDateCtl,
      setsSheetDate: () => setsSheetCtx?.date || null,
      openMealQuick: () => openCalorieQuick('meal'),
      openMusQuick: () => openCalorieQuick('mus'),
      openBodyEntry: (field) => openBodyEntrySheet(field || 'weight'),
      /** Build 397 review — today-card chip always targets today. */
      appendTodayChipMeal: (text, label) => appendTodayChipMeal(text, label),
      /** In-memory wheels picks (for date-carry regression). */
      exerciseEntries: () => exEntries.map((e) => ({ ...e })),
      setsDraftSpec: (rowKey, date) => encodeSetSpec(setsDrafts.get(setsKey(rowKey, date)) || []),
      setsDraftLen: (rowKey, date) => (setsDrafts.get(setsKey(rowKey, date)) || []).length,
      setsIsDirty: (rowKey, date) => setsDirty(setsKey(rowKey, date)),
      setsSheetRowKey: () => setsSheetCtx?.rowKey || null,
      setsDelConfirm: () => (setsDelConfirm ? { ...setsDelConfirm } : null),
      openMuscleDaySheet: (rowKey, date, opts) => openMuscleDaySheet(rowKey, date, opts || {}),
      openMuscleDayMovesSheet: (dateKey) => openMuscleDayMovesSheet(dateKey),
      deleteSetAt: (rowKey, date, i) => deleteSetAt(setsKey(rowKey, date), i),
      /** Build 398 review — unsaved wheel pick / exercise row delete / whole-day delete. */
      pushExerciseEntry: (e) => { exEntries.push({ ...e }); paintExerciseList(); },
      deleteExerciseEntryAt: (i) => deleteExerciseEntryAt(i),
      openMusCellEditor: (dayId) => openCalorieCellEditor({ mode: 'mus', dayId }),
      deleteDayExercises: (dayId) => deleteCalorieExercise(dayId),
      /** Bump first-set reps so the draft is dirty (tests). */
      touchSetsDraft: (rowKey, date) => {
        const key = setsKey(rowKey, date);
        const draft = ensureSetsDraft(rowKey, date);
        if (!draft.length) draft.push({ count: 1, reps: 10, kg: 20, sec: null, bw: false });
        draft[0].reps = Math.min(SETS_REPS_MAX, (Number(draft[0].reps) || 0) + 1);
        setsDrafts.set(key, [...draft]);
        markSetsEdited(key);
        syncSetsUi();
        return encodeSetSpec(draft);
      },
      saveSetsDraft: (rowKey, date) => saveExSets(setsKey(rowKey, date), { force: true }),
      logMoveOn: (name, dateKey, opts) => logMoveOn(name, dateKey, opts),
      pickMusclePhoto: (rowId, date, src) => pickMusclePhoto(rowId, date, src),
      mphotoTarget: () => (typeof mphotoTarget !== 'undefined' ? mphotoTarget : null),
      mphotoUp: () => mphotoUp,
      syncStatus: () => ({
        state: els.syncStatusBtn?.dataset?.state || '',
        label: els.syncStatusBtn?.getAttribute('aria-label') || '',
      }),
      /** Example meal entry via the same persistCalorie path as the UI. */
      addMeal(dateKey, cal, prot, label = '') {
        const sheet = ensureCaloriePayload();
        const beforeDay = sheet.days.find((d) => d.date === dateKey || d.id === dateKey) || null;
        const beforeMeals = beforeDay ? normalizeMeals(beforeDay.meals) : [];
        const beforeId = beforeDay?.id || dateKey;
        const text = label
          ? `${label} ${Math.round(cal)},${Math.round(prot)}`
          : `${Math.round(cal)},${Math.round(prot)}`;
        const { sheet: next } = appendQuickMeal(sheet, text, dateKey, { label });
        persistCalorie(next, { status: '', fullRender: true, immediate: true });
        setStatus('เพิ่มมื้อแล้ว', {
          forceToast: true,
          undo: () => {
            const cur = ensureCaloriePayload();
            const day = cur.days.find((d) => d.date === dateKey || d.id === dateKey);
            if (!day) return;
            persistCalorie(
              patchDay(cur, day.id || beforeId, { meals: normalizeMeals(beforeMeals) }),
              { status: '', fullRender: true, immediate: true },
            );
          },
        });
        return hook.app.getDay(dateKey);
      },
      /** Simulate adopting a cloud settings blob (mergeSettingsFromCloud path). */
      applyCloudSettings(cloudRaw) {
        applySettingsFromCloudPayload({ settingsSync: cloudRaw });
        return state.settings;
      },
      dayMetrics(dateKey) {
        const sheet = ensureCaloriePayload();
        const key = dateKey || toDateKey();
        const day = sheet.days.find((d) => d.date === key || d.id === key) || null;
        return day ? computeDayMetrics(day, sheet) : null;
      },
      computeWeekSummary(endKey) {
        return computeCalorieWeekSummary(ensureCaloriePayload(), endKey || toDateKey());
      },
      clearDayMeals(dateKey) {
        return hook.app.setDayMeals(dateKey, []);
      },
      setDayMeals(dateKey, meals) {
        const key = dateKey || toDateKey();
        const sheet = ensureCaloriePayload();
        const { sheet: withDay, day } = ensureDay(sheet, key);
        persistCalorie(
          patchDay(withDay, day.id, { meals: normalizeMeals(meals) }),
          { status: '', fullRender: true, immediate: true },
        );
        return hook.app.getDay(key);
      },
      addLifestyle(kind, burnOverride = null, dateKey = null) {
        const key = dateKey || toDateKey();
        appendTodayLifestyleBurn(kind, burnOverride, key);
        return hook.app.getDay(key);
      },
      setGoalMode(mode) {
        const sheet = ensureCaloriePayload();
        const nextMode = normalizeGoalMode(mode);
        if (els.calorieGoalMode) els.calorieGoalMode.value = nextMode;
        const next = { ...sheet, goalMode: nextMode };
        persistCalorie(next, { status: '', fullRender: true, immediate: true });
        syncGoalModeFields(next);
        return nextMode;
      },
      probeAnchorClock: (serverMs, clientMs) => __probeAnchorClock(serverMs, clientMs),
      clockOffsetMs: () => getClockOffsetMs(),
      nowMs: () => clockNowMs(),
      todayKey: () => toDateKey(),
    };
  } catch (err) {
    console.warn('attachSyncTestApi failed', err);
  }
}

/** Called by boot.js after list-first paint. */
export async function hydrateApp() {
  document.documentElement.dataset.pnoteHydrated = '1';
  await init({ fromBoot: true });
  attachSyncTestApi();
}

// Direct entry (no boot.js) — full init.
if (document.documentElement.dataset.pnoteBoot !== '1') {
  init();
}
