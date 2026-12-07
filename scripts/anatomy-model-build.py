"""
Blender stage of the anatomy.html 3D model build (see scripts/anatomy-model-build.mjs).

  blender -b --python-exit-code 1 --python scripts/anatomy-model-build.py -- <src-dir> <out-dir>

<src-dir> holds the Z-Anatomy FBX exports (CC BY-SA 4.0, github.com/LluisV/Z-Anatomy,
branch PC-Version, Resources/Models/FBX): MuscularSystem100.fbx, SkeletalSystem100.fbx and
Resources/Translations0.txt. Raw sources stay outside the repo.

Output in <out-dir>: muscles-shell.raw.glb (muscles visible from outside), muscles-deep.raw.glb,
skeleton.raw.glb and build-meta.json. Each muscle stays its own node named with its Latin
term (".l"/".r" side suffix); COLOR_0.r is the tendon/aponeurosis weight (bones: cartilage),
COLOR_0.g marks teeth. Node extras carry the English name and the FBX group path.
"""
import bpy, bmesh, sys, os, json, math
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = argv[0], argv[1]
os.makedirs(OUT, exist_ok=True)

MUSCLE_RATIO = 0.4
MUSCLE_MIN_TRIS = 200
MUSCLE_MAX_TRIS = 9000
# Small muscles (hand, foot, thin sheets) keep every triangle up to this many, and never drop below it.
MUSCLE_KEEP_TRIS = 1600
BONE_RATIO = 0.2
BONE_MIN_TRIS = 60
BONE_MAX_TRIS = 6000
RAY_SPACING = 0.005
WELD_DIST = 2e-5  # metres
# Edges whose faces meet at more than this stay hard (thin-sheet rims, tips); everything else shades smooth.
SMOOTH_ANGLE = math.radians(75)

SKIP_GROUPS = (
    'Synovial bursae.g', 'Bursae of upper limb.g', 'Bursae of lower limb.g', 'Bursae of head.g', 'Cervical bursae.g',
    'Tendon sheaths.g', 'Tendon sheaths of upper limb.g', 'Tendon sheaths of lower limb.g',
    'Laryngeal muscles.g', 'Pharyngeal muscles.g', 'Muscles of tongue.g', 'Muscles of soft palate.g',
    'Extra-ocular muscles.g', 'Muscles of auditory ossicles.g', 'Intrinsic auricular muscles.g',
    'Pelvic diaphragm.g', 'Perineal muscles.g',
)
KEEP_FASCIAE = {'Posterior layer of thoracolumbar fascia', 'Palmar aponeurosis'}
SKIP_NAMES = {'Innermost intercostal muscles', 'Transversus thoracis muscle', 'Lateral patellar retinaculum',
              'Medial patellar retinaculum', 'Stylopharyngeus muscle'}
TENDON_WORDS = ('tendon', 'aponeurosis', 'tract', 'linea alba', 'ligament', 'retinaculum', 'fascia', 'tendinous')
SKIP_BONE_GROUPS = ('Auditory ossicles.g', 'Cartilages of ear.g')


def load_translations(path):
    out = {}
    with open(path, encoding='latin-1') as f:
        next(f)
        for line in f:
            cols = line.rstrip('\n').split(';')
            if len(cols) >= 2 and cols[0] and cols[1]:
                out.setdefault(cols[0].strip().lower(), cols[1].strip())
    return out


def split_side(name):
    base, side = name, ''
    for suf in ('.l', '.r'):
        if name.endswith(suf):
            base, side = name[:-2], suf[1]
    return base.strip('() '), side


def group_path(o):
    out, p = [], o.parent
    while p is not None:
        out.append(p.name)
        p = p.parent
    return out


def import_fbx(path, tag):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=path)
    objs = [o for o in bpy.data.objects if o not in before]
    for o in objs:
        o['src'] = tag
    return objs


