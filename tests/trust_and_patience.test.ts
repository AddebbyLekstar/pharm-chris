import { describe, it, expect } from 'vitest';
import { RUN_CONFIG, StoreRun } from '../src/sim/progression';

describe('trust has teeth, patience has a warmup', () => {
  it('slows arrivals when trust is gone instead of only cutting prices', () => {
    const run = StoreRun.create();
    const atStart = run.spawnInterval;

    (run.state as unknown as { trust: number }).trust = 0;
    const atZero = run.spawnInterval;

    (run.state as unknown as { trust: number }).trust = 100;
    const atFull = run.spawnInterval;

    expect(atZero).toBeGreaterThan(atStart);
    expect(atStart).toBeGreaterThan(atFull);
    // The documented slope: 1 / trustSpawnFloor at zero trust.
    expect(atZero / atFull).toBeCloseTo(1 / RUN_CONFIG.trustSpawnFloor, 2);
  });

  it('gives a customer 18 seconds before they give up, not 12', () => {
    const run = StoreRun.create();
    expect(run.peekDemand().patienceMax).toBe(18);
  });

  it('freezes patience for the opening seconds of a day', () => {
    const run = StoreRun.create();
    // Wait for the first arrival (spawn interval is ~7.5 s at 50 trust).
    for (let i = 0; i < 120 && run.queue.length === 0; i++) run.tick(0.1);
    expect(run.queue.length).toBeGreaterThan(0);

    run.endDay(); // day 2 opens with the leftover customer still queued
    const patienceBefore = run.queue[0].patience;
    const trustBefore = run.trust;

    for (let i = 0; i < Math.floor(RUN_CONFIG.patienceWarmupSeconds / 0.1) - 2; i++) run.tick(0.1);

    expect(run.queue[0].patience).toBeCloseTo(patienceBefore, 3);
    expect(run.trust).toBe(trustBefore);
  });
});
