import { QueuedCustomer, ShelfCategory } from '../../sim/progression';
import { StorySpeaker } from '../../sim/story';
import { StoryVisitorSpec } from './StoryTheatre';

export interface ZonePoint {
  id: string;
  gx: number;
  gy: number;
  radius: number;
  label: string;
  color: string;
  category?: ShelfCategory;
}

export const ROOM_ZONES: ReadonlyArray<ZonePoint> = [
  { id: 'counter',            gx: 0.35, gy: 0.36, radius: 0.14, label: 'COUNTER',      color: '#34d399' },
  { id: 'dock',               gx: 0.17, gy: 0.56, radius: 0.12, label: 'STOCK DOCK',   color: '#f59e0b' },
  { id: 'shelf_analgesic',    gx: 0.20, gy: 0.32, radius: 0.12, label: 'ANALGESICS',   color: '#10b981', category: 'analgesic' },
  { id: 'shelf_antimalarial', gx: 0.16, gy: 0.74, radius: 0.12, label: 'ANTIMALARIAL', color: '#ea580c', category: 'antimalarial' },
  { id: 'shelf_antibiotic',   gx: 0.26, gy: 0.18, radius: 0.12, label: 'ANTIBIOTICS',  color: '#3b82f6', category: 'antibiotic' },
  { id: 'shelf_cold_chain',   gx: 0.19, gy: 0.45, radius: 0.11, label: 'COLD-CHAIN',   color: '#06b6d4', category: 'cold_chain' },
  { id: 'generator',          gx: 0.96, gy: 0.53, radius: 0.15, label: 'GENERATOR',    color: '#f97316' },
];

export const ROOM_BOUNDS = {
  minGx: 0.12,
  maxGx: 0.96,
  minGy: 0.15,
  maxGy: 0.85,
};

// 4 exact interior terracotta floor corners on diorama_empty.jpg (1344x756)
const P00 = { u: 0.455, v: 0.470 };
const P10 = { u: 0.805, v: 0.670 };
const P01 = { u: 0.115, v: 0.708 };
const P11 = { u: 0.545, v: 0.945 };

export function roomToUV(gx: number, gy: number): { u: number; v: number } {
  const u =
    (1 - gx) * (1 - gy) * P00.u +
    gx * (1 - gy) * P10.u +
    (1 - gx) * gy * P01.u +
    gx * gy * P11.u;
  const v =
    (1 - gx) * (1 - gy) * P00.v +
    gx * (1 - gy) * P10.v +
    (1 - gx) * gy * P01.v +
    gx * gy * P11.v;
  return { u, v };
}

export function uvToRoom(u: number, v: number): { gx: number; gy: number } {
  let gx = 0.5;
  let gy = 0.5;
  for (let i = 0; i < 7; i++) {
    const cur = roomToUV(gx, gy);
    const fu = cur.u - u;
    const fv = cur.v - v;
    const du_dx = (1 - gy) * (P10.u - P00.u) + gy * (P11.u - P01.u);
    const du_dy = (1 - gx) * (P01.u - P00.u) + gx * (P11.u - P10.u);
    const dv_dx = (1 - gy) * (P10.v - P00.v) + gy * (P11.v - P01.v);
    const dv_dy = (1 - gx) * (P01.v - P00.v) + gx * (P11.v - P10.v);
    const det = du_dx * dv_dy - du_dy * dv_dx;
    if (Math.abs(det) < 1e-8) break;
    gx -= (fu * dv_dy - fv * du_dy) / det;
    gy -= (du_dx * fv - dv_dx * fu) / det;
  }
  return { gx, gy };
}

/** Solid floor obstacles: wooden counter, woven raffia basket, 3 waiting chairs, cutaway wall. */
export function isBlockedFloor(gx: number, gy: number): boolean {
  // 1. Solid dispensing counter
  if (gx > 0.39 && gx < 0.55 && gy > 0.14 && gy < 0.61) return true;
  // 2. Woven raffia basket sitting in front-left of counter
  if (Math.hypot(gx - 0.37, gy - 0.67) < 0.068) return true;
  // 3. Three colorful plastic waiting chairs (front-bottom right)
  if (gx > 0.70 && gy > 0.62) return true;
  // 4. Front-right wall (solid except open accordion doorway gy in [0.46, 0.60])
  if (gx > 0.89 && (gy < 0.45 || gy > 0.61)) return true;
  return false;
}

/** True if straight segment from A to B stays completely clear of all solid obstacles. */
function segmentClear(ax: number, ay: number, bx: number, by: number): boolean {
  const steps = Math.max(4, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.03));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (isBlockedFloor(ax + (bx - ax) * t, ay + (by - ay) * t)) return false;
  }
  return true;
}

// Obstacle-free navigation graph nodes covering behind-counter, left shelves, portal around basket, open floor & doorway
const NAV_NODES: ReadonlyArray<{ gx: number; gy: number }> = [
  { gx: 0.26, gy: 0.18 }, // 0: back-right shelf / antibiotic
  { gx: 0.20, gy: 0.32 }, // 1: analgesic shelf
  { gx: 0.35, gy: 0.36 }, // 2: behind counter center (Chris station)
  { gx: 0.19, gy: 0.46 }, // 3: cold-chain / water dispenser
  { gx: 0.17, gy: 0.58 }, // 4: stock dock
  { gx: 0.17, gy: 0.74 }, // 5: antimalarial short shelf
  { gx: 0.27, gy: 0.74 }, // 6: left clearance past raffia basket
  { gx: 0.48, gy: 0.76 }, // 7: front-left open terracotta floor (around counter end!)
  { gx: 0.61, gy: 0.63 }, // 8: open center floor
  { gx: 0.60, gy: 0.42 }, // 9: counter front
  { gx: 0.75, gy: 0.46 }, // 10: doorway inner aisle (clear of chairs!)
  { gx: 0.94, gy: 0.53 }, // 11: open accordion doorway threshold / generator access
];

const NAV_EDGES: ReadonlyArray<[number, number]> = [
  [0, 1], [0, 2],
  [1, 2], [1, 3],
  [2, 3],
  [3, 4],
  [4, 5], [4, 6],
  [5, 6],
  [6, 7],
  [7, 8],
  [8, 9], [8, 10],
  [9, 10],
  [10, 11],
];

/** Compute an obstacle-free multi-waypoint path using Dijkstra over NAV_NODES. */
export function computeRoomPath(
  sx: number,
  sy: number,
  tx: number,
  ty: number
): Array<{ gx: number; gy: number }> {
  // Clamp destination out of obstacles if player clicked right on the counter/basket/chairs
  let goalX = Math.max(ROOM_BOUNDS.minGx, Math.min(ROOM_BOUNDS.maxGx, tx));
  let goalY = Math.max(ROOM_BOUNDS.minGy, Math.min(ROOM_BOUNDS.maxGy, ty));
  if (isBlockedFloor(goalX, goalY)) {
    // Snap to closest valid nav node
    let best = NAV_NODES[2];
    let bestD = Infinity;
    for (const n of NAV_NODES) {
      const d = Math.hypot(n.gx - goalX, n.gy - goalY);
      if (d < bestD) {
        bestD = d;
        best = n;
      }
    }
    goalX = best.gx;
    goalY = best.gy;
  }

  if (segmentClear(sx, sy, goalX, goalY)) {
    return [{ gx: goalX, gy: goalY }];
  }

  const N = NAV_NODES.length;
  const START = N;
  const GOAL = N + 1;
  const pts = [...NAV_NODES, { gx: sx, gy: sy }, { gx: goalX, gy: goalY }];
  const adj: Array<Array<{ to: number; w: number }>> = Array.from({ length: N + 2 }, () => []);

  const link = (a: number, b: number) => {
    const w = Math.hypot(pts[a].gx - pts[b].gx, pts[a].gy - pts[b].gy);
    adj[a].push({ to: b, w });
    adj[b].push({ to: a, w });
  };

  for (const [a, b] of NAV_EDGES) link(a, b);

  // Connect START and GOAL to all visible nav nodes (or closest fallback)
  for (const idx of [START, GOAL]) {
    let connected = 0;
    let closest = 0;
    let closestD = Infinity;
    for (let i = 0; i < N; i++) {
      const d = Math.hypot(pts[idx].gx - pts[i].gx, pts[idx].gy - pts[i].gy);
      if (d < closestD) {
        closestD = d;
        closest = i;
      }
      if (segmentClear(pts[idx].gx, pts[idx].gy, pts[i].gx, pts[i].gy)) {
        link(idx, i);
        connected++;
      }
    }
    if (connected === 0) link(idx, closest);
  }

  // Dijkstra shortest path
  const dist = new Array(N + 2).fill(Infinity);
  const prev = new Array(N + 2).fill(-1);
  const used = new Array(N + 2).fill(false);
  dist[START] = 0;

  for (let iter = 0; iter < N + 2; iter++) {
    let u = -1;
    let best = Infinity;
    for (let i = 0; i < N + 2; i++) {
      if (!used[i] && dist[i] < best) {
        best = dist[i];
        u = i;
      }
    }
    if (u === -1 || u === GOAL) break;
    used[u] = true;
    for (const e of adj[u]) {
      if (dist[u] + e.w < dist[e.to]) {
        dist[e.to] = dist[u] + e.w;
        prev[e.to] = u;
      }
    }
  }

  const out: Array<{ gx: number; gy: number }> = [];
  let cur = GOAL;
  while (cur !== -1 && cur !== START) {
    out.push({ gx: pts[cur].gx, gy: pts[cur].gy });
    cur = prev[cur];
  }
  out.reverse();
  return out.length ? out : [{ gx: goalX, gy: goalY }];
}

