import { describe, it, expect } from 'vitest';
import {
  ARCHETYPE_IDS,
  ARCHETYPE_SPAWN_WEIGHTS,
  CUSTOMER_ARCHETYPES,
  QueuedCustomer,
  RUN_CONFIG,
  StoreRun,
  normalizeQueuedCustomer,
} from '../src/sim/progression';
import { CustomerArchetypeId, ShelfCategory } from '../src/sim/types';

/* eslint-disable @typescript-eslint/no-explicit-any */
const raw = (run: StoreRun) => run.state as any;

const BAYS: ShelfCategory[] = ['analgesic', 'antimalarial', 'antibiotic', 'cold_chain'];

/** Keep the queue empty so `peekDemand` rolls a fresh body every call. */
function sample(run: StoreRun, count: number): QueuedCustomer[] {
  const out: QueuedCustomer[] = [];
  for (let i = 0; i < count; i++) out.push(run.peekDemand());
  return out;
}

function sampleUntil(run: StoreRun, id: CustomerArchetypeId, limit = 400): QueuedCustomer {
  for (let i = 0; i < limit; i++) {
    const c = run.peekDemand();
    if (c.archetype === id) return c;
  }
  throw new Error(`no ${id} in ${limit} arrivals`);
}

/** Build a customer of a chosen archetype without waiting for the dice. */
function forced(run: StoreRun, id: CustomerArchetypeId): QueuedCustomer {
  const a = CUSTOMER_ARCHETYPES[id];
  const base = run.peekDemand();
  return normalizeQueuedCustomer({
    ...base,
    archetype: id,
    archetypeName: a.displayName,
    archetypeTell: a.tell,
    preferredCategory: a.preferredCategory,
    patience: a.patienceSeconds,
    patienceMax: a.patienceSeconds,
    items: a.basketMin,
  });
}

/** Skip the opening warmup and the reserved first walk-in so patience and the hour move. */
function openTheDay(run: StoreRun): void {
  (run as unknown as { dayClock: number }).dayClock = Math.max(
    RUN_CONFIG.patienceWarmupSeconds + 1,
    RUN_CONFIG.baseSpawnInterval * 2
  );
}

function stageOne(run: StoreRun, customer: QueuedCustomer): void {
  raw(run).queue = [customer];
  raw(run).shelves[customer.category] = 40;
}

function lostFor(events: ReturnType<StoreRun['tick']>, id: string) {
  return events.find(
    (e): e is Extract<typeof e, { type: 'customer_lost' }> => e.type === 'customer_lost' && e.customer.id === id
  );
}

/** Drop everyone but the customer under test, so no other fuse muddies the trust. */
function keepOnly(run: StoreRun, id: string): void {
  raw(run).queue = raw(run).queue.filter((c: QueuedCustomer) => c.id === id);
}

