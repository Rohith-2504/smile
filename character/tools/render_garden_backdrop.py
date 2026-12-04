"""Build a photoreal garden from CC0 Poly Haven assets and render it as Smile's Green Garden backdrop.

blender -b --python render_garden_backdrop.py -- ASSET_DIR OUT_DIR [preview|final]

ASSET_DIR is what fetch_garden_assets.py downloaded. Nothing is saved except the rendered images.
The far ground is the HDRI photo projected onto the ground plane, so the lawn runs seamlessly into the
photographed garden; near the camera it is real 3D grass, a stone path, plants, a bench and a tree.
"""
import bpy, sys, os, glob, math, random
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
A, OUT = argv[0], argv[1]
MODE = argv[2] if len(argv) > 2 else "preview"
os.makedirs(OUT, exist_ok=True)
random.seed(7)
P = lambda *a: print(*a, flush=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------------------------------------------------------------- layout constants (Blender Z-up)
CAM_LOC = Vector((0.0, -4.6, 0.98))
CAM_AIM = Vector((0.15, 1.6, 0.52))
LENS = 35.0
BUNNY_SPOT = Vector((0.2, -0.55, 0.0))     # where the live character stands (on the path)
WORLD_ROT = math.radians(float(os.environ.get("GARDEN_WORLD_ROT", "20")))  # turns the photo around us
HDRI_EYE = 1.6                              # assumed capture height of the HDRI


def path_x(y):
    # winding centre line of the stone path
    return 0.22 * math.sin((y + 5) * 0.42) + 0.05 * y


PATH_HALF = 0.55

# ---------------------------------------------------------------- world: the photographed garden
world = bpy.data.worlds.new("garden"); scene.world = world; world.use_nodes = True
wn, wl = world.node_tree.nodes, world.node_tree.links
wn.clear()
hdr_path = glob.glob(os.path.join(A, "hdri", "*.hdr"))[0]
hdr = bpy.data.images.load(hdr_path)
tc = wn.new("ShaderNodeTexCoord"); rot = wn.new("ShaderNodeVectorRotate"); rot.rotation_type = "Z_AXIS"
rot.inputs["Angle"].default_value = WORLD_ROT
env = wn.new("ShaderNodeTexEnvironment"); env.image = hdr
bg = wn.new("ShaderNodeBackground"); bg.inputs["Strength"].default_value = 1.0
wo = wn.new("ShaderNodeOutputWorld")
wl.new(tc.outputs["Generated"], rot.inputs["Vector"]); wl.new(rot.outputs["Vector"], env.inputs["Vector"])
wl.new(env.outputs["Color"], bg.inputs["Color"]); wl.new(bg.outputs["Background"], wo.inputs["Surface"])

# sun direction (brightest pixel of the HDRI), rotated like the world
import numpy as np
w, h = hdr.size
px = np.empty(w * h * 4, dtype=np.float32); hdr.pixels.foreach_get(px)
px = px.reshape(h, w, 4); lum = px[..., 0] * .2126 + px[..., 1] * .7152 + px[..., 2] * .0722
sy, sx = np.unravel_index(np.argmax(lum), lum.shape)
u, v = (sx + .5) / w, (sy + .5) / h
phi = (u - 0.5) * 2 * math.pi            # Blender equirect: u = atan2(d.y, -d.x)/(2π) + 0.5
elev = (v - 0.5) * math.pi
d_tex = Vector((-math.cos(phi) * math.cos(elev), math.sin(phi) * math.cos(elev), math.sin(elev)))
sun_dir = d_tex.copy(); sun_dir.rotate(__import__("mathutils").Euler((0, 0, -WORLD_ROT)))
P("SUN_DIR_BLENDER", tuple(round(c, 4) for c in sun_dir), "elev_deg", round(math.degrees(elev), 1))


# ---------------------------------------------------------------- import helpers
def import_asset(name):
    g = glob.glob(os.path.join(A, name, "*.gltf"))[0]
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=g)
    new = [o for o in bpy.data.objects if o not in before]
    lib = bpy.data.collections.get("library") or bpy.data.collections.new("library")
    if lib.name not in scene.collection.children:
        scene.collection.children.link(lib)
    for o in new:
        for c in list(o.users_collection): c.objects.unlink(o)
        lib.objects.link(o)
    return {o.name: o for o in new if o.type == "MESH"}


