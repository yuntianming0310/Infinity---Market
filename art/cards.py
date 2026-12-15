"""Build the Infinity series in Blender 5. See README.md for CLI examples."""
import bpy as b
import math as m
import sys
import os
from mathutils import Matrix, Vector

finish, width, output, *save = sys.argv[sys.argv.index('--') + 1:]
b.ops.wm.read_factory_settings(use_empty=True)
scene = b.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 10 if int(width) < 1000 else 48
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 5
scene.render.resolution_x = int(width)
scene.render.resolution_y = round(int(width)*.8)
scene.render.film_transparent = True
scene.render.filepath = output
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.world = b.data.worlds.new('Studio')
scene.world.color = (.055,.057,.06)

def material(label, tint, rough, metal=1):
    mat = b.data.materials.new(label)
    mat.use_nodes = True
    bs = mat.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value = (*tint,1)
    bs.inputs['Metallic'].default_value = metal
    bs.inputs['Roughness'].default_value = rough
    return mat

def brushed(color):
    mat = material('Brushed '+finish, color, .29)
    nodes, link = mat.node_tree.nodes, mat.node_tree.links.new
    coord = nodes.new('ShaderNodeTexCoord')
    stretch = nodes.new('ShaderNodeVectorMath')
    stretch.operation = 'MULTIPLY'
    stretch.inputs[1].default_value = (3,580,1)
    link(coord.outputs['Generated'], stretch.inputs[0])
    noise = nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 1.5
    noise.inputs['Detail'].default_value = 2
    link(stretch.outputs[0],noise.inputs[0])
    ramp = nodes.new('ShaderNodeValToRGB')
    for i, mult in enumerate((.34,1.46)):
        ramp.color_ramp.elements[i].color = (*[c*mult for c in color],1)
    link(noise.outputs[0],ramp.inputs[0])
    bs = nodes.get('Principled BSDF')
    link(ramp.outputs[0],bs.inputs['Base Color'])
    bump = nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = .09
    bump.inputs['Distance'].default_value = .002
    link(noise.outputs[0],bump.inputs['Height'])
    link(bump.outputs[0],bs.inputs['Normal'])
    return mat

subscription = finish == 'gpt'
amounts = ('40','100','220','500')
if not subscription and finish != 'credits' and finish not in amounts:
    raise ValueError(f'Unknown plate {finish}')
color = (.028,.03,.036) if subscription else (.86,.59,.29)
surface = brushed(color)
rim = material('Diamond cut edges',(.83,.54,.24) if subscription else (.98,.81,.55),.14)
gold = material('Polished 18k',(.99,.59,.18),.14)
foil = material('Satin foil',(.99,.59,.205),.29,.81)
ink = material('Etched bronze',(.095,.043,.016),.34,.5)
core = material('Obsidian',(.014,.015,.019),.32,.72)
letter = foil if subscription else ink
root = b.data.objects.new('Infinity / '+finish, None)
scene.collection.objects.link(root)

def mesh(name, verts, faces, mat):
    data = b.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.update()
    obj = b.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.parent = root
    data.materials.append(mat)
    for p in data.polygons:
        p.use_smooth = True
    return obj

def plate(z, depth, bevel, mat, inset=0):
    ring = []
    for i,(u,v) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1))):
        for j in range(25):
            t = (i+j/24)*m.pi/2
            ring.append((3.67*u+(.33-inset)*m.cos(t),2.17*v+(.33-inset)*m.sin(t)))
    n = len(ring)
    verts = [(x,y,h) for h in (z-depth,z) for x,y in ring]
    faces = [(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)]
    faces.extend([list(reversed(range(n))),list(range(n,2*n))])
    obj = mesh('Titanium', verts, faces, mat)
    obj.data.materials.append(rim)
    mod = obj.modifiers.new('Diamond cut','BEVEL')
    mod.width,mod.segments,mod.material = bevel,5,1
    mod.harden_normals = True
    obj.modifiers.new('Smooth faces','WEIGHTED_NORMAL')

plate(0,.087,.028,surface)
plate(-.085,.035,.006,gold if subscription else ink,.008)
plate(-.118,.066,.023,rim)

