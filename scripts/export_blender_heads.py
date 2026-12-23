"""
Exports CC0 1.0 Blender Human Base Meshes v1.4.1 head pair:
  - "Head - Generic Topology" (318 verts, 316 quads)
  - "Head - Planar"           (318 verts, 316 quads)
into CharacterDojo/public/anatomy/blender_heads.json (Three.js Y-up, +Z forward!).
Also extracts CC0 VRoid beta bob hair (Hair001.baked) from Darkness_Shibu.vrm
as a standalone normalized GLB: CharacterDojo/public/anatomy/darkness_shibu_hair.glb.
"""
import json
import os
import bpy
from mathutils import Vector

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(SCRIPT_DIR)
SUITE_ROOT = os.path.dirname(REPO_ROOT)

BLEND_PATH = os.path.join(
    SUITE_ROOT, "DojoReferences", "meshes", "blender_human_base_meshes",
    "human-base-meshes-bundle-v1.4.1", "human_base_meshes_bundle.blend"
)
VRM_SHIBU = os.path.join(
    SUITE_ROOT, "DojoReferences", "vrm-samples", "vroid", "beta", "Darkness_Shibu.vrm"
)
OUT_DIR = os.path.join(REPO_ROOT, "public", "anatomy")
os.makedirs(OUT_DIR, exist_ok=True)


def blender_to_three(co):
    # Blender: Z-up, -Y forward -> Three.js: Y-up, +Z forward
    return [round(float(co.x), 6), round(float(co.z), 6), round(float(-co.y), 6)]


