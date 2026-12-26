import { describe, expect, it } from 'vitest';
import { PRODUCTS, QueuedCustomer, shelfCategoryOf } from '../../src/sim/progression';
import { buildTriagePrompt } from '../../src/ui/sim3d/TriageDirector';

function makeCustomer(overrides: Partial<QueuedCustomer> = {}): QueuedCustomer {
  return {
    id: 'c_1_alpha',
    name: 'Mama Ngozi',
    title: 'Neighbourhood matriarch',
    productId: 'prd_painaway_500',
    category: 'analgesic',
    patience: 30,
    patienceMax: 30,
    budget: 5000,
    revenue: 4000,
    items: 2,
    unitPrice: 2000,
    isVip: false,
    archetype: 'regular',
    archetypeName: 'Regular',
    archetypeTell: 'Buys steady',
    preferredCategory: 'analgesic',
    ...overrides,
  };
}

describe('TriageDirector.buildTriagePrompt', () => {
  it('produces deterministic standard prompts with 4 options and scaled prices', () => {
    const cust = makeCustomer({ id: 'c_std_01', archetype: 'regular', revenue: 5000, items: 2 });
    const p1 = buildTriagePrompt(cust, 1.0);
    const p2 = buildTriagePrompt(cust, 1.0);
    expect(p1).toEqual(p2);
    expect(p1.scenario).toBe('standard');
    expect(p1.options.map((o) => o.key)).toEqual(['1', '2', '3', '4']);
    expect(p1.options[0].action).toBe('dispense');
    expect(p1.options[0].tag).toContain('₦5,000');

    const pBoosted = buildTriagePrompt(cust, 1.2);
    expect(pBoosted.options[0].tag).toContain('₦6,000');
  });

  it('generates haggle prompts for students with credit and fractional options', () => {
    const student = makeCustomer({
      id: 'c_student_1',
      archetype: 'student',
      archetypeName: 'Student',
      items: 2,
      revenue: 3000,
    });
    const prompt = buildTriagePrompt(student, 1.0);
    expect(prompt.scenario).toBe('haggle');
    expect(prompt.scenarioBadge).toBe('STUDENT HAGGLE');
    expect(prompt.options.map((o) => o.action)).toEqual([
      'dispense',
      'cut_price',
      'fractional',
      'credit',
    ]);
    expect(prompt.options[2].minUnits).toBe(1);
    expect(prompt.options[3].minUnits).toBe(2);
  });

  it('surfaces rx_dilemma and pos_lag scenarios with matching actions', () => {
    let foundRx = false;
    let foundPos = false;

    for (let i = 0; i < 60; i++) {
      const rxCust = makeCustomer({
        id: `c_rx_${i}`,
        productId: 'prd_clavumed_625',
        category: 'antibiotic',
        items: 2,
      });
      const rxPrompt = buildTriagePrompt(rxCust, 1.0);
      if (rxPrompt.scenario === 'rx_dilemma') {
        foundRx = true;
        expect(rxPrompt.rxSlip).toBeDefined();
        expect(rxPrompt.rxSlip?.stamped).toBe(false);
        expect(rxPrompt.options.map((o) => o.action)).toEqual([
          'unprescribed_rx_refuse',
          'unprescribed_rx_sell',
          'decline',
        ]);
        expect(rxPrompt.options[0].minUnits).toBe(1);
        expect(rxPrompt.options[1].minUnits).toBe(2);
        expect(rxPrompt.options[2].minUnits).toBe(0);
      }

      const posCust = makeCustomer({
        id: `c_pos_${i}`,
        archetype: 'runner',
        archetypeName: 'Runner',
        items: 1,
      });
      const posPrompt = buildTriagePrompt(posCust, 1.0);
      if (posPrompt.scenario === 'pos_lag') {
        foundPos = true;
        expect(posPrompt.options.map((o) => o.action)).toEqual([
          'pos_trust',
          'pos_hold',
          'decline',
        ]);
      }
    }

    expect(foundRx).toBe(true);
    expect(foundPos).toBe(true);
  });

  it('produces valid non-empty quotes and labels for every catalog product', () => {
    for (const prod of PRODUCTS) {
      const cust = makeCustomer({
        id: `c_prod_${prod.id}`,
        productId: prod.id,
        category: shelfCategoryOf(prod),
        items: 1,
      });
      const prompt = buildTriagePrompt(cust, 1.0);
      expect(prompt.productName).toBe(prod.name);
      expect(prompt.quote.length).toBeGreaterThan(15);
      expect(prompt.options.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('produces symptom_consult prompts with hidden product header and exactly 1 correct diagnosis', () => {
    let foundConsult = false;
    for (let i = 0; i < 40; i++) {
      const cust = makeCustomer({
        id: `c_sym_${i}`,
        archetype: 'regular',
        productId: 'prd_malaguard_forte',
        category: 'antimalarial',
        items: 2,
      });
      const prompt = buildTriagePrompt(cust, 1.0, { enableSymptomConsult: true });
      if (prompt.scenario === 'symptom_consult') {
        foundConsult = true;
        expect(prompt.hideProductInHeader).toBe(true);
        const matches = prompt.options.filter((o) => o.diagnosisMatch === 'correct');
        const wrongs = prompt.options.filter((o) => o.diagnosisMatch === 'wrong');
        expect(matches.length).toBe(1);
        expect(wrongs.length).toBe(2);
        expect(matches[0].action).toBe('dispense');
        expect(wrongs.every((w) => w.action === 'decline')).toBe(true);
        // All 3 clinical dispensing options require the same minUnits so low stock never leaks the answer
        expect(matches[0].minUnits).toBe(2);
        expect(wrongs.every((w) => w.minUnits === 2)).toBe(true);
        // Non-breaking joiner prevents "+₦..." from splitting mid-number across lines
        expect(matches[0].tag).toContain('+\u2060₦');
      }
    }
    expect(foundConsult).toBe(true);
  });

  it('produces pharmacist counsel_check prompts, curated Day 1 steps, and stranger-only POS bounce risk', () => {
    const cust = makeCustomer({ id: 'c_day1_test', archetype: 'regular', items: 3 });
    // Day 1 curated steps 0..5 walk through standard -> haggle -> symptom -> pos -> counsel -> standard
    expect(buildTriagePrompt(cust, 1.0, { day1Step: 0 }).scenario).toBe('standard');
    expect(buildTriagePrompt(cust, 1.0, { day1Step: 1 }).scenario).toBe('haggle');
    expect(buildTriagePrompt(cust, 1.0, { day1Step: 2 }).scenario).toBe('symptom_consult');
    expect(buildTriagePrompt(cust, 1.0, { day1Step: 3 }).scenario).toBe('pos_lag');
    const counsel = buildTriagePrompt(cust, 1.0, { day1Step: 4 });
    expect(counsel.scenario).toBe('counsel_check');
    const safeCounsel = counsel.options.filter((o) => o.diagnosisMatch === 'correct');
    const unsafeCounsel = counsel.options.filter((o) => o.diagnosisMatch === 'wrong');
    expect(safeCounsel.length).toBe(1);
    expect(unsafeCounsel.length).toBe(1);
    // Both dispensing advice options enforce the same shelf stock gate
    expect(safeCounsel[0].minUnits).toBe(3);
    expect(unsafeCounsel[0].minUnits).toBe(3);

    // Trusted regulars never bounce POS transfers; strangers can bounce
    let strangerBounceSeen = false;
    for (let i = 0; i < 40; i++) {
      const c = makeCustomer({ id: `c_pos_risk_${i}`, archetype: 'runner' });
      const trustedPrompt = buildTriagePrompt(c, 1.0, { day1Step: 3, isTrustedRegular: true });
      expect(trustedPrompt.posWillBounce).toBe(false);
      const strangerPrompt = buildTriagePrompt(c, 1.0, { day1Step: 3, isTrustedRegular: false });
      if (strangerPrompt.posWillBounce) strangerBounceSeen = true;
    }
    expect(strangerBounceSeen).toBe(true);
  });
});
