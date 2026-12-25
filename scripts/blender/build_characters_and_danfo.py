"""
Sculpt high-craft, stylized Nigerian characters (char_chris, char_sade,
char_customer_man, char_customer_woman) and an iconic Lagos Danfo Bus
(danfo_bus.glb) in Blender 5.2.

Preserves exact pivot names (CharRoot, Hips, Head, Arm_L, Arm_R, Leg_L, Leg_R)
and 'Shirt' material name for 100% compatibility with Characters3D.ts.
"""
import os
import math
import bpy
import bmesh
from mathutils import Vector

TEX_DIR = r"C:\Users\hp\pharm-chris\scripts\blender\textures"
OUT_DIR = r"C:\Users\hp\pharm-chris\public\models"


def get_bsdf(mat):
    return next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')


def make_mat(name, color, roughness=0.5, metallic=0.0, tex=None, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = get_bsdf(mat)
    bsdf.inputs['Base Color'].default_value = (*color, 1.0)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    if emission is not None and emission_strength > 0:
        if 'Emission Color' in bsdf.inputs:
            bsdf.inputs['Emission Color'].default_value = (*emission, 1.0)
            bsdf.inputs['Emission Strength'].default_value = emission_strength
    if tex:
        path = os.path.join(TEX_DIR, tex)
        img = bpy.data.images.load(path, check_existing=True)
        img.colorspace_settings.name = 'sRGB'
        img.pack()
        t_node = nt.nodes.new('ShaderNodeTexImage')
        t_node.image = img
        nt.links.new(t_node.outputs['Color'], bsdf.inputs['Base Color'])
    return mat


def box_uv(bm, scale=2.0):
    uv = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for l in f.loops:
            co = l.vert.co
            if az >= ax and az >= ay:
                l[uv].uv = (co.x * scale, co.y * scale)
            elif ax >= ay:
                l[uv].uv = (co.y * scale, co.z * scale)
            else:
                l[uv].uv = (co.x * scale, co.z * scale)


def add_mesh(name, bm, mat, loc=(0, 0, 0), rot=(0, 0, 0), parent=None, smooth=True):
    box_uv(bm, scale=2.2)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = rot
    if mat:
        obj.data.materials.append(mat)
    if smooth:
        for p in mesh.polygons:
            p.use_smooth = True
    if parent:
        obj.parent = parent
    return obj


def make_ellipsoid(name, radii, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, parent=None, segs=18, rings=14):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    bmesh.ops.scale(bm, vec=radii, verts=bm.verts)
    return add_mesh(name, bm, mat, loc, rot, parent, smooth=True)


def make_capsule(name, r1, r2, h, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, parent=None, segs=14):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=h)
    return add_mesh(name, bm, mat, loc, rot, parent, smooth=True)


def make_box(name, size, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, parent=None, bevel=0.02, segs=2):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, min(size) * 0.28),
                        segments=segs, affect='EDGES', clamp_overlap=True)
    return add_mesh(name, bm, mat, loc, rot, parent, smooth=(bevel > 0))


def make_torus(name, major_r, minor_r, loc=(0, 0, 0), rot=(0, 0, 0), mat=None, parent=None, maj=20, min_s=8):
    bm = bmesh.new()
    rings = []
    for i in range(maj):
        th = (i / maj) * math.pi * 2
        ct, st = math.cos(th), math.sin(th)
        ring = []
        for j in range(min_s):
            ph = (j / min_s) * math.pi * 2
            r = major_r + minor_r * math.cos(ph)
            ring.append(bm.verts.new((r * ct, r * st, minor_r * math.sin(ph))))
        rings.append(ring)
    for i in range(maj):
        r0, r1 = rings[i], rings[(i + 1) % maj]
        for j in range(min_s):
            jn = (j + 1) % min_s
            bm.faces.new((r0[j], r1[j], r1[jn], r0[jn]))
    return add_mesh(name, bm, mat, loc, rot, parent, smooth=True)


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


