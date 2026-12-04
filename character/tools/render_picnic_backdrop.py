"""Render the Picnic.blend camera view as web backdrops (desktop 16:9 + phone 9:16).
blender -b Picnic.blend --python render_backdrop.py -- OUTDIR
The .blend is never saved."""
import bpy, sys, math, functools
print = functools.partial(print, flush=True)
from mathutils import Vector

out = sys.argv[sys.argv.index("--") + 1]
s = bpy.context.scene

# --- engine: Cycles on the GPU (OptiX → CUDA → CPU)
s.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
device = "CPU"
for kind in ("OPTIX", "CUDA"):
    try:
        prefs.compute_device_type = kind
        prefs.refresh_devices() if hasattr(prefs, "refresh_devices") else prefs.get_devices()
        gpus = [d for d in prefs.devices if d.type == kind]
        if gpus:
            for d in prefs.devices:
                d.use = d.type == kind
            device = kind
            break
    except Exception as e:
        print("device", kind, e)
s.cycles.device = "GPU" if device != "CPU" else "CPU"
s.cycles.samples = 160
s.cycles.use_adaptive_sampling = True
s.cycles.adaptive_threshold = 0.02
s.cycles.use_denoising = True
s.cycles.max_bounces = 6
s.render.use_persistent_data = True
# fit a 6 GB laptop GPU: 2K texture cap (invisible at 1080p) and slightly thinner particle children
s.render.use_simplify = True
s.cycles.texture_limit_render = "2048"
s.render.simplify_child_particles_render = 0.6
s.render.film_transparent = False
s.render.image_settings.file_format = "JPEG"
s.render.image_settings.quality = 92
s.render.resolution_percentage = 100
print("DEVICE", device)

# --- log world-space bounds so the web camera / bunny can be lined up
def bounds(name):
    ob = bpy.data.objects.get(name)
    if not ob:
        return None
    pts = [ob.matrix_world @ Vector(c) for c in ob.bound_box]
    mn = [round(min(p[i] for p in pts), 3) for i in range(3)]
    mx = [round(max(p[i] for p in pts), 3) for i in range(3)]
    return mn, mx
for n in ["Rug", "Plane.003", "Terrain", "Water", "WaterFall"]:
    print("BOUNDS", n, bounds(n))
for ob in bpy.data.objects:
    if ob.type == "MESH" and any(ms.material and ms.material.name.strip() == "WaterFall" for ms in ob.material_slots):
        print("BOUNDS waterfall-mesh", ob.name, bounds(ob.name))

cam = s.camera
base = cam.location.copy()
fwd = cam.matrix_world.to_quaternion() @ Vector((0, 0, -1))
print("CAMERA_WORLD", tuple(round(v, 4) for v in cam.matrix_world.translation), "FWD", tuple(round(v, 4) for v in fwd),
      "LENS", cam.data.lens, "SENSOR", cam.data.sensor_width)

# desktop
s.render.resolution_x, s.render.resolution_y = 1920, 1080
s.render.filepath = out + "/picnic_backdrop_16x9.jpg"
bpy.ops.render.render(write_still=True)
print("WROTE", s.render.filepath)

# phone: same camera moved 0.75 m to the camera's left so the bunny's spot beside the blanket fits
right = cam.matrix_world.to_quaternion() @ Vector((1, 0, 0))
cam.location = base - right * 0.75
bpy.context.view_layer.update()
print("PHONE_CAMERA_WORLD", tuple(round(v, 4) for v in cam.matrix_world.translation))
s.render.resolution_x, s.render.resolution_y = 1080, 1920
s.render.filepath = out + "/picnic_backdrop_9x16.jpg"
bpy.ops.render.render(write_still=True)
print("WROTE", s.render.filepath)
