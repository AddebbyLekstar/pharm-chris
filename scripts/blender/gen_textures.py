"""
Generate high-taste, cohesive stylized PBR + illustrated textures for Pharm Chris
using pure NumPy + Blender's native Image API (zero external dependencies).
"""
import os
import math
import numpy as np
import bpy

OUT_DIR = r"C:\Users\hp\pharm-chris\scripts\blender\textures"
os.makedirs(OUT_DIR, exist_ok=True)


def save_rgba(name: str, arr: np.ndarray, is_data: bool = False):
    """arr: float32 (H, W, 4) in [0, 1], origin top-left (converted to bottom-up for Blender)."""
    h, w, _ = arr.shape
    flipped = np.flipud(np.clip(arr, 0.0, 1.0)).astype(np.float32)
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=True, float_buffer=False)
    img.colorspace_settings.name = 'Non-Color' if is_data else 'sRGB'
    img.pixels.foreach_set(flipped.ravel())
    path = os.path.join(OUT_DIR, name)
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()
    bpy.data.images.remove(img)
    print(f"  Saved {name} ({w}x{h})")


def fbm(h, w, scales=(4, 8, 16, 32, 64), weights=(0.45, 0.25, 0.15, 0.10, 0.05), seed=42):
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    yy = np.linspace(0, 1, h, endpoint=False)[:, None]
    xx = np.linspace(0, 1, w, endpoint=False)[None, :]
    for s, wt in zip(scales, weights):
        grid = rng.random((s, s), dtype=np.float32)
        gy = yy * s
        gx = xx * s
        y0 = np.floor(gy).astype(np.int32) % s
        x0 = np.floor(gx).astype(np.int32) % s
        y1 = (y0 + 1) % s
        x1 = (x0 + 1) % s
        fy = gy - np.floor(gy)
        fx = gx - np.floor(gx)
        fy = fy * fy * (3 - 2 * fy)
        fx = fx * fx * (3 - 2 * fx)
        v00 = grid[y0, x0]
        v10 = grid[y0, x1]
        v01 = grid[y1, x0]
        v11 = grid[y1, x1]
        val = (v00 * (1 - fx) + v10 * fx) * (1 - fy) + (v01 * (1 - fx) + v11 * fx) * fy
        acc += val * wt
    return acc / sum(weights)


def height_to_normal(height: np.ndarray, strength: float = 2.0) -> np.ndarray:
    h, w = height.shape
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * strength
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * strength
    dz = np.ones_like(height)
    inv = 1.0 / np.sqrt(dx * dx + dy * dy + dz * dz + 1e-8)
    out = np.ones((h, w, 4), dtype=np.float32)
    out[..., 0] = (-dx * inv) * 0.5 + 0.5
    out[..., 1] = (dy * inv) * 0.5 + 0.5
    out[..., 2] = (dz * inv) * 0.5 + 0.5
    return out


def fill_rect(arr, x0, y0, x1, y1, color):
    h, w, _ = arr.shape
    ix0, ix1 = max(0, int(x0)), min(w, int(x1))
    iy0, iy1 = max(0, int(y0)), min(h, int(y1))
    if ix1 > ix0 and iy1 > iy0:
        arr[iy0:iy1, ix0:ix1, :len(color)] = color


def fill_circle(arr, cx, cy, r, color):
    h, w, _ = arr.shape
    y, x = np.ogrid[:h, :w]
    mask = (x - cx) ** 2 + (y - cy) ** 2 <= r * r
    arr[mask, :len(color)] = color


def fill_ellipse(arr, cx, cy, rx, ry, color):
    h, w, _ = arr.shape
    y, x = np.ogrid[:h, :w]
    mask = ((x - cx) / max(1e-3, rx)) ** 2 + ((y - cy) / max(1e-3, ry)) ** 2 <= 1.0
    arr[mask, :len(color)] = color