def bake_mesh(o, weight_fn, ratio, min_tris, max_tris, keep_tris=0):
    """World-space, welded, decimated copy of `o` with COLOR_0 = weight_fn(material names per face) and
    angle-weighted smooth normals (hard only above SMOOTH_ANGLE)."""
    me = o.data.copy()
    # FBX custom split normals and smoothing-group sharp edges get smeared by decimation and split vertices
    # into faceted seams; normals are rebuilt from the final geometry instead.
    for name in ('custom_normal', 'sharp_edge', 'sharp_face'):
        a = me.attributes.get(name)
        if a is not None:
            me.attributes.remove(a)
    me.transform(o.matrix_world)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=WELD_DIST)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    mats = [m.name if m else '' for m in me.materials]
    nv = len(bm.verts)
    acc = np.zeros((nv, 3))
    cnt = np.zeros(nv)
    bm.verts.index_update()
    for f in bm.faces:
        w = weight_fn(mats[f.material_index] if f.material_index < len(mats) else '')
        for v in f.verts:
            acc[v.index] += w
            cnt[v.index] += 1
    acc /= np.maximum(cnt, 1)[:, None]
    bm.to_mesh(me)
    bm.free()
    me.materials.clear()
    attr = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    rgba = np.ones((nv, 4), dtype=np.float32)
    rgba[:, :3] = acc
    attr.data.foreach_set('color', rgba.ravel())
    me.color_attributes.active_color = attr
    tris = len(me.polygons)
    target = tris if tris <= keep_tris else min(max_tris, max(min_tris, keep_tris, int(tris * ratio)))
    out = bpy.data.objects.new(o.name + '__baked', me)
    bpy.context.scene.collection.objects.link(out)
    if target < tris:
        mod = out.modifiers.new('dec', 'DECIMATE')
        mod.decimate_type = 'COLLAPSE'
        mod.ratio = target / tris
        mod.use_collapse_triangulate = True
        dg = bpy.context.evaluated_depsgraph_get()
        ev = out.evaluated_get(dg)
        new_me = bpy.data.meshes.new_from_object(ev)
        out.modifiers.clear()
        out.data = new_me
    for name in ('custom_normal', 'sharp_edge', 'sharp_face'):
        a = out.data.attributes.get(name)
        if a is not None:
            out.data.attributes.remove(a)
    out.data.shade_smooth()
    out.data.set_sharp_from_angle(angle=SMOOTH_ANGLE)
    return out


def mesh_arrays(o):
    me = o.data
    v = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', v)
    loops = np.empty(len(me.polygons) * 3, dtype=np.int64)
    me.polygons.foreach_get('vertices', loops)
    return v.reshape(-1, 3), loops.reshape(-1, 3)


def tri_areas(v, f):
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    return 0.5 * np.linalg.norm(np.cross(b - a, c - a), axis=1)


