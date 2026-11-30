import { describe, it, expect } from 'vitest';
import { StoreRun, TRADING_HOURS, TRADING_HOURS_IDS, TradingHours } from '../../src/sim/progression';
import {
  hudShellHtml,
  tradingHoursNoteText,
  tradingHoursPanelHtml,
} from '../../src/ui/arcade/ArcadeStoreHud';
import { nairaToSvgMarkup } from '../../src/ui/arcade/kit/naira';

const buttonTag = (html: string, id: TradingHours): string =>
  html.match(new RegExp(`<button[^>]*data-hours="${id}"[^>]*>[\\s\\S]*?</button>`))?.[0] ?? '';

const noteIn = (html: string): string =>
  html.match(/<em id="pharm-hours-note"[^>]*>([\s\S]*?)<\/em>/)?.[1] ?? '';

const naira = (n: number) => `₦${Math.round(n).toLocaleString('en-NG')}`;

/** A shop that can afford one hire, so the wage line is not all zeroes. */
const staffedRun = (): StoreRun => {
  const run = StoreRun.create({ cash: 500_000 });
  const hired = run.hire('cashier');
  expect(hired.ok).toBe(true);
  return run;
};

describe('trading-hours control', () => {
  it('renders all three options and marks exactly the active one', () => {
    const run = StoreRun.create();
    const html = tradingHoursPanelHtml(run);

    expect(html.match(/data-hours="/g) ?? []).toHaveLength(3);
    for (const id of TRADING_HOURS_IDS) expect(buttonTag(html, id)).not.toBe('');

    // Standard is the sim's opening choice, so the control must agree on paint.
    expect(run.tradingHours).toBe('standard');
    expect(buttonTag(html, 'standard')).toContain('class="hours-btn on"');
    expect(buttonTag(html, 'standard')).toContain('aria-pressed="true"');
    for (const id of ['early', 'late'] as TradingHours[]) {
      expect(buttonTag(html, id)).not.toContain(' on"');
      expect(buttonTag(html, id)).toContain('aria-pressed="false"');
    }
  });

  it('reflects a tap: the chosen option takes the active mark and the note', () => {
    const run = StoreRun.create();
    expect(run.setTradingHours('late')).toBe('late');

    const html = tradingHoursPanelHtml(run);
    expect(buttonTag(html, 'late')).toContain('class="hours-btn on"');
    expect(buttonTag(html, 'late')).toContain('aria-pressed="true"');
    expect(buttonTag(html, 'standard')).toContain('aria-pressed="false"');
    expect(noteIn(html)).toBe(tradingHoursNoteText(run));
    expect(noteIn(html)).toContain('10–23');
  });

  it('prints the sim quote for every mode, not a copied string', () => {
    for (const run of [StoreRun.create(), staffedRun()]) {
      for (const id of TRADING_HOURS_IDS) {
        run.setTradingHours(id);
        const q = run.tradingHoursQuote;
        const note = tradingHoursNoteText(run);

        expect(note, id).toContain(`${q.opensAt}–${q.closesAt}`);
        expect(note, id).toContain(`${q.customersPerHourPct}% walk-ins/hr`);
        expect(note, id).toContain(`${q.rushSeconds}s rush`);
        expect(note, id).toContain(`wages ${naira(q.wageCost)}`);
        if (q.wagePremium !== 0) {
          const sign = q.wagePremium > 0 ? '+' : '−';
          expect(note, id).toContain(`(${sign}${naira(Math.abs(q.wagePremium))})`);
        }
        if (q.patiencePct !== 100) expect(note, id).toContain(`patience ${q.patiencePct}%`);
        else expect(note, id).not.toContain('patience 100%');
        if (q.nextMorningPatiencePct !== 100) expect(note, id).toContain(`tomorrow ${q.nextMorningPatiencePct}%`);
        else expect(note, id).not.toContain('tomorrow 100%');
      }
    }
  });

  it('states the wage direction each option carries, from the spec', () => {
    const html = tradingHoursPanelHtml(StoreRun.create());
    for (const id of TRADING_HOURS_IDS) {
      const spec = TRADING_HOURS[id];
      const pct = Math.round((1 - spec.wageMultiplier) * 100);
      const tag = buttonTag(html, id);
      if (pct > 0) expect(tag).toContain(`−${pct}% wages`);
      if (pct < 0) expect(tag).toContain(`+${-pct}% overtime`);
      if (spec.lateEveningRevenue > 1) {
        expect(tag).toContain(`+${Math.round((spec.lateEveningRevenue - 1) * 100)}% evenings`);
      }
    }
    // Early is cheaper, late carries overtime, standard carries neither.
    expect(buttonTag(html, 'early')).toContain('−10% wages');
    expect(buttonTag(html, 'late')).toContain('+25% overtime');
    expect(buttonTag(html, 'standard')).not.toContain('% wages');
  });

  it('warns about an unstaffed late night only when nobody is hired', () => {
    const run = StoreRun.create({ cash: 500_000 });

    // No staff: early and standard are free of the warning, late is not.
    for (const id of ['early', 'standard'] as TradingHours[]) {
      run.setTradingHours(id);
      expect(tradingHoursNoteText(run)).not.toContain('UNSTAFFED');
    }
    run.setTradingHours('late');
    expect(run.hasStaff).toBe(false);
    expect(run.tradingHoursQuote.trustDelta).toBeLessThan(0);
    const unstaffed = tradingHoursNoteText(run);
    expect(unstaffed).toContain(`UNSTAFFED: −${Math.abs(run.tradingHoursQuote.trustDelta)} trust at close`);
    expect(noteIn(tradingHoursPanelHtml(run))).toBe(unstaffed);

    // One hire removes it, because the quote says the shift is covered.
    expect(run.hire('cashier').ok).toBe(true);
    expect(run.staffCount).toBe(1);
    expect(run.tradingHoursQuote.trustDelta).toBe(0);
    expect(tradingHoursNoteText(run)).not.toContain('UNSTAFFED');
  });

  it('ships an empty slot in the shell and leaves the naira to the render boundary', () => {
    const shell = hudShellHtml();
    expect(shell).toContain('id="pharm-hours"');
    // No option, no number: the first paint comes from the sim.
    expect(shell).not.toContain('data-hours');

    const raw = tradingHoursPanelHtml(staffedRun());
    expect(raw).toContain('₦');
    const rendered = nairaToSvgMarkup(raw);
    expect(rendered).not.toContain('₦');
    expect(rendered).toContain('class="naira-mark"');
  });
});
