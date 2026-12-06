import bpy
import os
import json
import math
from mathutils import Vector

MANIFEST_PATH = r"d:\Work\Projects\Wrench\CharacterDojo\public\assets\parts\manifest.json"
PUBLIC_DIR = r"d:\Work\Projects\Wrench\CharacterDojo\public"
THUMB_DIR = os.path.join(PUBLIC_DIR, "assets", "thumbnails")

TAG_RULES = [
    ("01", ["starter", "clean", "base"]),
    ("02", ["stylized", "medium"]),
    ("03", ["sharp", "angular"]),
    ("04", ["armored", "heavy"]),
    ("05", ["bulky", "titan"]),
    ("06", ["sleek", "noir"]),
    ("hat", ["hat", "headgear", "mage"]),
    ("skirt", ["skirt", "cloth", "robe"]),
    ("vest", ["vest", "armor", "torso"]),
    ("gem", ["gem", "arcane", "accessory"]),
    ("collar", ["collar", "neck", "trim"]),
    ("hair", ["hair", "silhouette"]),
]

def infer_tags(name: str, slot: str) -> list[str]:
    tags = [slot]
    low = name.lower()
    for key, extra in TAG_RULES:
        if key in low:
            for t in extra:
                if t not in tags:
                    tags.append(t)
    if len(tags) == 1:
        tags.append("standard")
    return tags

def setup_render_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.display.shading.light = 'STUDIO'
    scene.display.shading.color_type = 'SINGLE'
    scene.display.shading.single_color = (0.72, 0.76, 0.84)
    scene.render.resolution_x = 160
    scene.render.resolution_y = 160
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'PNG'

    cam_data = bpy.data.cameras.new("ThumbCam")
    cam_obj = bpy.data.objects.new("ThumbCam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    return scene, cam_obj

def frame_and_render(scene, cam_obj, glb_path: str, out_png: str):
    bpy.ops.import_scene.gltf(filepath=glb_path)
    meshes = [o for o in bpy.context.selected_objects if o.type == 'MESH']
    if not meshes:
        return

    # Compute combined world bounding box
    coords = []
    for m in meshes:
        for v in m.data.vertices:
            coords.append(m.matrix_world @ v.co)

    if not coords:
        for o in meshes:
            bpy.data.objects.remove(o, do_unlink=True)
        return

    min_v = Vector((min(c.x for c in coords), min(c.y for c in coords), min(c.z for c in coords)))
    max_v = Vector((max(c.x for c in coords), max(c.y for c in coords), max(c.z for c in coords)))
    center = (min_v + max_v) * 0.5
    radius = max((max_v - min_v).length * 0.5, 0.08)

    # Position camera at 3/4 isometric-front angle
    dir_vec = Vector((0.45, -1.0, 0.35)).normalized()
    dist = radius * 2.75
    cam_obj.location = center + dir_vec * dist
    cam_obj.rotation_euler = (center - cam_obj.location).to_track_quat('-Z', 'Y').to_euler()

    scene.render.filepath = out_png
    bpy.ops.render.render(write_still=True)

    for o in list(bpy.data.objects):
        if o != cam_obj:
            bpy.data.objects.remove(o, do_unlink=True)

def main():
    with open(MANIFEST_PATH, "r", encoding="utf-8") as f:
        manifest = json.load(f)

    scene, cam_obj = setup_render_scene()
    count = 0

    for slot, items in manifest["slots"].items():
        slot_thumb_dir = os.path.join(THUMB_DIR, slot)
        os.makedirs(slot_thumb_dir, exist_ok=True)

        for item in items:
            rel_glb = item["file"].lstrip("/").replace("/", os.sep)
            glb_path = os.path.join(PUBLIC_DIR, rel_glb)
            safe_file = os.path.splitext(os.path.basename(glb_path))[0] + ".png"
            out_png = os.path.join(slot_thumb_dir, safe_file)

            if os.path.exists(glb_path):
                frame_and_render(scene, cam_obj, glb_path, out_png)
                count += 1

            item["displayName"] = item.get("displayName", item["name"].replace("_", " "))
            item["thumbnail"] = f"/assets/thumbnails/{slot}/{safe_file}"
            item["tags"] = item.get("tags") or infer_tags(item["name"], slot)
            item["defaultTransform"] = item.get("defaultTransform") or {
                "position": [0, 0, 0],
                "rotation": [0, 0, 0],
                "scale": [1, 1, 1],
            }

    with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)

    print(f"[DONE] Rendered {count} thumbnails and enriched manifest.json")

if __name__ == "__main__":
    main()
