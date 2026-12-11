"""Render the visible geometry and active camera supplied by Traca CAD in Blender Cycles."""
import base64
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector
source, destination = sys.argv[sys.argv.index("--") + 1:]
data = json.loads(Path(source).read_text(encoding="utf-8"))
if data.get("customMappingDocument"):
    raise ValueError("Els canals de textura amb malla personalitzada necessiten el nucli natiu de Traca CAD.")
opts = data["settings"]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = max(1,min(256,int(opts["samples"])))
if opts.get("quick"):
    scene.cycles.max_bounces = 2
    for prop in ("diffuse_bounces","glossy_bounces","transmission_bounces","volume_bounces","transparent_max_bounces"):
        setattr(scene.cycles,prop,2)
if "border" in opts:
    left,bottom,right,top=opts["border"]
    if not (0 <= left < right <= 1 and 0 <= bottom < top <= 1):
        raise ValueError("Rectangle de renderització invàlid")
    scene.render.use_border = scene.render.use_crop_to_border = True
    scene.render.border_min_x,scene.render.border_min_y=left,bottom
    scene.render.border_max_x,scene.render.border_max_y=right,top
scene.cycles.use_denoising = scene.cycles.samples >= 8
scene.render.resolution_x = max(32,min(4096,int(opts["width"])))
scene.render.resolution_y = max(32,min(4096,int(opts["height"])))
scene.render.resolution_percentage = 100
scene.render.film_transparent = opts["transparent"]
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.view_settings.view_transform = "AgX"
origin = Vector(data["center"])
scale = max(1e-14,data["size"])
def normalized(p):
    return (Vector(p)-origin)/scale
def linear(x):
    return x/12.92 if x <= 0.04045 else ((x+0.055)/1.055)**2.4
image_files = {}
image_cache = {}
def bitmap(path, is_color, raw=False):
    key = (path,is_color,raw)
    if key not in image_cache:
        if path not in image_files:
            entry = data.get("textures",{}).get(path,{})
            encoded = entry.get("data")
            if not encoded:
                raise ValueError("Falta la imatge del material: " + path)
            pixels = base64.b64decode(encoded,validate=True)
            file = Path(source).parent / ("texture-%d" % len(image_files))
            file.write_bytes(pixels)
            image_files[path] = str(file)
        img = bpy.data.images.load(image_files[path],check_existing=False)
        img.colorspace_settings.name = "sRGB" if is_color else "Non-Color"
        if raw:
            img.alpha_mode = "CHANNEL_PACKED"
        image_cache[key]=img
    return image_cache[key]
