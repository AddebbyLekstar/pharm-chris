import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { flattenStaticMaterials } from '../../src/ui/arcade/art';
import {
  DRESSING,
  NO_GO_CENTRES,
  applyClockHour,
  blocksWalkable,
  buildDressing,
  clockHourForDay,
  dressingDrawCalls,
  dressingTriangles,
  floorPlacements,
} from '../../src/ui/arcade/kit/props';
import { ROOM, WALKABLE } from '../../src/ui/arcade/layout';
import { TEXTURE_MANIFEST, textureMemoryMB } from '../../src/ui/arcade/textures';

/** Kinds that carry a printed face from the shared poster atlas. */
const PRINTED_KINDS: string[] = ['poster', 'calendar', 'priceBoard', 'priceList', 'notice', 'chalkboard'];

interface Aabb {
  min: { x: number; y: number; z: number };
  max: { x: number; y: number; z: number };
}

function overlapsWalkable(box: Aabb): boolean {
  return (
    box.max.x > WALKABLE.minX &&
    box.min.x < WALKABLE.maxX &&
    box.max.z > WALKABLE.minZ &&
    box.min.z < WALKABLE.maxZ
  );
}

function insideRoomXZ(box: Aabb, pad = 0.001): boolean {
  return (
    box.min.x >= ROOM.minX - pad &&
    box.max.x <= ROOM.maxX + pad &&
    box.min.z >= ROOM.minZ - pad &&
    box.max.z <= ROOM.maxZ + pad
  );
}

