"""
Extract pixel-perfect depth-sorted foreground occluder PNGs directly from
diorama_empty.jpg (0.0px registration seam, 100% matching colors & linework):
  1. public/art/layer_counter.png    (dispensing counter + semi-transparent glass sneeze guard + raffia basket)
  2. public/art/layer_front_wall.png (front-right cutaway wall + doorway arch + iron lattice gates + generator + banana plant)
  3. public/art/layer_chairs.png     (3 empty colorful plastic waiting chairs)
"""
import os
import numpy as np
import bpy

OUT_ART = r"C:\Users\hp\pharm-chris\public\art"
DIORAMA = os.path.join(OUT_ART, "diorama_empty.jpg")


def load_rgba(path: str) -> np.ndarray:
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size
    arr = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(arr)
    bpy.data.images.remove(img)
    return np.flipud(arr.reshape((h, w, 4))).copy()


def save_rgba(path: str, arr: np.ndarray):
    h, w, _ = arr.shape
    flipped = np.flipud(np.clip(arr, 0.0, 1.0)).astype(np.float32)
    img = bpy.data.images.new(name=os.path.basename(path), width=w, height=h, alpha=True)
    img.colorspace_settings.name = 'sRGB'
    img.pixels.foreach_set(flipped.ravel())
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()
    bpy.data.images.remove(img)
    print(f"  Saved {os.path.basename(path)} ({w}x{h})")


def poly_mask(h: int, w: int, pts_uv) -> np.ndarray:
    """Vectorized ray-casting point-in-polygon mask for normalized (u, v) vertices."""
    yy, xx = np.mgrid[:h, :w]
    u = (xx + 0.5) / w
    v = (yy + 0.5) / h
    inside = np.zeros((h, w), dtype=np.bool_)
    n = len(pts_uv)
    for i in range(n):
        x1, y1 = pts_uv[i]
        x2, y2 = pts_uv[(i + 1) % n]
        cond = (y1 > v) != (y2 > v)
        x_int = x1 + (v - y1) * (x2 - x1) / (y2 - y1 + 1e-12)
        inside ^= cond & (u < x_int)
    return inside


def feather_alpha(mask: np.ndarray, passes: int = 1) -> np.ndarray:
    a = mask.astype(np.float32)
    for _ in range(passes):
        p = np.pad(a, 1, mode='edge')
        a = (p[1:-1, 1:-1] * 4 + p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) / 8.0
    return a


base = load_rgba(DIORAMA)
H, W, _ = base.shape
rgb = base[..., :3]
lum = rgb[..., 0] * 0.299 + rgb[..., 1] * 0.587 + rgb[..., 2] * 0.114

# ---------------------------------------------------------------------------
# 1. LAYER_COUNTER: Solid wooden counter + raffia basket + semi-transparent glass sneeze guard
# ---------------------------------------------------------------------------
# Solid counter body, countertop, cash register & basket
counter_solid = poly_mask(H, W, [
    (0.371, 0.587),  # left lip of counter top
    (0.388, 0.578),
    (0.625, 0.452),  # back-right corner of counter top (near cash register)
    (0.642, 0.464),  # right edge of counter top
    (0.640, 0.608),  # bottom-right base of counter
    (0.436, 0.790),  # bottom-front corner of counter
    (0.418, 0.785),  # left side of raffia basket + counter base
    (0.380, 0.798),
    (0.368, 0.755),
    (0.372, 0.695),  # top of raffia basket
    (0.377, 0.625),  # left side of counter
])

# Wooden vertical posts of glass sneeze guard (100% opaque)
posts = (
    poly_mask(H, W, [(0.387, 0.483), (0.398, 0.483), (0.398, 0.592), (0.387, 0.592)]) |
    poly_mask(H, W, [(0.427, 0.506), (0.438, 0.506), (0.438, 0.615), (0.427, 0.615)]) |
    poly_mask(H, W, [(0.528, 0.426), (0.538, 0.426), (0.538, 0.534), (0.528, 0.534)]) |
    poly_mask(H, W, [(0.621, 0.354), (0.631, 0.354), (0.631, 0.460), (0.621, 0.460)])
)

# Glass sneeze guard panes (semi-transparent ~0.46 so Chris/Sade show naturally THROUGH the glass!)
glass_left_side = poly_mask(H, W, [
    (0.392, 0.488), (0.432, 0.511), (0.432, 0.606), (0.392, 0.583)
])
glass_front_l = poly_mask(H, W, [
    (0.433, 0.511), (0.532, 0.432), (0.532, 0.526), (0.433, 0.606)
])
glass_front_r = poly_mask(H, W, [
    (0.534, 0.430), (0.626, 0.358), (0.626, 0.453), (0.534, 0.525)
])
glass_panes = (glass_left_side | glass_front_l | glass_front_r) & (~counter_solid) & (~posts)

