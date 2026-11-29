export const CONFIG = {
  APP_FOLDER_NAME: 'แคลโน้ต',
  NOTES_FILE_NAME: 'my_notes.json',
  /** Near-immediate cloud write after edits (localStorage is still sync). */
  AUTOSAVE_DELAY_MS: 280,
  EDITOR_SYNC_DELAY_MS: 450,
  UPDATE_CHECK_MS: 20000,

  /** Legacy — app now uses a local PIN gate (see auth.js). */
  ALLOWED_EMAILS: ['yohaken@gmail.com'],

  // File attachments still use Cloud Run signed URLs when present.
  // Notes sync no longer uses this API — see remote.js (direct Firestore).
  API_BASE_URL: window.location.hostname === 'localhost'
    ? 'http://localhost:8080'
    : '',
};

/** Bump <meta name="pnote-build"> when releasing; cache-bootstrap clears stale SW. */
export const STORAGE_KEYS = {
  ACTIVE_BUILD: 'pnote_active_build',
  LOCAL_DATA: 'pnote_local_data',
  SETTINGS: 'pnote_settings',
  /** Compact markdown memory of user note/tag habits for AI */
  USER_CONTEXT_MD: 'pnote_user_context_md',
  /** Legacy per-device space key — app now always uses SHARED_SPACE_ID. */
  SPACE_ID: 'pnote_space_id',
  /** Legacy key from removed Calorie app. */
  LEGACY_CALORIE_SPACE_ID: 'calorie_space_id',
  /** Set when a cloud push failed — retry on next online session. */
  CLOUD_PENDING: 'pnote_cloud_pending',
  /** Incremental calorie ops queued before first cloud hydrate / while offline. */
  PENDING_WRITES: 'pnote_pending_writes',
  /** Device shadow of calorie.logbook — heals stale 359 tabs that strip the field. */
  LOGBOOK_SHADOW: 'pnote_logbook_shadow',
  /** Opt-in local hormone/health reminders (device-only; default off). */
  HORMONE_REMIND: 'pnote_hormone_remind',
};