describe('four customers, four readings of the queue', () => {
  it('defines a student, a mama, a runner and an aunty with distinct fuses and baskets', () => {
    expect(ARCHETYPE_IDS).toEqual(['student', 'mama', 'runner', 'aunty']);
    const fuses = new Set<number>();
    for (const id of ARCHETYPE_IDS) {
      const a = CUSTOMER_ARCHETYPES[id];
      expect(a.id).toBe(id);
      expect(a.displayName.length).toBeGreaterThan(3);
      expect(a.tell.length).toBeGreaterThan(10);
      expect(a.patienceSeconds).toBeGreaterThan(0);
      expect(a.basketMin).toBeGreaterThanOrEqual(1);
      expect(a.basketMax).toBeGreaterThanOrEqual(a.basketMin);
      expect(a.basketMax).toBeLessThanOrEqual(4);
      expect(a.valueFactor).toBeGreaterThan(0);
      expect(a.priceSensitivity).toBeGreaterThanOrEqual(0);
      expect(BAYS).toContain(a.preferredCategory);
      fuses.add(a.patienceSeconds);
    }
    expect(fuses.size).toBe(4); // nobody shares a temper
    expect(CUSTOMER_ARCHETYPES.runner.patienceSeconds).toBeLessThan(CUSTOMER_ARCHETYPES.student.patienceSeconds);
    expect(CUSTOMER_ARCHETYPES.student.patienceSeconds).toBeLessThan(CUSTOMER_ARCHETYPES.aunty.patienceSeconds);
    // The student haggles hardest; the runner is buying speed, not a bargain.
    expect(CUSTOMER_ARCHETYPES.student.priceSensitivity).toBeGreaterThan(CUSTOMER_ARCHETYPES.aunty.priceSensitivity);
    expect(CUSTOMER_ARCHETYPES.runner.priceSensitivity).toBeLessThan(CUSTOMER_ARCHETYPES.aunty.priceSensitivity);
    expect('requiresExactBrand' in CUSTOMER_ARCHETYPES.aunty).toBe(true);
  });

  it('carries the display name and the one-line tell onto every body in the queue', () => {
    const run = StoreRun.create({ seed: 4 });
    openTheDay(run); // leave the reserved opening seconds so the hour owns the crowd
    for (const c of sample(run, 40)) {
      const a = CUSTOMER_ARCHETYPES[c.archetype];
      expect(c.archetypeName).toBe(a.displayName);
      expect(c.archetypeTell).toBe(a.tell);
      expect(c.preferredCategory).toBe(a.preferredCategory);
      expect(c.items).toBeGreaterThanOrEqual(a.basketMin);
      expect(c.items).toBeLessThanOrEqual(a.basketMax);
      expect(c.patience).toBe(a.patienceSeconds);
      expect(c.patienceMax).toBe(a.patienceSeconds);
    }
  });

  it('keeps the day-one opening walk-in at the promised 18 seconds', () => {
    const run = StoreRun.create();
    expect(run.peekDemand().archetype).toBe('student');
    expect(run.peekDemand().patienceMax).toBe(18);
  });

  it('reads as a different crowd at 10 a.m. and at 7 p.m.', () => {
    const run = StoreRun.create({ seed: 77 });
    raw(run).dailyQuota = 40;
    expect(run.timeOfDay).toBe('morning');
    expect(run.hourOfDay).toBeCloseTo(9, 5);
    const morningMix = run.archetypeMix;
    expect(morningMix.student).toBeGreaterThan(morningMix.runner);

    const morningRun = StoreRun.create({ seed: 5150 });
    raw(morningRun).dailyQuota = 40;
    raw(morningRun).servedToday = 4; // 10:12
    expect(morningRun.timeOfDay).toBe('morning');
    const morning = sample(morningRun, 500);

    const eveningRun = StoreRun.create({ seed: 5150 });
    raw(eveningRun).dailyQuota = 40;
    raw(eveningRun).servedToday = 33; // 18:54
    expect(eveningRun.timeOfDay).toBe('evening');
    const evening = sample(eveningRun, 500);

    const count = (rows: QueuedCustomer[], id: CustomerArchetypeId) => rows.filter((c) => c.archetype === id).length;
    expect(count(morning, 'student')).toBeGreaterThan(count(evening, 'student') * 2);
    expect(count(evening, 'runner')).toBeGreaterThan(count(morning, 'runner') * 2);
    expect(count(evening, 'aunty')).toBeGreaterThan(count(morning, 'aunty'));
    // The mix is exposed as data, not buried in the roller.
    expect(eveningRun.archetypeMix).toBe(ARCHETYPE_SPAWN_WEIGHTS.evening);
    expect(eveningRun.archetypeMix.runner).toBeGreaterThan(eveningRun.archetypeMix.student);
  });

  it('the evening quota rush brings the after-work crowd even if the quota filled early', () => {
    const run = StoreRun.create({ seed: 21 });
    raw(run).dailyQuota = 20;
    raw(run).servedToday = 12; // past the 55% window trigger
    run.tick(0.1);
    expect(run.quotaRushActive).toBe(true);
    expect(run.timeOfDay).toBe('evening');
  });
});

