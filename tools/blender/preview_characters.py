# Contact sheets of costumes, poses and faces. Executed by characters.py when a path is given after "--".
SETS = [('idle', 0, 'f brows head_f1 hair_bun blouse_f skirt_f drape_f pallu cord sash'), ('walk', 4, 'm brows head_m1 hair_bun moustache dhoti_short headcloth'), ('attack1', 10, 'm brows head_e1 hair_short beard_short moustache coat_m cuirass breeches boots belt_leather ruff'), ('guard', 0, 'm brows head_m2 hair_shoulder beard_full moustache dhoti drape_m belt armlets necklace earrings crown'),
        ('talk', 20, 'm brows head_m5 hair_bun moustache dhoti drape_m sash necklace earrings'), ('pray', 0, 'm brows head_m3 robe_monk robe_skirt'), ('sneak', 10, 'f brows head_f1 hair_bun blouse_f skirt_f drape_f'), ('idle', 0, 'm brows head_old hair_shoulder beard_full moustache dhoti drape_m cord'), ('run', 5, 'm brows head_m4 hair_shoulder beard_full moustache dhoti_short headcloth'),
        ('idle', 0, 'f brows head_f2 hair_bun jacket_f skirt_f drape_f pallu necklace armlets_f earrings belt'), ('idle', 0, 'm brows head_e2 hair_shoulder coat_m breeches hose shoes belt_leather'), ('sit', 0, 'm brows head_m3 hair_bun dhoti')]
COVER = {'thigh': ('dhoti', 'dhoti_short', 'skirt_f', 'robe_skirt', 'breeches', 'trousers'), 'torso': ('coat_m', 'tunic_m', 'jacket_f'), 'calf': ('dhoti', 'skirt_f', 'robe_skirt', 'boots', 'trousers'), 'low': ('boots',)}
def expand(names):
    ns = names.split(); k = ns[0]; head = next(n for n in ns if n.startswith('head_')); out = [f'skin_{p}_{k}' for p in ('torso', 'arms', 'thigh', 'calf', 'low', 'handopenL', 'handopenR') if not set(ns) & set(COVER.get(p, ()))]
    return out + [next(q for q in (n, f'{n}_{k}', f'{n}_{head[5:]}') if q in bpy.data.objects) for n in ns[1:]]
TEXD = os.path.join(HERE, '..', '..', 'public', 'assets', 'textures')
for slot, f, al in (('hair', 'hair', True), ('skin', 'skin_map', False), ('eye', 'skin_map', False)):
    if os.path.exists(os.path.join(TEXD, f + '.webp')):
        nt = mats[slot].node_tree; b = next(x for x in nt.nodes if x.type == 'BSDF_PRINCIPLED'); t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.join(TEXD, f + '.webp')); base = tuple(b.inputs['Base Color'].default_value) if slot != 'eye' else (.5, .5, .5, 1); mx = nt.nodes.new('ShaderNodeVectorMath'); mx.operation = 'MULTIPLY'; mx.inputs[1].default_value = tuple(c * (2 if slot != 'hair' else 1.6) for c in base[:3]); nt.links.new(t.outputs['Color'], mx.inputs[0]); nt.links.new(mx.outputs[0], b.inputs['Base Color'])
        if al: th = nt.nodes.new('ShaderNodeMath'); th.operation = 'GREATER_THAN'; th.inputs[1].default_value = .4; nt.links.new(t.outputs['Alpha'], th.inputs[0]); nt.links.new(th.outputs[0], b.inputs['Alpha'])
mats['eye'].node_tree.nodes; next(x for x in mats['eye'].node_tree.nodes if x.type == 'BSDF_PRINCIPLED').inputs['Roughness'].default_value = .08; next(x for x in mats['skin'].node_tree.nodes if x.type == 'BSDF_PRINCIPLED').inputs['Roughness'].default_value = .52
for o in meshes: o.hide_render = True
for i, (act, fr, names) in enumerate(SETS):
    rig.animation_data.action = bpy.data.actions[act]
    try: rig.animation_data.action_slot = rig.animation_data.action_suitable_slots[0]
    except Exception: pass
    scene.frame_set(fr); dg = bpy.context.evaluated_depsgraph_get()
    for n in expand(names): o = bpy.data.objects.new('p', bpy.data.meshes.new_from_object(bpy.data.objects[n].evaluated_get(dg))); scene.collection.objects.link(o); o.location = ((i % 6) * 1.25, 0, (i // 6) * -2.1); o.rotation_euler[2] = rad(25)
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); scene.collection.objects.link(cam); scene.camera = cam; cam.location = (3.1, -13, -.12); cam.rotation_euler = (rad(90), 0, 0); cam.data.lens = 60
for rx, rz, e in ((50, -40, 3.4), (60, 70, 1.1)): l = bpy.data.objects.new('l', bpy.data.lights.new('l', 'SUN')); l.data.energy = e; l.data.angle = .05; l.rotation_euler = (rad(rx), 0, rad(rz)); scene.collection.objects.link(l)
w = bpy.data.worlds.new('w'); scene.world = w; bg = next((n for n in w.node_tree.nodes if n.type == 'BACKGROUND'), None)
if bg: bg.inputs[0].default_value = (.45, .5, .56, 1); bg.inputs[1].default_value = .6
scene.view_settings.view_transform = 'Standard'; scene.render.resolution_x, scene.render.resolution_y = 1800, 1040; scene.render.filepath = sys.argv[-1]; bpy.ops.render.render(write_still=True)
cam.data.lens = 100; scene.render.resolution_x, scene.render.resolution_y = 460, 460
for i in (0, 3, 4, 7, 8, 9, 10, 1): cam.location = ((i % 6) * 1.25 + .01, -1.75, 1.60 - (i // 6) * 2.1); scene.render.filepath = sys.argv[-1].replace('.png', f'_f{i}.png'); bpy.ops.render.render(write_still=True)
