# blender -b --python rig.py -- in.glb out.glb [target_faces] [front: -y|+y|-x|+x]
import bpy, bmesh, sys, math
from mathutils import Vector, Matrix
a = sys.argv[sys.argv.index('--')+1:]
IN, OUT = a[0], a[1]; TF = int(a[2]) if len(a) > 2 else 40000; FRONT = a[3] if len(a) > 3 else 'auto'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=IN)
ms = [o for o in bpy.data.objects if o.type == 'MESH']
for o in bpy.data.objects: o.select_set(o in ms)
bpy.context.view_layer.objects.active = ms[0]
if len(ms) > 1: bpy.ops.object.join()
ob = bpy.context.view_layer.objects.active
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
for o in list(bpy.data.objects):
    if o != ob: bpy.data.objects.remove(o)
me = ob.data
TF0 = int(__import__('os').environ.get('TF', '150000'))
if len(me.polygons) > TF0:
    d = ob.modifiers.new('dec', 'DECIMATE'); d.ratio = TF0 / len(me.polygons)
    bpy.context.view_layer.objects.active = ob; bpy.ops.object.modifier_apply(modifier='dec')
def verts(): return [v.co.copy() for v in me.vertices]
V = verts()
# 一番長い軸を縦（Z）に、次に長い軸（腕）を X に
ext = [max(v[i] for v in V) - min(v[i] for v in V) for i in range(3)]
print('extent', ext, 'faces', len(me.polygons))
# 足元を 0、中心を原点に
zmin = min(v.z for v in V); cx = (max(v.x for v in V) + min(v.x for v in V)) / 2
foot = [v for v in V if v.z < zmin + 0.03 * ext[2]]
cy = sum(v.y for v in V if v.z > zmin + 0.5 * ext[2]) / max(1, sum(1 for v in V if v.z > zmin + 0.5 * ext[2]))
me.transform(Matrix.Translation((-cx, -cy, -zmin))); V = verts()
H = max(v.z for v in V)
# 前向き: つま先が出ている側が前。Blender の前は -Y
foot = [v for v in V if v.z < 0.04 * H]
fy = sum(v.y for v in foot) / len(foot)
if FRONT == 'auto':
    if fy > 0: me.transform(Matrix.Rotation(math.pi, 4, 'Z')); V = verts()
elif FRONT == '+y': me.transform(Matrix.Rotation(math.pi, 4, 'Z')); V = verts()
# 身長 1.77 m に
s = 1.77 / H; me.transform(Matrix.Scale(s, 4)); V = verts(); H = 1.77
print('fy', fy, 'H', H)
import os
SHF = float(os.environ.get('SHF', '0.8')); SHZ = float(os.environ.get('SHZ', '0'))
# ---- 目印（A ポーズ: 腕は斜め下）----
def slice_(z0, z1): return [v for v in V if z0 <= v.z < z1]
def halfw(z, d=0.01, xmax=None):
    sl = [abs(v.x) for v in slice_(z - d, z + d) if xmax is None or abs(v.x) < xmax]
    return max(sl) if sl else 0
def split(z, d=0.006):
    xs = sorted(v.x for v in slice_(z - d, z + d) if v.x > 0)
    for i in range(1, len(xs)):
        if xs[i] - xs[i-1] > 0.012 and xs[i-1] > 0.08: return xs[i-1], [v for v in slice_(z - d, z + d) if v.x > xs[i-1] + 0.001]
    return None, []
# 腕が胴から離れている高さを上から探す
armpit = None; cen = []; armv = []
for i in range(300):
    z = 1.45 - i * 0.004
    te, ap = split(z)
    if te is not None and len(ap) > 5:
        cx_ = sum(v.x for v in ap)/len(ap)
        if cen and cx_ < cen[-1][1] - 0.05: break   # 腕の中心が急に体へ戻ったら脚。そこで止める
        if armpit is None: armpit = z
        armv += ap
        cen.append((z, sum(v.x for v in ap)/len(ap), sum(v.y for v in ap)/len(ap), te))
tip = min(armv, key=lambda v: v.z)   # 指先
print('cen', [(round(c[0],3), round(c[1],3), round(c[3],3)) for c in cen[::12]])
print('armpit', armpit, 'tip', tuple(round(c,3) for c in tip), 'ncen', len(cen))
tw = cen[0][3]
sh = Vector((tw * SHF, 0, armpit + 0.07 + SHZ))
# 腕の向き: 中心線の上の方と手首付近から
up = [c for c in cen if c[0] > armpit - 0.12]; lo = [c for c in cen if tip.z + 0.22 < c[0] < tip.z + 0.30]
pu = Vector((sum(c[1] for c in up)/len(up), 0, sum(c[0] for c in up)/len(up))); pl = Vector((sum(c[1] for c in lo)/len(lo), 0, sum(c[0] for c in lo)/len(lo)))
dirv = (pl - pu).normalized()
ANAT = bool(os.environ.get('ANAT'))
if ANAT:   # 選手: 体の比率から肩を決める（肩の外側から 5 cm 内側、高さは身長の 79.4%）
    shz = 1.405; sh = Vector((halfw(shz, 0.006, xmax=0.25) - 0.05, 0, shz))
