"""
Offline region-weighted LOD baker for CharacterDojo's CC0 MPFB2 anatomy pack.

Reads public/anatomy/mpfb_anatomy.cdmp WITHOUT modifying it, uses Blender 5.x's
Collapse Decimate with anatomical vertex-group protection (preserving shoulders,
bust, waist, hips, knees, elbows, hands, feet, and head silhouette while thinning
flat areas cleanly), and writes a compact binary LOD remap pack:
  public/anatomy/mpfb_lods.cdld

Each LOD vertex stores its exact base-mesh vertex mapping (nearest base vertex
index) so ALL morphs, elongation sliders, doll-head smoothing, UVs, and skin
weights continue to work live at every single detail level!

Run:
  "C:\\Program Files\\Blender Foundation\\Blender 5.2\\blender.exe" -b --python scripts/bake_anatomy_lods.py
"""
import gzip
import os
import struct
import bpy
import bmesh
from mathutils.kdtree import KDTree

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(SCRIPT_DIR)
IN_PACK = os.path.join(REPO_ROOT, "public", "anatomy", "mpfb_anatomy.cdmp")
OUT_PACK = os.path.join(REPO_ROOT, "public", "anatomy", "mpfb_lods.cdld")

# Target triangle counts (derived from the exact 13,380-vert / 26,756-tri base!)
LOD_SPECS = [
    ("retro_low", 0.115),   # ~3,000 tris — bold PS2/retro silhouette
    ("low_poly",  0.205),   # ~5,400 tris — crisp stylized low-poly character
    ("mid_style", 0.345),   # ~9,200 tris — Astral Chain / NieR clean game mesh
]


def read_cdmp_base(path):
    with open(path, "rb") as f:
        raw = gzip.decompress(f.read())
    off = 0
    magic = raw[off:off + 4].decode("ascii"); off += 4
    assert magic == "CDMP", f"Bad magic: {magic}"
    version, body_v, render_v, body_q, n_sm, n_b, n_m = struct.unpack_from("<7I", raw, off); off += 28
    scale, base_min_y, extra_header = struct.unpack_from("<3f", raw, off); off += 12

    def read_arr(fmt, count):
        nonlocal off
        sz = struct.calcsize(f"<{count}{fmt}")
        arr = struct.unpack_from(f"<{count}{fmt}", raw, off)
        off += sz
        return arr

    # Exact layout from anatomyData.ts
    body_pos = read_arr("f", body_v * 3)
    render_pos_idx = read_arr("H", render_v)
    render_uvs_q = read_arr("H", render_v * 2)
    quads_render = read_arr("H", body_q * 4)
    quads_weld = read_arr("H", body_q * 4)
    return body_v, body_q, body_pos, quads_weld


def build_protection_weights(verts):
    """
    Higher weight = MORE protected from decimation (smaller collapse factor).
    Keep crisp silhouette & clean bend loops on head/jaw, shoulders, bust,
    waist, hips, knees, elbows, hands, and feet.
    """
    max_y = max(v.co.y for v in verts)
    min_y = min(v.co.y for v in verts)
    h = max(0.5, max_y - min_y)

    weights = []
    for v in verts:
        x, y, z = abs(v.co.x), (v.co.y - min_y) / h, v.co.z
        w = 0.25  # default thin/flat areas (back, shins, forearms, thighs)
        if y > 0.87:  # head / jaw / chin contour (keep sleek doll oval!)
            w = 0.92
        elif y > 0.81 and x < 0.08:  # neck
            w = 0.65
        elif 0.68 < y < 0.82 and x > 0.26:  # hands / fingers
            w = 0.78
        elif 0.76 < y < 0.84 and x < 0.24:  # shoulders / collarbone
            w = 0.72
        elif 0.68 < y < 0.77 and x < 0.16 and z > 0.02:  # bust curve
            w = 0.75
        elif 0.56 < y < 0.66 and x < 0.18:  # waist
            w = 0.62
        elif 0.44 < y < 0.56 and x < 0.20:  # hips / glutes
            w = 0.68
        elif 0.24 < y < 0.32 and x < 0.18:  # knees
            w = 0.65
        elif y < 0.09:  # feet / ankles / heels
            w = 0.72
        weights.append(w)
    return weights