def gen_plaster():
    s = 512
    n1 = fbm(s, s, (4, 8, 24, 64), (0.4, 0.3, 0.2, 0.1), seed=101)
    n2 = fbm(s, s, (8, 32, 96), (0.3, 0.4, 0.3), seed=202)
    # Sage interior wall — EXACT warm muted olive-sage from reference (#7B9472) with painterly brush washes
    sage = np.ones((s, s, 4), dtype=np.float32)
    sage[..., 0] = 0.48 + (n1 - 0.5) * 0.08 + (n2 - 0.5) * 0.03
    sage[..., 1] = 0.58 + (n1 - 0.5) * 0.08 + (n2 - 0.5) * 0.03
    sage[..., 2] = 0.44 + (n1 - 0.5) * 0.07 + (n2 - 0.5) * 0.025
    # Subtle warm terracotta floor-bounce / baseboard patina at bottom
    gy = np.linspace(0, 1, s)[:, None]
    warm_base = np.clip((gy - 0.72) / 0.28, 0, 1) ** 1.5
    sage[..., 0] *= (1.0 - warm_base * 0.12)
    sage[..., 1] *= (1.0 - warm_base * 0.16)
    sage[..., 2] *= (1.0 - warm_base * 0.18)
    save_rgba("sage_plaster_albedo.png", sage)

    # Exterior cream/parchment stucco — EXACT warm sunlit cream from reference (#F4DFB8)
    cream = np.ones((s, s, 4), dtype=np.float32)
    cream[..., 0] = 0.95 + (n1 - 0.5) * 0.07 + (n2 - 0.5) * 0.025
    cream[..., 1] = 0.87 + (n1 - 0.5) * 0.07 + (n2 - 0.5) * 0.025
    cream[..., 2] = 0.71 + (n1 - 0.5) * 0.08 + (n2 - 0.5) * 0.025
    cream[..., 0] *= (1.0 - warm_base * 0.08)
    cream[..., 1] *= (1.0 - warm_base * 0.12)
    cream[..., 2] *= (1.0 - warm_base * 0.15)
    save_rgba("cream_stucco_albedo.png", cream)

    # Shared plaster normal
    norm = height_to_normal(n1 * 0.4 + n2 * 0.6, strength=1.6)
    save_rgba("plaster_normal.png", norm, is_data=True)


def gen_terracotta():
    s = 1024
    tiles = 4
    step = s // tiles
    rng = np.random.default_rng(303)
    n_fine = fbm(s, s, (8, 24, 64, 128), (0.35, 0.3, 0.2, 0.15), seed=304)

    albedo = np.ones((s, s, 4), dtype=np.float32)
    height = np.ones((s, s), dtype=np.float32)
    rough = np.ones((s, s, 4), dtype=np.float32)

    for ty in range(tiles):
        for tx in range(tiles):
            y0, y1 = ty * step, (ty + 1) * step
            x0, x1 = tx * step, (tx + 1) * step
            # Warm peachy-terracotta clay tiles matching reference (#C67653 with hand-painted variation)
            dr = rng.uniform(-0.048, 0.048)
            dg = rng.uniform(-0.034, 0.034)
            db = rng.uniform(-0.024, 0.024)
            r_base = 0.77 + dr
            g_base = 0.45 + dg
            b_base = 0.32 + db
            patch = n_fine[y0:y1, x0:x1]
            albedo[y0:y1, x0:x1, 0] = r_base + (patch - 0.5) * 0.11
            albedo[y0:y1, x0:x1, 1] = g_base + (patch - 0.5) * 0.08
            albedo[y0:y1, x0:x1, 2] = b_base + (patch - 0.5) * 0.06
            r_val = rng.uniform(0.36, 0.50) + (patch - 0.5) * 0.10
            rough[y0:y1, x0:x1, :3] = r_val[..., None]

    # Grout lines & beveled tile edges
    yy, xx = np.mgrid[:s, :s]
    fu = (xx % step) / step
    fv = (yy % step) / step
    edge_u = np.minimum(fu, 1.0 - fu)
    edge_v = np.minimum(fv, 1.0 - fv)
    edge = np.minimum(edge_u, edge_v)

    bevel = np.clip((edge - 0.014) / 0.028, 0.0, 1.0)
    grout_mask = edge < 0.016
    height = bevel * 0.85 + n_fine * 0.15
    height[grout_mask] = 0.05

    # Warm brown illustrated grout lines
    grout_blend = 1.0 - np.clip((edge - 0.011) / 0.011, 0.0, 1.0)
    albedo[..., 0] = albedo[..., 0] * (1 - grout_blend) + 0.24 * grout_blend
    albedo[..., 1] = albedo[..., 1] * (1 - grout_blend) + 0.13 * grout_blend
    albedo[..., 2] = albedo[..., 2] * (1 - grout_blend) + 0.09 * grout_blend
    rough[..., :3] = rough[..., :3] * (1 - grout_blend[..., None]) + 0.88 * grout_blend[..., None]

    save_rgba("terracotta_albedo.png", albedo)
    save_rgba("terracotta_normal.png", height_to_normal(height, strength=3.2), is_data=True)
    save_rgba("terracotta_roughness.png", rough, is_data=True)