describe('patience and baskets are the archetype, not a flat number', () => {
  it('the runner gives up before the mama, who gives up before the aunty', () => {
    const timer = (id: CustomerArchetypeId): number => {
      const run = StoreRun.create({ seed: 9 });
      const c = forced(run, id);
      stageOne(run, c);
      openTheDay(run);
      let elapsed = 0;
      while (elapsed < 40) {
        elapsed += 1;
        keepOnly(run, c.id);
        const lost = lostFor(run.tick(1), c.id);
        if (lost) {
          expect(lost.reason).toBe('patience');
          return elapsed;
        }
      }
      return Infinity;
    };
    const runner = timer('runner');
    const mama = timer('mama');
    const aunty = timer('aunty');
    expect(runner).toBe(8);
    expect(mama).toBe(12);
    expect(aunty).toBe(26);
  });

  it('charges the shop different goodwill for the same walk-out', () => {
    const loss = (id: CustomerArchetypeId): number => {
      const run = StoreRun.create({ seed: 9 });
      const c = forced(run, id);
      stageOne(run, c);
      openTheDay(run);
      const before = run.trust;
      for (let i = 0; i < 40; i++) {
        keepOnly(run, c.id);
        const lost = lostFor(run.tick(1), c.id);
        if (lost) return run.trust - before;
      }
      return 0;
    };
    expect(loss('runner')).toBe(0); // gone, no grudge
    expect(loss('student')).toBe(CUSTOMER_ARCHETYPES.student.trustOnLost);
    expect(loss('mama')).toBe(CUSTOMER_ARCHETYPES.mama.trustOnLost);
    expect(loss('aunty')).toBe(CUSTOMER_ARCHETYPES.aunty.trustOnLost);
  });

  it('prices and sizes the basket by archetype', () => {
    const run = StoreRun.create({ seed: 12, cash: 600_000 });
    run.buyLicense(2);
    run.buyLicense(3);
    openTheDay(run);
    const aunty = sampleUntil(run, 'aunty');
    const runner = sampleUntil(run, 'runner');
    const student = sampleUntil(run, 'student');

    expect(aunty.items).toBeGreaterThanOrEqual(3);
    expect(runner.items).toBe(1);
    expect(student.items).toBeLessThanOrEqual(2);
    // The aunty's brand is the priciest licensed line on her bay, not a lottery.
    const antibiotic = run.productsForShelf('antibiotic');
    const priciest = antibiotic.reduce((best, p) => (p.baseRetail > best.baseRetail ? p : best));
    expect(aunty.brandProductId).toBe(priciest.id);
    expect(aunty.productId).toBe(priciest.id);
  });

  it('the aunty turns around at the door when her bay is empty, with the brand reason', () => {
    const run = StoreRun.create({ seed: 31 });
    raw(run).dailyQuota = 20;
    raw(run).shelves = { analgesic: 0, antimalarial: 0, antibiotic: 0, cold_chain: 0 };

    let brandLoss: Extract<ReturnType<StoreRun['tick']>[number], { type: 'customer_lost' }> | undefined;
    let trustBefore = run.trust;
    for (let i = 0; i < 900 && !brandLoss; i++) {
      // Pin the hour to the evening crowd and keep the queue from filling with
      // other bodies, so one aunty arrives at the door.
      raw(run).servedToday = 10;
      raw(run).queue = [];
      trustBefore = run.trust;
      const events = run.tick(1);
      brandLoss = events.find(
        (e): e is Extract<ReturnType<StoreRun['tick']>[number], { type: 'customer_lost' }> =>
          e.type === 'customer_lost' && e.reason === 'brand'
      );
    }

    expect(brandLoss).toBeTruthy();
    expect(brandLoss!.reason).toBe('brand');
    expect(brandLoss!.customer.archetype).toBe('aunty');
    expect(run.trust).toBe(Math.max(0, trustBefore + CUSTOMER_ARCHETYPES.aunty.trustOnOutOfStock));
    expect(run.stats.archetypeLost.aunty).toBeGreaterThan(0);
  });

  it('a premium counter loses students far more often than office runners', () => {
    const walkouts = (id: CustomerArchetypeId): number => {
      const run = StoreRun.create({ seed: 101 });
      run.setPriceStance('premium');
      let walked = 0;
      for (let i = 0; i < 300; i++) {
        stageOne(run, forced(run, id));
        if (run.serveFront().reason === 'price') walked++;
        raw(run).queue = [];
      }
      return walked;
    };
    const students = walkouts('student');
    const runners = walkouts('runner');
    expect(students).toBeGreaterThan(20);
    expect(runners).toBeLessThan(12);
    expect(students).toBeGreaterThan(runners * 3);
  });
});

describe('the queue reads as pressure, and old saves still load', () => {
  it('summarises the queue by archetype with the shortest fuse showing', () => {
    const run = StoreRun.create({ seed: 44 });
    const a = forced(run, 'aunty');
    const b = forced(run, 'runner');
    b.patience = 3;
    raw(run).queue = [a, b, { ...b, id: 'second_runner', patience: 7 }];

    const mix = run.queueMix;
    expect(mix.map((row) => row.archetype)).toEqual(['runner', 'aunty']);
    const runners = mix.find((row) => row.archetype === 'runner')!;
    expect(runners.count).toBe(2);
    expect(runners.soonestPatience).toBe(3);
    expect(runners.tell).toBe(CUSTOMER_ARCHETYPES.runner.tell);
    expect(mix.find((row) => row.archetype === 'aunty')!.soonestPatience).toBe(26);
  });

  it('tallies served and lost customers by archetype', () => {
    const run = StoreRun.create({ seed: 8 });
    const mama = forced(run, 'mama');
    const runner = forced(run, 'runner');
    raw(run).queue = [mama, runner];
    raw(run).shelves[mama.category] = 40;
    raw(run).shelves[runner.category] = 40;
    run.serveFront();
    raw(run).queue = [];
    expect(run.stats.archetypeServed.mama).toBe(1);
    expect(run.stats.archetypeServed.runner).toBe(0);
    expect(run.stats.archetypeServed.student).toBe(0);
  });

  it('backfills a queue saved before archetypes existed', () => {
    const run = StoreRun.create({ seed: 55 });
    const legacy = run.peekDemand();
    const snapshot = JSON.parse(JSON.stringify(run.toJSON()));
    snapshot.queue = [{
      id: legacy.id,
      name: 'Baba Ibrahim',
      title: 'Retired schoolmaster',
      productId: legacy.productId,
      category: legacy.category,
      patience: 11,
      patienceMax: 18,
      budget: 900,
      revenue: 800,
      items: 1,
      unitPrice: 800,
      isVip: false,
    }];

    const loaded = StoreRun.fromJSON(snapshot);
    expect(loaded).not.toBeNull();
    const c = loaded!.queue[0];
    expect(c.archetype).toBe('student');
    expect(c.archetypeName).toBe(CUSTOMER_ARCHETYPES.student.displayName);
    expect(c.preferredCategory).toBeDefined();
    expect(c.patience).toBe(11); // a customer mid-fuse stays mid-fuse
    expect(loaded!.stats.archetypeServed).toEqual({ student: 0, mama: 0, runner: 0, aunty: 0 });
  });
});
