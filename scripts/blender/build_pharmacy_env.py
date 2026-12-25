"""
Build the high-craft, reference-matched Nigerian neighborhood pharmacy diorama
(pharmacy_env.glb) in Blender 5.2 with custom PBR & illustrated textures.
"""
import os
import math
import random
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

TEX_DIR = r"C:\Users\hp\pharm-chris\scripts\blender\textures"
OUT_GLB = r"C:\Users\hp\pharm-chris\public\models\pharmacy_env.glb"
OUT_BLEND = r"C:\Users\hp\pharm-chris\scripts\blender\pharmacy_env.blend"

bpy.ops.wm.read_homefile(use_empty=True)
scene = bpy.context.scene
rng = random.Random(2026)

# ---------------------------------------------------------------------------
# Material helpers (Principled BSDF looked up by type, never by localized name)
# ---------------------------------------------------------------------------
_img_cache = {}
_mat_cache = {}


def load_image(filename: str, non_color: bool = False):
    key = (filename, non_color)
    if key in _img_cache:
        return _img_cache[key]
    path = os.path.join(TEX_DIR, filename)
    img = bpy.data.images.load(path, check_existing=True)
    img.colorspace_settings.name = 'Non-Color' if non_color else 'sRGB'
    img.pack()
    _img_cache[key] = img
    return img


def get_bsdf(mat):
    return next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')


def make_mat(name, color=(0.8, 0.8, 0.8, 1.0), roughness=0.55, metallic=0.0,
             albedo_tex=None, normal_tex=None, normal_strength=0.8,
             emission=None, emission_strength=0.0, alpha=1.0, uv_scale=(1.0, 1.0)):
    if name in _mat_cache:
        return _mat_cache[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = get_bsdf(mat)
    bsdf.inputs['Base Color'].default_value = color
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    if alpha < 1.0:
        bsdf.inputs['Alpha'].default_value = alpha
        if hasattr(mat, 'blend_method'):
            mat.blend_method = 'BLEND'
    if emission is not None and emission_strength > 0:
        if 'Emission Color' in bsdf.inputs:
            bsdf.inputs['Emission Color'].default_value = emission
            bsdf.inputs['Emission Strength'].default_value = emission_strength
        elif 'Emission' in bsdf.inputs:
            bsdf.inputs['Emission'].default_value = emission

    tex_coord = None
    mapping = None
    if albedo_tex or normal_tex:
        tex_coord = nt.nodes.new('ShaderNodeTexCoord')
        mapping = nt.nodes.new('ShaderNodeMapping')
        mapping.inputs['Scale'].default_value = (uv_scale[0], uv_scale[1], 1.0)
        nt.links.new(tex_coord.outputs['UV'], mapping.inputs['Vector'])

    if albedo_tex:
        img_node = nt.nodes.new('ShaderNodeTexImage')
        img_node.image = load_image(albedo_tex, non_color=False)
        nt.links.new(mapping.outputs['Vector'], img_node.inputs['Vector'])
        nt.links.new(img_node.outputs['Color'], bsdf.inputs['Base Color'])

    if normal_tex:
        n_img = nt.nodes.new('ShaderNodeTexImage')
        n_img.image = load_image(normal_tex, non_color=True)
        n_map = nt.nodes.new('ShaderNodeNormalMap')
        n_map.inputs['Strength'].default_value = normal_strength
        nt.links.new(mapping.outputs['Vector'], n_img.inputs['Vector'])
        nt.links.new(n_img.outputs['Color'], n_map.inputs['Color'])
        nt.links.new(n_map.outputs['Normal'], bsdf.inputs['Normal'])

    _mat_cache[name] = mat
    return mat


# Core palette materials (matched to reference artwork)
MAT_SAGE = make_mat("SageWall", (0.56, 0.66, 0.53, 1), roughness=0.84,
                    albedo_tex="sage_plaster_albedo.png", normal_tex="plaster_normal.png",
                    normal_strength=0.45, uv_scale=(2.0, 1.2))
MAT_CREAM = make_mat("CreamStucco", (0.93, 0.86, 0.72, 1), roughness=0.82,
                     albedo_tex="cream_stucco_albedo.png", normal_tex="plaster_normal.png",
                     normal_strength=0.5, uv_scale=(2.0, 1.2))
MAT_CUTAWAY = make_mat("CutawayPlaster", (0.89, 0.80, 0.65, 1), roughness=0.88,
                       albedo_tex="cream_stucco_albedo.png", normal_tex="plaster_normal.png",
                       normal_strength=0.35)
MAT_WOOD = make_mat("WarmMahogany", (0.52, 0.30, 0.16, 1), roughness=0.46,
                    albedo_tex="wood_mahogany_albedo.png", normal_tex="wood_normal.png",
                    normal_strength=0.55)
MAT_DARK_WOOD = make_mat("DarkMahogany", (0.34, 0.19, 0.10, 1), roughness=0.52,
                         albedo_tex="wood_mahogany_albedo.png", normal_tex="wood_normal.png",
                         normal_strength=0.45)
MAT_TRIM = make_mat("WoodTrim", (0.42, 0.24, 0.13, 1), roughness=0.50)
MAT_MED_ATLAS = make_mat("MedBoxAtlas", (1, 1, 1, 1), roughness=0.42,
                         albedo_tex="med_box_atlas.png")
MAT_AMBER_GLASS = make_mat("AmberBottle", (0.42, 0.17, 0.05, 1), roughness=0.14, metallic=0.05)
MAT_GREEN_BOTTLE = make_mat("GreenBottle", (0.14, 0.38, 0.22, 1), roughness=0.16, metallic=0.05)
MAT_CAP_WHITE = make_mat("BottleCapWhite", (0.95, 0.94, 0.90, 1), roughness=0.35)
MAT_CAP_GOLD = make_mat("BottleCapGold", (0.86, 0.68, 0.24, 1), roughness=0.28, metallic=0.65)
MAT_LABEL_CREAM = make_mat("BottleLabel", (0.95, 0.92, 0.84, 1), roughness=0.65)
MAT_CARDBOARD = make_mat("CardboardBox", (0.68, 0.50, 0.31, 1), roughness=0.85)
MAT_JAR_CREAM = make_mat("JarCream", (0.88, 0.82, 0.68, 1), roughness=0.32)
MAT_JAR_SAGE = make_mat("JarSage", (0.55, 0.72, 0.58, 1), roughness=0.34)
MAT_JAR_ORANGE = make_mat("JarOrange", (0.84, 0.48, 0.26, 1), roughness=0.34)

MAT_GLASS = make_mat("SneezeGlass", (0.84, 0.94, 0.96, 1), roughness=0.08, metallic=0.1, alpha=0.28)
MAT_ALUM = make_mat("BrushedAluminum", (0.76, 0.78, 0.80, 1), roughness=0.28, metallic=0.85)
MAT_IRON_GATE = make_mat("IronGate", (0.52, 0.53, 0.54, 1), roughness=0.42, metallic=0.72)
MAT_WIN_FRAME = make_mat("WindowFrame", (0.86, 0.79, 0.66, 1), roughness=0.65)
MAT_CONCRETE = make_mat("ConcreteStep", (0.82, 0.76, 0.66, 1), roughness=0.88)

MAT_WATER_BODY = make_mat("WaterDispBody", (0.92, 0.92, 0.90, 1), roughness=0.32)
MAT_WATER_DARK = make_mat("WaterDispDark", (0.20, 0.22, 0.25, 1), roughness=0.48)
MAT_WATER_JUG = make_mat("WaterJugBlue", (0.06, 0.52, 0.88, 1), roughness=0.12, alpha=0.84)
MAT_TAP_RED = make_mat("TapRed", (0.90, 0.12, 0.10, 1), roughness=0.28)
MAT_TAP_BLUE = make_mat("TapBlue", (0.08, 0.42, 0.92, 1), roughness=0.28)

MAT_CLAY_POT = make_mat("ClayPot", (0.80, 0.34, 0.14, 1), roughness=0.68)
MAT_SOIL = make_mat("PottingSoil", (0.14, 0.08, 0.05, 1), roughness=0.95)
MAT_LEAF_DARK = make_mat("LeafDark", (0.10, 0.42, 0.10, 1), roughness=0.42)
MAT_LEAF_MID = make_mat("LeafMid", (0.22, 0.62, 0.14, 1), roughness=0.38)
MAT_LEAF_BRIGHT = make_mat("LeafBright", (0.44, 0.78, 0.16, 1), roughness=0.36)

MAT_RAFFIA = make_mat("RaffiaBasket", (0.82, 0.60, 0.26, 1), roughness=0.76,
                      albedo_tex="raffia_albedo.png", normal_tex="raffia_normal.png",
                      normal_strength=0.9, uv_scale=(2.5, 1.5))

MAT_CHAIR_GREEN = make_mat("ChairGreen", (0.28, 0.74, 0.22, 1), roughness=0.32)
MAT_CHAIR_PINK = make_mat("ChairPink", (0.94, 0.34, 0.50, 1), roughness=0.32)
MAT_CHAIR_BLUE = make_mat("ChairBlue", (0.16, 0.52, 0.92, 1), roughness=0.32)

MAT_BRASS = make_mat("WarmBrass", (0.90, 0.64, 0.18, 1), roughness=0.24, metallic=0.80)
MAT_BULB = make_mat("WarmBulb", (1.0, 0.94, 0.76, 1), roughness=0.1,
                    emission=(1.0, 0.86, 0.48, 1), emission_strength=6.5)
MAT_CORD = make_mat("LampCord", (0.18, 0.15, 0.12, 1), roughness=0.75)

MAT_POSTER_1 = make_mat("PosterWellness", (1, 1, 1, 1), roughness=0.72, albedo_tex="poster_wellness.png")
MAT_POSTER_2 = make_mat("PosterMeds", (1, 1, 1, 1), roughness=0.72, albedo_tex="poster_meds.png")
MAT_CALENDAR = make_mat("WallCalendar", (1, 1, 1, 1), roughness=0.68, albedo_tex="wall_calendar.png")
MAT_NOTE_CARD = make_mat("NoteCard", (0.95, 0.92, 0.83, 1), roughness=0.75)

MAT_CASH_BODY = make_mat("CashRegBody", (0.78, 0.76, 0.70, 1), roughness=0.42)
MAT_CASH_DARK = make_mat("CashRegDark", (0.18, 0.20, 0.22, 1), roughness=0.45)
MAT_CASH_SCREEN = make_mat("CashScreen", (0.14, 0.32, 0.24, 1), roughness=0.2,
                           emission=(0.2, 0.7, 0.45, 1), emission_strength=0.8)
MAT_NAIRA = make_mat("NairaNotes", (0.28, 0.58, 0.36, 1), roughness=0.65)

MAT_GEN_ORANGE = make_mat("GenOrange", (0.98, 0.34, 0.06, 1), roughness=0.24, metallic=0.12)
MAT_GEN_FRAME = make_mat("GenFrame", (0.09, 0.10, 0.12, 1), roughness=0.38, metallic=0.78)
MAT_GEN_ENGINE = make_mat("GenEngine", (0.26, 0.27, 0.30, 1), roughness=0.48, metallic=0.65)
MAT_GEN_PANEL = make_mat("GenPanel", (1, 1, 1, 1), roughness=0.38, albedo_tex="gen_panel.png")
MAT_FENCE = make_mat("WoodenFence", (0.48, 0.30, 0.20, 1), roughness=0.82,
                     albedo_tex="wood_mahogany_albedo.png", normal_tex="wood_normal.png", normal_strength=0.4)


# ---------------------------------------------------------------------------
# Mesh builders with clean UV projection and optional bevels
# ---------------------------------------------------------------------------
def link_obj(name, mesh, mat=None, loc=(0, 0, 0), rot=(0, 0, 0), smooth=False):
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = rot
    if mat is not None:
        if isinstance(mat, list):
            for m in mat:
                obj.data.materials.append(m)
        else:
            obj.data.materials.append(mat)
    if smooth:
        for p in mesh.polygons:
            p.use_smooth = True
    return obj


def box_uv(bm, scale=1.0):
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for l in f.loops:
            co = l.vert.co
            if az >= ax and az >= ay:
                l[uv_layer].uv = (co.x * scale, co.y * scale)
            elif ax >= ay:
                l[uv_layer].uv = (co.y * scale, co.z * scale)
            else:
                l[uv_layer].uv = (co.x * scale, co.z * scale)


def make_beveled_box(name, size, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, bevel=0.015, segs=2, uv_scale=0.5):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, min(size) * 0.22),
                        segments=segs, affect='EDGES', clamp_overlap=True)
    box_uv(bm, scale=uv_scale)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    return link_obj(name, mesh, mat, loc, rot, smooth=(bevel > 0))


