import bpy
import os
import json
import re
from mathutils import Vector

PARTS_DIR = r"I:\BlenderNext\Library\Parts"
OUT_DIR = r"d:\Work\Projects\Wrench\CharacterDojo\public\assets\parts"

BLEND_FILES = [
    "Heads_Base.blend",
    "Bodies_Torsos.blend",
    "Limbs_Hands_Feet.blend",
    "Hair_Styles.blend",
    "Clothing_Accessories.blend",
]

def classify_slot(name: str, source_file: str) -> str:
    n = name.lower()
    if n.startswith("head"):
        return "head"
    if n.startswith("neck"):
        return "neck"
    if n.startswith("torso") or n.startswith("vest"):
        return "torso"
    if n.startswith("abdomen") or n.startswith("pelvis") or n.startswith("skirt"):
        return "pelvis"
    if n.startswith("upperarm"):
        return "upperArm"
    if n.startswith("forearm") or n.startswith("lowerarm"):
        return "lowerArm"
    if n.startswith("hand"):
        return "hand"
    if n.startswith("upperleg") or n.startswith("leg"):
        return "upperLeg"
    if n.startswith("lowerleg"):
        return "lowerLeg"
    if n.startswith("foot"):
        return "foot"
    if n.startswith("hair") or n.startswith("hat"):
        return "hair"
    if "hair" in source_file.lower():
        return "hair"
    return "accessory"

def sanitize_filename(name: str) -> str:
    return re.sub(r"[^a-zA-Z0-9_\-]", "_", name)

def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    manifest = {"slots": {}, "totalParts": 0}

    for fname in BLEND_FILES:
        fpath = os.path.join(PARTS_DIR, fname)
        if not os.path.exists(fpath):
            print(f"[SKIP] Missing {fpath}")
            continue

        bpy.ops.wm.open_mainfile(filepath=fpath)
        mesh_objs = [o for o in bpy.data.objects if o.type == "MESH"]
        print(f"[OPEN] {fname}: {len(mesh_objs)} meshes")

        for obj in mesh_objs:
            if obj.name not in bpy.context.view_layer.objects:
                continue
            slot = classify_slot(obj.name, fname)
            slot_dir = os.path.join(OUT_DIR, slot)
            os.makedirs(slot_dir, exist_ok=True)

            safe_name = sanitize_filename(obj.name)
            out_glb = os.path.join(slot_dir, f"{safe_name}.glb")

            # Save original transform and center at origin for clean bone attachment
            orig_loc = obj.location.copy()
            obj.location = (0.0, 0.0, 0.0)

            # Compute bounding box in local space
            bpy.context.view_layer.update()
            verts = [v.co for v in obj.data.vertices]
            if not verts:
                obj.location = orig_loc
                continue

            min_v = Vector((min(v.x for v in verts), min(v.y for v in verts), min(v.z for v in verts)))
            max_v = Vector((max(v.x for v in verts), max(v.y for v in verts), max(v.z for v in verts)))
            size = max_v - min_v

            # Export in an isolated temporary scene so ONLY this single mesh is ever in the GLB
            tmp_scene = bpy.data.scenes.new("ExportTmp")
            tmp_scene.collection.objects.link(obj)
            prev_scene = bpy.context.window.scene
            bpy.context.window.scene = tmp_scene
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj

            # Export single part GLB
            bpy.ops.export_scene.gltf(
                filepath=out_glb,
                use_selection=True,
                export_format="GLB",
                export_yup=True,
                export_apply=True,
                export_materials="NONE",
                export_normals=True,
            )

            bpy.context.window.scene = prev_scene
            bpy.data.scenes.remove(tmp_scene)
            obj.location = orig_loc

            entry = {
                "id": f"{slot}/{safe_name}",
                "name": obj.name,
                "slot": slot,
                "file": f"/assets/parts/{slot}/{safe_name}.glb",
                "source": fname,
                "verts": len(obj.data.vertices),
                "faces": len(obj.data.polygons),
                # Converted to Y-up (Three.js: x=x, y=z, z=-y)
                "bounds": {
                    "size": [round(size.x, 4), round(size.z, 4), round(size.y, 4)],
                    "center": [
                        round((min_v.x + max_v.x) * 0.5, 4),
                        round((min_v.z + max_v.z) * 0.5, 4),
                        round(-(min_v.y + max_v.y) * 0.5, 4),
                    ],
                },
            }
            manifest["slots"].setdefault(slot, []).append(entry)
            manifest["totalParts"] += 1

    manifest_path = os.path.join(OUT_DIR, "manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)

    print(f"[DONE] Exported {manifest['totalParts']} parts to {OUT_DIR}")

if __name__ == "__main__":
    main()
