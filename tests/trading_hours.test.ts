import { describe, it, expect } from 'vitest';
import {
  DayReport,
  RUN_CONFIG,
  ShelfCategory,
  StoreRun,
  TRADING_HOURS,
  TradingHours,
} from '../src/sim/progression';

const BAYS: ShelfCategory[] = ['analgesic', 'antimalarial', 'antibiotic', 'cold_chain'];
const raw = (run: StoreRun) => run.state as unknown as {
  shelves: Record<ShelfCategory, number>;
  dailyQuota: number;
  servedToday: number;
  day: number;
};
/** The live clock is private on the run, not part of the saved snapshot. */
const setClock = (run: StoreRun, seconds: number) => {
  (run as unknown as { dayClock: number }).dayClock = seconds;
};

/**
 * Play one full shift with the shelves kept full and every arrival served. Both
 * arms of a comparison use the same seed and the same actions, so the only
 * difference left is the hours choice.
 */
function playDay(run: StoreRun, hours: TradingHours): DayReport {
  run.setTradingHours(hours);
  let guard = 0;
  while (run.day === 1 && guard++ < 5000) {
    for (const bay of BAYS) raw(run).shelves[bay] = 999;
    run.tick(0.25);
    while (run.queue.length > 0) {
      if (!run.serveFront(false).ok) break;
    }
    run.collectCash();
  }
  return run.dayLog[0];
}

function withCashier(hours: TradingHours): StoreRun {
  const run = StoreRun.create({ seed: 1 });
  expect(run.hire('cashier').ok).toBe(true);
  run.setTradingHours(hours);
  return run;
}

describe('trading hours are one remembered tap with numbers attached', () => {
  it('defaults to standard and exposes three quoted options', () => {
    const run = StoreRun.create({ seed: 3 });
    expect(run.tradingHours).toBe('standard');
    expect(run.tradingHoursQuotes.map((q) => q.id)).toEqual(['early', 'standard', 'late']);

    const early = run.quoteFor('early');
    const standard = run.quoteFor('standard');
    const late = run.quoteFor('late');
    expect(early.customersPerHourPct).toBe(77);
    expect(standard.customersPerHourPct).toBe(100);
    expect(late.customersPerHourPct).toBe(100);
    expect(late.eveningRevenuePct).toBe(12);
    expect(early.eveningRevenuePct).toBe(0);
    expect(early.opensAt).toBe(7);
    expect(late.closesAt).toBe(23);
    expect(early.wageCost).toBe(0);
    // Every option states its trade in numbers, not a vibe.
    expect(early.note).toContain('77% walk-ins/hr');
    expect(late.note).toContain('+12% after 6pm');
    expect(late.note).toContain('-3 trust if unstaffed');
  });

  it('sets the day in one call, emits the quote, and remembers it into tomorrow', () => {
    const run = StoreRun.create({ seed: 3 });
    run.drainEvents();
    expect(run.setTradingHours('late')).toBe('late');

    const event = run.drainEvents().find((e) => e.type === 'trading_hours_set');
    expect(event).toBeTruthy();
    expect(event && event.type === 'trading_hours_set' && event.quote.id).toBe('late');

    const report = run.endDay();
    expect(report.hours).toBe('late');
    expect(run.day).toBe(2);
    expect(run.tradingHours).toBe('late');

    const loaded = StoreRun.fromJSON(run.toJSON());
    expect(loaded?.tradingHours).toBe('late');
  });
});

