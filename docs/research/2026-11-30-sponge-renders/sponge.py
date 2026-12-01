"""
Pre-rendered 3D sponge for the Whoops! cursor: a grid of tilts, Super Nintendo style.

Run (Windows):
  "C:\\Program Files\\Blender Foundation\\Blender 4.5\\blender.exe" -b -P sponge.py -- --out frames [--size 256] [--samples 64] [--grid 5] [--save-blend sponge.blend]

The post is a canvas and the camera looks straight at it. The sponge is held with its green scrubber toward the post
(away from the camera), so straight ahead shows only the yellow foam, and a tilt lets the green edge peek out.

Cursor at (u, v) in 0..1 of the post: the sponge points at the post's middle, as a hand reaching from the cursor would.
(0, 0) points slightly down and right, (1, 1) slightly up and left, (0.5, 0.5) straight ahead. Each axis is its own
tilt, so the grid is square like the post: GRID = 5 gives 25 frames, whose outer ring is the 16 directions, whose next
ring is 8 more, and whose center is straight ahead. GRID = 3 gives the 8 directions and the center (every other cell).

Writes sponge-x{X}-y{Y}.png (X, Y the cursor's percent), sheet.png (the frames in a grid, row = y, column = x) and
manifest.json.
"""
import json
import math
import os
import sys

import bpy
import bmesh
from mathutils import Euler, Quaternion, Vector

# ---------------------------------------------------------------------------
# Arguments after "--"
# ---------------------------------------------------------------------------
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default):
    return argv[argv.index(name) + 1] if name in argv else default


OUT = os.path.abspath(arg("--out", "frames"))
SIZE = int(arg("--size", 256))            # frame width in px; height is 3/4 of it
SAMPLES = int(arg("--samples", 64))
GRID = int(arg("--grid", 5))              # odd: 3 -> 8 directions, 5 -> 16 + 8
MAX_TILT = float(arg("--tilt", 16.0))     # degrees at the edge of the post; a corner is about 1.4x that
ROLL = float(arg("--roll", 12.0))         # degrees counterclockwise about the view axis, as the SVG's rotate(-12)
SAVE_BLEND = arg("--save-blend", "")
ONLY = arg("--only", "")                  # "x,y" percents: render just that frame (for a quick look)
os.makedirs(OUT, exist_ok=True)

# ---------------------------------------------------------------------------
# 1. Scene
# ---------------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True
scene.cycles.device = "CPU"
scene.render.film_transparent = True
scene.render.resolution_x = SIZE
scene.render.resolution_y = SIZE * 3 // 4
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "None"

world = bpy.data.worlds.new("StudioWorld")
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes.get("Background")
bg.inputs["Color"].default_value = (0.5, 0.5, 0.5, 1.0)   # neutral medium gray: reads on light and dark posts alike
bg.inputs["Strength"].default_value = 0.2   # soft ambient; the film is transparent, so it never shows


# ---------------------------------------------------------------------------
# 2. Geometry (meters: 11.5 x 7.5 cm, 2.8 cm thick)
# ---------------------------------------------------------------------------
def create_beveled_block(name, dims, z_center, bevel_width, bevel_segs):
    mesh = bpy.data.meshes.new(name + "_Mesh")
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=dims, verts=bm.verts)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel_width, segments=bevel_segs, profile=0.5, affect="EDGES", clamp_overlap=True)  # profile 0.5 is a round edge; its default of 0 left the corners unfilled
    bm.to_mesh(mesh)
    bm.free()
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    obj.location = (0.0, 0.0, z_center)
    return obj


def add_subsurf_and_displace(obj, tex_name, tex_type, noise_scale, strength, levels=3, render_levels=4):
    sub = obj.modifiers.new(name="Subsurf", type="SUBSURF")
    sub.levels = levels
    sub.render_levels = render_levels
    tex = bpy.data.textures.new(tex_name, type=tex_type)
    tex.noise_scale = noise_scale
    if tex_type == "VORONOI":
        tex.distance_metric = "DISTANCE"
        tex.color_mode = "INTENSITY"
    else:
        tex.noise_depth = 4
    disp = obj.modifiers.new(name="Displace", type="DISPLACE")
    disp.texture = tex
    disp.texture_coords = "OBJECT"
    disp.strength = strength
    disp.mid_level = 0.5


