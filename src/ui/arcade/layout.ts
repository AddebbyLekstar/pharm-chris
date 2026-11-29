/**
 * The shop's floor plan — the single source of truth for every coordinate.
 *
 * The room was 16 x 18 m with a camera 34 m away, so the shop overflowed the
 * phone and Chris was a pawn. This module shrinks it to a Sims-scale 8.4 x 9.2 m
 * so the room fills the frame *and* the character stays controllable, and it puts
 * bounds, bays, zones, queue slots and expansion extents in one place. Changing
 * the shop is now a data change, not a hunt through seven files.
 *
 * Axes: +x east, +z south (toward the street). Origin is the middle of the floor.
 */

export interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface Point2 {
  x: number;
  z: number;
}

/** Interior width (x) and depth (z) of the starting shop, in metres. */
export const SHOP_W = 8.4;
export const SHOP_D = 9.2;
/** Wall thickness. The cutaway walls read as slabs at this depth. */
export const WALL_T = 0.3;

/** Interior faces of the walls. Geometry sits ON these, never inside them. */
export const ROOM: Rect = { minX: -SHOP_W / 2, maxX: SHOP_W / 2, minZ: -SHOP_D / 2, maxZ: SHOP_D / 2 };

/** Floor the player may stand on, inset from the walls. */
export const WALKABLE: Rect = { minX: -3.6, maxX: 3.6, minZ: -3.9, maxZ: 3.9 };

/** Crate pad at the back of the shop, where stock is collected. */
export const DOCK = { x: 0, z: -3.4, radius: 1.1, width: 1.6, depth: 1.2 };

/**
 * Painted dock floor markings.
 *
 * The trigger ring says "something happens here"; it does not say what to do or
 * which way to walk. These painted extents add that instruction: a dashed
 * approach lane with chevrons pointing north into the dock, and a drop-pad
 * outline straddling the trigger. Every extent is inside WALKABLE by
 * construction and the pad contains the trigger centre, so the paint can never
 * point at empty floor. tests/arcade/dock_signage.test.ts enforces both.
 */
export const DOCK_PAD: Rect = { minX: -1.06, maxX: 1.06, minZ: -3.72, maxZ: -2.38 };

export const DOCK_MARKINGS = {
  laneStartZ: -1.2,
  laneEndZ: -2.4,
  laneHalfWidth: 0.7,
  laneLineWidth: 0.085,
  laneDash: 0.28,
  laneGap: 0.17,
  chevronHalfWidth: 0.5,
  chevronDepth: 0.28,
  chevronStroke: 0.13,
  chevronZs: [-1.5, -1.9, -2.3],
  pad: DOCK_PAD,
  outline: 0.09,
  cornerTick: 0.36,
  cornerTickWidth: 0.13,
  stencil: { width: 1.9, height: 0.54, z: -3.05 },
} as const;

/** Dispensing counter, centred, in front of the shelves. */
export const COUNTER = { x: 0, z: 1.6, width: 3.2, depth: 0.95, radius: 1.2 };

/**
 * Four shelf bays against the side walls.
 *
 * Ruling (P1 Task 1): the spec placed bays at |x| = 3.3 with a 1.0 m trigger.
 * At that size a bay's trigger circle pokes 0.1 m through the wall, so bays sit
 * at 3.2 with a 0.9 m trigger. Costs nothing visually; keeps every zone inside
 * the room by construction.
 */
export interface ShelfBay {
  id: string;
  category: string;
  label: string;
  color: string;
  x: number;
  z: number;
  triggerRadius: number;
  width: number;
  depth: number;
}

const BAY_W = 1.6;
const BAY_D = 0.85;

export const SHELF_BAYS: ShelfBay[] = [
  { id: 'shelf_antimalarial', category: 'antimalarial', label: 'ANTIMALARIALS', color: '#E53935', x: -3.2, z: -2.4, triggerRadius: 0.9, width: BAY_W, depth: BAY_D },
  { id: 'shelf_analgesic', category: 'analgesic', label: 'ANALGESICS', color: '#43A047', x: -3.2, z: 0.6, triggerRadius: 0.9, width: BAY_W, depth: BAY_D },
  { id: 'shelf_antibiotic', category: 'antibiotic', label: 'ANTIBIOTICS', color: '#1E88E5', x: 3.2, z: -2.4, triggerRadius: 0.9, width: BAY_W, depth: BAY_D },
  { id: 'shelf_cold_chain', category: 'cold_chain', label: 'COLD CHAIN / INSULIN', color: '#00ACC1', x: 3.2, z: 0.6, triggerRadius: 0.9, width: BAY_W, depth: BAY_D },
];

