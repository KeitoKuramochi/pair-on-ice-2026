import bpy, sys
a = sys.argv[sys.argv.index('--')+1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=a[0])
ob=[o for o in bpy.data.objects if o.type=='MESH'][0]
bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
bpy.ops.object.shade_smooth()
# 取り込み時の分割法線を捨てて、なめらかな法線に
if ob.data.has_custom_normals: bpy.ops.mesh.customdata_custom_splitnormals_clear()
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.0001); bpy.ops.object.mode_set(mode='OBJECT')
print('SMOOTH', sum(p.use_smooth for p in ob.data.polygons), len(ob.data.polygons), len(ob.data.vertices))
bpy.ops.export_scene.gltf(filepath=a[1], export_format='GLB', export_animations=False, export_image_format=__import__('os').environ.get('IMGF', 'WEBP'), export_jpeg_quality=92, export_skins=True)
