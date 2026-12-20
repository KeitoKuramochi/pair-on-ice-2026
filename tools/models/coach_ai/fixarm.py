# 腕の重みの付きすぎを直してから、法線をなめらかにして書き出す
# blender -b --python fixarm.py -- in.glb out.glb
import bpy, sys, heapq, os
from mathutils import Vector
from mathutils.geometry import intersect_point_line
a = sys.argv[sys.argv.index('--')+1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=a[0])
ob = [o for o in bpy.data.objects if o.type == 'MESH'][0]
arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
me = ob.data; mw = ob.matrix_world
P = [mw @ v.co for v in me.vertices]
nb = [[] for _ in P]
for e in me.edges:
    i, j = e.vertices; d = (P[i] - P[j]).length
    nb[i].append((j, d)); nb[j].append((i, d))
B = {b.name: (arm.matrix_world @ b.head_local, arm.matrix_world @ b.tail_local) for b in arm.data.bones}
names = {g.index: g.name for g in ob.vertex_groups}
def geo(seeds, lim):
    dist = {}; h = [(0.0, s) for s in seeds]
    for _, s in h: dist[s] = 0.0
    while h:
        d, i = heapq.heappop(h)
        if d > dist.get(i, 9) or d > lim: continue
        for j, w in nb[i]:
            nd = d + w
            if nd < dist.get(j, 9) and nd <= lim: dist[j] = nd; heapq.heappush(h, (nd, j))
    return dist
removed = 0
for sd in ('l', 'r'):
    hand = B['hand_' + sd][0]; sh = B['upperarm_' + sd][0]
    L = (hand - sh).length * 1.25 + 0.06
    seeds = [i for i, p in enumerate(P) if (p - hand).length < 0.045]
    reach = geo(seeds, L + 0.25)
    grp = {g.index: g.name for g in ob.vertex_groups if g.name.endswith('_' + sd) and any(k in g.name for k in ('hand', 'lowerarm', 'upperarm', 'middle', 'index', 'thumb', 'ring', 'pinky', 'clavicle'))}
    print(sd, 'seeds', len(seeds), 'L', round(L, 3), 'reach', len(reach))
    for v in me.vertices:
        d = reach.get(v.index, 99)
        for g in list(v.groups):
            if g.group in grp and g.weight > 0:
                lim = L + 0.25 if 'clavicle' in grp[g.group] else L
                if d > lim: ob.vertex_groups[g.group].remove([v.index]); removed += 1
print('removed', removed)
# 重みがなくなった頂点は、腕以外で一番近い骨へ
core = [n for n in B if not any(k in n for k in ('hand', 'lowerarm', 'upperarm', 'middle', 'index', 'thumb', 'ring', 'pinky', 'clavicle')) and n in ob.vertex_groups]
fill = 0
for v in me.vertices:
    if sum(g.weight for g in v.groups) > 1e-3: continue
    p = P[v.index]; best = None
    for n in core:
        h, t = B[n]; q, f = intersect_point_line(p, h, t); f = min(1, max(0, f)); d = (p - (h + (t - h) * f)).length
        if best is None or d < best[0]: best = (d, n)
    ob.vertex_groups[best[1]].add([v.index], 1.0, 'REPLACE'); fill += 1
print('filled', fill)
bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
bpy.ops.object.mode_set(mode='WEIGHT_PAINT')
bpy.ops.object.vertex_group_smooth(group_select_mode='ALL', factor=0.5, repeat=3, expand=0.0)
bpy.ops.object.vertex_group_normalize_all(lock_active=False)
bpy.ops.object.mode_set(mode='OBJECT')
bpy.ops.object.shade_smooth()
if me.has_custom_normals: bpy.ops.mesh.customdata_custom_splitnormals_clear()
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.0001); bpy.ops.object.mode_set(mode='OBJECT')
bpy.ops.export_scene.gltf(filepath=a[1], export_format='GLB', export_animations=False, export_image_format=os.environ.get('IMGF', 'JPEG'), export_jpeg_quality=92, export_skins=True)
print('exported')