def make_cyl(name, r1, r2, h, segs=16, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, smooth=True):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs,
                          radius1=r1, radius2=r2, depth=h)
    box_uv(bm, scale=1.0)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    return link_obj(name, mesh, mat, loc, rot, smooth=smooth)


def make_sphere(name, radius, segs=16, rings=12, loc=(0, 0, 0), mat=None, smooth=True):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=radius)
    box_uv(bm, scale=1.0)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    return link_obj(name, mesh, mat, loc, (0, 0, 0), smooth=smooth)


def make_torus(name, major_r, minor_r, maj_segs=24, min_segs=10, loc=(0, 0, 0), rot=(0, 0, 0), mat=None):
    bm = bmesh.new()
    ring_verts = []
    for i in range(maj_segs):
        theta = (i / maj_segs) * math.pi * 2
        ct, st = math.cos(theta), math.sin(theta)
        ring = []
        for j in range(min_segs):
            phi = (j / min_segs) * math.pi * 2
            cp, sp = math.cos(phi), math.sin(phi)
            r = major_r + minor_r * cp
            ring.append(bm.verts.new((r * ct, r * st, minor_r * sp)))
        ring_verts.append(ring)
    for i in range(maj_segs):
        r0 = ring_verts[i]
        r1 = ring_verts[(i + 1) % maj_segs]
        for j in range(min_segs):
            jn = (j + 1) % min_segs
            bm.faces.new((r0[j], r1[j], r1[jn], r0[jn]))
    box_uv(bm, scale=2.0)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    return link_obj(name, mesh, mat, loc, rot, smooth=True)