def emboss(body,x,y,size,spacing,align='LEFT',mat=letter,depth=.004,cut=.002):
    curve = b.data.curves.new(body, 'FONT')
    curve.body,curve.size,curve.space_character = body,size,spacing
    curve.align_x,curve.align_y = align,'CENTER'
    curve.font = b.data.fonts.load('/System/Library/Fonts/Supplemental/Arial Bold.ttf', check_existing=True)
    curve.extrude,curve.bevel_depth = depth,cut
    curve.materials.append(mat)
    obj = b.data.objects.new(body,curve)
    scene.collection.objects.link(obj)
    obj.location = (x,y,depth)
    obj.parent = root
    return obj

def stroke(name, points, radius, mat, closed=False):
    curve = b.data.curves.new(name,'CURVE')
    curve.dimensions = '3D'
    curve.bevel_depth = radius
    curve.bevel_resolution = 3
    spline = curve.splines.new('POLY')
    spline.points.add(len(points)-1)
    for p, xyz in zip(spline.points,points):
        p.co = (*xyz,1)
    spline.use_cyclic_u = closed
    curve.materials.append(mat)
    obj = b.data.objects.new(name,curve)
    scene.collection.objects.link(obj)
    obj.parent = root
    return obj

def polar(radius, angle, z):
    return (radius*m.cos(angle),radius*m.sin(angle),z)

def circle(radius, z, thickness, mat):
    stroke('Turned ring',[polar(radius,m.tau*i/320,z) for i in range(320)],thickness,mat,True)

def disk(radius, z, depth, bevel, mat):
    b.ops.mesh.primitive_cylinder_add(vertices=256,radius=radius,depth=depth,location=(0,0,z-depth/2))
    obj = b.context.object
    obj.name, obj.parent = 'Medallion', root
    obj.data.materials.append(mat)
    cut = obj.modifiers.new('Polished lip','BEVEL')
    cut.width,cut.segments,cut.harden_normals = bevel,6,True
    obj.modifiers.new('Planar faces','WEIGHTED_NORMAL')

def blossom():
    # Use the white vector artwork at its original aspect ratio on the black dial.
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'blossom.svg')
    b.ops.object.select_all(action='DESELECT')
    b.ops.import_curve.svg(filepath=path)
    mark, = [obj for obj in scene.objects if obj.type == 'CURVE' and obj.parent is None]
    mark.name = 'OpenAI Blossom'
    mark.data.resolution_u = 32
    mark.data.materials.clear()
    mark.data.materials.append(material('Porcelain white',(1,1,1),.55,0))
    b.context.view_layer.objects.active = mark
    mark.select_set(True)
    b.ops.object.origin_set(type='ORIGIN_GEOMETRY',center='BOUNDS')
    mark.data.transform(Matrix.Scale(2.09 / max(mark.dimensions), 4))
    mark.location = (0,0,.003)
    mark.parent = root

def subscription_dial():
    # 30 indices for 30 days, with a longer baton every fifth day.
    charcoal = material('Turned carbon',(.06,.065,.075),.2)
    for r in (1.54,1.94):
        circle(r,.001,.008,charcoal)
    for i in range(30):
        angle = m.pi/2-m.tau*i/30
        major = i % 5 == 0
        stroke('Day %02d' % (i+1),[polar(r,angle,.009) for r in (1.64 if major else 1.74,1.86)],
               .024 if major else .014,foil)
    blossom()
    emboss('GPT',3.5,1.87,.52,1.07,'RIGHT',foil,.008,.004)
    emboss('SUBSCRIPTION',-3.51,-1.91,.248,1.33)
    emboss('30 DAYS',3.5,-1.88,.35,1.14,'RIGHT')