function isBehindCounter(gx: number, gy: number): boolean {
  return gx < 0.45 && gy < 0.64;
}

export interface SpriteActor {
  gx: number;
  gy: number;
  vx: number;
  vy: number;
  facing: 'front_r' | 'front_l' | 'back_r' | 'back_l';
  walkPhase: number;
  speed: number;
}

type CustomerSpriteKind = 'man' | 'man2' | 'woman';

interface CustomerActor extends SpriteActor {
  id: string;
  name: string;
  kind: CustomerSpriteKind;
  category: ShelfCategory;
  patienceRatio: number;
  leaving: boolean;
  hasBag: boolean;
  waypoints: Array<{ gx: number; gy: number }>;
  reactionText?: string;
  reactionTimer: number;
}

interface DanfoVehicle {
  t: number;
  dir: 1 | -1;
  speed: number;
  laneOffset: number;
}

interface DustMote {
  u: number;
  v: number;
  baseV: number;
  phase: number;
  size: number;
}

interface BurstParticle {
  u: number;
  v: number;
  vu: number;
  vv: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface SmokePuff {
  phase: number;
}

interface RainDrop {
  u: number;
  v: number;
  len: number;
  speed: number;
}

interface CounterSlideFx {
  life: number;
  maxLife: number;
  color: string;
}

export interface StageViewportInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface StageDrawRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Pure framing solver that positions the 16:9 Lagos pharmacy diorama inside the
 * unobstructed viewport window left open by HUD bars / mobile decks / side panels.
 * - Desktop: full-bleed cover across the whole canvas.
 * - Mobile Portrait (narrow, tall): frames the diorama cleanly inside the open upper
 *   stage window so >=75% of the room width stays visible (never cropped to a 26% slit).
 * - Mobile Landscape (short, wide): frames the diorama squarely inside the unobstructed
 *   left-center stage window beside any open right-thumb side panel.
 */
export function computeStageDrawRect(
  cw: number,
  ch: number,
  aspect: number,
  zoom: number,
  panU: number,
  panV: number,
  insets?: StageViewportInsets
): StageDrawRect {
  const safeLeft = Math.max(0, insets?.left ?? 0);
  const safeTop = Math.max(0, insets?.top ?? 0);
  const safeRight = Math.max(0, insets?.right ?? 0);
  const safeBottom = Math.max(0, insets?.bottom ?? 0);

  const availW = Math.max(160, cw - safeLeft - safeRight);
  const availH = Math.max(140, ch - safeTop - safeBottom);
  const isPortrait = cw <= 640 && ch > cw;
  const isShortLandscape = ch <= 500 && cw > ch;

  let baseW = availW;
  let baseH = availW / aspect;

  if (isPortrait) {
    // Fit the portrait stage window while guaranteeing at least ~78% of full room width stays visible!
    if (baseH < availH) {
      const coverW = availH * aspect;
      const maxPortraitW = availW * 1.28;
      if (coverW <= maxPortraitW) {
        baseH = availH;
        baseW = coverW;
      } else {
        baseW = maxPortraitW;
        baseH = baseW / aspect;
      }
    }
  } else if (isShortLandscape) {
    // Cover the unobstructed landscape stage window so shelves, counter, Chris, Sade, and door all stay framed
    if (baseH < availH) {
      baseH = availH;
      baseW = availH * aspect;
    }
  } else {
    // Desktop full-bleed cover
    if (baseH < availH) {
      baseH = availH;
      baseW = availH * aspect;
    }
  }

  const drawW = baseW * zoom;
  const drawH = baseH * zoom;
  const targetX = safeLeft + availW * 0.5 - panU * drawW;
  const targetY = safeTop + availH * 0.5 - panV * drawH;

  let x: number;
  if (drawW >= availW) {
    const minX = safeLeft + availW - drawW;
    const maxX = safeLeft;
    x = Math.min(maxX, Math.max(minX, targetX));
  } else {
    x = safeLeft + (availW - drawW) * 0.5;
  }

  let y: number;
  if (drawH >= availH) {
    const minY = safeTop + availH - drawH;
    const maxY = safeTop;
    y = Math.min(maxY, Math.max(minY, targetY));
  } else {
    y = safeTop + (availH - drawH) * 0.5;
  }

  return { x, y, w: drawW, h: drawH };
}

export interface StageUpdateOpts {
  dayProgress: number;
  rainy: boolean;
  nepaOut: boolean;
  generatorOn: boolean;
  rushActive: boolean;
  activeZoneId: string | null;
  hoveredZoneId: string | null;
  moveGoal: { gx: number; gy: number } | null;
  playerCarriedCount: number;
  playerSprinting: boolean;
  camZoomMode: 'diorama' | 'closeup';
  /** Unobstructed stage margins so mobile portrait decks and landscape side panels never cover the shop. */
  viewportInsets?: StageViewportInsets;
  /** True during Morning Prep before lifting Auntie Joke's iron shutter. */
  shutterClosed?: boolean;
  /** True once GreenCross opens across Bode Thomas on Day 4. */
  rivalOpen?: boolean;
  /** Live fill ratios (0..1) per shelf bay for subtle diegetic shop-floor cues. */
  shelfRatios?: Partial<Record<ShelfCategory, number>>;
  /** Current cold-chain fridge temperature for diegetic warning badge. */
  fridgeTemp?: number;
  /** Cast character physically standing in the shop during a Story Theatre scene. */
  storyVisitor?: StoryVisitorSpec | null;
  /** Active speaker in Story Theatre (used to spotlight Sade behind counter). */
  storySpeaker?: StorySpeaker | null;
}

const IMAGE_PATHS = {
  diorama: './art/diorama_empty.jpg',
  layerCounter: './art/layer_counter.png',
  layerFrontWall: './art/layer_front_wall.png',
  chrisIdle: './art/sprites/chris_idle.png',
  chrisFront: './art/sprites/chris_front.png',
  chrisBack: './art/sprites/chris_back.png',
  sadeFrontR: './art/sprites/sade_front_r.png',
  sadeFrontL: './art/sprites/sade_front_l.png',
  manIdle: './art/sprites/cust_man_idle.png',
  manFront: './art/sprites/cust_man_front.png',
  manBack: './art/sprites/cust_man_back.png',
  man2Idle: './art/sprites/cust_man2_idle.png',
  womanIdle: './art/sprites/cust_woman_idle.png',
  womanFront: './art/sprites/cust_woman_front.png',
  womanBack: './art/sprites/cust_woman_back.png',
  danfoUL: './art/sprites/danfo_ul.png',
  danfoLR: './art/sprites/danfo_lr.png',
  ceilingFan: './art/sprites/ceiling_fan.png',
  medCrate: './art/sprites/med_crate.png',
} as const;

type AssetKey = keyof typeof IMAGE_PATHS;

const CAT_BADGE: Record<ShelfCategory, { color: string; short: string }> = {
  analgesic:    { color: '#10b981', short: 'PAIN' },
  antimalarial: { color: '#ea580c', short: 'MALARIA' },
  antibiotic:   { color: '#3b82f6', short: 'RX' },
  cold_chain:   { color: '#06b6d4', short: 'COLD' },
};

// Wide-spaced curved queue slots completely clear of the 3 plastic waiting chairs (gy < 0.56!)
const QUEUE_SLOTS: ReadonlyArray<{ gx: number; gy: number }> = [
  { gx: 0.58, gy: 0.36 }, // Front customer at counter pass-through
  { gx: 0.67, gy: 0.43 }, // 2nd in line (wide clearance)
  { gx: 0.77, gy: 0.48 }, // 3rd in line (center open aisle)
  { gx: 0.87, gy: 0.52 }, // 4th just inside doorway
  { gx: 1.05, gy: 0.54 }, // 5th just outside doorway
];

const FEMALE_NAMES = new Set(['mama ngozi', 'nurse ify', 'bukola', 'iya basira']);
const MAN2_NAMES = new Set(['emeka', 'alabi']);

function spriteKindForCustomer(cust: QueuedCustomer): CustomerSpriteKind {
  const n = cust.name.trim().toLowerCase();
  if (FEMALE_NAMES.has(n)) return 'woman';
  if (MAN2_NAMES.has(n)) return 'man2';
  if (/\b(mama|aunty|iya|nurse|mrs|miss|sis)\b/.test(n)) return 'woman';
  return 'man';
}

export class IllustratedStage {
  public readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private imgs = new Map<AssetKey, HTMLImageElement>();

  // Player (Chris) & Co-worker (Sade — cleanly stationed at right cash register, zero overlap!)
  public readonly player: SpriteActor = {
    gx: 0.35,
    gy: 0.37,
    vx: 0,
    vy: 0,
    facing: 'front_r',
    walkPhase: 0,
    speed: 0,
  };
  private playerPath: Array<{ gx: number; gy: number }> = [];

  private sade: SpriteActor = {
    gx: 0.34,
    gy: 0.17,
    vx: 0,
    vy: 0,
    facing: 'front_r',
    walkPhase: 0,
    speed: 0,
  };
  private sadeCelebrate = 0;

