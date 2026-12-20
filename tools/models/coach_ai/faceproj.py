# 正面画像の顔を、モデルの UV テクスチャへ焼き込む
import bpy, sys, math, bmesh
from mathutils import Vector
a = sys.argv[sys.argv.index('--')+1:]
IN, IMG, OUT = a
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=IN)
ob = [o for o in bpy.data.objects if o.type == 'MESH'][0]
arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
me = ob.data
mat = me.materials[0]; nt = mat.node_tree
bsdf = [n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'][0]
tex = [n for n in nt.nodes if n.type == 'TEX_IMAGE'][0]
src = tex.image; Wt, Ht = src.size
proj = bpy.data.images.load(IMG); PW, PH = proj.size
# 目印: (メッシュの高さ z, 画像の y) と x の倍率
ZP = [(1.80, -60), (1.77, 40), (1.635, 523), (1.595, 680), (1.566, 742), (1.527, 835), (1.40, 1258)]
def img_y(z):
    for (z0, y0), (z1, y1) in zip(ZP, ZP[1:]):
        if z <= z0 and z >= z1: t = (z0 - z) / (z0 - z1); return y0 + (y1 - y0) * t
    return ZP[0][1] if z > ZP[0][0] else ZP[-1][1]
CX, SX = 354, 0.07 / 232
uvp = me.uv_layers.new(name='proj')
col = me.color_attributes.new('mask', 'FLOAT_COLOR', 'POINT')
def sm(a, b, x): t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t)
for v in me.vertices:
    p = v.co; n = v.normal
    front = sm(0.25, 0.65, -n.y)
    dz = p.z - 1.612
    r = math.hypot(p.x / 0.060, dz / (0.050 if dz > 0 else 0.085))
    m = front * (1 - sm(0.62, 1.0, r))
    col.data[v.index].color = (m, m, m, 1)
for poly in me.polygons:
    for li in poly.loop_indices:
        p = me.vertices[me.loops[li].vertex_index].co
        uvp.data[li].uv = ((CX + p.x / SX) / PW, 1 - img_y(p.z) / PH)
# 焼き込み用ノード
out = bpy.data.images.new('coach_baked', 4096, 4096); 
tp = nt.nodes.new('ShaderNodeTexImage'); tp.image = proj; tp.extension = 'EXTEND'
uvn = nt.nodes.new('ShaderNodeUVMap'); uvn.uv_map = 'proj'; nt.links.new(uvn.outputs['UV'], tp.inputs['Vector'])
uv0 = nt.nodes.new('ShaderNodeUVMap'); uv0.uv_map = me.uv_layers[0].name; nt.links.new(uv0.outputs['UV'], tex.inputs['Vector'])
ca = nt.nodes.new('ShaderNodeVertexColor'); ca.layer_name = 'mask'
mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'
nt.links.new(ca.outputs['Color'], mix.inputs['Factor']); nt.links.new(tex.outputs['Color'], mix.inputs[6]); nt.links.new(tp.outputs['Color'], mix.inputs[7])
em = nt.nodes.new('ShaderNodeEmission'); nt.links.new(mix.outputs[2], em.inputs['Color'])
mo = [n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'][0]
old = [l for l in nt.links if l.to_node == mo][0].from_socket
nt.links.new(em.outputs['Emission'], mo.inputs['Surface'])
tgt = nt.nodes.new('ShaderNodeTexImage'); tgt.image = out; nt.nodes.active = tgt
me.uv_layers.active = me.uv_layers[0]
sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 4; sc.cycles.device = 'CPU'
# 骨の変形を外した状態で焼く
for md in ob.modifiers: md.show_render = False
bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
bpy.ops.object.bake(type='EMIT', margin=8, use_clear=True)
for md in ob.modifiers: md.show_render = True
out.filepath_raw = OUT.replace('.glb', '_baked.png'); out.file_format = 'PNG'; out.save()
# 元の材質へ戻し、焼いた画像を色として使う
nt.links.new(old, mo.inputs['Surface'])
for n in (tp, uvn, ca, mix, em, tgt): nt.nodes.remove(n)
tex.image = out
me.uv_layers.remove(me.uv_layers['proj']); me.color_attributes.remove(me.color_attributes['mask'])
bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
bpy.ops.object.shade_smooth()
for p in me.polygons: p.use_smooth = True
print('smooth', all(p.use_smooth for p in me.polygons))
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_animations=False, export_image_format='WEBP', export_skins=True)
print('done', OUT)