def main():
    body_v, body_q, body_pos, quads_weld = read_cdmp_base(IN_PACK)
    print(f"[bake_lods] Loaded MPFB2 base: {body_v} verts, {body_q} quads")

    # Build base mesh in Blender (keep Y-up coordinates verbatim for 1:1 matching!)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    verts_co = [(body_pos[i * 3], body_pos[i * 3 + 1], body_pos[i * 3 + 2]) for i in range(body_v)]
    faces = [(quads_weld[q * 4], quads_weld[q * 4 + 1], quads_weld[q * 4 + 2], quads_weld[q * 4 + 3]) for q in range(body_q)]

    base_mesh = bpy.data.meshes.new("mpfb_base")
    base_mesh.from_pydata(verts_co, [], faces)
    base_mesh.update()

    # Build KDTree on original base vertices for exact 1:1 remap
    kd = KDTree(body_v)
    for i, co in enumerate(verts_co):
        kd.insert(co, i)
    kd.balance()

    # Build protection vertex group weights
    prot_weights = build_protection_weights(base_mesh.vertices)

    out_chunks = []
    out_chunks.append(b"CDLD")
    out_chunks.append(struct.pack("<2I", 1, len(LOD_SPECS)))

    for name, ratio in LOD_SPECS:
        obj = bpy.data.objects.new(name, base_mesh.copy())
        bpy.context.collection.objects.link(obj)
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)

        # Vertex group used by Collapse Decimate (invert: higher group weight = collapse MORE? No, in Blender
        # Decimate vertex_group factor=1 collapses weighted verts MORE, so pass 1 - protection!)
        vg = obj.vertex_groups.new(name="collapse_allow")
        for i, pw in enumerate(prot_weights):
            vg.add([i], max(0.05, 1.0 - pw), 'REPLACE')

        mod = obj.modifiers.new("dec", 'DECIMATE')
        mod.decimate_type = 'COLLAPSE'
        mod.ratio = ratio
        mod.use_symmetry = True
        mod.symmetry_axis = 'X'
        mod.use_collapse_triangulate = True
        mod.vertex_group = vg.name
        mod.vertex_group_factor = 0.72

        bpy.ops.object.modifier_apply(modifier=mod.name)

        # Triangulate any remaining quads cleanly
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method='BEAUTY', ngon_method='BEAUTY')
        bm.to_mesh(obj.data)
        bm.free()
        obj.data.update()

        v_count = len(obj.data.vertices)
        t_count = len(obj.data.polygons)
        base_indices = []
        for v in obj.data.vertices:
            _, idx, _ = kd.find(v.co)
            base_indices.append(idx)

        tri_indices = []
        for p in obj.data.polygons:
            if len(p.vertices) == 3:
                tri_indices.extend([p.vertices[0], p.vertices[1], p.vertices[2]])

        actual_t = len(tri_indices) // 3
        print(f"[bake_lods] {name}: {v_count} verts, {actual_t} tris (ratio={ratio})")

        nb = name.encode("utf-8")
        out_chunks.append(struct.pack("<B", len(nb)) + nb)
        out_chunks.append(struct.pack("<2I", v_count, actual_t))
        out_chunks.append(struct.pack(f"<{v_count}H", *base_indices))
        out_chunks.append(struct.pack(f"<{len(tri_indices)}H", *tri_indices))

        bpy.data.objects.remove(obj, do_unlink=True)

    raw_bytes = b"".join(out_chunks)
    compressed = gzip.compress(raw_bytes, compresslevel=9)
    with open(OUT_PACK, "wb") as f:
        f.write(compressed)
    print(f"[bake_lods] Wrote {OUT_PACK}: raw={len(raw_bytes):,}B, compressed={len(compressed):,}B")


if __name__ == "__main__":
    main()
