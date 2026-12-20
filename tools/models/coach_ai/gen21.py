import sys, shutil
from gradio_client import Client, handle_file
c = Client('tencent/Hunyuan3D-2.1')
r = c.predict(image=handle_file(sys.argv[1]), mv_image_front=None, mv_image_back=None, mv_image_left=None, mv_image_right=None,
  steps=30, guidance_scale=5.0, seed=1234, octree_resolution=256, check_box_rembg=True, num_chunks=8000, randomize_seed=False, api_name='/generation_all')
print(r[0], r[1], r[3], flush=True)
shutil.copy(r[0], sys.argv[2] + '_white.glb'); shutil.copy(r[1], sys.argv[2] + '_tex.glb')
print('done', flush=True)
