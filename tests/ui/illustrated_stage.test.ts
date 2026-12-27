import { describe, expect, it } from 'vitest';
import {
  computeRoomPath,
  computeStageDrawRect,
  isBlockedFloor,
  ROOM_BOUNDS,
  ROOM_ZONES,
  roomToUV,
  uvToRoom,
} from '../../src/ui/sim3d/IllustratedStage';

describe('IllustratedStage floor geometry and pathfinding', () => {
  it('inverts roomToUV via uvToRoom across the entire interior floor', () => {
    for (let gx = 0.15; gx <= 0.95; gx += 0.16) {
      for (let gy = 0.18; gy <= 0.82; gy += 0.16) {
        const uv = roomToUV(gx, gy);
        const back = uvToRoom(uv.u, uv.v);
        expect(back.gx).toBeCloseTo(gx, 3);
        expect(back.gy).toBeCloseTo(gy, 3);
      }
    }
  });

  it('blocks counter, raffia basket, waiting chairs, and solid wall segments while keeping doorway open', () => {
    // Solid obstacles
    expect(isBlockedFloor(0.47, 0.35)).toBe(true); // dispensing counter
    expect(isBlockedFloor(0.37, 0.67)).toBe(true); // raffia basket
    expect(isBlockedFloor(0.78, 0.72)).toBe(true); // plastic waiting chairs
    expect(isBlockedFloor(0.94, 0.25)).toBe(true); // solid front-right wall above doorway
    expect(isBlockedFloor(0.94, 0.72)).toBe(true); // solid front-right wall below doorway

    // Open doorway threshold & every interactive zone center must be walkable
    expect(isBlockedFloor(0.94, 0.53)).toBe(false);
    for (const z of ROOM_ZONES) {
      expect(isBlockedFloor(z.gx, z.gy), `zone ${z.id} must be walkable`).toBe(false);
    }
  });

  it('routes obstacle-free paths between every pair of ROOM_ZONES', () => {
    for (const from of ROOM_ZONES) {
      for (const to of ROOM_ZONES) {
        const path = computeRoomPath(from.gx, from.gy, to.gx, to.gy);
        expect(path.length).toBeGreaterThanOrEqual(1);

        const last = path[path.length - 1];
        expect(Math.hypot(last.gx - to.gx, last.gy - to.gy)).toBeLessThan(0.05);

        let px = from.gx;
        let py = from.gy;
        for (const wp of path) {
          expect(wp.gx).toBeGreaterThanOrEqual(ROOM_BOUNDS.minGx - 0.001);
          expect(wp.gx).toBeLessThanOrEqual(ROOM_BOUNDS.maxGx + 0.001);
          expect(wp.gy).toBeGreaterThanOrEqual(ROOM_BOUNDS.minGy - 0.001);
          expect(wp.gy).toBeLessThanOrEqual(ROOM_BOUNDS.maxGy + 0.001);

          const steps = 16;
          for (let i = 1; i < steps; i++) {
            const t = i / steps;
            const sx = px + (wp.gx - px) * t;
            const sy = py + (wp.gy - py) * t;
            expect(
              isBlockedFloor(sx, sy),
              `path ${from.id}->${to.id} hit obstacle at (${sx.toFixed(3)}, ${sy.toFixed(3)})`
            ).toBe(false);
          }
          px = wp.gx;
          py = wp.gy;
        }
      }
    }
  });

  it('snaps destinations clicked inside blocked obstacles to a valid walkable floor point', () => {
    const path = computeRoomPath(0.35, 0.36, 0.47, 0.35); // clicked middle of solid counter
    const end = path[path.length - 1];
    expect(isBlockedFloor(end.gx, end.gy)).toBe(false);
  });

  it('frames the 16:9 diorama inside the unobstructed stage window on portrait and mobile landscape', () => {
    const aspect = 1344 / 756;

    // Mobile Portrait (390x664 with 78px top HUD and 290px bottom console deck -> 296px stage window)
    const portrait = computeStageDrawRect(390, 664, aspect, 1.0, 0.5, 0.52, {
      top: 78,
      right: 0,
      bottom: 290,
      left: 0,
    });
    // Shows >=78% of the full room width (never cropped to a 26% vertical sliver!)
    expect(390 / portrait.w).toBeGreaterThanOrEqual(0.75);
    // Stage sits strictly inside/aligned with the upper stage window (above the bottom console deck)
    expect(portrait.y).toBeGreaterThanOrEqual(78 - 2);
    expect(portrait.y + portrait.h).toBeLessThanOrEqual(664 - 290 + 2);

    // Mobile Landscape (844x390 with 38px top bar and 300px right-thumb side panel)
    const landscape = computeStageDrawRect(844, 390, aspect, 1.0, 0.5, 0.52, {
      top: 38,
      right: 300,
      bottom: 0,
      left: 0,
    });
    // Full height fits cleanly below the 38px top bar and covers the left 544px stage window
    expect(landscape.h).toBeCloseTo(352, 0);
    expect(landscape.y).toBeCloseTo(38, 0);
    expect(544 / landscape.w).toBeGreaterThanOrEqual(0.84);

    // Compact Browser-Chrome Mobile Landscape (740x320 with 36px top bar and 270px side panel)
    const tightLandscape = computeStageDrawRect(740, 320, aspect, 1.0, 0.5, 0.52, {
      top: 36,
      right: 270,
      bottom: 0,
      left: 0,
    });
    expect(tightLandscape.h).toBeCloseTo(284, 0);
    expect(tightLandscape.y).toBeCloseTo(36, 0);
    expect(470 / tightLandscape.w).toBeGreaterThanOrEqual(0.90);
  });
});
