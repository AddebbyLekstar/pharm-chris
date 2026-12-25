import { PRODUCTS_BY_ID, QueuedCustomer, ShelfCategory, TriageAction } from '../../sim/progression';

export type TriageScenarioKind = 'standard' | 'haggle' | 'rx_dilemma' | 'pos_lag';

export interface TriageOption {
  key: '1' | '2' | '3' | '4';
  action: TriageAction;
  label: string;
  tag: string;
  tone: 'primary' | 'trust' | 'risk' | 'muted';
  minUnits: number;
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

const HAGGLE_LINES = [
  'My pocket tight today o, sister. Cut small discount or half strip for me?',
  'Abeg price don rise everywhere — fit do fair deal or write my name for book?',
  'Budget dey cry today! Small price cut or half card, I go always come back!',
];

const RX_DILEMMA_LINES = [
  'No doctor paper with me o — just sell me the strong Rx pack, I go pay extra!',
  'I sabi what works for me! Forget prescription, name your price right now.',
];

const POS_LAG_LINES = [
  'I don send the transfer! Bank network just dey slow — abeg trust me let me go!',
  'My debit alert don drop for my phone, POS just dey spin. Let me rush!',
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

export function buildTriagePrompt(
  cust: QueuedCustomer,
  revenueMultiplier: number
): TriagePrompt {
  const prod = PRODUCTS_BY_ID.get(cust.productId);
  const h = hashStr(cust.id);
  const fullPrice = Math.round(cust.revenue * revenueMultiplier);
  const cutPrice = Math.max(200, Math.round(fullPrice * 0.85));
  const halfPrice = Math.max(600, Math.round(fullPrice * 0.55));
  const creditNow = Math.round(fullPrice * 0.35);
  const creditLater = Math.max(2000, Math.round(fullPrice * 1.15));
  const rxRiskPrice = Math.round(fullPrice * 1.9);

  let scenario: TriageScenarioKind = 'standard';
  if ((prod?.requiresPrescription || cust.category === 'antibiotic') && h % 3 === 0) {
    scenario = 'rx_dilemma';
  } else if (h % 5 === 1 && (cust.archetype === 'runner' || cust.archetype === 'aunty')) {
    scenario = 'pos_lag';
  } else if (cust.archetype === 'student' || (cust.archetype === 'mama' && h % 2 === 0)) {
    scenario = 'haggle';
  }

  const productName = prod?.name ?? cust.category.replace('_', ' ');
  const unitDesc = `${cust.items}× ${prod?.unitDescription ?? 'pack'}`;

  if (scenario === 'rx_dilemma') {
    return {
      customerId: cust.id,
      scenario,
      scenarioBadge: 'RX DILEMMA',
      quote: RX_DILEMMA_LINES[h % RX_DILEMMA_LINES.length],
      productName,
      unitDesc,
      itemsNeeded: cust.items,
      category: cust.category,
      options: [
        {
          key: '1',
          action: 'unprescribed_rx_refuse',
          label: 'Ethical OTC Substitute',
          tag: `+${fmtNaira(halfPrice)} · 1 Unit · +4 Trust`,
          tone: 'trust',
          minUnits: 1,
        },
        {
          key: '2',
          action: 'unprescribed_rx_sell',
          label: 'Sell Without Script',
          tag: `+${fmtNaira(rxRiskPrice)} · −4 Trust · Audit Risk`,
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

  if (scenario === 'pos_lag') {
    return {
      customerId: cust.id,
      scenario,
      scenarioBadge: 'POS NETWORK LAG',
      quote: POS_LAG_LINES[h % POS_LAG_LINES.length],
      productName,
      unitDesc,
      itemsNeeded: cust.items,
      category: cust.category,
      options: [
        {
          key: '1',
          action: 'pos_trust',
          label: 'Trust Transfer Alert',
          tag: `+${fmtNaira(fullPrice)} · +3 Trust · Fast`,
          tone: 'trust',
          minUnits: cust.items,
        },
        {
          key: '2',
          action: 'pos_hold',
          label: 'Hold for Bank SMS',
          tag: `+${fmtNaira(fullPrice)} · Queue Waits`,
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
      options: [
        {
          key: '1',
          action: 'dispense',
          label: 'Standard Retail',
          tag: `+${fmtNaira(fullPrice)} · Full Margin`,
          tone: 'primary',
          minUnits: cust.items,
        },
        {
          key: '2',
          action: 'cut_price',
          label: 'Fair Discount (−15%)',
          tag: `+${fmtNaira(cutPrice)} · +3 Trust`,
          tone: 'trust',
          minUnits: cust.items,
        },
        {
          key: '3',
          action: 'fractional',
          label: 'Cut Half Strip (1 unit)',
          tag: `+${fmtNaira(halfPrice)} · +4 Trust`,
          tone: 'trust',
          minUnits: 1,
        },
        {
          key: '4',
          action: 'credit',
          label: 'Auntie’s Credit Book',
          tag: `+${fmtNaira(creditNow)} now · +${fmtNaira(creditLater)} in 2d · +5 Trust`,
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
    options: [
      {
        key: '1',
        action: 'dispense',
        label: 'Dispense Medicine',
        tag: `+${fmtNaira(fullPrice)} · +1 Trust`,
        tone: 'primary',
        minUnits: cust.items,
      },
      {
        key: '2',
        action: 'cut_price',
        label: 'Kind Neighbor Price',
        tag: `+${fmtNaira(cutPrice)} · +3 Trust`,
        tone: 'trust',
        minUnits: cust.items,
      },
      {
        key: '3',
        action: 'fractional',
        label: 'Half Blister (1 Unit)',
        tag: `+${fmtNaira(halfPrice)} · +4 Trust`,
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