def main():
    tr = load_translations(os.path.join(SRC, 'Translations0.txt'))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mus_src = import_fbx(os.path.join(SRC, 'MuscularSystem100.fbx'), 'm')
    bone_src = import_fbx(os.path.join(SRC, 'SkeletalSystem100.fbx'), 's')

    def is_tendon_name(base):
        low = base.lower()
        return any(w in low for w in TENDON_WORDS)

    baked = []  # (obj, info)
    for o in mus_src:
        if o.type != 'MESH' or 'Cross Section' in o.name:
            continue
        path = group_path(o)
        base, side = split_side(o.name)
        if any(g in SKIP_GROUPS for g in path) or base in SKIP_NAMES:
            continue
        if 'Fasciae.g' in path and base not in KEEP_FASCIAE:
            continue
        whole_tendon = is_tendon_name(base)
        fn = (lambda m: (1.0, 0.0, 0.0)) if whole_tendon else (lambda m: (1.0 if m.startswith('Tendon') else 0.0, 0.0, 0.0))
        b = bake_mesh(o, fn, MUSCLE_RATIO, MUSCLE_MIN_TRIS, MUSCLE_MAX_TRIS, MUSCLE_KEEP_TRIS)
        baked.append((b, {'kind': 'muscle', 'en': base, 'side': side, 'grp': [g[:-2] if g.endswith('.g') else g for g in path]}))

    for o in bone_src:
        if o.type != 'MESH' or 'Cross Section' in o.name:
            continue
        mats = [m.name for m in o.data.materials if m]
        if not mats or any(m.startswith(('Origin', 'End')) for m in mats):
            continue
        if not any(m.startswith(('Bone', 'Cartilage', 'Teeth')) for m in mats):
            continue
        if len(o.data.polygons) < 40:
            continue
        path = group_path(o)
        if any(g in SKIP_BONE_GROUPS for g in path):
            continue
        base, side = split_side(o.name)
        fn = lambda m: (1.0 if m.startswith('Cartilage') else 0.0, 1.0 if m.startswith('Teeth') else 0.0, 0.0)
        b = bake_mesh(o, fn, BONE_RATIO, BONE_MIN_TRIS, BONE_MAX_TRIS)
        baked.append((b, {'kind': 'bone', 'en': base, 'side': side, 'grp': [g[:-2] if g.endswith('.g') else g for g in path]}))

    for o in list(bpy.data.objects):
        if '__baked' not in o.name:
            bpy.data.objects.remove(o, do_unlink=True)

    # Visibility from outside: orthographic ray grids from 26 directions against muscles + bones.
    allv, allf, owner = [], [], []
    off = 0
    for i, (o, info) in enumerate(baked):
        v, f = mesh_arrays(o)
        info['tris'] = int(len(f))
        info['area'] = float(tri_areas(v, f).sum())
        allv.append(v)
        allf.append(f + off)
        owner.append(np.full(len(f), i))
        off += len(v)
    V = np.concatenate(allv)
    F = np.concatenate(allf)
    OWN = np.concatenate(owner)
    AREA = tri_areas(V, F)
    bvh = BVHTree.FromPolygons([Vector(p) for p in V], [tuple(t) for t in F], all_triangles=True)
    lo, hi = V.min(0), V.max(0)
    center = (lo + hi) / 2
    R = float(np.linalg.norm(hi - lo))
    seen = np.zeros(len(F), dtype=bool)
    dirs = []
    for x in (-1, 0, 1):
        for y in (-1, 0, 1):
            for z in (-1, 0, 1):
                if x or y or z:
                    dirs.append(np.array([x, y, z], float) / math.sqrt(x * x + y * y + z * z))
    corners = np.array([[a, b, c] for a in (lo[0], hi[0]) for b in (lo[1], hi[1]) for c in (lo[2], hi[2])])
    nrays = 0
    for d in dirs:
        up = np.array([0, 0, 1.0]) if abs(d[2]) < 0.9 else np.array([1.0, 0, 0])
        u = np.cross(d, up); u /= np.linalg.norm(u)
        w = np.cross(d, u)
        pu = (corners - center) @ u
        pw = (corners - center) @ w
        dv = Vector(d)
        for a in np.arange(pu.min(), pu.max(), RAY_SPACING):
            for b in np.arange(pw.min(), pw.max(), RAY_SPACING):
                origin = center + u * a + w * b - d * R
                hit = bvh.ray_cast(Vector(origin), dv, 2 * R)
                nrays += 1
                if hit[2] is not None:
                    seen[hit[2]] = True
    vis_area = np.bincount(OWN, weights=AREA * seen, minlength=len(baked))
    for i, (o, info) in enumerate(baked):
        info['visArea'] = float(vis_area[i])
        info['visFrac'] = float(vis_area[i] / max(info['area'], 1e-9))

    # Left/right pairs share one layer.
    pair = {}
    for o, info in baked:
        if info['kind'] == 'muscle':
            pair.setdefault(info['en'], []).append(info)
    for infos in pair.values():
        va = max(i['visArea'] for i in infos)
        vf = max(i['visFrac'] for i in infos)
        shell = (va >= 2e-4 and vf >= 0.04) or va >= 1e-3
        for i in infos:
            i['layer'] = 'shell' if shell else 'deep'

    # Latin node names (unique), extras.
    used = set()
    for o, info in baked:
        latin = tr.get(info['en'].lower()) or info['en']
        info['la'] = latin
        name = latin + ('.' + info['side'] if info['side'] else '')
        k = 2
        while name in used:
            name = f"{latin} ({k})" + ('.' + info['side'] if info['side'] else '')
            k += 1
        used.add(name)
        info['node'] = name
        o.name = name
        o.data.name = name
        o['en'] = info['en']
        o['grp'] = info['grp']

    def export(file, pick):
        bpy.ops.object.select_all(action='DESELECT')
        n = 0
        for o, info in baked:
            if pick(info):
                o.select_set(True)
                n += 1
        bpy.ops.export_scene.gltf(
            filepath=os.path.join(OUT, file), export_format='GLB', use_selection=True,
            export_yup=True, export_normals=True, export_texcoords=False, export_materials='NONE',
            export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_extras=True,
            export_animations=False, export_skins=False, export_morph=False, export_apply=False,
        )
        return n

    counts = {
        'muscles-shell.raw.glb': export('muscles-shell.raw.glb', lambda i: i['kind'] == 'muscle' and i['layer'] == 'shell'),
        'muscles-deep.raw.glb': export('muscles-deep.raw.glb', lambda i: i['kind'] == 'muscle' and i['layer'] == 'deep'),
        'skeleton.raw.glb': export('skeleton.raw.glb', lambda i: i['kind'] == 'bone'),
    }
    meta = {
        'rays': nrays,
        'files': counts,
        'nodes': [{k: info[k] for k in ('node', 'la', 'en', 'side', 'kind', 'grp', 'tris', 'area', 'visArea', 'visFrac', 'layer') if k in info}
                  for _, info in baked],
    }
    with open(os.path.join(OUT, 'build-meta.json'), 'w') as f:
        json.dump(meta, f, indent=1, ensure_ascii=False)
    tot = {}
    for _, info in baked:
        key = info['kind'] + ':' + info.get('layer', '-')
        tot[key] = tot.get(key, 0) + info['tris']
    print('BUILD', json.dumps({'rays': nrays, 'files': counts, 'tris': tot}))


main()