# ---------------------------------------------------------------------------
# 1. ARCHITECTURAL SHELL (Seamless walls + cutaway + barred window + gate)
# ---------------------------------------------------------------------------
def build_architecture():
    H = 3.55
    T = 0.22
    # Back Wall (Y = +4.25, X from -4.65 to +4.65)
    # Interior face gets SageWall, exterior/top gets CreamStucco
    make_beveled_box("Wall_Back_Ext", (9.30, 0.14, H), loc=(0.0, 4.30, H / 2), mat=MAT_CREAM, bevel=0.02, uv_scale=0.35)
    make_beveled_box("Wall_Back_Int", (9.08, 0.10, H - 0.04), loc=(0.0, 4.18, (H - 0.04) / 2), mat=MAT_SAGE, bevel=0.01, uv_scale=0.35)
    # Left Wall (X = -4.55, Y from -4.25 to +4.35)
    make_beveled_box("Wall_Left_Ext", (0.14, 8.68, H), loc=(-4.60, 0.04, H / 2), mat=MAT_CREAM, bevel=0.02, uv_scale=0.35)
    make_beveled_box("Wall_Left_Int", (0.10, 8.46, H - 0.04), loc=(-4.48, 0.02, (H - 0.04) / 2), mat=MAT_SAGE, bevel=0.01, uv_scale=0.35)

    # Low architectural cutaway plinth along front-left edge (unobstructed isometric view!)
    make_beveled_box("Wall_FrontLeft_Cut", (3.15, 0.20, 0.22), loc=(-3.05, -4.25, 0.11), mat=MAT_CUTAWAY, bevel=0.02)
    # Low cutaway edge along right side
    make_beveled_box("Wall_Right_Cut", (0.20, 8.55, 0.18), loc=(4.60, 0.02, 0.09), mat=MAT_CUTAWAY, bevel=0.02)

    # Interior warm timber skirting/baseboard along Left & Back walls
    make_beveled_box("Baseboard_Back", (9.05, 0.04, 0.13), loc=(0.0, 4.12, 0.065), mat=MAT_TRIM, bevel=0.008)
    make_beveled_box("Baseboard_Left", (0.04, 8.40, 0.13), loc=(-4.42, 0.02, 0.065), mat=MAT_TRIM, bevel=0.008)

    # Front-Right Doorway & Barred Window Wall — built as ONE seamless extruded mesh (zero seams!)
    # X from -1.55 to +4.65, doorway X in [-1.35, +1.35] Z in [0, 2.55], window X in [2.25, 3.85] Z in [1.05, 2.45]
    # Stepped cutaway silhouette on top-left of doorway matching the reference artwork!
    bm = bmesh.new()
    def add_wall_quad(x0, z0, x1, z1, y0=-4.36, y1=-4.14):
        v0 = bm.verts.new((x0, y0, z0))
        v1 = bm.verts.new((x1, y0, z0))
        v2 = bm.verts.new((x1, y0, z1))
        v3 = bm.verts.new((x0, y0, z1))
        bm.faces.new((v0, v1, v2, v3))

    # Build contiguous grid of wall rectangles around doorway & window (no overlapping boxes!)
    add_wall_quad(-1.55, 0.0,  -1.35, 2.68)   # Left door jamb
    add_wall_quad(-1.55, 2.68, -0.40, 2.98)   # Cutaway low lintel left
    add_wall_quad(-0.40, 2.55,  1.35, 3.22)   # Lintel right (stepped up)
    add_wall_quad(-1.35, 2.55, -0.40, 2.68)   # Fill above left doorway
    add_wall_quad( 1.35, 0.0,   2.25, H)      # Pier between door & window
    add_wall_quad( 2.25, 0.0,   3.85, 1.05)   # Below window
    add_wall_quad( 2.25, 2.45,  3.85, H)      # Above window
    add_wall_quad( 3.85, 0.0,   4.68, H)      # Far right corner pier
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.002)
    res = bmesh.ops.extrude_face_region(bm, geom=bm.faces[:])
    ex_verts = [g for g in res['geom'] if isinstance(g, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=ex_verts, vec=(0, T, 0))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    box_uv(bm, scale=0.35)
    fw_mesh = bpy.data.meshes.new("Wall_Front_Seamless")
    bm.to_mesh(fw_mesh)
    bm.free()
    link_obj("Wall_Front_Seamless", fw_mesh, MAT_CREAM)

    # Interior sage plaster lining on the solid front-right wall sections
    make_beveled_box("Wall_Front_Int_Mid", (0.86, 0.025, H - 0.08), loc=(1.80, -4.125, (H - 0.08) / 2), mat=MAT_SAGE, bevel=0.004)
    make_beveled_box("Wall_Front_Int_R", (0.78, 0.025, H - 0.08), loc=(4.24, -4.125, (H - 0.08) / 2), mat=MAT_SAGE, bevel=0.004)
    make_beveled_box("Wall_Front_Int_Bot", (1.60, 0.025, 1.02), loc=(3.05, -4.125, 0.51), mat=MAT_SAGE, bevel=0.004)

    # Window concrete sill & wooden casement frame
    make_beveled_box("Win_Sill", (1.72, 0.30, 0.08), loc=(3.05, -4.25, 1.05), mat=MAT_CONCRETE, bevel=0.012)
    make_beveled_box("Win_Frame_Top", (1.62, 0.14, 0.07), loc=(3.05, -4.25, 2.43), mat=MAT_WIN_FRAME, bevel=0.008)
    make_beveled_box("Win_Frame_L", (0.07, 0.14, 1.38), loc=(2.28, -4.25, 1.75), mat=MAT_WIN_FRAME, bevel=0.008)
    make_beveled_box("Win_Frame_R", (0.07, 0.14, 1.38), loc=(3.82, -4.25, 1.75), mat=MAT_WIN_FRAME, bevel=0.008)
    # Iron burglar bars (vertical + horizontal)
    for vx in [2.52, 2.78, 3.05, 3.32, 3.58]:
        make_cyl(f"WinBarV_{vx:.2f}", 0.014, 0.014, 1.36, segs=8, loc=(vx, -4.26, 1.75), mat=MAT_IRON_GATE)
    for hz in [1.38, 1.75, 2.12]:
        make_cyl(f"WinBarH_{hz:.2f}", 0.014, 0.014, 1.54, segs=8,
                 loc=(3.05, -4.26, hz), rot=(0, math.pi / 2, 0), mat=MAT_IRON_GATE)

    # Iconic Nigerian Collapsible Iron Accordion Security Gate (swung open!)
    def build_gate_leaf(side: int):
        # side = -1 (left leaf hinged at X=-1.34) or +1 (right leaf hinged at X=+1.34)
        pivot = bpy.data.objects.new(f"GatePivot_{side}", None)
        scene.collection.objects.link(pivot)
        pivot.location = (side * 1.34, -4.34, 0.0)
        pivot.rotation_euler = (0, 0, side * math.radians(68))
        leaf_w = 0.78
        leaf_h = 2.50
        # Top & bottom steel channel rails
        for rz, tag in [(0.04, "Bot"), (leaf_h - 0.04, "Top")]:
            b = make_beveled_box(f"GateRail_{side}_{tag}", (leaf_w, 0.045, 0.045),
                                 loc=(-side * leaf_w / 2, 0, rz), mat=MAT_IRON_GATE, bevel=0.004)
            b.parent = pivot
        # 5 vertical steel pickets
        n_pickets = 5
        for i in range(n_pickets):
            px = -side * (0.04 + i * (leaf_w - 0.08) / (n_pickets - 1))
            p = make_beveled_box(f"GatePicket_{side}_{i}", (0.028, 0.032, leaf_h),
                                 loc=(px, 0, leaf_h / 2), mat=MAT_IRON_GATE, bevel=0.003)
            p.parent = pivot
        # Criss-cross diamond lattice bars
        for row in range(6):
            cz = 0.25 + row * 0.39
            for ang in [0.62, -0.62]:
                bar = make_beveled_box(f"GateDiag_{side}_{row}_{ang:.1f}", (0.82, 0.016, 0.016),
                                       loc=(-side * leaf_w / 2, 0, cz), rot=(0, ang, 0), mat=MAT_IRON_GATE, bevel=0.002)
                bar.parent = pivot

    build_gate_leaf(-1)
    build_gate_leaf(1)

    # Exterior wooden backyard fence on the far left + neighboring Lagos house corner + tropical banana tree!
    for i in range(11):
        fy = -3.8 + i * 0.78
        h_var = 1.65 + (i % 3) * 0.08
        make_beveled_box(f"FencePicket_{i}", (0.06, 0.68, h_var),
                         loc=(-5.65, fy, h_var / 2), mat=MAT_FENCE, bevel=0.008)
    make_beveled_box("FenceRail_Top", (0.08, 8.6, 0.09), loc=(-5.58, 0.1, 1.32), mat=MAT_DARK_WOOD, bevel=0.008)
    make_beveled_box("FenceRail_Bot", (0.08, 8.6, 0.09), loc=(-5.58, 0.1, 0.45), mat=MAT_DARK_WOOD, bevel=0.008)

    # Neighboring warm ochre building corner behind the left fence (exact reference framing!)
    make_beveled_box("Neighbor_House", (2.6, 3.2, 4.2), loc=(-7.3, 3.4, 2.1), mat=MAT_CREAM, bevel=0.04, uv_scale=0.3)
    make_beveled_box("Neighbor_Eave", (2.9, 3.5, 0.22), loc=(-7.2, 3.4, 4.25), mat=MAT_DARK_WOOD, bevel=0.03)
    # Concrete sidewalk curb & small sunlit pebbles/tufts beside the generator
    for pi, (px, py, ps) in enumerate([(4.15, -5.85, 0.11), (4.62, -5.62, 0.08), (3.15, -5.95, 0.09), (5.05, -5.25, 0.12)]):
        make_sphere(f"Pebble_{pi}", ps, segs=10, rings=8, loc=(px, py, ps * 0.45), mat=MAT_CONCRETE)


# ---------------------------------------------------------------------------
# 2. HERO WOODEN MEDICINE SHELVES + DENSE TEXTURED INVENTORY
# ---------------------------------------------------------------------------
def make_atlas_box(name, size, loc, rot_z, atlas_idx):
    """Create a medicine box whose UVs map cleanly to cell `atlas_idx` (0..15) in med_box_atlas.png."""
    r, c = divmod(atlas_idx % 16, 4)
    u0, u1 = c * 0.25 + 0.008, (c + 1) * 0.25 - 0.008
    # Remember Blender UV v=0 is bottom, image row 0 is top
    v1 = 1.0 - (r * 0.25 + 0.008)
    v0 = 1.0 - ((r + 1) * 0.25 - 0.008)

    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=0.006, segments=1, affect='EDGES', clamp_overlap=True)
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        # Project each face into the selected atlas tile
        if abs(n.x) > 0.5:
            coords = [(l, l.vert.co.y, l.vert.co.z) for l in f.loops]
        elif abs(n.y) > 0.5:
            coords = [(l, l.vert.co.x, l.vert.co.z) for l in f.loops]
        else:
            coords = [(l, l.vert.co.x, l.vert.co.y) for l in f.loops]
        xs = [p[1] for p in coords]
        ys = [p[2] for p in coords]
        minx, maxx = min(xs), max(xs)
        miny, maxy = min(ys), max(ys)
        dx = max(1e-4, maxx - minx)
        dy = max(1e-4, maxy - miny)
        for l, px, py in coords:
            u = u0 + ((px - minx) / dx) * (u1 - u0)
            v = v0 + ((py - miny) / dy) * (v1 - v0)
            l[uv_layer].uv = (u, v)

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    return link_obj(name, mesh, MAT_MED_ATLAS, loc=loc, rot=(0, 0, rot_z), smooth=False)


