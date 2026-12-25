import { describe, expect, it } from 'vitest';
import { StoreRun } from '../../src/sim/progression';
import { STORY_BEATS } from '../../src/sim/story';
import { DAY1_OPENING_BEAT } from '../../src/ui/sim3d/StoryTheatre';
import { buildDialogueTurns } from '../../src/ui/sim3d/StoryScripts';
import {
  applyStoryChoiceToCast,
  createSocialState,
  recordRegularInteraction,
  regularLoyaltyBadge,
  standingLabelFor,
} from '../../src/ui/sim3d/RegularsMemory';

describe('Milestone A & B: Regulars memory, cast standings, and two-way StoryScripts', () => {
  it('never assigns male customer names to female-only archetypes (aunty / mama)', () => {
    const run = StoreRun.create({ seed: 12345 });
    const maleNames = new Set(['Emeka', 'Baba Ibrahim', 'Alabi', 'Bayo Driver']);
    for (let i = 0; i < 80; i++) {
      run.tick(1);
      for (const c of run.queue) {
        if (c.archetype === 'aunty' || c.archetype === 'mama') {
          expect(maleNames.has(c.name), `${c.name} should never roll archetype ${c.archetype}`).toBe(false);
        }
      }
      if (run.queue.length > 0) run.resolveCounterTriage('dispense');
    }
  });

  it('tracks Bode Thomas regulars affinity and upgrades loyalty badges + POS trust', () => {
    const social = createSocialState();
    expect(regularLoyaltyBadge(social.regulars['Emeka'])).toBeNull();

    recordRegularInteraction(social, 'Emeka', 'kind'); // affinity 4, visits 1
    const known = regularLoyaltyBadge(social.regulars['Emeka']);
    expect(known?.label).toBe('★ KNOWN NEIGHBOUR');
    expect(known?.isTrustedForPos).toBe(true);

    recordRegularInteraction(social, 'Emeka', 'credit'); // affinity 8, visits 2
    const loyal = regularLoyaltyBadge(social.regulars['Emeka']);
    expect(loyal?.label).toBe('♥ LOYAL REGULAR');
    expect(loyal?.tipBonusPct).toBe(8);
  });

  it('updates per-character cast standings based on story choices', () => {
    const social = createSocialState();
    const okonkwoBefore = social.castScores.okonkwo;
    applyStoryChoiceToCast(social, 'collector_call', 'pay');
    expect(social.castScores.okonkwo).toBeGreaterThan(okonkwoBefore);
    expect(social.castNotes.okonkwo).toContain('Day 10');

    applyStoryChoiceToCast(social, 'agency_sting', 'launch_sting');
    expect(standingLabelFor(social.castScores.danjuma)).toBe('ALLY');
    expect(standingLabelFor(social.castScores.dele)).toBe('HOSTILE');
  });

  it('builds two-way Chris <-> Cast scripts with dynamic choice echoes across all story beats', () => {
    const baseCtx = {
      day: 1,
      debt: 4_200_000,
      trust: 50,
      clues: 0,
      sadePromise: 1,
      collectorPaid: 10,
      rivalOpen: true,
      agencyRaidCompleted: false,
    };

    // Day 1 Cold Open has Chris speaking back to Sade
    const openTurns = buildDialogueTurns(DAY1_OPENING_BEAT, baseCtx);
    expect(openTurns.some((t) => t.speaker === 'chris')).toBe(true);
    expect(openTurns.some((t) => t.speaker === 'sade')).toBe(true);

    // Every canonical beat produces >= 2 turns
    for (const beat of STORY_BEATS) {
      const turns = buildDialogueTurns(beat, { ...baseCtx, day: beat.day });
      expect(turns.length).toBeGreaterThanOrEqual(2);
    }

    // Echo test: Day 16 Chidi & Day 27 Okonkwo reflect Day 10 payment vs stall
    const beat16 = STORY_BEATS.find((b) => b.id === 'interest_due')!;
    const paid16 = buildDialogueTurns(beat16, { ...baseCtx, collectorPaid: 10 });
    const stalled16 = buildDialogueTurns(beat16, { ...baseCtx, collectorPaid: 0 });
    expect(paid16[0].text).not.toBe(stalled16[0].text);
    expect(paid16[0].text).toContain('honoured');
    expect(stalled16[0].text).toContain('stall');

    // Echo test: Day 19 Sade recalls Day 2 promise
    const beat19 = STORY_BEATS.find((b) => b.id === 'fifth_line_truth')!;
    const stay19 = buildDialogueTurns(beat19, { ...baseCtx, sadePromise: 1 });
    const leave19 = buildDialogueTurns(beat19, { ...baseCtx, sadePromise: 2 });
    expect(stay19[2].text).not.toBe(leave19[2].text);
    expect(stay19[2].text).toContain('promised');
  });
});