describe('shop dressing', () => {
  it('has 67 authored placements with unique ids', () => {
    // 49 after the second pass, 67 after the third: the eighteen added are paper,
    // wear, unpacked stock and utilities, and none of them needed a new bucket.
    expect(DRESSING).toHaveLength(67);
    expect(new Set(DRESSING.map((p) => p.id)).size).toBe(67);
  });

  it('keeps every floor prop clear of the walkable floor', () => {
    // Decoration must never become an invisible obstacle the player walks through.
    for (const p of floorPlacements()) {
      expect(blocksWalkable(p), `${p.id} sits on the walkable floor`).toBe(false);
    }
  });

  it('keeps every floor prop out of the trigger zones', () => {
    for (const p of floorPlacements()) {
      for (const zone of NO_GO_CENTRES) {
        const d = Math.hypot(p.x - zone.x, p.z - zone.z);
        expect(d, `${p.id} overlaps ${zone.id}`).toBeGreaterThan(zone.radius);
      }
    }
  });

  it('puts every prop inside the room or on the street outside the door', () => {
    for (const p of DRESSING) {
      const inRoom = p.x > ROOM.minX && p.x < ROOM.maxX && p.z > ROOM.minZ && p.z < ROOM.maxZ;
      const onStreet = p.z >= ROOM.maxZ && Math.abs(p.x) < ROOM.maxX;
      expect(inRoom || onStreet, `${p.id} is at ${p.x},${p.z}`).toBe(true);
    }
  });

  it('registers every authored prop by name with finite world bounds', () => {
    const group = buildDressing();
    for (const p of DRESSING) {
      const marker = group.getObjectByName(`prop-${p.id}`);
      expect(marker, `prop-${p.id} is missing from the scene graph`).toBeTruthy();
      expect(marker!.userData.kind).toBe(p.kind);

      const box = marker!.userData.aabb as Aabb;
      for (const v of [box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z]) {
        expect(Number.isFinite(v)).toBe(true);
      }
      expect(box.max.x).toBeGreaterThan(box.min.x);
      expect(box.max.y).toBeGreaterThan(box.min.y);
      expect(box.max.z).toBeGreaterThan(box.min.z);
    }
  });

  it('keeps each bounding box inside the room, or in the street strip', () => {
    const group = buildDressing();
    for (const p of DRESSING) {
      const marker = group.getObjectByName(`prop-${p.id}`)!;
      const box = marker.userData.aabb as Aabb;
      const support = marker.userData.support as string;

      if (support === 'floor' && p.z >= ROOM.maxZ) {
        // Outdoor dressing: on the pavement, in front of the shopfront.
        expect(box.min.z).toBeGreaterThanOrEqual(ROOM.maxZ - 0.01);
        expect(box.max.z).toBeLessThanOrEqual(ROOM.maxZ + 2.2);
        expect(box.min.x).toBeGreaterThan(ROOM.minX);
        expect(box.max.x).toBeLessThan(ROOM.maxX);
      } else {
        // The security grille is mounted over the doorway, so a ceiling prop may
        // straddle the front wall by its housing depth.
        const pad = support === 'ceiling' ? 0.45 : 0.001;
        expect(insideRoomXZ(box, pad), `${p.id} pokes through a wall`).toBe(true);
      }

      if (support === 'counter') {
        // Sits on the 1.27 m slab, not embedded in it.
        expect(box.min.y).toBeGreaterThanOrEqual(1.26);
      }
      if (support === 'ceiling') {
        expect(box.min.y).toBeGreaterThan(2.0);
        expect(box.max.y).toBeLessThanOrEqual(3.2);
      }
    }
  });

  it('keeps the new pot, carton and cylinder bases off the walkable floor', () => {
    const group = buildDressing();
    const solid = new Set(['plant', 'carton', 'cylinder', 'dispenser']);
    for (const p of DRESSING) {
      if (!solid.has(p.kind) || (p.support ?? 'floor') !== 'floor') continue;
      const marker = group.getObjectByName(`prop-${p.id}`)!;
      const base = marker.userData.base as Aabb;
      expect(overlapsWalkable(base), `${p.id} base blocks the player`).toBe(false);
    }
  });

  it('authors three leafy plants, a four-blade fan and five pieces of wall paper', () => {
    const group = buildDressing();
    const plants = DRESSING.filter((p) => p.kind === 'plant');
    expect(plants).toHaveLength(3);
    for (const p of plants) {
      const leaves = group.getObjectByName(`prop-${p.id}`)!.userData.leaves as number;
      expect(leaves).toBeGreaterThanOrEqual(8);
      expect(leaves).toBeLessThanOrEqual(12);
    }

    const fan = DRESSING.find((p) => p.kind === 'fan')!;
    expect(group.getObjectByName(`prop-${fan.id}`)!.userData.blades).toBe(4);

    const posters = DRESSING.filter((p) => p.kind === 'poster');
    const calendars = DRESSING.filter((p) => p.kind === 'calendar');
    expect(posters).toHaveLength(4);
    expect(calendars).toHaveLength(1);
    // Every piece of wall paper samples a different cell, so the atlas is shared
    // without two posters printing the same artwork.
    const cells = [...posters, ...calendars].map((p) => p.cell);
    expect(new Set(cells).size).toBe(5);

    const cartons = DRESSING.filter((p) => p.kind === 'carton');
    const cylinders = DRESSING.filter((p) => p.kind === 'cylinder');
    expect(cartons).toHaveLength(2);
    expect(cylinders).toHaveLength(1);
    // The two cartons are a stack, not duplicates in the same spot.
    expect(cartons[1].lift).toBeGreaterThan(0.4);
  });

  it('merges into the same 17 draw calls with the third pass', () => {
    const group = buildDressing();
    // 67 props; an unmerged kit would be 67+ meshes and 67+ draws. 17 is still the
    // material-bucket ceiling (six families, sixteen colour pairs, one atlas) and
    // the third pass had to fit under it rather than raise it: all eighteen props
    // were authored on family/colour pairs the dressing already owned.
    expect(dressingDrawCalls(group)).toBeLessThanOrEqual(17);
    // Budget raised from 16k when the prop count went 49 -> 67: 24k keeps the
    // per-prop average where it was (~330 triangles) and still fails loudly if a
    // future prop ships a high-segment cylinder or an unsmoothed sphere by
    // accident. Draw calls are the phone's budget; this is a tripwire.
    expect(dressingTriangles(group)).toBeLessThan(24000);
  });

  it('folds the family colour buckets into one draw each without moving a triangle', () => {
    const group = buildDressing();
    const beforeMeshes = dressingDrawCalls(group);
    const beforeTris = dressingTriangles(group);
    const stats = flattenStaticMaterials(group);
    const after = dressingDrawCalls(group);

    // Sixteen colour buckets become one per family (plus the textures, glass and
    // the lamp, which are deliberately left alone).
    expect(stats.before).toBeGreaterThan(10);
    expect(after).toBeLessThan(beforeMeshes);
    expect(after).toBeLessThanOrEqual(10);
    // The merge re-orders vertices, never adds or drops a triangle.
    expect(dressingTriangles(group)).toBe(beforeTris);

    // Colour moved into the vertex slot: one white family material, colour per
    // vertex. If a merged mesh still carried its colour on the material, every
    // prop in that family would render in the first prop's colour.
    let merged = 0;
    group.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh || !mesh.userData.flattened) return;
      merged++;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      expect(mat.color.getHex()).toBe(0xffffff);
      expect(mat.vertexColors).toBe(true);
      expect(mesh.geometry.getAttribute('color')).toBeTruthy();
    });
    expect(merged).toBe(stats.after);
  });

  it('turns the wall clock hands without adding a mesh', () => {
    const group = buildDressing();
    const hands = group.userData.clockHands as Array<{
      role: string;
      mesh: { geometry: { getAttribute: (n: string) => { array: ArrayLike<number> } } };
      start: number;
      count: number;
      rest: Float32Array;
      pivot: { x: number; y: number };
    }>;
    expect(hands.map((h) => h.role).sort()).toEqual(['hour', 'minute']);
    // The hands live inside a merged bucket; if they were their own meshes the
    // draw-call ceiling above would already have caught it, so assert the range
    // actually belongs to a bigger buffer.
    for (const hand of hands) {
      const total = hand.mesh.geometry.getAttribute('position').array.length / 3;
      expect(total).toBeGreaterThan(hand.count * 4);
      expect(hand.count).toBeGreaterThan(8);
    }

    // Quarter past three, so both hands have somewhere to go: at an exact hour
    // the minute hand is correct to stay put.
    const before = Float32Array.from(hands[1].rest);
    applyClockHour(group, 3.25);
    const pos = hands[1].mesh.geometry.getAttribute('position').array;
    let moved = 0;
    for (let i = 0; i < hands[1].count * 3; i++) {
      if (Math.abs(pos[hands[1].start * 3 + i] - before[i]) > 1e-4) moved++;
    }
    expect(moved).toBeGreaterThan(hands[1].count);

    // Every hand vertex has to stay on the dial: the minute hand reaches 0.215 m
    // from the pin, so nothing may drift outside a 0.26 m radius of the pivot.
    const { x: px, y: py } = hands[1].pivot;
    for (let i = 0; i < hands[1].count; i++) {
      const x = pos[(hands[1].start + i) * 3];
      const y = pos[(hands[1].start + i) * 3 + 1];
      expect(Math.hypot(x - px, y - py)).toBeLessThan(0.26);
    }

    // 8am at the door, 9pm at close, and the hands are back where they started at
    // the end of the twelve-hour dial.
    expect(clockHourForDay(0)).toBe(8);
    expect(clockHourForDay(1)).toBe(21);
    applyClockHour(group, 12);
    const back = hands[1].mesh.geometry.getAttribute('position').array;
    for (let i = 0; i < hands[1].count * 3; i++) {
      expect(Math.abs(back[hands[1].start * 3 + i] - before[i])).toBeLessThan(0.02);
    }
  });

  it('keeps the boot texture set under 20 MB', () => {
    expect(textureMemoryMB()).toBeLessThanOrEqual(20);
    // The poster atlas is the reason the shop's paper fits: assert it is declared
    // once, wide enough for the paper column, and that no per-poster sheet exists.
    // Third pass: 2 columns -> 3 (576x768) so the biro price list, the chalkboard
    // and the taped notice share the atlas instead of adding a texture file.
    const atlas = TEXTURE_MANIFEST.filter((t) => t.name === 'poster-atlas');
    expect(atlas).toHaveLength(1);
    expect(atlas[0].width).toBe(576);
    expect(atlas[0].height).toBe(768);
    expect(TEXTURE_MANIFEST.some((t) => t.name.startsWith('poster-') && t.name !== 'poster-atlas')).toBe(false);
  });

  it('puts the working paper in the shared atlas, not on new sheets', () => {
    // Every printed prop must carry a cell in the one atlas: a face with no cell
    // samples cell 0 and quietly prints a second malaria poster.
    const printed = DRESSING.filter((p) => PRINTED_KINDS.includes(p.kind));
    expect(printed.length).toBeGreaterThanOrEqual(9);
    for (const p of printed) {
      expect(p.cell, `${p.id} has no atlas cell`).toBeTypeOf('number');
    }
    // Nine pieces of paper, eight distinct cells: the two biro lists are the same
    // sheet photographed twice, which is what a price list is.
    expect(new Set(printed.map((p) => p.cell)).size).toBeGreaterThanOrEqual(8);
  });

  it('emits no NaN vertices', () => {
    const group = buildDressing();
    group.traverse((child) => {
      const mesh = child as { isMesh?: boolean; geometry?: { getAttribute: (n: string) => { array: ArrayLike<number> } } };
      if (!mesh.isMesh || !mesh.geometry) return;
      const pos = mesh.geometry.getAttribute('position');
      for (let i = 0; i < pos.array.length; i++) {
        expect(Number.isFinite(pos.array[i])).toBe(true);
      }
    });
  });
});
