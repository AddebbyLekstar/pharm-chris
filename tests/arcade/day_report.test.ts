import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { dayReportHtml, hudCss, hudShellHtml } from '../../src/ui/arcade/ArcadeStoreHud';
import type { DayReport } from '../../src/sim/progression';

const report: DayReport = {
  day: 4,
  served: 32,
  revenue: 33740,
  cogs: 13300,
  wages: 7000,
  overhead: 6000,
  net: 7440,
  debtRepaid: 4464,
  cashAfter: 101000,
  debtAfter: 4195536,
  trust: 61,
  bankrupt: false,
};

describe('day-close ledger', () => {
  it('shows the whole reconciliation, not just the net', () => {
    const html = dayReportHtml(report);
    expect(html).toContain('Day 4 closed');
    expect(html).toContain('₦33,740'); // revenue
    expect(html).toContain('−₦13,300'); // stock bought
    expect(html).toContain('−₦7,000'); // wages
    expect(html).toContain('−₦6,000'); // overhead
    expect(html).toContain('₦7,440'); // net
    expect(html).toContain('₦4,464'); // debt service
    expect(html).toContain('₦4,195,536'); // debt left
  });

  it('states the daily pace needed to clear the debt', () => {
    const html = dayReportHtml(report);
    expect(html).toContain('Pace to clear');
    expect(html).toContain('87 days');
  });

  it('renders a loss as a negative net', () => {
    const html = dayReportHtml({ ...report, net: -2500 });
    expect(html).toContain('−₦2,500');
    expect(html).toContain('class="out"');
  });
});

describe('phone furniture', () => {
  it('declares viewport-fit=cover so the HUD can use the safe area', () => {
    const html = readFileSync(resolve(__dirname, '../../index.html'), 'utf8');
    expect(html).toContain('viewport-fit=cover');
  });

  it('pads the controls away from the home indicator', () => {
    const css = hudCss();
    expect(css).toContain('env(safe-area-inset-bottom');
    expect(css).toContain('env(safe-area-inset-top');
  });

  it('labels the onboarding escape hatch as what it is', () => {
    expect(hudShellHtml()).not.toContain('LET ME PLAY');
  });
});
