# Chem & physiology learning index (`frontend/data/chem/`)

Read-only academic reference for `chem.html`. **Edit JSON only** to add content.

## Layout
- `manifest.json` — list of entry ids + pointer to edges
- `entries/<id>.json` — one entry per file (`id` = filename)
- `edges/edges.json` — relationship source of truth
- `categories.json` — UI labels for categories A–F
- `schema.example.json` — empty template

## HOW-TO-ADD
1. Copy `schema.example.json` → `entries/<new-id>.json`
2. Fill required fields: `id`, `schemaVersion`, `category`, `names.en`, `identifiers`, `evidence`, `verified`
3. Official ids (PubChem/UniProt/HGNC/CAS/ChEBI): leave `null` unless verified
4. No numeric lab ranges; no dosing / cycling / sourcing
5. Anatomy links: only Latin/TA2 ids that exist under `frontend/data/anatomy/` (currently e.g. `glandula-thyroidea`, `hepar`, `gaster`, `visceral-adipose-tissue`). Otherwise `anatomyId: null` + note
6. Add `id` to `manifest.json` → `entries[]`
7. Add relationships to `edges/edges.json`

Do not invent identifiers, Thai names, PMIDs, DOIs, or URLs.