def make_syrup_bottle(name, loc, h=0.22, r=0.042, mat_glass=MAT_AMBER_GLASS, cap_mat=MAT_CAP_WHITE):
    # Body + tapered neck + cap + paper label
    body_h = h * 0.68
    neck_h = h * 0.20
    cap_h = h * 0.12
    make_cyl(f"{name}_Body", r, r * 0.96, body_h, segs=12, loc=(loc[0], loc[1], loc[2] + body_h / 2), mat=mat_glass)
    make_cyl(f"{name}_Label", r * 1.02, r * 1.01, body_h * 0.58, segs=12,
             loc=(loc[0], loc[1], loc[2] + body_h * 0.50), mat=MAT_LABEL_CREAM)
    make_cyl(f"{name}_Neck", r * 0.85, r * 0.42, neck_h, segs=10,
             loc=(loc[0], loc[1], loc[2] + body_h + neck_h / 2), mat=mat_glass)
    make_cyl(f"{name}_Cap", r * 0.48, r * 0.48, cap_h, segs=10,
             loc=(loc[0], loc[1], loc[2] + body_h + neck_h + cap_h / 2), mat=cap_mat)


def build_shelving_unit(tag, x_center, y_center, width, height, depth=0.46, n_shelves=5):
    # Back panel
    make_beveled_box(f"{tag}_Back", (0.035, width, height),
                     loc=(x_center - depth / 2 + 0.02, y_center, height / 2), mat=MAT_DARK_WOOD, bevel=0.005)
    # Left & Right side uprights
    for s in (-1, 1):
        make_beveled_box(f"{tag}_Side_{s}", (depth, 0.055, height),
                         loc=(x_center, y_center + s * (width / 2 - 0.028), height / 2), mat=MAT_WOOD, bevel=0.01)
    # Crown top molding & base plinth
    make_beveled_box(f"{tag}_Crown", (depth + 0.05, width + 0.06, 0.065),
                     loc=(x_center + 0.015, y_center, height + 0.03), mat=MAT_WOOD, bevel=0.012)
    make_beveled_box(f"{tag}_Plinth", (depth - 0.02, width, 0.11),
                     loc=(x_center, y_center, 0.055), mat=MAT_DARK_WOOD, bevel=0.008)

    # Horizontal shelves & densely curated inventory
    shelf_zs = [0.12 + i * ((height - 0.24) / (n_shelves - 1)) for i in range(n_shelves)]
    for si, sz in enumerate(shelf_zs):
        make_beveled_box(f"{tag}_Board_{si}", (depth - 0.03, width - 0.09, 0.038),
                         loc=(x_center + 0.01, y_center, sz), mat=MAT_WOOD, bevel=0.006)
        if si == n_shelves - 1:
            continue  # top surface gets plants & jars

        shelf_top = sz + 0.019
        y_cur = y_center - width / 2 + 0.14
        y_max = y_center + width / 2 - 0.14
        item_i = 0
        while y_cur < y_max - 0.08:
            # Bottom shelf: mix of wholesale cardboard boxes & larger bottles
            if si == 0 and rng.random() < 0.45:
                bw = rng.uniform(0.24, 0.34)
                bh = rng.uniform(0.20, 0.28)
                bd = rng.uniform(0.24, 0.30)
                if y_cur + bw > y_max:
                    break
                make_beveled_box(f"{tag}_Carton_{si}_{item_i}", (bd, bw, bh),
                                 loc=(x_center + 0.03, y_cur + bw / 2, shelf_top + bh / 2),
                                 rot=(0, 0, rng.uniform(-0.07, 0.07)), mat=MAT_CARDBOARD, bevel=0.008)
                y_cur += bw + 0.04
            elif rng.random() < 0.28:
                # Cluster of 2-3 amber/green syrup bottles
                for bi in range(2):
                    if y_cur + 0.10 > y_max:
                        break
                    bh = rng.uniform(0.18, 0.25)
                    br = rng.uniform(0.036, 0.048)
                    bmat = MAT_AMBER_GLASS if (item_i + bi) % 3 != 0 else MAT_GREEN_BOTTLE
                    cmat = MAT_CAP_GOLD if (item_i + bi) % 2 == 0 else MAT_CAP_WHITE
                    make_syrup_bottle(f"{tag}_Bot_{si}_{item_i}_{bi}",
                                      (x_center + rng.uniform(0.02, 0.11), y_cur + 0.05, shelf_top),
                                      h=bh, r=br, mat_glass=bmat, cap_mat=cmat)
                    y_cur += 0.105
            else:
                # Textured medicine box (sometimes stacked 2 high!)
                bw = rng.uniform(0.13, 0.22)
                bh = rng.uniform(0.14, 0.24)
                bd = rng.uniform(0.14, 0.22)
                if y_cur + bw > y_max:
                    break
                atlas_id = rng.randint(0, 15)
                rot_z = rng.uniform(-0.08, 0.08)
                make_atlas_box(f"{tag}_Med_{si}_{item_i}", (bd, bw, bh),
                               (x_center + rng.uniform(0.02, 0.08), y_cur + bw / 2, shelf_top + bh / 2),
                               rot_z, atlas_id)
                # Occasional second smaller box stacked on top
                if bh < 0.19 and rng.random() < 0.45:
                    bh2 = rng.uniform(0.09, 0.13)
                    make_atlas_box(f"{tag}_MedTop_{si}_{item_i}", (bd * 0.88, bw * 0.88, bh2),
                                   (x_center + 0.04, y_cur + bw / 2, shelf_top + bh + bh2 / 2),
                                   rot_z + rng.uniform(-0.1, 0.1), (atlas_id + 5) % 16)
                y_cur += bw + 0.028
            item_i += 1

    # Top shelf apothecary jars
    jar_mats = [MAT_JAR_CREAM, MAT_JAR_ORANGE, MAT_JAR_SAGE]
    for ji in range(4):
        jy = y_center + width * 0.10 + ji * 0.24
        if jy < y_center + width / 2 - 0.12:
            jh = rng.uniform(0.24, 0.34)
            jr = rng.uniform(0.075, 0.095)
            make_cyl(f"{tag}_Jar_{ji}", jr, jr * 0.94, jh, segs=14,
                     loc=(x_center + 0.02, jy, height + 0.06 + jh / 2), mat=jar_mats[ji % 3])
            make_cyl(f"{tag}_JarLid_{ji}", jr * 1.03, jr * 1.0, 0.045, segs=14,
                     loc=(x_center + 0.02, jy, height + 0.06 + jh + 0.02), mat=MAT_WOOD)