def export_blender_heads():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    with bpy.data.libraries.load(BLEND_PATH, link=False) as (data_from, data_to):
        data_to.objects = ["Head - Generic Topology", "Head - Planar"]

    objs = {o.name: o for o in data_to.objects if o is not None}
    gen = objs["Head - Generic Topology"]
    pln = objs["Head - Planar"]

    gm = gen.data
    pm = pln.data
    g_verts = [blender_to_three(v.co) for v in gm.vertices]
    p_verts = [blender_to_three(v.co) for v in pm.vertices]
    g_quads = [list(poly.vertices) for poly in gm.polygons]
    p_quads = [list(poly.vertices) for poly in pm.polygons]

    exact_match = (len(g_verts) == len(p_verts)) and (g_quads == p_quads)
    print(f"[heads] generic: v={len(g_verts)} f={len(g_quads)} | planar: v={len(p_verts)} f={len(p_quads)} | exact_topo_match={exact_match}")

    # Compute center & bounds in Three.js Y-up space
    xs = [v[0] for v in g_verts]; ys = [v[1] for v in g_verts]; zs = [v[2] for v in g_verts]
    print(f"[heads] Three.js bounds: X=[{min(xs):.4f},{max(xs):.4f}] Y=[{min(ys):.4f},{max(ys):.4f}] Z=[{min(zs):.4f},{max(zs):.4f}]")

    # Measure avg difference if exact_match
    if exact_match:
        diffs = [sum((g_verts[i][k] - p_verts[i][k])**2 for k in range(3))**0.5 for i in range(len(g_verts))]
        print(f"[heads] Avg vertex delta (generic vs planar): {sum(diffs)/len(diffs):.5f}m, max={max(diffs):.5f}m")

    # Center horizontally X=0 and shift so head center is near origin
    mid_y = (min(ys) + max(ys)) * 0.5
    mid_z = (min(zs) + max(zs)) * 0.5
    norm_g = [[round(v[0], 6), round(v[1] - mid_y, 6), round(v[2] - mid_z, 6)] for v in g_verts]
    norm_p = [[round(v[0], 6), round(v[1] - mid_y, 6), round(v[2] - mid_z, 6)] for v in p_verts]

    # Collect vertex loop diagnostics (max/min Y & Z per region for clean parametric weights!)
    out = {
        "license": "CC0-1.0",
        "source": "Blender Studio Human Base Meshes v1.4.1 (Head - Generic Topology & Head - Planar)",
        "vertCount": len(norm_g),
        "quadCount": len(g_quads),
        "exactTopoMatch": exact_match,
        "genericPositions": [c for v in norm_g for c in v],
        "planarPositions": [c for v in norm_p for c in v],
        "quads": [i for q in g_quads for i in q],
        "planarQuads": [i for q in p_quads for i in q] if not exact_match else [],
        "rawHeight": round(max(ys) - min(ys), 6),
        "rawWidth": round(max(xs) - min(xs), 6),
        "rawDepth": round(max(zs) - min(zs), 6),
    }

    out_path = os.path.join(OUT_DIR, "blender_heads.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(out, f)
    print(f"[heads] Wrote {out_path} ({os.path.getsize(out_path):,} bytes)")


def export_shibu_hair():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=VRM_SHIBU)

    hair_obj = None
    face_obj = None
    for o in bpy.data.objects:
        if o.type == 'MESH':
            if 'hair' in o.name.lower():
                hair_obj = o
            elif 'face' in o.name.lower():
                face_obj = o
    if not hair_obj:
        print("[hair] ERROR: Hair mesh not found in Darkness_Shibu.vrm")
        return

    # Measure face bounds in Blender world space so we normalize hair cleanly around head center!
    bpy.context.view_layer.update()
    f_mn = Vector((1e9,1e9,1e9)); f_mx = Vector((-1e9,-1e9,-1e9))
    for c in face_obj.bound_box:
        wc = face_obj.matrix_world @ Vector(c)
        f_mn.x = min(f_mn.x, wc.x); f_mn.y = min(f_mn.y, wc.y); f_mn.z = min(f_mn.z, wc.z)
        f_mx.x = max(f_mx.x, wc.x); f_mx.y = max(f_mx.y, wc.y); f_mx.z = max(f_mx.z, wc.z)
    face_center = (f_mn + f_mx) * 0.5
    face_size = f_mx - f_mn
    print(f"[hair] Darkness_Shibu face bounds: size=({face_size.x:.3f},{face_size.y:.3f},{face_size.z:.3f}) center=({face_center.x:.3f},{face_center.y:.3f},{face_center.z:.3f})")

    # Duplicate hair mesh cleanly with NO armature/modifiers, bake world transform, center on face_center,
    # and scale so face height == 1.0 (easy universal runtime fit to ANY head!).
    bpy.ops.object.select_all(action='DESELECT')
    hair_obj.select_set(True)
    bpy.context.view_layer.objects.active = hair_obj
    bpy.ops.object.duplicate()
    dup = bpy.context.active_object
    dup.parent = None
    dup.matrix_world = hair_obj.matrix_world.copy()
    for mod in list(dup.modifiers):
        if mod.type == 'ARMATURE':
            dup.modifiers.remove(mod)

    scale = 1.0 / max(0.05, face_size.z)
    for v in dup.data.vertices:
        wc = dup.matrix_world @ v.co
        # Shift relative to face center, scale to face height = 1.0
        # NOTE: VRoid faces +Y in Blender, so rotate 180 deg around Z to face -Y (matching glTF +Z export)!
        rx = -(wc.x - face_center.x) * scale
        ry = -(wc.y - face_center.y) * scale
        rz = (wc.z - face_center.z) * scale
        v.co = Vector((rx, ry, rz))
    dup.matrix_world.identity()
    dup.data.update()

    # Keep only dup and export clean GLB!
    bpy.ops.object.select_all(action='DESELECT')
    dup.select_set(True)
    out_glb = os.path.join(OUT_DIR, "darkness_shibu_hair.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        use_selection=True,
        export_format='GLB',
        export_yup=True,
        export_materials='EXPORT',
        export_texcoords=True,
        export_normals=True,
        export_skins=False,
        export_morph=False,
    )
    print(f"[hair] Wrote {out_glb} ({os.path.getsize(out_glb):,} bytes)")


if __name__ == "__main__":
    export_blender_heads()
    export_shibu_hair()
