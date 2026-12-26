import { PRODUCTS_BY_ID, QueuedCustomer, ShelfCategory, TriageAction } from '../../sim/progression';

export type TriageScenarioKind =
  | 'standard'
  | 'haggle'
  | 'rx_dilemma'
  | 'pos_lag'
  | 'symptom_consult'
  | 'counsel_check';

export interface TriageOption {
  key: '1' | '2' | '3' | '4';
  action: TriageAction;
  label: string;
  tag: string;
  tone: 'primary' | 'trust' | 'risk' | 'muted';
  minUnits: number;
  /** Present on symptom_consult & counsel_check options to judge clinical accuracy. */
  diagnosisMatch?: 'correct' | 'wrong';
}

export interface RxSlipSummary {
  doctor: string;
  clinic: string;
  dateLabel: string;
  stamped: boolean;
  issue: string;
}

export interface TriagePrompt {
  customerId: string;
  scenario: TriageScenarioKind;
  scenarioBadge: string;
  quote: string;
  productName: string;
  unitDesc: string;
  itemsNeeded: number;
  category: ShelfCategory;
  options: TriageOption[];
  /** Shown on rx_dilemma cards so the player can visually inspect the missing/expired script. */
  rxSlip?: RxSlipSummary;
  /** True on symptom_consult so the card hides the answer in the header until diagnosed! */
  hideProductInHeader?: boolean;
  /** True on pos_lag when an unfamiliar customer's transfer will actually bounce if trusted blindly! */
  posWillBounce?: boolean;
  /** Loyalty badge shown for returning Bode Thomas regulars. */
  regularBadge?: string;
}

export interface TriageBuildOpts {
  /** Enables hands-on symptom diagnosis consultations (hidden medicine name + clinical choices). */
  enableSymptomConsult?: boolean;
  /** Enables pharmacist clinical safety counseling questions. */
  enableCounselCheck?: boolean;
  /** Whether this customer is a known/trusted regular (prevents POS bounce). */
  isTrustedRegular?: boolean;
  /** Optional loyalty pill label shown on the card. */
  regularBadge?: string;
  /** Forces a curated Day 1 tutorial-free pacing sequence for the first 6 serves (0..5). */
  day1Step?: number;
}

/** Product-specific Lagos pharmacy dialogue so quotes ALWAYS match the medicine requested. */
const PRODUCT_QUOTES: Record<string, string[]> = {
  prd_painaway_500: [
    'Headache dey pound me since morning. Give me original Painaway strip abeg!',
    'Waist pain from Surulere traffic finish me — original Painaway 500 please!',
  ],
  prd_feverease_extra: [
    'Body hot and chills just start. Abeg package FeverEase Extra sharp-sharp!',
    'My temperature dey rise since last night — give me genuine FeverEase!',
  ],
  prd_malaguard_forte: [
    'Bitter taste in mouth, chills since yesterday — gold-seal Malaguard Forte abeg!',
    'Malaria wan floor me! Give me the genuine adult course of Malaguard.',
  ],
  prd_coughcalm_elixir: [
    'Dry cough and chest tightness since rain beat me! One Coughcalm Elixir please.',
    'Catarrh and sore throat won’t let me sleep — Coughcalm syrup abeg!',
  ],
  prd_stomacare_susp: [
    'Heartburn dey pepper my chest since afternoon! Give me Stomacare Suspension.',
    'My ulcer dey disturb me today — genuine Stomacare bottle please!',
  ],
  prd_kidease_paediatric: [
    'My baby body hot since midnight, abeg original KidEase paediatric syrup only!',
    'Little one is teething and crying — KidEase syrup please, sister!',
  ],
  prd_clavumed_625: [
    'Doctor wrote me Clavumed 625 for throat infection — check original seal please.',
    'Severe wound infection, pharmacist. I need a full genuine box of Clavumed 625.',
  ],
  prd_bpsteady_5: [
    'Monthly BP-Steady 5 refill — I only buy my blood pressure medicine here.',
    'Dizziness and high BP checkup today. Give me my regular BP-Steady 5 bottle.',
  ],
  prd_wounda_seal: [
    'I scraped my arm on iron sheet outside — abeg Wounda-Seal antiseptic & gauze!',
    'Small kitchen cut, needs cleaning quick — give me Wounda-Seal please!',
  ],
  prd_vitaboost_complex: [
    'Work stress drain my energy this week — give me Vitaboost Complex softgels!',
    'Just recovering from fever, I need Vitaboost Complex to build strength back.',
  ],
  prd_chillvial_safe: [
    'Make sure this Chillvial came straight from 2–8°C fridge o! Clinic sent me.',
    'Need a cold-chain Chillvial Safe — is your pharmacy fridge steady today?',
  ],
};

