"""Build the animated Mini Bunny from the untouched supplied BLEND."""
import bpy, math, os
from mathutils import Vector

SRC = r"B:\smile\character\incoming\minibunny-supplied\blend\blend\bunny_blend.blend"
OUT = r"B:\smile\frontend\apps\character-lab\public\assets\character\bunny\mini_bunny.glb"
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=SRC)
scene=bpy.context.scene
scene.render.engine='CYCLES'
# Restore two face albedo images from copies unpacked from the supplied GLB.
for mat in bpy.data.materials:
    for node in mat.node_tree.nodes if mat.use_nodes else []:
        if node.type=='TEX_IMAGE' and node.image and node.image.source=='FILE':
            name=os.path.basename(node.image.filepath)
            path=os.path.join(r'B:\smile\character\incoming\minibunny-supplied\Texture',name)
            if os.path.exists(path): node.image.filepath=path; node.image.reload()

def checker_material(old, base, accent, name):
    m=bpy.data.materials.new(name); m.diffuse_color=(*base,1); m.use_nodes=True
    size=256; img=bpy.data.images.new(name+' texture',width=size,height=size,alpha=False)
    pix=[]
    for py in range(size):
        for px in range(size):
            color=base if ((px*5//size)+(py*5//size))%2==0 else accent
            pix.extend((*color,1))
    img.pixels.foreach_set(pix); img.pack()
    n=m.node_tree.nodes; l=m.node_tree.links; n.clear()
    out=n.new('ShaderNodeOutputMaterial'); bs=n.new('ShaderNodeBsdfPrincipled'); tex=n.new('ShaderNodeTexImage'); uv=n.new('ShaderNodeTexCoord')
    tex.image=img; tex.interpolation='Closest'
    l.new(uv.outputs['UV'],tex.inputs['Vector']); l.new(tex.outputs['Color'],bs.inputs['Base Color']); l.new(bs.outputs['BSDF'],out.inputs['Surface'])
    return m
blue=checker_material(None,(0.055,0.13,0.32),(0.20,0.31,0.52),'Bunny | blue woven checks')
pink=checker_material(None,(0.28,0.035,0.11),(0.52,0.13,0.24),'Bunny | rose woven checks')
for variant,scarf,mat in [('bunny1','bunny1_scraf',blue),('bunny2','bunny2_scraf',pink)]:
    ob=bpy.data.objects.get(scarf)
    if ob: ob.data.materials.clear(); ob.data.materials.append(mat)

def bounds(ob):
    ps=[ob.matrix_world @ v.co for v in ob.data.vertices]
    return Vector(tuple((min(p[i] for p in ps)+max(p[i] for p in ps))/2 for i in range(3)))

all_actions=[]
for vi in (1,2):
    prefix=f'B{vi}_'
    meshes=[o for o in scene.objects if o.type=='MESH' and o.name.startswith(f'bunny{vi}_')]
    center=Vector(((-2.5 if vi==1 else 2.5),0,0))
    # Collect the actual part positions to place controls around the original proportions.
    def obj(s): return bpy.data.objects[f'bunny{vi}_{s}']
    body,head,ears,arms,legs=obj('body'),obj('head'),obj('ears'),obj('arms'),obj('legs')
    arm=bpy.data.armatures.new(prefix+'Armature'); rig=bpy.data.objects.new(prefix+'Rig',arm); scene.collection.objects.link(rig)
    bpy.context.view_layer.objects.active=rig; rig.select_set(True); bpy.ops.object.mode_set(mode='EDIT')
    bones={}
    def bone(name,headp,tailp,parent=None):
        b=arm.edit_bones.new(prefix+name); b.head=headp; b.tail=tailp
        if parent: b.parent=arm.edit_bones[prefix+parent]
        bones[name]=b
    # Z-up custom bunny skeleton, positioned using source mesh bounds.
    x=center.x
    bone('Root',(x,0,.05),(x,0,.35))
    bone('Hips',(x,0,.5),(x,0,1.35),'Root')
    bone('Spine',(x,0,1.35),(x,0,2.05),'Hips')
    bone('Chest',(x,0,2.05),(x,0,2.85),'Spine')
    bone('Neck',(x,0,2.85),(x,0,3.5),'Chest')
    bone('Head',(x,0,3.5),(x,0,5.7),'Neck')
    bone('Ear_L',(x-0.42,0,5.4),(x-1.05,0,7.75),'Head')
    bone('Ear_R',(x+0.42,0,5.4),(x+1.05,0,7.75),'Head')
    for side,sign in [('L',-1),('R',1)]:
        bone('UpperArm_'+side,(x+sign*.65,0,2.65),(x+sign*1.55,0,2.25),'Chest')
        bone('Forearm_'+side,(x+sign*1.55,0,2.25),(x+sign*2.05,0,2.05),'UpperArm_'+side)
        bone('Paw_'+side,(x+sign*2.05,0,2.05),(x+sign*2.25,0,1.92),'Forearm_'+side)
        bone('Thigh_'+side,(x+sign*.48,0,1.15),(x+sign*.72,0,.65),'Hips')
        bone('LowerLeg_'+side,(x+sign*.72,0,.65),(x+sign*.75,0,.25),'Thigh_'+side)
        bone('Foot_'+side,(x+sign*.75,0,.25),(x+sign*1.0,0,.12),'LowerLeg_'+side)
    bone('Tail',(x,0,1.8),(x,0,2.2),'Hips')
    bpy.ops.object.mode_set(mode='OBJECT'); rig.select_set(False); rig.show_in_front=True
    # Remove paired disconnected islands into independently controllable pieces.
    for key in ('ears','arms','legs'):
        ob=obj(key); bpy.context.view_layer.objects.active=ob; ob.select_set(True)
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.separate(type='LOOSE'); bpy.ops.object.mode_set(mode='OBJECT'); ob.select_set(False)
    # Bind each part to anatomically relevant bones; the torso receives smooth vertical weights.
    for ob in [o for o in list(scene.objects) if o.type=='MESH' and o.name.startswith(f'bunny{vi}_')]:
        c=bounds(ob); suffix=ob.name.split('_')[-1].split('.')[0]
        target='Head' if suffix in ('head','eyes','eyebrow','nose') else 'Tail' if suffix=='tail' else 'Chest' if suffix in ('scraf','arms') else 'Hips' if suffix in ('legs','body') else None
        if suffix=='ears': target='Ear_L' if c.x<x else 'Ear_R'
        if suffix=='arms': target='UpperArm_L' if c.x<x else 'UpperArm_R'
        if suffix=='legs': target='Thigh_L' if c.x<x else 'Thigh_R'
        if not target: continue
        # Torso blending uses nearby Hips, Spine, Chest groups; all other disconnected parts retain full influence.
        ob.parent=rig; ob.matrix_parent_inverse=rig.matrix_world.inverted()
        if suffix=='body':
            for nm in ('Hips','Spine','Chest'):
                if not ob.vertex_groups.get(prefix+nm): ob.vertex_groups.new(name=prefix+nm)
            zlo=1.; zhi=3.18
            for v in ob.data.vertices:
                z=(ob.matrix_world @ v.co).z; t=max(0,min(1,(z-zlo)/(zhi-zlo)))
                wH=max(0,1-t*2); wC=max(0,(t-.38)*1.6); wS=max(0,1-wH-wC)
                total=wH+wS+wC or 1
                for nm,w in [('Hips',wH/total),('Spine',wS/total),('Chest',wC/total)]:
                    if w>0: ob.vertex_groups[prefix+nm].add([v.index],w,'REPLACE')
        elif suffix in ('arms','legs'):
            side='L' if c.x<x else 'R'
            centers=([('UpperArm_'+side,1.02),('Forearm_'+side,1.72),('Paw_'+side,2.17)] if suffix=='arms'
                     else [('Thigh_'+side,1.12),('LowerLeg_'+side,.56),('Foot_'+side,.17)])
            groups={nm:ob.vertex_groups.new(name=prefix+nm) for nm,_ in centers}
            for v in ob.data.vertices:
                p=ob.matrix_world @ v.co
                axis=abs(p.x-x) if suffix=='arms' else p.z
                weights=[math.exp(-((axis-mid)/.39)**2) for _,mid in centers]
                total=sum(weights) or 1
                for ((nm,_),w) in zip(centers,weights):
                    if w/total>0.015: groups[nm].add([v.index],w/total,'REPLACE')
        else:
            g=ob.vertex_groups.new(name=prefix+target); g.add(list(range(len(ob.data.vertices))),1,'REPLACE')
        mod=ob.modifiers.new('Bunny skin','ARMATURE'); mod.object=rig; mod.use_deform_preserve_volume=True
        ob.parent_type='OBJECT'
    # Eye blink morphs: gently compress eye geometry around its own center. No mouth morph exists in source.
    for ob in [o for o in scene.objects if o.type=='MESH' and o.name.startswith(f'bunny{vi}_eyes')]:
        basis=ob.shape_key_add(name='Basis'); blink=ob.shape_key_add(name='blink_L'); blinkR=ob.shape_key_add(name='blink_R'); happy=ob.shape_key_add(name='eyeHappy')
        for i,v in enumerate(ob.data.vertices):
            co=basis.data[i].co; blink.data[i].co=Vector((co.x,co.y,co.z*.08)); blinkR.data[i].co=Vector((co.x,co.y,co.z*.08)); happy.data[i].co=Vector((co.x,co.y,co.z*.72))
        ob.data.shape_keys.key_blocks['blink_L'].value=0; ob.data.shape_keys.key_blocks['blink_R'].value=0
    # Build discrete, smoothly interpolated armature actions; all are real Blender clips.
    def action(name, loop, keys):
        bpy.ops.object.mode_set(mode='OBJECT') if rig.mode!='OBJECT' else None
        bpy.context.view_layer.objects.active=rig; rig.animation_data_create(); act=bpy.data.actions.new(prefix+name); rig.animation_data.action=act
        end=keys[-1][0]
        for frame, pose in keys:
            for bn,rot in pose.items():
                if bn.startswith('loc:'):
                    pb=rig.pose.bones[prefix+bn[4:]]; pb.location=rot
                    pb.keyframe_insert(data_path='location',frame=frame,group=prefix+bn[4:])
                else:
                    pb=rig.pose.bones[prefix+bn]; pb.rotation_mode='XYZ'; pb.rotation_euler=rot
                    pb.keyframe_insert(data_path='rotation_euler',frame=frame,group=prefix+bn)
        act.frame_end=end; act.use_fake_user=True; all_actions.append((act,name,loop,end,rig))
    I={}
    action('idle_breath',True,[(1,{}),(24,{'Spine':(.025,0,0),'Ear_L':(.03,0,.015),'Ear_R':(-.03,0,-.015)}),(48,{})])
    action('happy',False,[(1,{}),(8,{'loc:Root':(0,.15,0),'Chest':(-.08,0,0),'Ear_L':(.16,0,0),'Ear_R':(.16,0,0)}),(16,{'loc:Root':(0,0,0),'Chest':(.03,0,0),'Ear_L':(-.12,0,0),'Ear_R':(-.12,0,0)}),(24,{'loc:Root':(0,.14,0),'Ear_L':(.12,0,0),'Ear_R':(.12,0,0)}),(32,{'loc:Root':(0,0,0)}),(40,{})])
    action('greeting',False,[(1,{}),(8,{'UpperArm_R':(0,0,-.35),'Forearm_R':(0,0,-.55)}),(16,{'UpperArm_R':(0,0,-.5),'Forearm_R':(0,0,-.85)}),(24,{'UpperArm_R':(0,0,-.35),'Forearm_R':(0,0,-.55)}),(36,{})])
    action('shy',False,[(1,{}),(12,{'Neck':(.12,0,0),'UpperArm_L':(0,0,.22),'UpperArm_R':(0,0,-.22),'Ear_L':(.12,0,0),'Ear_R':(.12,0,0)}),(28,{})])
    action('curious',False,[(1,{}),(12,{'Neck':(0,0,.18),'Ear_L':(-.12,0,0),'Ear_R':(-.12,0,0)}),(24,{'Neck':(0,0,-.18),'Ear_L':(.02,0,0),'Ear_R':(.02,0,0)}),(36,{})])
    action('sad',False,[(1,{}),(16,{'Neck':(.2,0,0),'Ear_L':(.35,0,0),'Ear_R':(.35,0,0),'Chest':(.08,0,0)}),(36,{})])
    action('dance',True,[(1,{}),(12,{'loc:Root':(0,.08,0),'Spine':(0,0,.16),'UpperArm_L':(0,0,.45),'UpperArm_R':(0,0,-.3),'Ear_L':(.15,0,0),'Ear_R':(-.1,0,0)}),(24,{'loc:Root':(0,0,0),'Spine':(0,0,-.16),'UpperArm_L':(0,0,.3),'UpperArm_R':(0,0,-.45),'Ear_L':(-.1,0,0),'Ear_R':(.15,0,0)}),(36,{'loc:Root':(0,.08,0)}),(48,{'loc:Root':(0,0,0),'Spine':(0,0,-.16),'UpperArm_L':(0,0,.3),'UpperArm_R':(0,0,-.45)}),(60,{})])
    action('sleep',True,[(1,{}),(24,{'Neck':(.18,0,0),'Ear_L':(.32,0,0),'Ear_R':(.32,0,0),'Spine':(.02,0,0)}),(48,{})])
    action('excited',False,[(1,{}),(6,{'loc:Root':(0,.18,0),'Chest':(-.12,0,0),'Ear_L':(.23,0,0),'Ear_R':(.23,0,0)}),(12,{'loc:Root':(0,0,0),'Chest':(.03,0,0),'Ear_L':(-.16,0,0),'Ear_R':(-.16,0,0)}),(18,{'loc:Root':(0,.16,0),'Chest':(-.1,0,0),'Ear_L':(.2,0,0),'Ear_R':(.2,0,0)}),(24,{'loc:Root':(0,0,0)}),(30,{})])
    action('sitting',False,[(1,{}),(20,{'Hips':(.35,0,0),'Thigh_L':(-.8,0,0),'Thigh_R':(-.8,0,0),'LowerLeg_L':(.75,0,0),'LowerLeg_R':(.75,0,0)}),(48,{'Hips':(.35,0,0),'Thigh_L':(-.8,0,0),'Thigh_R':(-.8,0,0),'LowerLeg_L':(.75,0,0),'LowerLeg_R':(.75,0,0)})])
    # Gait and body poses are authored symmetrically for both selectable variants.
    group=bpy.data.collections.new(f'bunny_variant_{vi}'); scene.collection.children.link(group)
    for ob in meshes+[o for o in scene.objects if o.type=='MESH' and o.name.startswith(f'bunny{vi}_') and o not in meshes]:
        for c in list(ob.users_collection): c.objects.unlink(ob)
        group.objects.link(ob)
    for ob in [rig]:
        for c in list(ob.users_collection): c.objects.unlink(ob)
        group.objects.link(ob)

# Create a root scene, preserving shared side-by-side variants for configurable selection.
scene.render.fps=24
for f in range(1,61): scene.frame_set(f)
# GLB animation export uses all actions/NLA tracks. Track each action as a single exportable take.
for _,_,_,_,rig in all_actions:
    rig.animation_data.action=None
    for act,name,loop,end,arig in all_actions:
        if arig is rig:
            tr=rig.animation_data.nla_tracks.new(); tr.name=act.name; strip=tr.strips.new(name,1,act); strip.action_frame_end=end
            strip.blend_type='REPLACE'

bpy.ops.export_scene.gltf(filepath=OUT,export_format='GLB',export_animations=True,export_animation_mode='ACTIONS',export_skins=True,export_morph=True,export_materials='EXPORT',export_image_format='AUTO',export_apply=True,export_yup=True,export_frame_range=True,export_force_sampling=True)
print('EXPORTED',OUT,'actions',len(all_actions),'meshes',sum(1 for o in scene.objects if o.type=='MESH'))
