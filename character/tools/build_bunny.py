"""Build the animated Mini Bunny from the untouched supplied BLEND."""
import bpy, math, os
from mathutils import Vector, Quaternion

SRC = r"B:\smile\character\incoming\minibunny-supplied\blend\blend\bunny_blend.blend"
OUT = os.environ.get("SMILE_BUNNY_OUT") or r"B:\smile\frontend\apps\character-lab\public\assets\character\bunny\mini_bunny.glb"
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
    # ---- Expressive dances and gestures, posed in plain viewer-space directions ----
    # The bunny faces Blender -Y (towards the viewer). R limbs are on +X (screen right).
    UP, FWD, RIGHT = Vector((0, 0, 1)), Vector((0, -1, 0)), Vector((1, 0, 0))
    def local_q(bn, rots):
        inv = rig.data.bones[prefix + bn].matrix_local.to_3x3().inverted()
        q = Quaternion()
        for axis, ang in rots:
            q = Quaternion(inv @ axis, ang) @ q
        return q
    # direction helpers (angles in radians)
    def raiseR(a): return [(FWD, a)]
    def raiseL(a): return [(FWD, -a)]
    def armsR(up, fwd=0): return [(FWD, up), (UP, -fwd)]
    def armsL(up, fwd=0): return [(FWD, -up), (UP, fwd)]
    def lean(side=0, fwd=0, turn=0): return [(FWD, -side), (RIGHT, fwd), (UP, turn)]
    def knee(a): return [(RIGHT, -a)]
    def move(name, loop, keys):
        """keys: (frame, {bone: [(world_axis, angle)...] | 'loc': (x, y, z) world | 'spin': angle})"""
        if rig.mode != 'OBJECT': bpy.ops.object.mode_set(mode='OBJECT')
        bpy.context.view_layer.objects.active = rig
        rig.animation_data_create(); act = bpy.data.actions.new(prefix + name); rig.animation_data.action = act
        used = sorted({k for _, p in keys for k in p if k not in ('loc', 'spin')} | {'Root'})
        root_inv = rig.data.bones[prefix + 'Root'].matrix_local.to_3x3().inverted()
        prev = {}
        for frame, pose in keys:
            for bn in used:
                pb = rig.pose.bones[prefix + bn]; pb.rotation_mode = 'XYZ'
                q = local_q(bn, pose.get(bn, []))
                e = q.to_euler('XYZ', prev[bn]) if bn in prev else q.to_euler('XYZ')
                if bn == 'Root':
                    e.y = pose.get('spin', 0.0)  # Root's local Y is up: key the full turn so it never wraps
                prev[bn] = e.copy(); pb.rotation_euler = e
                pb.keyframe_insert(data_path='rotation_euler', frame=frame, group=prefix + bn)
            root = rig.pose.bones[prefix + 'Root']
            root.location = root_inv @ Vector(pose.get('loc', (0, 0, 0)))
            root.keyframe_insert(data_path='location', frame=frame, group=prefix + 'Root')
        act.frame_end = keys[-1][0]; act.use_fake_user = True
        all_actions.append((act, name, loop, keys[-1][0], rig))
    N = {}  # neutral pose
    # 1) Hop dance: bouncy beat with alternating arm pumps, ear flops and a tail wag (loop, 2 s)
    crouch = lambda s: {'loc': (0, 0, -.12), 'Spine': lean(fwd=.08, side=s * .04), 'UpperArm_R': raiseR(.35), 'UpperArm_L': raiseL(.35), 'Ear_L': [(RIGHT, .14)], 'Ear_R': [(RIGHT, .14)], 'Tail': [(FWD, 0)]}
    move('dance_hop', True, [
        (1, crouch(0)),
        (7, {'loc': (0, 0, .55), 'Spine': lean(side=.1), 'UpperArm_R': raiseR(1.7), 'Forearm_R': raiseR(.4), 'UpperArm_L': raiseL(.25), 'Ear_L': [(RIGHT, -.28)], 'Ear_R': [(RIGHT, -.22)], 'Tail': [(FWD, .45)], 'Head': lean(side=-.1)}),
        (13, crouch(1)),
        (19, {'loc': (0, 0, .55), 'Spine': lean(side=-.1), 'UpperArm_L': raiseL(1.7), 'Forearm_L': raiseL(.4), 'UpperArm_R': raiseR(.25), 'Ear_L': [(RIGHT, -.22)], 'Ear_R': [(RIGHT, -.28)], 'Tail': [(FWD, -.45)], 'Head': lean(side=.1)}),
        (25, crouch(-1)),
        (31, {'loc': (0, 0, .6), 'Spine': lean(turn=.3), 'UpperArm_R': raiseR(1.3), 'UpperArm_L': raiseL(1.3), 'Ear_L': [(RIGHT, -.3)], 'Ear_R': [(RIGHT, -.3)], 'Tail': [(FWD, .45)], 'Head': lean(turn=-.15)}),
        (37, crouch(1)),
        (43, {'loc': (0, 0, .6), 'Spine': lean(turn=-.3), 'UpperArm_R': raiseR(1.3), 'UpperArm_L': raiseL(1.3), 'Ear_L': [(RIGHT, -.3)], 'Ear_R': [(RIGHT, -.3)], 'Tail': [(FWD, -.45)], 'Head': lean(turn=.15)}),
        (49, crouch(0)),
    ])
    # 2) Side shuffle: hop-steps right and left with knee lifts and swinging arms (loop, 2 s)
    def step(x, z, kneeL=0, kneeR=0, swing=1):
        return {'loc': (x, 0, z), 'Hips': lean(turn=.18 * swing), 'Spine': lean(side=-.08 * swing), 'Thigh_L': knee(kneeL), 'LowerLeg_L': [(RIGHT, kneeL * .9)],
                'Thigh_R': knee(kneeR), 'LowerLeg_R': [(RIGHT, kneeR * .9)], 'UpperArm_R': armsR(.5, .55 * swing), 'UpperArm_L': armsL(.5, -.55 * swing),
                'Head': lean(side=.1 * swing), 'Ear_L': [(FWD, .12 * swing)], 'Ear_R': [(FWD, .12 * swing)], 'Tail': [(FWD, .35 * swing)]}
    move('dance_shuffle', True, [
        (1, step(0, 0, swing=0)), (7, step(.45, .22, kneeL=.6, swing=1)), (13, step(.55, 0, swing=.6)), (19, step(.3, .22, kneeR=.6, swing=-1)),
        (25, step(0, 0, swing=0)), (31, step(-.45, .22, kneeR=.6, swing=-1)), (37, step(-.55, 0, swing=-.6)), (43, step(-.3, .22, kneeL=.6, swing=1)),
        (49, step(0, 0, swing=0)),
    ])
    # 3) Wiggle: hip wiggle with a big tail wag and swaying ears (loop, 1 s)
    def wig(s):
        return {'loc': (0, 0, -.05 if s == 0 else .02), 'Hips': lean(side=.16 * s, turn=.12 * s), 'Spine': lean(side=-.12 * s), 'Head': lean(side=.08 * s),
                'UpperArm_R': armsR(.55, .35), 'Forearm_R': raiseR(.5), 'UpperArm_L': armsL(.55, .35), 'Forearm_L': raiseL(.5),
                'Tail': [(FWD, .7 * s)], 'Ear_L': [(FWD, .18 * s)], 'Ear_R': [(FWD, .18 * s)]}
    move('dance_wiggle', True, [(1, wig(1)), (7, wig(0)), (13, wig(-1)), (19, wig(0)), (25, wig(1))])
    # 4) Sing sway: gentle side-to-side with open arms (loop, 2 s)
    def sway(s, lift=0):
        return {'loc': (0, 0, lift), 'Spine': lean(side=.08 * s), 'Head': lean(side=-.12 * s), 'UpperArm_R': armsR(.55 + .1 * s, .3), 'UpperArm_L': armsL(.55 - .1 * s, .3),
                'Ear_L': [(FWD, .1 * s)], 'Ear_R': [(FWD, .1 * s)], 'Tail': [(FWD, .2 * s)]}
    move('sway_sing', True, [(1, sway(0)), (13, sway(1)), (25, sway(0, .05)), (37, sway(-1)), (49, sway(0))])
    # 5) Spin: anticipation crouch, a hopping full turn with arms out, soft landing (1.5 s)
    out = lambda a: {'UpperArm_R': raiseR(a), 'UpperArm_L': raiseL(a)}
    move('spin', False, [
        (1, {}), (6, {'loc': (0, 0, -.18), 'Spine': lean(fwd=.12), **out(.2), 'Ear_L': [(RIGHT, .2)], 'Ear_R': [(RIGHT, .2)]}),
        (10, {'loc': (0, 0, .5), 'spin': math.pi / 2, **out(1.3), 'Ear_L': [(RIGHT, -.3)], 'Ear_R': [(RIGHT, -.3)]}),
        (14, {'loc': (0, 0, .7), 'spin': math.pi, **out(1.45), 'Ear_L': [(FWD, .3)], 'Ear_R': [(FWD, -.3)]}),
        (18, {'loc': (0, 0, .5), 'spin': 3 * math.pi / 2, **out(1.3), 'Ear_L': [(RIGHT, -.2)], 'Ear_R': [(RIGHT, -.2)]}),
        (22, {'loc': (0, 0, -.12), 'spin': 2 * math.pi, 'Spine': lean(fwd=.1), **out(.6), 'Ear_L': [(RIGHT, .35)], 'Ear_R': [(RIGHT, .35)]}),
        (28, {'loc': (0, 0, .03), 'spin': 2 * math.pi, **out(.3), 'Ear_L': [(RIGHT, -.12)], 'Ear_R': [(RIGHT, -.12)]}),
        (36, {'spin': 2 * math.pi}),
    ])
    # 6) Happy jump: big crouch, arms-up leap with knees tucked, squashy landing (1.3 s)
    move('happy_jump', False, [
        (1, {}), (7, {'loc': (0, 0, -.3), 'Spine': lean(fwd=.2), **out(.1), 'Ear_L': [(RIGHT, .25)], 'Ear_R': [(RIGHT, .25)]}),
        (13, {'loc': (0, 0, 1.1), 'Spine': lean(fwd=-.1), **out(2.3), 'Forearm_R': raiseR(.3), 'Forearm_L': raiseL(.3), 'Thigh_L': knee(.45), 'Thigh_R': knee(.45), 'LowerLeg_L': [(RIGHT, .5)], 'LowerLeg_R': [(RIGHT, .5)], 'Ear_L': [(RIGHT, -.4)], 'Ear_R': [(RIGHT, -.4)], 'Tail': [(FWD, .3)]}),
        (19, {'loc': (0, 0, .4), **out(1.5), 'Ear_L': [(RIGHT, -.1)], 'Ear_R': [(RIGHT, -.1)]}),
        (22, {'loc': (0, 0, -.2), 'Spine': lean(fwd=.12), **out(.5), 'Ear_L': [(RIGHT, .35)], 'Ear_R': [(RIGHT, .35)]}),
        (27, {'loc': (0, 0, .03), **out(.25), 'Ear_L': [(RIGHT, -.1)], 'Ear_R': [(RIGHT, -.1)]}), (32, {}),
    ])
    # 7) Ear wiggle: playful alternating ears with a head tilt (1.5 s)
    ew = lambda s: {'Ear_L': [(RIGHT, .4 * s)], 'Ear_R': [(RIGHT, -.35 * s)], 'Head': lean(side=.08 * s), 'Tail': [(FWD, .3 * s)]}
    move('ear_wiggle', False, [(1, {}), (5, ew(1)), (9, ew(-1)), (13, ew(1)), (17, ew(-1)), (21, ew(1)),
                               (28, {'Ear_L': [(FWD, .3)], 'Ear_R': [(FWD, -.3)], 'Head': lean(fwd=-.05)}), (36, {})])
    # 8) Clap: paws meet in front of the chest four times with a little bounce (1.7 s)
    def clp(closed, z=0):
        f = 1.62 if closed else .85
        return {'loc': (0, 0, z), 'UpperArm_R': armsR(.55, f), 'Forearm_R': raiseR(.35), 'UpperArm_L': armsL(.55, f), 'Forearm_L': raiseL(.35),
                'Ear_L': [(RIGHT, -.1 if closed else .05)], 'Ear_R': [(RIGHT, -.1 if closed else .05)], 'Head': lean(fwd=-.04)}
    move('clap', False, [(1, {}), (6, clp(False)), (10, clp(True, .06)), (14, clp(False)), (18, clp(True, .06)), (22, clp(False)), (26, clp(True, .06)),
                         (30, clp(False)), (34, clp(True, .06)), (40, {})])
    # 9) Cheer: both arms up, waving side to side with bouncy hops (1.5 s)
    def chr_(s, z):
        return {'loc': (0, 0, z), 'Spine': lean(side=.1 * s), 'UpperArm_R': raiseR(1.7), 'Forearm_R': raiseR(.25 * s), 'UpperArm_L': raiseL(1.7), 'Forearm_L': raiseL(-.25 * s),
                'Ear_L': [(RIGHT, -.25)], 'Ear_R': [(RIGHT, -.25)], 'Tail': [(FWD, .4 * s)], 'Head': lean(fwd=-.08)}
    move('cheer', False, [(1, {}), (6, chr_(0, .35)), (12, chr_(1, 0)), (18, chr_(-1, .35)), (24, chr_(1, 0)), (30, {**out(1.0), 'loc': (0, 0, .05)}), (36, {})])
    # 10) Bow: a polite thank-you bow (1.8 s)
    bowp = {'Spine': lean(fwd=.22), 'Chest': lean(fwd=.22), 'Neck': lean(fwd=.3), 'UpperArm_R': armsR(.1, .35), 'UpperArm_L': armsL(.1, .35), 'Ear_L': [(RIGHT, .45)], 'Ear_R': [(RIGHT, .45)]}
    move('bow', False, [(1, {}), (12, bowp), (26, bowp), (44, {})])
    # 11) Big wave: arm high, waving forearm, friendly head tilt (1.7 s)
    def wv(s):
        return {'UpperArm_R': raiseR(2.15), 'Forearm_R': raiseR(.45 * s), 'Head': lean(side=-.1), 'Ear_L': [(FWD, .12)], 'Ear_R': [(FWD, .12)], 'Spine': lean(side=-.05)}
    move('wave_big', False, [(1, {}), (8, wv(0)), (12, wv(1)), (16, wv(-1)), (20, wv(1)), (24, wv(-1)), (28, wv(1)), (32, wv(0)), (40, {})])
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

if os.environ.get("SMILE_BUNNY_AXES"):
    r1=bpy.data.objects['B1_Rig']
    for b in r1.data.bones:
        m=b.matrix_local.to_3x3()
        print('AXES',b.name,'X',tuple(round(v,2) for v in m.col[0]),'Y',tuple(round(v,2) for v in m.col[1]),'Z',tuple(round(v,2) for v in m.col[2]))
bpy.ops.export_scene.gltf(filepath=OUT,export_format='GLB',export_animations=True,export_animation_mode='ACTIONS',export_skins=True,export_morph=True,export_materials='EXPORT',export_image_format='AUTO',export_apply=True,export_yup=True,export_frame_range=True,export_force_sampling=True)
print('EXPORTED',OUT,'actions',len(all_actions),'meshes',sum(1 for o in scene.objects if o.type=='MESH'))
