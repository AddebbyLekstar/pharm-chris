import * as THREE from 'three';
import { characterSprite } from './charSprite';
import type { CharacterLook } from './look';
import type { ArcadeCustomer } from '../ArcadeCustomer';

/**
 * The crowd as one illustrated texture, not a pile of geometry.
 *
 * `charSprite` is the approved look, but as DOM it cannot depth-sort against a
 * shelf: every sprite is painted over the canvas. This module rasterises each
 * distinct `CharacterLook` once into a single atlas and draws every customer as a
 * camera-facing quad from one merged geometry — one draw call for the bodies and a
 * second for their contact shadows.
 *
 * Why a merged BufferGeometry rather than an InstancedMesh: an instanced mesh needs
 * a per-instance UV offset to pick a cell, which means a custom shader and an
 * instanced attribute that `MeshBasicMaterial` does not understand. Six quads are
 * 24 vertices; rewriting them each frame costs nothing and keeps the material
 * completely stock, which is what makes the alpha-test/depth behaviour predictable.
 *
 * The quads are alpha-tested, never blended. A blended quad is sorted by its
 * centre and would draw over a shelf it is standing behind; `alphaTest` writes
 * depth like any opaque surface, so the sprite occludes and is occluded correctly.
 */

export type CustomerArtMode = 'rig' | 'sprites';

/** `?art=sprites` opts the crowd into the atlas; anything else keeps the 3D rig. */
export function parseCustomerArtMode(search?: string): CustomerArtMode {
  const query = search ?? (typeof window !== 'undefined' ? window.location.search : '');
  const value = new URLSearchParams(query).get('art');
  return (value ?? '').toLowerCase() === 'sprites' ? 'sprites' : 'rig';
}

export function customerArtMode(): CustomerArtMode {
  return parseCustomerArtMode();
}

/**
 * 128 x 256, i.e. exactly 2x the 64 x 128 authoring box.
 *
 * A phone at DPR 2 shows an 80 CSS-px character as 160 device px, and the camera
 * can zoom in one notch on a wide screen; 256 px of height leaves headroom without
 * paying for the 512 px a 4x atlas would need. The cell is 1:2 rather than square
 * because the figure is 1:2 — a square cell either squashes the drawing or clips
 * the feet, and the spike's 128-square canvas did both.
 */
export const ATLAS_CELL_W = 128;
export const ATLAS_CELL_H = 256;
export const ATLAS_COLUMNS = 8;

/**
 * Fixed row count, allocated up front.
 *
 * This was the bug: UVs are derived from `rowCount`, and a canvas that grew from
 * one row to three left every earlier quad with a full-height UV. Each customer then
 * sampled a stretched slice across several cells — a solid colour patch where the
 * face should be. A fixed grid means a cell's UV never depends on when it was
 * painted.
 */
export const ATLAS_ROWS = 4;

/**
 * The grid is the budget: 32 cells, not an arbitrary 16.
 *
 * The old cap was half the texture and overflow silently returned cell 0, so the
 * seventeenth distinct person in a rush was drawn as the first — a queue of clones
 * with different names. Preloading the roster and holding a full queue is well
 * inside 32, so nothing is reused until every cell is genuinely taken.
 */
export const ATLAS_MAX_LOOKS = ATLAS_COLUMNS * ATLAS_ROWS;

/** The SVG's feet sit on y = 124 of a 128-tall box. */
const ART_BOX_H = 128;
const ART_FEET_Y = 124;
/** Eye-to-hair height of the rig, used by the symptom bubble too. */
export const SPRITE_WORLD_HEIGHT = 2.02;

/**
 * One cell of the grid is reserved as flat white, not as a person.
 *
 * Patience bars, the next-in-line pointer and the serving ring are solid shapes.
 * Sampling a per-look cell would put a collar or a face in the bar as the atlas
 * paints; a white cell lets one shader (one draw) carry both the illustrated
 * bodies and the UI drawn in their world space.
 */
export const ATLAS_SOLID_CELL = ATLAS_MAX_LOOKS - 1;
export const ATLAS_LOOK_CELLS = ATLAS_MAX_LOOKS - 1;

/** Segments in the ochre floor ring under the customer being served. */
const RING_SEGMENTS = 12;

/**
 * Vertex colours on this material are linear-light, so an "ochre" written as
 * 0.72/0.50/0.24 lands on screen as pale sand. These are the sRGB colours the
 * palette asks for, converted once at module load.
 */