  private customers = new Map<string, CustomerActor>();
  private leaving: CustomerActor[] = [];
  private servedIds = new Set<string>();

  private walkers: Array<{ t: number; dir: 1 | -1; kind: 'man' | 'woman'; speed: number }> = [
    { t: 0.22, dir: 1, kind: 'woman', speed: 0.045 },
    { t: 0.72, dir: -1, kind: 'man', speed: 0.045 },
  ];
  private danfos: DanfoVehicle[] = [
    { t: 0.75, dir: -1, speed: 0.095, laneOffset: -0.025 },
    { t: 0.15, dir: 1, speed: 0.095, laneOffset: 0.075 },
  ];
  private dust: DustMote[] = [];
  private bursts: BurstParticle[] = [];
  private counterSlides: CounterSlideFx[] = [];
  private genSmoke: SmokePuff[] = [{ phase: 0 }, { phase: 0.33 }, { phase: 0.66 }];
  private rain: RainDrop[] = [];

  private clock = 0;
  private fanAngle = 0;
  private shutterCloseAmt = 0;
  private zoomCurrent = 1.0;
  private panU = 0.5;
  private panV = 0.5;

  private drawRect = { x: 0, y: 0, w: 1344, h: 756 };

  constructor(host: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'sim3d-canvas';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.display = 'block';
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;

    this.resize();
    this.preloadAssets();
    this.initAtmosphere();
  }

  private preloadAssets(): void {
    (Object.keys(IMAGE_PATHS) as AssetKey[]).forEach((key) => {
      const img = new Image();
      img.decoding = 'async';
      img.src = IMAGE_PATHS[key];
      this.imgs.set(key, img);
    });
  }

  private initAtmosphere(): void {
    for (let i = 0; i < 50; i++) {
      const inDoor = i % 2 === 0;
      const u = inDoor
        ? 0.66 + (((i * 211) % 1000) / 1000) * 0.13
        : 0.43 + (((i * 317) % 1000) / 1000) * 0.17;
      const v = inDoor
        ? 0.46 + (((i * 613) % 1000) / 1000) * 0.30
        : 0.28 + (((i * 499) % 1000) / 1000) * 0.28;
      this.dust.push({
        u,
        v,
        baseV: v,
        phase: (i * 1.37) % (Math.PI * 2),
        size: 1.1 + (i % 3) * 0.6,
      });
    }
    for (let i = 0; i < 105; i++) {
      this.rain.push({
        u: ((i * 223) % 1000) / 1000,
        v: ((i * 571) % 1000) / 1000,
        len: 0.032 + (i % 4) * 0.01,
        speed: 0.95 + (i % 5) * 0.14,
      });
    }
  }

  public resize(): void {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    const w = Math.max(320, Math.round(vv?.width || this.canvas.parentElement?.clientWidth || window.innerWidth || 1280));
    const h = Math.max(240, Math.round(vv?.height || this.canvas.parentElement?.clientHeight || window.innerHeight || 720));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public spawnBurst(gx: number, gy: number, color = '#fbbf24', count = 12): void {
    const uv = roomToUV(gx, gy);
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
      const spd = 0.055 + Math.random() * 0.085;
      this.bursts.push({
        u: uv.u + (Math.random() - 0.5) * 0.015,
        v: uv.v - 0.12 + (Math.random() - 0.5) * 0.02,
        vu: Math.cos(ang) * spd * 0.65,
        vv: Math.sin(ang) * spd - 0.09,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.32,
        color,
        size: 2.6 + Math.random() * 2.4,
      });
    }
  }

  /** Animates a golden/emerald parcel & cash glint sliding across the counter pass-through. */
  public spawnCounterSlide(color = '#34d399'): void {
    this.counterSlides.push({ life: 0, maxLife: 0.55, color });
  }

  /** Mark a customer as served so they leave smiling with a parcel (unserved leave empty-handed!). */
  public markCustomerServed(customerId: string, byStaff = false): void {
    const alreadyMarked = this.servedIds.has(customerId);
    this.servedIds.add(customerId);
    if (alreadyMarked) return;
    const vis = this.customers.get(customerId);
    if (vis) {
      vis.hasBag = true;
      vis.reactionText = byStaff ? 'Thanks Sade!' : 'Thank you!';
      vis.reactionTimer = 1.6;
    }
    if (byStaff) {
      this.sadeCelebrate = 0.9;
      this.spawnBurst(this.sade.gx + 0.08, this.sade.gy + 0.08, '#34d399', 10);
    }
  }

  /** Clear queued and departing floor customers when closing/opening a shift. */
  public clearCustomers(): void {
    this.customers.clear();
    this.leaving = [];
    this.servedIds.clear();
  }

  /** Clear all dynamic customers cleanly on New Game / Reset. */
  public resetActors(): void {
    this.clearCustomers();
    this.playerPath = [];
    this.player.gx = 0.35;
    this.player.gy = 0.37;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.speed = 0;
    this.player.facing = 'front_r';
  }

  /** Set a waypoint-routed path for Chris around obstacles (counter, basket, chairs, walls). */
  public setPlayerDestination(gx: number, gy: number): { gx: number; gy: number } {
    const path = computeRoomPath(this.player.gx, this.player.gy, gx, gy);
    this.playerPath = path;
    return path[path.length - 1];
  }

  public clearPlayerPath(): void {
    this.playerPath = [];
  }

  public stepPlayerPath(dt: number, speed: number): boolean {
    if (this.playerPath.length === 0) {
      this.dampPlayerToIdle(dt);
      return true;
    }
    const next = this.playerPath[0];
    const dx = next.gx - this.player.gx;
    const dy = next.gy - this.player.gy;
    const dist = Math.hypot(dx, dy);
    if (dist <= 0.025) {
      this.player.gx = next.gx;
      this.player.gy = next.gy;
      this.playerPath.shift();
      if (this.playerPath.length === 0) {
        this.dampPlayerToIdle(dt);
        // Face front-right warmly whenever Chris arrives behind the counter
        if (isBehindCounter(this.player.gx, this.player.gy)) {
          this.player.facing = 'front_r';
        }
        return true;
      }
      return false;
    }

    const step = Math.min(dist, speed * dt);
    const prevUV = roomToUV(this.player.gx, this.player.gy);
    this.player.gx += (dx / dist) * step;
    this.player.gy += (dy / dist) * step;
    const nextUV = roomToUV(this.player.gx, this.player.gy);

    this.player.vx = (dx / dist) * speed;
    this.player.vy = (dy / dist) * speed;
    this.player.speed += (speed - this.player.speed) * Math.min(1, dt * 14);
    this.player.walkPhase += dt * (7.2 + speed * 5.2);
    this.updateFacingSmooth(this.player, nextUV.u - prevUV.u, nextUV.v - prevUV.v);
    return false;
  }

  public zoneAtClient(clientX: number, clientY: number): ZonePoint | null {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const u = (sx - this.drawRect.x) / Math.max(1, this.drawRect.w);
    const v = (sy - this.drawRect.y) / Math.max(1, this.drawRect.h);
    if (Math.hypot(u - 0.865, v - 0.72) < 0.075) {
      return ROOM_ZONES.find((z) => z.id === 'generator') ?? null;
    }
    const pt = this.clientToRoom(clientX, clientY);
    if (!pt) return null;
    let best: ZonePoint | null = null;
    let bestDist = Infinity;
    for (const z of ROOM_ZONES) {
      const d = Math.hypot(pt.gx - z.gx, pt.gy - z.gy);
      if (d <= z.radius * 1.15 && d < bestDist) {
        bestDist = d;
        best = z;
      }
    }
    return best;
  }

  public isFrontCustomerAtCounter(customerId: string): boolean {
    const c = this.customers.get(customerId);
    if (!c) return false;
    return c.gx <= 0.65 && c.waypoints.length === 0;
  }

  public clientToRoom(clientX: number, clientY: number): { gx: number; gy: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const u = (sx - this.drawRect.x) / Math.max(1, this.drawRect.w);
    const v = (sy - this.drawRect.y) / Math.max(1, this.drawRect.h);
    if (u < 0.05 || u > 0.98 || v < 0.25 || v > 0.98) return null;
    const pt = uvToRoom(u, v);
    return {
      gx: Math.max(ROOM_BOUNDS.minGx, Math.min(ROOM_BOUNDS.maxGx, pt.gx)),
      gy: Math.max(ROOM_BOUNDS.minGy, Math.min(ROOM_BOUNDS.maxGy, pt.gy)),
    };
  }

  public roomToScreen(gx: number, gy: number, heightOffset = 0.14): { x: number; y: number } {
    const uv = roomToUV(gx, gy);
    return {
      x: this.drawRect.x + uv.u * this.drawRect.w,
      y: this.drawRect.y + (uv.v - heightOffset) * this.drawRect.h,
    };
  }

  private dampPlayerToIdle(dt: number): void {
    this.player.vx *= 0.72;
    this.player.vy *= 0.72;
    this.player.speed *= Math.max(0, 1 - dt * 16);
    if (this.player.speed < 0.02) this.player.speed = 0;
    this.player.walkPhase += dt * 2.0;
  }