wr = Vector((tip.x, 0, tip.z)) - dirv * (0.18 if ANAT else 0.12)
el = sh + (wr - sh) * (0.535 if ANAT else 0.5)
za = sh.z; X = tip.x
print('sh', tuple(round(c,3) for c in sh), 'el', tuple(round(c,3) for c in el), 'wr', tuple(round(c,3) for c in wr))
# 股: 中央 (|x|<0.012) に頂点がない最上の高さ
cz = 0.3
for i in range(400):
    z = 0.25 + i * 0.002
    if any(abs(v.x) < 0.012 for v in slice_(z - 0.004, z + 0.004)): break
    cz = z
lg = [v.x for v in slice_(cz * 0.6 - 0.01, cz * 0.6 + 0.01) if v.x > 0]
lx = (max(lg) + min(lg)) / 2 if lg else 0.09
# 首: 肩より上で一番細いところ
best = (9, za + 0.08)
for i in range(60):
    z = za + 0.02 + i * 0.003
    w = halfw(z, 0.004, xmax=0.2)
    if w and w < best[0]: best = (w, z)
nz = best[1]
toe = min(v.y for v in V if v.z < 0.03 and v.x > 0)
heel = max(v.y for v in V if v.z < 0.03 and v.x > 0)
print('landmarks za=%.3f tw=%.3f crotch=%.3f lx=%.3f neck=%.3f toe=%.3f heel=%.3f X=%.3f' % (za, tw, cz, lx, nz, toe, heel, X))
# 前後の位置（体の中心の y）
def cy_at(z, xs=None):
    sl = [v.y for v in slice_(z - 0.01, z + 0.01) if xs is None or abs(v.x - xs) < 0.05]
    return (max(sl) + min(sl)) / 2 if sl else 0
# ---- 骨 ----
bpy.ops.object.armature_add(location=(0, 0, 0)); arm = bpy.context.object; arm.name = 'rig'
bpy.ops.object.mode_set(mode='EDIT')
eb = arm.data.edit_bones
for b in list(eb): eb.remove(b)
def B(n, h, t, p=None, conn=False):
    b = eb.new(n); b.head = Vector(h); b.tail = Vector(t)
    if p: b.parent = eb[p]; b.use_connect = conn
    return b
pz = 0.865 if ANAT else cz + 0.085   # 股関節の高さ（選手: 腰の一番広いところ。太ももが膝近くまで接していて股からは測れない）
B('Root', (0, 0, 0), (0, 0, 0.1))
yp = cy_at(pz)
B('pelvis', (0, yp, pz), (0, yp, pz + 0.08), 'Root')
s1 = pz + 0.08; s2 = s1 + (nz - 0.03 - s1) * 0.25; s3 = s1 + (nz - 0.03 - s1) * 0.5
B('spine_01', (0, cy_at(s1), s1), (0, cy_at(s2), s2), 'pelvis', True)
B('spine_02', (0, cy_at(s2), s2), (0, cy_at(s3), s3), 'spine_01', True)
B('spine_03', (0, cy_at(s3), s3), (0, cy_at(nz - 0.03), nz - 0.03), 'spine_02', True)
hy_ = cy_at(nz + 0.08)
B('neck_01', (0, cy_at(nz - 0.03), nz - 0.03), (0, hy_, nz + 0.04), 'spine_03', True)
B('head', (0, hy_, nz + 0.04), (0, hy_, H), 'neck_01', True)
for sg, k in (('l', 1), ('r', -1)):
    ya = cy_at(za, k * el.x)
    B('clavicle_' + sg, (k * 0.02, ya, nz - 0.04), (k * sh.x, ya, sh.z), 'spine_03')
    ya = cy_at(sh.z - 0.1, k * (sh.x + 0.05))
    B('upperarm_' + sg, (k * sh.x, ya, sh.z), (k * el.x, ya, el.z), 'clavicle_' + sg, True)
    B('lowerarm_' + sg, (k * el.x, ya, el.z), (k * wr.x, ya, wr.z), 'upperarm_' + sg, True)
    hm = wr + dirv * 0.08
    B('hand_' + sg, (k * wr.x, ya, wr.z), (k * hm.x, ya, hm.z), 'lowerarm_' + sg, True)
    B('middle_01_' + sg, (k * hm.x, ya, hm.z), (k * tip.x, ya, tip.z + 0.005), 'hand_' + sg, True)
    az, kz = (0.165, 0.52) if ANAT else (0.075, 0.075 + (pz - 0.075) * 0.52)   # 選手: 足首は靴の中、膝は脚の一番細いところ
    B('thigh_' + sg, (k * lx, cy_at(pz, k * lx), pz), (k * lx, cy_at(kz, k * lx) - 0.01, kz), 'pelvis')
    B('calf_' + sg, (k * lx, cy_at(kz, k * lx) - 0.01, kz), (k * lx, heel - 0.04, az), 'thigh_' + sg, True)
    B('foot_' + sg, (k * lx, heel - 0.04, az), (k * lx, toe + 0.07, 0.04 if ANAT else 0.02), 'calf_' + sg, True)
    B('ball_' + sg, (k * lx, toe + 0.07, 0.02), (k * lx, toe, 0.02), 'foot_' + sg, True)