def texture_nodes(mat, shader, spec, explicit_uv):
    tree = mat.node_tree
    coord = tree.nodes.new("ShaderNodeTexCoord").outputs["UV" if explicit_uv else "Generated"]
    slots = {"color":"Base Color", "roughness":"Roughness", "metallic":"Metallic", "opacity":"Alpha", "alpha":"Alpha", "emission":"Emission Color"}

    def connect(port, value):
        if isinstance(value, (float, int, tuple, list)):
            port.default_value = value
        else:
            tree.links.new(value, port)

    def math_node(op, a, b=0):
        node = tree.nodes.new("ShaderNodeMath")
        node.operation = op
        connect(node.inputs[0], a)
        connect(node.inputs[1], b)
        return node.outputs[0]

    def mix(factor, left, right):
        node = tree.nodes.new("ShaderNodeMixRGB")
        for port, value in zip(node.inputs, (factor, left, right)):
            connect(port, value)
        return node.outputs[0]

    def mapped(uv, texture):
        separate = tree.nodes.new("ShaderNodeSeparateXYZ")
        connect(separate.inputs[0], uv)
        combine = tree.nodes.new("ShaderNodeCombineXYZ")
        axes = []
        for i, wrap in enumerate(("clampU", "clampV")):
            a,b,offset = texture["matrix"][i*3:i*3+3]
            value = math_node("ADD",math_node("ADD",math_node("MULTIPLY",separate.outputs[0],a),
                             math_node("MULTIPLY",separate.outputs[1],b)),offset)
            if texture.get(wrap):
                value = math_node("MINIMUM",math_node("MAXIMUM",value,0),1)
            elif texture.get("clampU") or texture.get("clampV"):
                value = math_node("FLOORED_MODULO",value,1)
            axes.append(value)
            connect(combine.inputs[i],value)
        return combine.outputs[0], axes

    world_uv = None
    world_box_uv = None
    def world_coordinates():
        nonlocal world_uv
        if world_uv is None:
            position = tree.nodes.new("ShaderNodeNewGeometry").outputs["Position"]
            combine = tree.nodes.new("ShaderNodeCombineXYZ")
            frame = spec.get("worldUVFrame") or [[1,0,0,0],[0,1,0,0]]
            for axis, row in enumerate(frame):
                # Geometry is normalized before rendering. Restore model units
                # while transforming the world position into the object's frame.
                direction = Vector(row[:3])
                dot = tree.nodes.new("ShaderNodeVectorMath")
                dot.operation = "DOT_PRODUCT"
                connect(dot.inputs[0],position)
                dot.inputs[1].default_value = direction * scale
                connect(combine.inputs[axis],math_node("ADD",dot.outputs["Value"],direction.dot(origin)+row[3]))
            world_uv = combine.outputs[0]
        return world_uv

    def box_coordinates():
        nonlocal world_box_uv
        if world_box_uv is not None:
            return world_box_uv
        geometry = tree.nodes.new("ShaderNodeNewGeometry")
        frame = spec.get("worldUVWFrame") or [[1,0,0,0],[0,1,0,0],[0,0,1,0]]
        linear_frame = Matrix([row[:3] for row in frame])
        normal_frame = linear_frame.inverted().transposed()
        def dot(source, coefficients):
            node = tree.nodes.new("ShaderNodeVectorMath")
            node.operation = "DOT_PRODUCT"
            connect(node.inputs[0],source)
            node.inputs[1].default_value = coefficients
            return node.outputs["Value"]
        p, n = [], []
        for i in range(3):
            row = linear_frame[i]
            position = dot(geometry.outputs["Position"],row * scale)
            p.append(math_node("ADD",position,row.dot(origin)+frame[i][3]))
            n.append(dot(geometry.outputs["Normal"],normal_frame[i]))
        absolute = [math_node("ABSOLUTE",v) for v in n]
        max_normal=math_node("MAXIMUM",absolute[0],math_node("MAXIMUM",absolute[1],absolute[2]))
        no_normal=math_node("SUBTRACT",1,math_node("GREATER_THAN",max_normal,0))
        n=[math_node("ADD",v,math_node("MULTIPLY",no_normal,coord)) for v,coord in zip(n,p)]
        absolute=[math_node("ABSOLUTE",v) for v in n]
        yz_max = math_node("MAXIMUM",absolute[1],absolute[2])
        use_x = math_node("SUBTRACT",1,math_node("LESS_THAN",absolute[0],yz_max))
        other = math_node("SUBTRACT",1,use_x)
        use_z = math_node("MULTIPLY",other,math_node("LESS_THAN",absolute[1],absolute[2]))
        use_y = math_node("SUBTRACT",other,use_z)
        def choose(values):
            terms=[math_node("MULTIPLY",w,v) for w,v in zip([use_x,use_y,use_z],values)]
            return math_node("ADD",math_node("ADD",terms[0],terms[1]),terms[2])
        def signed(v, normal, reverse=False):
            negative=math_node("LESS_THAN",normal,0)
            factor=math_node("MULTIPLY",negative,2)
            # 1 - 2*negative gives a stable sign at zero.
            sign=math_node("SUBTRACT",factor,1) if reverse else math_node("SUBTRACT",1,factor)
            return math_node("MULTIPLY",v,sign)
        combine=tree.nodes.new("ShaderNodeCombineXYZ")
        connect(combine.inputs[0],choose([signed(p[1],n[0]),signed(p[0],n[1],True),signed(p[0],n[2])]))
        connect(combine.inputs[1],choose([p[2],p[2],p[1]]))
        world_box_uv=combine.outputs[0]
        return world_box_uv

    def sample(texture, uv, is_color, rdk):
        if texture.get("kind") == "unavailable":
            raise ValueError(texture["reason"])
        if texture.get("projection") == "world-box":
            uv = box_coordinates()
        elif texture.get("projection") == "world":
            uv = world_coordinates()
        elif texture.get("uvLayer") and texture["uvLayer"] not in spec.get("missingMappingLayers", ()):
            uv_node = tree.nodes.new("ShaderNodeUVMap")
            uv_node.uv_map = texture["uvLayer"]
            uv = uv_node.outputs["UV"]
        mapped_uv, axes = mapped(uv,texture)
        if texture.get("kind") == "checker2d":
            cells = [math_node("FLOOR",math_node("MULTIPLY",v,2)) for v in axes]
            odd = math_node("FLOORED_MODULO",math_node("ADD",*cells),2)
            child_uv = mapped_uv
            if texture["remap"] and any(arm.get("texture") for arm in texture["arms"]):
                scale_node = tree.nodes.new("ShaderNodeVectorMath")
                scale_node.operation = "SCALE"
                connect(scale_node.inputs[0],mapped_uv)
                scale_node.inputs["Scale"].default_value = 2
                child_uv = scale_node.outputs[0]
            colors,alphas = [],[]
            for arm in texture["arms"]:
                color,alpha = arm["color"],arm["color"][3]
                if "texture" in arm:
                    child,alpha = sample(arm["texture"],child_uv,is_color,rdk)
                    color = mix(arm["amount"],color,child)
                colors.append(color)
                alphas.append(alpha)
            alpha = math_node("ADD",alphas[1],math_node("MULTIPLY",odd,math_node("SUBTRACT",alphas[0],alphas[1])))
            return mix(odd,colors[1],colors[0]),alpha
        tex = tree.nodes.new("ShaderNodeTexImage")
        tex.image = bitmap(texture["path"],is_color and not rdk,rdk)
        tex.extension = "EXTEND" if texture.get("clampU") or texture.get("clampV") else "REPEAT"
        tex.interpolation = "Linear" if texture.get("filter",True) else "Closest"
        connect(tex.inputs["Vector"],mapped_uv)
        return tex.outputs["Color"],tex.outputs["Alpha"] if texture.get("alpha",True) else 1

    coverage = spec.get("alpha",1)
    opacity_mask = None
    for slot, mapping in spec["textures"].items():
        rdk = mapping.get("rdk",False)
        amount = mapping.get("amount",1)
        is_color = slot in ("color","emission")
        color,alpha = sample(mapping,coord,is_color,rdk)
        if slot == "bump":
            bump = tree.nodes.new("ShaderNodeBump")
            bump.inputs["Distance"].default_value = .01
            bump.inputs["Strength"].default_value = abs(amount)
            bump.invert = amount < 0
            connect(bump.inputs["Height"],color)
            connect(shader.inputs["Normal"],bump.outputs["Normal"])
        elif slot in slots:
            if rdk:
                base = spec.get(slot,1) if slot == "alpha" else spec[slot]
                base = list(base)+[1] if is_color else [base,base,base,1]
                weight = math_node("MULTIPLY",alpha,max(0,min(1,amount)))
                color = mix(weight,base,color)
                if amount < 0 or amount > 1:
                    scale_node = tree.nodes.new("ShaderNodeVectorMath")
                    scale_node.operation = "SCALE"
                    connect(scale_node.inputs[0],color)
                    scale_node.inputs["Scale"].default_value = amount
                    color = scale_node.outputs[0]
                if is_color:
                    gamma = tree.nodes.new("ShaderNodeGamma")
                    connect(gamma.inputs["Color"],color)
                    gamma.inputs["Gamma"].default_value = spec.get("gamma",2.2)
                    color = gamma.outputs[0]
            if slot == "opacity" and rdk:
                connect(shader.inputs["Transmission Weight"],math_node("SUBTRACT",1,color))
            elif slot == "opacity":
                opacity_mask = color
            elif slot == "alpha":
                coverage = color
            else:
                connect(shader.inputs[slots[slot]],color)
            if slot == "emission": shader.inputs["Emission Strength"].default_value = 1
    if opacity_mask is not None:
        coverage = math_node("MULTIPLY",coverage,opacity_mask)
    connect(shader.inputs["Alpha"],coverage)