  /** Direct WASD locomotion with smooth obstacle collision on counter, basket, chairs, and walls. */
  public updatePlayerManual(
    dt: number,
    screenDirX: number,
    screenDirY: number,
    speed: number
  ): void {
    const mag = Math.hypot(screenDirX, screenDirY);
    if (mag > 0.01) {
      this.playerPath = [];
      const nx = screenDirX / mag;
      const ny = screenDirY / mag;
      const dgx = nx * 0.72 + ny * 0.68;
      const dgy = -nx * 0.68 + ny * 0.72;
      const n2 = Math.hypot(dgx, dgy) || 1;
      const vx = (dgx / n2) * speed;
      const vy = (dgy / n2) * speed;

      const nextGx = Math.max(ROOM_BOUNDS.minGx, Math.min(ROOM_BOUNDS.maxGx, this.player.gx + vx * dt));
      const nextGy = Math.max(ROOM_BOUNDS.minGy, Math.min(ROOM_BOUNDS.maxGy, this.player.gy + vy * dt));

      if (!isBlockedFloor(nextGx, nextGy)) {
        this.player.gx = nextGx;
        this.player.gy = nextGy;
      } else {
        if (!isBlockedFloor(nextGx, this.player.gy)) this.player.gx = nextGx;
        if (!isBlockedFloor(this.player.gx, nextGy)) this.player.gy = nextGy;
      }

      this.player.vx = vx;
      this.player.vy = vy;
      this.player.speed += (speed - this.player.speed) * Math.min(1, dt * 14);
      this.player.walkPhase += dt * (7.2 + speed * 5.2);
      this.updateFacingSmooth(this.player, nx, ny);
    } else {
      this.dampPlayerToIdle(dt);
    }
  }

  private updateFacingSmooth(actor: SpriteActor, screenDx: number, screenDy: number): void {
    // Hysteresis prevents erratic sprite flipping when walking nearly vertically
    if (Math.hypot(screenDx, screenDy) < 0.0005) return;
    if (screenDy < -0.002 && Math.abs(screenDy) > Math.abs(screenDx) * 0.35) {
      actor.facing = screenDx >= 0 ? 'back_r' : 'back_l';
    } else if (screenDy > 0.002 && Math.abs(screenDy) > Math.abs(screenDx) * 0.35) {
      actor.facing = screenDx >= 0 ? 'front_r' : 'front_l';
    } else {
      const isBack = actor.facing === 'back_l' || actor.facing === 'back_r';
      actor.facing = isBack ? (screenDx >= 0 ? 'back_r' : 'back_l') : (screenDx >= 0 ? 'front_r' : 'front_l');
    }
  }

  public syncQueue(queue: readonly QueuedCustomer[], dt: number): boolean {
    const activeIds = new Set(queue.map((c) => c.id));
    for (const [id, vis] of this.customers.entries()) {
      if (!activeIds.has(id)) {
        vis.leaving = true;
        // ONLY served customers carry a medicine parcel! Unserved / angry walk out empty-handed.
        const wasServed = this.servedIds.has(id);
        vis.hasBag = wasServed;
        if (!wasServed && !vis.reactionText) {
          vis.reactionText = 'No stock...';
          vis.reactionTimer = 1.4;
        }
        // Clean chair-free exit route well above the blue chair -> open doorway -> outside sidewalk!
        vis.waypoints = [
          { gx: 0.74, gy: 0.36 },
          { gx: 0.96, gy: 0.44 },
          { gx: 1.24, gy: 0.48 },
        ];
        this.leaving.push(vis);
        this.customers.delete(id);
        this.servedIds.delete(id);
      }
    }

    // Spawn & advance active queued customers strictly through the open doorway -> aisle -> wide slots!
    queue.forEach((cust, idx) => {
      let vis = this.customers.get(cust.id);
      const slot = QUEUE_SLOTS[Math.min(idx, QUEUE_SLOTS.length - 1)];
      if (!vis) {
        vis = {
          id: cust.id,
          name: cust.name,
          kind: spriteKindForCustomer(cust),
          category: cust.category,
          patienceRatio: 1,
          leaving: false,
          hasBag: false,
          gx: 1.20,
          gy: 0.48,
          vx: 0,
          vy: 0,
          facing: 'back_l',
          walkPhase: 0,
          speed: 0,
          waypoints: [
            { gx: 0.96, gy: 0.44 }, // Open doorway center (clear above blue chair!)
            { gx: 0.74, gy: 0.36 }, // Clear upper interior aisle
            { gx: slot.gx, gy: slot.gy },
          ],
          reactionTimer: 0,
        };
        this.customers.set(cust.id, vis);
      } else {
        // Keep final waypoint synced to current queue slot
        if (vis.waypoints.length === 0) {
          if (Math.hypot(vis.gx - slot.gx, vis.gy - slot.gy) > 0.025) {
            vis.waypoints = [{ gx: slot.gx, gy: slot.gy }];
          }
        } else {
          vis.waypoints[vis.waypoints.length - 1] = { gx: slot.gx, gy: slot.gy };
        }
      }

      vis.category = cust.category;
      vis.patienceRatio = Math.max(0, Math.min(1, cust.patience / Math.max(1, cust.patienceMax)));
      this.stepNpcWaypoints(vis, dt, 0.36, true);
    });

    // Advance departing customers cleanly out the doorway
    for (let i = this.leaving.length - 1; i >= 0; i--) {
      const lv = this.leaving[i];
      if (lv.reactionTimer > 0) lv.reactionTimer = Math.max(0, lv.reactionTimer - dt);
      const done = this.stepNpcWaypoints(lv, dt, 0.38, false);
      if (done) this.leaving.splice(i, 1);
    }

    let someoneAtDoor = false;
    for (const c of this.customers.values()) {
      if (c.gx > 0.85) someoneAtDoor = true;
    }
    return someoneAtDoor;
  }

  private stepNpcWaypoints(
    npc: CustomerActor,
    dt: number,
    walkSpeed: number,
    faceCounterOnStop: boolean
  ): boolean {
    if (npc.waypoints.length === 0) {
      npc.speed *= Math.max(0, 1 - dt * 14);
      if (npc.speed < 0.02) npc.speed = 0;
      npc.walkPhase += dt * 1.8;
      if (faceCounterOnStop) npc.facing = 'back_l';
      return true;
    }
    const wp = npc.waypoints[0];
    const dx = wp.gx - npc.gx;
    const dy = wp.gy - npc.gy;
    const dist = Math.hypot(dx, dy);
    if (dist <= 0.02) {
      npc.gx = wp.gx;
      npc.gy = wp.gy;
      npc.waypoints.shift();
      return npc.waypoints.length === 0;
    }
    const step = Math.min(dist, walkSpeed * dt);
    const a = roomToUV(npc.gx, npc.gy);
    npc.gx += (dx / dist) * step;
    npc.gy += (dy / dist) * step;
    const b = roomToUV(npc.gx, npc.gy);
    npc.speed += (walkSpeed - npc.speed) * Math.min(1, dt * 12);
    npc.walkPhase += dt * 7.8;
    this.updateFacingSmooth(npc, b.u - a.u, b.v - a.v);
    return false;
  }

  public updateAndRender(dt: number, opts: StageUpdateOpts): void {
    this.clock += dt;

    this.sade.walkPhase += dt * 1.9;
    this.sade.gy = 0.17 + Math.sin(this.clock * 0.65) * 0.015;
    if (this.sadeCelebrate > 0) this.sadeCelebrate = Math.max(0, this.sadeCelebrate - dt);

    const blackout = opts.nepaOut && !opts.generatorOn;
    this.fanAngle += dt * (blackout ? 0.35 : 5.4);

    const trafficMult = opts.rushActive ? 1.55 : 1.0;
    for (const d of this.danfos) {
      d.t += d.dir * d.speed * trafficMult * dt;
      if (d.dir === -1 && d.t < -0.35) d.t = 1.35;
      if (d.dir === 1 && d.t > 1.35) d.t = -0.35;
    }
    for (const w of this.walkers) {
      w.t += w.dir * w.speed * trafficMult * dt;
      if (w.dir === 1 && w.t > 1.15) w.t = -0.15;
      if (w.dir === -1 && w.t < -0.15) w.t = 1.15;
    }
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const p = this.bursts[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.bursts.splice(i, 1);
      } else {
        p.u += p.vu * dt;
        p.v += p.vv * dt;
        p.vv += 0.24 * dt;
      }
    }
    for (let i = this.counterSlides.length - 1; i >= 0; i--) {
      const fx = this.counterSlides[i];
      fx.life += dt;
      if (fx.life >= fx.maxLife) this.counterSlides.splice(i, 1);
    }
    const targetShutter = opts.shutterClosed ? 1 : 0;
    this.shutterCloseAmt += (targetShutter - this.shutterCloseAmt) * Math.min(1, dt * 7);
    for (const m of this.dust) {
      m.v = m.baseV + Math.sin(this.clock * 0.9 + m.phase) * 0.012;
    }
    if (opts.rainy) {
      for (const r of this.rain) {
        r.v += r.speed * dt;
        r.u -= r.speed * dt * 0.26;
        if (r.v > 1.05) {
          r.v -= 1.12;
          r.u = (r.u + 1.3) % 1.0;
        }
      }
    }
    for (const s of this.genSmoke) {
      s.phase = (s.phase + dt * 0.75) % 1;
    }