function srgb(r: number, g: number, b: number): readonly [number, number, number] {
  const f = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return [f(r), f(g), f(b)];
}
const CALM_OCHRE = srgb(0.78, 0.52, 0.18);
const WARNING_BRICK = srgb(0.66, 0.2, 0.11);
const BAR_TRACK = srgb(0.24, 0.17, 0.12);
/**
 * Cream keyline behind the track. Measured at 360x800 DPR2 the track is 4.2 CSS px
 * tall, and over the dark sage shelving its brown (61,43,31) sits at 1.3:1 against the
 * shelf (25,40,25) — the track vanished. A cream frame is 9.9:1 against the track and
 * 3.6:1 against the terracotta floor, so one or the other edge always reads.
 */
const BAR_FRAME = srgb(0.95, 0.9, 0.79);
const POINTER_OCHRE = srgb(0.86, 0.63, 0.26);
const RING_OCHRE = srgb(0.9, 0.7, 0.34);

export interface AtlasCell {
  key: string;
  index: number;
  column: number;
  row: number;
}

export interface AtlasUv {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

/** Stable identity for a look: two customers with the same person share a cell. */
export function lookKey(look: CharacterLook): string {
  return [
    look.skin,
    look.top,
    look.bottom,
    look.accent,
    look.hairColor,
    look.outfit,
    look.hair,
    look.headpiece ?? '-',
    look.build,
    look.height,
    look.beard ? look.beardStyle : '-',
    look.glasses ? 1 : 0,
    look.bag ? 1 : 0,
    // The face and the stance are drawn, so they are part of the identity. Omitting
    // them let two customers who differed only in jaw, brows or lean share one cell —
    // which silently undid the individual-faces pass in sprite mode.
    look.face.headShape,
    look.face.eyeSpacing,
    look.face.browWeight,
    look.face.mouth,
    look.face.cheek,
    look.face.age,
    look.posture.shoulderTilt,
    look.posture.headTilt,
    look.posture.armOut,
    look.posture.lean ?? 0,
    // The archetype props change the drawing, so they change the cell.
    look.carry ?? 'none',
    look.phone ? 1 : 0,
    look.children ?? 0,
    look.shades ? 1 : 0,
  ].join('|');
}

/**
 * Cell allocation is pure and synchronous, so it is testable without a DOM.
 * Rasterisation is a separate, fire-and-forget step that only runs where a
 * canvas exists.
 */
export class SpriteAtlas {
  public readonly columns = ATLAS_COLUMNS;
  public readonly cellWidth = ATLAS_CELL_W;
  public readonly cellHeight = ATLAS_CELL_H;
  public readonly texture: THREE.Texture;
  /** Flat white cell used by bars, pointers and the serving ring. */
  public readonly solid: AtlasCell;

  private rowCount = ATLAS_ROWS;
  private readonly cellsByKey = new Map<string, AtlasCell>();
  private readonly ordered: AtlasCell[] = [];
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private readonly images = new Map<string, HTMLImageElement>();
  private readonly painting = new Set<string>();

  constructor() {
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = this.columns * ATLAS_CELL_W;
      canvas.height = ATLAS_ROWS * ATLAS_CELL_H;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        this.canvas = canvas;
        this.ctx = ctx;
      }
    }

    if (this.canvas) {
      const texture = new THREE.CanvasTexture(this.canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      // No mipmaps: an atlas cell has no gutter, so a lower mip blends the
      // neighbouring customer's clothing into the edge of this one.
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.generateMipmaps = false;
      this.texture = texture;
    } else {
      // Node / no-DOM: the layout and geometry still exist, there is just nothing
      // to paint. Keeping the same class means the tests exercise the real object.
      const data = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
      data.colorSpace = THREE.SRGBColorSpace;
      data.needsUpdate = true;
      this.texture = data;
    }

    this.solid = {
      key: '__solid',
      index: ATLAS_SOLID_CELL,
      column: ATLAS_SOLID_CELL % this.columns,
      row: Math.floor(ATLAS_SOLID_CELL / this.columns),
    };
    if (this.ctx) {
      this.ctx.fillStyle = '#ffffff';
      this.ctx.fillRect(
        this.solid.column * ATLAS_CELL_W,
        this.solid.row * ATLAS_CELL_H,
        ATLAS_CELL_W,
        ATLAS_CELL_H,
      );
      this.texture.needsUpdate = true;
    }
  }