placed = bpy.data.collections.new("garden"); scene.collection.children.link(placed)


def place(src, loc, rot_z=0.0, scale=1.0):
    o = src.copy()  # linked duplicate (shares mesh)
    o.location = Vector(loc); o.rotation_euler = (0, 0, rot_z); o.scale = (scale,) * 3
    placed.objects.link(o)
    return o


# ---------------------------------------------------------------- ground: near PBR lawn + far projected photo
bpy.ops.mesh.primitive_plane_add(size=160, location=(0, 0, 0)); ground = bpy.context.object; ground.name = "ground"
for c in list(ground.users_collection): c.objects.unlink(ground)
placed.objects.link(ground)
grass_mats = import_asset("leafy_grass")
grass_src = next(iter(grass_mats.values())).data.materials[0]
m = bpy.data.materials.new("lawn"); m.use_nodes = True; n, l = m.node_tree.nodes, m.node_tree.links; n.clear()
out = n.new("ShaderNodeOutputMaterial")
geo = n.new("ShaderNodeNewGeometry")
# near: Poly Haven leafy grass maps, tinted towards the photo's lush green, tiled every 2 m
src_tex = {t.image.name: t.image for t in grass_src.node_tree.nodes if t.type == "TEX_IMAGE"}
coord = n.new("ShaderNodeTexCoord"); mp = n.new("ShaderNodeMapping"); mp.inputs["Scale"].default_value = (0.5, 0.5, 0.5)
l.new(coord.outputs["Object"], mp.inputs["Vector"])
def tex(key, non_color=False):
    img = next((im for k, im in src_tex.items() if key in k.lower()), None)
    if img is None: return None
    t = n.new("ShaderNodeTexImage"); t.image = img
    if non_color: img.colorspace_settings.name = "Non-Color"
    l.new(mp.outputs["Vector"], t.inputs["Vector"]); return t
diff, rough, nor = tex("diff"), tex("rough", True), tex("nor", True)
bsdf = n.new("ShaderNodeBsdfPrincipled")
hue = n.new("ShaderNodeHueSaturation"); hue.inputs["Hue"].default_value = 0.56; hue.inputs["Saturation"].default_value = 1.1; hue.inputs["Value"].default_value = 1.0
lawn_green = n.new("ShaderNodeMix"); lawn_green.data_type = "RGBA"; lawn_green.blend_type = "MULTIPLY"
lawn_green.inputs["Factor"].default_value = 0.85; lawn_green.inputs["B"].default_value = (0.34, 0.62, 0.16, 1)
if diff: l.new(diff.outputs["Color"], hue.inputs["Color"])
l.new(hue.outputs["Color"], lawn_green.inputs["A"])
l.new(lawn_green.outputs["Result"], bsdf.inputs["Base Color"])
if rough: l.new(rough.outputs["Color"], bsdf.inputs["Roughness"])
if nor:
    nm = n.new("ShaderNodeNormalMap"); l.new(nor.outputs["Color"], nm.inputs["Color"]); l.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
