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
_ev = basemesh.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); TOPZ = max((basemesh.matrix_world @ v.co).z for v in _ev.vertices); print("HEIGHT_M", round(TOPZ, 3))
# ---- 表情（まばたき・口）をシェイプキーとして残す ----
# 体の形の target は基本形に焼き込み、表情の target だけを新しいシェイプキーとして読み込む。
# 体の下の隠す頂点（MASK）は、シェイプキーを保ったまま編集モードで消す。
EXPR = cfg.get("expressions")
if EXPR:
    import os
    from bl_ext.blender_org.mpfb.services.targetservice import TargetService
    body = basemesh
    bpy.context.view_layer.objects.active = body
    for o in bpy.context.selected_objects: o.select_set(False)
    body.select_set(True)
    if body.data.shape_keys: bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
    body.shape_key_add(name="Basis", from_mix=False)
    tdir = os.path.join(os.path.dirname(TargetService.target_full_path("l-eye-scale-incr")), "..", "expression", "units", cfg.get("expr_race", "asian"))
    for key, fname in EXPR.items():
        TargetService.load_target(body, os.path.join(tdir, fname + ".target.gz"), weight=0.0, name=key)
    # MASK の頂点グループを消す
    import bmesh
    for md in list(body.modifiers):
        if md.type == 'MASK' and md.vertex_group in body.vertex_groups:
            gi = body.vertex_groups[md.vertex_group].index
            bm = bmesh.new(); bm.from_mesh(body.data)
            dl = bm.verts.layers.deform.active
            kill = [v for v in bm.verts if dl and ((gi in v[dl]) == bool(md.invert_vertex_group))]
            bmesh.ops.delete(bm, geom=kill, context='VERTS'); bm.to_mesh(body.data); bm.free()
            body.modifiers.remove(md)
    print("SHAPEKEYS", [k.name for k in body.data.shape_keys.key_blocks])
# ---- 衣装の塗り分け（部位ごとにマテリアルを分ける）----
reg = cfg.get("regions")
if reg:
    import bmesh
    from mathutils import Vector
    body = basemesh
    bpy.context.view_layer.objects.active = body
    for o in bpy.context.selected_objects: o.select_set(False)
    body.select_set(True)
    if body.data.shape_keys: bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
    for md in list(body.modifiers):
        if md.type == 'MASK': bpy.ops.object.modifier_apply(modifier=md.name)
    W = rig0.matrix_world
    bpos = lambda n, tail=False: W @ (rig0.data.bones[n].tail_local if tail else rig0.data.bones[n].head_local)
    # 切る平面（ワールド座標）: (点, 法線)
    planes = {}
    neck_z = bpos("neck_01").z; pelv_z = bpos("pelvis").z
    planes["neck"] = (Vector((0, 0, neck_z + cfg.get("neck_offset", 0.0))), Vector((0, 0, 1)))
    if "waist_offset" in cfg: planes["waist"] = (Vector((0, 0, pelv_z + cfg["waist_offset"])), Vector((0, 0, 1)))
    for s_ in ("l", "r"):
        if "arm_offset" in cfg:
            h, t = bpos("upperarm_" + s_), bpos("upperarm_" + s_, True); d = (t - h).normalized()
            planes["arm_" + s_] = (h + d * cfg["arm_offset"], d)
        if "leg_offset" in cfg:
            h, t = bpos("thigh_" + s_), bpos("thigh_" + s_, True); d = (t - h).normalized()
            tilt = Vector(cfg.get("leg_tilt", [0, 0, 0]))
            n = (d + Vector((tilt.x * (1 if s_ == "l" else -1), tilt.y, tilt.z))).normalized()
            planes["leg_" + s_] = (h + d * cfg["leg_offset"], n)
    inv = body.matrix_world.inverted()
    bm = bmesh.new(); bm.from_mesh(body.data)
    for name, (co, no) in planes.items():
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=inv @ co, plane_no=(inv.to_3x3() @ no).normalized(), dist=0.0005)
    bm.to_mesh(body.data); bm.free()
    names = {g.index: g.name for g in body.vertex_groups}
    def dom(poly):
        acc = {}
        for i in poly.vertices:
            for g in body.data.vertices[i].groups:
                n = names[g.group]
                if n in rig0.data.bones: acc[n] = acc.get(n, 0) + g.weight
        return max(acc, key=acc.get) if acc else ""
    side = lambda pl, c: (c - planes[pl][0]).dot(planes[pl][1])
    mats = {}
    for rname in reg:
        m = bpy.data.materials.new(rname); m.use_nodes = True
        bsdf = m.node_tree.nodes.get("Principled BSDF"); bsdf.inputs["Base Color"].default_value = (*cfg["colors"][rname], 1); bsdf.inputs["Roughness"].default_value = 0.45
        body.data.materials.append(m); mats[rname] = len(body.data.materials) - 1
    from collections import Counter
    cnt = Counter()
    for poly in body.data.polygons:
        b = dom(poly); c = body.matrix_world @ poly.center
        if b.startswith(("spine_03", "clavicle", "neck_01")) and "neck" in planes:
            b = "neck_01" if side("neck", c) > 0 else "spine_03"
        if "waist" in planes and b.startswith(("pelvis", "spine_01", "thigh")) and abs(c.x) < 0.25:
            b = cfg["waist_above"] if side("waist", c) > 0 else cfg["waist_below"]
        for s_ in ("l", "r"):
            if "arm_" + s_ in planes and b.startswith(("clavicle_" + s_, "upperarm_" + s_)) and (c.x > 0) == (s_ == "l"):
                if b != "neck_01": b = ("upperarm_" + s_) if side("arm_" + s_, c) > 0 else "spine_03"
            if "leg_" + s_ in planes and b.startswith(("pelvis", "thigh_" + s_)) and (c.x > 0) == (s_ == "l"):
                b = ("thigh_" + s_) if side("leg_" + s_, c) > 0 else "pelvis"
        for rname, prefixes in reg.items():
            if any(b.startswith(pf) for pf in prefixes):
                poly.material_index = mats[rname]; cnt[rname] += 1; break
    print("REGIONS", dict(cnt))
# ---- 服の骨の重みをならす（腕を下ろしたときに脇の布がはみ出すのを防ぐ）----
if cfg.get("smooth_cloth_weights"):
    for o in list(bpy.data.objects):
        if o.type == 'MESH' and o is not basemesh and o.vertex_groups and any(k in o.name.lower() for k in ("suit", "shirt")):
            bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = o; o.select_set(True)
            bpy.ops.object.mode_set(mode='WEIGHT_PAINT')
            bpy.ops.object.vertex_group_smooth(group_select_mode='ALL', factor=0.6, repeat=cfg["smooth_cloth_weights"])
            bpy.ops.object.mode_set(mode='OBJECT'); print("SMOOTHED", o.name)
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
if cfg.get("face"):
    hz = TOPZ - 0.13
    cam.data.ortho_scale = 0.34; cam.location = (0, -3, hz); cam.rotation_euler = (math.radians(90), 0, 0)
    sc.render.filepath = out_png.replace(".png", "_face.png"); bpy.ops.render.render(write_still=True)
bpy.ops.object.select_all(action='DESELECT')
bpy.ops.export_scene.gltf(filepath=out_glb, export_format='GLB', export_apply=True, export_animations=False, export_image_format='WEBP', export_morph=bool(EXPR))
print("DONE")
