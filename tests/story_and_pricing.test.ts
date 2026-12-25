import { describe, it, expect } from 'vitest';
import { PRICE_STANCE, RUN_CONFIG, StoreRun } from '../src/sim/progression';
import { beatForDay, STORY_BEATS } from '../src/sim/story';

/* eslint-disable @typescript-eslint/no-explicit-any */
const raw = (run: StoreRun) => run.state as any;

/** Put one known customer in the queue with stock behind them. */
function stage(run: StoreRun, seedCustomer = true): any {
  if (seedCustomer) {
    const c = run.peekDemand();
    raw(run).queue = [c];
    raw(run).shelves[c.category] = 40;
    return c;
  }
  return null;
}

describe('story beats drive the season', () => {
  it('opens the right card on the right day, once', () => {
    const run = StoreRun.create();
    raw(run).day = 2;
    expect(run.pendingStory?.id).toBe('sade_stays');
    run.ackStory('sade_stays', 'promise_stay');

    raw(run).day = 4;
    expect(run.pendingStory?.id).toBe('greencross_opens');

    run.ackStory('greencross_opens', 'hold_margin');
    expect(run.pendingStory).toBeNull();
    expect(run.storySeen).toContain('greencross_opens');
  });

  it('never opens a card before its day, and never twice', () => {
    const run = StoreRun.create();
    expect(run.pendingStory).toBeNull(); // day 1 has no beat
    expect(run.ackStory('ultimatum', 'pledge_legacy')).toBeNull();
    expect(beatForDay(2, [])?.id).toBe('sade_stays');
    expect(beatForDay(2, ['sade_stays'])).toBeNull();
  });

  it('GreenCross costs arrivals and margin once it opens', () => {
    const run = StoreRun.create();
    const before = run.spawnInterval;
    const marginBefore = run.revenueMultiplier;

    raw(run).day = 4;
    run.ackStory('greencross_opens', 'hold_margin');

    expect(run.spawnInterval).toBeGreaterThan(before);
    expect(run.spawnInterval / before).toBeCloseTo(RUN_CONFIG.rivalArrivalPenalty, 3);
    expect(marginBefore / run.revenueMultiplier).toBeCloseTo(1 / RUN_CONFIG.rivalRevenuePenalty, 3);
  });

  it('the fever puts antimalarials in every basket for the surge duration', () => {
    const run = StoreRun.create();
    raw(run).day = 11;
    const before = run.spawnInterval;
    raw(run).day = 12;
    run.ackStory('fever_season', 'stock_legit');

    expect(run.feverActive).toBe(true);
    expect(run.spawnInterval).toBeLessThan(before);

    raw(run).day = 12 + RUN_CONFIG.feverDurationDays + 1;
    expect(run.feverActive).toBe(false);
  });

  it('collector: paying moves naira off the debt, stalling costs interest', () => {
    const paid = StoreRun.create();
    raw(paid).day = 10;
    raw(paid).cash = 500_000;
    const debtBefore = paid.debt;
    paid.ackStory('collector_call', 'pay');
    expect(paid.debt).toBe(debtBefore - RUN_CONFIG.collectorDemand);
    expect(paid.cash).toBe(500_000 - RUN_CONFIG.collectorDemand);

    const stalled = StoreRun.create();
    raw(stalled).day = 10;
    const trustBefore = stalled.trust;
    const stalledDebt = stalled.debt;
    stalled.ackStory('collector_call', 'stall');
    expect(stalled.trust).toBe(trustBefore - 3);
    expect(stalled.debt).toBe(stalledDebt); // the interest lands later, not now

    raw(stalled).day = 16;
    stalled.ackStory('interest_due', 'just_listen');
    expect(stalled.debt).toBe(stalledDebt + RUN_CONFIG.collectorInterest);
  });

  it('paying the collector never takes the last of the cash', () => {
    const run = StoreRun.create();
    raw(run).day = 10;
    raw(run).cash = 100_000; // less than the demand
    run.ackStory('collector_call', 'pay');
    expect(run.cash).toBe(30_000);
    expect(run.debt).toBe(4_200_000 - 70_000);
  });

  it('a choice beat cannot be dismissed without a choice', () => {
    const run = StoreRun.create();
    raw(run).day = 10;
    expect(run.ackStory('collector_call')).toBeNull();
    expect(run.storySeen).not.toContain('collector_call');
  });

  it('the price war bites unless goodwill shields it', () => {
    const weak = StoreRun.create();
    raw(weak).day = 21;
    raw(weak).trust = 40;
    weak.ackStory('price_war', 'rally_street');
    expect(weak.priceWarActive).toBe(true);
    expect(weak.revenueMultiplier).toBeLessThan(RUN_CONFIG.rivalRevenuePenalty);

    const loved = StoreRun.create();
    raw(loved).day = 21;
    raw(loved).trust = 70;
    loved.ackStory('price_war', 'rally_street');
    expect(loved.priceWarActive).toBe(false);
    expect(loved.storyFlag('priceWarShield')).toBe(1);
    expect(loved.trust).toBe(74);
  });

  it('a beat missed offline is still owed, and surfaces late', () => {
    const run = StoreRun.create();
    raw(run).day = 11; // past the day-10 collector card without ever reading it
    const queue: string[] = [];
    for (let i = 0; i < 8; i++) {
      const beat = run.pendingStory;
      if (!beat) break;
      queue.push(beat.id);
      if (beat.id === 'collector_call') break;
      run.ackStory(beat.id, beat.choices?.[0]?.id);
    }
    expect(queue).toEqual(['sade_stays', 'greencross_opens', 'visa_countdown', 'collector_call']);
    expect(run.pendingStory!.day).toBe(10);
    const before = run.debt;
    raw(run).cash = 500_000;
    run.ackStory('collector_call', 'pay');
    expect(run.debt).toBe(before - RUN_CONFIG.collectorDemand);
    expect(run.pendingStory).toBeNull();
  });

  it('every beat has a speaker, a day inside the season, choices, and something to change', () => {
    for (const beat of STORY_BEATS) {
      expect(beat.day).toBeGreaterThan(1);
      expect(beat.day).toBeLessThanOrEqual(RUN_CONFIG.seasonLength);
      expect(beat.body.length).toBeGreaterThanOrEqual(2);
      expect(beat.choices?.length).toBeGreaterThanOrEqual(2);
      expect(beat.effect || beat.choices?.length).toBeTruthy();
    }
  });

  it('NEPA blackout warms fridge until generator pull-start cools it', () => {
    const run = StoreRun.create();
    raw(run).day = 5;
    raw(run).servedToday = Math.ceil(run.dailyQuota * 0.45);
    const events = run.tick(1);
    expect(events.some((e) => e.type === 'nepa_out')).toBe(true);
    expect(run.nepaOut).toBe(true);
    const warmStart = run.fridgeTemp;
    run.tick(1);
    expect(run.fridgeTemp).toBeGreaterThan(warmStart);

    const gen = run.pullStartGenerator();
    expect(gen.ok).toBe(true);
    expect(run.generatorOn).toBe(true);
    const beforeCool = run.fridgeTemp;
    run.tick(1);
    expect(run.fridgeTemp).toBeLessThan(beforeCool);
  });

  it('counter triage choices actually mutate trust, compliance, and credit book', () => {
    const run = StoreRun.create();
    stage(run);
    const res = run.resolveCounterTriage('credit');
    expect(res.ok).toBe(true);
    expect(res.trustDelta).toBe(5);
    expect(run.state.creditBook.length).toBe(1);

    stage(run);
    const rx = run.resolveCounterTriage('unprescribed_rx_sell');
    expect(rx.ok).toBe(true);
    expect(run.complianceAuditInputs().hasPoisonRegisterLogged).toBe(false);
  });
});

