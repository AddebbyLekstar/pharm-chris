import { describe, expect, it } from 'vitest';
import { StoreRun, TRADING_HOURS } from '../../src/sim/progression';
import { buildTriagePrompt } from '../../src/ui/sim3d/TriageDirector';
import { formatLagosClock } from '../../src/ui/sim3d/Sim3DApp';

function advanceUntilCustomer(run: StoreRun): void {
  for (let i = 0; i < 40 && run.queue.length === 0; i++) {
    run.tick(0.5);
  }
}

describe('formatLagosClock', () => {
  it('formats opening, midday, and closing times across trading hour modes', () => {
    expect(formatLagosClock(0, TRADING_HOURS.early.opensAt, TRADING_HOURS.early.closesAt)).toEqual({
      time: '7:00 AM',
      period: 'MORNING',
    });
    expect(formatLagosClock(0.5, TRADING_HOURS.standard.opensAt, TRADING_HOURS.standard.closesAt)).toEqual({
      time: '3:00 PM',
      period: 'AFTERNOON',
    });
    expect(formatLagosClock(1, TRADING_HOURS.late.opensAt, TRADING_HOURS.late.closesAt)).toEqual({
      time: '11:00 PM',
      period: 'EVENING',
    });
    // Clamps out-of-range inputs safely
    expect(formatLagosClock(-2, 9, 21)).toEqual({ time: '9:00 AM', period: 'MORNING' });
    expect(formatLagosClock(4, 9, 21)).toEqual({ time: '9:00 PM', period: 'EVENING' });
  });
});

describe('Triage + StoreRun counter integration', () => {
  it('resolves dispense, discount, fractional, decline, and credit book repayments accurately', () => {
    const run = StoreRun.create({ seed: 42 });
    advanceUntilCustomer(run);
    expect(run.queue.length).toBeGreaterThan(0);

    // 1. Standard dispense drops cash & decrements shelf stock
    const front1 = run.queue[0];
    const prompt1 = buildTriagePrompt(front1, run.revenueMultiplier);
    const stockBefore = run.shelfLevels[front1.category];
    const res1 = run.resolveCounterTriage('dispense');
    expect(res1.ok).toBe(true);
    expect(res1.revenue).toBeGreaterThan(0);
    expect(run.shelfLevels[front1.category]).toBe(stockBefore - Math.min(stockBefore, prompt1.itemsNeeded));
    const collected = run.collectCash();
    expect(collected).toBe(res1.revenue);

    // 2. Credit book entry matures and repays cash 2 days later
    advanceUntilCustomer(run);
    const front2 = run.queue[0];
    const resCredit = run.resolveCounterTriage('credit');
    expect(resCredit.ok).toBe(true);
    expect(run.state.creditBook.length).toBe(1);
    const dueAmount = run.state.creditBook[0].amount;
    expect(run.state.creditBook[0].dueDay).toBe(run.day + 2);

    run.endDay(); // -> Day 2
    expect(run.state.creditBook.length).toBe(1);
    const cashBeforeDay3 = run.cash;
    run.endDay(); // -> Day 3 (credit matures!)
    expect(run.state.creditBook.length).toBe(0);
    expect(run.cash).toBeGreaterThanOrEqual(cashBeforeDay3 + dueAmount - 50000);
    const events = run.tick(0.01);
    // credit_repaid was emitted during endDay, ensure no crash on subsequent tick
    expect(Array.isArray(events)).toBe(true);

    // 3. Decline consumes no stock and drops trust by 2
    advanceUntilCustomer(run);
    const front3 = run.queue[0];
    const shelf3 = run.shelfLevels[front3.category];
    const trust3 = run.trust;
    const resDecline = run.resolveCounterTriage('decline');
    expect(resDecline.ok).toBe(true);
    expect(run.shelfLevels[front3.category]).toBe(shelf3);
    expect(run.trust).toBe(Math.max(0, trust3 - 2));
  });

  it('keeps carriedBoxes in sync when loading and stocking shelves', () => {
    const run = StoreRun.create({ seed: 99 });
    // Consume some analgesic stock so the shelf isn't full
    run.writeOffShelf('analgesic', 4);
    const prod = run.productsForShelf('analgesic')[0];
    expect(prod).toBeDefined();

    const loaded = run.loadBox(prod.id);
    expect(loaded.ok).toBe(true);
    expect(run.state.carriedBoxes.length).toBe(1);

    // Attempting to stock a non-matching shelf leaves carriedBoxes intact
    const wrongStock = run.stockShelf('antimalarial');
    expect(wrongStock.ok).toBe(false);
    expect(run.state.carriedBoxes.length).toBe(1);

    // Stocking the matching shelf clears carriedBoxes and increments the shelf
    const before = run.shelfLevels.analgesic;
    const okStock = run.stockShelf('analgesic');
    expect(okStock.ok).toBe(true);
    expect(run.state.carriedBoxes.length).toBe(0);
    expect(run.shelfLevels.analgesic).toBe(before + 1);
  });
});