def surface(spec, explicit_uv=False):
    mat = bpy.data.materials.new(spec.get("name") or "Material")
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    inputs = shader.inputs
    color_linear = (lambda x: x ** spec["gamma"]) if "gamma" in spec else linear
    inputs["Base Color"].default_value = [color_linear(x) for x in spec["color"]] + [1]
    inputs["Roughness"].default_value = spec["roughness"]
    inputs["Metallic"].default_value = spec["metallic"]
    inputs["Transmission Weight"].default_value = 1-spec["opacity"]
    inputs["Alpha"].default_value = spec.get("alpha",1)
    inputs["IOR"].default_value = spec["ior"]
    emission = spec.get("emission",[0,0,0])
    inputs["Emission Color"].default_value = [color_linear(x) for x in emission]+[1]
    inputs["Emission Strength"].default_value = 1 if any(emission) else 0
    if spec.get("textures"): texture_nodes(mat,shader,spec,explicit_uv)
    return mat
def attach(name,geom,mat):
    ob = bpy.data.objects.new(name, geom)
    scene.collection.objects.link(ob)
    geom.materials.append(mat)
    return ob
for record in data["objects"]:
    name = record["name"]
    material = record["material"]
    if material.get("customMeshChannels"):
        raise ValueError("Els canals de textura amb malla personalitzada necessiten el nucli natiu de Traca CAD.")
    mat = surface(record["material"])
    for mesh in record["meshes"]:
        pos,idx = mesh["position"],mesh["index"]
        verts = [normalized(pos[i:i+3]) for i in range(0,len(pos),3)]
        faces = [idx[i:i+3] for i in range(0,len(idx),3)]
        geo = bpy.data.meshes.new(name)
        geo.from_pydata(verts, [], faces)
        geo.update()
        color = mesh.get("color")
        uv = mesh.get("uv")
        active_mat = mat
        if uv and len(uv)==len(verts)*2:
            layer=geo.uv_layers.new(name="UVMap")
            layer.data.foreach_set("uv",[value for loop in geo.loops for value in uv[loop.vertex_index*2:loop.vertex_index*2+2]])
            if record["material"].get("textures"): active_mat=surface(record["material"],True)
        for number,coords in mesh.get("cornerUV",{}).items():
            layer = geo.uv_layers.new(name="Channel "+number)
            layer.data.foreach_set("uv",coords)
        if color and len(color)==len(verts)*3 and "color" not in record["material"].get("textures",{}):
            active_mat = active_mat.copy()
            attr = geo.color_attributes.new(name="Color",type="FLOAT_COLOR",domain="POINT")
            alpha = mesh.get("alpha")
            rgba = [v for i in range(len(verts)) for v in ([linear(c) for c in color[3*i:3*i+3]]+[alpha[i] if alpha else 1])]
            attr.data.foreach_set("color",rgba)
            nt = active_mat.node_tree
            node = nt.nodes.new("ShaderNodeVertexColor")
            node.layer_name = attr.name
            shader = nt.nodes.get("Principled BSDF")
            nt.links.new(node.outputs["Color"],shader.inputs["Base Color"])
            if alpha: nt.links.new(node.outputs["Alpha"],shader.inputs["Alpha"])
        attach(name,geo,active_mat)
    if record["paths"]:
        curve = bpy.data.curves.new(name,"CURVE")
        curve.dimensions = "3D"
        curve.bevel_depth = .00145
        curve.bevel_resolution = 3
        for path in record["paths"]:
            if len(path)<2: continue
            spline = curve.splines.new("POLY")
            spline.points.add(len(path)-1)
            spline.points.foreach_set("co",[v for p in path for v in (*normalized(p),1)])
        attach(name,curve,mat)
    if record["points"]:
        import bmesh
        geom = bpy.data.meshes.new(name)
        bm = bmesh.new()
        for point in record["points"]:
            bmesh.ops.create_icosphere(bm,subdivisions=1,radius=.005,matrix=Matrix.Translation(normalized(point)))
        bm.to_mesh(geom)
        bm.free()
        attach(name,geom,mat)