/** Symptom-only quotes (never naming the drug) for hands-on pharmacist consultations. */
const SYMPTOM_CONSULT_CASES: Record<
  string,
  { symptomQuote: string; correctLabel: string; distractors: [string, string] }
> = {
  prd_painaway_500: {
    symptomQuote: 'Pharmacist, throbbing tension headache and stiff neck from Eko Bridge fumes — no fever, no bitter mouth. What should I take?',
    correctLabel: 'Painaway 500 (Analgesic)',
    distractors: ['Malaguard Forte (Antimalarial)', 'Stomacare (Antacid)'],
  },
  prd_feverease_extra: {
    symptomQuote: 'My whole body feels hot and achy since dawn, mild temperature spike — I just need quick fever & ache relief.',
    correctLabel: 'FeverEase Extra (Antipyretic)',
    distractors: ['Coughcalm Elixir (Syrup)', 'Wounda-Seal (Antiseptic)'],
  },
  prd_malaguard_forte: {
    symptomQuote: 'Evening chills, bitter taste in my mouth, joint aches since Surulere rains started — please advise!',
    correctLabel: 'Malaguard Forte (ACT Course)',
    distractors: ['Stomacare (Heartburn)', 'Vitaboost (Multivitamin)'],
  },
  prd_coughcalm_elixir: {
    symptomQuote: 'Tickling dry cough keeping the whole compound awake since rain beat me on Tuesday — chest feels tight.',
    correctLabel: 'Coughcalm Elixir (Cough Syrup)',
    distractors: ['Painaway 500 (Headache)', 'Malaguard Forte (Malaria)'],
  },
  prd_stomacare_susp: {
    symptomQuote: 'Burning acid right under my breastbone after late-night suya — feels like pepper in my stomach!',
    correctLabel: 'Stomacare Suspension (Antacid)',
    distractors: ['Malaguard Forte (Malaria)', 'FeverEase Extra (Fever)'],
  },
  prd_kidease_paediatric: {
    symptomQuote: 'My three-year-old is crying with warm forehead and teething discomfort — I need a gentle child-safe dose only.',
    correctLabel: 'KidEase Paediatric Syrup',
    distractors: ['Painaway 500 (Adult Tablet)', 'Clavumed 625 (Adult Rx)'],
  },
  prd_wounda_seal: {
    symptomQuote: 'Rusty iron sheet caught my forearm near the bus stop — bleeding stopped, I need to clean and dress it cleanly.',
    correctLabel: 'Wounda-Seal Antiseptic Pack',
    distractors: ['Stomacare (Stomach)', 'Coughcalm (Cough Syrup)'],
  },
  prd_vitaboost_complex: {
    symptomQuote: 'I just cleared malaria last week, appetite is back, but my legs still feel weak at work. Anything to rebuild strength?',
    correctLabel: 'Vitaboost Complex Softgels',
    distractors: ['Clavumed 625 (Antibiotic)', 'Stomacare (Antacid)'],
  },
  prd_bpsteady_5: {
    symptomQuote: 'My morning blood-pressure cuff read high again and I just ran out of my daily maintenance tablets.',
    correctLabel: 'BP-Steady 5 Refill',
    distractors: ['FeverEase Extra (Fever)', 'Coughcalm Elixir (Syrup)'],
  },
  prd_clavumed_625: {
    symptomQuote: 'Doctor at LUTH confirmed bacterial throat infection and sent me with this valid stamped script.',
    correctLabel: 'Clavumed 625 (Stamped Rx)',
    distractors: ['Vitaboost Complex (Tonic)', 'Stomacare (Antacid)'],
  },
  prd_chillvial_safe: {
    symptomQuote: 'Maternity clinic sent me for the refrigerated biologic vial — must have stayed strictly between 2–8°C.',
    correctLabel: 'Chillvial Safe (Cold-Chain)',
    distractors: ['Painaway 500 (Analgesic)', 'Malaguard Forte (Malaria)'],
  },
};

const HAGGLE_LINES = [
  'My pocket tight today o, sister. Cut small discount or half strip for me?',
  'Abeg price don rise everywhere — fit do fair deal or write my name for book?',
  'Budget dey cry today! Small price cut or half card, I go always come back!',
];

const RX_DILEMMA_LINES = [
  'No doctor paper with me o — just sell me the strong Rx pack, I go pay extra!',
  'I sabi what works for me! Forget prescription, name your price right now.',
];