  public get rows(): number {
    return this.rowCount;
  }

  public get cellCount(): number {
    return this.ordered.length;
  }

  public get cells(): readonly AtlasCell[] {
    return this.ordered;
  }

  public cell(key: string): AtlasCell | undefined {
    return this.cellsByKey.get(key);
  }

  public uv(cell: AtlasCell): AtlasUv {
    const u0 = cell.column / this.columns;
    const u1 = (cell.column + 1) / this.columns;
    const v1 = 1 - cell.row / this.rowCount;
    const v0 = 1 - (cell.row + 1) / this.rowCount;
    return { u0, v0, u1, v1 };
  }

  /** Register a look and start rasterising it. Idempotent by look key. */
  public register(key: string, look: CharacterLook): AtlasCell {
    const existing = this.cellsByKey.get(key);
    if (existing) return existing;

    // The last cell is the solid white used by the overlays; looks stop one short.
    if (this.ordered.length >= ATLAS_LOOK_CELLS && this.ordered.length > 0) {
      // Out of cells: reuse the first rather than resize the texture on a live
      // frame. The roster plus a featured queue is well under this cap.
      return this.ordered[0];
    }

    const index = this.ordered.length;
    const cell: AtlasCell = {
      key,
      index,
      column: index % this.columns,
      row: Math.floor(index / this.columns),
    };
    this.cellsByKey.set(key, cell);
    this.ordered.push(cell);
    this.ensureRows(cell.row + 1);
    this.paint(key, look, cell);
    return cell;
  }

  public preload(look: CharacterLook): AtlasCell {
    return this.register(lookKey(look), look);
  }

  private ensureRows(_rows: number): void {
    // Grid is preallocated at ATLAS_ROWS; kept as a no-op so callers stay simple.
  }

