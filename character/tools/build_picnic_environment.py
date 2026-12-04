"""Export the supplied static picnic scene as a web-ready, textured GLB.

Usage:
  blender --background --python build_picnic_environment.py -- SOURCE.blend OUTPUT.glb

The source blend is opened read-only and is never saved. Repeated particle foliage is reduced
in-memory for real-time rendering, used textures are resized in-memory, and both are exported
to the GLB. Run gltf.mjs optimize-scene on the output to batch foliage into GPU instances,
WebP-compress textures, and meshopt-compress geometry.
"""

from __future__ import annotations

import sys
from array import array
from pathlib import Path

import bpy


def arguments() -> tuple[Path, Path]:
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    if len(args) != 2:
        raise SystemExit("expected SOURCE.blend OUTPUT.glb after --")
    source, output = map(Path, args)
    if not source.is_file():
        raise SystemExit(f"source file does not exist: {source}")
    output.parent.mkdir(parents=True, exist_ok=True)
    return source, output


def shrink_used_textures(max_edge: int = 1024) -> list[tuple[str, tuple[int, int], tuple[int, int]]]:
    resized = []
    for image in bpy.data.images:
        if image.users == 0 or image.source not in {"FILE", "GENERATED"}:
            continue
        width, height = (int(v) for v in image.size)
        edge = max(width, height)
        if edge <= max_edge or min(width, height) <= 0:
            continue
        scale = max_edge / edge
        new_size = (max(1, round(width * scale)), max(1, round(height * scale)))
        image.scale(*new_size)
        resized.append((image.name, (width, height), new_size))
    return resized


def reduce_particle_density() -> tuple[int, int]:
    before = after = 0
    for emitter in bpy.data.objects:
        for system in emitter.particle_systems:
            settings = system.settings
            before += settings.count
            if emitter.name == "Terrain":
                # Keep enough repeated ground cover to read as meadow without exporting tens
                # of thousands of duplicate grass meshes.
                settings.count = max(80, round(settings.count * 0.75))
            elif settings.render_type == "OBJECT" and settings.instance_object:
                # The source scatters 1,000 copies per tree emitter across many overlapping
                # emitters. A few percent retains the grove silhouette at web viewing scale.
                settings.count = max(100, round(settings.count * 0.75))
            after += settings.count
    return before, after


def make_leaf_material_exportable() -> None:
    # The supplied alpha cards route opacity through a custom shader group that the glTF
    # exporter cannot represent. Wire the original image straight to Principled so the
    # leaves remain cut out rather than exporting as opaque rectangles.
    material = bpy.data.materials.get("Leaf")
    if not material or not material.use_nodes or not material.node_tree:
        return
    image = next((n.image for n in material.node_tree.nodes if n.type == "TEX_IMAGE" and n.image), None)
    if not image:
        return
    nodes = material.node_tree.nodes
    nodes.clear()
    output = nodes.new("ShaderNodeOutputMaterial")
    principled = nodes.new("ShaderNodeBsdfPrincipled")
    principled.inputs["Roughness"].default_value = 0.82
    image_node = nodes.new("ShaderNodeTexImage")
    image_node.image = image
    links = material.node_tree.links
    links.new(image_node.outputs["Color"], principled.inputs["Base Color"])
    links.new(image_node.outputs["Alpha"], principled.inputs["Alpha"])
    links.new(principled.outputs["BSDF"], output.inputs["Surface"])
    material.diffuse_color = (0.8, 0.8, 0.8, 1)
    if hasattr(material, "surface_render_method"):
        material.surface_render_method = "DITHERED"


