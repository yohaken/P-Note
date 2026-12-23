# Anatomy reference data (`frontend/data/anatomy/`)

All text content of `anatomy.html` lives in these JSON files. Since build 395 the page is a 3D viewer (`js/anatomy-viewer.js`, models in `frontend/models/anatomy/`); the info card for a tapped muscle and every `#<id>` deep link are generated from this data. The JS holds only UI strings.

**How to add or fix a structure: edit JSON only.** Then run:

```sh
node scripts/validate-anatomy-data.mjs        # schema, enums, unique ids, cross-refs
node scripts/build-anatomy-md.mjs             # regenerate the human-readable ANATOMY.md
```

No JS change and no build-number bump are needed for data-only edits (`/data/**` is served `no-cache`, see *Caching*).

## Files

| File | `kind` | Contents |
|---|---|---|
| `manifest.json` | — | `{ "schema": 1, "files": [...] }`: the only list the page fetches. A new file must be added here. |
| `meta.json` | `meta` | Single entry `page`: title, intro, disclaimer, naming note, evidence legend, principles, open uncertainties. |
| `layers.json` | `layer` | Tissue layers, superficial → deep. |
| `regions.json` | `region` | Body regions, their layer stack and silhouette hotspots. |
| `muscles-<region>.json` | `muscle` | One file per region; file-level `"region"` must match each entry's `region`. |
| `fascia.json` | `fascia` | Fasciae, sheaths, aponeuroses. |
| `bones-joints.json` | `bone` (entries may set `"kind": "joint"`) | Bones and joints. |
| `organs.json` | `organ` (`"kind": "tissue"` allowed) | Organs / tissues relevant to a region's layer stack. |
| `muscle-structure.json` | `structure-level` (+ `structure-part`) | Zoom levels muscle → sarcomere and their labelled parts. |
| `exercises.json` | `exercise` | Exercise → muscle map (primary / secondary). |
| `claims.json` | `claim` | Contested or myth claims and what the evidence says. |
| `references.json` | `reference` | Citations. Shown as plain text; no outbound links. |
| `model-map.json` | — (sidecar, not in manifest) | **Generated** by `scripts/anatomy-model-build.mjs`: model files (url, bytes, hash), source + licence, and `nodes{ "<Latin node>.l|.r": { id, part, region, layer } }` linking each 3D mesh to a muscle id. Do not edit by hand. |
| `app-map.json` | — (sidecar, not in manifest) | Hand-maintained: muscle id → app muscle regions (`js/muscle-map.js` `MUSCLE_REGIONS`; optional per-part narrowing) for the card's exercise list, plus chem entries related to skeletal muscle in general (`label` must equal the chem entry's Thai or English name). |
| `submuscles.json` | — (sidecar, not in manifest) | Hand-maintained region sub-muscle strips, runtime layer fixes, and anatomy-only exercise overrides. Pill labels are anatomical English; gym slang stays in aliases. |

### File shape

```json
{ "kind": "muscle", "region": "arms", "entries": { "<id>": { ... }, "<id>": { ... } } }
```

`kind` is the default for every entry; an entry may override it with its own `"kind"`. `region` is optional and used only by muscle files. Duplicate keys are a validation error (`JSON.parse` would silently keep the last one).

## Ids, anchors and naming rules

- **Id = the object key** (it is not repeated inside the entry). Ids are unique across *all* files and use the pattern `^[a-z0-9]+(-[a-z0-9]+)*$`.
- For structures (`layer`, `muscle`, `fascia`, `bone`, `joint`, `organ`, `tissue`, `structure-level`, `structure-part`) whose `names.latin` is set, **the id must equal the slug of the Latin name**: lowercase, diacritics removed, every run of non-alphanumerics becomes `-`. Example: `Musculus pectoralis major` → `musculus-pectoralis-major`. When `latin` is `null`, use a short English slug (`forearm-flexor-group`, `muscle-fiber`).
- The id is the HTML `id` and deep link: `anatomy.html#musculus-pectoralis-major` opens the Reference tab, expands that section and scrolls to it. Renaming an id breaks existing links, so treat ids as stable.
- **Latin**: only TA2 terms (Terminologia Anatomica, 2nd ed., FIPAT 2019) you are confident of → `latinStatus: "confirmed"`, `latinSource: "TA2"`. A plausible but unverified term → `"uncertain"` (the page shows a *Latin uncertain* badge). Unknown → `latin: null`, `"omitted"`. Histology terms (epimysium, sarcolemma…) come from Terminologia Histologica: use `latinSource: "TH"` with `"uncertain"`.
- **Thai**: never invent. Use only an established textbook/academic Thai term (`thaiStatus: "established"`); otherwise `thai: null`, `"omitted"`, and the page shows English in that slot. Gym slang (อกบน, ปีก, ไตรเซป) goes in `aliases`, not `thai`.
- **Aliases and abbreviations** are informal and exist for search (lats, delts, SCM, TVA…).

