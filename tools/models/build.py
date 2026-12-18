# 使い方: blender -b --python build.py -- <config.json> <out.glb> <preview.png>
import bpy, sys, json, math
from bl_ext.blender_org.mpfb.services.humanservice import HumanService
args = sys.argv[sys.argv.index("--")+1:]
cfg = json.load(open(args[0])); out_glb, out_png = args[1], args[2]
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
info = HumanService._create_default_human_info_dict()
info.update(cfg["info"]); info.setdefault("alternative_materials", {})
settings = HumanService.get_default_deserialization_settings()
settings.update(cfg.get("settings", {}))
basemesh = HumanService.deserialize_from_dict(info, settings)
objs = [o for o in bpy.data.objects]
rig0 = next(o for o in objs if o.type == 'ARMATURE')
_ev = basemesh.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); print("HEIGHT_M", round(max((basemesh.matrix_world @ v.co).z for v in _ev.vertices), 3))
# ---- 衣装の塗り分け（部位ごとにマテリアルを分ける）----
reg = cfg.get("regions")
if reg:
    body = basemesh
    names = {g.index: g.name for g in body.vertex_groups}
    bone_of = {}
    for v in body.data.vertices:
        best, bw = None, 0
        for g in v.groups:
            n = names[g.group]
            if g.weight > bw and n in rig0.data.bones: best, bw = n, g.weight
        bone_of[v.index] = best
    mats = {}
    for rname in reg:
        m = bpy.data.materials.new(rname); m.use_nodes = True
        bsdf = m.node_tree.nodes.get("Principled BSDF"); bsdf.inputs["Base Color"].default_value = (*cfg["colors"][rname], 1); bsdf.inputs["Roughness"].default_value = 0.45
        body.data.materials.append(m); mats[rname] = len(body.data.materials) - 1
    neck_z = (rig0.matrix_world @ rig0.data.bones["neck_01"].head_local).z
    pelv_z = (rig0.matrix_world @ rig0.data.bones["pelvis"].head_local).z
    neck_line = neck_z + cfg.get("neck_offset", 0.0)
    waist_line = pelv_z + cfg["waist_offset"] if "waist_offset" in cfg else None
    from collections import Counter
    cnt = Counter()
    for poly in body.data.polygons:
        c = Counter(bone_of[i] for i in poly.vertices); b = c.most_common(1)[0][0] or ""
        z = (body.matrix_world @ poly.center).z
        if b.startswith(("spine_03", "clavicle", "neck_01")):
            b = "spine_03" if z < neck_line else "neck_01"
        if waist_line is not None and b.startswith(("pelvis", "spine_01", "thigh")) and abs((body.matrix_world @ poly.center).x) < 0.25:
            b = cfg["waist_above"] if z > waist_line else cfg["waist_below"]
        for rname, prefixes in reg.items():
            if any(b.startswith(pf) for pf in prefixes):
                poly.material_index = mats[rname]; cnt[rname] += 1; break
        else: cnt["_skin:" + b] += 1
    print("REGIONS", dict(cnt))
# ---- テクスチャを小さくする ----
mx = cfg.get("tex_max", 1024)
for img in bpy.data.images:
    if img.size[0] > mx: img.scale(mx, int(img.size[1] * mx / img.size[0]))
print("OBJS", [(o.name, o.type) for o in objs])
rig = next(o for o in objs if o.type == 'ARMATURE')
print("HEIGHT", round(max(o.dimensions.z for o in objs if o.type=='MESH'),3))
tot = 0
dg = bpy.context.evaluated_depsgraph_get()
for o in objs:
    if o.type == 'MESH' and not o.hide_render:
        n = len(o.evaluated_get(dg).to_mesh().polygons); tot += n; print("MESH", o.name, n, [m.name for m in o.data.materials])
print("POLYS", tot)
# preview
sc = bpy.context.scene
sc.render.engine = 'BLENDER_EEVEE'
sc.render.resolution_x, sc.render.resolution_y = 900, 900
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); sc.collection.objects.link(cam); sc.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = 2.0
light = bpy.data.objects.new("sun", bpy.data.lights.new("sun", 'SUN')); light.data.energy = 3.5; sc.collection.objects.link(light); light.rotation_euler = (math.radians(50), 0, math.radians(30))
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[1].default_value = 0.9
for i, ang in enumerate(cfg.get("views", [0, 90])):
    a = math.radians(ang); cam.location = (3*math.sin(a), -3*math.cos(a), 0.9); cam.rotation_euler = (math.radians(90), 0, a)
    sc.render.filepath = out_png.replace(".png", f"_{ang}.png"); bpy.ops.render.render(write_still=True)
bpy.ops.object.select_all(action='DESELECT')
bpy.ops.export_scene.gltf(filepath=out_glb, export_format='GLB', export_apply=True, export_animations=False, export_image_format='WEBP', export_morph=False)
print("DONE")