# ---------------------------------------------------------------------------
# STYLIZED CHARACTER BUILDER
# ---------------------------------------------------------------------------
def build_character(key: str):
    bpy.ops.wm.read_homefile(use_empty=True)
    scene = bpy.context.scene

    # Per-character palette & wardrobe
    skin_tones = {
        "chris": (0.45, 0.25, 0.15),
        "sade":  (0.39, 0.21, 0.13),
        "man":   (0.41, 0.23, 0.14),
        "woman": (0.48, 0.27, 0.16),
    }
    m_skin = make_mat("Skin", skin_tones[key], roughness=0.48)
    m_hair = make_mat("Hair", (0.022, 0.018, 0.018), roughness=0.86)
    m_eye_w = make_mat("EyeWhite", (0.97, 0.96, 0.94), roughness=0.18)
    m_pupil = make_mat("Pupil", (0.03, 0.02, 0.02), roughness=0.06)
    m_catch = make_mat("Catchlight", (1.0, 1.0, 1.0), roughness=0.05, emission=(1, 1, 1), emission_strength=1.2)
    m_lips = make_mat("Lips", (0.50, 0.20, 0.18), roughness=0.38)
    m_gold = make_mat("Gold", (0.92, 0.72, 0.24), roughness=0.22, metallic=0.88)
    m_shoe = make_mat("Shoe", (0.10, 0.08, 0.07), roughness=0.48)
    m_coat = make_mat("LabCoat", (0.95, 0.95, 0.93), roughness=0.58)
    m_metal = make_mat("StethMetal", (0.78, 0.80, 0.84), roughness=0.22, metallic=0.90)

    if key == "chris":
        m_shirt = make_mat("Shirt", (1, 1, 1), roughness=0.62, tex="ankara_pattern.png")
        m_pants = make_mat("Pants", (0.09, 0.13, 0.22), roughness=0.68)
        m_accent = make_mat("Accent", (0.10, 0.48, 0.36), roughness=0.52)
    elif key == "sade":
        m_shirt = make_mat("Shirt", (0.15, 0.56, 0.48), roughness=0.58)
        m_pants = make_mat("Pants", (0.14, 0.18, 0.26), roughness=0.68)
        m_accent = make_mat("Accent", (0.90, 0.64, 0.20), roughness=0.52)
    elif key == "man":
        m_shirt = make_mat("Shirt", (0.88, 0.76, 0.40), roughness=0.65)
        m_pants = make_mat("Pants", (0.24, 0.40, 0.56), roughness=0.72)  # classic blue jeans
        m_accent = make_mat("Accent", (0.76, 0.28, 0.22), roughness=0.58)  # fila cap
    else:  # woman
        m_shirt = make_mat("Shirt", (0.86, 0.48, 0.56), roughness=0.60)
        m_pants = make_mat("Pants", (0.34, 0.22, 0.46), roughness=0.62)  # wrapped iro skirt
        m_accent = make_mat("Accent", (0.92, 0.68, 0.24), roughness=0.55)  # gele headwrap

    # Exact pivot hierarchy expected by Characters3D.ts (character faces -Y in Blender => +Z in Three.js!)
    root = bpy.data.objects.new("CharRoot", None)
    scene.collection.objects.link(root)

    hips = bpy.data.objects.new("Hips", None)
    scene.collection.objects.link(hips)
    hips.location = (0, 0, 0.82)
    hips.parent = root

    head = bpy.data.objects.new("Head", None)
    scene.collection.objects.link(head)
    head.location = (0, 0, 0.68)
    head.parent = hips

    arm_l = bpy.data.objects.new("Arm_L", None)
    scene.collection.objects.link(arm_l)
    arm_l.location = (-0.235, 0, 0.50)
    arm_l.parent = hips

    arm_r = bpy.data.objects.new("Arm_R", None)
    scene.collection.objects.link(arm_r)
    arm_r.location = (0.235, 0, 0.50)
    arm_r.parent = hips

    leg_l = bpy.data.objects.new("Leg_L", None)
    scene.collection.objects.link(leg_l)
    leg_l.location = (-0.12, 0, 0.0)
    leg_l.parent = hips

    leg_r = bpy.data.objects.new("Leg_R", None)
    scene.collection.objects.link(leg_r)
    leg_r.location = (0.12, 0, 0.0)
    leg_r.parent = hips

    # --- TORSO & WARDROBE ---
    make_ellipsoid("Pelvis", (0.20, 0.14, 0.13), loc=(0, 0, 0.04), mat=m_pants, parent=hips)
    make_capsule("TorsoCore", 0.19, 0.22, 0.46, loc=(0, 0, 0.34), mat=m_shirt, parent=hips)
    make_capsule("Neck", 0.072, 0.068, 0.14, loc=(0, 0, 0.62), mat=m_skin, parent=hips)

    if key == "chris":
        # Open-front tailored white lab coat showing Ankara blouse underneath!
        make_capsule("CoatBack", 0.225, 0.245, 0.58, loc=(0, 0.035, 0.24), mat=m_coat, parent=hips)
        for s in (-1, 1):
            make_box(f"CoatFront_{s}", (0.13, 0.18, 0.56), loc=(s * 0.145, -0.055, 0.24), mat=m_coat, parent=hips, bevel=0.025)
            make_box(f"CoatLapel_{s}", (0.07, 0.04, 0.24), loc=(s * 0.105, -0.155, 0.46),
                     rot=(0, 0, s * 0.24), mat=m_coat, parent=hips, bevel=0.01)
            make_box(f"CoatPocket_{s}", (0.09, 0.025, 0.09), loc=(s * 0.15, -0.145, 0.12), mat=m_coat, parent=hips, bevel=0.008)
        # Stethoscope around neck
        make_torus("StethTube", 0.11, 0.014, loc=(0, -0.02, 0.58), rot=(0.45, 0, 0), mat=m_accent, parent=hips)
        make_capsule("StethBell", 0.028, 0.028, 0.018, loc=(0.08, -0.17, 0.42),
                     rot=(math.pi / 2, 0, 0), mat=m_metal, parent=hips)
    elif key == "sade":
        # Crisp pharmacy tunic + badge
        make_capsule("TunicHem", 0.22, 0.20, 0.26, loc=(0, 0, 0.10), mat=m_shirt, parent=hips)
        make_box("NameBadge", (0.075, 0.015, 0.045), loc=(0.11, -0.195, 0.44), mat=m_coat, parent=hips, bevel=0.004)
    elif key == "woman":
        # Flowing wrapped iro skirt
        make_capsule("SkirtWrap", 0.23, 0.195, 0.54, loc=(0, 0, -0.22), mat=m_pants, parent=hips)
        make_torus("WaistSash", 0.20, 0.028, loc=(0, 0, 0.08), mat=m_accent, parent=hips)
    else:  # man
        # Relaxed tunic hem over jeans
        make_capsule("ShirtHem", 0.215, 0.205, 0.20, loc=(0, 0, 0.08), mat=m_shirt, parent=hips)

    # --- HEAD & EXPRESSIVE FACE ---
    make_ellipsoid("Skull", (0.175, 0.185, 0.205), loc=(0, 0, 0.17), mat=m_skin, parent=head, segs=22, rings=16)
    make_ellipsoid("Nose", (0.032, 0.036, 0.030), loc=(0, -0.182, 0.145), mat=m_skin, parent=head, segs=12, rings=8)
    make_ellipsoid("Smile", (0.048, 0.022, 0.016), loc=(0, -0.168, 0.082), mat=m_lips, parent=head, segs=12, rings=8)

    for s in (-1, 1):
        # Ears
        make_ellipsoid(f"Ear_{s}", (0.032, 0.036, 0.052), loc=(s * 0.172, 0.0, 0.155), mat=m_skin, parent=head)
        # Expressive eyes + specular catchlight (naturally seated in sockets)
        make_ellipsoid(f"EyeW_{s}", (0.028, 0.018, 0.030), loc=(s * 0.062, -0.154, 0.185), mat=m_eye_w, parent=head)
        make_ellipsoid(f"EyeP_{s}", (0.017, 0.015, 0.019), loc=(s * 0.062, -0.165, 0.185), mat=m_pupil, parent=head)
        make_ellipsoid(f"EyeC_{s}", (0.006, 0.005, 0.006), loc=(s * 0.062 + 0.006, -0.175, 0.192), mat=m_catch, parent=head)
        # Warm curved eyebrows
        make_box(f"Brow_{s}", (0.052, 0.018, 0.014), loc=(s * 0.064, -0.170, 0.232),
                 rot=(0, s * -0.12, 0), mat=m_hair, parent=head, bevel=0.005)
        if key in ("chris", "sade", "woman"):
            make_torus(f"Earring_{s}", 0.026, 0.006, loc=(s * 0.182, -0.01, 0.105),
                       rot=(0, math.pi / 2, 0), mat=m_gold, parent=head)

    # Hair & Cultural Headwear
    if key == "chris":
        make_ellipsoid("HairCap", (0.186, 0.195, 0.175), loc=(0, 0.022, 0.225), mat=m_hair, parent=head)
        make_ellipsoid("HairBun", (0.095, 0.095, 0.095), loc=(0, 0.195, 0.185), mat=m_hair, parent=head)
        make_torus("BunBand", 0.078, 0.014, loc=(0, 0.145, 0.185), rot=(math.pi / 2, 0, 0), mat=m_gold, parent=head)
    elif key == "sade":
        make_ellipsoid("HairCap", (0.185, 0.192, 0.165), loc=(0, 0.02, 0.22), mat=m_hair, parent=head)
        make_torus("HeadWrap1", 0.165, 0.048, loc=(0, 0.01, 0.265), rot=(0.25, 0, 0), mat=m_accent, parent=head)
        make_ellipsoid("HeadWrapKnot", (0.09, 0.07, 0.065), loc=(0.07, -0.12, 0.31), mat=m_accent, parent=head)
    elif key == "man":
        make_ellipsoid("HairCap", (0.180, 0.188, 0.155), loc=(0, 0.015, 0.215), mat=m_hair, parent=head)
        # Traditional Nigerian Fila cap (angled slightly to the side!)
        make_capsule("FilaCap", 0.175, 0.155, 0.16, loc=(0.01, 0.01, 0.32), rot=(0.12, -0.16, 0), mat=m_accent, parent=head)
        make_torus("FilaStripe", 0.168, 0.018, loc=(0.01, 0.01, 0.285), rot=(0.12, -0.16, 0), mat=m_coat, parent=head)
    else:  # woman
        make_ellipsoid("HairCap", (0.185, 0.192, 0.165), loc=(0, 0.02, 0.22), mat=m_hair, parent=head)
        # Sculpted braided bun or colorful Gele wrap
        make_ellipsoid("GeleCrown", (0.195, 0.195, 0.135), loc=(0, 0.03, 0.29), rot=(0.2, 0, 0), mat=m_accent, parent=head)
        make_ellipsoid("GeleFold", (0.15, 0.11, 0.08), loc=(0, 0.14, 0.32), mat=m_accent, parent=head)

    # --- ARMS (smooth tapered organic silhouette) ---
    sleeve_mat = m_coat if key == "chris" else m_shirt
    for side, piv in [(-1, arm_l), (1, arm_r)]:
        tag = "L" if side == -1 else "R"
        make_ellipsoid(f"Shoulder_{tag}", (0.058, 0.058, 0.058), loc=(0, 0, 0), mat=sleeve_mat, parent=piv)
        make_capsule(f"UpperArm_{tag}", 0.055, 0.048, 0.25, loc=(0, 0, -0.125), mat=sleeve_mat, parent=piv)
        forearm_mat = m_coat if key == "chris" else m_skin
        make_ellipsoid(f"Elbow_{tag}", (0.047, 0.047, 0.047), loc=(0, 0, -0.245), mat=forearm_mat, parent=piv)
        make_capsule(f"ForeArm_{tag}", 0.046, 0.038, 0.23, loc=(0, 0, -0.36), mat=forearm_mat, parent=piv)
        make_ellipsoid(f"Hand_{tag}", (0.042, 0.048, 0.052), loc=(0, -0.01, -0.50), mat=m_skin, parent=piv)

    # --- LEGS & SHOES (smooth tapered silhouette) ---
    for side, piv in [(-1, leg_l), (1, leg_r)]:
        tag = "L" if side == -1 else "R"
        make_capsule(f"Thigh_{tag}", 0.078, 0.060, 0.37, loc=(0, 0, -0.185), mat=m_pants, parent=piv)
        shin_mat = m_skin if key == "woman" else m_pants
        make_ellipsoid(f"Knee_{tag}", (0.058, 0.058, 0.058), loc=(0, 0, -0.365), mat=shin_mat, parent=piv)
        make_capsule(f"Shin_{tag}", 0.056, 0.044, 0.36, loc=(0, 0, -0.54), mat=shin_mat, parent=piv)
        make_box(f"Shoe_{tag}", (0.105, 0.21, 0.082), loc=(0, -0.045, -0.76), mat=m_shoe, parent=piv, bevel=0.025)

    out_name = f"char_{key}.glb" if key in ("chris", "sade") else f"char_customer_{key}.glb"
    out_path = os.path.join(OUT_DIR, out_name)
    export_glb(out_path)
    print(f"Exported {out_name} ({os.path.getsize(out_path)//1024} KB)")