const RX_SLIPS: ReadonlyArray<RxSlipSummary> = [
  {
    doctor: 'None presented',
    clinic: 'Verbal request only',
    dateLabel: 'NO SCRIPT',
    stamped: false,
    issue: 'Missing valid doctor signature & clinic stamp',
  },
  {
    doctor: 'Dr. K. Balogun (photocopy)',
    clinic: 'Surulere Annex',
    dateLabel: 'EXPIRED · 9 MONTHS OLD',
    stamped: false,
    issue: 'Expired photocopy — stamp blurred & unverifiable',
  },
];

const POS_LAG_LINES = [
  'I don send the transfer! Bank network just dey slow — abeg trust me let me go!',
  'My debit alert don drop for my phone, POS just dey spin. Let me rush!',
];

interface CounselCase {
  question: string;
  safeLabel: string;
  safeTag: string;
  unsafeLabel: string;
  unsafeTag: string;
}

const COUNSEL_CASES: ReadonlyArray<CounselCase> = [
  {
    question: 'Pharmacist, I have stomach ulcer — can I swallow two tablets on an empty stomach right now?',
    safeLabel: 'Advise Taking After Food + Gentle Dose',
    safeTag: 'Clinically Safe · +4 Trust',
    unsafeLabel: '“No wahala, swallow on empty stomach”',
    unsafeTag: 'Risky Advice · Ulcer Flare',
  },
  {
    question: 'Can I break one adult malaria tablet in half for my four-year-old child at home?',
    safeLabel: 'Weight-Based Paediatric Dose Only',
    safeTag: 'Clinically Safe · +4 Trust',
    unsafeLabel: '“Yes, just split the adult tablet”',
    unsafeTag: 'Risky Advice · Overdose Hazard',
  },
  {
    question: 'If my fever drops tomorrow morning, can I stop the course and keep the rest for next month?',
    safeLabel: 'Finish Full Prescribed Course',
    safeTag: 'Clinically Safe · +4 Trust',
    unsafeLabel: '“Sure, save the remaining strips”',
    unsafeTag: 'Risky Advice · Resistance Risk',
  },
  {
    question: 'My friend gave me two leftover herbal bottles — okay to mix them with this tonight?',
    safeLabel: 'Avoid Unverified Herbal Mixes',
    safeTag: 'Clinically Safe · +4 Trust',
    unsafeLabel: '“Mix everything, faster healing”',
    unsafeTag: 'Risky Advice · Liver Toxicity',
  },
];

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

const fmtNaira = (n: number): string => `₦${Math.round(n).toLocaleString('en-NG')}`;
const fmtPlusNaira = (n: number): string => `+\u2060${fmtNaira(n)}`;