def credits_medallion():
    # Recessed field, two raised rims and a radial milled edge.
    field = material('Sandblasted electrum',(.74,.405,.12),.39,.94)
    dark = material('Old gold',(.35,.143,.028),.26)
    disk(1.585,.085,.089,.04,dark)
    disk(1.55,.125,.067,.03,gold)
    disk(1.345,.146,.05,.022,field)
    circle(1.514,.118,.026,foil)
    circle(1.349,.14,.025,gold)
    for i in range(112):
        angle = i*m.tau/112
        stroke('Reeding',[polar(r,angle,.125) for r in (1.397,1.474)],.013,foil)
    # Engine-turned lines wind around the token, like a security engraving.
    for i in range(20):
        coords = []
        for j in range(640):
            a = j*m.tau/640
            r = 1.797+.181*m.sin(8*a+m.tau*i/20)
            coords.append(polar(r,a,.0005))
        stroke('Guilloche',coords,.005,dark,True)
    # A continuous solid band passes above and below itself at the crossing.
    verts, faces = [], []
    n,k = 384,40
    for i in range(n):
        t = i*m.tau/n
        x,y = 1.01*m.sin(t),.495*m.sin(2*t)
        normal = Vector((-.99*m.cos(2*t),1.01*m.cos(t),0)).normalized()
        for j in range(k):
            a = j*m.tau/k
            u = m.cos(a)
            w = (.145+.036*m.sin(t*2+.45))*u
            z = .247+.055*m.cos(t)**9+.04*m.sin(a)+.044*u*m.sin(t*2-.15)
            verts.append((x+normal.x*w,y+normal.y*w,z))
            p,q = i*k,(i+1)%n*k
            h = (j+1)%k
            faces.append((p+j,p+h,q+h,q+j))
    mesh('Infinity token',verts,faces,material('Pale gold',(.99,.77,.41),.1))
    emboss('CREDITS',-3.51,-1.91,.285,1.34)
    if finish in amounts:
        emboss(finish,3.52,-1.81,.69,1.02,'RIGHT')
    lit_count = amounts.index(finish) + 1 if finish in amounts else 0
    for j in range(4):
        x = 2.72+j*.24
        lit = j < lit_count
        stroke('Denomination',[(x+dx,1.845+dy,.003) for dx,dy in ((-.078,0),(0,.105),(.078,0),(0,-.105))],
               .027 if lit else .023,foil if lit else ink,True)

emboss('Infinity',-3.52,1.87,.575,.94)
if subscription:
    subscription_dial()
else:
    credits_medallion()
root.rotation_euler = (m.radians(-20),m.radians(-18),m.radians(13))

def softbox(pos,target,wide,tall,power,angle=0):
    b.ops.object.light_add(type='AREA',location=pos)
    obj = b.context.object
    obj.rotation_euler = (Vector(target)-Vector(pos)).to_track_quat('-Z','Y').to_euler()
    obj.rotation_euler.rotate_axis('Z',m.radians(angle))
    obj.data.shape = 'RECTANGLE'
    obj.data.size,obj.data.size_y,obj.data.energy = wide,tall,power

softbox((-5,-6,5),(0,0,0),4,13,750,-28)
softbox((-1,-5,4),(0,0,0),1,12,360,-28)
softbox((5,3,7),(0,0,0),3,14,630,-25)
softbox((2,6,1),(0,0,0),12,2.6,720)
softbox((6,-5,0),(0,0,0),2,12,620)
softbox((-7,1,-1),(0,0,0),1,10,620)
softbox((-4,4,6),(0,0,0),2.4,13,290,35)
softbox((1,1,9),(0,0,0),1.1,11,200,-35)
b.ops.object.camera_add(location=(0,0,21))
scene.camera = b.context.object
scene.camera.data.lens = 81
if save:
    # Convert the remaining type to geometry so the scene is portable.
    b.ops.object.select_all(action='DESELECT')
    for obj in list(root.children):
        if obj.type == 'FONT':
            obj.select_set(True)
            b.context.view_layer.objects.active = obj
    b.ops.object.convert(target='MESH')
    b.ops.object.select_all(action='DESELECT')
    root.select_set(True)
    b.context.view_layer.objects.active = root
    scene.render.filepath = '//'+finish+'.png'
    b.ops.wm.save_as_mainfile(filepath=os.path.abspath(save[0]),compress=True)
    scene.render.filepath = output
b.ops.render.render(write_still=True)