# ---------------------------------------------------------------------------
# 3. WATER DISPENSER (between the two shelves)
# ---------------------------------------------------------------------------
def build_water_dispenser(loc=(-4.05, 0.62, 0.0)):
    x, y, z = loc
    # Cabinet body
    make_beveled_box("WaterDisp_Body", (0.42, 0.42, 0.98), loc=(x, y, 0.49), mat=MAT_WATER_BODY, bevel=0.022)
    # Recessed dispensing alcove
    make_beveled_box("WaterDisp_Bay", (0.08, 0.28, 0.28), loc=(x + 0.19, y, 0.72), mat=MAT_WATER_DARK, bevel=0.008)
    # Drip tray
    make_beveled_box("WaterDisp_Tray", (0.12, 0.28, 0.035), loc=(x + 0.21, y, 0.59), mat=MAT_WATER_DARK, bevel=0.006)
    # Red & blue taps
    make_beveled_box("WaterDisp_TapRed", (0.06, 0.04, 0.06), loc=(x + 0.22, y - 0.065, 0.81), mat=MAT_TAP_RED, bevel=0.006)
    make_beveled_box("WaterDisp_TapBlue", (0.06, 0.04, 0.06), loc=(x + 0.22, y + 0.065, 0.81), mat=MAT_TAP_BLUE, bevel=0.006)
    # Collar & 19L ribbed sky-blue water jug
    make_cyl("WaterDisp_Collar", 0.12, 0.15, 0.08, segs=16, loc=(x, y, 1.01), mat=MAT_WATER_BODY)
    make_cyl("WaterDisp_JugBase", 0.16, 0.16, 0.44, segs=18, loc=(x, y, 1.26), mat=MAT_WATER_JUG)
    make_cyl("WaterDisp_JugTop", 0.16, 0.11, 0.08, segs=18, loc=(x, y, 1.52), mat=MAT_WATER_JUG)
    # Subtle water jug ribs
    for rz in [1.14, 1.26, 1.38]:
        make_cyl(f"WaterDisp_Rib_{rz:.2f}", 0.166, 0.166, 0.022, segs=18, loc=(x, y, rz), mat=MAT_WATER_JUG)


# ---------------------------------------------------------------------------
# 4. LUSH MULTI-LEAF BOTANICAL PLANTS (Ferns, Trailing Pothos, Banana Leaves)
# ---------------------------------------------------------------------------
def make_leaf_mesh(name, length=0.22, width=0.10, arch=0.05):
    bm = bmesh.new()
    # Curved diamond/lanceolate leaf with midrib crease
    v0 = bm.verts.new((0.0, 0.0, 0.0))
    v1 = bm.verts.new((length * 0.35, -width * 0.5, arch * 0.6))
    v2 = bm.verts.new((length * 0.35, 0.0, arch * 0.4))
    v3 = bm.verts.new((length * 0.35, width * 0.5, arch * 0.6))
    v4 = bm.verts.new((length * 0.72, -width * 0.38, arch * 0.5))
    v5 = bm.verts.new((length * 0.72, 0.0, arch * 0.3))
    v6 = bm.verts.new((length * 0.72, width * 0.38, arch * 0.5))
    v7 = bm.verts.new((length, 0.0, -arch * 0.3))
    bm.faces.new((v0, v1, v2))
    bm.faces.new((v0, v2, v3))
    bm.faces.new((v1, v4, v5, v2))
    bm.faces.new((v2, v5, v6, v3))
    bm.faces.new((v4, v7, v5))
    bm.faces.new((v5, v7, v6))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for p in mesh.polygons:
        p.use_smooth = True
    return mesh


def build_potted_fern(name, loc, scale=1.0):
    x, y, z = loc
    # Terracotta pot + rim + soil
    make_cyl(f"{name}_Pot", 0.11 * scale, 0.15 * scale, 0.22 * scale, segs=14,
             loc=(x, y, z + 0.11 * scale), mat=MAT_CLAY_POT)
    make_cyl(f"{name}_Rim", 0.16 * scale, 0.16 * scale, 0.04 * scale, segs=14,
             loc=(x, y, z + 0.21 * scale), mat=MAT_CLAY_POT)
    make_cyl(f"{name}_Soil", 0.135 * scale, 0.135 * scale, 0.02 * scale, segs=12,
             loc=(x, y, z + 0.22 * scale), mat=MAT_SOIL)
    # 16 radiating arched fern fronds
    leaf_mats = [MAT_LEAF_DARK, MAT_LEAF_MID, MAT_LEAF_BRIGHT]
    for i in range(16):
        ang = (i / 16.0) * math.pi * 2 + rng.uniform(-0.15, 0.15)
        pitch = rng.uniform(-0.55, -0.15) if i % 2 == 0 else rng.uniform(-0.95, -0.55)
        l_len = rng.uniform(0.32, 0.48) * scale
        mesh = make_leaf_mesh(f"{name}_Frond_{i}", length=l_len, width=0.11 * scale, arch=0.07 * scale)
        link_obj(f"{name}_Frond_{i}", mesh, leaf_mats[i % 3],
                 loc=(x, y, z + 0.23 * scale), rot=(0, pitch, ang), smooth=True)