# far: the HDRI seen from a virtual tripod above the ground point (ground projection)
origin = n.new("ShaderNodeCombineXYZ"); origin.inputs[0].default_value = CAM_LOC.x; origin.inputs[1].default_value = CAM_LOC.y; origin.inputs[2].default_value = HDRI_EYE
sub = n.new("ShaderNodeVectorMath"); sub.operation = "SUBTRACT"; l.new(geo.outputs["Position"], sub.inputs[0]); l.new(origin.outputs["Vector"], sub.inputs[1])
nrm = n.new("ShaderNodeVectorMath"); nrm.operation = "NORMALIZE"; l.new(sub.outputs["Vector"], nrm.inputs[0])
vr = n.new("ShaderNodeVectorRotate"); vr.rotation_type = "Z_AXIS"; vr.inputs["Angle"].default_value = WORLD_ROT
l.new(nrm.outputs["Vector"], vr.inputs["Vector"])
genv = n.new("ShaderNodeTexEnvironment"); genv.image = hdr; l.new(vr.outputs["Vector"], genv.inputs["Vector"])
emit = n.new("ShaderNodeEmission"); emit.inputs["Strength"].default_value = float(os.environ.get("GARDEN_FAR_GAIN", "1.0"))
l.new(genv.outputs["Color"], emit.inputs["Color"])
# blend factor by distance from the camera on the ground
sep = n.new("ShaderNodeSeparateXYZ"); l.new(sub.outputs["Vector"], sep.inputs[0])
dist = n.new("ShaderNodeVectorMath"); dist.operation = "LENGTH"
cx = n.new("ShaderNodeCombineXYZ"); l.new(sep.outputs["X"], cx.inputs["X"]); l.new(sep.outputs["Y"], cx.inputs["Y"])
l.new(cx.outputs["Vector"], dist.inputs[0])
ramp = n.new("ShaderNodeMapRange"); ramp.interpolation_type = "SMOOTHSTEP"
ramp.inputs["From Min"].default_value = float(os.environ.get("GARDEN_BLEND_NEAR", "9"))
ramp.inputs["From Max"].default_value = float(os.environ.get("GARDEN_BLEND_FAR", "16"))
l.new(dist.outputs["Value"], ramp.inputs["Value"])
mix = n.new("ShaderNodeMixShader"); l.new(ramp.outputs["Result"], mix.inputs["Fac"])
l.new(bsdf.outputs["BSDF"], mix.inputs[1]); l.new(emit.outputs["Emission"], mix.inputs[2]); l.new(mix.outputs["Shader"], out.inputs["Surface"])
ground.data.materials.append(m)

# ---------------------------------------------------------------- stone path (winding strip)
verts, faces = [], []
ys = [(-6 + i * 0.25) for i in range(int((10 + 6) / 0.25) + 1)]
for i, y in enumerate(ys):
    cxp = path_x(y)
    verts += [(cxp - PATH_HALF, y, 0.006), (cxp + PATH_HALF, y, 0.006)]
    if i: faces.append((2 * i - 2, 2 * i - 1, 2 * i + 1, 2 * i))
me = bpy.data.meshes.new("path"); me.from_pydata(verts, [], faces); me.update()
path = bpy.data.objects.new("path", me); placed.objects.link(path)
uvl = me.uv_layers.new()
for poly in me.polygons:
    for li in poly.loop_indices:
        vco = me.vertices[me.loops[li].vertex_index].co
        uvl.data[li].uv = ((vco.x - path_x(vco.y) + PATH_HALF) / 1.3, vco.y / 1.3)
stone_src = next(iter(import_asset("stone_pathway").values())).data.materials[0]
path_mat = stone_src.copy(); path_mat.name = "path_stone"
# soften the path edges into the lawn with an alpha falloff driven by U
pn, pl = path_mat.node_tree.nodes, path_mat.node_tree.links
pb = next(x for x in pn if x.type == "BSDF_PRINCIPLED")
uvn = pn.new("ShaderNodeUVMap"); sepu = pn.new("ShaderNodeSeparateXYZ"); pl.new(uvn.outputs["UV"], sepu.inputs[0])
edge = pn.new("ShaderNodeMath"); edge.operation = "PINGPONG"; edge.inputs[1].default_value = 0.5 * (2 * PATH_HALF / 1.3)
pl.new(sepu.outputs["X"], edge.inputs[0])
noise = pn.new("ShaderNodeTexNoise"); noise.inputs["Scale"].default_value = 9
fall = pn.new("ShaderNodeMapRange"); fall.inputs["From Min"].default_value = 0.0; fall.inputs["From Max"].default_value = 0.12
addn = pn.new("ShaderNodeMath"); addn.operation = "MULTIPLY_ADD"; addn.inputs[1].default_value = 0.08
pl.new(noise.outputs["Fac"], addn.inputs[0]); pl.new(edge.outputs["Value"], addn.inputs[2])
pl.new(addn.outputs["Value"], fall.inputs["Value"]); pl.new(fall.outputs["Result"], pb.inputs["Alpha"])
path.data.materials.append(path_mat)