    const cwNow = this.canvas.clientWidth || window.innerWidth || 1280;
    const chNow = this.canvas.clientHeight || window.innerHeight || 720;
    const isPortraitNow = cwNow <= 640 && chNow > cwNow;
    const targetZoom = opts.camZoomMode === 'closeup' ? 1.32 : 1.0;
    const pUV = roomToUV(this.player.gx, this.player.gy);
    const targetPanU =
      opts.camZoomMode === 'closeup'
        ? Math.max(0.28, Math.min(0.72, pUV.u))
        : isPortraitNow
          ? Math.max(0.40, Math.min(0.62, 0.50 + (pUV.u - 0.50) * 0.45))
          : 0.5;
    const targetPanV =
      opts.camZoomMode === 'closeup'
        ? Math.max(0.32, Math.min(0.72, pUV.v - 0.06))
        : 0.52;
    this.zoomCurrent += (targetZoom - this.zoomCurrent) * Math.min(1, dt * 5);
    this.panU += (targetPanU - this.panU) * Math.min(1, dt * 5);
    this.panV += (targetPanV - this.panV) * Math.min(1, dt * 5);

    this.render(opts, blackout);
  }

  private render(opts: StageUpdateOpts, blackout: boolean): void {
    const ctx = this.ctx;
    const cw = this.canvas.clientWidth || window.innerWidth || 1280;
    const ch = this.canvas.clientHeight || window.innerHeight || 720;

    ctx.clearRect(0, 0, cw, ch);
    ctx.fillStyle = '#1b140f';
    ctx.fillRect(0, 0, cw, ch);

    const bg = this.imgs.get('diorama');
    if (!bg || !bg.complete || bg.naturalWidth === 0) return;

    const aspect = bg.naturalWidth / bg.naturalHeight;
    const rect = computeStageDrawRect(
      cw,
      ch,
      aspect,
      this.zoomCurrent,
      this.panU,
      this.panV,
      opts.viewportInsets
    );
    const clampedX = rect.x;
    const clampedY = rect.y;
    const drawW = rect.w;
    const drawH = rect.h;
    this.drawRect = rect;

    // === LAYER 0: Studio-Illustrated Empty Pharmacy Diorama ===
    ctx.drawImage(bg, clampedX, clampedY, drawW, drawH);

    // === LAYER 1: Exterior Street Pedestrians & Yellow Lagos Danfo Minibuses (clipped behind roof) ===
    this.drawStreetLife(ctx, clampedX, clampedY, drawW, drawH, opts.dayProgress, blackout, Boolean(opts.rivalOpen));

    // === LAYER 2: Animated Spinning Bronze Ceiling Fan ===
    this.drawCeilingFan(ctx, clampedX, clampedY, drawW, drawH);

    // === LAYER 3: Subtle Floor Zone Halos, Hover Tooltips, Diegetic Stock Cues & Path Preview Dots ===
    this.drawFloorCues(
      ctx,
      clampedX,
      clampedY,
      drawW,
      drawH,
      opts.activeZoneId,
      opts.hoveredZoneId,
      opts.moveGoal,
      opts.shelfRatios,
      opts.fridgeTemp,
      blackout
    );

    // === LAYER 4: Back-of-Counter Characters ===
    const backActors: Array<{ ySort: number; draw: () => void }> = [];
    const frontActors: Array<{ ySort: number; draw: () => void }> = [];

    const sadeUV = roomToUV(this.sade.gx, this.sade.gy);
    backActors.push({
      ySort: sadeUV.v,
      draw: () => this.drawCharacter(ctx, this.sade, 'sade', 0, opts.storySpeaker === 'sade', opts.storySpeaker === 'sade'),
    });

    const chrisUV = roomToUV(this.player.gx, this.player.gy);
    const chrisEntry = {
      ySort: chrisUV.v,
      draw: () =>
        this.drawCharacter(
          ctx,
          this.player,
          'chris',
          opts.playerCarriedCount,
          opts.playerSprinting,
          true
        ),
    };
    if (isBehindCounter(this.player.gx, this.player.gy)) {
      backActors.push(chrisEntry);
    } else {
      frontActors.push(chrisEntry);
    }

    for (const c of this.customers.values()) {
      const uv = roomToUV(c.gx, c.gy);
      frontActors.push({ ySort: uv.v, draw: () => this.drawCustomerBody(ctx, c) });
    }
    for (const lv of this.leaving) {
      const uv = roomToUV(lv.gx, lv.gy);
      frontActors.push({ ySort: uv.v, draw: () => this.drawCustomerBody(ctx, lv) });
    }

    if (opts.storyVisitor) {
      const sv = opts.storyVisitor;
      const svUV = roomToUV(sv.gx, sv.gy);
      const svEntry = { ySort: svUV.v, draw: () => this.drawStoryVisitor(ctx, sv) };
      if (isBehindCounter(sv.gx, sv.gy)) backActors.push(svEntry);
      else frontActors.push(svEntry);
    }

    backActors.sort((a, b) => a.ySort - b.ySort);
    for (const a of backActors) a.draw();

    // === LAYER 5: Counter + Semi-Transparent Glass Sneeze Guard + Raffia Basket ===
    const counterLayer = this.imgs.get('layerCounter');
    if (counterLayer && counterLayer.complete && counterLayer.naturalWidth > 0) {
      ctx.drawImage(counterLayer, clampedX, clampedY, drawW, drawH);
    }

    // === LAYER 6: Front-of-Counter Characters ===
    frontActors.sort((a, b) => a.ySort - b.ySort);
    for (const a of frontActors) a.draw();

    // === LAYER 7: Front Cutaway Cream Wall + Iron Accordion Gate + Generator + Banana Plant ===
    const wallLayer = this.imgs.get('layerFrontWall');
    if (wallLayer && wallLayer.complete && wallLayer.naturalWidth > 0) {
      ctx.drawImage(wallLayer, clampedX, clampedY, drawW, drawH);
    }

    // === LAYER 7.2: Animated Iron Shop Shutter (drawn during Morning Prep before lifting!) ===
    if (this.shutterCloseAmt > 0.02) {
      this.drawMorningShutter(ctx, clampedX, clampedY, drawW, drawH, this.shutterCloseAmt);
    }

    // === LAYER 7.4: Counter Pass-Through Parcel / Cash Slide Glint ===
    if (this.counterSlides.length > 0) {
      this.drawCounterSlides(ctx, clampedX, clampedY, drawW, drawH);
    }

    // === LAYER 7.5: Crisp Customer Badges & Reaction Bubbles (ALWAYS above walls & glass, zero clipping!) ===
    this.drawCustomerOverlays(ctx, opts.storyVisitor ?? null);

    // === LAYER 8: Golden Sunbeams, Dust Motes, Pendant Glow, Bursts, Generator FX, Dusk/NEPA/Rain ===
    this.drawAtmosphere(ctx, clampedX, clampedY, drawW, drawH, opts, blackout);
  }

