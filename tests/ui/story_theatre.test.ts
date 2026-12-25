import { describe, expect, it } from 'vitest';
import {
  DAY1_OPENING_BEAT,
  evaluateBoardAudit,
  PORTRAIT_PATHS,
  visitorPlacementFor,
} from '../../src/ui/sim3d/StoryTheatre';
import { isBlockedFloor } from '../../src/ui/sim3d/IllustratedStage';
import { StorySpeaker } from '../../src/sim/story';

describe('StoryTheatre cast visitors, opening beat, and board audits', () => {
  it('defines a Day 1 Cold Open with Sade speaking and two opening stances', () => {
    expect(DAY1_OPENING_BEAT.day).toBe(1);
    expect(DAY1_OPENING_BEAT.speaker).toBe('sade');
    expect(DAY1_OPENING_BEAT.body.length).toBeGreaterThanOrEqual(3);
    expect(DAY1_OPENING_BEAT.choices?.length).toBe(2);
  });

  it('maps every story speaker to a portrait path and places visiting cast on walkable floor', () => {
    const speakers: StorySpeaker[] = [
      'chris',
      'sade',
      'chidi',
      'bankole',
      'dele',
      'danjuma',
      'okonkwo',
      'narrator',
    ];
    for (const sp of speakers) {
      expect(PORTRAIT_PATHS[sp]).toBeTruthy();
      const vis = visitorPlacementFor(sp);
      if (vis) {
        expect(isBlockedFloor(vis.gx, vis.gy), `visitor ${sp} stood on blocked obstacle`).toBe(false);
      }
    }
    expect(visitorPlacementFor('chidi')?.label).toContain('CHIDI');
    expect(visitorPlacementFor('danjuma')?.label).toContain('DANJUMA');
    expect(visitorPlacementFor('sade')).toBeNull();
  });

  it('evaluates clean, cited, and second-strike sealed Pharmacy Board audits accurately', () => {
    const clean = evaluateBoardAudit({
      day: 15,
      fridgeTemp: 4.2,
      unprescribedRxSold: 0,
      counterfeitAccepted: 0,
      existingViolations: 0,
    });
    expect(clean.passed).toBe(true);
    expect(clean.fine).toBe(0);
    expect(clean.trustDelta).toBeGreaterThan(0);
    expect(clean.sealed).toBe(false);
    expect(clean.checks.every((c) => c.pass)).toBe(true);

    const strike1 = evaluateBoardAudit({
      day: 15,
      fridgeTemp: 4.5,
      unprescribedRxSold: 2,
      counterfeitAccepted: 0,
      existingViolations: 0,
    });
    expect(strike1.passed).toBe(false);
    expect(strike1.fine).toBe(65_000);
    expect(strike1.violationsCount).toBe(1);
    expect(strike1.sealed).toBe(false);

    const strike2 = evaluateBoardAudit({
      day: 25,
      fridgeTemp: 9.4,
      unprescribedRxSold: 0,
      counterfeitAccepted: 1,
      existingViolations: 1,
    });
    expect(strike2.passed).toBe(false);
    expect(strike2.fine).toBe(160_000);
    expect(strike2.sealed).toBe(true);
  });
});
