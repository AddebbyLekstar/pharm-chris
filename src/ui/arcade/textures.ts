/**
 * Procedural surface textures for the arcade scene.
 *
 * Every prop in this game is an untextured primitive with a flat albedo, and that
 * — more than the lighting — is why the frame reads as a blockout. Lighting can
 * only describe form if the surface has something for the light to catch.
 *
 * These are generated in a canvas at boot: no asset downloads, no texture atlas
 * to maintain, deterministic (seeded), and free at draw-call level because they
 * are just maps on materials that already exist.
 */
import * as THREE from 'three';

/** Deterministic PRNG so two boots produce identical textures. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Canvas2D = {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
};

function sheet(size: number): Canvas2D {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable; procedural textures cannot be built');
  return { canvas, ctx };
}

function finish(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1, srgb = true): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = 4;
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

const TEXTURE_SIZE = 512;

/**
 * Terracotta: warm clay tiles, 1 m grid of grout lines, aggregate speckle and a
 * faint directional mottle so the floor does not read as a single flat plane.
 * One texture covers 4 x 4 tiles; the caller sets repeat per surface.
 *
 * The reference floor is fired clay, not poured terrazzo: a brick-red base with
 * cream grout and per-tile tone drift. The old near-white base made every warm
 * light in the room look like a grey shadow.
 */
export function terrazzo(): THREE.CanvasTexture {
  const { canvas, ctx } = sheet(TEXTURE_SIZE);
  const rand = mulberry32(0x7e44a1);
  const tiles = 4;
  const tile = TEXTURE_SIZE / tiles;

  ctx.fillStyle = '#b4715a';
  ctx.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);

  // Per-tile tone drift: four clay batches, not one. 4 % is enough to break the
  // grid without turning the floor into a checkerboard.
  for (let ty = 0; ty < tiles; ty++) {
    for (let tx = 0; tx < tiles; tx++) {
      const warm = rand() > 0.5;
      ctx.fillStyle = warm ? 'rgba(206,132,96,0.10)' : 'rgba(120,66,46,0.09)';
      ctx.fillRect(tx * tile, ty * tile, tile, tile);
    }
  }

  // Aggregate chips, varied warmth so the floor is not one colour.
  const chips = ['#9c5c42', '#c9825d', '#8a4e36', '#d79a76', '#a8654a', '#e0b08c'];
  for (let i = 0; i < 2600; i++) {
    const x = rand() * TEXTURE_SIZE;
    const y = rand() * TEXTURE_SIZE;
    const r = 0.7 + rand() * 2.6;
    ctx.fillStyle = chips[Math.floor(rand() * chips.length)];
    ctx.globalAlpha = 0.22 + rand() * 0.42;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.6 + rand() * 0.7), rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Grout: a 2 px line at every tile boundary, slightly darker with a soft edge
  // so it reads as a recess rather than a drawn grid.
  for (let i = 0; i <= tiles; i++) {
    const p = i * tile;
    ctx.fillStyle = 'rgba(86,56,42,0.7)';
    ctx.fillRect(p - 1.5, 0, 3, TEXTURE_SIZE);
    ctx.fillRect(0, p - 1.5, TEXTURE_SIZE, 3);
    ctx.fillStyle = 'rgba(236,196,160,0.28)';
    ctx.fillRect(p + 1.5, 0, 1.5, TEXTURE_SIZE);
    ctx.fillRect(0, p + 1.5, TEXTURE_SIZE, 1.5);
  }

  return finish(canvas, 4, 4.5);
}

/**
 * Roughness fields for the three matte families.
 *
 * A single scalar per family is a lie the eye reads instantly: plaster, wood and
 * steel all shade like the same plastic at different tints. These fields are pure
 * functions of (kind, size) — no canvas, no DOM — so a node test can hold them to
 * their bands, and the browser only has to putImageData them.
 *
 * Bands from the P4 plan: plaster 0.72–0.92 (blotchy roller), wood 0.42–0.62
 * (grain along u), steel 0.32–0.50 (brush along v).
 */
export type RoughnessKind = 'plaster' | 'wood' | 'steel';

export const ROUGHNESS_BANDS: Record<RoughnessKind, { min: number; max: number; base: number }> = {
  plaster: { min: 0.72, max: 0.92, base: 0.82 },
  wood: { min: 0.42, max: 0.62, base: 0.52 },
  steel: { min: 0.3, max: 0.5, base: 0.41 },
};

/** Wrapping value noise on a lattice, bilinear and smoothstepped. */
function valueNoise(seed: number, cells: number): (x: number, y: number) => number {
  const rand = mulberry32(seed);
  const grid = new Float32Array(cells * cells);
  for (let i = 0; i < grid.length; i++) grid[i] = rand();
  const at = (ix: number, iy: number): number =>
    grid[((iy % cells) + cells) % cells * cells + (((ix % cells) + cells) % cells)];

  return (x: number, y: number): number => {
    const fx = (((x % 1) + 1) % 1) * cells;
    const fy = (((y % 1) + 1) % 1) * cells;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const tx = fx - ix;
    const ty = fy - iy;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const a = at(ix, iy);
    const b = at(ix + 1, iy);
    const c = at(ix, iy + 1);
    const d = at(ix + 1, iy + 1);
    return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
  };
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

export function roughnessField(kind: RoughnessKind, size: number): Float32Array {
  const out = new Float32Array(size * size);
  const band = ROUGHNESS_BANDS[kind];

  if (kind === 'plaster') {
    const blotch = valueNoise(0x51a7e1, 7);
    const grain = valueNoise(0x9d2c04, 48);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const v = y / size;
        const value = band.base + (blotch(u * 2.4, v * 2.4) - 0.5) * 0.15 + (grain(u * 9, v * 9) - 0.5) * 0.05;
        out[y * size + x] = clamp01(value);
      }
    }
  } else if (kind === 'wood') {
    // Grain runs along u: the sine's phase varies with v, so lines streak sideways
    // like sawn teak rather than forming a grid.
    const warp = valueNoise(0x2f7b13, 9);
    const pore = valueNoise(0xc41d55, 40);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const v = y / size;
        const phase = (v * 7 + warp(u * 1.5, v * 0.8) * 1.6) * Math.PI * 2;
        const value = band.base + Math.sin(phase) * 0.045 + (pore(u * 3, v * 14) - 0.5) * 0.05;
        out[y * size + x] = clamp01(value);
      }
    }
  } else {
    // Brush runs along v: one random value per column, so the sheen breaks into
    // vertical strokes instead of a speckled sheet.
    const columns = new Float32Array(size);
    const rand = mulberry32(0x77c1a9);
    for (let x = 0; x < size; x++) columns[x] = rand();
    const drift = valueNoise(0x3b8f2d, 6);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const v = y / size;
        const value = band.base + (columns[x] - 0.5) * 0.11 + (drift(u * 2, v * 2) - 0.5) * 0.04;
        out[y * size + x] = clamp01(value);
      }
    }
  }

  return out;
}