## Shared field types

### `names` (required on every structure and region)

| Field | Type | Req. | Notes |
|---|---|---|---|
| `latin` | string \| null | yes | TA2 Latin name. `null` ⇔ `latinStatus: "omitted"`. |
| `latinStatus` | `confirmed` \| `uncertain` \| `omitted` | yes | |
| `latinSource` | `TA2` \| `TH` \| `other` | no | Omit when `latin` is null. |
| `english` | string | yes | |
| `thai` | string \| null | yes | Must contain Thai script. `null` ⇔ `thaiStatus: "omitted"`. |
| `thaiStatus` | `established` \| `omitted` | yes | |
| `aliases` | string[] | yes (may be `[]`) | Informal names in any language. |
| `abbreviations` | string[] | yes (may be `[]`) | |

### Enums

| Enum | Values | Meaning |
|---|---|---|
| layer id | `cutis`, `tela-subcutanea`, `fascia-profunda`, `superficial-muscles`, `deep-muscles`, `bones-joints`, `organs` | Keys of `layers.json` (validated against that file, so adding a layer = add an entry there). |
| region id | `chest`, `back`, `shoulders`, `arms`, `core`, `legs-and-glutes`, `neck` | Keys of `regions.json`. |
| `layerStatus` | `certain` \| `partial` \| `uncertain` | `partial` = only part of the structure is in that layer (e.g. triceps medial head is deep). Give a `layerNote` when not `certain`. |
| `evidence` | `A` \| `B` \| `C` | **A** hypertrophy training studies · **B** EMG / biomechanics only · **C** anatomical inference. |
| `contested` | boolean | `true` requires `contestedNote`; link related `claimIds`. |
| `confidence` (claims) | `high` \| `moderate` \| `low` | How settled the evidence is. |
| reference `type` | `book` \| `website` \| `paper` \| `standard` | |
| `diagram` (structure-level) | `muscle` \| `epimysium` \| `fascicle` \| `fiber` \| `myofibril` \| `sarcomere` | Which built-in SVG is drawn. |
| `swatch` (layer) | `skin` \| `fat` \| `fascia` \| `muscle` \| `muscle-deep` \| `bone` \| `organ` | Colour token in the schematic. |

### Common optional fields (any structure)

| Field | Type | Notes |
|---|---|---|
| `summary` | string | Short description (required for fascia/bone/joint/organ/tissue/layer/structure-part). |
| `notes` | string[] | Extra paragraphs. |
| `sources` | reference id[] | Must exist in `references.json`. |
| `chemIds` | chem entry id[] | Must exist in `frontend/data/chem/manifest.json`. Set only for a relation specific to this structure; rendered first as `chem.html#<id>` links, before the skeletal-muscle-wide list in `app-map.json`. |

## Kind-specific fields

### `muscle`

| Field | Type | Req. | Notes |
|---|---|---|---|
| `names` | names | yes | |
| `region` | region id | yes | Primary region (where it is listed). |
| `alsoIn` | region id[] | no | Also listed in these regions' layer lists. |
| `layer` | layer id | yes | `superficial-muscles` or `deep-muscles` normally; `platysma` sits in `tela-subcutanea`. |
| `layerStatus` | enum | yes | |
| `layerNote` | string | no | |
| `origin` | string | yes | |
| `insertion` | string | yes | |
| `heads` | part[] | no | Heads / parts (`Pars clavicularis`, `Caput longum`…). |
| `members` | part[] | no | For groups (erector spinae, forearm flexors, iliopsoas). |
| `innervation` | string \| null | yes | Nerve (roots) when well established. |
| `function` | string | yes | Plain-language summary. |
| `jointActions` | `{ joint: joint id \| null, label?: string, action: string }[]` | yes (may be `[]`) | `label` is required when `joint` is null (e.g. scapulothoracic motion, trunk). |
| `exercises` | exercise-note[] | yes (may be `[]`) | See below. |
| `evidence` | A/B/C | no | Overall strength of the exercise guidance. |
| `contested`, `contestedNote` | boolean, string | no | |
| `claimIds` | claim id[] | no | |
| `mistakes` | string[] | no | Common mistakes. |
| `notes`, `sources`, `chemIds` | | no | |