  private paint(key: string, look: CharacterLook, cell: AtlasCell): void {
    if (!this.ctx || this.images.has(key) || this.painting.has(key)) return;
    this.painting.add(key);
    const { svg } = characterSprite(look, { width: ATLAS_CELL_W, shadow: false });
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => {
      this.painting.delete(key);
      this.images.set(key, image);
      this.drawCell(cell, image);
    };
    image.onerror = () => {
      this.painting.delete(key);
    };
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  private drawCell(cell: AtlasCell, image: HTMLImageElement): void {
    if (!this.ctx) return;
    this.ctx.clearRect(cell.column * ATLAS_CELL_W, cell.row * ATLAS_CELL_H, ATLAS_CELL_W, ATLAS_CELL_H);
    this.ctx.drawImage(image, cell.column * ATLAS_CELL_W, cell.row * ATLAS_CELL_H, ATLAS_CELL_W, ATLAS_CELL_H);
    this.texture.needsUpdate = true;
  }

  public dispose(): void {
    this.texture.dispose();
  }
}

interface BatchSlot {
  customer: ArcadeCustomer;
  cell: AtlasCell;
}

const right = new THREE.Vector3();
const up = new THREE.Vector3();
const back = new THREE.Vector3();
const upAxis = new THREE.Vector3();
const bottom = new THREE.Vector3();
const barBase = new THREE.Vector3();
const bl = new THREE.Vector3();
const br = new THREE.Vector3();
const tl = new THREE.Vector3();
const tr = new THREE.Vector3();

const shadowTexture = (): THREE.Texture => {
  if (typeof document === 'undefined') {
    const data = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    data.needsUpdate = true;
    return data;
  }
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, 'rgba(0,0,0,0.9)');
    gradient.addColorStop(0.55, 'rgba(0,0,0,0.5)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

/** Four corners into one quad slot: bl, br, tl, tr. No allocation. */
function writeQuad(
  arr: Float32Array,
  quad: number,
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  d: THREE.Vector3,
): void {
  const p = quad * 12;
  arr[p] = a.x;
  arr[p + 1] = a.y;
  arr[p + 2] = a.z;
  arr[p + 3] = b.x;
  arr[p + 4] = b.y;
  arr[p + 5] = b.z;
  arr[p + 6] = c.x;
  arr[p + 7] = c.y;
  arr[p + 8] = c.z;
  arr[p + 9] = d.x;
  arr[p + 10] = d.y;
  arr[p + 11] = d.z;
}

/** Collapse a quad to a point so it rasterises nothing but still costs no draw. */
function hideQuad(arr: Float32Array, quad: number): void {
  const p = quad * 12;
  for (let i = 0; i < 12; i++) arr[p + i] = 0;
}

function setQuadColor(arr: Float32Array, quad: number, r: number, g: number, b: number): void {
  const p = quad * 12;
  for (let i = 0; i < 4; i++) {
    arr[p + i * 3] = r;
    arr[p + i * 3 + 1] = g;
    arr[p + i * 3 + 2] = b;
  }
}

const barBL = new THREE.Vector3();
const barBR = new THREE.Vector3();
const barTL = new THREE.Vector3();
const barTR = new THREE.Vector3();

/**
 * A bar in the billboard's plane. `centre` is the bottom edge's midpoint,
 * `leftInset` and `width` are metres along `rightAxis`, `height` along `upAxis`.
 */
function writeBar(
  arr: Float32Array,
  quad: number,
  centre: THREE.Vector3,
  upAxisV: THREE.Vector3,
  rightAxis: THREE.Vector3,
  totalWidth: number,
  leftInset: number,
  width: number,
  height: number,
): void {
  const from = -totalWidth / 2 + leftInset;
  const to = from + width;
  barBL.copy(centre).addScaledVector(rightAxis, from);
  barBR.copy(centre).addScaledVector(rightAxis, to);
  barTL.copy(barBL).addScaledVector(upAxisV, height);
  barTR.copy(barBR).addScaledVector(upAxisV, height);
  writeQuad(arr, quad, barBL, barBR, barTL, barTR);
}

export interface SpriteBatchOptions {
  /**
   * Draw only the queue HUD (bars, pointer, floor ring), not the bodies. Used when
   * `?art=rig` owns the bodies: the indicator still has to be one batch, not a mesh
   * per customer, so the same geometry carries the overlays over the rigs.
   */
  overlaysOnly?: boolean;
}

export class SpriteBatch {
  public readonly group: THREE.Group;
  public readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  public readonly shadowMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  public readonly material: THREE.MeshBasicMaterial;
  public readonly shadowMaterial: THREE.MeshBasicMaterial;
  public readonly atlas: SpriteAtlas;
  public readonly overlaysOnly: boolean;

  private readonly capacity: number;
  private readonly slots: BatchSlot[] = [];
  private readonly indexGeometry: THREE.BufferGeometry;
  /** Body quads, then three bar quads and a pointer per customer, then the ring. */
  private readonly bodyQuads: number;
  private readonly barQuadBase: number;
  private readonly barQuadsPerCustomer = 3;
  private readonly pointerQuadBase: number;
  private readonly ringQuadBase: number;
  private readonly quadTotal: number;
  /**
   * Quad offsets for the overlay geometry, public so tests and probes read the layout
   * instead of repeating the arithmetic. Bar quads run frame, track, fill.
   */
  public readonly layout: {
    bodyQuads: number;
    barQuadBase: number;
    barQuadsPerCustomer: number;
    pointerQuadBase: number;
    ringQuadBase: number;
    quadTotal: number;
  };

  constructor(capacity = 16, options: SpriteBatchOptions = {}) {
    this.capacity = Math.max(1, Math.floor(capacity));
    this.overlaysOnly = options.overlaysOnly ?? false;
    this.atlas = new SpriteAtlas();
    this.group = new THREE.Group();
    this.group.name = 'customer-sprites';

    this.bodyQuads = this.capacity;
    this.barQuadBase = this.bodyQuads;
    this.pointerQuadBase = this.bodyQuads * (1 + this.barQuadsPerCustomer);
    this.ringQuadBase = this.bodyQuads * (2 + this.barQuadsPerCustomer);
    this.quadTotal = this.ringQuadBase + RING_SEGMENTS;
    this.layout = {
      bodyQuads: this.bodyQuads,
      barQuadBase: this.barQuadBase,
      barQuadsPerCustomer: this.barQuadsPerCustomer,
      pointerQuadBase: this.pointerQuadBase,
      ringQuadBase: this.ringQuadBase,
      quadTotal: this.quadTotal,
    };

    const quads = this.quadTotal;
    const positions = new Float32Array(quads * 4 * 3);
    const uvs = new Float32Array(quads * 4 * 2);
    const colors = new Float32Array(quads * 4 * 3);
    const indices = new Uint16Array(quads * 6);
    for (let i = 0; i < quads; i++) {
      const v = i * 4;
      const o = i * 6;
      indices[o] = v;
      indices[o + 1] = v + 1;
      indices[o + 2] = v + 2;
      indices[o + 3] = v + 2;
      indices[o + 4] = v + 1;
      indices[o + 5] = v + 3;
      // Bodies use their atlas cell; overlays sample the flat white cell. Both are
      // UVs on the same grid, so no second texture and no second material.
      for (let k = 0; k < 4; k++) {
        const c = (v + k) * 3;
        colors[c] = 1;
        colors[c + 1] = 1;
        colors[c + 2] = 1;
      }
    }
    const solidU = (this.atlas.solid.column + 0.5) / ATLAS_COLUMNS;
    const solidV = 1 - (this.atlas.solid.row + 0.5) / ATLAS_ROWS;
    for (let i = this.barQuadBase; i < quads; i++) {
      for (let k = 0; k < 4; k++) {
        const q = (i * 4 + k) * 2;
        uvs[q] = solidU;
        uvs[q + 1] = solidV;
      }
    }

    this.indexGeometry = new THREE.BufferGeometry();
    this.indexGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
    this.indexGeometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2).setUsage(THREE.DynamicDrawUsage));
    this.indexGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage));
    this.indexGeometry.setIndex(new THREE.BufferAttribute(indices, 1));
    this.indexGeometry.setDrawRange(0, quads * 6);

    this.material = new THREE.MeshBasicMaterial({
      map: this.atlas.texture,
      // White bodies, ochre/brick bars: the bar colour is per-vertex, so the whole
      // crowd (bodies and fuses) is still one draw and one texture.
      vertexColors: true,
      alphaTest: 0.5,
      transparent: false,
      depthWrite: true,
      depthTest: true,
      side: THREE.DoubleSide,
      // The SVG palette is the approved look; ACES would desaturate it against
      // the lit room it is standing in.
      toneMapped: false,
    });

    this.mesh = new THREE.Mesh(this.indexGeometry, this.material);
    this.mesh.name = 'customer-sprite-batch';
    // Vertex positions move every frame; three would cull against stale bounds.
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.group.add(this.mesh);

    const shadowPositions = new Float32Array(quads * 4 * 3);
    const shadowUvs = new Float32Array(quads * 4 * 2);
    for (let i = 0; i < quads; i++) {
      const v = i * 4;
      const uv = v * 2;
      shadowUvs[uv] = 0;
      shadowUvs[uv + 1] = 1;
      shadowUvs[uv + 2] = 1;
      shadowUvs[uv + 3] = 1;
      shadowUvs[uv + 4] = 0;
      shadowUvs[uv + 5] = 0;
      shadowUvs[uv + 6] = 1;
      shadowUvs[uv + 7] = 0;
    }
    const shadowGeometry = new THREE.BufferGeometry();
    shadowGeometry.setAttribute('position', new THREE.BufferAttribute(shadowPositions, 3).setUsage(THREE.DynamicDrawUsage));
    shadowGeometry.setAttribute('uv', new THREE.BufferAttribute(shadowUvs, 2));
    shadowGeometry.setIndex(new THREE.BufferAttribute(indices.slice(), 1));
    shadowGeometry.setDrawRange(0, 0);

    this.shadowMaterial = new THREE.MeshBasicMaterial({
      map: shadowTexture(),
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    this.shadowMesh = new THREE.Mesh(shadowGeometry, this.shadowMaterial);
    this.shadowMesh.name = 'customer-sprite-shadows';
    this.shadowMesh.frustumCulled = false;
    this.shadowMesh.renderOrder = 1;
    // In overlay mode the rigs cast their own contact shadows; a second ellipse
    // under every customer would read as a double shadow.
    if (!this.overlaysOnly) this.group.add(this.shadowMesh);
  }

  /** Quads currently drawn. One per customer, including ones walking out. */
  public get quadCount(): number {
    return this.slots.length;
  }

  /** Bar, pointer and ring quads that share the same mesh and draw call. */
  public get overlayQuadCount(): number {
    return this.quadTotal - this.bodyQuads;
  }

  /** Indices in the single body draw: bodies + overlays + ring. */
  public get indexCount(): number {
    return this.quadTotal * 6;
  }

  /** One sprite mesh plus one shadow mesh — the crowd's whole draw cost. */
  public get meshCount(): number {
    return 2;
  }

  public preload(look: CharacterLook): void {
    this.atlas.preload(look);
  }

  /** Add, drop and re-cell from the live queue. Idempotent, allocation-free. */
  public sync(customers: readonly ArcadeCustomer[]): void {
    for (let i = this.slots.length - 1; i >= 0; i--) {
      const slot = this.slots[i];
      let live = false;
      for (let j = 0; j < customers.length; j++) {
        if (customers[j] === slot.customer) {
          live = true;
          break;
        }
      }
      if (!live) this.slots.splice(i, 1);
    }

    for (let c = 0; c < customers.length; c++) {
      if (this.slots.length >= this.capacity) break;
      const customer = customers[c];
      let present = false;
      for (let i = 0; i < this.slots.length; i++) {
        if (this.slots[i].customer === customer) {
          present = true;
          break;
        }
      }
      if (present) continue;
      // Overlay mode has no bodies to paint, and rasterising 31 cells of SVG it
      // will never sample is wasted startup time.
      const cell = this.overlaysOnly
        ? this.atlas.solid
        : this.atlas.register(lookKey(customer.look), customer.look);
      this.slots.push({ customer, cell });
    }
  }

  /**
   * Place every quad for this camera.
   *
   * The quad's height is the rig height in world metres, and its bottom edge sits
   * `feetPad` below the customer's feet so the SVG's foot line (y = 124 of 128)
   * lands exactly on the floor. A billboard of world height H seen by a
   * perspective camera projects to the same pixels as a 3D figure of height H, so
   * distance scaling is the projection's, not an approximation.
   */
  public update(camera: THREE.Camera, time = 0): void {
    const count = this.slots.length;

    camera.updateMatrixWorld();
    camera.matrixWorld.extractBasis(right, up, back);

    const geometry = this.mesh.geometry;
    const position = geometry.getAttribute('position') as THREE.BufferAttribute;
    const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
    const color = geometry.getAttribute('color') as THREE.BufferAttribute;
    const positions = position.array as Float32Array;
    const uvs = uv.array as Float32Array;
    const colors = color.array as Float32Array;

    const shadowPosition = this.shadowMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const shadowPositions = shadowPosition.array as Float32Array;

    // Everything below is written into arrays that already exist: no Vector3, no
    // object and no closure per customer per frame.
    let serving: ArcadeCustomer | null = null;
    let nextCustomer: ArcadeCustomer | null = null;

    // Who is closest to walking out? One pass, no allocation, before anything is
    // drawn: the UI only needs one name for "this is the one about to leave".
    let urgentSlot = -1;
    let urgentRatio = 0.45;
    for (let i = 0; i < count; i++) {
      const c = this.slots[i].customer;
      if (c.state !== 'queued' || c.patienceMax <= 0) continue;
      const ratio = c.patienceRatio;
      if (ratio < urgentRatio) {
        urgentRatio = ratio;
        urgentSlot = i;
      }
    }

    for (let i = 0; i < count; i++) {
      const { customer, cell } = this.slots[i];
      const height = SPRITE_WORLD_HEIGHT * customer.look.height;
      const halfWidth = height * (ATLAS_CELL_W / ATLAS_CELL_H) * 0.5;
      const feetPad = height * ((ART_BOX_H - ART_FEET_Y) / ART_BOX_H);

      if (customer.state === 'serving' && customer.slotIndex === 0) serving = customer;
      if (customer.state !== 'leaving' && customer.slotIndex === 1) nextCustomer = customer;

      // Walk-out telegraph: over the last 1.2 s the flat cut-out turns its
      // shoulder (foreshortens) and taps a foot (lifts a few centimetres), so a
      // player watching the queue sees the decision before the sim takes them.
      const fuse = customer.walkOutSoon ? customer.walkOutProgress : 0;
      const turn = 1 - 0.55 * fuse;
      const tap = fuse > 0 ? Math.abs(Math.sin(time * 13)) * 0.04 * fuse : 0;

      // Walk sway: the rig body leans in the view plane, feet stay planted.
      const lean = customer.rig.body.rotation.z;
      const cos = Math.cos(lean);
      const sin = Math.sin(lean);
      upAxis.set(
        up.x * cos + right.x * sin,
        up.y * cos + right.y * sin,
        up.z * cos + right.z * sin,
      );

      const at = customer.mesh.position;
      if (!this.overlaysOnly) {
        bottom.copy(at).addScaledVector(upAxis, -feetPad + tap);
        const w = halfWidth * turn;
        bl.copy(bottom).addScaledVector(right, -w);
        br.copy(bottom).addScaledVector(right, w);
        tl.copy(bl).addScaledVector(upAxis, height);
        tr.copy(br).addScaledVector(upAxis, height);
        writeQuad(positions, i, bl, br, tl, tr);

        const u0 = cell.column / ATLAS_COLUMNS;
        const u1 = (cell.column + 1) / ATLAS_COLUMNS;
        const v0 = 1 - (cell.row + 1) / ATLAS_ROWS;
        const v1 = 1 - cell.row / ATLAS_ROWS;
        const flipped = Math.abs(customer.mesh.rotation.y) > Math.PI / 2;
        const q = i * 8;
        uvs[q] = flipped ? u1 : u0;
        uvs[q + 1] = v0;
        uvs[q + 2] = flipped ? u0 : u1;
        uvs[q + 3] = v0;
        uvs[q + 4] = flipped ? u1 : u0;
        uvs[q + 5] = v1;
        uvs[q + 6] = flipped ? u0 : u1;
        uvs[q + 7] = v1;
      } else {
        // Rigs own the bodies here; collapse the body quad but keep the overlays.
        hideQuad(positions, i);
      }

      // Patience: a bar just above the hair. Frame, track and fill are three quads in
      // this same geometry, white atlas cell, colour per vertex — no second draw, no
      // DOM, and it cannot fall out of sync with the sim's fuse.
      const frame = i * this.barQuadsPerCustomer + this.barQuadBase;
      const track = frame + 1;
      const fill = frame + 2;
      if (customer.patienceMax > 0 && customer.state !== 'leaving') {
        const ratio = customer.patienceRatio;
        const barW = height * 0.42;
        const trackH = height * 0.052;
        const pad = trackH * 0.3;
        // A hand's width above the hair, so it never reads as a hairline.
        bottom.copy(at).addScaledVector(upAxis, height + 0.185);

        // Cream frame, drawn a hair behind the track and proud of it on every side.
        // Against a light floor the dark track draws the line; against a dark shelf
        // the frame does. One of the two always has contrast.
        barBase.copy(bottom).addScaledVector(upAxis, -pad).addScaledVector(back, -0.03);
        writeBar(positions, frame, barBase, upAxis, right, barW + pad * 2, 0, barW + pad * 2, trackH + pad * 2);
        let fr = BAR_FRAME[0];
        let fg = BAR_FRAME[1];
        let fb = BAR_FRAME[2];
        if (i === urgentSlot) {
          // The queued customer closest to walking out breathes: the frame swings
          // from cream to the lost-sale brick and back, about once a second. One cue,
          // on the bar they are already watching — the pointer still means "next".
          const k = (0.5 - 0.5 * Math.cos(time * 6.6)) * 0.85;
          fr += (WARNING_BRICK[0] - fr) * k;
          fg += (WARNING_BRICK[1] - fg) * k;
          fb += (WARNING_BRICK[2] - fb) * k;
        }
        setQuadColor(colors, frame, fr, fg, fb);

        writeBar(positions, track, bottom, upAxis, right, barW, 0, barW, trackH);
        setQuadColor(colors, track, BAR_TRACK[0], BAR_TRACK[1], BAR_TRACK[2]);

        const inset = trackH * 0.16;
        const inner = barW - inset * 2;
        const filled = inner * Math.max(0.012, ratio);
        // Nudge the fill toward the camera: both quads are coplanar, and at 60 px
        // a z-fight resolves as a dark bar with no colour on it.
        barBase.copy(bottom).addScaledVector(back, 0.02);
        writeBar(
          positions,
          fill,
          barBase,
          upAxis,
          right,
          barW,
          inset,
          filled,
          trackH - inset * 2,
        );
        // Calm ochre until the last 30%, then a ramp to brick. Brick is the same
        // red the store already uses for a lost sale, so the meaning is learned.
        const heat = ratio < 0.3 ? Math.min(1, (0.3 - ratio) / 0.3) : 0;
        setQuadColor(
          colors,
          fill,
          CALM_OCHRE[0] + (WARNING_BRICK[0] - CALM_OCHRE[0]) * heat,
          CALM_OCHRE[1] + (WARNING_BRICK[1] - CALM_OCHRE[1]) * heat,
          CALM_OCHRE[2] + (WARNING_BRICK[2] - CALM_OCHRE[2]) * heat,
        );
      } else {
        hideQuad(positions, frame);
        hideQuad(positions, track);
        hideQuad(positions, fill);
      }

      // Contact shadow: the same 0.48 m disc the rig used, softened by the walk bob.
      // Skipped in overlay mode — the rigs already drop their own.
      if (!this.overlaysOnly) {
        const bob = customer.rig.body.position.y;
        const radius = 0.48 * Math.max(0.7, 1 - bob * 0.25);
        const s = i * 12;
        const x = at.x;
        const z = at.z;
        const y = 0.006;
        shadowPositions[s] = x - radius;
        shadowPositions[s + 1] = y;
        shadowPositions[s + 2] = z - radius;
        shadowPositions[s + 3] = x + radius;
        shadowPositions[s + 4] = y;
        shadowPositions[s + 5] = z - radius;
        shadowPositions[s + 6] = x - radius;
        shadowPositions[s + 7] = y;
        shadowPositions[s + 8] = z + radius;
        shadowPositions[s + 9] = x + radius;
        shadowPositions[s + 10] = y;
        shadowPositions[s + 11] = z + radius;
      }
    }

    for (let i = count; i < this.capacity; i++) {
      hideQuad(positions, i);
      const bar = i * this.barQuadsPerCustomer + this.barQuadBase;
      hideQuad(positions, bar);
      hideQuad(positions, bar + 1);
      hideQuad(positions, bar + 2);
      hideQuad(positions, i + this.pointerQuadBase);
    }

    // "You are next": one ochre pointer bobbing over the first customer behind the
    // counter. The queue is ordered in depth, but at 390 px the order alone is not
    // enough — this names the person the clerk will take.
    for (let i = 0; i < count; i++) {
      const quad = i + this.pointerQuadBase;
      const customer = this.slots[i].customer;
      if (customer !== nextCustomer) {
        hideQuad(positions, quad);
        continue;
      }
      const height = SPRITE_WORLD_HEIGHT * customer.look.height;
      const bob = Math.sin(time * 3.4) * height * 0.006;
      const at = customer.mesh.position;
      bottom
        .copy(at)
        .addScaledVector(upAxis, height + 0.185 + height * 0.09 + bob)
        .addScaledVector(back, 0.02);
      const half = height * 0.035;
      bl.copy(bottom).addScaledVector(right, -half);
      br.copy(bottom).addScaledVector(right, half);
      tl.copy(bottom).addScaledVector(upAxis, -height * 0.05);
      writeQuad(positions, quad, bl, br, tl, tl);
      setQuadColor(colors, quad, POINTER_OCHRE[0], POINTER_OCHRE[1], POINTER_OCHRE[2]);
    }

    // Serving ring: an ochre hoop on the floor under the person being served.
    // Twelve quads, drawn only while someone is actually at the counter.
    const ringY = 0.02;
    for (let k = 0; k < RING_SEGMENTS; k++) {
      const quad = this.ringQuadBase + k;
      if (!serving) {
        hideQuad(positions, quad);
        continue;
      }
      const step = (Math.PI * 2) / RING_SEGMENTS;
      const a0 = k * step;
      const a1 = a0 + step;
      const radius = 0.8;
      const thick = 0.085;
      const inner = radius - thick * 0.5;
      const outer = radius + thick * 0.5;
      const cx = serving.mesh.position.x;
      const cz = serving.mesh.position.z;
      bl.set(cx + Math.cos(a0) * inner, ringY, cz + Math.sin(a0) * inner);
      br.set(cx + Math.cos(a0) * outer, ringY, cz + Math.sin(a0) * outer);
      tl.set(cx + Math.cos(a1) * inner, ringY, cz + Math.sin(a1) * inner);
      tr.set(cx + Math.cos(a1) * outer, ringY, cz + Math.sin(a1) * outer);
      writeQuad(positions, quad, bl, br, tl, tr);
      setQuadColor(colors, quad, RING_OCHRE[0], RING_OCHRE[1], RING_OCHRE[2]);
    }

    position.needsUpdate = true;
    uv.needsUpdate = true;
    color.needsUpdate = true;
    shadowPosition.needsUpdate = true;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.shadowMesh.geometry.dispose();
    this.material.dispose();
    this.shadowMaterial.dispose();
    this.atlas.dispose();
  }
}
