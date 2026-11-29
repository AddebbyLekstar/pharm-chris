import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { ROOM, UPGRADE_PADS, WALKABLE } from '../../src/ui/arcade/layout';
import { ArcadePlayer } from '../../src/ui/arcade/ArcadePlayer';

/**
 * The licence and expansion pads used to sit at |x| = 5.0 — outside the 8.4 m
 * room (walls at ±4.2) and 1.4 m past the walkable edge — so the player clamped at
 * (-3.6, 3.9) and could never stand on them. This test walks to every pad centre
 * and fails if the clamp stops the player short.
 */
describe('upgrade pad placement', () => {
  it('keeps every pad centre inside the walkable floor', () => {
    for (const pad of UPGRADE_PADS) {
      expect(pad.x).toBeGreaterThanOrEqual(WALKABLE.minX);
      expect(pad.x).toBeLessThanOrEqual(WALKABLE.maxX);
      expect(pad.z).toBeGreaterThanOrEqual(WALKABLE.minZ);
      expect(pad.z).toBeLessThanOrEqual(WALKABLE.maxZ);
    }
  });

  it('keeps every pad ring inside the room walls', () => {
    for (const pad of UPGRADE_PADS) {
      expect(pad.x - pad.radius).toBeGreaterThanOrEqual(ROOM.minX);
      expect(pad.x + pad.radius).toBeLessThanOrEqual(ROOM.maxX);
      expect(pad.z - pad.radius).toBeGreaterThanOrEqual(ROOM.minZ);
      expect(pad.z + pad.radius).toBeLessThanOrEqual(ROOM.maxZ);
    }
  });

  it('lets the player actually stand on each pad centre', () => {
    for (const pad of UPGRADE_PADS) {
      const player = new ArcadePlayer({ bounds: WALKABLE });
      const target = new THREE.Vector3(pad.x, 0, pad.z);
      const dir = new THREE.Vector2();

      for (let i = 0; i < 600; i++) {
        dir.set(target.x - player.position.x, target.z - player.position.z);
        if (dir.length() < 0.05) break;
        dir.normalize();
        player.update(1 / 60, dir);
      }

      expect(player.position.distanceTo(target)).toBeLessThan(0.2);
    }
  });
});