describe('each mode changes traffic, revenue and wages', () => {
  it('early thins the street out and shifts the clock back to 7am', () => {
    const standard = StoreRun.create({ seed: 8 });
    const early = StoreRun.create({ seed: 8 });
    early.setTradingHours('early');

    expect(early.spawnInterval / standard.spawnInterval).toBeCloseTo(
      TRADING_HOURS.early.arrivalIntervalMultiplier,
      5
    );
    expect(early.spawnInterval).toBeGreaterThan(standard.spawnInterval);
    expect(early.hourOfDay).toBeCloseTo(7, 5);
    expect(standard.hourOfDay).toBeCloseTo(9, 5);
  });

  it('late pays 12% after 6pm and nothing before it', () => {
    const late = StoreRun.create({ seed: 8 });
    late.setTradingHours('late');
    expect(late.revenueMultiplier).toBe(1);

    setClock(late, 120); // 18:40 on the late clock (10am-11pm)
    expect(late.hourOfDay).toBeGreaterThan(18);
    expect(late.lateEveningActive).toBe(true);
    expect(late.revenueMultiplier).toBeCloseTo(RUN_CONFIG.rushWindowRevenueBonus, 5);

    setClock(late, 48); // 13:28
    expect(late.lateEveningActive).toBe(false);
    expect(late.revenueMultiplier).toBe(1);
  });

  it('the late premium shares the rush bonus instead of stacking on it', () => {
    const late = StoreRun.create({ seed: 8 });
    late.setTradingHours('late');
    raw(late).dailyQuota = 20;
    raw(late).servedToday = 11; // past the 55% window trigger
    setClock(late, 120); // and past 6pm
    late.tick(0.1);

    expect(late.quotaRushActive).toBe(true);
    expect(late.lateEveningActive).toBe(true);
    // One 12% evening premium, not 1.12 * 1.12.
    expect(late.revenueMultiplier).toBeCloseTo(RUN_CONFIG.rushWindowRevenueBonus, 5);
  });

  it('a market day also pays the evening premium only once under late hours', () => {
    const late = StoreRun.create({ seed: 21 });
    late.setTradingHours('late');
    raw(late).day = 2;
    late.endDay(); // day 3 is a market day
    expect(late.marketDayActive).toBe(true);
    setClock(late, 120);
    expect(late.hourOfDay).toBeGreaterThan(18);
    expect(late.revenueMultiplier).toBeCloseTo(RUN_CONFIG.rushWindowRevenueBonus, 5);
  });

  it('the rush window is shorter early and longer late', () => {
    expect(StoreRun.create({ seed: 8 }).quoteFor('early').rushSeconds).toBe(12);
    expect(StoreRun.create({ seed: 8 }).quoteFor('standard').rushSeconds).toBe(18);
    expect(StoreRun.create({ seed: 8 }).quoteFor('late').rushSeconds).toBe(26);

    const late = StoreRun.create({ seed: 8 });
    late.setTradingHours('late');
    raw(late).dailyQuota = 20;
    raw(late).servedToday = 11;
    const before = late.spawnInterval;
    late.tick(0.1);
    expect(late.quotaRushActive).toBe(true);
    // The late crowd arrives through the existing window, at its own density.
    expect(late.spawnInterval).toBeCloseTo(
      before * (TRADING_HOURS.late.rushSpawnMultiplier / 1),
      5
    );
    expect(late.spawnInterval).toBeLessThan(StoreRun.create({ seed: 8 }).spawnInterval);
  });

  it('prices the payroll by the shift: early saves 10%, late pays 25% overtime', () => {
    expect(StoreRun.create({ seed: 1 }).dailyWages()).toBe(0);
    expect(withCashier('early').dailyWages()).toBe(3600);
    expect(withCashier('standard').dailyWages()).toBe(4000);
    expect(withCashier('late').dailyWages()).toBe(5000);

    expect(withCashier('late').quoteFor('late').wagePremium).toBe(1000);
    expect(withCashier('early').quoteFor('early').wagePremium).toBe(-400);
  });
});

describe('the night has to be paid for', () => {
  it('a late night with no staff costs trust and shortens tomorrow fuses', () => {
    const run = StoreRun.create({ seed: 5 });
    run.setTradingHours('late');
    const report = run.endDay();

    expect(report.trust).toBe(RUN_CONFIG.startingTrust - 3);
    expect(report.wagePremium).toBe(0);
    expect(report.fatigueAfter).toBe(2);
    expect(run.state.fatigue).toBe(2);
    expect(run.nextDayPatienceMultiplier).toBeCloseTo(1 / 1.24, 5);
    expect(run.patienceDrain).toBeGreaterThan(1);
  });

  it('a staffed late night costs wages and staff recovery instead of trust', () => {
    const late = withCashier('late');
    // Put the cashier below full morale so the missing recovery is observable.
    (late.state as unknown as { employees: { cashier: { morale: number } } }).employees.cashier.morale = 70;
    const report = late.endDay();
    expect(report.hours).toBe('late');
    expect(report.wages).toBe(5000);
    expect(report.wagePremium).toBe(1000);
    expect(report.trust).toBe(RUN_CONFIG.startingTrust); // no unstaffed penalty
    expect(report.fatigueAfter).toBe(1);
    // The staff worked the night: they hold morale instead of recovering it.
    expect(late.state.employees.cashier.morale).toBe(70);

    const standard = withCashier('standard');
    (standard.state as unknown as { employees: { cashier: { morale: number } } }).employees.cashier.morale = 70;
    standard.endDay();
    expect(standard.state.employees.cashier.morale).toBe(74);
  });

  it('early closes trust-neutral and pays no fatigue', () => {
    const run = StoreRun.create({ seed: 5 });
    run.setTradingHours('early');
    const report = run.endDay();
    expect(report.trust).toBe(RUN_CONFIG.startingTrust);
    expect(report.hours).toBe('early');
    expect(report.fatigueAfter).toBe(0);
    expect(run.nextDayPatienceMultiplier).toBe(1);
  });

  it('a late night with no staff is worse than a standard day for the same seed', () => {
    const standardRun = StoreRun.create({ seed: 777 });
    const standard = playDay(standardRun, 'standard');
    const lateRun = StoreRun.create({ seed: 777 });
    const late = playDay(lateRun, 'late');

    // Same quota, same service; the late day earns its evening premium...
    expect(late.served).toBe(standard.served);
    expect(late.revenue).toBeGreaterThan(standard.revenue);
    // ...and pays for it in goodwill and tomorrow's patience. The late crowd is
    // also more evening than morning (one less mama), so the gap is at least the
    // 3-point unstaffed close penalty.
    expect(late.trust).toBeLessThanOrEqual(standard.trust - 3);
    expect(lateRun.nextDayPatienceMultiplier).toBeLessThan(standardRun.nextDayPatienceMultiplier);
    expect(late.fatigueAfter).toBe(2);
    expect(standard.fatigueAfter).toBe(0);
  });
});