def make_mix_color(nodes, blend_type="MIX", clamp=True):
    m = nodes.new("ShaderNodeMix")
    m.data_type = "RGBA"
    m.blend_type = blend_type
    m.clamp_result = clamp
    return m


root = bpy.data.objects.new("KitchenSponge_Root", None)
scene.collection.objects.link(root)

L, W = 0.115, 0.075
H_FOAM, H_SCRUB, OVERLAP = 0.020, 0.009, 0.0012
H_TOTAL = H_FOAM + H_SCRUB - OVERLAP
# The pivot is the sponge's middle. The camera is at +Z, so the foam is on top (+Z) and the green pad underneath (-Z).
foam_z = H_TOTAL / 2 - H_FOAM / 2
scrub_z = -H_TOTAL / 2 + H_SCRUB / 2

foam_obj = create_beveled_block("Sponge_YellowFoam", (L, W, H_FOAM), foam_z, 0.0038, 6)
foam_obj.parent = root
# A smooth block with no modifiers: the pores are in the shader. A lumpy silhouette read as a crumb, and subdividing
# the beveled block put an elliptical ridge across the face. Weighted normals keep the big faces flat and the bevel round;
# plain smooth shading smeared the faces into the bevel, so the edge read as a separate frame.
foam_wn = foam_obj.modifiers.new(name="WeightedNormal", type="WEIGHTED_NORMAL")
foam_wn.mode = "FACE_AREA"
foam_wn.keep_sharp = True

scrub_obj = create_beveled_block("Sponge_GreenScrubber", (L * 0.99, W * 0.99, H_SCRUB), scrub_z, 0.002, 3)
scrub_obj.parent = root
add_subsurf_and_displace(scrub_obj, "Scrub_FiberDispTex", "CLOUDS", 0.01, 0.0018, levels=2, render_levels=3)