counter_alpha = np.zeros((H, W), dtype=np.float32)
counter_alpha[glass_panes] = 0.46
counter_alpha[counter_solid | posts] = 1.0
# Slight edge feathering on solid boundary
counter_out = base.copy()
counter_out[..., 3] = feather_alpha(counter_alpha, passes=1)
save_rgba(os.path.join(OUT_ART, "layer_counter.png"), counter_out)

# ---------------------------------------------------------------------------
# 2. LAYER_FRONT_WALL: Front-right cream cutaway wall + open iron accordion gate
#    + barred window + orange generator + banana plant (occludes Danfo & entering customers!)
# ---------------------------------------------------------------------------
# Solid right wall + doorway lintel + step + generator + banana plant
front_wall_solid = poly_mask(H, W, [
    (0.640, 0.452),  # left-top corner of cutaway front wall
    (0.715, 0.400),  # diagonal broken-plaster cutaway start
    (0.742, 0.312),  # upper step of cutaway
    (0.752, 0.284),  # top shoulder of cutaway
    (0.848, 0.194),  # top-right corner of cream building
    (0.870, 0.200),  # outer right roofline
    (0.868, 0.485),  # outer right wall down to banana plant
    (0.935, 0.440),  # top of banana plant fronds
    (0.952, 0.595),  # right edge of banana plant
    (0.915, 0.665),  # beside generator
    (0.945, 0.755),  # concrete step corner
    (0.845, 0.855),  # concrete apron front
    (0.675, 0.960),  # bottom of doorway threshold
    (0.642, 0.900),  # bottom of left cutaway pillar
])

# Punch out the OPEN DOORWAY interior void so walking customers are 100% visible through doorway!
doorway_void = poly_mask(H, W, [
    (0.686, 0.478),  # top-left inner doorway corner
    (0.766, 0.415),  # top-right inner doorway corner
    (0.766, 0.788),  # bottom-right doorway floor
    (0.686, 0.856),  # bottom-left doorway floor
])

# Keep the two open iron accordion gate leaves' DARK STEEL BARS opaque, punch bright gaps transparent!
gate_left_poly = poly_mask(H, W, [
    (0.658, 0.495), (0.696, 0.472), (0.696, 0.875), (0.658, 0.908)
])
gate_right_poly = poly_mask(H, W, [
    (0.752, 0.415), (0.806, 0.392), (0.806, 0.780), (0.752, 0.805)
])
gate_bars = (gate_left_poly | gate_right_poly) & (lum < 0.66)

# Also punch out the sunlit road visible through the barred window (keeping window bars opaque!)
window_open = poly_mask(H, W, [
    (0.806, 0.382), (0.836, 0.362), (0.836, 0.598), (0.806, 0.620)
])
window_bars = window_open & (lum < 0.64)

wall_mask = (front_wall_solid & (~doorway_void) & (~window_open)) | gate_bars | window_bars
# Cleanly exclude bright beige road background around outer banana plant leaves
banana_zone = poly_mask(H, W, [
    (0.865, 0.430), (0.955, 0.430), (0.955, 0.645), (0.865, 0.645)
])
# Inside banana zone, keep only green/dark foliage pixels (not sandy yellow/grey road)
is_foliage = (rgb[..., 1] > rgb[..., 0] * 0.92) | (lum < 0.48)
wall_mask = wall_mask & (~(banana_zone & (~is_foliage)))

wall_out = base.copy()
wall_out[..., 3] = feather_alpha(wall_mask, passes=1)
save_rgba(os.path.join(OUT_ART, "layer_front_wall.png"), wall_out)

# ---------------------------------------------------------------------------
# 3. LAYER_CHAIRS: The 3 colorful plastic waiting chairs (green, pink, blue)
# ---------------------------------------------------------------------------
chairs_zone = poly_mask(H, W, [
    (0.510, 0.840), (0.555, 0.778), (0.618, 0.722), (0.642, 0.730),
    (0.640, 0.855), (0.555, 0.935), (0.510, 0.915)
])
# Keep only colorful/dark chair pixels (green, pink, blue, dark ink outline) — exclude peachy terracotta floor!
r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
is_terracotta = (r > 0.62) & (g > 0.34) & (g < 0.62) & (b < 0.44) & (r - g > 0.14)
chairs_mask = chairs_zone & (~is_terracotta)
chairs_out = base.copy()
chairs_out[..., 3] = feather_alpha(chairs_mask, passes=1)
save_rgba(os.path.join(OUT_ART, "layer_chairs.png"), chairs_out)

print("ALL FOREGROUND DEPTH OCCLUDERS EXTRACTED!")
