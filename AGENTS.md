# P-Note

Personal notes PWA. Static frontend (`frontend/`) plus an Express API (`backend/`) on Cloud Run. Notes are stored server-side in **Firestore** keyed by space id. **Multi-account (Build 382+):** verified `@gmail.com` (Google) maps to `sp-pnote-shared` for `yohaken@gmail.com` / PIN `pnote-owner`, otherwise `sp-u-{uid}`. Device keys `pnote_active_space` + `pnote_accounts`; other `pnote_*` keys are scoped as `key::spaceId` except on the shared space (unprefixed). **Local-first:** scoped `localStorage` paints immediately; Firestore sync warms in the background.

## Cursor Cloud specific instructions

### Services

| Service | Location | Run command | Notes |
|---|---|---|---|
| Backend API | `backend/` | `cd backend && npm run dev` | Express, `node --watch`, `:8080`. Endpoints: `GET /api/health`, `/api/version`, `/api/db-status`, `GET/PUT /api/spaces/:spaceId/notes` (Firestore). For local dev, start the Firestore emulator and run with `FIRESTORE_EMULATOR_HOST=127.0.0.1:8090` — no GCP credentials needed. Emulator: `npx firebase-tools@13 emulators:start --only firestore --project mynote-f1bbc` (Java required; a minimal `firebase.json` with `emulators.firestore.port` is enough, e.g. in a scratch dir). |
| Frontend PWA | `frontend/` | serve statically on port 5000, e.g. `python3 -m http.server 5000` (run from `frontend/`) | No build step — plain static ES modules. |

### Non-obvious caveats

- The frontend MUST be accessed via the `localhost` hostname. `frontend/js/config.js` only points the app at the local backend (`http://localhost:8080`) when `location.hostname === 'localhost'`; otherwise it targets the deployed Cloud Run URL. Port `5000` is already in the backend's allowed CORS origins.
- Firebase config falls back to a hardcoded config in `frontend/js/firebase.js` when `/__/firebase/init.json` 404s (i.e. when not served by Firebase Hosting), so local static serving works.
- Cloud login is **Google popup on every platform** (`signInWithPopup`), including iPhone PWA standalone — never `signInWithRedirect` in standalone (it can bounce to Safari). Redirect is only a last resort for non-standalone Safari if the popup is blocked. `authDomain` stays `mynote-f1bbc.firebaseapp.com`. Allowed: verified consumer `@gmail.com` via Google (owner emails in `CONFIG.ALLOWED_EMAILS` → shared space; other Gmail → `sp-u-{uid}`). Non-Gmail / Workspace / unverified are signed out without wiping local data. Kill-switch: `CONFIG.MULTI_ACCOUNT_ENABLED` (default true).
- **PIN cloud fallback:** `CONFIG.PIN_CLOUD_FALLBACK_ENABLED` (default true) keeps `POST /api/auth/pin` and a secondary “ใช้รหัส PIN” control. PIN always opens the owner shared space. Headless tests use `window.__PNOTE_SYNC_TEST__.skipAuth` (or `startGoogleLogin` mocks); they must not call the live PIN API or write `spaces/sp-pnote-shared`. Use `scripts/pin-page-clock.mjs`; never `page.clock`.
- Multi-account tests: `scripts/test-multiacct-unit.mjs`, `scripts/test-storage-scope-guard.mjs`, `scripts/test-multiacct-e2e.mjs`; rules matrix under `.tmp-artifacts/multi-account/rules-test/`.

### Lint / test / build

- No linter and no unit-test framework are configured. `backend/package.json` only has `start`/`dev`; there is no `npm test`.
- The only automated tests are Playwright scripts: `scripts/test-hello-world.mjs` (verifies the "hello world" banner across visitor states) and `scripts/test-login-flow.mjs` (verifies the Google sign-in popup loads). They default to the deployed site; set `TEST_URL=http://localhost:5000/` to run against the local frontend. They need Playwright installed with a Chromium browser; because `scripts/` has no `package.json`, Node resolves `playwright` from a parent `node_modules`.
- The frontend "build" for production is just `firebase deploy --only hosting`; there is nothing to compile locally.

