"""
Extract crisp, border-flood-filled transparent PNG sprites from the 2x2 illustrated
sprite sheets (preserving white lab coats & interior highlights!) AND generate a
calibrated coordinate-grid overlay of diorama_empty for pixel-accurate 2.5D depth
layering and isometric floor mapping.
"""
import os
import shutil
from collections import deque
import numpy as np
import bpy

ART_BRAIN = r"C:\Users\hp\.gemini\antigravity\brain\188bd841-df11-420f-83de-ad9f74b2b4c3"
OUT_ART = r"C:\Users\hp\pharm-chris\public\art"
OUT_SPR = os.path.join(OUT_ART, "sprites")
os.makedirs(OUT_SPR, exist_ok=True)

DIORAMA_SRC = os.path.join(ART_BRAIN, "diorama_empty_1796968818633.jpg")
STAFF_SRC = os.path.join(ART_BRAIN, "sprites_staff_raw_1796968818883.jpg")
CUST_SRC = os.path.join(ART_BRAIN, "sprites_customers_raw_1796968823738.jpg")
PROPS_SRC = os.path.join(ART_BRAIN, "sprites_props_raw_v3_1796968881385.jpg")

# Copy crisp empty-stage diorama directly to public/art/
shutil.copy2(DIORAMA_SRC, os.path.join(OUT_ART, "diorama_empty.jpg"))


def load_rgba_topdown(path: str) -> np.ndarray:
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size
    arr = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(arr)
    bpy.data.images.remove(img)
    arr = arr.reshape((h, w, 4))
    return np.flipud(arr).copy()  # origin top-left


def save_rgba_topdown(path: str, arr: np.ndarray):
    h, w, _ = arr.shape
    flipped = np.flipud(np.clip(arr, 0.0, 1.0)).astype(np.float32)
    img = bpy.data.images.new(name=os.path.basename(path), width=w, height=h, alpha=True)
    img.colorspace_settings.name = 'sRGB'
    img.pixels.foreach_set(flipped.ravel())
    img.filepath_raw = path
    img.file_format = 'PNG'
    img.save()
    bpy.data.images.remove(img)


def extract_quadrant_sprite(sheet: np.ndarray, row: int, col: int, out_name: str,
                            white_thresh: float = 0.90, chroma_thresh: float = 0.09):
    """
    Flood-fill background removal from quadrant edges ONLY so interior whites
    (like Chris's white lab coat, eyes, and Danfo windows) stay 100% OPAQUE!
    """
    H, W, _ = sheet.shape
    y0 = 0 if row == 0 else H // 2
    y1 = H // 2 if row == 0 else H
    x0 = 0 if col == 0 else W // 2
    x1 = W // 2 if col == 0 else W
    cell = sheet[y0:y1, x0:x1].copy()
    ch, cw, _ = cell.shape

    rgb = cell[..., :3]
    lum = rgb[..., 0] * 0.299 + rgb[..., 1] * 0.587 + rgb[..., 2] * 0.114
    sat = rgb.max(axis=2) - rgb.min(axis=2)
    is_bg_cand = (lum > white_thresh) & (sat < chroma_thresh)

    # BFS from all 4 border edges of the quadrant
    visited = np.zeros((ch, cw), dtype=np.bool_)
    q = deque()
    for x in range(cw):
        if is_bg_cand[0, x]:
            visited[0, x] = True
            q.append((0, x))
        if is_bg_cand[ch - 1, x]:
            visited[ch - 1, x] = True
            q.append((ch - 1, x))
    for y in range(ch):
        if is_bg_cand[y, 0]:
            visited[y, 0] = True
            q.append((y, 0))
        if is_bg_cand[y, cw - 1]:
            visited[y, cw - 1] = True
            q.append((y, cw - 1))

    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < ch and 0 <= nx < cw and not visited[ny, nx] and is_bg_cand[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))

    alpha = np.where(visited, 0.0, 1.0).astype(np.float32)

    # Soft 1px fringe de-halo along outer ink boundary (removes bright white JPEG fringe!)
    bg_dilated = visited.copy()
    bg_dilated[1:, :] |= visited[:-1, :]
    bg_dilated[:-1, :] |= visited[1:, :]
    bg_dilated[:, 1:] |= visited[:, :-1]
    bg_dilated[:, :-1] |= visited[:, 1:]
    fringe = bg_dilated & (~visited) & (lum > 0.72) & (sat < 0.14)
    alpha[fringe] = np.clip((0.92 - lum[fringe]) / 0.22, 0.0, 1.0)
    # Darken faint white fringe slightly toward warm ink so edges blend seamlessly on terracotta/sage!
    cell[fringe, :3] *= 0.65

    cell[..., 3] = alpha

    # Tight crop to non-transparent bounding box (+4px padding)
    ys, xs = np.where(alpha > 0.08)
    if len(ys) == 0:
        print(f"WARNING: empty sprite {out_name}")
        return
    pad = 4
    ty0, ty1 = max(0, int(ys.min()) - pad), min(ch, int(ys.max()) + pad + 1)
    tx0, tx1 = max(0, int(xs.min()) - pad), min(cw, int(xs.max()) + pad + 1)
    cropped = cell[ty0:ty1, tx0:tx1]
    out_path = os.path.join(OUT_SPR, out_name)
    save_rgba_topdown(out_path, cropped)
    print(f"  Extracted {out_name}: {cropped.shape[1]}x{cropped.shape[0]}")


print("Extracting all 12 transparent sprites via border BFS flood-fill...")
staff = load_rgba_topdown(STAFF_SRC)
extract_quadrant_sprite(staff, 0, 0, "chris_front.png")
extract_quadrant_sprite(staff, 0, 1, "chris_back.png")
extract_quadrant_sprite(staff, 1, 0, "sade_front_r.png")
extract_quadrant_sprite(staff, 1, 1, "sade_front_l.png")

cust = load_rgba_topdown(CUST_SRC)
extract_quadrant_sprite(cust, 0, 0, "cust_man_front.png")
extract_quadrant_sprite(cust, 0, 1, "cust_man_back.png")
extract_quadrant_sprite(cust, 1, 0, "cust_woman_front.png")
extract_quadrant_sprite(cust, 1, 1, "cust_woman_back.png")

props = load_rgba_topdown(PROPS_SRC)
extract_quadrant_sprite(props, 0, 0, "danfo_ul.png")
extract_quadrant_sprite(props, 0, 1, "danfo_lr.png")
extract_quadrant_sprite(props, 1, 0, "ceiling_fan.png")
extract_quadrant_sprite(props, 1, 1, "med_crate.png")

# Generate calibrated coordinate-grid overlay of diorama_empty for pixel-perfect occluder polygons
diorama = load_rgba_topdown(DIORAMA_SRC)
dh, dw, _ = diorama.shape
print(f"Diorama dimensions: {dw}x{dh}")
grid = diorama.copy()
for i in range(1, 20):
    x = int(dw * i / 20)
    y = int(dh * i / 20)
    col = (1.0, 0.15, 0.15) if i % 2 == 0 else (0.15, 0.85, 1.0)
    th = 2 if i % 2 == 0 else 1
    grid[:, max(0, x - th):min(dw, x + th), :3] = col
    grid[max(0, y - th):min(dh, y + th), :, :3] = col

grid_path = os.path.join(ART_BRAIN, "scratch", "diorama_grid.png")
os.makedirs(os.path.dirname(grid_path), exist_ok=True)
save_rgba_topdown(grid_path, grid)
print(f"Saved calibrated grid: {grid_path}")