world = bpy.data.worlds.new("Estudi")
world.use_nodes = True
scene.world = world
bg = world.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (.72,.80,.90,1)
bg.inputs["Strength"].default_value = .48
if opts["ground"]:
    z = (data["groundZ"]-origin.z)/scale-.002
    bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,z))
    ground = bpy.context.object
    ground.name = "Terra"
    ground.data.materials.append(surface({"name":"Terra","color":[.81,.83,.82],"roughness":.72,"metallic":0,"opacity":1,"ior":1.45}))
mode = opts.get("lighting", "auto")
lights = data.get("lights", [])
studio = mode in ("studio","both") or (mode=="auto" and not lights)
bg.inputs["Strength"].default_value = .48 if studio else .055
studio_lights = [
    ("Principal",(-1.7,-2.5,3.3),290,2.0,(1,.90,.77)),
    ("Farciment",(2.2,-.4,1.5),145,1.8,(.73,.85,1)),
    ("Contorn",(-.4,2.0,2.8),280,1.6,(1,1,1))
]
for name,pos,energy,diameter,tint in (studio_lights if studio else []):
    light = bpy.data.lights.new(name,"AREA")
    light.energy = energy
    light.shape = "DISK"
    light.size = diameter
    light.color = tint
    obj = bpy.data.objects.new(name,light)
    scene.collection.objects.link(obj)
    obj.location = pos
    obj.rotation_euler = (-Vector(pos)).to_track_quat("-Z","Y").to_euler()