def build_trailing_pothos(name, loc):
    x, y, z = loc
    make_cyl(f"{name}_Pot", 0.12, 0.16, 0.22, segs=14, loc=(x, y, z + 0.11), mat=MAT_CLAY_POT)
    make_cyl(f"{name}_Rim", 0.17, 0.17, 0.04, segs=14, loc=(x, y, z + 0.21), mat=MAT_CLAY_POT)
    make_cyl(f"{name}_Soil", 0.14, 0.14, 0.02, segs=12, loc=(x, y, z + 0.22), mat=MAT_SOIL)
    # Crown foliage
    leaf_mats = [MAT_LEAF_DARK, MAT_LEAF_MID, MAT_LEAF_BRIGHT]
    for i in range(12):
        ang = (i / 12.0) * math.pi * 2
        mesh = make_leaf_mesh(f"{name}_TopLeaf_{i}", length=0.22, width=0.12, arch=0.04)
        link_obj(f"{name}_TopLeaf_{i}", mesh, leaf_mats[i % 3],
                 loc=(x, y, z + 0.23), rot=(0, rng.uniform(-0.6, 0.1), ang), smooth=True)
    # 5 cascading trailing vines hanging down front & side of shelf (like reference!)
    vine_dirs = [(0.22, -0.05), (0.20, 0.14), (0.18, -0.22), (0.24, 0.06), (0.14, -0.32)]
    for vi, (dx, dy) in enumerate(vine_dirs):
        steps = 7 + (vi % 3) * 2
        for si in range(steps):
            t = si / max(1, steps - 1)
            lx = x + dx + math.sin(t * 4.0 + vi) * 0.04
            ly = y + dy + math.cos(t * 3.0 + vi) * 0.05
            lz = z + 0.18 - t * (0.85 + (vi % 2) * 0.35)
            mesh = make_leaf_mesh(f"{name}_Vine_{vi}_{si}", length=0.14, width=0.095, arch=0.02)
            link_obj(f"{name}_Vine_{vi}_{si}", mesh, leaf_mats[(vi + si) % 3],
                     loc=(lx, ly, lz), rot=(rng.uniform(-0.3, 0.3), rng.uniform(0.3, 0.9), rng.uniform(-0.8, 0.8)),
                     smooth=True)


def build_banana_plant(name, loc=(4.65, -4.55, 0.0)):
    x, y, z = loc
    # Lush twin tropical stalks + 15 arching broad banana fronds
    make_cyl(f"{name}_Stalk1", 0.09, 0.06, 0.85, segs=10, loc=(x, y, 0.42), mat=MAT_LEAF_DARK)
    make_cyl(f"{name}_Stalk2", 0.07, 0.05, 0.62, segs=10, loc=(x + 0.16, y - 0.10, 0.31), mat=MAT_LEAF_DARK)
    leaf_mats = [MAT_LEAF_DARK, MAT_LEAF_MID, MAT_LEAF_BRIGHT]
    for i in range(15):
        ang = math.radians(-130 + i * 24)
        pitch = rng.uniform(-1.05, -0.25)
        mesh = make_leaf_mesh(f"{name}_Leaf_{i}", length=rng.uniform(0.95, 1.38), width=0.36, arch=0.16)
        link_obj(f"{name}_Leaf_{i}", mesh, leaf_mats[i % 3],
                 loc=(x + (i % 2) * 0.12, y - (i % 2) * 0.06, 0.55 + (i % 4) * 0.11),
                 rot=(rng.uniform(-0.2, 0.2), pitch, ang), smooth=True)


# ---------------------------------------------------------------------------
# 5. HERO DISPENSING COUNTER + SNEEZE GUARD + CASH REGISTER + RAFFIA BASKET
# ---------------------------------------------------------------------------
def build_counter():
    cx, cy = -0.40, 0.85
    cw, cd, ch = 3.65, 0.88, 0.96
    # Base recessed kickplate
    make_beveled_box("Counter_Kick", (cw - 0.10, cd - 0.12, 0.12), loc=(cx, cy, 0.06), mat=MAT_DARK_WOOD, bevel=0.008)
    # Main cabinet body
    make_beveled_box("Counter_Body", (cw, cd - 0.06, ch - 0.16), loc=(cx, cy, 0.12 + (ch - 0.16) / 2),
                     mat=MAT_WOOD, bevel=0.015)
    # 4 shaker recessed front panels (facing customer side -Y)
    for i in range(4):
        px = cx - cw / 2 + 0.48 + i * 0.89
        make_beveled_box(f"Counter_PanelFrame_{i}", (0.76, 0.035, 0.62),
                         loc=(px, cy - (cd - 0.06) / 2 - 0.01, 0.52), mat=MAT_DARK_WOOD, bevel=0.008)
        make_beveled_box(f"Counter_PanelIn_{i}", (0.66, 0.022, 0.52),
                         loc=(px, cy - (cd - 0.06) / 2 - 0.018, 0.52), mat=MAT_WOOD, bevel=0.005)
    # Overhanging beveled wooden countertop
    make_beveled_box("Counter_Top", (cw + 0.12, cd + 0.08, 0.075), loc=(cx, cy, ch - 0.02),
                     mat=MAT_WOOD, bevel=0.018)

    # Glass Sneeze-Guard Partition with brushed aluminum channels & center pass-through gap
    gy = cy - 0.22
    gz_base = ch + 0.02
    gh = 0.62
    for side, sx, pw in [(-1, cx - 1.12, 1.28), (1, cx + 1.12, 1.28)]:
        # Glass pane
        make_beveled_box(f"Sneeze_Glass_{side}", (pw, 0.016, gh),
                         loc=(sx, gy, gz_base + gh / 2), mat=MAT_GLASS, bevel=0.002)
        # Bottom & top brushed aluminum rails
        make_beveled_box(f"Sneeze_RailBot_{side}", (pw + 0.04, 0.038, 0.036),
                         loc=(sx, gy, gz_base + 0.018), mat=MAT_ALUM, bevel=0.005)
        make_beveled_box(f"Sneeze_RailTop_{side}", (pw + 0.04, 0.032, 0.026),
                         loc=(sx, gy, gz_base + gh), mat=MAT_ALUM, bevel=0.004)
        # Vertical end posts
        for end in (-1, 1):
            make_beveled_box(f"Sneeze_Post_{side}_{end}", (0.036, 0.038, gh + 0.04),
                             loc=(sx + end * (pw / 2), gy, gz_base + gh / 2), mat=MAT_ALUM, bevel=0.005)

    # Detailed Cash Register / POS Terminal on right side of counter
    rx, ry, rz = cx + 1.18, cy + 0.08, ch + 0.02
    make_beveled_box("CashReg_Drawer", (0.44, 0.40, 0.11), loc=(rx, ry, rz + 0.055), mat=MAT_CASH_BODY, bevel=0.01)
    make_beveled_box("CashReg_Upper", (0.38, 0.30, 0.15), loc=(rx, ry + 0.03, rz + 0.17), mat=MAT_CASH_BODY, bevel=0.012)
    make_beveled_box("CashReg_Keypad", (0.30, 0.16, 0.04), loc=(rx, ry - 0.06, rz + 0.13),
                     rot=(0.35, 0, 0), mat=MAT_CASH_DARK, bevel=0.006)
    make_beveled_box("CashReg_Display", (0.20, 0.05, 0.10), loc=(rx + 0.05, ry + 0.10, rz + 0.28),
                     mat=MAT_CASH_SCREEN, bevel=0.006)
    make_cyl("CashReg_Receipt", 0.038, 0.038, 0.075, segs=12, loc=(rx - 0.11, ry + 0.08, rz + 0.27),
             rot=(0, math.pi / 2, 0), mat=MAT_NOTE_CARD)

    # Medicine boxes & Naira banknotes at center pass-through!
    make_atlas_box("Counter_Med_1", (0.16, 0.11, 0.055), (cx - 0.12, cy - 0.10, rz + 0.028), 0.22, 1)
    make_atlas_box("Counter_Med_2", (0.14, 0.10, 0.048), (cx + 0.16, cy - 0.08, rz + 0.024), -0.18, 0)
    make_beveled_box("Counter_Naira_1", (0.13, 0.07, 0.012), loc=(cx + 0.02, cy - 0.24, rz + 0.008),
                     rot=(0, 0, 0.12), mat=MAT_NAIRA, bevel=0.002)
    make_atlas_box("Counter_Med_Left1", (0.17, 0.12, 0.09), (cx - 1.25, cy + 0.08, rz + 0.045), 0.12, 5)
    make_atlas_box("Counter_Med_Left2", (0.14, 0.10, 0.07), (cx - 1.24, cy + 0.08, rz + 0.125), -0.15, 2)

    # Sculpted Woven Raffia Basket on the floor in front-left of counter
    bx, by = -2.45, 0.15
    make_cyl("Raffia_Basket", 0.20, 0.27, 0.40, segs=20, loc=(bx, by, 0.20), mat=MAT_RAFFIA)
    make_torus("Raffia_Rim", 0.268, 0.024, maj_segs=24, min_segs=10, loc=(bx, by, 0.40), mat=MAT_RAFFIA)
    # Twin handle loops
    for s in (-1, 1):
        make_torus(f"Raffia_Handle_{s}", 0.065, 0.014, maj_segs=16, min_segs=8,
                   loc=(bx + s * 0.26, by, 0.42), rot=(0, math.pi / 2, 0), mat=MAT_RAFFIA)