  private drawStreetLife(
    ctx: CanvasRenderingContext2D,
    rx: number,
    ry: number,
    rw: number,
    rh: number,
    dayProgress: number,
    blackout: boolean,
    rivalOpen = false
  ): void {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(rx + 0.455 * rw, ry + 0.0);
    ctx.lineTo(rx + 1.0 * rw, ry + 0.0);
    ctx.lineTo(rx + 1.0 * rw, ry + 0.58 * rh);
    ctx.lineTo(rx + 0.868 * rw, ry + 0.48 * rh);
    ctx.lineTo(rx + 0.868 * rw, ry + 0.195 * rh);
    ctx.lineTo(rx + 0.455 * rw, ry + 0.015 * rh);
    ctx.closePath();
    ctx.clip();

    // Corporate emerald-green awning glow across Bode Thomas once GreenCross opens on Day 4!
    if (rivalOpen) {
      const gx = rx + 0.86 * rw;
      const gy = ry + 0.055 * rh;
      const pulse = 0.78 + Math.sin(this.clock * 2.2) * 0.12;
      const grad = ctx.createRadialGradient(gx, gy, rw * 0.01, gx, gy, rw * 0.17);
      grad.addColorStop(0, `rgba(16, 185, 129, ${0.42 * pulse})`);
      grad.addColorStop(0.6, `rgba(5, 150, 105, ${0.18 * pulse})`);
      grad.addColorStop(1, 'rgba(5, 150, 105, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(rx + 0.62 * rw, ry, rw * 0.38, rh * 0.25);

      ctx.save();
      ctx.font = '800 9px "JetBrains Mono", monospace';
      const label = '+ GREENCROSS AC · −20%';
      const tw = ctx.measureText(label).width + 14;
      ctx.fillStyle = 'rgba(6, 78, 59, 0.90)';
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(rx + 0.78 * rw - tw / 2, ry + 0.028 * rh, tw, 18, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#a7f3d0';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, rx + 0.78 * rw, ry + 0.028 * rh + 9);
      ctx.restore();
    }

    // Pedestrians placed cleanly on the sunlit pavement (full body visible, never clipped at top edge!)
    for (const w of this.walkers) {
      const u = 0.62 + w.t * 0.40;
      const v = 0.095 + w.t * 0.145;
      const sprKey: AssetKey =
        w.kind === 'man'
          ? w.dir === 1 ? 'manFront' : 'manBack'
          : w.dir === 1 ? 'womanFront' : 'womanBack';
      const spr = this.imgs.get(sprKey);
      if (!spr || !spr.complete || spr.naturalWidth === 0) continue;
      const h = rh * 0.118;
      const wd = h * (spr.naturalWidth / spr.naturalHeight);
      const bob = Math.abs(Math.sin(this.clock * 7.2 + w.t * 10)) * rh * 0.003;
      const px = rx + u * rw;
      const py = ry + v * rh;
      ctx.save();
      ctx.globalAlpha = 0.92;
      ctx.drawImage(spr, px - wd / 2, py - h - bob, wd, h);
      ctx.restore();
    }

    // Yellow Lagos Danfo minibuses gliding along the asphalt lane
    for (const d of this.danfos) {
      const u = 0.72 + d.t * 0.36 + d.laneOffset * 0.35;
      const v = 0.13 + d.t * 0.24 + d.laneOffset;
      const spr = this.imgs.get(d.dir === -1 ? 'danfoUL' : 'danfoLR');
      if (!spr || !spr.complete || spr.naturalWidth === 0) continue;
      const h = rh * 0.24;
      const wd = h * (spr.naturalWidth / spr.naturalHeight);
      const bounce = Math.sin(this.clock * 22 + d.t * 8) * rh * 0.002;
      const px = rx + u * rw;
      const py = ry + v * rh + bounce;

      ctx.save();
      ctx.fillStyle = 'rgba(38, 26, 18, 0.26)';
      ctx.beginPath();
      ctx.ellipse(px, py + h * 0.30, wd * 0.38, h * 0.14, 0.48, 0, Math.PI * 2);
      ctx.fill();
      ctx.drawImage(spr, px - wd / 2, py - h * 0.58, wd, h);

      if (dayProgress > 0.65 || blackout) {
        const gx = d.dir === -1 ? px - wd * 0.34 : px + wd * 0.34;
        const gy = py + h * 0.06;
        const grad = ctx.createRadialGradient(gx, gy, 2, gx, gy, wd * 0.25);
        grad.addColorStop(0, 'rgba(255, 240, 175, 0.55)');
        grad.addColorStop(1, 'rgba(255, 220, 120, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(gx, gy, wd * 0.25, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  private drawCeilingFan(
    ctx: CanvasRenderingContext2D,
    rx: number,
    ry: number,
    rw: number,
    rh: number
  ): void {
    const cx = rx + 0.635 * rw;
    const cy = ry + 0.175 * rh;
    const scale = rh * 0.088;

    ctx.save();
    ctx.strokeStyle = '#3b2416';
    ctx.lineWidth = Math.max(1.5, rh * 0.0028);
    ctx.fillStyle = '#9c7848';
    ctx.beginPath();
    ctx.ellipse(cx, cy - scale * 0.48, scale * 0.14, scale * 0.06, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#7e5d34';
    ctx.fillRect(cx - scale * 0.04, cy - scale * 0.45, scale * 0.08, scale * 0.44);
    ctx.strokeRect(cx - scale * 0.04, cy - scale * 0.45, scale * 0.08, scale * 0.44);

    for (let i = 0; i < 3; i++) {
      const ang = this.fanAngle + (i * Math.PI * 2) / 3;
      const bx = Math.cos(ang) * scale * 0.96;
      const by = Math.sin(ang) * scale * 0.34;
      const perpX = -Math.sin(ang) * scale * 0.12;
      const perpY = Math.cos(ang) * scale * 0.06;

      ctx.beginPath();
      ctx.moveTo(cx + perpX * 0.4, cy + perpY * 0.4);
      ctx.lineTo(cx + bx + perpX, cy + by + perpY);
      ctx.quadraticCurveTo(cx + bx * 1.08, cy + by * 1.08, cx + bx - perpX, cy + by - perpY);
      ctx.lineTo(cx - perpX * 0.4, cy - perpY * 0.4);
      ctx.closePath();
      ctx.fillStyle = i % 2 === 0 ? '#b7925b' : '#a47e49';
      ctx.fill();
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.ellipse(cx, cy, scale * 0.16, scale * 0.085, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#c8a268';
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawFloorCues(
    ctx: CanvasRenderingContext2D,
    rx: number,
    ry: number,
    rw: number,
    rh: number,
    activeZoneId: string | null,
    hoveredZoneId: string | null,
    moveGoal: { gx: number; gy: number } | null,
    shelfRatios?: Partial<Record<ShelfCategory, number>>,
    fridgeTemp?: number,
    blackout = false
  ): void {
    // Diegetic low/empty stock alert rings right beside physical shelves on the floor
    if (shelfRatios) {
      for (const z of ROOM_ZONES) {
        if (!z.category) continue;
        const ratio = shelfRatios[z.category];
        if (typeof ratio !== 'number' || ratio > 0.22) continue;
        const uv = roomToUV(z.gx, z.gy);
        const px = rx + uv.u * rw;
        const py = ry + uv.v * rh;
        const pulse = 0.65 + 0.35 * Math.sin(this.clock * 6.5);
        ctx.save();
        ctx.strokeStyle = ratio <= 0 ? `rgba(248, 113, 113, ${0.9 * pulse})` : `rgba(251, 191, 36, ${0.72 * pulse})`;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.ellipse(px, py, rw * 0.026, rh * 0.021, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Diegetic Cold-Chain Fridge thermometer warning pill near the water-dispenser / cold bay
    if (typeof fridgeTemp === 'number' && (blackout || fridgeTemp >= 5.2)) {
      const fz = ROOM_ZONES.find((z) => z.id === 'shelf_cold_chain')!;
      const uv = roomToUV(fz.gx, fz.gy);
      const px = rx + uv.u * rw;
      const py = ry + (uv.v - 0.14) * rh;
      const danger = fridgeTemp >= 6.8;
      ctx.save();
      ctx.font = '800 9px "JetBrains Mono", monospace';
      const txt = `❄ ${fridgeTemp.toFixed(1)}°C`;
      const tw = ctx.measureText(txt).width + 12;
      ctx.fillStyle = danger ? 'rgba(185, 28, 28, 0.92)' : 'rgba(14, 52, 74, 0.90)';
      ctx.strokeStyle = danger ? '#fecaca' : '#38bdf8';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(px - tw / 2, py - 9, tw, 18, 9);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, px, py);
      ctx.restore();
    }
    // Subtle breadcrumb dots showing Chris's smooth obstacle-avoiding path!
    if (this.playerPath.length > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(253, 230, 138, 0.45)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      const startUV = roomToUV(this.player.gx, this.player.gy);
      ctx.moveTo(rx + startUV.u * rw, ry + startUV.v * rh);
      for (const wp of this.playerPath) {
        const uv = roomToUV(wp.gx, wp.gy);
        ctx.lineTo(rx + uv.u * rw, ry + uv.v * rh);
      }
      ctx.stroke();
      ctx.restore();
    }

    const highlightId = hoveredZoneId ?? activeZoneId;
    if (highlightId) {
      const z = ROOM_ZONES.find((item) => item.id === highlightId);
      if (z) {
        const uv = z.id === 'generator' ? { u: 0.865, v: 0.755 } : roomToUV(z.gx, z.gy);
        const px = rx + uv.u * rw;
        const py = ry + uv.v * rh;
        const pulse = 1 + Math.sin(this.clock * 5.5) * 0.06;
        ctx.save();
        ctx.strokeStyle = z.color;
        ctx.lineWidth = 2.4;
        ctx.globalAlpha = hoveredZoneId === z.id ? 0.88 : 0.58;
        ctx.beginPath();
        ctx.ellipse(px, py, rw * 0.032 * pulse, rh * 0.027 * pulse, 0, 0, Math.PI * 2);
        ctx.stroke();

        if (hoveredZoneId === z.id) {
          const ly = py - rh * 0.045;
          ctx.font = '700 10px "Space Grotesk", system-ui, sans-serif';
          const tw = ctx.measureText(z.label).width + 16;
          ctx.fillStyle = 'rgba(30, 21, 16, 0.90)';
          ctx.beginPath();
          ctx.roundRect(px - tw / 2, ly - 10, tw, 20, 10);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#fef3c7';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(z.label, px, ly);
        }
        ctx.restore();
      }
    }

    if (moveGoal && this.playerPath.length > 0) {
      const end = this.playerPath[this.playerPath.length - 1];
      const uv = roomToUV(end.gx, end.gy);
      const px = rx + uv.u * rw;
      const py = ry + uv.v * rh;
      const pulse = 0.85 + Math.sin(this.clock * 8) * 0.15;
      ctx.save();
      ctx.strokeStyle = '#fde68a';
      ctx.lineWidth = 2.0;
      ctx.globalAlpha = 0.82;
      ctx.beginPath();
      ctx.ellipse(px, py, rw * 0.020 * pulse, rh * 0.017 * pulse, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawCharacter(
    ctx: CanvasRenderingContext2D,
    actor: SpriteActor,
    role: 'chris' | 'sade',
    carriedCount: number,
    sprinting: boolean,
    isPlayer: boolean
  ): void {
    const { x: rx, y: ry, w: rw, h: rh } = this.drawRect;
    const uv = roomToUV(actor.gx, actor.gy);
    const px = rx + uv.u * rw;
    const py = ry + uv.v * rh;

    const walking = actor.speed > 0.04;
    // Natural 2-frame passing/stride alternation when walking; relaxed standing idle when stopped!
    const strideFrame = walking && Math.sin(actor.walkPhase) > 0.0;

    let key: AssetKey = 'chrisIdle';
    let flipX = false;
    if (role === 'chris') {
      if (actor.facing === 'back_l') {
        key = 'chrisBack';
      } else if (actor.facing === 'back_r') {
        key = 'chrisBack';
        flipX = true;
      } else if (actor.facing === 'front_l') {
        key = strideFrame ? 'chrisFront' : 'chrisIdle';
        flipX = true;
      } else {
        key = strideFrame ? 'chrisFront' : 'chrisIdle';
      }
    } else {
      key = actor.facing === 'front_l' || actor.facing === 'back_l' ? 'sadeFrontL' : 'sadeFrontR';
    }

    const spr = this.imgs.get(key);
    if (!spr || !spr.complete || spr.naturalWidth === 0) return;

    const h = rh * 0.285;
    const w = h * (spr.naturalWidth / spr.naturalHeight);
    const stepBounce = walking ? Math.abs(Math.sin(actor.walkPhase)) * rh * 0.007 : 0;
    const sadeHop = role === 'sade' && this.sadeCelebrate > 0 ? Math.sin(this.sadeCelebrate * Math.PI * 3) * rh * 0.01 : 0;
    const breathScaleY = walking
      ? 1.0 + Math.sin(actor.walkPhase * 2) * 0.014
      : 1.0 + Math.sin(actor.walkPhase) * 0.008;
    const breathScaleX = 2.0 - breathScaleY;
    const subtleLean = walking ? Math.sin(actor.walkPhase) * 0.018 : 0;

    ctx.save();
    ctx.fillStyle = 'rgba(42, 24, 14, 0.30)';
    ctx.beginPath();
    ctx.ellipse(px, py + rh * 0.004, w * 0.36, rh * 0.014, 0, 0, Math.PI * 2);
    ctx.fill();

    if (isPlayer) {
      ctx.strokeStyle = sprinting ? 'rgba(251, 191, 36, 0.85)' : 'rgba(52, 211, 153, 0.50)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(px, py + rh * 0.004, w * 0.44, rh * 0.018, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.translate(px, py - stepBounce - sadeHop);
    ctx.rotate(subtleLean);
    ctx.scale(flipX ? -breathScaleX : breathScaleX, breathScaleY);
    ctx.drawImage(spr, -w / 2, -h * 0.96, w, h);

    if (carriedCount > 0) {
      const crate = this.imgs.get('medCrate');
      if (crate && crate.complete && crate.naturalWidth > 0) {
        const ch = h * 0.22;
        const cw = ch * (crate.naturalWidth / crate.naturalHeight);
        const layers = Math.min(3, Math.ceil(carriedCount / 2));
        for (let i = 0; i < layers; i++) {
          ctx.drawImage(crate, w * 0.02, -h * 0.52 - i * ch * 0.52, cw, ch);
        }
      }
    }
    ctx.restore();
  }

  private drawCustomerBody(ctx: CanvasRenderingContext2D, cust: CustomerActor): void {
    const { x: rx, y: ry, w: rw, h: rh } = this.drawRect;
    const uv = roomToUV(cust.gx, cust.gy);
    const px = rx + uv.u * rw;
    const py = ry + uv.v * rh;

    const walking = cust.speed > 0.04;
    const strideFrame = walking && Math.sin(cust.walkPhase) > 0.0;

    let key: AssetKey;
    let flipX = false;
    if (cust.kind === 'woman') {
      if (cust.facing === 'back_l') key = strideFrame ? 'womanBack' : 'womanIdle';
      else if (cust.facing === 'back_r') { key = strideFrame ? 'womanBack' : 'womanIdle'; flipX = true; }
      else if (cust.facing === 'front_r') { key = 'womanFront'; flipX = true; }
      else key = 'womanFront';
    } else if (cust.kind === 'man2') {
      if (cust.facing === 'back_l') key = 'man2Idle';
      else if (cust.facing === 'back_r') { key = 'man2Idle'; flipX = true; }
      else if (cust.facing === 'front_r') { key = 'man2Idle'; flipX = true; }
      else key = 'man2Idle';
    } else {
      if (cust.facing === 'back_l') key = strideFrame ? 'manBack' : 'manIdle';
      else if (cust.facing === 'back_r') { key = strideFrame ? 'manBack' : 'manIdle'; flipX = true; }
      else if (cust.facing === 'front_r') { key = 'manFront'; flipX = true; }
      else key = 'manFront';
    }

    const spr = this.imgs.get(key);
    if (!spr || !spr.complete || spr.naturalWidth === 0) return;

    const h = rh * 0.28;
    const w = h * (spr.naturalWidth / spr.naturalHeight);
    const bob = walking ? Math.abs(Math.sin(cust.walkPhase)) * rh * 0.0065 : 0;
    const breathY = walking
      ? 1.0 + Math.sin(cust.walkPhase * 2) * 0.013
      : 1.0 + Math.sin(cust.walkPhase) * 0.007;
    const breathX = 2.0 - breathY;
    const lean = walking ? Math.sin(cust.walkPhase) * 0.016 : 0;

    ctx.save();
    ctx.fillStyle = 'rgba(42, 24, 14, 0.28)';
    ctx.beginPath();
    ctx.ellipse(px, py + rh * 0.004, w * 0.36, rh * 0.014, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(px, py - bob);
    ctx.rotate(lean);
    ctx.scale(flipX ? -breathX : breathX, breathY);
    ctx.drawImage(spr, -w / 2, -h * 0.96, w, h);

    // ONLY draw wrapped medicine parcel if the customer was ACTUALLY served!
    if (cust.hasBag) {
      const crate = this.imgs.get('medCrate');
      if (crate && crate.complete && crate.naturalWidth > 0) {
        const ch = h * 0.16;
        const cw = ch * (crate.naturalWidth / crate.naturalHeight);
        ctx.drawImage(crate, w * 0.12, -h * 0.42, cw, ch);
      }
    }
    ctx.restore();
  }

  private drawStoryVisitor(ctx: CanvasRenderingContext2D, visitor: StoryVisitorSpec): void {
    const { x: rx, y: ry, w: rw, h: rh } = this.drawRect;
    const uv = roomToUV(visitor.gx, visitor.gy);
    const px = rx + uv.u * rw;
    const py = ry + uv.v * rh;
    const key: AssetKey =
      visitor.spriteKind === 'woman'
        ? 'womanIdle'
        : visitor.spriteKind === 'man2'
          ? 'man2Idle'
          : 'manIdle';
    const spr = this.imgs.get(key);
    if (!spr || !spr.complete || spr.naturalWidth === 0) return;

    const h = rh * 0.295;
    const w = h * (spr.naturalWidth / spr.naturalHeight);
    const breathY = 1.0 + Math.sin(this.clock * 2.2) * 0.008;
    const pulse = 0.72 + 0.28 * Math.sin(this.clock * 4.5);

    ctx.save();
    // Spotlight ring under the visiting cast character
    ctx.strokeStyle = visitor.accentColor;
    ctx.lineWidth = 2.4;
    ctx.globalAlpha = pulse;
    ctx.beginPath();
    ctx.ellipse(px, py + rh * 0.004, w * 0.48, rh * 0.020, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;

    ctx.fillStyle = 'rgba(42, 24, 14, 0.30)';
    ctx.beginPath();
    ctx.ellipse(px, py + rh * 0.004, w * 0.36, rh * 0.014, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(px, py);
    ctx.scale(2 - breathY, breathY);
    ctx.drawImage(spr, -w / 2, -h * 0.96, w, h);
    ctx.restore();
  }

  private drawMorningShutter(
    ctx: CanvasRenderingContext2D,
    rx: number,
    ry: number,
    rw: number,
    rh: number,
    amt: number
  ): void {
    // Exact isometric doorway parallelogram matching the accordion iron gate posts in diorama_empty.jpg
    const tl = { x: rx + 0.684 * rw, y: ry + 0.464 * rh };
    const tr = { x: rx + 0.761 * rw, y: ry + 0.412 * rh };
    const fullH = 0.312 * rh * amt;
    if (fullH < 3) return;
    const bl = { x: tl.x, y: tl.y + fullH };
    const br = { x: tr.x, y: tr.y + fullH };

    ctx.save();
    const grad = ctx.createLinearGradient(tl.x, tl.y, tr.x, br.y);
    grad.addColorStop(0, '#5a5047');
    grad.addColorStop(0.5, '#7c7064');
    grad.addColorStop(1, '#463d36');
    ctx.fillStyle = grad;
    ctx.strokeStyle = '#2a1f18';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(tl.x, tl.y);
    ctx.lineTo(tr.x, tr.y);
    ctx.lineTo(br.x, br.y);
    ctx.lineTo(bl.x, bl.y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Parallel corrugated steel slats following the exact doorway top slope
    ctx.strokeStyle = 'rgba(26, 18, 12, 0.42)';
    ctx.lineWidth = 1.25;
    const slats = Math.max(1, Math.floor(fullH / 10));
    for (let i = 1; i < slats; i++) {
      const f = i / slats;
      ctx.beginPath();
      ctx.moveTo(tl.x + 2, tl.y + fullH * f);
      ctx.lineTo(tr.x - 2, tr.y + fullH * f);
      ctx.stroke();
    }

    // Warm brass shutter pull-bar at the bottom edge
    ctx.strokeStyle = '#d97706';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(bl.x + (br.x - bl.x) * 0.28, bl.y + (br.y - bl.y) * 0.28 - 4);
    ctx.lineTo(bl.x + (br.x - bl.x) * 0.72, bl.y + (br.y - bl.y) * 0.72 - 4);
    ctx.stroke();
    ctx.restore();
  }

  private drawCounterSlides(
    ctx: CanvasRenderingContext2D,
    rx: number,
    ry: number,
    rw: number,
    rh: number
  ): void {
    const startUV = roomToUV(0.37, 0.36);
    const endUV = roomToUV(0.57, 0.36);
    for (const fx of this.counterSlides) {
      const t = Math.min(1, fx.life / fx.maxLife);
      const ease = 1 - Math.pow(1 - t, 3);
      const u = startUV.u + (endUV.u - startUV.u) * ease;
      const v = startUV.v + (endUV.v - startUV.v) * ease - 0.11 - Math.sin(t * Math.PI) * 0.025;
      const px = rx + u * rw;
      const py = ry + v * rh;
      ctx.save();
      ctx.globalAlpha = 1 - t * 0.85;
      ctx.fillStyle = fx.color;
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(px - 10, py - 6, 20, 12, 4);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  /** Drawn strictly ABOVE all walls & counter glass so badges never clip or ghost! */
  private drawCustomerOverlays(ctx: CanvasRenderingContext2D, storyVisitor: StoryVisitorSpec | null = null): void {
    const { x: rx, y: ry, w: rw, h: rh } = this.drawRect;
    const h = rh * 0.28;

    if (storyVisitor) {
      const uv = roomToUV(storyVisitor.gx, storyVisitor.gy);
      const px = rx + uv.u * rw;
      const py = ry + uv.v * rh - h * 1.07;
      ctx.save();
      ctx.font = '800 10px "Space Grotesk", system-ui, sans-serif';
      const tw = ctx.measureText(storyVisitor.label).width + 18;
      ctx.fillStyle = 'rgba(24, 16, 12, 0.94)';
      ctx.strokeStyle = storyVisitor.accentColor;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(px - tw / 2, py - 11, tw, 22, 11);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef3c7';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(storyVisitor.label, px, py);
      ctx.restore();
    }

    for (const cust of this.customers.values()) {
      if (cust.leaving || cust.gx > 0.94) continue;
      const uv = roomToUV(cust.gx, cust.gy);
      const px = rx + uv.u * rw;
      const py = ry + uv.v * rh;
      const badge = CAT_BADGE[cust.category];
      const by = py - h * 1.03;
      const bw = Math.max(48, rw * 0.044);
      const bh = 18;

      ctx.save();
      ctx.fillStyle = 'rgba(26, 18, 13, 0.88)';
      ctx.strokeStyle = cust.patienceRatio < 0.30 ? '#f87171' : badge.color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(px - bw / 2, by - bh / 2, bw, bh, 9);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = cust.patienceRatio > 0.40 ? '#34d399' : cust.patienceRatio > 0.22 ? '#fbbf24' : '#f87171';
      ctx.fillRect(px - bw / 2 + 5, by + bh / 2 - 3.5, (bw - 10) * cust.patienceRatio, 2);

      ctx.fillStyle = '#fef3c7';
      ctx.font = '700 9px "Space Grotesk", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badge.short, px, by - 1);
      ctx.restore();
    }

    // Floating short reaction bubbles on leaving customers ("Thank you!", "No stock...")
    for (const lv of this.leaving) {
      if (!lv.reactionText || lv.reactionTimer <= 0 || lv.gx > 1.05) continue;
      const uv = roomToUV(lv.gx, lv.gy);
      const px = rx + uv.u * rw;
      const py = ry + uv.v * rh - h * 1.05;
      ctx.save();
      ctx.globalAlpha = Math.min(1, lv.reactionTimer * 1.2);
      ctx.font = '700 10px "Space Grotesk", system-ui, sans-serif';
      const tw = ctx.measureText(lv.reactionText).width + 14;
      ctx.fillStyle = lv.hasBag ? 'rgba(20, 48, 36, 0.90)' : 'rgba(64, 22, 20, 0.90)';
      ctx.strokeStyle = lv.hasBag ? '#34d399' : '#f87171';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(px - tw / 2, py - 10, tw, 20, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef3c7';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lv.reactionText, px, py);
      ctx.restore();
    }
  }

  private drawAtmosphere(
    ctx: CanvasRenderingContext2D,
    rx: number,
    ry: number,
    rw: number,
    rh: number,
    opts: StageUpdateOpts,
    blackout: boolean
  ): void {
    const dusk = Math.max(0, (opts.dayProgress - 0.62) / 0.38);

    if (blackout) {
      ctx.save();
      ctx.fillStyle = 'rgba(14, 18, 34, 0.60)';
      ctx.fillRect(rx, ry, rw, rh);
      ctx.restore();
    } else if (opts.rainy) {
      ctx.save();
      ctx.fillStyle = 'rgba(38, 56, 76, 0.22)';
      ctx.fillRect(rx, ry, rw, rh);
      ctx.restore();
    } else if (dusk > 0.01) {
      ctx.save();
      ctx.fillStyle = `rgba(110, 48, 22, ${dusk * 0.20})`;
      ctx.fillRect(rx, ry, rw, rh);
      ctx.restore();
    }

    // Warm brass pendant lamp glow
    const lampX = rx + 0.492 * rw;
    const lampY = ry + 0.278 * rh;
    const flicker = blackout ? (Math.sin(this.clock * 28) > 0.6 ? 0.35 : 0.72) : 0.44 + dusk * 0.25;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const lampGrad = ctx.createRadialGradient(lampX, lampY, rw * 0.01, lampX, lampY + rh * 0.14, rw * 0.22);
    lampGrad.addColorStop(0, `rgba(255, 232, 152, ${flicker})`);
    lampGrad.addColorStop(0.45, `rgba(255, 198, 102, ${flicker * 0.36})`);
    lampGrad.addColorStop(1, 'rgba(255, 180, 80, 0)');
    ctx.fillStyle = lampGrad;
    ctx.beginPath();
    ctx.arc(lampX, lampY + rh * 0.08, rw * 0.22, 0, Math.PI * 2);
    ctx.fill();

    if (!blackout && !opts.rainy) {
      const sunAlpha = (1 - dusk * 0.5) * 0.13;
      const beamGrad = ctx.createLinearGradient(rx + 0.78 * rw, ry + 0.42 * rh, rx + 0.52 * rw, ry + 0.82 * rh);
      beamGrad.addColorStop(0, `rgba(255, 236, 174, ${sunAlpha})`);
      beamGrad.addColorStop(1, 'rgba(255, 220, 140, 0)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(rx + 0.69 * rw, ry + 0.48 * rh);
      ctx.lineTo(rx + 0.77 * rw, ry + 0.42 * rh);
      ctx.lineTo(rx + 0.65 * rw, ry + 0.88 * rh);
      ctx.lineTo(rx + 0.48 * rw, ry + 0.80 * rh);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    if (!blackout) {
      ctx.save();
      for (const m of this.dust) {
        const a = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(this.clock * 2.1 + m.phase));
        ctx.fillStyle = `rgba(255, 246, 206, ${a})`;
        ctx.beginPath();
        ctx.arc(rx + m.u * rw, ry + m.v * rh, m.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Outdoor Orange Generator Alert Beacon & Smoke Puffs
    const genX = rx + 0.865 * rw;
    const genY = ry + 0.695 * rh;
    if (blackout) {
      const pulse = 0.55 + 0.45 * Math.sin(this.clock * 10);
      ctx.save();
      const gGrad = ctx.createRadialGradient(genX, genY, 2, genX, genY, rw * 0.05);
      gGrad.addColorStop(0, `rgba(251, 146, 60, ${0.88 * pulse})`);
      gGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = gGrad;
      ctx.beginPath();
      ctx.arc(genX, genY, rw * 0.05, 0, Math.PI * 2);
      ctx.fill();
      // Crisp floating "⚡ START GEN (G)" callout right above the generator!
      ctx.font = '800 10px "Space Grotesk", system-ui, sans-serif';
      const txt = '⚡ START GEN (G)';
      const tw = ctx.measureText(txt).width + 14;
      ctx.fillStyle = 'rgba(185, 28, 28, 0.94)';
      ctx.strokeStyle = '#fecaca';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(genX - tw / 2, genY - rh * 0.08, tw, 20, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, genX, genY - rh * 0.08 + 10);
      ctx.restore();
    } else if (opts.nepaOut && opts.generatorOn) {
      ctx.save();
      for (const p of this.genSmoke) {
        const sx = genX + p.phase * rw * 0.025;
        const sy = genY - p.phase * rh * 0.085;
        const rad = rw * (0.008 + p.phase * 0.016);
        ctx.fillStyle = `rgba(240, 232, 220, ${(1 - p.phase) * 0.36})`;
        ctx.beginPath();
        ctx.arc(sx, sy, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (this.bursts.length > 0) {
      ctx.save();
      for (const p of this.bursts) {
        const alpha = Math.max(0, 1 - p.life / p.maxLife);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(rx + p.u * rw, ry + p.v * rh, p.size * (0.5 + 0.5 * alpha), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (opts.rainy) {
      ctx.save();
      ctx.strokeStyle = 'rgba(205, 228, 255, 0.42)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      for (const r of this.rain) {
        const x0 = rx + r.u * rw;
        const y0 = ry + r.v * rh;
        ctx.moveTo(x0, y0);
        ctx.lineTo(x0 - r.len * rw * 0.16, y0 + r.len * rh);
      }
      ctx.stroke();
      ctx.restore();
    }
  }
}