# ---------------------------------------------------------------------------
# ICONIC LAGOS DANFO MINIBUS (danfo_bus.glb)
# ---------------------------------------------------------------------------
def build_danfo():
    bpy.ops.wm.read_homefile(use_empty=True)
    m_yellow = make_mat("DanfoYellow", (0.96, 0.72, 0.12), roughness=0.26, metallic=0.12)
    m_stripe = make_mat("DanfoStripe", (0.07, 0.07, 0.08), roughness=0.45)
    m_glass = make_mat("DanfoGlass", (0.14, 0.22, 0.28), roughness=0.10, metallic=0.25)
    m_rubber = make_mat("DanfoTire", (0.10, 0.10, 0.11), roughness=0.82)
    m_chrome = make_mat("DanfoChrome", (0.82, 0.84, 0.86), roughness=0.20, metallic=0.90)
    m_head = make_mat("DanfoHeadlight", (1.0, 0.96, 0.84), roughness=0.1, emission=(1.0, 0.94, 0.75), emission_strength=2.5)
    m_tail = make_mat("DanfoTaillight", (0.90, 0.16, 0.12), roughness=0.2, emission=(0.95, 0.18, 0.12), emission_strength=1.8)
    m_rack = make_mat("DanfoRack", (0.28, 0.29, 0.32), roughness=0.45, metallic=0.75)
    m_plate = make_mat("LagosPlate", (0.94, 0.94, 0.92), roughness=0.40)

    # Main beveled lower & upper van body (length along +X so World3D drives it cleanly along X!)
    make_box("Van_LowerBody", (4.35, 1.88, 0.94), loc=(0, 0, 0.78), mat=m_yellow, bevel=0.10, segs=3)
    make_box("Van_UpperCabin", (4.05, 1.78, 0.86), loc=(-0.10, 0, 1.56), mat=m_yellow, bevel=0.12, segs=3)
    make_box("Van_RoofCap", (3.75, 1.66, 0.16), loc=(-0.12, 0, 2.02), mat=m_yellow, bevel=0.06, segs=2)

    # Iconic twin Lagos Danfo black stripes wrapping around the van!
    make_box("Stripe_Upper", (4.38, 1.91, 0.11), loc=(0, 0, 1.04), mat=m_stripe, bevel=0.01)
    make_box("Stripe_Lower", (4.38, 1.91, 0.08), loc=(0, 0, 0.86), mat=m_stripe, bevel=0.01)

    # Windshield + rear window + 3 side passenger windows on each side
    make_box("Windshield", (0.12, 1.54, 0.62), loc=(1.94, 0, 1.58), rot=(0, -0.18, 0), mat=m_glass, bevel=0.02)
    make_box("RearWindow", (0.10, 1.46, 0.56), loc=(-2.12, 0, 1.58), mat=m_glass, bevel=0.02)
    for wx in [1.10, -0.05, -1.20]:
        make_box(f"SideWin_{wx:.2f}", (0.96, 1.82, 0.54), loc=(wx, 0, 1.58), mat=m_glass, bevel=0.02)

    # Front grille, chrome bumpers, license plate, headlights & taillights
    make_box("Front_Grille", (0.10, 1.24, 0.24), loc=(2.17, 0, 0.86), mat=m_stripe, bevel=0.02)
    make_box("Front_Bumper", (0.24, 1.94, 0.18), loc=(2.20, 0, 0.44), mat=m_stripe, bevel=0.04)
    make_box("Rear_Bumper", (0.22, 1.94, 0.18), loc=(-2.20, 0, 0.44), mat=m_stripe, bevel=0.04)
    make_box("Front_Plate", (0.04, 0.44, 0.14), loc=(2.24, 0, 0.60), mat=m_plate, bevel=0.005)
    for sy in (-0.64, 0.64):
        make_capsule(f"Headlight_{sy:.2f}", 0.11, 0.11, 0.08, loc=(2.18, sy, 0.86),
                     rot=(0, math.pi / 2, 0), mat=m_head, segs=14)
        make_box(f"Taillight_{sy:.2f}", (0.08, 0.18, 0.24), loc=(-2.18, sy, 0.82), mat=m_tail, bevel=0.015)
        make_box(f"Mirror_{sy:.2f}", (0.10, 0.16, 0.22), loc=(1.86, sy * 1.56, 1.46), mat=m_stripe, bevel=0.02)

    # Roof luggage rack
    for ry in (-0.66, 0.66):
        make_box(f"Rack_Rail_{ry:.2f}", (2.85, 0.045, 0.045), loc=(-0.22, ry, 2.18), mat=m_rack, bevel=0.008)
    for rx in [1.05, 0.20, -0.65, -1.50]:
        make_box(f"Rack_Bar_{rx:.2f}", (0.045, 1.36, 0.045), loc=(rx, 0, 2.18), mat=m_rack, bevel=0.008)

    # 4 Wheels (tires + silver hubcaps)
    for wx in (1.32, -1.28):
        for wy in (-0.86, 0.86):
            make_capsule(f"Tire_{wx:.2f}_{wy:.2f}", 0.38, 0.38, 0.26, loc=(wx, wy, 0.38),
                         rot=(math.pi / 2, 0, 0), mat=m_rubber, segs=20)
            make_capsule(f"Rim_{wx:.2f}_{wy:.2f}", 0.21, 0.21, 0.28, loc=(wx, wy, 0.38),
                         rot=(math.pi / 2, 0, 0), mat=m_chrome, segs=16)

    out_path = os.path.join(OUT_DIR, "danfo_bus.glb")
    export_glb(out_path)
    print(f"Exported danfo_bus.glb ({os.path.getsize(out_path)//1024} KB)")


for k in ["chris", "sade", "man", "woman"]:
    build_character(k)
build_danfo()
print("ALL CHARACTERS & DANFO BUS UPGRADED!")
