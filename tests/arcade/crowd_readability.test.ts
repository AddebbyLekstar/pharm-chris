import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ArcadeCustomer } from '../../src/ui/arcade/ArcadeCustomer';
import { characterSprite } from '../../src/ui/arcade/kit/charSprite';
import { archetypeLook, customerLook, type CharacterLook } from '../../src/ui/arcade/kit/look';
import { lookKey, SpriteBatch } from '../../src/ui/arcade/kit/spriteBatch';
import type { CustomerArchetypeId } from '../../src/sim/types';

/**
 * The crowd has to answer three questions at 40-60 px, without a label:
 * who is this, how long have I got, and who is next. These tests pin the drawing
 * vocabulary, the fuse colours and the fact that all of it stays in the one draw.
 */

const data = (id: string) => ({
  id,
  name: id,
  title: 'x',
  avatarKey: 'arcade',
  initialQuote: '',
  symptoms: [],
  symptomLabel: '',
  matchedProductIds: ['prd_malaguard_forte'],
  budget: 1000,
  mood: 'Patient',
  patienceMax: 12,
  preferredPayment: 'cash',
  dialogue: { fairPrice: [], overpriced: [], wrongProduct: [], exceedsBudget: [] },
}) as never;

const lookFor = (archetype: CustomerArchetypeId, id = `cust_${archetype}_probe`): CharacterLook =>
  customerLook({ id } as never, archetype);

const ARCHETYPES: CustomerArchetypeId[] = ['student', 'mama', 'runner', 'aunty'];

const camera = (): THREE.PerspectiveCamera => {
  const cam = new THREE.PerspectiveCamera(32, 390 / 844, 0.1, 100);
  cam.position.set(8, 12, 13);
  cam.lookAt(0, 1, 1);
  cam.updateMatrixWorld();
  return cam;
};

const quadWidth = (batch: SpriteBatch, quad: number): number => {
  const position = batch.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  const v = quad * 4;
  const bl = new THREE.Vector3(position.getX(v), position.getY(v), position.getZ(v));
  const br = new THREE.Vector3(position.getX(v + 1), position.getY(v + 1), position.getZ(v + 1));
  return bl.distanceTo(br);
};

const quadColor = (batch: SpriteBatch, quad: number): THREE.Color => {
  const attr = batch.mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
  return new THREE.Color(attr.getX(quad * 4), attr.getY(quad * 4), attr.getZ(quad * 4));
};

describe('archetype silhouettes', () => {
  it('gives each archetype a different shape, not a different filter', () => {
    const student = lookFor('student');
    const mama = lookFor('mama');
    const runner = lookFor('runner');
    const aunty = lookFor('aunty');

    // Student: slim, backpack, phone.
    expect(student.carry).toBe('backpack');
    expect(student.phone).toBe(true);
    expect(student.build).toBeLessThan(0.95);

    // Mama: wrapper, head tie, children at the hem.
    expect(mama.outfit).toBe('wrapper');
    expect(mama.headpiece).toBe('headwrap');
    expect(mama.children).toBeGreaterThanOrEqual(1);

    // Runner: shirt, folder or phone, leaning in.
    expect(runner.outfit).toBe('shirt');
    expect(runner.posture.lean).toBeGreaterThan(4);
    expect(runner.carry === 'folder' || runner.phone).toBe(true);

    // Aunty: gele, the fullest frame, handbag, shades.
    expect(aunty.headpiece).toBe('gele');
    expect(aunty.carry).toBe('handbag');
    expect(aunty.shades).toBe(true);
    expect(aunty.build).toBeGreaterThan(student.build + 0.15);

    // The four silhouettes are distinct on the thing the atlas keys on.
    const keys = new Set([student, mama, runner, aunty].map(lookKey));
    expect(keys.size).toBe(4);
  });

  it('draws the props into the same SVG, so they cost no extra draw', () => {
    const student = characterSprite(lookFor('student'), { width: 128 }).svg;
    expect(student).toContain('data-part="backpack"');
    expect(student).toContain('data-part="phone"');

    const mama = characterSprite(lookFor('mama'), { width: 128 }).svg;
    expect(mama).toContain('data-part="child"');

    const aunty = characterSprite(lookFor('aunty'), { width: 128 }).svg;
    expect(aunty).toContain('data-part="handbag"');
    expect(aunty).toContain('data-lens="shade"');
  });

  it('is deterministic for a given person and archetype', () => {
    for (const archetype of ARCHETYPES) {
      const a = lookFor(archetype, `cust_${archetype}_stable`);
      const b = lookFor(archetype, `cust_${archetype}_stable`);
      expect(lookKey(a)).toBe(lookKey(b));
    }
  });

  it('varies within an archetype, so a queue is a crowd not a uniform', () => {
    const builds = new Set(
      Array.from({ length: 8 }, (_, i) => lookFor('aunty', `cust_aunty_${i}`).build),
    );
    expect(builds.size).toBeGreaterThan(1);
  });

  it('leaves the authored story cast alone when no archetype is known', () => {
    const look = customerLook({ id: 'cust_mama_ngozi' } as never);
    expect(look.children ?? 0).toBe(0);
    expect(look.carry ?? 'none').toBe('none');
  });
});