cam = data["camera"]
obj = bpy.data.objects.new("Càmera",bpy.data.cameras.new("Càmera"))
scene.collection.objects.link(obj)
scene.camera = obj
eye,target = normalized(cam["eye"]),normalized(cam["target"])
forward = (target-eye).normalized()
right = forward.cross(Vector(cam["up"])).normalized()
up = right.cross(forward).normalized()
obj.matrix_world = Matrix((right,up,-forward)).transposed().to_4x4()
obj.location = eye
camera = obj.data
camera.clip_start = max(.00001,(target-eye).length*.0001)
camera.clip_end = max(100,(target-eye).length*20)
camera.sensor_fit = "VERTICAL"
shift=cam.get("shift",[0,0])
camera.shift_x=shift[0]*scene.render.resolution_x/scene.render.resolution_y/2
camera.shift_y=shift[1]/2
if cam["perspective"]:
    camera.lens = camera.sensor_height/(2*math.tan(math.radians(cam["fov"])/2))
else:
    camera.type = "ORTHO"
    camera.ortho_scale = cam["span"]/scale
if mode != "studio":
    for spec in lights:
        kind = spec["type"]
        lamp = bpy.data.lights.new(spec["name"],kind)
        light_object = bpy.data.objects.new(spec["name"],lamp)
        scene.collection.objects.link(light_object)
        location = normalized(spec["location"])
        direction = Vector(spec["direction"])
        if spec["cameraSpace"]:
            rotation = obj.matrix_world.to_3x3()
            location = eye + rotation @ (Vector(spec["location"])/scale)
            direction = rotation @ direction
        light_object.location = location
        if direction.length > 1e-10: light_object.rotation_euler = direction.to_track_quat("-Z","Y").to_euler()
        watts = spec["power"]
        lamp.energy = (watts/(scale*data["metersPerUnit"])**2 if watts > 0 and kind!="SUN" else (3 if kind=="SUN" else 120)) * spec["intensity"]
        lamp.color = [linear(v) for v in spec["color"]]
        lamp.use_shadow = spec["shadow"]>0
        if kind=="SPOT":
            lamp.spot_size = max(.01,min(math.pi,spec["angle"]))
            lamp.spot_blend = max(0,min(1,spec["blend"]))
        elif kind=="AREA":
            lamp.shape = "RECTANGLE"
            lamp.size = max(.002,Vector(spec["length"]).length/scale)
            lamp.size_y = max(.002,Vector(spec["width"]).length/scale)
scene.render.filepath = destination
bpy.ops.render.render(write_still=True)
