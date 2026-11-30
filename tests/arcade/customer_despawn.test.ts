import { describe, it, expect, beforeEach } from 'vitest';
import * as THREE from 'three';
import { ArcadeCustomerQueue } from '../../src/ui/arcade/ArcadeCustomerQueue';
import { PharmacyShelves3D } from '../../src/ui/arcade/PharmacyShelves3D';
import { PharmChrisEngine } from '../../src/sim/engine';
import { DESPAWN_Z, EXIT_Z } from '../../src/ui/arcade/layout';

/**
 * Regression gate for the ghost-customer leak.
 *
 * Every customer that left the shop used to walk to ROOM.maxZ + 2.4 and never be
 * removed, because update() only despawned at ROOM.maxZ + 2.6. A day of play left
 * ~28 bodies in the scene; by day 5 there were 147 and the frame rate had fallen
 * from 34 fps to 12.6 fps. These tests fail if a customer can park short of its
 * own despawn line again.
 */
describe('customer despawn', () => {
  let queue: ArcadeCustomerQueue;
  let baseline: number;
  let initialCustomers: number;

  beforeEach(() => {
    const engine = new PharmChrisEngine();
    const shelves = new PharmacyShelves3D(engine.getAllProducts());
    queue = new ArcadeCustomerQueue({ engine, shelves, maxQueue: 5, autoSpawn: false });
    // initialSpawn = 2 customers, plus the batch layer that now always rides with
    // the queue (bodies in sprite mode, patience bars over rigs otherwise).
    baseline = queue.group.children.length;
    initialCustomers = queue.queueLength;
  });

  it('walks leaving customers past the despawn line, not onto it', () => {
    expect(EXIT_Z).toBeGreaterThan(DESPAWN_Z);
    const cust = queue.spawnCustomer()!;
    cust.setLeaving();
    expect(cust.targetPosition.z).toBe(EXIT_Z);
  });

  it('removes a leaving customer from the scene group', () => {
    const cust = queue.spawnCustomer()!;
    expect(queue.group.children.length).toBe(baseline + 1);

    cust.setLeaving();
    for (let i = 0; i < 120; i++) queue.update(0.1); // 12 s of walking

    expect(queue.group.children.length).toBe(baseline);
    expect(queue.queueLength).toBe(initialCustomers); // the untouched initial customers remain
  });

  it('despawns on the timeout even if a customer never moves', () => {
    const cust = queue.spawnCustomer()!;
    cust.setLeaving();
    // Freeze the mesh: a state machine bug must not leak a body for the session.
    cust.position.z = 3.0;
    cust.targetPosition.z = 3.0;

    for (let i = 0; i < 80; i++) queue.update(0.1);

    expect(queue.group.children.length).toBe(baseline);
  });

  it('never accumulates more bodies than the queue can hold', () => {
    for (let round = 0; round < 40; round++) {
      const cust = queue.spawnCustomer();
      if (cust) cust.setLeaving();
      // Half a second of walking: too short to reach the despawn line.
      for (let i = 0; i < 5; i++) queue.update(0.1);
    }

    expect(queue.group.children.length).toBeLessThanOrEqual(queue.maxQueue * 3 + 6);
  });
});
