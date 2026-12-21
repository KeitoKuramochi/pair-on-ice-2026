import bpy, sys
from mathutils import Vector
a = sys.argv[sys.argv.index('--')+1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=a[0])
ob = [o for o in bpy.data.objects if o.type == 'MESH'][0]
H = max((ob.matrix_world @ v.co).z for v in ob.data.vertices)
hv = [ob.matrix_world @ v.co for v in ob.data.vertices if (ob.matrix_world @ v.co).z > H - 0.25]
cx = sum(v.x for v in hv)/len(hv); cz = H - 0.12; fy = min(v.y for v in hv)
print('HEAD', H, cx, cz, fy)
cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = 0.26
co = bpy.data.objects.new('c', cam); bpy.context.collection.objects.link(co)
co.location = (cx, fy - 1.0, cz); co.rotation_euler = (1.5708, 0, 0)
bpy.context.scene.camera = co
sc = bpy.context.scene; sc.render.engine = 'BLENDER_WORKBENCH'; sc.display.shading.color_type = 'TEXTURE'; sc.display.shading.light = 'FLAT'
sc.view_settings.view_transform = 'Standard'; sc.render.resolution_x = sc.render.resolution_y = 520; sc.render.filepath = a[1]
bpy.ops.render.render(write_still=True)
print('MAP center', cx, cz, 'scale', 0.26/520, 'm/px')
