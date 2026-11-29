import { describe, expect, test, vi } from 'vitest';
import * as THREE from 'three';
import { buildCharacterRig } from '../../src/ui/arcade/kit/characterRig';
import { HEADPIECES, customerLook, type CharacterLook } from '../../src/ui/arcade/kit/look';
import {
  PORTRAIT_AZIMUTH_DEG,
  PORTRAIT_AZIMUTH_SWING_DEG,
  PORTRAIT_DISTANCE,
  PORTRAIT_FOV,
  PORTRAIT_HEIGHT,
  PORTRAIT_WIDTH,
  PortraitStudio,
  applyExpression,
  buildPortraitScene,
  expressionForMood,
  portraitAzimuth,
  portraitCameraPosition,
  type PortraitExpression,
} from '../../src/ui/arcade/kit/portrait';
import type { CustomerMood } from '../../src/sim/types';
import type { Customer, Product } from '../../src/sim/types';
import { dialogueCardHtml } from '../../src/ui/arcade/DialogueModal';

/** A fixed look, so a failure is about the portrait and not about look derivation. */
const LOOK = customerLook({ id: 'mama-ngozi' });

const TRANSFORM_OF = (rig: ReturnType<typeof buildCharacterRig>, name: string) => {
  const mesh = rig.head.getObjectByName(name) as THREE.Mesh | undefined;
  if (!mesh) throw new Error(`rig has no part named ${name}`);
  return [
    mesh.position.x,
    mesh.position.y,
    mesh.position.z,
    mesh.rotation.x,
    mesh.rotation.y,
    mesh.rotation.z,
    mesh.scale.x,
    mesh.scale.y,
    mesh.scale.z,
  ];
};

const EXPRESSIONS: PortraitExpression[] = ['calm', 'skeptical', 'angry', 'worried'];

describe('portrait expressions', () => {
  test('every customer mood maps to one of the four expressions', () => {
    const moods: CustomerMood[] = ['Patient', 'Haggling', 'Dramatic', 'Hurried', 'Desperate'];
    for (const mood of moods) {
      expect(EXPRESSIONS).toContain(expressionForMood(mood));
    }
  });

  test('a dramatic customer reads angry, a desperate one worried, a patient one calm', () => {
    expect(expressionForMood('Dramatic')).toBe('angry');
    expect(expressionForMood('Desperate')).toBe('worried');
    expect(expressionForMood('Patient')).toBe('calm');
  });

  test('calm leaves the rig exactly as it was built', () => {
    const rig = buildCharacterRig(LOOK);
    const before = TRANSFORM_OF(rig, 'brow-left');
    applyExpression(rig, 'calm');
    expect(TRANSFORM_OF(rig, 'brow-left')).toEqual(before);
  });

  test('each expression moves the face, and no two expressions look the same', () => {
    const seen = new Map<string, string>();
    for (const expression of EXPRESSIONS) {
      const rig = buildCharacterRig(LOOK);
      const rest = TRANSFORM_OF(rig, 'brow-right');
      applyExpression(rig, expression);
      const [left, right, mouth] = [
        TRANSFORM_OF(rig, 'brow-left'),
        TRANSFORM_OF(rig, 'brow-right'),
        TRANSFORM_OF(rig, 'mouth'),
      ];
      if (expression !== 'calm') expect(right).not.toEqual(rest);
      const fingerprint = JSON.stringify([left, right, mouth]);
      expect(seen.has(fingerprint), `${expression} is indistinguishable from ${seen.get(fingerprint)}`).toBe(false);
      seen.set(fingerprint, expression);
    }
    expect(seen.size).toBe(EXPRESSIONS.length);
  });

  test('applying the same expression twice is the same as applying it once', () => {
    const once = buildCharacterRig(LOOK);
    applyExpression(once, 'angry');
    const twice = buildCharacterRig(LOOK);
    applyExpression(twice, 'angry');
    applyExpression(twice, 'angry');
    expect(TRANSFORM_OF(twice, 'brow-left')).toEqual(TRANSFORM_OF(once, 'brow-left'));
    expect(TRANSFORM_OF(twice, 'mouth')).toEqual(TRANSFORM_OF(once, 'mouth'));
  });
});

describe('portrait camera solve', () => {
  test('the framing is the spec close-up: 22 degree fov at four metres', () => {
    expect(PORTRAIT_FOV).toBe(22);
    expect(PORTRAIT_DISTANCE).toBe(4);
  });

  test('azimuth is clamped to the street-side arc, 45 degrees plus or minus 25', () => {
    expect(PORTRAIT_AZIMUTH_DEG).toBe(45);
    expect(PORTRAIT_AZIMUTH_SWING_DEG).toBe(25);
    expect(portraitAzimuth(45)).toBe(45);
    expect(portraitAzimuth(0)).toBe(20);
    expect(portraitAzimuth(90)).toBe(70);
    expect(portraitAzimuth(-12)).toBe(20);
    expect(portraitAzimuth(120)).toBe(70);
  });

  test('the camera sits four metres from the head, level with it, at the requested azimuth', () => {
    const target = new THREE.Vector3(1, 1.78, 2);
    const position = portraitCameraPosition(target, portraitAzimuth(30));
    const offset = position.clone().sub(target);

    expect(offset.length()).toBeCloseTo(PORTRAIT_DISTANCE, 6);
    expect(offset.y).toBeCloseTo(0, 6);
    expect((Math.atan2(offset.x, offset.z) * 180) / Math.PI).toBeCloseTo(30, 6);
  });
});