describe('the counter has a price, and the street notices', () => {
  it('keeps the player’s stance in the margin note while a rival undercuts', () => {
    const run = StoreRun.create();
    expect(run.marginNote).toContain('fair');
    raw(run).storyFlags.rivalOpen = 9;
    run.setPriceStance('premium');
    const note = run.marginNote;
    // The street's move must not erase the player's own price from the HUD.
    expect(note).toContain('GreenCross');
    expect(note).toContain('premium');
  });

  it('premium pays 18% more and costs goodwill on every sale', () => {
    const fair = StoreRun.create({ seed: 11 });
    const c = stage(fair);
    const fairSale = fair.serveFront();
    const fairPrice = fairSale.revenue!;

    const premium = StoreRun.create({ seed: 11 });
    premium.setPriceStance('premium');
    const c2 = stage(premium);
    // Same customer, same shelf, only the stance differs.
    expect(c2.unitPrice).toBe(c.unitPrice);
    const beforeTrust = premium.trust;
    const sale = premium.serveFront();
    if (sale.ok) {
      expect(sale.revenue!).toBeCloseTo(fairPrice * PRICE_STANCE.premium.revenue, -1);
      // +1 for the sale, −1 for the price: a wash, not a growth engine.
      expect(premium.trust).toBe(beforeTrust);
    }
  });

  it('undercutting pays 12% less and buys goodwill with it', () => {
    const run = StoreRun.create({ seed: 11 });
    run.setPriceStance('under');
    stage(run);
    const beforeTrust = run.trust;
    const sale = run.serveFront();
    if (sale.ok) {
      const fair = StoreRun.create({ seed: 11 });
      stage(fair);
      const fairSale = fair.serveFront();
      expect(sale.revenue!).toBeCloseTo(fairSale.revenue! * PRICE_STANCE.under.revenue, -1);
      expect(run.trust).toBe(beforeTrust + 2);
    }
  });

  it('premium refuses the browser: some sales are lost, not discounted', () => {
    const run = StoreRun.create({ seed: 3 });
    run.setPriceStance('premium');
    let walked = 0;
    let served = 0;
    for (let i = 0; i < 200; i++) {
      stage(run);
      const res = run.serveFront();
      if (res.reason === 'price') walked++;
      else if (res.ok) served++;
      raw(run).queue = [];
    }
    expect(walked).toBeGreaterThan(10);
    expect(served).toBeGreaterThan(100);
    expect(walked / (walked + served)).toBeCloseTo(PRICE_STANCE.premium.walkout, 1);
  });

  it('a fair counter never walks a customer on price', () => {
    const run = StoreRun.create({ seed: 5 });
    for (let i = 0; i < 60; i++) {
      stage(run);
      expect(run.serveFront().reason).not.toBe('price');
      raw(run).queue = [];
    }
  });
});