# ---------------------------------------------------------------------------
# 6. THREE ICONIC MOLDED NIGERIAN PLASTIC CHAIRS (Green, Pink, Blue)
# ---------------------------------------------------------------------------
def build_waiting_chairs():
    # Positioned clearly in the open sunlit waiting area to the right of the counter
    chairs = [
        ("Chair_Green", (1.65, -0.45, 0.0), MAT_CHAIR_GREEN, 0.35),
        ("Chair_Pink",  (2.22, -0.15, 0.0), MAT_CHAIR_PINK,  0.42),
        ("Chair_Blue",  (2.78,  0.18, 0.0), MAT_CHAIR_BLUE,  0.48),
    ]
    for name, (x, y, z), mat, yaw in chairs:
        root = bpy.data.objects.new(name, None)
        scene.collection.objects.link(root)
        root.location = (x, y, z)
        root.rotation_euler = (0, 0, yaw)
        # Sculpted curved seat
        seat = make_beveled_box(f"{name}_Seat", (0.46, 0.44, 0.05), loc=(0, 0, 0.43), mat=mat, bevel=0.018)
        seat.parent = root
        # Slightly reclined backrest with 2 side rails + top crest + 3 vertical slats
        for sx in (-0.19, 0.19):
            post = make_beveled_box(f"{name}_BackPost_{sx:.2f}", (0.045, 0.04, 0.46),
                                    loc=(sx, -0.20, 0.65), rot=(-0.14, 0, 0), mat=mat, bevel=0.01)
            post.parent = root
        crest = make_beveled_box(f"{name}_Crest", (0.44, 0.045, 0.10),
                                 loc=(0, -0.23, 0.85), rot=(-0.14, 0, 0), mat=mat, bevel=0.015)
        crest.parent = root
        for slx in (-0.09, 0.0, 0.09):
            slat = make_beveled_box(f"{name}_Slat_{slx:.2f}", (0.042, 0.028, 0.36),
                                    loc=(slx, -0.205, 0.65), rot=(-0.14, 0, 0), mat=mat, bevel=0.008)
            slat.parent = root
        # 4 gently splayed tapered plastic legs
        for lx in (-0.18, 0.18):
            for ly in (-0.17, 0.17):
                leg = make_cyl(f"{name}_Leg_{lx:.1f}_{ly:.1f}", 0.018, 0.028, 0.43, segs=10,
                               loc=(lx, ly, 0.215),
                               rot=(ly * 0.32, -lx * 0.32, 0), mat=mat)
                leg.parent = root


# ---------------------------------------------------------------------------
# 7. WALL POSTERS, CALENDAR & BRASS PENDANT LAMP
# ---------------------------------------------------------------------------
def build_wall_art_and_lamp():
    # Helper for properly UV-mapped vertical poster facing -Y (into the room)
    def make_poster(name, w, h, loc, mat, rot_z=0.0):
        bm = bmesh.new()
        v0 = bm.verts.new((-w / 2, 0, -h / 2))
        v1 = bm.verts.new((w / 2, 0, -h / 2))
        v2 = bm.verts.new((w / 2, 0, h / 2))
        v3 = bm.verts.new((-w / 2, 0, h / 2))
        f = bm.faces.new((v0, v1, v2, v3))
        uv = bm.loops.layers.uv.verify()
        # Front face facing -Y (into the room) with right-side-up UVs
        f.loops[0][uv].uv = (0, 0)
        f.loops[1][uv].uv = (1, 0)
        f.loops[2][uv].uv = (1, 1)
        f.loops[3][uv].uv = (0, 1)
        # Extrude slight paper thickness backward into +Y wall
        res = bmesh.ops.extrude_face_region(bm, geom=[f])
        verts_ex = [g for g in res['geom'] if isinstance(g, bmesh.types.BMVert)]
        bmesh.ops.translate(bm, verts=verts_ex, vec=(0, 0.012, 0))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        # Ensure front face (-Y normal) has right-side-up UVs
        for face in bm.faces:
            if face.normal.y < -0.5:
                for lp in face.loops:
                    u = (lp.vert.co.x + w / 2) / w
                    v = (lp.vert.co.z + h / 2) / h
                    lp[uv].uv = (u, v)
        mesh = bpy.data.meshes.new(name)
        bm.to_mesh(mesh)
        bm.free()
        return link_obj(name, mesh, mat, loc=loc, rot=(0, 0, rot_z))

    wy = 4.11
    make_poster("Poster_Wellness", 0.78, 0.96, (0.78, wy, 2.28), MAT_POSTER_1)
    make_poster("Poster_Meds", 0.68, 0.84, (1.82, wy, 2.22), MAT_POSTER_2)
    make_poster("Wall_Calendar", 0.62, 0.80, (2.72, wy, 2.18), MAT_CALENDAR)
    make_poster("Poster_Notice", 0.34, 0.44, (1.34, wy, 1.58), MAT_NOTE_CARD)

    # Brass/Enamel Hanging Pendant Lamp above the counter
    lx, ly = -0.40, 0.85
    make_cyl("Pendant_Canopy", 0.08, 0.05, 0.05, segs=16, loc=(lx, ly, 3.45), mat=MAT_BRASS)
    make_cyl("Pendant_Cord", 0.012, 0.012, 0.92, segs=10, loc=(lx, ly, 2.98), mat=MAT_CORD)
    make_cyl("Pendant_Neck", 0.065, 0.04, 0.11, segs=16, loc=(lx, ly, 2.50), mat=MAT_BRASS)
    make_cyl("Pendant_Shade", 0.34, 0.075, 0.22, segs=24, loc=(lx, ly, 2.36), mat=MAT_BRASS)
    # Warm glowing bulb inside shade
    make_sphere("Pendant_Bulb", 0.078, segs=16, rings=12, loc=(lx, ly, 2.26), mat=MAT_BULB)


