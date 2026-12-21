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
# UV の継ぎ目で頂点が分かれているので、同じ位置の頂点どうしをつなぐ
_pos = {}
for i, p in enumerate(P): _pos.setdefault((round(p.x, 5), round(p.y, 5), round(p.z, 5)), []).append(i)
for g_ in _pos.values():
    for i in g_[1:]: nb[g_[0]].append((i, 0.0)); nb[i].append((g_[0], 0.0))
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
geo_rm = set()
for sd in ('l', 'r'):
    hand = B['hand_' + sd][0]; sh = B['upperarm_' + sd][0]
    L = (hand - sh).length * 1.25 + 0.06
    # 種は前腕から指先までの軸の近くで、一番重い骨が腕の頂点（手が別の島でも拾えるように）
    armn = {g.index for g in ob.vertex_groups if g.name.endswith('_' + sd) and any(k in g.name for k in ('hand', 'lowerarm', 'middle', 'index', 'thumb', 'ring', 'pinky'))}
    segs_ = [B['lowerarm_' + sd], B['hand_' + sd]]
    def near(p):
        for h, t in segs_:
            q, f = intersect_point_line(p, h, t); f = min(1, max(0, f))
            if (p - (h + (t - h) * f)).length < 0.06: return True
        return False
    seeds = [v.index for v in me.vertices if v.groups and max(v.groups, key=lambda g: g.weight).group in armn and near(P[v.index])]
    reach = geo(seeds, L + 0.25)
    grp = {g.index: g.name for g in ob.vertex_groups if g.name.endswith('_' + sd) and any(k in g.name for k in ('hand', 'lowerarm', 'upperarm', 'middle', 'index', 'thumb', 'ring', 'pinky', 'clavicle'))}
    print(sd, 'seeds', len(seeds), 'L', round(L, 3), 'reach', len(reach))
    for v in me.vertices:
        d = reach.get(v.index, 99)
        for gidx in [g.group for g in v.groups if g.group in grp and g.weight > 0]:
                lim = L + 0.25 if 'clavicle' in grp[gidx] else L
                if d > lim: ob.vertex_groups[gidx].remove([v.index]); removed += 1; geo_rm.add(v.index)
print('removed', removed)
# 胴の横（腕の中心線より体側にあって外を向いている面）から腕の重みを外す。A ポーズでは肘と腰が近く、腰が肘に引っ張られて棘になる
side_rm = 0
NRM = [ (mw.to_3x3() @ v.normal).normalized() for v in me.vertices ]
for sd, k in (('l', 1), ('r', -1)):
    chain = [B['upperarm_' + sd][0], B['lowerarm_' + sd][0], B['hand_' + sd][0], B['hand_' + sd][1]]
    def axis_x(z):
        for p0, p1 in zip(chain, chain[1:]):
            if p1.z <= z <= p0.z:
                f = (p0.z - z) / max(1e-6, p0.z - p1.z); return abs(p0.x + (p1.x - p0.x) * f)
        return None
    zt = chain[0].z - 0.08
    grp = {g.index for g in ob.vertex_groups if g.name.endswith('_' + sd) and any(t in g.name for t in ('hand', 'lowerarm', 'upperarm', 'middle'))}
    for v in me.vertices:
        p = P[v.index]
        if p.x * k <= 0 or p.z > zt: continue
        ax = axis_x(p.z)
        if ax is None: continue
        if abs(p.x) < ax - 0.025 and NRM[v.index].x * k > 0.25:
            for gidx in [g.group for g in v.groups if g.group in grp and g.weight > 0]: ob.vertex_groups[gidx].remove([v.index]); side_rm += 1