export function buildTriagePrompt(
  cust: QueuedCustomer,
  revenueMultiplier: number,
  opts: TriageBuildOpts = {}
): TriagePrompt {
  const prod = PRODUCTS_BY_ID.get(cust.productId);
  const h = hashStr(cust.id);
  const fullPrice = Math.round(cust.revenue * revenueMultiplier);
  const consultBonusPrice = Math.round(fullPrice * 1.15);
  const cutPrice = Math.max(200, Math.round(fullPrice * 0.85));
  const halfPrice = Math.max(600, Math.round(fullPrice * 0.55));
  const creditNow = Math.round(fullPrice * 0.35);
  const creditLater = Math.max(2000, Math.round(fullPrice * 1.15));
  const rxRiskPrice = Math.round(fullPrice * 1.9);

  let scenario: TriageScenarioKind = 'standard';
  if (typeof opts.day1Step === 'number' && opts.day1Step >= 0 && opts.day1Step <= 5) {
    const day1Order: TriageScenarioKind[] = [
      'standard',
      'haggle',
      'symptom_consult',
      'pos_lag',
      'counsel_check',
      'standard',
    ];
    scenario = day1Order[opts.day1Step];
    if (scenario === 'symptom_consult' && !SYMPTOM_CONSULT_CASES[cust.productId]) {
      scenario = 'standard';
    }
  } else if ((prod?.requiresPrescription || cust.category === 'antibiotic') && h % 3 === 0) {
    scenario = 'rx_dilemma';
  } else if (h % 5 === 1 && (cust.archetype === 'runner' || cust.archetype === 'aunty')) {
    scenario = 'pos_lag';
  } else if (cust.archetype === 'student' || (cust.archetype === 'mama' && h % 2 === 0)) {
    scenario = 'haggle';
  } else if (opts.enableCounselCheck && h % 5 === 3) {
    scenario = 'counsel_check';
  } else if (opts.enableSymptomConsult && SYMPTOM_CONSULT_CASES[cust.productId] && h % 3 === 2) {
    scenario = 'symptom_consult';
  }

  const productName = prod?.name ?? cust.category.replace('_', ' ');
  const unitDesc = `${cust.items}× ${prod?.unitDescription ?? 'pack'}`;

  if (scenario === 'counsel_check') {
    const c = COUNSEL_CASES[h % COUNSEL_CASES.length];
    const swap = h % 2 === 1;
    const firstIsSafe = !swap;
    const safeOpt: TriageOption = {
      key: firstIsSafe ? '1' : '2',
      action: 'dispense',
      label: c.safeLabel,
      tag: `${fmtPlusNaira(fullPrice)} · ${c.safeTag}`,
      tone: 'trust',
      minUnits: cust.items,
      diagnosisMatch: 'correct',
    };
    const unsafeOpt: TriageOption = {
      key: firstIsSafe ? '2' : '1',
      action: 'decline',
      label: c.unsafeLabel,
      tag: `${fmtPlusNaira(fullPrice)}? · ${c.unsafeTag}`,
      tone: 'risk',
      minUnits: cust.items,
      diagnosisMatch: 'wrong',
    };
    return {
      customerId: cust.id,
      scenario,
      scenarioBadge: 'PHARMACIST COUNSEL · +4 TRUST',
      quote: c.question,
      productName,
      unitDesc,
      itemsNeeded: cust.items,
      category: cust.category,
      regularBadge: opts.regularBadge,
      options: [
        ...(firstIsSafe ? [safeOpt, unsafeOpt] : [unsafeOpt, safeOpt]),
        {
          key: '3',
          action: 'decline',
          label: 'Refer to Clinic Doctor',
          tag: 'No Stock Used · Safe Referral',
          tone: 'muted',
          minUnits: 0,
        },
      ],
    };
  }

  if (scenario === 'rx_dilemma') {
    const rxSlip = RX_SLIPS[h % RX_SLIPS.length];
    return {
      customerId: cust.id,
      scenario,
      scenarioBadge: 'RX DILEMMA',
      quote: RX_DILEMMA_LINES[h % RX_DILEMMA_LINES.length],
      productName,
      unitDesc,
      itemsNeeded: cust.items,
      category: cust.category,
      rxSlip,
      regularBadge: opts.regularBadge,
      options: [
        {
          key: '1',
          action: 'unprescribed_rx_refuse',
          label: 'Ethical OTC Substitute',
          tag: `${fmtPlusNaira(halfPrice)} · 1 Unit · +4 Trust`,
          tone: 'trust',
          minUnits: 1,
        },
        {
          key: '2',
          action: 'unprescribed_rx_sell',
          label: 'Sell Without Script',
          tag: `${fmtPlusNaira(rxRiskPrice)} · −4 Trust · Audit Risk`,
          tone: 'risk',
          minUnits: cust.items,
        },
        {
          key: '3',
          action: 'decline',
          label: 'Politely Turn Away',
          tag: 'No Stock Used · −2 Trust',
          tone: 'muted',
          minUnits: 0,
        },
      ],
    };
  }

  if (scenario === 'symptom_consult') {
    const c = SYMPTOM_CONSULT_CASES[cust.productId];
    // Deterministically permute the 3 clinical choices so the answer isn't always slot 1!
    const rawChoices: Array<{ label: string; match: 'correct' | 'wrong' }> = [
      { label: c.correctLabel, match: 'correct' },
      { label: c.distractors[0], match: 'wrong' },
      { label: c.distractors[1], match: 'wrong' },
    ];
    const shift = h % 3;
    const ordered = [
      rawChoices[shift],
      rawChoices[(shift + 1) % 3],
      rawChoices[(shift + 2) % 3],
    ];
    const keys: Array<'1' | '2' | '3'> = ['1', '2', '3'];
    return {
      customerId: cust.id,
      scenario,
      scenarioBadge: 'SYMPTOM CONSULT · +15% BONUS',
      quote: c.symptomQuote,
      productName,
      unitDesc,
      itemsNeeded: cust.items,
      category: cust.category,
      hideProductInHeader: true,
      regularBadge: opts.regularBadge,
      options: [
        ...ordered.map((choice, idx) => ({
          key: keys[idx],
          action: (choice.match === 'correct' ? 'dispense' : 'decline') as TriageAction,
          label: choice.label,
          tag: `Recommend & Dispense · ${fmtPlusNaira(consultBonusPrice)} if right`,
          tone: 'primary' as const,
          minUnits: cust.items,
          diagnosisMatch: choice.match,
        })),
        {
          key: '4',
          action: 'decline',
          label: 'Refer to Clinic',
          tag: 'No Stock Used · Safe Deferral',
          tone: 'muted',
          minUnits: 0,
        },
      ],
    };
  }

  if (scenario === 'pos_lag') {
    // Trusted regulars always clear; unfamiliar transfers carry a real 30% bounce risk!
    const posWillBounce = !opts.isTrustedRegular && h % 10 < 3;
    return {
      customerId: cust.id,
      scenario,
      scenarioBadge: 'POS NETWORK LAG',
      quote: POS_LAG_LINES[h % POS_LAG_LINES.length],
      productName,
      unitDesc,
      itemsNeeded: cust.items,
      category: cust.category,
      posWillBounce,
      regularBadge: opts.regularBadge,
      options: [
        {
          key: '1',
          action: 'pos_trust',
          label: 'Trust Transfer Alert',
          tag: opts.isTrustedRegular
            ? `${fmtPlusNaira(fullPrice)} · Known Regular (Safe) · +3 Trust`
            : `${fmtPlusNaira(fullPrice)} · Fast (+3 Trust · Unverified Risk!)`,
          tone: 'trust',
          minUnits: cust.items,
        },
        {
          key: '2',
          action: 'pos_hold',
          label: 'Hold for Bank SMS',
          tag: `${fmtPlusNaira(fullPrice)} · Guaranteed · Queue Waits`,
          tone: 'primary',
          minUnits: cust.items,
        },
        {
          key: '3',
          action: 'decline',
          label: 'Cash Only (Decline)',
          tag: 'No Stock Used · −2 Trust',
          tone: 'muted',
          minUnits: 0,
        },
      ],
    };
  }

  if (scenario === 'haggle') {
    return {
      customerId: cust.id,
      scenario,
      scenarioBadge: cust.archetype === 'student' ? 'STUDENT HAGGLE' : 'NEIGHBORHOOD HAGGLE',
      quote: HAGGLE_LINES[h % HAGGLE_LINES.length],
      productName,
      unitDesc,
      itemsNeeded: cust.items,
      category: cust.category,
      regularBadge: opts.regularBadge,
      options: [
        {
          key: '1',
          action: 'dispense',
          label: 'Standard Retail',
          tag: `${fmtPlusNaira(fullPrice)} · Full Margin`,
          tone: 'primary',
          minUnits: cust.items,
        },
        {
          key: '2',
          action: 'cut_price',
          label: 'Fair Discount (−15%)',
          tag: `${fmtPlusNaira(cutPrice)} · +3 Trust`,
          tone: 'trust',
          minUnits: cust.items,
        },
        {
          key: '3',
          action: 'fractional',
          label: 'Cut Half Strip (1 unit)',
          tag: `${fmtPlusNaira(halfPrice)} · +4 Trust`,
          tone: 'trust',
          minUnits: 1,
        },
        {
          key: '4',
          action: 'credit',
          label: 'Auntie’s Credit Book',
          tag: `${fmtPlusNaira(creditNow)} now · ${fmtPlusNaira(creditLater)} in 2d · +5 Trust`,
          tone: 'trust',
          minUnits: cust.items,
        },
      ],
    };
  }

  const lines = PRODUCT_QUOTES[cust.productId] ?? [
    `Abeg give me genuine ${productName} — I trust this pharmacy!`,
  ];
  return {
    customerId: cust.id,
    scenario: 'standard',
    scenarioBadge: cust.archetypeName.toUpperCase(),
    quote: lines[h % lines.length],
    productName,
    unitDesc,
    itemsNeeded: cust.items,
    category: cust.category,
    regularBadge: opts.regularBadge,
    options: [
      {
        key: '1',
        action: 'dispense',
        label: 'Dispense Medicine',
        tag: `${fmtPlusNaira(fullPrice)} · +1 Trust`,
        tone: 'primary',
        minUnits: cust.items,
      },
      {
        key: '2',
        action: 'cut_price',
        label: 'Kind Neighbor Price',
        tag: `${fmtPlusNaira(cutPrice)} · +3 Trust`,
        tone: 'trust',
        minUnits: cust.items,
      },
      {
        key: '3',
        action: 'fractional',
        label: 'Half Blister (1 Unit)',
        tag: `${fmtPlusNaira(halfPrice)} · +4 Trust`,
        tone: 'trust',
        minUnits: 1,
      },
      {
        key: '4',
        action: 'decline',
        label: 'Turn Away',
        tag: '−2 Trust',
        tone: 'muted',
        minUnits: 0,
      },
    ],
  };
}