def make_picnic_materials_gltf_compatible() -> None:
    # The original blanket uses a procedural shader mix. Bake the recognizable gingham design
    # into a small local texture so it survives conversion to real-time PBR.
    width = height = 512
    cell = 64
    pixels = array("f")
    red = (0.68, 0.12, 0.13)
    cream = (0.96, 0.91, 0.83)
    for y in range(height):
        for x in range(width):
            color = red if ((x // cell) + (y // cell)) % 2 == 0 else cream
            # Fine woven variation avoids a perfectly flat digital checker.
            shade = 0.975 + 0.025 * ((x * 13 + y * 7) % 11) / 10
            pixels.extend((color[0] * shade, color[1] * shade, color[2] * shade, 1.0))
    image = bpy.data.images.new("Picnic_Gingham_512", width=width, height=height, alpha=False)
    image.pixels.foreach_set(pixels)
    image.pack()

    cloth = bpy.data.materials.new("Picnic_Gingham_Cloth")
    cloth.use_nodes = True
    cloth_nodes = cloth.node_tree.nodes
    cloth_nodes.clear()
    output = cloth_nodes.new("ShaderNodeOutputMaterial")
    principled = cloth_nodes.new("ShaderNodeBsdfPrincipled")
    principled.inputs["Roughness"].default_value = 0.92
    tex = cloth_nodes.new("ShaderNodeTexImage")
    tex.image = image
    cloth.node_tree.links.new(tex.outputs["Color"], principled.inputs["Base Color"])
    cloth.node_tree.links.new(principled.outputs["BSDF"], output.inputs["Surface"])
    rug = bpy.data.objects.get("Rug")
    if rug and rug.type == "MESH":
        rug.data.materials.clear()
        rug.data.materials.append(cloth)

    # The source chair cloth uses a procedural weave that is not PBR-exportable. Recreate its
    # verified blue-and-ivory stripe pattern as a compact texture on the same supplied mesh.
    stripe_pixels = array("f")
    blue = (0.12, 0.35, 0.62)
    ivory = (0.94, 0.92, 0.86)
    for y in range(height):
        for x in range(width):
            color = blue if (x // cell) % 2 == 0 else ivory
            stripe_pixels.extend((*color, 1.0))
    stripe_image = bpy.data.images.new("Picnic_Chair_Stripes_512", width=width, height=height, alpha=False)
    stripe_image.pixels.foreach_set(stripe_pixels)
    stripe_image.pack()
    chair_cloth = bpy.data.materials.new("Picnic_Chair_Stripes")
    chair_cloth.use_nodes = True
    chair_cloth_nodes = chair_cloth.node_tree.nodes
    chair_cloth_nodes.clear()
    chair_output = chair_cloth_nodes.new("ShaderNodeOutputMaterial")
    chair_bsdf = chair_cloth_nodes.new("ShaderNodeBsdfPrincipled")
    chair_bsdf.inputs["Roughness"].default_value = 0.86
    chair_tex = chair_cloth_nodes.new("ShaderNodeTexImage")
    chair_tex.image = stripe_image
    chair_cloth.node_tree.links.new(chair_tex.outputs["Color"], chair_bsdf.inputs["Base Color"])
    chair_cloth.node_tree.links.new(chair_bsdf.outputs["BSDF"], chair_output.inputs["Surface"])
    chair_mesh = bpy.data.objects.get("Plane.003")
    if chair_mesh and chair_mesh.type == "MESH":
        chair_mesh.data.materials.clear()
        chair_mesh.data.materials.append(chair_cloth)

    # Waterfall and stream materials are shader-mixed procedurally in the source file, so the
    # GLB exporter turns the waterfall into an opaque gray sheet. Use compatible translucent
    # PBR water while preserving the supplied waterfall geometry and stream surface.
    for material_name, color, alpha, roughness in (
        ("WaterFall", (0.32, 0.63, 0.78, 1.0), 0.58, 0.22),
        ("Water", (0.16, 0.48, 0.65, 1.0), 0.12, 0.16),
    ):
        material = bpy.data.materials.get(material_name)
        if not material:
            continue
        material.use_nodes = True
        material.node_tree.nodes.clear()
        out = material.node_tree.nodes.new("ShaderNodeOutputMaterial")
        bsdf = material.node_tree.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.inputs["Base Color"].default_value = color
        bsdf.inputs["Alpha"].default_value = alpha
        bsdf.inputs["Roughness"].default_value = roughness
        material.node_tree.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        if hasattr(material, "surface_render_method"):
            material.surface_render_method = "DITHERED"


def select_renderable_objects() -> None:
    # Display-type WIRE meshes in this file are editor collision/bounds helpers. They are not
    # present in the rendered source scene, but a full GLB export turns them into solid cubes.
    for obj in list(bpy.data.objects):
        if obj.display_type == "WIRE":
            bpy.data.objects.remove(obj, do_unlink=True)


def main() -> None:
    source, output = arguments()
    bpy.ops.wm.open_mainfile(filepath=str(source))
    particle_counts = reduce_particle_density()
    resized = shrink_used_textures()
    make_leaf_material_exportable()
    make_picnic_materials_gltf_compatible()
    select_renderable_objects()

    bpy.ops.export_scene.gltf(
        filepath=str(output),
        export_format="GLB",
        use_selection=False,
        export_image_format="AUTO",
        export_jpeg_quality=82,
        export_materials="EXPORT",
        export_cameras=False,
        export_lights=False,
        export_animations=False,
        export_skins=False,
        export_apply=False,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
        export_draco_mesh_compression_enable=False,
    )

    print(f"PICNIC_SOURCE={source}")
    print(f"PICNIC_OUTPUT={output}")
    print(f"PICNIC_OBJECTS={len(bpy.context.scene.objects)}")
    print(f"PICNIC_MATERIALS={len(bpy.data.materials)}")
    print(f"PICNIC_IMAGES_RESIZED={len(resized)}")
    print(f"PICNIC_PARTICLE_COUNTS={particle_counts[0]}->{particle_counts[1]}")
    for name, old, new in resized:
        print(f"TEXTURE {name}: {old[0]}x{old[1]} -> {new[0]}x{new[1]}")
    print(f"PICNIC_OUTPUT_BYTES={output.stat().st_size}")


if __name__ == "__main__":
    main()