print('side removed', side_rm)
# 腕・脚の鎖で、頂点の位置（骨に沿った位置）から 3.5 cm 以上外れた骨の重みを外す（肘の上の内側が前腕に付いて、曲げると振り出される）
seg_rm = 0
seg_fill = {}
for sd in ('l', 'r'):
    for chain in (['upperarm_', 'lowerarm_', 'hand_'], ['thigh_', 'calf_', 'foot_']):
        names_ = [c + sd for c in chain]
        if not all(n in B and n in ob.vertex_groups for n in names_): continue
        segs = [B[n] for n in names_]; cum = [0.0]
        for h, t in segs: cum.append(cum[-1] + (t - h).length)
        gi = {ob.vertex_groups[n].index: i for i, n in enumerate(names_)}
        for v in me.vertices:
            gs = [g.group for g in v.groups if g.group in gi and g.weight > 0]
            if not gs: continue
            p = P[v.index]; best = None
            for i, (h, t) in enumerate(segs):
                q, f = intersect_point_line(p, h, t); f = min(1, max(0, f)); d = (p - (h + (t - h) * f)).length
                if best is None or d < best[0]: best = (d, cum[i] + f * (cum[i + 1] - cum[i]))
            at = best[1]
            own = max(i for i in range(len(segs)) if at >= cum[i] or i == 0)
            for gidx in gs:
                i = gi[gidx]
                lo = -9 if i == 0 else cum[i] - 0.035
                hi = 9 if i == len(segs) - 1 else cum[i + 1] + 0.035
                if at < lo or at > hi:
                    ob.vertex_groups[gidx].remove([v.index]); seg_rm += 1; seg_fill[v.index] = names_[own]
print('segment removed', seg_rm)
# 重みがなくなった頂点は、腕以外で一番近い骨へ
core = [n for n in B if not any(k in n for k in ('hand', 'lowerarm', 'upperarm', 'middle', 'index', 'thumb', 'ring', 'pinky', 'clavicle')) and n in ob.vertex_groups]
fill = 0
for v in me.vertices:
    if sum(g.weight for g in v.groups) > 1e-3: continue
    if v.index in seg_fill:
        ob.vertex_groups[seg_fill[v.index]].add([v.index], 1.0, 'REPLACE'); fill += 1; continue
    p = P[v.index]; best = None
    for n in (core if v.index in geo_rm else [n for n in B if n in ob.vertex_groups]):
        h, t = B[n]; q, f = intersect_point_line(p, h, t); f = min(1, max(0, f)); d = (p - (h + (t - h) * f)).length
        if best is None or d < best[0]: best = (d, n)
    ob.vertex_groups[best[1]].add([v.index], 1.0, 'REPLACE'); fill += 1
print('filled', fill)
bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
bpy.ops.object.mode_set(mode='WEIGHT_PAINT')
bpy.ops.object.vertex_group_smooth(group_select_mode='ALL', factor=0.5, repeat=3, expand=0.0)
bpy.ops.object.vertex_group_normalize_all(lock_active=False)
# 遠い骨の小さな重みが混ざると、曲げたときに棘が出る。小さな重みを捨てて 1 頂点 3 本までに
bpy.ops.object.vertex_group_clean(group_select_mode='ALL', limit=0.06)
bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=3)
bpy.ops.object.vertex_group_normalize_all(lock_active=False)
bpy.ops.object.mode_set(mode='OBJECT')
# 脇より下で腕と胴をつないでいる面（A ポーズで肘・手と腰が溶け合った所）を切る。腕を動かしたときにひれのように伸びるため
import bmesh
armg = {g.index for g in ob.vertex_groups if any(t in g.name for t in ('hand', 'lowerarm', 'upperarm', 'middle'))}
aw = [sum(g.weight for g in v.groups if g.group in armg) for v in me.vertices]
zcut = min(B['upperarm_l'][0].z, B['upperarm_r'][0].z) - 0.12
bm = bmesh.new(); bm.from_mesh(me)
kill = [f for f in bm.faces if (mw @ f.calc_center_median()).z < zcut and max(aw[v.index] for v in f.verts) > 0.5 and min(aw[v.index] for v in f.verts) < 0.5]
print('cut faces', len(kill))
bmesh.ops.delete(bm, geom=kill, context='FACES'); bm.to_mesh(me); bm.free(); me.update()
bpy.ops.object.shade_smooth()
if me.has_custom_normals: bpy.ops.mesh.customdata_custom_splitnormals_clear()
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.0001); bpy.ops.object.mode_set(mode='OBJECT')
bpy.ops.export_scene.gltf(filepath=a[1], export_format='GLB', export_animations=False, export_image_format=os.environ.get('IMGF', 'JPEG'), export_jpeg_quality=92, export_skins=True)
print('exported')