/** Greyscale canvas texture from a roughness field; not sRGB, it is data. */
export function roughnessTexture(kind: RoughnessKind, size = 256): THREE.CanvasTexture {
  const { canvas, ctx } = sheet(size);
  const field = roughnessField(kind, size);
  const image = ctx.createImageData(size, size);
  for (let i = 0; i < field.length; i++) {
    const v = Math.round(field[i] * 255);
    image.data[i * 4] = v;
    image.data[i * 4 + 1] = v;
    image.data[i * 4 + 2] = v;
    image.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return finish(canvas, 2, 2, false);
}

/** Roughness map for the floor: glossier inside tiles, rougher at the grout. */
export function terrazzoRoughness(): THREE.CanvasTexture {
  const { canvas, ctx } = sheet(256);
  const tiles = 4;
  const tile = 256 / tiles;
  ctx.fillStyle = '#8c8c8c';
  ctx.fillRect(0, 0, 256, 256);
  const rand = mulberry32(0x1188ff);
  for (let i = 0; i < 900; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 1 + rand() * 5;
    ctx.fillStyle = rand() > 0.5 ? '#7a7a7a' : '#9d9d9d';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i <= tiles; i++) {
    const p = i * tile;
    ctx.fillStyle = '#d8d8d8';
    ctx.fillRect(p - 2, 0, 4, 256);
    ctx.fillRect(0, p - 2, 256, 4);
  }
  return finish(canvas, 4, 4.5, false);
}

/** Emulsion paint: fine roller mottle, faint brush streaks, no visible tiling. */
export function paintedWall(tint = '#22493d'): THREE.CanvasTexture {
  // 256, not 512: this map now only dresses the street and the curb (the shop
  // walls are flat plaster per the v4 note in ArcadeScene). At grazing angle the
  // roller mottle is indistinguishable, and the 512 sheet cost 1 MB per texture
  // slot for a field of low-frequency noise.
  const size = 256;
  const { canvas, ctx } = sheet(size);
  const rand = mulberry32(0x22cc31);
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 45; i++) {
    const y = rand() * size;
    const h = 1 + rand() * 13;
    ctx.fillStyle = `rgba(255,255,255,${0.012 + rand() * 0.022})`;
    ctx.fillRect(0, y, size, h);
  }
  for (let i = 0; i < 450; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1.5 + rand() * 11;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.03)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Fine grain: at 3x1.5 a 16 m wall showed each 512px tile across 5 m, which read
  // as marbled streaks rather than paint.
  return finish(canvas, 7, 3.5);
}