describe('portrait framing and face visibility', () => {
  const HIJAB: CharacterLook = {
    ...customerLook({ id: 'mama-ngozi' }),
    hair: 'headwrap',
    headpiece: 'hijab',
  };

  /** Name of the object the portrait camera actually sees at `part`'s origin. */
  const firstHitName = (
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    rig: ReturnType<typeof buildCharacterRig>,
    part: string
  ): string => {
    const mesh = rig.head.getObjectByName(part) as THREE.Mesh | undefined;
    if (!mesh) throw new Error(`rig has no part named ${part}`);
    const point = new THREE.Vector3();
    mesh.getWorldPosition(point);
    const raycaster = new THREE.Raycaster();
    raycaster.set(camera.position.clone(), point.clone().sub(camera.position).normalize());
    const hits = raycaster.intersectObjects(scene.children, true);
    return hits[0]?.object.name ?? '<nothing>';
  };

  test('no headpiece hides the brows or the mouth from the portrait camera', () => {
    // Expression is geometry on the brows and mouth. A headpiece in front of them
    // makes all four moods the same PNG, which is exactly what shipped for hijab.
    const looks = HEADPIECES.map((headpiece): CharacterLook => ({ ...HIJAB, headpiece }));
    for (const look of looks) {
      for (const azimuthDeg of [20, 45, 70]) {
        const { scene, camera, rig } = buildPortraitScene(look, 'angry', {
          width: PORTRAIT_WIDTH,
          height: PORTRAIT_HEIGHT,
          azimuthDeg,
        });
        camera.updateMatrixWorld(true);
        for (const part of ['brow-left', 'brow-right', 'mouth']) {
          const seen = firstHitName(scene, camera, rig, part);
          expect.soft(seen, `${look.headpiece} at ${azimuthDeg}deg: ${part} is hidden behind ${seen}`).toBe(part);
        }
      }
    }
  });

  test('the backdrop fills the frame, so no portrait ships with a transparent edge', () => {
    for (const azimuthDeg of [20, 45, 70]) {
      const { scene, camera } = buildPortraitScene(HIJAB, 'calm', {
        width: PORTRAIT_WIDTH,
        height: PORTRAIT_HEIGHT,
        azimuthDeg,
      });
      camera.updateMatrixWorld(true);
      const raycaster = new THREE.Raycaster();
      const corners: Array<[number, number]> = [
        [-1.02, -1.02],
        [1.02, -1.02],
        [-1.02, 1.02],
        [1.02, 1.02],
        [-1.02, 0],
        [1.02, 0],
      ];
      for (const [x, y] of corners) {
        raycaster.setFromCamera(new THREE.Vector2(x, y), camera);
        const hits = raycaster.intersectObjects(scene.children, true);
        expect(hits.length, `frame corner ${x},${y} at ${azimuthDeg}deg has no backdrop`).toBeGreaterThan(0);
      }
    }
  });
});

describe('portrait studio', () => {
  test('renders once per look and mood, then serves the cached image', () => {
    const render = vi.fn(() => 'data:image/png;base64,AAAA');
    const studio = new PortraitStudio({ render, width: 96, height: 120 });

    const first = studio.portraitFor(LOOK, 'Dramatic');
    const second = studio.portraitFor(LOOK, 'Dramatic');

    expect(first?.dataUrl).toBe('data:image/png;base64,AAAA');
    expect(second?.dataUrl).toBe(first?.dataUrl);
    expect(render).toHaveBeenCalledTimes(1);
  });

  test('a different mood is a different frame, not a cache hit', () => {
    const render = vi.fn(() => 'data:image/png;base64,AAAA');
    const studio = new PortraitStudio({ render, width: 96, height: 120 });

    studio.portraitFor(LOOK, 'Dramatic');
    studio.portraitFor(LOOK, 'Patient');

    expect(render).toHaveBeenCalledTimes(2);
  });

  test('no webgl is a fallback, not a crash: the card gets null', () => {
    const studio = new PortraitStudio({ render: () => null, width: 96, height: 120 });
    expect(studio.portraitFor(LOOK, 'Patient')).toBeNull();
    // A null render is not cached into a poisoned hit — the studio can be asked again.
    expect(studio.portraitFor(LOOK, 'Patient')).toBeNull();
  });

  test('the camera handed to the renderer is the solved close-up, not the play camera', () => {
    const seen: THREE.PerspectiveCamera[] = [];
    const studio = new PortraitStudio({
      render: (_scene, camera) => {
        seen.push(camera);
        return 'data:image/png;base64,BBBB';
      },
      width: 96,
      height: 120,
    });

    studio.portraitFor(LOOK, 'Haggling');

    expect(seen).toHaveLength(1);
    expect(seen[0].fov).toBe(PORTRAIT_FOV);
    expect(seen[0].isPerspectiveCamera).toBe(true);
  });
});

describe('dialogue card portrait slot', () => {
  const customer = {
    name: 'Mama Ngozi',
    title: 'Market trader',
    budget: 5000,
    initialQuote: 'Body dey hot me since yesterday.',
    mood: 'Patient',
    matchedProductIds: ['feverease'],
  } as unknown as Customer;
  const product = { id: 'feverease', name: 'FeverEase', baseRetail: 1200 } as unknown as Product;

  test('renders the portrait image when the device can rasterise one', () => {
    const html = dialogueCardHtml(customer, product, 1200, {
      dataUrl: 'data:image/png;base64,ZZZZ',
      expression: 'calm',
    });
    expect(html).toContain('data:image/png;base64,ZZZZ');
    expect(html).toContain('alt="Mama Ngozi"');
    expect(html).not.toContain('data-portrait="fallback"');
  });

  test('falls back to a monogram when it cannot, and still names the customer', () => {
    const html = dialogueCardHtml(customer, product, 1200, null);
    expect(html).not.toContain('<img');
    expect(html).toContain('data-portrait="fallback"');
    expect(html).toContain('MN');
  });
});