describe('the evening rush', () => {
  it('a market day is announced once and pays 12% all day, without double-cutting arrivals', () => {
    const run = StoreRun.create({ seed: 21 });
    // Day 3 is a market day (every third day); day 2 is not.
    raw(run).day = 2;
    run.endDay();
    expect(raw(run).day).toBe(3);
    expect(run.rushWindowActive).toBe(true);

    const events = run.tick(0.1);
    const announced = events.filter((e) => e.type === 'rush_window');
    expect(announced).toHaveLength(1);
    expect((announced[0] as { reason: string }).reason).toBe('market_day');
    // Announced once, not every frame.
    expect(run.tick(0.1).some((e) => e.type === 'rush_window')).toBe(false);

    // The market-day arrival bonus lives in spawnInterval (`rush`); the quota
    // window multiplier must not stack on top of it, so the window stays shut.
    expect(run.quotaRushActive).toBe(false);
    expect(run.spawnInterval).toBeGreaterThan(0);
    expect(run.revenueMultiplier).toBeCloseTo(PRICE_STANCE.fair.revenue * RUN_CONFIG.rushWindowRevenueBonus, 5);
  });

  it('starts once the day is past halfway, and pays 12% more while it lasts', () => {
    const run = StoreRun.create({ seed: 21 });
    raw(run).day = 2; // a non-market day
    raw(run).dailyQuota = 20;
    raw(run).servedToday = 11; // past 55%
    const quiet = run.spawnInterval;

    const events = run.tick(0.1);
    const rush = events.find((e) => e.type === 'rush_window');
    expect(rush).toBeTruthy();
    expect(run.rushWindowActive).toBe(true);
    expect(run.spawnInterval).toBeLessThan(quiet);
    expect(run.revenueMultiplier).toBeGreaterThan(PRICE_STANCE.fair.revenue);

    // Two ticks later it must not fire again.
    expect(run.tick(0.1).some((e) => e.type === 'rush_window')).toBe(false);
  });

  it('closes when the window runs out', () => {
    const run = StoreRun.create({ seed: 21 });
    raw(run).day = 2;
    raw(run).dailyQuota = 20;
    raw(run).servedToday = 12;
    run.tick(0.1);
    expect(run.rushWindowActive).toBe(true);

    for (let i = 0; i < RUN_CONFIG.rushWindowDuration + 2; i++) {
      raw(run).servedToday = 0; // keep the day open for the duration of the test
      run.tick(1);
    }
    expect(run.rushWindowActive).toBe(false);
  });
});