/** Nigerian teak: warm brown with cathedral grain and a satin sheen band. */
export function teak(): THREE.CanvasTexture {
  const { canvas, ctx } = sheet(TEXTURE_SIZE);
  const rand = mulberry32(0x5104aa);
  ctx.fillStyle = '#4e342e';
  ctx.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE);

  for (let i = 0; i < 260; i++) {
    const y = rand() * TEXTURE_SIZE;
    const amp = 2 + rand() * 10;
    const freq = 0.008 + rand() * 0.02;
    ctx.strokeStyle = rand() > 0.45 ? 'rgba(36,20,16,0.55)' : 'rgba(122,86,68,0.4)';
    ctx.lineWidth = 0.6 + rand() * 2.2;
    ctx.beginPath();
    for (let x = 0; x <= TEXTURE_SIZE; x += 8) {
      const yy = y + Math.sin(x * freq + rand() * 0.4) * amp;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  // Knots
  for (let i = 0; i < 6; i++) {
    const x = rand() * TEXTURE_SIZE;
    const y = rand() * TEXTURE_SIZE;
    for (let k = 0; k < 4; k++) {
      ctx.strokeStyle = `rgba(28,15,12,${0.35 - k * 0.07})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(x, y, 5 + k * 4, 3 + k * 2.4, rand() * Math.PI, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  return finish(canvas, 2, 1);
}

/** Ivory laminate: near-white with a whisper of speckle, keeps the gloss clean. */
export function laminate(): THREE.CanvasTexture {
  const { canvas, ctx } = sheet(256);
  const rand = mulberry32(0xa77c12);
  ctx.fillStyle = '#f7fafc';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1800; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(196,205,212,0.35)' : 'rgba(255,255,255,0.6)';
    ctx.fillRect(x, y, 1 + rand() * 1.6, 1 + rand() * 1.6);
  }
  return finish(canvas, 3, 1);
}

/** Powder-coated steel: fine horizontal brush, used for shelf frames and fridge. */
export function brushedSteel(tint = '#1b4d3e'): THREE.CanvasTexture {
  const { canvas, ctx } = sheet(256);
  const rand = mulberry32(0x99ee01);
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 700; i++) {
    const y = rand() * 256;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(0, y, 256, 0.8 + rand() * 1.4);
  }
  return finish(canvas, 1.5, 1.5);
}

/** Corrugated carton board for dock crates and carried stock. */
export function cardboard(): THREE.CanvasTexture {
  const { canvas, ctx } = sheet(256);
  const rand = mulberry32(0x3311ee);
  ctx.fillStyle = '#b98a52';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 220; i++) {
    const y = rand() * 256;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(90,62,34,0.18)' : 'rgba(226,196,155,0.2)';
    ctx.fillRect(0, y, 256, 2 + rand() * 5);
  }
  // Tape band down the middle + a printed handling stripe.
  ctx.fillStyle = 'rgba(214,178,120,0.55)';
  ctx.fillRect(112, 0, 32, 256);
  ctx.fillStyle = 'rgba(60,40,22,0.5)';
  ctx.fillRect(0, 118, 70, 10);
  ctx.fillRect(186, 118, 70, 10);
  return finish(canvas, 1, 1);
}

/**
 * Stock label atlas: six medicine packs in a 3 x 2 grid.
 *
 * The shelf packs were plain coloured boxes, which is why a stocked bay still read
 * as placeholder geometry. A real label — brand band, drug name, strength, small
 * print and a barcode — is what the eye uses to decide "those are medicines".
 *
 * Six designs, not four, because a bay now carries five different products and
 * neighbouring bays share two: four designs over five facings put the same pack
 * side by side, which is the tell that a shelf is a repeated box. One atlas
 * serves every bay; each pack's UV rect is baked into the merged stock geometry,
 * so the whole shop's packaging is still one texture and one material.
 */
export const MEDICINE_ATLAS = { width: 768, height: 512, cols: 3, rows: 2, cellW: 256, cellH: 256 } as const;

/** UV rectangle of a stock cell, in three.js's bottom-left texture space. */
export function medicineCellUV(cell: number): { u0: number; v0: number; u1: number; v1: number } {
  const { width, height, cellW, cellH, cols, rows } = MEDICINE_ATLAS;
  const col = cell % cols;
  const row = Math.floor(cell / cols) % rows;
  return {
    u0: (col * cellW) / width,
    u1: ((col + 1) * cellW) / width,
    v0: 1 - ((row + 1) * cellH) / height,
    v1: 1 - (row * cellH) / height,
  };
}

let atlasCache: THREE.CanvasTexture | null = null;

export function medicineAtlas(): THREE.CanvasTexture {
  // One canvas for the whole shop; each pack's UVs select a cell, which shares
  // the GPU upload.
  if (atlasCache) return atlasCache;
  // 768 x 512 gives every cell 256 px: enough for a legible drug name at arm's
  // length, and 4x cheaper than 1024 on a 2 GB phone.
  const { width, height, cellW, cellH } = MEDICINE_ATLAS;
  const cell = cellW;
  const { canvas, ctx } = sheet(width);
  canvas.height = height;
  const rand = mulberry32(0x2b17c9);

  const designs: Array<{ band: string; name: string; dose: string; ink: string }> = [
    { band: '#c0453b', name: 'COARTEM', dose: '20/120 mg', ink: '#fdf6ec' },
    { band: '#1f6b4f', name: 'EMZOR PARA', dose: '500 mg', ink: '#f4f8f2' },
    { band: '#1e5f8a', name: 'AMOXIL', dose: '250 mg', ink: '#f2f7fb' },
    // Amber and orange are the two warm packs on the shelf: a bay of red/green/blue
    // cartons still reads as a colour chart until something in it is not a primary.
    { band: '#a8712c', name: 'FLAGYL', dose: '400 mg', ink: '#fdf4e4' },
    { band: '#d1782a', name: 'VIT C', dose: '1000 mg', ink: '#fff6e8' },
    { band: '#1f7d86', name: 'INSULIN', dose: '100 IU/mL', ink: '#eef8f8' },
  ];

  designs.forEach((design, i) => {
    const ox = (i % MEDICINE_ATLAS.cols) * cellW;
    const oy = Math.floor(i / MEDICINE_ATLAS.cols) * cellH;

    // Carton body: warm white with a faint fibre texture, so the pack is not flat.
    ctx.fillStyle = '#f7f3e8';
    ctx.fillRect(ox, oy, cell, cell);
    for (let n = 0; n < 900; n++) {
      ctx.fillStyle = rand() > 0.5 ? '#ffffff' : '#e8e2d2';
      ctx.globalAlpha = 0.25;
      ctx.fillRect(ox + rand() * cell, oy + rand() * cell, 2, 2);
    }
    ctx.globalAlpha = 1;

    // Brand band across the upper third.
    ctx.fillStyle = design.band;
    ctx.fillRect(ox, oy, cell, cell * 0.34);
    ctx.fillStyle = design.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(cell * 0.115)}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillText(design.name, ox + cell / 2, oy + cell * 0.17, cell * 0.92);

    // Strength, then the small print a real carton carries.
    ctx.fillStyle = '#2a2320';
    ctx.font = `600 ${Math.round(cell * 0.1)}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillText(design.dose, ox + cell / 2, oy + cell * 0.46, cell * 0.8);

    ctx.fillStyle = '#6f675c';
    for (let line = 0; line < 4; line++) {
      const w = cell * (0.5 + rand() * 0.3);
      ctx.globalAlpha = 0.5;
      ctx.fillRect(ox + (cell - w) / 2, oy + cell * (0.57 + line * 0.06), w, cell * 0.018);
    }
    ctx.globalAlpha = 1;

    // Barcode block: bars of random width in the lower strip.
    const bx = ox + cell * 0.18;
    const by = oy + cell * 0.83;
    const bh = cell * 0.09;
    let x = bx;
    while (x < ox + cell * 0.82) {
      const w = 1 + rand() * 5;
      ctx.fillStyle = rand() > 0.35 ? '#201c18' : '#f7f3e8';
      ctx.fillRect(x, by, w, bh);
      x += w + 1 + rand() * 3;
    }

    // Cell border, so a mis-set repeat is visible instead of silently bleeding.
    ctx.strokeStyle = 'rgba(0,0,0,0.08)';
    ctx.lineWidth = 2;
    ctx.strokeRect(ox + 1, oy + 1, cell - 2, cell - 2);
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  atlasCache = texture;
  return texture;
}

/**
 * Wall-paper atlas: six printed posters plus three pieces of shop paper in one
 * 576 x 768 sheet.
 *
 * Each poster used to call signage() and own a 512 x 512 texture and its own
 * draw call. At five pieces of wall paper that was 5 MB and five draws for
 * decoration, and the fifth one would have pushed the boot past the texture
 * budget. One atlas cell is 192 x 256, close to the 0.66 x 0.86 m poster the
 * kit draws, so nothing is visibly stretched; the whole wall costs one upload
 * and one merged draw.
 *
 * The third column is the working paper: a biro price list on kraft card, the
 * chalk specials board, and a taped paper notice. They are cells, not sheets,
 * because a shop's paper is the same 0.4 m of wall as its posters and the point
 * of the atlas is that the ninth piece still costs one draw.
 */
export const POSTER_ATLAS = { width: 576, height: 768, cols: 3, rows: 3, cellW: 192, cellH: 256 } as const;

/** UV rectangle of an atlas cell, in three.js's bottom-left texture space. */
export function posterCellUV(cell: number): { u0: number; v0: number; u1: number; v1: number } {
  const col = cell % POSTER_ATLAS.cols;
  const row = Math.floor(cell / POSTER_ATLAS.cols) % POSTER_ATLAS.rows;
  const { width, height, cellW, cellH } = POSTER_ATLAS;
  return {
    u0: (col * cellW) / width,
    u1: ((col + 1) * cellW) / width,
    v0: 1 - ((row + 1) * cellH) / height,
    v1: 1 - (row * cellH) / height,
  };
}

let posterAtlasCache: THREE.CanvasTexture | null = null;

export function posterAtlas(): THREE.CanvasTexture {
  if (posterAtlasCache) return posterAtlasCache;
  const { width, height, cellW, cellH } = POSTER_ATLAS;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable; poster atlas cannot be built');
  const rand = mulberry32(0x9a17e3);

  const font = (weight: number, size: number) =>
    `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;

  // Deterministic paper grain over the whole sheet: photocopied stock, not vinyl.
  const grain = (ox: number, oy: number): void => {
    for (let i = 0; i < 420; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(60,40,24,0.06)';
      ctx.fillRect(ox + rand() * cellW, oy + rand() * cellH, 1 + rand() * 1.6, 1 + rand() * 1.6);
    }
  };

  const plate = (cell: number, bg: string): number[] => {
    const ox = (cell % POSTER_ATLAS.cols) * cellW;
    const oy = Math.floor(cell / POSTER_ATLAS.cols) * cellH;
    ctx.fillStyle = bg;
    ctx.fillRect(ox, oy, cellW, cellH);
    return [ox, oy];
  };

  const centred = (text: string, x: number, y: number, weight: number, size: number, ink: string, max = cellW - 24): void => {
    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = font(weight, size);
    ctx.fillText(text, x, y, max);
  };

  const ruledRow = (x: number, y: number, w: number, ink: string, strong = false): void => {
    ctx.fillStyle = ink;
    ctx.globalAlpha = strong ? 0.55 : 0.28;
    ctx.fillRect(x, y, w, strong ? 1.6 : 1);
    ctx.globalAlpha = 1;
  };

  /**
   * Biro on card.
   *
   * A script face does most of the work, but a script face alone still lands on
   * one baseline at one weight, which is what makes "handwriting" read as a font.
   * Every row is drawn rotated a few tenths of a degree, on its own baseline, in
   * a blue that varies per row: that is the difference between a sign and a
   * person writing a price list with a Bic.
   */
  const scrawl = (
    text: string,
    x: number,
    y: number,
    size: number,
    ink: string,
    align: CanvasTextAlign = 'left',
    max = 190
  ): void => {
    ctx.fillStyle = ink;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.font = `600 ${size}px "Segoe Script", "Bradley Hand", "Comic Sans MS", cursive`;
    ctx.fillText(text, x, y, max);
  };

  /** A row of biro, turned and nudged so no two lines sit on the same baseline. */
  const handRow = (text: string, price: string, x: number, y: number, seed: number): void => {
    const tilt = (((seed * 37) % 7) - 3) * 0.004;
    const drop = ((seed * 13) % 5) - 2;
    ctx.save();
    ctx.translate(x, y + drop);
    ctx.rotate(tilt);
    const inks = ['#26397a', '#20306b', '#2b3f86'];
    scrawl(text, 0, 0, 13, inks[seed % inks.length], 'left', 132);
    scrawl(price, 168, 1, 15, inks[(seed + 1) % inks.length], 'right', 54);
    // The biro rule under each line: drawn after the text, so it runs into the
    // descenders the way a quick line does rather than sitting under them.
    ctx.strokeStyle = 'rgba(38,57,122,0.42)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(-2, 4);
    ctx.lineTo(170, 3.2);
    ctx.stroke();
    ctx.restore();
  };

  // --- 0. Opening hours, deep green -------------------------------------
  {
    const [ox, oy] = plate(0, '#1f4b3f');
    ctx.strokeStyle = '#e9dcc3';
    ctx.lineWidth = 5;
    ctx.strokeRect(ox + 8, oy + 8, cellW - 16, cellH - 16);

    // Sun: an arc rising over a rule, drawn rather than an emoji so it keeps the
    // same weight as the type at 46 px on a phone.
    const cx = ox + cellW / 2;
    const cy = oy + 76;
    ctx.strokeStyle = '#e4b45c';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(cx, cy, 24, Math.PI, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 7; i++) {
      const a = Math.PI + (i / 6) * Math.PI;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 31, cy + Math.sin(a) * 31);
      ctx.lineTo(cx + Math.cos(a) * 39, cy + Math.sin(a) * 39);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx - 44, cy + 2);
    ctx.lineTo(cx + 44, cy + 2);
    ctx.stroke();

    centred('OPEN', cx, oy + 136, 700, 42, '#f6f1e6');
    centred('8AM - 9PM', cx, oy + 177, 600, 24, '#f6f1e6');
    ruledRow(ox + 44, oy + 197, cellW - 88, '#e9dcc3', true);
    centred('MON - SAT', cx, oy + 215, 500, 15, '#cfdcd2');
    grain(ox, oy);
  }

  // --- 1. Malaria test, brick red ---------------------------------------
  {
    const [ox, oy] = plate(1, '#b8433a');
    ctx.fillStyle = '#f1e2c9';
    ctx.fillRect(ox, oy, cellW, 26);
    centred('TEST TODAY', ox + cellW / 2, oy + 13, 700, 12, '#7d2a24');

    // A drop, the one pictogram everybody reads as "blood test".
    ctx.fillStyle = '#f1e2c9';
    ctx.beginPath();
    ctx.moveTo(ox + cellW / 2, oy + 44);
    ctx.bezierCurveTo(ox + cellW / 2 - 20, oy + 70, ox + cellW / 2 - 14, oy + 92, ox + cellW / 2, oy + 92);
    ctx.bezierCurveTo(ox + cellW / 2 + 14, oy + 92, ox + cellW / 2 + 20, oy + 70, ox + cellW / 2, oy + 44);
    ctx.fill();

    centred('MALARIA', ox + cellW / 2, oy + 116, 700, 28, '#f6f1e6');
    centred('RAPID TEST', ox + cellW / 2, oy + 141, 600, 16, '#f0cbb8');
    centred('₦2,000', ox + cellW / 2, oy + 186, 700, 44, '#f6f1e6');
    centred('RESULTS IN 15 MIN', ox + cellW / 2, oy + 224, 500, 11, '#f0cbb8');
    grain(ox, oy);
  }

  // --- 2. Price list, cream ledger --------------------------------------
  {
    const [ox, oy] = plate(2, '#f6f1e6');
    ctx.fillStyle = '#b08a4a';
    ctx.fillRect(ox, oy, cellW, 40);
    centred('PRICE LIST', ox + cellW / 2, oy + 20, 700, 21, '#2a2014');

    const rows = ['PARACETAMOL', 'COARTEM', 'AMOXICILLIN', 'VITAMIN C', 'BANDAGE'];
    rows.forEach((label, i) => {
      const y = oy + 62 + i * 30;
      centred(label, ox + 96, y, 600, 12, '#3a2c22', cellW - 40);
      ruledRow(ox + 18, y + 11, cellW - 36, '#8a6a45');
      ctx.fillStyle = '#b08a4a';
      ctx.fillRect(ox + 18, y + 8, 3, 3);
    });
    centred('ASK THE CHEMIST', ox + cellW / 2, oy + 226, 600, 10, '#7a5a38');
    grain(ox, oy);
  }

  // --- 3. Deworming, teal ------------------------------------------------
  {
    const [ox, oy] = plate(3, '#2e6f6b');
    ctx.strokeStyle = '#e9dcc3';
    ctx.lineWidth = 4;
    ctx.strokeRect(ox + 9, oy + 9, cellW - 18, cellH - 18);

    // Capsule, tilted, with a seam: reads at thumbnail size.
    ctx.save();
    ctx.translate(ox + cellW / 2, oy + 74);
    ctx.rotate(-0.5);
    ctx.fillStyle = '#f6f1e6';
    ctx.beginPath();
    ctx.roundRect(-34, -13, 68, 26, 13);
    ctx.fill();
    ctx.fillStyle = '#d9a441';
    ctx.beginPath();
    ctx.roundRect(-34, -13, 34, 26, 13);
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,30,20,0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.lineTo(0, 12);
    ctx.stroke();
    ctx.restore();

    centred('DEWORMING', ox + cellW / 2, oy + 122, 700, 24, '#f6f1e6');
    centred('FOR THE FAMILY', ox + cellW / 2, oy + 146, 500, 11, '#cfe3da');
    centred('₦500', ox + cellW / 2, oy + 186, 700, 44, '#f0c45c');
    centred('ONE DOSE · ALL AGES', ox + cellW / 2, oy + 220, 500, 10, '#cfe3da');
    grain(ox, oy);
  }

  // --- 4. Wall calendar, November ---------------------------------------
  {
    const [ox, oy] = plate(4, '#f6f1e6');
    ctx.fillStyle = '#1f4b3f';
    ctx.fillRect(ox, oy, cellW, 46);
    centred('NOVEMBER', ox + cellW / 2, oy + 20, 700, 19, '#f6f1e6');
    centred('2026', ox + cellW / 2, oy + 36, 500, 10, '#c9d8cc');

    const days = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
    const left = ox + 14;
    const top = oy + 56;
    const cw = (cellW - 28) / 7;
    const ch = 30;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = font(600, 9);
    ctx.fillStyle = '#8a6a45';
    days.forEach((d, i) => ctx.fillText(d, left + cw * (i + 0.5), top + 6));

    // November 2026 starts on a Sunday: one leading blank cell in a Mon-first grid.
    ctx.font = font(500, 10);
    for (let day = 1; day <= 30; day++) {
      const index = day; // 1st lands in the second column
      const col = index % 7;
      const row = Math.floor(index / 7);
      const x = left + cw * (col + 0.5);
      const y = top + 22 + row * ch;
      if (day === 21) {
        ctx.fillStyle = '#c0453b';
        ctx.beginPath();
        ctx.arc(x, y, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f6f1e6';
      } else {
        ctx.fillStyle = col >= 5 ? '#a8865c' : '#3a2c22';
      }
      ctx.fillText(String(day), x, y);
    }
    ctx.fillStyle = '#c0453b';
    ctx.font = font(600, 9);
    ctx.textAlign = 'center';
    ctx.fillText('STOCK COUNT', ox + cellW / 2, oy + cellH - 12);
    grain(ox, oy);
  }

  // --- 5. Services board by the till ------------------------------------
  {
    const [ox, oy] = plate(5, '#f6f1e6');
    ctx.fillStyle = '#1f4b3f';
    ctx.fillRect(ox, oy, cellW, 46);
    ctx.strokeStyle = '#b08a4a';
    ctx.lineWidth = 2;
    ctx.strokeRect(ox + 4, oy + 4, cellW - 8, 38);
    centred('SERVICES', ox + cellW / 2, oy + 20, 700, 20, '#f6f1e6');
    centred('WRITTEN PRICES · NO HAGGLING', ox + cellW / 2, oy + 35, 500, 8, '#c9d8cc');

    // Five services with the price right-aligned against a rule, the way a
    // hand-lettered board by the counter is actually laid out.
    const rows: Array<[string, string]> = [
      ['BP CHECK', '₦500'],
      ['INJECTION', '₦1,000'],
      ['WOUND DRESSING', '₦1,500'],
      ['PREGNANCY TEST', '₦2,000'],
      ['FULL COURSE', 'ASK'],
    ];
    rows.forEach(([label, price], i) => {
      const y = oy + 74 + i * 29;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = font(600, 12);
      ctx.fillStyle = '#3a2c22';
      ctx.fillText(label, ox + 16, y, cellW - 66);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#8a4a2a';
      ctx.font = font(700, 13);
      ctx.fillText(price, ox + cellW - 16, y);
      ruledRow(ox + 16, y + 11, cellW - 32, '#8a6a45');
    });

    // The red strip that stops the board reading as a menu: this is the till line.
    ctx.fillStyle = '#c0453b';
    ctx.fillRect(ox + 12, oy + 218, cellW - 24, 22);
    centred('PAY AT THE TILL', ox + cellW / 2, oy + 229, 700, 11, '#f6f1e6');
    grain(ox, oy);
  }

  // --- 6. Biro price list on kraft card ---------------------------------
  //
  // The board on the wall is printed; this is the one the chemist wrote last
  // Tuesday and taped up because the board was out of date. Kraft, not paper: a
  // torn carton side is what a Lagos chemist actually writes prices on, and the
  // brown gives the blue biro something to sit against.
  {
    const [ox, oy] = plate(6, '#b9894f');
    const card = mulberry32(0x5e11a2);
    // Corrugation: short horizontal fibres, darker at the edges of the sheet.
    for (let i = 0; i < 700; i++) {
      const y = oy + card() * cellH;
      ctx.fillStyle = card() > 0.5 ? 'rgba(92,60,30,0.16)' : 'rgba(226,190,140,0.14)';
      ctx.fillRect(ox + card() * cellW, y, 4 + card() * 22, 0.8 + card() * 1.4);
    }
    ctx.strokeStyle = 'rgba(74,47,24,0.5)';
    ctx.lineWidth = 3;
    ctx.strokeRect(ox + 2, oy + 2, cellW - 4, cellH - 4);
    // A fold across the card, and the shadow it throws.
    ctx.fillStyle = 'rgba(74,47,24,0.18)';
    ctx.fillRect(ox, oy + 148, cellW, 3);
    ctx.fillStyle = 'rgba(240,214,176,0.28)';
    ctx.fillRect(ox, oy + 151, cellW, 2);

    scrawl('PRICES', ox + 14, oy + 34, 27, '#22336f', 'left', 120);
    ctx.strokeStyle = '#22336f';
    ctx.lineWidth = 1.8;
    for (const dy of [0, 4]) {
      ctx.beginPath();
      ctx.moveTo(ox + 12, oy + 39 + dy);
      ctx.lineTo(ox + 96, oy + 38 + dy);
      ctx.stroke();
    }

    const rows: Array<[string, string]> = [
      ['EMZOR PARA', 'N300'],
      ['COARTEM', 'N2,500'],
      ['FLAGYL 400', 'N800'],
      ['AMOXIL 250', 'N1,200'],
      ['SEVEN SEAS', 'N1,500'],
      ['GESTID', 'N650'],
      ['VIT C 1000', 'N400'],
    ];
    rows.forEach(([name, price], i) => handRow(name, price, ox + 14, oy + 62 + i * 24, i));

    // One price ringed in red biro, with the arrow that says "this one moved".
    ctx.strokeStyle = '#a83226';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.ellipse(ox + 148, oy + 86, 30, 13, -0.06, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ox + 176, oy + 96);
    ctx.lineTo(ox + 182, oy + 108);
    ctx.lineTo(ox + 170, oy + 106);
    ctx.stroke();

    scrawl('NO CREDIT', ox + 14, oy + 232, 15, '#a83226', 'left', 120);

    // Sellotape across the top corner: a paler strip with a bright edge.
    ctx.save();
    ctx.translate(ox + 34, oy + 8);
    ctx.rotate(-0.06);
    ctx.fillStyle = 'rgba(238,226,196,0.5)';
    ctx.fillRect(-26, -8, 52, 16);
    ctx.fillStyle = 'rgba(255,248,226,0.55)';
    ctx.fillRect(-26, -8, 52, 3);
    ctx.restore();
    grain(ox, oy);
  }

  // --- 7. Chalkboard, today's special -----------------------------------
  //
  // Slate with a chalk haze, not a black rectangle: the board has been wiped a
  // thousand times, so the base is uneven and the previous special is still
  // faintly visible under this one.
  {
    const [ox, oy] = plate(7, '#26332e');
    const chalk = mulberry32(0x71c2d9);
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = chalk() > 0.5 ? 'rgba(226,236,224,0.035)' : 'rgba(10,16,14,0.06)';
      const r = 1 + chalk() * 9;
      ctx.beginPath();
      ctx.arc(ox + chalk() * cellW, oy + chalk() * cellH, r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Ghost of the last board, wiped but not washed.
    ctx.save();
    ctx.globalAlpha = 0.07;
    ctx.fillStyle = '#e8efe4';
    ctx.textAlign = 'center';
    ctx.font = font(700, 26);
    ctx.fillText('SOLD OUT', ox + cellW / 2, oy + 96);
    ctx.restore();

    const chalkInk = (text: string, x: number, y: number, size: number, ink: string, max = cellW - 26): void => {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${size}px "Segoe Print", "Comic Sans MS", cursive`;
      // Chalk sits on the surface rather than in it: a soft pale copy under the
      // glyph is the dust, the crisp copy is the stroke.
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = ink;
      ctx.fillText(text, x + 1.2, y + 1.4, max);
      ctx.globalAlpha = 0.96;
      ctx.fillText(text, x, y, max);
      ctx.restore();
    };

    chalkInk('TODAY', ox + cellW / 2, oy + 40, 24, '#f0cf7a');
    chalkInk('SPECIAL', ox + cellW / 2, oy + 66, 17, '#e7ecdf');
    ctx.strokeStyle = 'rgba(240,207,122,0.75)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(ox + 30, oy + 84);
    ctx.quadraticCurveTo(ox + cellW / 2, oy + 88, ox + cellW - 30, oy + 84);
    ctx.stroke();

    chalkInk('MALARIA TEST', ox + cellW / 2, oy + 118, 19, '#eef2ea');
    chalkInk('N1,500', ox + cellW / 2, oy + 158, 40, '#f4e6b0');
    chalkInk('BP CHECK FREE', ox + cellW / 2, oy + 194, 12, '#cfe0d2');
    chalkInk('ASK AT COUNTER', ox + cellW / 2, oy + 218, 10, '#cfe0d2');

    // Dust caught on the ledge, and one fresh chalk tick beside the price.
    ctx.fillStyle = 'rgba(238,242,232,0.18)';
    ctx.fillRect(ox, oy + cellH - 10, cellW, 10);
    ctx.strokeStyle = 'rgba(244,230,176,0.8)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(ox + 26, oy + 150);
    ctx.lineTo(ox + 37, oy + 162);
    ctx.lineTo(ox + 27, oy + 168);
    ctx.stroke();
  }

  // --- 8. Taped paper notice --------------------------------------------
  //
  // A4 sheet, held up with two strips of tape, written in biro. Deliberately
  // fills the cell: the plane the kit mounts is the sheet, so a margin here
  // would print a grey border on the wall.
  {
    const [ox, oy] = plate(8, '#f1e8d4');
    const paper = mulberry32(0x3aa71c);
    for (let i = 0; i < 600; i++) {
      ctx.fillStyle = paper() > 0.5 ? 'rgba(255,255,255,0.5)' : 'rgba(176,158,124,0.16)';
      ctx.fillRect(ox + paper() * cellW, oy + paper() * cellH, 1.4, 1.4);
    }
    // The sheet is taped up slightly askew; its own edge shadow sells the lift.
    ctx.strokeStyle = 'rgba(120,104,78,0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(ox + 3, oy + 4, cellW - 7, cellH - 9);

    scrawl('NOTICE', ox + cellW / 2, oy + 40, 21, '#2a2a55', 'center', cellW - 40);
    ctx.strokeStyle = '#2a2a55';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(ox + 58, oy + 48);
    ctx.lineTo(ox + cellW - 58, oy + 47);
    ctx.stroke();

    const lines: Array<[string, number, string]> = [
      ['NO CREDIT', 84, '#a83226'],
      ['TODAY.', 108, '#a83226'],
      ['Please pay cash.', 140, '#26397a'],
      ['Chemist is IN.', 164, '#26397a'],
      ['0803 555 0142', 202, '#26397a'],
    ];
    lines.forEach(([text, y, ink], i) => {
      ctx.save();
      ctx.translate(ox + cellW / 2, oy + y);
      ctx.rotate(((i % 3) - 1) * 0.012);
      scrawl(text, 0, 0, i < 2 ? 22 : 15, ink, 'center', cellW - 34);
      ctx.restore();
    });

    // Tape: two strips, translucent, brighter along the top edge.
    for (const [tx, ty, rot] of [
      [ox + 26, oy + 10, -0.5],
      [ox + cellW - 28, oy + cellH - 14, -0.5],
    ] as const) {
      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(rot);
      ctx.fillStyle = 'rgba(232,214,170,0.62)';
      ctx.fillRect(-30, -9, 60, 18);
      ctx.fillStyle = 'rgba(255,247,222,0.5)';
      ctx.fillRect(-30, -9, 60, 2.4);
      ctx.strokeStyle = 'rgba(150,128,88,0.25)';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(-30, -9, 60, 18);
      ctx.restore();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  posterAtlasCache = texture;
  return texture;
}

/**
 * Bay-label atlas: four labels on one 1024 x 64 sheet, cells addressed by UV.
 *
 * Each bay used to call `signage()` and own a 512 x 512 canvas: 4 MB of the boot
 * for four lines of type, and the square sheet was then stretched across a
 * 1.46 x 0.28 m plate — letters five times wider than they were drawn. Cells at
 * the plate's own aspect (4:1) cost a quarter of the memory and put the type back
 * at its intended width.
 */
export const SHELF_LABEL_ATLAS = { width: 1024, height: 64, cols: 4, rows: 1, cellW: 256, cellH: 64 } as const;

/** UV rectangle of a label cell, in three.js's bottom-left texture space. */
export function shelfLabelUV(cell: number): { u0: number; v0: number; u1: number; v1: number } {
  const { width, height, cellW, cellH, cols, rows } = SHELF_LABEL_ATLAS;
  const col = cell % cols;
  const row = Math.floor(cell / cols) % rows;
  return {
    u0: (col * cellW) / width,
    u1: ((col + 1) * cellW) / width,
    v0: 1 - ((row + 1) * cellH) / height,
    v1: 1 - (row * cellH) / height,
  };
}

export interface LabelSpec {
  text: string;
  background: string;
  ink?: string;
}

let labelAtlasCache: THREE.CanvasTexture | null = null;

export function shelfLabelAtlas(labels: ReadonlyArray<LabelSpec>): THREE.CanvasTexture {
  if (labelAtlasCache) return labelAtlasCache;
  const { width, height, cellW, cellH, cols } = SHELF_LABEL_ATLAS;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable; label atlas cannot be built');

  const font = (size: number): string => `700 ${size}px "Segoe UI", system-ui, sans-serif`;

  labels.slice(0, cols).forEach((label, i) => {
    const ox = (i % cols) * cellW;
    const oy = Math.floor(i / cols) * cellH;

    ctx.fillStyle = label.background;
    ctx.fillRect(ox, oy, cellW, cellH);
    const grad = ctx.createLinearGradient(0, oy, 0, oy + cellH);
    grad.addColorStop(0, 'rgba(255,255,255,0.18)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.02)');
    grad.addColorStop(1, 'rgba(0,0,0,0.22)');
    ctx.fillStyle = grad;
    ctx.fillRect(ox, oy, cellW, cellH);

    const ink = label.ink ?? '#ffffff';
    const words = label.text.toUpperCase().split(' ').filter(Boolean);
    const maxWidth = cellW - 18;

    let placed: string[] = [];
    let size = 26;
    for (; size >= 12; size -= 2) {
      ctx.font = font(size);
      const lines: string[] = [];
      let line = '';
      for (const word of words) {
        const next = line ? `${line} ${word}` : word;
        if (ctx.measureText(next).width > maxWidth && line) {
          lines.push(line);
          line = word;
        } else {
          line = next;
        }
      }
      if (line) lines.push(line);
      if (lines.length <= 2) {
        placed = lines;
        break;
      }
    }

    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = font(size);
    const lineHeight = size * 1.12;
    const startY = oy + cellH / 2 - ((placed.length - 1) * lineHeight) / 2;
    placed.forEach((l, n) => ctx.fillText(l, ox + cellW / 2, startY + n * lineHeight, maxWidth));
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  labelAtlasCache = texture;
  return texture;
}

/**
 * Dock stencil: one word of sprayed floor paint on a transparent sheet.
 *
 * Kept at 512 x 146 rather than a square atlas: it is an alpha mask for a single
 * 1.9 x 0.54 m line of type, so a square 512 would spend three quarters of the
 * upload on empty pixels. With mips this is ~0.4 MB, against the 16.75 MB boot
 * budget.
 */
export function dockStencil(): THREE.CanvasTexture {
  const w = 512;
  const h = 146;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable; dock stencil cannot be built');

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Arial Black, not a decorative stencil face: at 13 px per letter the only
  // thing that survives minification is stroke weight. The spray nicks below
  // keep it reading as painted rather than typeset.
  ctx.font = '900 130px "Arial Black", "Segoe UI", sans-serif';
  ctx.fillText('CRATE', w / 2, h * 0.53, 492);

  // Spray wear: a handful of nicks through the glyphs, so the word reads as
  // paint on a floor rather than a clean UI label. Seeded, so two boots match.
  const rand = mulberry32(0x0d0c4a);
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 46; i++) {
    const x = 18 + rand() * (w - 36);
    const y = 18 + rand() * (h - 36);
    ctx.globalAlpha = 0.35 + rand() * 0.5;
    ctx.fillRect(x, y, 1 + rand() * 3, 1 + rand() * 2.5);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';

  const texture = finish(canvas, 1, 1);
  texture.premultiplyAlpha = false;
  return texture;
}

/** Soft radial ring for interaction zones — replaces a hard saturated hoop. */
export function zoneRing(): THREE.CanvasTexture {
  const { canvas, ctx } = sheet(256);
  ctx.clearRect(0, 0, 256, 256);
  const grad = ctx.createRadialGradient(128, 128, 60, 128, 128, 126);
  // A coloured wash over bright terrazzo always reads washed out, so the band
  // itself is opaque and only the interior is faint. Legibility comes from the
  // edge, not from tinting the whole disc.
  grad.addColorStop(0, 'rgba(255,255,255,0.08)');
  grad.addColorStop(0.7, 'rgba(255,255,255,0.06)');
  grad.addColorStop(0.88, 'rgba(255,255,255,1)');
  grad.addColorStop(0.94, 'rgba(255,255,255,1)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(128, 128, 128, 0, Math.PI * 2);
  ctx.fill();
  return finish(canvas, 1, 1);
}

/**
 * Backdrop: the room floats on pure black today, which reads as an unfinished
 * viewport. A warm vertical gradient with a vignette gives the diorama a stage.
 */
export function backdrop(): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable; backdrop cannot be built');

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#0b1512');
  grad.addColorStop(0.55, '#12201b');
  grad.addColorStop(1, '#060b09');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const glow = ctx.createRadialGradient(w * 0.5, h * 0.42, 10, w * 0.5, h * 0.42, w * 0.95);
  glow.addColorStop(0, 'rgba(0,230,118,0.20)');
  glow.addColorStop(0.45, 'rgba(0,180,120,0.07)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Vertical alpha ramp for ground planes that must die into the backdrop instead
 * of ending on a hard edge. Opaque at v=1 (the shop side), fully clear at v=0.
 */
export function groundFade(): THREE.CanvasTexture {
  const w = 4;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable; ground fade cannot be built');
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.75, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  return finish(canvas, 1, 1, false);
}

let cache: ReturnType<typeof buildCache> | null = null;

/**
 * Every texture the boot creates, with its dimensions.
 *
 * Kept as data rather than measured from the GPU so a node test can enforce the
 * 20 MB ceiling without a WebGL context. `count` covers textures generated per
 * call site (four shelf labels), which the rest of the game builds from signage().
 */
export const TEXTURE_MANIFEST: ReadonlyArray<{ name: string; width: number; height: number; count?: number }> = [
  { name: 'terracotta-floor', width: 512, height: 512 },
  { name: 'floor-roughness', width: 256, height: 256 },
  { name: 'plaster-roughness', width: 256, height: 256 },
  { name: 'wood-roughness', width: 256, height: 256 },
  { name: 'steel-roughness', width: 256, height: 256 },
  { name: 'painted-wall', width: 256, height: 256 },
  { name: 'teak', width: 512, height: 512 },
  { name: 'laminate', width: 256, height: 256 },
  { name: 'steel-teal', width: 256, height: 256 },
  { name: 'steel-green', width: 256, height: 256 },
  { name: 'cardboard', width: 256, height: 256 },
  { name: 'dock-stencil', width: 512, height: 146 },
  { name: 'zone-ring', width: 256, height: 256 },
  { name: 'backdrop', width: 256, height: 512 },
  { name: 'ground-fade', width: 4, height: 256 },
  { name: 'medicine-atlas', width: MEDICINE_ATLAS.width, height: MEDICINE_ATLAS.height },
  { name: 'poster-atlas', width: POSTER_ATLAS.width, height: POSTER_ATLAS.height },
  { name: 'shelf-label-atlas', width: SHELF_LABEL_ATLAS.width, height: SHELF_LABEL_ATLAS.height },
];

/** Base-level RGBA bytes, the same accounting as scripts/perf-probe.mjs. */
export function textureMemoryMB(manifest = TEXTURE_MANIFEST): number {
  let bytes = 0;
  for (const entry of manifest) bytes += entry.width * entry.height * 4 * (entry.count ?? 1);
  return bytes / 1048576;
}

function buildCache() {
  return {
    terrazzo: terrazzo(),
    terrazzoRoughness: terrazzoRoughness(),
    // One map per matte family, shared by every colour variant of that family.
    roughness: {
      plaster: roughnessTexture('plaster'),
      wood: roughnessTexture('wood'),
      steel: roughnessTexture('steel'),
    },
    wall: paintedWall(),
    teak: teak(),
    laminate: laminate(),
    steelTeal: brushedSteel('#1b4d3e'),
    steelGreen: brushedSteel('#24483c'),
    cardboard: cardboard(),
    dockStencil: dockStencil(),
    zoneRing: zoneRing(),
    backdrop: backdrop(),
    groundFade: groundFade(),
  };
}

/**
 * Built once per page load; canvases are cheap but not free.
 *
 * Returns null when there is no DOM (vitest constructs the scene in node), so
 * callers must treat the whole surface set as optional rather than assume maps.
 */
export function textures() {
  if (typeof document === 'undefined') return null;
  if (!cache) cache = buildCache();
  return cache;
}

/** Dispose every generated texture (used by tests that build several scenes). */
export function disposeTextures(): void {
  if (atlasCache) {
    atlasCache.dispose();
    atlasCache = null;
  }
  if (posterAtlasCache) {
    posterAtlasCache.dispose();
    posterAtlasCache = null;
  }
  if (labelAtlasCache) {
    labelAtlasCache.dispose();
    labelAtlasCache = null;
  }
  if (!cache) return;
  for (const value of Object.values(cache)) {
    if (value instanceof THREE.Texture) {
      value.dispose();
    } else if (value && typeof value === 'object') {
      // Nested groups (the per-family roughness maps) hold textures too.
      for (const inner of Object.values(value)) {
        if (inner instanceof THREE.Texture) inner.dispose();
      }
    }
  }
  cache = null;
}
