# 3D anatomy models — license and attribution

The files in this folder (`muscles-shell.glb`, `muscles-deep.glb`, `skeleton.glb`) are
**adapted material** licensed under
[Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)](https://creativecommons.org/licenses/by-sa/4.0/).

## Attribution

- **"Z-Anatomy"** – CC BY-SA 4.0 – Z-Anatomy project; repository by Lluís Vinent Juanico,
  with contributor Gauthier Kervyn.
  Source: <https://github.com/LluisV/Z-Anatomy> (branch `PC-Version`, commit
  `6c7f9016bd5899ac8edafd31b9900c151df42ed6`), files
  `Resources/Models/FBX/MuscularSystem100.fbx`, `Resources/Models/FBX/SkeletalSystem100.fbx`
  and `Resources/Translations0.txt` (Latin ↔ English names).
  Upstream licence notes: <https://docs.google.com/document/d/1peWW_7IiVgTTAwcI_auv38YSJ6qGWRuTMxzzhkRpXIk/edit#heading=h.dxist1y53h8t>
- **"BodyParts3D"** – © The Database Center for Life Science (DBCLS) – CC BY 4.0
  (<https://lifesciencedb.jp/bp3d/>), from which the Z-Anatomy meshes are derived.

Source checksums (SHA-256):

```
4c19df534d5d84aabbce08604306aa0485b43e8a2483c72a95b569e1dfea2279  MuscularSystem100.fbx
294a649765cd060a62a4095da52b9c8ef2d97769aa447e196448aa5f7d596dea  SkeletalSystem100.fbx
```

## Changes made for P-Note

Produced by `scripts/anatomy-model-build.py` (Blender) and `scripts/anatomy-model-build.mjs`
(gltf-transform), both in this repository:

- Removed bursae, tendon sheaths, most fasciae, larynx/pharynx/tongue/eye/ear/pelvic-floor
  muscles, bone attachment patches and auditory ossicles.
- Welded, triangulated and decimated meshes (muscles ≈40 %, bones ≈20 % of source triangles; small
  muscles keep up to 1,600 triangles).
- Replaced the source custom normals and sharp edges with angle-weighted smooth normals (edges sharper
  than 75° stay hard).
- Baked a tendon / cartilage / teeth mask into vertex colour; removed source materials.
- Split muscles into superficial and deep layers by ray-cast visibility.
- Renamed nodes to Latin names with `.l` / `.r` side suffix; English names kept in node extras.
- Compressed with EXT_meshopt_compression and attribute quantization.

These adapted models are shared under the same licence, CC BY-SA 4.0. No warranties are given.
They are for education only, not medical advice.

## Other components

- three.js (r187) — MIT — `frontend/vendor/three/r187/LICENSE-three.txt`
- meshoptimizer decoder (bundled in the three.js file) — MIT — © Arseny Kapoulkine
