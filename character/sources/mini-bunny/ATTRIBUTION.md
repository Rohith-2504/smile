# Mini Bunny source and build notes

Source model: [Cute Bunny by Minimoku](https://sketchfab.com/3d-models/cute-bunny-7d30845d69c4474ebeddd177df6b7f02), licensed under [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/).

The supplied BLEND remains unchanged at the user-provided archive location. A staging extraction is kept under `character/incoming/minibunny-supplied/` (ignored from version control). The reproducible Blender build is `character/tools/build_bunny.py`; its optimized runtime output is `frontend/apps/character-lab/public/assets/character/bunny/mini_bunny.glb`.

The original source has two visually matched color variants. The exported GLB keeps both; Smile loads only the selected variant. The original face/body atlas textures are embedded in the output, and procedural scarf checks are recreated as PBR base-color materials.