# ---------------------------------------------------------------- set dressing
bench = import_asset("painted_wooden_bench")["painted_wooden_bench"]
place(bench, (-1.85, 1.3, 0), math.radians(205))
tree = next(iter(import_asset("island_tree_02").values()))
place(tree, (3.1, 4.6, 0), math.radians(30), 1.35)
fern = import_asset("fern_02")
for (name, loc, rz, s) in [("fern_02_b", (-2.9, -0.2, 0), 20, 1.0), ("fern_02_c", (2.5, 0.2, 0), 150, 1.1),
                           ("fern_02_b", (-0.9, 2.6, 0), 90, 0.9), ("fern_02_c", (2.2, 3.4, 0), 10, 1.2)]:
    place(fern[name], loc, math.radians(rz), s)
peri = import_asset("periwinkle_plant")
for i, loc in enumerate([(2.6, 3.9), (3.5, 4.0), (2.9, 5.1), (-2.2, 1.9), (-1.4, 1.8), (-3.2, 2.6)]):
    place(list(peri.values())[i % len(peri)], (*loc, 0), random.uniform(0, 6.28), 1.3)

# ---------------------------------------------------------------- scattered grass and flowers (particles on the lawn)
bpy.ops.mesh.primitive_grid_add(x_subdivisions=120, y_subdivisions=140, size=1, location=(0, 0, 0))
lawn = bpy.context.object; lawn.name = "lawn_scatter"; lawn.scale = (16, 18, 1); lawn.location = (0, 2.5, 0)
bpy.ops.object.transform_apply(location=True, scale=True)
for c in list(lawn.users_collection): c.objects.unlink(lawn)
placed.objects.link(lawn)
lawn.data.materials.append(m)
vg_grass = lawn.vertex_groups.new(name="grass"); vg_edge = lawn.vertex_groups.new(name="edge"); vg_flow = lawn.vertex_groups.new(name="flowers")
for vtx in lawn.data.vertices:
    x, y = vtx.co.x, vtx.co.y
    dpath = abs(x - path_x(y))
    # keep the path and the character's spot clear; fade density far from camera (particles get expensive)
    clear = max(0.0, min(1.0, (dpath - PATH_HALF + 0.05) / 0.25))
    spot = min(1.0, (Vector((x, y)) - BUNNY_SPOT.xy).length / 0.6)
    far = max(0.15, 1.0 - max(0.0, (Vector((x, y)) - CAM_LOC.xy).length - 6) / 10)
    obstacles = [(-1.85, 1.3, 0.75), (3.1, 4.6, 0.8)]
    occ = min([1.0] + [min(1.0, (Vector((x, y)) - Vector((ox, oy))).length / r) for ox, oy, r in obstacles])
    wgt = clear * spot * far * occ
    vg_grass.add([vtx.index], wgt, "REPLACE")
    e = max(0.0, 1.0 - abs(dpath - PATH_HALF - 0.05) / 0.22) * spot
    vg_edge.add([vtx.index], e, "REPLACE")
    vg_flow.add([vtx.index], wgt * (0.4 + 0.6 * (0.5 + 0.5 * math.sin(x * 1.7 + y * 0.9))), "REPLACE")


def instance_collection(name, objs):
    col = bpy.data.collections.new(name)
    for o in objs:
        d = o.copy(); d.location = (0, 0, 0); d.rotation_euler = (0, 0, 0); col.objects.link(d)
    return col


gm1, gm2, gb = import_asset("grass_medium_01"), import_asset("grass_medium_02"), import_asset("grass_bermuda_01")
grass_col = instance_collection("grass_set", [o for k, o in gm1.items() if "LOD0" in k] + list(gm2.values()) +
                                [o for k, o in gb.items() if "medium" in k or "tall" in k or "large" in k])