**part** = `{ latin: string|null, latinStatus, english, thai?: string|null, origin?, insertion?, layer?: layer id, note? }`

**exercise-note** = `{ name: string, exerciseId?: exercise id, angleGrip?: string, why: string, evidence: "A"|"B"|"C", contested?: boolean, sources?: reference id[] }`. `why` is required: every exercise must say *why* it loads the muscle (line of pull, muscle length, joint position).

### `fascia`, `bone`, `joint`, `organ`, `tissue`

`names`, `regions` (region id[], required), `layer`, `layerStatus`, `layerNote?`, `summary`, `notes?`, `sources?`, `chemIds?`. They appear in each listed region's layer list and in the glossary.

### `layer`

`names`, `order` (unique integer, 1 = most superficial), `swatch`, `summary`, `notes?`, `sources?`.

### `region`

`names` (`latin` usually null), `order`, `stack` (layer id[], drawn top = superficial; order may differ from global layer order, e.g. neck organs before deep muscles), `stackNote?`, `hotspots` (`{ view: "front"|"back", x, y, w, h }[]` in the silhouette's `0 0 240 280` viewBox: front figure centred at x = 60, back figure at x = 180).

### `structure-level` and `structure-part`

Level: `names`, `label` (short step label), `order`, `diagram`, `whatItIs`, `whatItDoes`, `growth`, `evidence`, `contested?`, `contestedNote?`, `claimIds?`, `parts?` (structure-part id[]), `sources?`.
Part: `names`, `label`, `parent` (structure-level id; must list this part in its `parts`), `summary`.

### `exercise`

`name`, `nameTh?`, `primary` (required, non-empty) and `secondary?`: each item is a muscle id or `{ "id": "<muscle id>", "part": "free text, e.g. Pars clavicularis" }`. Plus `bias` (string | null), `evidence` (A/B/C | null), `sources?`, `notes?`.

### `claim`

`title`, `claim` (the popular statement), `evidenceSays`, `confidence`, `evidence`, `relatedIds?` (any ids), `sources?`.

### `reference`

`type`, `citation` (author + year + topic; add a journal only when sure, **no invented volumes/pages**), `short?` (inline label; papers derive "Author et al., year" automatically, books/sites should set it), `url?` (plain text, rendered unlinked), `note?`.

## Copy-paste example (new muscle)

Add to the right `muscles-<region>.json` under `entries`:

```json
"musculus-anconeus": {
  "names": {
    "latin": "Musculus anconeus",
    "latinStatus": "confirmed",
    "latinSource": "TA2",
    "english": "Anconeus",
    "thai": null,
    "thaiStatus": "omitted",
    "aliases": ["anconeus"],
    "abbreviations": []
  },
  "region": "arms",
  "layer": "superficial-muscles",
  "layerStatus": "certain",
  "origin": "Lateral epicondyle of humerus",
  "insertion": "Lateral olecranon and posterior proximal ulna",
  "innervation": "radial nerve (C7–C8)",
  "function": "Assists elbow extension and stabilises the elbow",
  "jointActions": [{ "joint": "articulatio-cubiti", "action": "Assists extension" }],
  "exercises": [
    { "name": "Triceps pushdown", "exerciseId": "triceps-pushdown", "why": "Works with triceps whenever the elbow extends", "evidence": "C" }
  ],
  "sources": ["grays-anatomy-42", "kenhub"]
}
```

Then run the validator. The muscle appears automatically in the Reference tab, the arms layer list and search.

## Caching

- `firebase.json` serves `/data/**` with `Cache-Control: no-cache` (revalidated with ETag), so data edits go live on the next hosting deploy without a build bump.
- The page appends `?v=<build>` (taken from its own module URL) to each data fetch, so a build bump also busts any intermediate cache.
- There is no caching service worker in this app; nothing else needs updating.