### Frontend caching (built into app)

- **Single bump point:** `<meta name="pnote-build" content="N">` in `frontend/note.html` — and rewrite **every** `?v=…` in `frontend/**/*.{html,js,css}` to `?v=N` (e.g. `sed -E 's/\?v=[0-9]+/?v=N/g'`). Don't bump only the old number: a module left on a stale `?v` keeps its URL, can be served from HTTP cache, and then imports an old `calorie.js` — two copies of the module run and the old one strips new fields on save. `frontend/index.html` only redirects to `note.html`.
- **`js/cache-bootstrap.js`** runs before modules: if `localStorage.pnote_active_build !== meta build`, it unregisters all service workers, deletes all Cache Storage, saves the new build id, and reloads once. This is the permanent in-app cache flush (not a one-off hack).
- **`js/update-watch.js`** polls the current HTML every ~20s (and when the tab becomes visible) for a newer `pnote-build`; shows a brief toast then purges caches and reloads. Polling is disabled on `localhost`.
- Notes are stored in **Firestore** (`spaces/{spaceId}`). Owner devices use `sp-pnote-shared`; other Gmail accounts use `sp-u-{uid}` created lazily. `getSpaceId()` returns page-pinned `ACTIVE_SPACE`. Legacy per-device merge / bundled import run only on the shared space. **Local-first:** paint from scoped `pnote_local_data`, then sync (merge by per-note `updatedAt`). Export/import JSON via **สำรอง / นำเข้า** still works.
- Production Firebase/GCP project is **MyNote** (`mynote-f1bbc`). Live app: https://mynote-f1bbc.web.app — no longer linked to MyPeer (`mypeer-501909`). Production Firestore must exist in `mynote-f1bbc` (Native mode). The deploy workflow best-effort-creates it; if the DB is missing or the Cloud Run SA lacks `roles/datastore.user`, `/api/db-status` returns 503 and the app runs offline (localStorage only). Hosting rewrites `/api/**` to Cloud Run `p-note-api` (same project).
- Home page is `note.html` with modes: งานหลัก / Note / ปฏิทิน / **แคลอรี่** (spreadsheet day log). Schedule field remains in the editor.
- **แคลอรี่** (build 160+): payload `calorie` on the shared Firestore space (v8). Day rows with meals as `kcal,protein`; derived Add cal / prot / p-rm / balance / bl-kg / bsum / %bl. Switch via dock **แคล** or mode menu.
- **ตรวจเลือด** (build 371+): results table under ฮอร์โมน → เลือด (`calorie.logbook` lab types). Optional `sched.every` (days) sets a revisit interval; with a linked med, due date = first trough on/after `last + N`. Catalog markers are opt-in via `+ เพิ่มค่า` (never auto-added). Ranges color cells only when the user sets lo/hi.
- **แผนฉีด (build 384+)**: injectable meds never auto-project dates from `med.every`/`days`/phases. Only user rows in `calorie.logbook.entries` with `kind: 'plan'` (`d` required; `t` med id and `v.dose`/`v.note` optional) drive calendar marks, med-card "ครั้งถัดไปตามแผน", due badge/reminders, stock run-out and lab trough (`upcomingDoses` in `hormone-schedule.js`). Zero plans is valid. Oral/vitamins keep their rule. Optional helper prefills e.g. Tue+Fri 250 mg; dose history is never rewritten.
- **ใส่ค่าแบบปุ่ม (build 387+)**: meal sheet default entry = button pad (`quick-add-pad.js`; kcal +1/+10/+50/+100, protein +1/+5/+10/+20, ย้อน undo, ล้าง, tap total to type); segmented toggle ปุ่มบวก / ลูกกลิ้ง saved in device key `pnote-entry-mode` (default buttons). Protein-only or kcal-only meals save as `0,P` / `C,0`.
- **ลูกกลิ้ง (build 388+)**: `drum-picker.js` takes touch input via non-passive `touchstart`/`touchmove` + `preventDefault` on the wheel window (pointer events only for mouse/pen), so iOS never hands the gesture to the sheet scroller. Cancelled touches settle on the nearest row; release velocity uses a 100ms window of event timestamps (finger still >80ms → no fling); a fling is one eased move to its landing row; `onChange` fires on settle only when the value changed. Tests: `scripts/test-wheel-388.mjs` (WebKit iPhone flows), `scripts/test-drum-smooth.mjs`.
- **ลูกกลิ้งแบบเรียบ + interaction gate (build 390+)**: the wheel is flat — one `.drum-list` (7 rows, middle row always `.is-selected`) moved only by `translate3d`, a static `.drum-highlight` band, no per-row transform/opacity/scale, no shadow/blur/mask; rows are relabelled when the centred index changes. `interaction-gate.js` holds while a wheel drags/animates (+150ms idle, 5s watchdog, flush on page hide); meanwhile Firestore snapshot apply (latest wins), `renderCalorieSheet({preserveScroll:true})`, pending-write flushes, autosave debounce, retry ticks and update polls are deferred (`runWhenIdle`). User saves are never deferred. `<html class="drum-open">` drops sheet shadow / backdrop blur while a wheel is mounted. Tests: `scripts/test-wheel-gate-390.mjs`; probe `scripts/wheel-perf-390.mjs` (fake snapshot storm, frame gaps, Chromium layers).
- **โทนสีแถบเป้า (build 391+)**: summary hero bars + status text tone by progress; class on the column only (no re-render). Kcal `#calorie-today-bal`: `kcal-tone-ok` (<85%, neutral white), `kcal-tone-near` (85%–at goal, amber `#FCD34D`/`#FDE68A`), `kcal-tone-over` (over, coral `#FCA5A5`/`#FFDAD3`). Protein `#calorie-today-prot`: `prot-tone-low` (<85% `#86EFAC`), `prot-tone-near` (85–99% `#6EE79A`), `prot-tone-goal` (≥100% `#4ADE80`/`#9EF5B8` + CSS `✓`). Ink ≥4.5 / fill ≥3 vs hero lightest stop. Test: `scripts/test-goal-tone-391.mjs`.
- **เวลาวัด (build 372+)**: day-row display-only `weightMt`/`waistMt`/`bodyFatMt`/`neckMt` (ISO); `*At` stays LWW edit stamp and bumps on time edits. Today-card buttons + table เอว/กก labels; carried shows `ยกมา · d/m HH:MM` (table: `ยกมา`). Lab result form optional `tm`; จากแคล weight is read-only with measure time.
- **Bar names (use these Thai names when talking with the user):**
  | ชื่อเรียก | คืออะไร | ที่อยู่ |
  |---|---|---|
  | **กำหนดเวลา** | จัดเรียง: ล่าสุด / ตามกำหนด / อิสระ | movable bar `data-bar="sort"` |
  | **ความสำคัญ** | กรอง: สำคัญเร่งด่วน / สำคัญ / เร่งด่วน / ทั่วไป | movable bar `data-bar="priority"` |
  | **แท็ก** | กรองตามแท็ก | movable bar `data-bar="tag"` |
  | **กลุ่มงาน** | งาน / ทำแล้ว / ถังขยะ | left drawer ☰ |
  | **แคลอรี่** | แผ่นงานแคล/โปรตีนรายวัน | mode `calorie` · `#calorie-view` |
  | **เพิ่ม** | สร้างโน้ต / เพิ่มวัน (โหมดแคล) | `#add-note-btn` |
- On empty storage, app tries **legacy localStorage recovery** and optional `./data/notes-import.json`. Settings ⚙: paste JSON import or **กู้คืนในเครื่อง**.