# ---------------------------------------------------------------------------
# 8. SCULPTED PORTABLE GENERATOR ("I Better Pass My Neighbor")
# ---------------------------------------------------------------------------
def build_generator(loc=(3.45, -5.20, 0.0)):
    x, y, z = loc
    root = bpy.data.objects.new("Generator_Root", None)
    scene.collection.objects.link(root)
    root.location = (x, y, z)
    root.rotation_euler = (0, 0, math.radians(-16))

    W, D, H = 0.86, 0.56, 0.62
    r_tube = 0.022
    # 4 rubber feet
    for fx in (-W / 2 + 0.06, W / 2 - 0.06):
        for fy in (-D / 2 + 0.06, D / 2 - 0.06):
            ft = make_cyl(f"Gen_Foot_{fx:.1f}_{fy:.1f}", 0.036, 0.030, 0.05, segs=10,
                          loc=(fx, fy, 0.025), mat=MAT_GEN_FRAME)
            ft.parent = root
    # Tubular black steel roll-cage frame (4 vertical posts + 4 top rails + 4 bottom rails)
    for sx in (-1, 1):
        for sy in (-1, 1):
            p = make_cyl(f"Gen_Post_{sx}_{sy}", r_tube, r_tube, H - 0.05, segs=10,
                         loc=(sx * W / 2, sy * D / 2, 0.05 + (H - 0.05) / 2), mat=MAT_GEN_FRAME)
            p.parent = root
    for sz, tag in [(0.06, "Bot"), (H, "Top")]:
        for sy in (-1, 1):
            r = make_cyl(f"Gen_RailX_{tag}_{sy}", r_tube, r_tube, W, segs=10,
                         loc=(0, sy * D / 2, sz), rot=(0, math.pi / 2, 0), mat=MAT_GEN_FRAME)
            r.parent = root
        for sx in (-1, 1):
            r = make_cyl(f"Gen_RailY_{tag}_{sx}", r_tube, r_tube, D, segs=10,
                         loc=(sx * W / 2, 0, sz), rot=(math.pi / 2, 0, 0), mat=MAT_GEN_FRAME)
            r.parent = root

    # Glossy safety-orange top fuel tank + black filler cap
    tank = make_beveled_box("Gen_FuelTank", (W - 0.08, D - 0.08, 0.16),
                            loc=(0, 0, H - 0.10), mat=MAT_GEN_ORANGE, bevel=0.04, segs=3)
    tank.parent = root
    cap = make_cyl("Gen_TankCap", 0.045, 0.045, 0.035, segs=12, loc=(-0.18, 0.04, H - 0.005), mat=MAT_GEN_FRAME)
    cap.parent = root

    # Dark metallic engine block + exhaust muffler + pull starter
    eng = make_beveled_box("Gen_EngineBlock", (0.42, 0.36, 0.34), loc=(0.06, 0.02, 0.25),
                           mat=MAT_GEN_ENGINE, bevel=0.025)
    eng.parent = root
    muff = make_beveled_box("Gen_Muffler", (0.20, 0.26, 0.22), loc=(0.28, -0.02, 0.28),
                            mat=MAT_GEN_FRAME, bevel=0.02)
    muff.parent = root
    pull = make_cyl("Gen_PullStart", 0.11, 0.11, 0.07, segs=14, loc=(-0.06, -0.20, 0.26),
                    rot=(math.pi / 2, 0, 0), mat=MAT_GEN_FRAME)
    pull.parent = root

    # Front Control Panel with custom voltmeter/sockets texture (facing -Y toward street/viewer)
    bm = bmesh.new()
    pw, ph = 0.44, 0.24
    v0 = bm.verts.new((-pw / 2, 0, -ph / 2))
    v1 = bm.verts.new((pw / 2, 0, -ph / 2))
    v2 = bm.verts.new((pw / 2, 0, ph / 2))
    v3 = bm.verts.new((-pw / 2, 0, ph / 2))
    f = bm.faces.new((v0, v1, v2, v3))
    uv = bm.loops.layers.uv.verify()
    f.loops[0][uv].uv = (0, 0)
    f.loops[1][uv].uv = (1, 0)
    f.loops[2][uv].uv = (1, 1)
    f.loops[3][uv].uv = (0, 1)
    mesh = bpy.data.meshes.new("Gen_ControlPanel")
    bm.to_mesh(mesh)
    bm.free()
    panel = link_obj("Gen_ControlPanel", mesh, MAT_GEN_PANEL, loc=(-0.18, -D / 2 + 0.03, 0.27))
    panel.parent = root


# ---------------------------------------------------------------------------
# ASSEMBLE FULL DIORAMA
# ---------------------------------------------------------------------------
print("Building high-craft Pharm Chris diorama in Blender 5.2...")
build_architecture()

# Two hero wooden shelving units along the Left Wall (separated by the water dispenser!)
build_shelving_unit("Shelf_Main",  x_center=-4.18, y_center=-1.25, width=2.95, height=2.55, depth=0.48, n_shelves=5)
build_shelving_unit("Shelf_Short", x_center=-4.18, y_center=2.35,  width=2.10, height=2.25, depth=0.48, n_shelves=4)

build_water_dispenser(loc=(-4.12, 0.72, 0.0))

# Lush botanical life on top of shelves + tropical banana leaves outside (both front-right AND back-left!)
build_trailing_pothos("Plant_Pothos", loc=(-4.10, -2.20, 2.61))
build_potted_fern("Plant_Fern", loc=(-4.12, 1.85, 2.31), scale=1.08)
build_potted_fern("Plant_Bush", loc=(-4.12, 2.95, 2.31), scale=0.85)
build_banana_plant("Plant_Banana", loc=(4.65, -4.60, 0.0))
build_banana_plant("Plant_Banana_BackLeft", loc=(-5.85, 2.85, 0.35))

build_counter()
build_waiting_chairs()
build_wall_art_and_lamp()
build_generator(loc=(3.45, -5.20, 0.0))

# Save editable .blend BEFORE merging by material
bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)

# Merge static meshes by material so Three.js renders the entire rich diorama in ~35 draw calls!
def merge_by_material():
    bpy.context.view_layer.update()
    groups = {}
    for obj in list(bpy.data.objects):
        if obj.type != 'MESH' or not obj.data.materials:
            continue
        mat_name = obj.data.materials[0].name
        groups.setdefault(mat_name, []).append(obj)

    for mat_name, objs in groups.items():
        if len(objs) <= 1:
            continue
        bm_all = bmesh.new()
        uv_dst = bm_all.loops.layers.uv.verify()
        mat = objs[0].data.materials[0]
        for obj in objs:
            mw = obj.matrix_world
            me = obj.data
            bm = bmesh.new()
            bm.from_mesh(me)
            bmesh.ops.transform(bm, matrix=mw, verts=bm.verts[:])
            uv_src = bm.loops.layers.uv.active
            vert_map = {}
            for v in bm.verts:
                vert_map[v.index] = bm_all.verts.new(v.co)
            for f in bm.faces:
                try:
                    nf = bm_all.faces.new([vert_map[v.index] for v in f.verts])
                    nf.smooth = f.smooth
                    if uv_src is not None:
                        for ls, ld in zip(f.loops, nf.loops):
                            ld[uv_dst].uv = ls[uv_src].uv
                except ValueError:
                    pass
            bm.free()
            bpy.data.objects.remove(obj, do_unlink=True)
        merged_mesh = bpy.data.meshes.new(f"Env_{mat_name}")
        bm_all.to_mesh(merged_mesh)
        bm_all.free()
        link_obj(f"Env_{mat_name}", merged_mesh, mat)

    # Remove now-empty pivot empties
    for obj in list(bpy.data.objects):
        if obj.type == 'EMPTY' and len(obj.children) == 0:
            bpy.data.objects.remove(obj, do_unlink=True)

def export_glb(filepath):
    override = {}
    wm = bpy.context.window_manager
    if wm and wm.windows:
        win = wm.windows[0]
        override["window"] = win
        override["screen"] = win.screen
        for area in win.screen.areas:
            if area.type == 'VIEW_3D':
                override["area"] = area
                for region in area.regions:
                    if region.type == 'WINDOW':
                        override["region"] = region
                        break
                break
    if bpy.data.objects:
        override["active_object"] = bpy.data.objects[0]
    with bpy.context.temp_override(**override):
        bpy.ops.export_scene.gltf(
            filepath=filepath,
            export_format='GLB',
            export_yup=True,
            export_texcoords=True,
            export_normals=True,
            export_materials='EXPORT',
            export_image_format='AUTO',
        )


merge_by_material()
export_glb(OUT_GLB)
total_objs = len(bpy.data.objects)
total_polys = sum(len(m.polygons) for m in bpy.data.meshes)
print(f"DONE! Exported {OUT_GLB} ({os.path.getsize(OUT_GLB)//1024} KB) | {total_objs} objects | {total_polys} polys")