describe('patience in the batch', () => {
  const customer = (
    id: string,
    patience: number,
    patienceMax: number,
    archetype: CustomerArchetypeId = 'student',
  ): ArcadeCustomer => {
    const c = new ArcadeCustomer(data(id), 0, { archetype, patience, patienceMax });
    c.mesh.position.copy(c.targetPosition);
    c.state = 'serving';
    c.update(0.0001);
    return c;
  };

  it('drains the bar and shifts ochre to brick in the last 30%', () => {
    const calm = customer('cust_calm', 16, 18);
    const hot = customer('cust_hot', 1, 18);
    const batch = new SpriteBatch(16);
    batch.sync([calm]);
    batch.update(camera(), 0);

    const trackQuad = 16;
    const fillQuad = 17;
    const calmColour = quadColor(batch, fillQuad);
    const calmWidth = quadWidth(batch, fillQuad);
    const trackWidth = quadWidth(batch, trackQuad);

    expect(calmWidth).toBeLessThan(trackWidth);
    // Ochre: red clearly above green.
    expect(calmColour.r).toBeGreaterThan(calmColour.g + 0.1);

    batch.sync([hot]);
    batch.update(camera(), 0);
    const hotColour = quadColor(batch, fillQuad);
    const hotWidth = quadWidth(batch, fillQuad);

    expect(hotWidth).toBeLessThan(calmWidth);
    // Brick: greener/less yellow than calm ochre, and red still dominant.
    expect(hotColour.g).toBeLessThan(calmColour.g);
    expect(hotColour.r).toBeGreaterThan(hotColour.b + 0.2);
    expect(calm.patienceRatio).toBeGreaterThan(hot.patienceRatio);
  });

  it('reads the same fuse the economy wrote, and turns its shoulder at 1.2 s', () => {
    const c = customer('cust_fuse', 3, 18);
    expect(c.walkOutSoon).toBe(false);
    c.setPatience(0.6, 18);
    expect(c.walkOutSoon).toBe(true);
    expect(c.walkOutProgress).toBeCloseTo(0.5, 5);

    const calm = customer('cust_calm_2', 9, 18);
    const batch = new SpriteBatch(16);
    batch.sync([c]);
    batch.update(camera(), 0);
    const turning = quadWidth(batch, 0);
    batch.sync([calm]);
    batch.update(camera(), 0);
    const square = quadWidth(batch, 0);
    expect(turning).toBeLessThan(square * 0.85);
  });

  it('hides the bar for a customer the sim never gave a fuse', () => {
    const c = new ArcadeCustomer(data('cust_no_fuse'), 0, { patience: 0, patienceMax: 0 });
    c.state = 'queued';
    const batch = new SpriteBatch(16);
    batch.sync([c]);
    batch.update(camera(), 0);
    expect(quadWidth(batch, 17)).toBe(0);
  });

  it('puts an ochre ring on the floor under the person being served', () => {
    const c = customer('cust_ring', 10, 18);
    const batch = new SpriteBatch(16);
    batch.sync([c]);
    batch.update(camera(), 0);

    const position = batch.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const ringStart = 64 * 4;
    let flat = 0;
    for (let q = 0; q < 12; q++) {
      const v = ringStart + q * 4;
      if (Math.abs(position.getY(v) - 0.02) < 1e-6) flat++;
    }
    expect(flat).toBe(12);
    expect(quadColor(batch, 64).r).toBeGreaterThan(0.6);
  });

  it('points at the next customer, not at the one being served', () => {
    const first = customer('cust_first', 10, 18);
    const second = new ArcadeCustomer(data('cust_second'), 1, {
      archetype: 'mama',
      patience: 8,
      patienceMax: 12,
    });
    second.mesh.position.copy(second.targetPosition);
    second.state = 'queued';
    second.update(0.0001);

    const batch = new SpriteBatch(16);
    batch.sync([first, second]);
    batch.update(camera(), 0);
    // Pointer quads are 16*2 after the bars; only the second customer gets one.
    expect(quadWidth(batch, 48)).toBe(0);
    expect(quadWidth(batch, 49)).toBeGreaterThan(0.05);
  });
});