def gen_wood():
    s = 512
    yy = np.linspace(0, 1, s)[:, None]
    xx = np.linspace(0, 1, s)[None, :]
    n = fbm(s, s, (4, 12, 32), (0.5, 0.3, 0.2), seed=405)
    # Organic mahogany/iroko wood grain
    grain = np.sin((yy * 28.0 + n * 4.5 + np.sin(xx * math.pi * 2) * 0.35) * math.pi) * 0.5 + 0.5
    fine = fbm(s, s, (16, 64), (0.5, 0.5), seed=406)
    comb = grain * 0.65 + fine * 0.35

    albedo = np.ones((s, s, 4), dtype=np.float32)
    # Warm honey-chestnut timber matching reference counter & shelves (#8A5226)
    albedo[..., 0] = 0.46 + comb * 0.22
    albedo[..., 1] = 0.26 + comb * 0.14
    albedo[..., 2] = 0.12 + comb * 0.07
    save_rgba("wood_mahogany_albedo.png", albedo)
    save_rgba("wood_normal.png", height_to_normal(comb, strength=1.8), is_data=True)


def gen_raffia():
    s = 256
    yy, xx = np.mgrid[:s, :s]
    u = xx / 16.0
    v = yy / 10.0
    cell_u = np.floor(u).astype(np.int32)
    cell_v = np.floor(v).astype(np.int32)
    checker = (cell_u + cell_v) % 2
    fu = u - cell_u
    fv = v - cell_v
    h_strand = np.sin(fu * math.pi) * (0.75 + 0.25 * np.sin(fv * math.pi))
    v_strand = np.sin(fv * math.pi) * (0.75 + 0.25 * np.sin(fu * math.pi))
    weave = np.where(checker == 0, h_strand, v_strand)
    noise = fbm(s, s, (8, 32), (0.5, 0.5), seed=505)

    albedo = np.ones((s, s, 4), dtype=np.float32)
    albedo[..., 0] = 0.62 + weave * 0.22 + (noise - 0.5) * 0.08
    albedo[..., 1] = 0.49 + weave * 0.19 + (noise - 0.5) * 0.06
    albedo[..., 2] = 0.27 + weave * 0.12 + (noise - 0.5) * 0.05
    save_rgba("raffia_albedo.png", albedo)
    save_rgba("raffia_normal.png", height_to_normal(weave, strength=2.6), is_data=True)