bpy.ops.object.mode_set(mode='OBJECT')
# ---- 減らす ----
if len(me.polygons) > TF:
    d = ob.modifiers.new('dec', 'DECIMATE'); d.ratio = TF / len(me.polygons)
    bpy.context.view_layer.objects.active = ob; bpy.ops.object.modifier_apply(modifier='dec')
# 近い頂点をつなぐ（熱の重み付けが失敗しにくい）
bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005); bm.to_mesh(me); bm.free()
print('faces after', len(me.polygons))
# ---- 重み ----
# 重なりのない代わりの形（ボクセルで作り直す）で重みを計算し、本体へ写す
px = ob.copy(); px.data = ob.data.copy(); bpy.context.collection.objects.link(px)
rm = px.modifiers.new('vox', 'REMESH'); rm.mode = 'VOXEL'; rm.voxel_size = 0.008
bpy.ops.object.select_all(action='DESELECT'); px.select_set(True); bpy.context.view_layer.objects.active = px
bpy.ops.object.modifier_apply(modifier='vox')
bpy.ops.object.select_all(action='DESELECT'); px.select_set(True); arm.select_set(True)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
print('proxy verts', len(px.data.vertices), 'unweighted', sum(1 for v in px.data.vertices if not v.groups))
for g in px.vertex_groups: ob.vertex_groups.new(name=g.name)
dt = ob.modifiers.new('dt', 'DATA_TRANSFER'); dt.object = px; dt.use_vert_data = True; dt.data_types_verts = {'VGROUP_WEIGHTS'}
dt.vert_mapping = 'POLYINTERP_NEAREST'; dt.layers_vgroup_select_src = 'ALL'; dt.layers_vgroup_select_dst = 'NAME'
bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
bpy.ops.object.datalayout_transfer(modifier='dt'); bpy.ops.object.modifier_apply(modifier='dt')
bpy.data.objects.remove(px)
am = ob.modifiers.new('Armature', 'ARMATURE'); am.object = arm; ob.parent = arm
SM = int(os.environ.get('SMREP', '0'))
if SM:
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    for g in ob.vertex_groups: g.lock_weight = False
    bpy.ops.object.mode_set(mode='WEIGHT_PAINT')
    bpy.ops.object.vertex_group_smooth(group_select_mode='ALL', factor=0.5, repeat=SM, expand=0.2)
    bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    bpy.ops.object.mode_set(mode='OBJECT')
nz_ = sum(1 for v in me.vertices if not v.groups or sum(x.weight for x in v.groups) < 1e-4)
print('unweighted verts', nz_, 'of', len(me.vertices))
ob.vertex_groups.remove(ob.vertex_groups['Root']) if 'Root' in ob.vertex_groups else None
for m in ob.data.materials:
    if m and m.use_nodes:
        for n in m.node_tree.nodes:
            if n.type == 'BSDF_PRINCIPLED':
                n.inputs['Metallic'].default_value = 0.0
                n.inputs['Roughness'].default_value = 0.7
                for l in list(m.node_tree.links):
                    if l.to_node == n and l.to_socket.name in ('Metallic', 'Roughness'): m.node_tree.links.remove(l)
ob.name = 'coach'
for m in ob.data.materials:
    if m: m.name = 'coach_body'
for im in bpy.data.images:
    if im.size[0] > int(os.environ.get('TEX', '2048')): im.scale(int(os.environ.get('TEX', '2048')), int(os.environ.get('TEX', '2048')))
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_apply=False, export_animations=False, export_image_format=os.environ.get('IMGF', 'WEBP'), export_jpeg_quality=92, export_skins=True)
print('exported', OUT)