fl_col = instance_collection("flower_set", list(import_asset("dandelion_01").values())[:3] + list(import_asset("celandine_01").values()) +
                             list(import_asset("flower_gazania").values())[:5])


def scatter(name, col, count, group, size, size_rand=0.35):
    ps_mod = lawn.modifiers.new(name, "PARTICLE_SYSTEM"); ps = ps_mod.particle_system; st = ps.settings
    st.type = "HAIR"; st.use_advanced_hair = True; st.count = count; st.hair_length = 1
    st.render_type = "COLLECTION"; st.instance_collection = col; st.use_collection_pick_random = True
    st.particle_size = size; st.size_random = size_rand; st.use_rotations = True; st.rotation_mode = "OB_Z"
    st.phase_factor_random = 2.0; st.use_rotation_instance = True
    st.distribution = "RAND"; st.use_even_distribution = True
    ps.vertex_group_density = group; ps.seed = random.randint(0, 9999)


q = 1.0 if MODE == "final" else float(os.environ.get("GARDEN_PREVIEW_Q", "0.6"))
scatter("grass", grass_col, int(60000 * q), "grass", 1.2)
scatter("edge", grass_col, int(9000 * q), "edge", 1.05)
scatter("flowers", fl_col, int(3200 * q), "flowers", 1.25)

# hide the source library from rendering
bpy.data.collections["library"].hide_render = True; bpy.data.collections["library"].hide_viewport = True

# ---------------------------------------------------------------- camera
cam_data = bpy.data.cameras.new("cam"); cam_data.lens = LENS; cam_data.sensor_width = 36; cam_data.sensor_fit = "AUTO"
cam_data.dof.use_dof = True; cam_data.dof.focus_distance = (BUNNY_SPOT - CAM_LOC).length; cam_data.dof.aperture_fstop = 4.0
cam = bpy.data.objects.new("cam", cam_data); scene.collection.objects.link(cam); scene.camera = cam
cam.location = CAM_LOC
cam.rotation_euler = (CAM_AIM - CAM_LOC).to_track_quat("-Z", "Y").to_euler()
bpy.context.view_layer.update()
fwd = cam.matrix_world.to_quaternion() @ Vector((0, 0, -1))
P("CAMERA_WORLD", tuple(round(c, 4) for c in cam.matrix_world.translation), "FWD", tuple(round(c, 4) for c in fwd), "LENS", LENS)
P("BUNNY_SPOT_BLENDER", tuple(BUNNY_SPOT))

# ---------------------------------------------------------------- render settings
s = scene
s.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
for kind in ("OPTIX", "CUDA"):
    try:
        prefs.compute_device_type = kind
        prefs.refresh_devices()
        if any(d.type == kind for d in prefs.devices):
            for d in prefs.devices: d.use = d.type == kind
            s.cycles.device = "GPU"; P("DEVICE", kind); break
    except Exception as e:
        P("device", kind, e)
s.cycles.samples = 200 if MODE == "final" else 48
s.cycles.use_adaptive_sampling = True; s.cycles.adaptive_threshold = 0.02
s.cycles.use_denoising = True; s.cycles.max_bounces = 6
s.render.use_simplify = True; s.cycles.texture_limit_render = "2048"
s.view_settings.view_transform = "AgX"; s.view_settings.look = os.environ.get("GARDEN_LOOK", "AgX - Medium High Contrast")
s.view_settings.exposure = float(os.environ.get("GARDEN_EXPOSURE", "0.8"))
s.render.image_settings.file_format = "JPEG"; s.render.image_settings.quality = 92
pct = 100 if MODE == "final" else 50
for tag, rx, ry in [("16x9", 1920, 1080), ("9x16", 1080, 1920)]:
    if MODE != "final" and tag == "9x16" and not os.environ.get("GARDEN_TALL"):
        continue
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = rx, ry, pct
    s.render.filepath = os.path.join(OUT, f"garden_backdrop_{tag}.jpg")
    bpy.ops.render.render(write_still=True)
    P("WROTE", s.render.filepath)