def gen_posters_and_calendar():
    # 1. Wellness Poster (cream paper, stylized green headwrap woman + leaf + tape)
    w, h = 384, 480
    p1 = np.ones((h, w, 4), dtype=np.float32)
    p1[..., :3] = (0.94, 0.90, 0.80)
    # Subtle paper grain
    pn = fbm(h, w, (8, 32), (0.6, 0.4), seed=601)
    p1[..., :3] += (pn[..., None] - 0.5) * 0.04
    # Inner framed illustration box
    fill_rect(p1, 28, 36, w - 28, h - 105, (0.87, 0.91, 0.78))
    # Stylized woman silhouette (headwrap, warm brown face, yellow/ochre shoulder)
    fill_ellipse(p1, 145, 165, 48, 56, (0.52, 0.30, 0.19))
    fill_ellipse(p1, 145, 130, 56, 36, (0.28, 0.56, 0.38))  # sage/emerald headwrap
    fill_ellipse(p1, 145, 290, 74, 82, (0.88, 0.69, 0.26))  # warm ochre top
    # Leaf/wellness badge on right
    fill_circle(p1, 278, 225, 42, (0.36, 0.64, 0.40))
    fill_rect(p1, 268, 200, 288, 250, (0.95, 0.94, 0.88))  # white medical cross
    fill_rect(p1, 253, 215, 303, 235, (0.95, 0.94, 0.88))
    # Text lines at bottom
    for i, y in enumerate([395, 418, 438]):
        fill_rect(p1, 42, y, w - 42 - i * 35, y + 10, (0.25, 0.34, 0.26))
    # Masking tape strips at top corners
    fill_rect(p1, 10, 8, 66, 26, (0.85, 0.80, 0.65))
    fill_rect(p1, w - 66, 8, w - 10, 26, (0.85, 0.80, 0.65))
    save_rgba("poster_wellness.png", p1)

    # 2. Coral Medicine Poster (terracotta/coral paper with capsules & bottle graphic)
    p2 = np.ones((h, w, 4), dtype=np.float32)
    p2[..., :3] = (0.88, 0.52, 0.38)
    p2[..., :3] += (pn[..., None] - 0.5) * 0.04
    fill_rect(p2, 26, 28, w - 26, 78, (0.96, 0.91, 0.78))
    fill_rect(p2, 56, 46, w - 56, 62, (0.72, 0.24, 0.18))
    # Cream medallion
    fill_circle(p2, w // 2, 225, 115, (0.96, 0.92, 0.82))
    # Illustrated capsule & syrup bottle
    fill_rect(p2, 132, 175, 184, 280, (0.48, 0.25, 0.14))  # bottle
    fill_rect(p2, 144, 150, 172, 178, (0.48, 0.25, 0.14))
    fill_rect(p2, 140, 138, 176, 152, (0.92, 0.74, 0.24))  # cap
    fill_rect(p2, 136, 200, 180, 252, (0.95, 0.95, 0.92))  # label
    fill_circle(p2, 232, 210, 26, (0.18, 0.58, 0.44))  # pill 1
    fill_circle(p2, 250, 258, 22, (0.92, 0.72, 0.22))  # pill 2
    # Bottom text lines
    for y in [378, 404, 428]:
        fill_rect(p2, 46, y, w - 46, y + 11, (0.96, 0.92, 0.84))
    save_rgba("poster_meds.png", p2)

    # 3. Wall Calendar (mountain/hills header + crisp 7x5 grid!)
    cw, ch = 384, 480
    cal = np.ones((ch, cw, 4), dtype=np.float32)
    cal[..., :3] = (0.96, 0.95, 0.90)
    # Dark spiral binding strip at top
    fill_rect(cal, 0, 0, cw, 22, (0.25, 0.24, 0.22))
    # Scenic green hills + sky illustration
    fill_rect(cal, 22, 34, cw - 22, 205, (0.68, 0.86, 0.92))
    fill_circle(cal, 295, 82, 26, (0.98, 0.84, 0.36))
    fill_ellipse(cal, 120, 215, 130, 88, (0.34, 0.62, 0.32))
    fill_ellipse(cal, 275, 220, 130, 74, (0.46, 0.72, 0.36))
    # Clean border below picture
    fill_rect(cal, 0, 205, cw, ch, (0.96, 0.95, 0.90))
    fill_rect(cal, 22, 216, cw - 22, 240, (0.16, 0.46, 0.34))  # month bar
    # 7x5 calendar grid
    gx0, gy0, gx1, gy1 = 24, 250, cw - 24, ch - 24
    cols, rows = 7, 5
    dx = (gx1 - gx0) / cols
    dy = (gy1 - gy0) / rows
    for c in range(cols + 1):
        x = int(gx0 + c * dx)
        fill_rect(cal, x - 1, gy0, x + 2, gy1, (0.35, 0.36, 0.35))
    for r in range(rows + 1):
        y = int(gy0 + r * dy)
        fill_rect(cal, gx0, y - 1, gx1, y + 2, (0.35, 0.36, 0.35))
    # Highlight a few dates in red/green
    fill_rect(cal, gx0 + 2 * dx + 6, gy0 + 1 * dy + 6, gx0 + 3 * dx - 6, gy0 + 2 * dy - 6, (0.86, 0.32, 0.26))
    save_rgba("wall_calendar.png", cal)


def gen_med_box_atlas():
    """4x4 grid of 16 distinct, charming stylized pharmaceutical box designs."""
    s = 1024
    cell = s // 4
    atlas = np.ones((s, s, 4), dtype=np.float32)

    palettes = [
        ((0.92, 0.22, 0.18), (0.98, 0.94, 0.84), (0.68, 0.10, 0.10)),  # Vibrant coral analgesic
        ((0.14, 0.66, 0.38), (0.96, 0.98, 0.90), (0.06, 0.40, 0.22)),  # Vibrant emerald antimalarial
        ((0.16, 0.46, 0.88), (0.95, 0.97, 1.00), (0.08, 0.26, 0.62)),  # Cobalt antibiotic
        ((0.98, 0.72, 0.10), (0.99, 0.96, 0.84), (0.78, 0.40, 0.05)),  # Golden vitamin C
        ((0.68, 0.34, 0.84), (0.98, 0.94, 0.99), (0.42, 0.16, 0.58)),  # Vivid lavender syrup
        ((0.96, 0.88, 0.72), (0.12, 0.54, 0.34), (0.88, 0.24, 0.18)),  # Warm cream Rx pack
        ((0.10, 0.64, 0.72), (0.95, 0.99, 0.99), (0.04, 0.38, 0.46)),  # Deep teal cold-chain
        ((0.94, 0.44, 0.12), (0.99, 0.94, 0.84), (0.66, 0.22, 0.06)),  # Tangy orange ORS
        ((0.90, 0.32, 0.50), (0.99, 0.93, 0.95), (0.60, 0.14, 0.28)),  # Rose pink pediatric
        ((0.42, 0.74, 0.18), (0.96, 0.98, 0.88), (0.20, 0.48, 0.08)),  # Lime herbal green
        ((0.96, 0.94, 0.88), (0.86, 0.18, 0.16), (0.14, 0.38, 0.74)),  # Classic Rx white
        ((0.26, 0.36, 0.72), (0.94, 0.95, 0.99), (0.94, 0.68, 0.12)),  # Indigo night-flu
        ((0.82, 0.56, 0.28), (0.98, 0.93, 0.82), (0.46, 0.24, 0.10)),  # Warm amber ointment
        ((0.96, 0.50, 0.40), (0.99, 0.95, 0.90), (0.74, 0.22, 0.16)),  # Warm salmon relief
        ((0.18, 0.76, 0.58), (0.95, 0.99, 0.96), (0.08, 0.46, 0.34)),  # Mint seafoam inhaler
        ((0.94, 0.78, 0.18), (0.16, 0.44, 0.28), (0.76, 0.38, 0.08)),  # Rich gold multivitamin
    ]

    for idx, (bg, panel, accent) in enumerate(palettes):
        r, c = divmod(idx, 4)
        x0, y0 = c * cell, r * cell
        fill_rect(atlas, x0, y0, x0 + cell, y0 + cell, bg)
        # Crisp dark-umber illustrated edge border so every box pops on the shelf!
        border = (0.14, 0.09, 0.06)
        fill_rect(atlas, x0, y0, x0 + cell, y0 + 8, border)
        fill_rect(atlas, x0, y0 + cell - 8, x0 + cell, y0 + cell, border)
        fill_rect(atlas, x0, y0, x0 + 8, y0 + cell, border)
        fill_rect(atlas, x0 + cell - 8, y0, x0 + cell, y0 + cell, border)
        # Clean top/bottom stripe
        fill_rect(atlas, x0 + 8, y0 + 8, x0 + cell - 8, y0 + 40, accent)
        fill_rect(atlas, x0 + 8, y0 + cell - 28, x0 + cell - 8, y0 + cell - 8, accent)
        # White/contrast label panel
        fill_rect(atlas, x0 + 18, y0 + 54, x0 + cell - 18, y0 + cell - 46, panel)
        # Medical cross or pill badge
        if idx % 2 == 0:
            cx, cy = x0 + 56, y0 + 110
            fill_rect(atlas, cx - 7, cy - 22, cx + 7, cy + 22, accent)
            fill_rect(atlas, cx - 22, cy - 7, cx + 22, cy + 7, accent)
        else:
            fill_circle(atlas, x0 + 56, y0 + 110, 22, accent)
        # Typography bars
        fill_rect(atlas, x0 + 96, y0 + 92, x0 + cell - 32, y0 + 108, accent)
        fill_rect(atlas, x0 + 96, y0 + 118, x0 + cell - 58, y0 + 130, (0.35, 0.35, 0.35))
        fill_rect(atlas, x0 + 30, y0 + 162, x0 + cell - 30, y0 + 174, (0.45, 0.45, 0.45))
        fill_rect(atlas, x0 + 30, y0 + 184, x0 + cell - 70, y0 + 194, (0.55, 0.55, 0.55))

    save_rgba("med_box_atlas.png", atlas)


def gen_ankara():
    """Vibrant West African Ankara print for Chris's blouse under her lab coat."""
    s = 256
    arr = np.ones((s, s, 4), dtype=np.float32)
    arr[..., :3] = (0.14, 0.44, 0.34)  # rich emerald base
    step = 64
    for y in range(0, s, step):
        for x in range(0, s, step):
            cx, cy = x + step // 2, y + step // 2
            # Diamond motif
            yy, xx = np.mgrid[y:y+step, x:x+step]
            d = np.abs(xx - cx) + np.abs(yy - cy)
            arr[y:y+step, x:x+step, :3] = np.where((d < 26)[..., None], (0.90, 0.52, 0.18), arr[y:y+step, x:x+step, :3])
            arr[y:y+step, x:x+step, :3] = np.where((d < 16)[..., None], (0.96, 0.84, 0.32), arr[y:y+step, x:x+step, :3])
            arr[y:y+step, x:x+step, :3] = np.where((d < 7)[..., None], (0.76, 0.18, 0.18), arr[y:y+step, x:x+step, :3])
            # Corner dots
            fill_circle(arr, x + 6, y + 6, 4, (0.96, 0.92, 0.80))
    save_rgba("ankara_pattern.png", arr)


def gen_generator_panel():
    w, h = 512, 256
    arr = np.ones((h, w, 4), dtype=np.float32)
    arr[..., :3] = (0.14, 0.15, 0.17)
    # Recessed border
    fill_rect(arr, 14, 14, w - 14, h - 14, (0.18, 0.19, 0.22))
    # Voltmeter gauge
    fill_circle(arr, 96, 118, 52, (0.08, 0.08, 0.09))
    fill_circle(arr, 96, 118, 44, (0.94, 0.93, 0.88))
    fill_rect(arr, 92, 82, 99, 122, (0.82, 0.18, 0.14))  # needle
    # Red power switch
    fill_rect(arr, 186, 84, 242, 152, (0.84, 0.18, 0.16))
    # Dual AC sockets
    for sx in [290, 386]:
        fill_rect(arr, sx, 76, sx + 68, 160, (0.09, 0.10, 0.12))
        fill_rect(arr, sx + 14, 96, sx + 26, 116, (0.02, 0.02, 0.02))
        fill_rect(arr, sx + 42, 96, sx + 54, 116, (0.02, 0.02, 0.02))
        fill_rect(arr, sx + 28, 128, sx + 40, 146, (0.02, 0.02, 0.02))
    # Yellow/black caution stripe at bottom
    for i in range(0, w - 40, 32):
        col = (0.94, 0.72, 0.16) if (i // 32) % 2 == 0 else (0.10, 0.10, 0.10)
        fill_rect(arr, 20 + i, h - 38, 20 + i + 32, h - 20, col)
    save_rgba("gen_panel.png", arr)


print("Generating Pharm Chris 2K/1K PBR & illustrated texture suite...")
gen_plaster()
gen_terracotta()
gen_wood()
gen_raffia()
gen_posters_and_calendar()
gen_med_box_atlas()
gen_ankara()
gen_generator_panel()
print("ALL TEXTURES GENERATED SUCCESSFULLY!")