/**
 * Where customers stand. Ruling (P1 Task 1): the spec's fourth slot sat exactly
 * on the walkable edge at z = 3.9; slots moved back 0.3 m so nobody renders
 * half way through the front wall.
 */
export const QUEUE_SLOTS: Point2[] = [
  { x: 0, z: 2.9 },
  { x: 0, z: 3.6 },
  { x: -0.9, z: 2.9 },
  { x: 0.9, z: 2.9 },
];

/**
 * Floor upgrade pads.
 *
 * A pad is only usable if its centre is inside WALKABLE, because the player is
 * clamped there. The licence and expansion pads used to sit at |x| = 5.0 — 0.8 m
 * outside the 8.4 m room and 1.4 m past the walkable edge — so they rendered
 * inside the wall and could never be charged. Positions now derive from the same
 * rect the player moves in; tests/arcade/upgrade_pads.test.ts walks to every pad
 * and fails if one clamps short.
 */
export interface UpgradePadSpec {
  id: 'upgrade_carry' | 'upgrade_speed' | 'upgrade_licence' | 'upgrade_expansion';
  x: number;
  z: number;
  radius: number;
}

export const UPGRADE_PADS: UpgradePadSpec[] = [
  { id: 'upgrade_carry', x: -2.8, z: -2.5, radius: 1.4 },
  { id: 'upgrade_speed', x: 2.8, z: -2.5, radius: 1.4 },
  { id: 'upgrade_licence', x: -2.9, z: 3.1, radius: 1.2 },
  { id: 'upgrade_expansion', x: 2.9, z: 3.1, radius: 1.2 },
];

/** Customers walk to EXIT_Z and are removed at DESPAWN_Z. The gap is deliberate. */
export const EXIT_Z = ROOM.maxZ + 3.2;
export const DESPAWN_Z = ROOM.maxZ + 2.4;
/** A customer that has been leaving this long is removed regardless of position. */
export const LEAVE_TIMEOUT = 6;

export interface TriggerZoneSpec {
  id: string;
  name: string;
  x: number;
  z: number;
  radius: number;
  color: string;
}

/** Every place the player must be able to stand and act. */
export const ZONES: TriggerZoneSpec[] = [
  { id: 'dock', name: 'Delivery Unboxing Dock', x: DOCK.x, z: DOCK.z, radius: DOCK.radius, color: '#FFD54F' },
  ...SHELF_BAYS.map((bay) => ({
    id: bay.id,
    name: `${bay.label} Shelf`,
    x: bay.x,
    z: bay.z,
    radius: bay.triggerRadius,
    color: bay.color,
  })),
  { id: 'counter_cashier', name: 'Dispensing & Cashier Counter', x: COUNTER.x, z: COUNTER.z, radius: COUNTER.radius, color: '#00E676' },
];

/** Player position from a save written against an older, larger shop. */
export function clampToWalkable(p: Point2): Point2 {
  return {
    x: Math.min(WALKABLE.maxX, Math.max(WALKABLE.minX, p.x)),
    z: Math.min(WALKABLE.maxZ, Math.max(WALKABLE.minZ, p.z)),
  };
}

export interface ExpansionBounds {
  room: Rect;
  walkable: Rect;
}

/**
 * Level 1 knocks the east partition down and widens the room 1.6 m; level 2 adds a
 * 2 m north wing for the consultation bay. The camera steps back one notch per
 * level, so buying space visibly widens the shot.
 *
 * Two constraints decided this shape. A 1.2 m wing is a corridor, not a corner: a
 * desk against the wall plus the person in front of it needs 1.9 m. And the camera
 * looks in from the +x/+z side, so the north-WEST corner is the one place in the
 * shop permanently behind the west shelf bays — furniture back there is occluded
 * on every device. The wing therefore runs north along the visible east side.
 */
export const EXPANSION_BOUNDS: Record<0 | 1 | 2, ExpansionBounds> = {
  0: { room: { ...ROOM }, walkable: { ...WALKABLE } },
  1: {
    room: { ...ROOM, maxX: ROOM.maxX + 1.6 },
    walkable: { ...WALKABLE, maxX: WALKABLE.maxX + 1.6 },
  },
  2: {
    room: { ...ROOM, maxX: ROOM.maxX + 1.6, minZ: ROOM.minZ - 2.0 },
    walkable: { ...WALKABLE, maxX: WALKABLE.maxX + 1.6, minZ: WALKABLE.minZ - 2.0 },
  },
};

/** Bounds for a given expansion level (0 = starting shop). */
export function boundsFor(level: number): ExpansionBounds {
  const clamped = Math.max(0, Math.min(2, Math.floor(level))) as 0 | 1 | 2;
  return EXPANSION_BOUNDS[clamped];
}