# ---------------------------------------------------------------------------
# 3. Materials
# ---------------------------------------------------------------------------
def build_foam_material():
    """
    Cellulose foam as a car-wash sponge looks: a smooth, matte, warm orange-yellow face, broken by round pores of
    every size, each a darker orange bowl. Each pore layer is a Voronoi whose cells each get a random radius (some
    none), so the holes are round, sparse and uneven rather than a lumpy honeycomb. The pores are 3D, so the side walls
    have them too. Colors are linear: the face is about sRGB #F0B048, a pore's floor about #B05818. Every dark is a
    deeper orange, never a darker yellow, which is what read as green.
    """
    mat = bpy.data.materials.new("Mat_YellowFoam")
    mat.use_nodes = True
    if hasattr(mat, "displacement_method"):
        mat.displacement_method = "BUMP"
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.62
    bsdf.inputs["Specular IOR Level"].default_value = 0.3
    bsdf.inputs["Coat Weight"].default_value = 0.06   # a little damp
    bsdf.inputs["Coat Roughness"].default_value = 0.35
    bsdf.inputs["Subsurface Weight"].default_value = 0.25
    bsdf.inputs["Subsurface Scale"].default_value = 0.004
    bsdf.inputs["Subsurface Radius"].default_value = (1.0, 0.45, 0.15)
    tex_coord = nodes.new("ShaderNodeTexCoord")

    def math_node(op, a=None, b=None, c=None):
        m = nodes.new("ShaderNodeMath")
        m.operation = op
        for i, v in enumerate((a, b, c)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                m.inputs[i].default_value = v
            else:
                links.new(v, m.inputs[i])
        return m.outputs[0]

    def warped(scale, amount, seed):
        """Object coordinates pushed about by noise at about a cell's size, so a round pore comes out ragged, stretched
        or run into its neighbor. amount is in cells."""
        offset = nodes.new("ShaderNodeVectorMath")
        offset.operation = "ADD"
        offset.inputs[1].default_value = (seed, seed * 1.7, seed * 2.3)
        links.new(tex_coord.outputs["Object"], offset.inputs[0])
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = scale * 0.9
        noise.inputs["Detail"].default_value = 4.0
        noise.inputs["Roughness"].default_value = 0.6
        links.new(offset.outputs[0], noise.inputs["Vector"])
        centered = nodes.new("ShaderNodeVectorMath")
        centered.operation = "SUBTRACT"
        centered.inputs[1].default_value = (0.5, 0.5, 0.5)
        links.new(noise.outputs["Color"], centered.inputs[0])
        push = nodes.new("ShaderNodeVectorMath")
        push.operation = "SCALE"
        push.inputs["Scale"].default_value = amount / scale
        links.new(centered.outputs[0], push.inputs[0])
        moved = nodes.new("ShaderNodeVectorMath")
        moved.operation = "ADD"
        links.new(offset.outputs[0], moved.inputs[0])
        links.new(push.outputs[0], moved.inputs[1])
        return moved.outputs[0]

    def pore_layer(scale, r_max, r_cut, seed, warp=1.1):
        """Height 1 on the face, falling to 0 at a pore's middle. A cell's radius is r_max * rand - r_cut, in cell units."""
        vor = nodes.new("ShaderNodeTexVoronoi")
        vor.feature = "F1"
        vor.inputs["Scale"].default_value = scale
        vor.inputs["Randomness"].default_value = 1.0
        links.new(warped(scale, warp, seed), vor.inputs["Vector"])
        sep = nodes.new("ShaderNodeSeparateColor")
        links.new(vor.outputs["Color"], sep.inputs["Color"])
        radius = math_node("MULTIPLY_ADD", sep.outputs[0], r_max, -r_cut)
        past_rim = math_node("SUBTRACT", vor.outputs["Distance"], radius)   # < 0 inside the pore
        bowl = nodes.new("ShaderNodeMapRange")
        bowl.interpolation_type = "SMOOTHSTEP"
        bowl.inputs["From Min"].default_value = -0.3   # the bowl deepens all the way to the middle
        bowl.inputs["From Max"].default_value = 0.01
        links.new(past_rim, bowl.inputs["Value"])
        return bowl.outputs["Result"]

    big = pore_layer(85.0, 0.52, 0.12, 0.0)      # ~12 mm cells: a few big holes
    mid = pore_layer(190.0, 0.55, 0.06, 11.0)    # ~5 mm cells: the bulk of them
    small = pore_layer(420.0, 0.55, 0.04, 23.0)  # ~2 mm cells: pinholes
    pits = pore_layer(1100.0, 0.6, 0.0, 37.0, warp=0.8)   # under 1 mm: the grain between the holes
    holes = math_node("MINIMUM", math_node("MINIMUM", big, mid), small)
    height = math_node("MINIMUM", holes, math_node("MULTIPLY_ADD", pits, 0.15, 0.85))   # pits are shallow

    grain = nodes.new("ShaderNodeTexNoise")   # the cellulose's fibrous tooth, felt only by the light
    grain.inputs["Scale"].default_value = 2200.0
    grain.inputs["Detail"].default_value = 6.0
    grain.inputs["Roughness"].default_value = 0.65
    links.new(tex_coord.outputs["Object"], grain.inputs["Vector"])
    bump_height = math_node("MULTIPLY_ADD", grain.outputs["Fac"], 0.06, height)

    # A soft unevenness over the face, so it is not a flat color between the pores.
    blotch = nodes.new("ShaderNodeTexNoise")
    blotch.inputs["Scale"].default_value = 40.0
    blotch.inputs["Detail"].default_value = 3.0
    links.new(tex_coord.outputs["Object"], blotch.inputs["Vector"])

    col = nodes.new("ShaderNodeValToRGB")
    els = col.color_ramp.elements
    els[0].position, els[0].color = 0.0, (0.40, 0.10, 0.008, 1)    # a pore's floor
    els[1].position, els[1].color = 0.97, (0.80, 0.34, 0.04, 1)    # the face
    mid_el = els.new(0.55)
    mid_el.color = (0.62, 0.19, 0.016, 1)                          # a pore's wall
    # The pits shade the face through the bump but barely tint it: colored, they read as toast rather than foam.
    links.new(math_node("MINIMUM", holes, math_node("MULTIPLY_ADD", pits, 0.12, 0.88)), col.inputs["Fac"])
    tint = make_mix_color(nodes, "MULTIPLY")
    tint.inputs[0].default_value = 0.12
    links.new(col.outputs["Color"], tint.inputs[6])
    links.new(blotch.outputs["Fac"], tint.inputs[7])
    links.new(tint.outputs[2], bsdf.inputs["Base Color"])

    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 1.0
    bump.inputs["Distance"].default_value = 0.0035
    links.new(bump_height, bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def build_scrubber_material():
    mat = bpy.data.materials.new("Mat_GreenScrubber")
    mat.use_nodes = True
    if hasattr(mat, "displacement_method"):
        mat.displacement_method = "BOTH"
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.92
    bsdf.inputs["Specular IOR Level"].default_value = 0.3
    # A white sheen washed the green to mint at cursor size; a little, tinted green, keeps the fuzz without the wash.
    bsdf.inputs["Sheen Weight"].default_value = 0.15
    bsdf.inputs["Sheen Roughness"].default_value = 0.75
    bsdf.inputs["Sheen Tint"].default_value = (0.3, 1.0, 0.35, 1.0)
    tex_coord = nodes.new("ShaderNodeTexCoord")

    fibers = []
    for i, ang in enumerate([0.0, math.radians(58.0), math.radians(-52.0)]):
        mapping = nodes.new("ShaderNodeMapping")
        mapping.inputs["Rotation"].default_value = (0.0, 0.0, ang)
        mapping.inputs["Scale"].default_value = (1.0, 14.0, 4.0)
        links.new(tex_coord.outputs["Object"], mapping.inputs["Vector"])
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 70.0 + i * 20.0
        noise.inputs["Detail"].default_value = 10.0
        noise.inputs["Roughness"].default_value = 0.72
        noise.inputs["Distortion"].default_value = 1.4
        links.new(mapping.outputs["Vector"], noise.inputs["Vector"])
        fibers.append(noise.outputs["Fac"])

    mix1 = make_mix_color(nodes, "LIGHTEN")
    mix1.inputs[0].default_value = 1.0
    links.new(fibers[0], mix1.inputs[6])
    links.new(fibers[1], mix1.inputs[7])
    mix2 = make_mix_color(nodes, "LIGHTEN")
    mix2.inputs[0].default_value = 1.0
    links.new(mix1.outputs[2], mix2.inputs[6])
    links.new(fibers[2], mix2.inputs[7])

    # Brighter than the source script's near-black green: this one is seen on its edge, at about 60 px, over a post.
    col = nodes.new("ShaderNodeValToRGB")
    col.color_ramp.elements[0].position = 0.35
    col.color_ramp.elements[0].color = (0.008, 0.20, 0.02, 1)
    col.color_ramp.elements[1].position = 0.78
    col.color_ramp.elements[1].color = (0.05, 0.62, 0.06, 1)
    links.new(mix2.outputs[2], col.inputs["Fac"])
    links.new(col.outputs["Color"], bsdf.inputs["Base Color"])

    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 1.0
    bump.inputs["Distance"].default_value = 0.003
    links.new(mix2.outputs[2], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    disp = nodes.new("ShaderNodeDisplacement")
    disp.inputs["Midlevel"].default_value = 0.5
    disp.inputs["Scale"].default_value = 0.0022
    links.new(mix2.outputs[2], disp.inputs["Height"])
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    links.new(disp.outputs["Displacement"], out.inputs["Displacement"])
    return mat


foam_obj.data.materials.append(build_foam_material())
scrub_obj.data.materials.append(build_scrubber_material())

# ---------------------------------------------------------------------------
# 4. Lights and camera. No floor: the sprite sits on a transparent film.
# ---------------------------------------------------------------------------
def add_area_light(name, loc, energy, size, color):
    data = bpy.data.lights.new(name=name, type="AREA")
    data.energy, data.size, data.color = energy, size, color
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.location = loc
    aim = obj.constraints.new(type="TRACK_TO")
    aim.target = root
    aim.track_axis = "TRACK_NEGATIVE_Z"
    aim.up_axis = "UP_Y"
    return obj


# The UI's light comes from the top left. The camera is at +Z, so the lights sit in front of the sponge.
add_area_light("Key", (-0.16, 0.20, 0.32), 2.8, 0.30, (1.0, 0.97, 0.92))
add_area_light("Fill", (0.22, -0.06, 0.28), 1.2, 0.40, (0.88, 0.93, 1.0))
add_area_light("Rim", (0.12, -0.20, 0.10), 2.2, 0.25, (1.0, 1.0, 1.0))   # lifts the lower-right edge, where the green shows when the sponge points that way

cam_data = bpy.data.cameras.new("Camera")
cam_data.type = "ORTHO"
cam_data.ortho_scale = 0.150          # meters across; fits the sponge's 11.5 cm rolled and tilted with a little margin
cam = bpy.data.objects.new("Camera", cam_data)
scene.collection.objects.link(cam)
cam.location = (0.0, 0.0, 0.5)        # looking down -Z at the post, up is +Y
scene.camera = cam

# ---------------------------------------------------------------------------
# 5. Pose from the cursor
# ---------------------------------------------------------------------------
def pose(u, v):
    """Cursor at (u, v) of the post, v down. The sponge's scrubbing face (its -Z axis) points toward the post's middle."""
    dx, dy = (u - 0.5) * 2.0, (v - 0.5) * 2.0
    tx, ty = -dx * math.radians(MAX_TILT), dy * math.radians(MAX_TILT)  # toward the middle: right (+X) when the cursor is left, down (-Y) when it is up
    target = Vector((math.tan(tx), math.tan(ty), -1.0)).normalized()
    tilt = Vector((0.0, 0.0, -1.0)).rotation_difference(target)
    roll = Quaternion((0.0, 0.0, 1.0), math.radians(ROLL))
    root.rotation_mode = "QUATERNION"
    root.rotation_quaternion = tilt @ roll
    bpy.context.view_layer.update()


# ---------------------------------------------------------------------------
# 6. Render
# ---------------------------------------------------------------------------
steps = [i / (GRID - 1) for i in range(GRID)]
frames = []
if ONLY:
    px, py = (float(p) / 100.0 for p in ONLY.split(","))
    cells = [(px, py)]
else:
    cells = [(u, v) for v in steps for u in steps]

for (u, v) in cells:
    name = "sponge-x%d-y%d" % (round(u * 100), round(v * 100))
    pose(u, v)
    scene.render.filepath = os.path.join(OUT, name + ".png")
    bpy.ops.render.render(write_still=True)
    frames.append({"file": name + ".png", "x": round(u * 100), "y": round(v * 100)})
    print("rendered", name, flush=True)

if SAVE_BLEND:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(SAVE_BLEND))

if not ONLY:
    # The contact sheet: row = y, column = x, so it reads like the post.
    import numpy as np
    w, h = scene.render.resolution_x, scene.render.resolution_y
    sheet = np.zeros((h * GRID, w * GRID, 4), dtype=np.float32)
    for k, f in enumerate(frames):
        img = bpy.data.images.load(os.path.join(OUT, f["file"]))
        px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)   # bottom-up rows
        row, col = divmod(k, GRID)
        top = (GRID - 1 - row) * h                                        # the sheet is bottom-up too
        sheet[top:top + h, col * w:(col + 1) * w] = px
        bpy.data.images.remove(img)
    out_img = bpy.data.images.new("sheet", w * GRID, h * GRID, alpha=True)
    out_img.pixels = sheet.ravel().tolist()
    out_img.filepath_raw = os.path.join(OUT, "sheet.png")
    out_img.file_format = "PNG"
    out_img.save()
    with open(os.path.join(OUT, "manifest.json"), "w") as fh:
        json.dump({"grid": GRID, "frame": [w, h], "maxTiltDeg": MAX_TILT, "rollDeg": ROLL, "frames": frames}, fh, indent=2)
