import { Customer } from './types';

export interface TriageScenario {
  id: string;
  customerId: string;
  customerName: string;
  customerTitle: string;
  prompt: string;
  kind: 'fractional' | 'unprescribed_rx' | 'credit_request' | 'pos_stall';
  optionA: { label: string; hint: string };
  optionB: { label: string; hint: string };
}

/**
 * The 5 iconic Bode Thomas regulars.
 * Canon-aligned: Emeka is strictly the dramatic Okada rider (never Okonkwo's collector),
 * Mama Ngozi knew Auntie Joke well, and every line is authentic Surulere Lagos voice.
 */
export const CUSTOMERS_ROSTER: Customer[] = [
  {
    id: 'cust_mama_ngozi',
    name: 'Mama Ngozi',
    title: 'Bode Thomas Matriarch',
    avatarKey: 'mama_ngozi',
    initialQuote: 'Headache, body hot since yesterday. Give me genuine medicine, Christiana my daughter.',
    symptoms: ['hot_body', 'headache', 'fever', 'chills'],
    symptomLabel: 'Headache, body hot since yesterday',
    matchedProductIds: ['prd_feverease_extra', 'prd_painaway_500', 'prd_malaguard_forte'],
    budget: 2500,
    mood: 'Haggling',
    patienceMax: 3,
    preferredPayment: 'pos_transfer',
    dialogue: {
      fairPrice: [
        "You get Auntie's hand. Take transfer!",
        'God go bless you! You get soft hand like Auntie Joke.',
      ],
      overpriced: [
        'Ah-ah! You wan buy aeroplane on top my headache?!',
        '₦{price}?! Jesu Kristi! Bring down that price before I call your mother!',
      ],
      wrongProduct: [
        'Ehen? My head is pounding and you give me this? Are you sure you studied pharmacy?!',
        'This is not what I asked for! Do you want to treat fever with stomach mixture?',
      ],
      exceedsBudget: [
        'Chris my daughter, I only brought ₦{budget} cash from house. Where will I find ₦{price}?',
        'My money no reach. Have mercy on an old woman or give me half pack!',
      ],
      fractionalOffer: [
        'Good girl. Cut the half blister for me. God will multiply your small shop.',
      ],
    },
  },
  {
    id: 'cust_emeka',
    name: 'Emeka',
    title: 'Dramatic Okada Rider',
    avatarKey: 'emeka_okada',
    initialQuote: 'Madam Chris, pothole on Eric Moore don disconnect my waist bone! Cut four tablets for ₦200 make I fit ride.',
    symptoms: ['waist_pain', 'body_pain'],
    symptomLabel: 'Body aches from riding potholes (Wants 4 tablets)',
    matchedProductIds: ['prd_painaway_500'],
    budget: 250,
    mood: 'Hurried',
    patienceMax: 2,
    preferredPayment: 'cash',
    dialogue: {
      fairPrice: [
        'You be correct Pharmacist! As my waist click back, I go carry passenger come here!',
        'Thanks for not chasing me away, Madam Chris! Balance my engine!',
      ],
      overpriced: [
        '₦{price} for four tablets?! Madam I look like Dangote?',
        'Bring down price jare, no be engine oil I come buy!',
      ],
      wrongProduct: [
        'Madam Chris, waist dey pain me you dey give me this one? You wan knock my engine?!',
      ],
      exceedsBudget: [
        'Haba Madam, I only have ₦{budget} cash! Sell 4 tablets or I go crash my bike!',
      ],
      fractionalOffer: [
        'You be correct Pharmacist! Thanks for not chasing me away, Madam Chris!',
        'Oya balance my engine with four tablets! God bless you.',
      ],
    },
  },
  {
    id: 'cust_bayo_danfo',
    name: 'Bayo Driver',
    title: 'Danfo King of Oshodi',
    avatarKey: 'bayo_danfo',
    initialQuote: 'Doc Chris! My waist dey pepper me! Traffic on Third Mainland Bridge almost break my back!',
    symptoms: ['waist_pain', 'body_pain', 'headache'],
    symptomLabel: 'Severe Waist & Body Pain',
    matchedProductIds: ['prd_painaway_500', 'prd_vitaboost_complex'],
    budget: 1500,
    mood: 'Hurried',
    patienceMax: 2,
    preferredPayment: 'cash',
    dialogue: {
      fairPrice: [
        'Sharp sharp! Oya hold your cash. Last bus dey load for Oshodi, make I tear the sachet now!',
        'You too much, Doc! Keep the change, my motor engine dey idle outside.',
      ],
      overpriced: [
        'Which kind agbero price be this?! You think say money dey grow for conductor hand?!',
        'Haba sister! You wan collect my whole day steering work for just four caplets?!',
      ],
      wrongProduct: [
        'Doc, waist dey pain me you dey give me antacid? My belly is strong like cement, na back dey kill me!',
      ],
      exceedsBudget: [
        'Pocket don dry sister! ₦{budget} na all I get for pocket after traffic today.',
      ],
    },
  },
  {
    id: 'cust_alabi_fintech',
    name: 'Alabi Fintech',
    title: 'Remote Product Manager',
    avatarKey: 'alabi_fintech',
    initialQuote: 'I have sprint planning in 10 minutes and this flu is destroying my focus. I will POS transfer.',
    symptoms: ['flu', 'catarrh', 'throat_pain', 'headache'],
    symptomLabel: 'Tech Flu & Throat Burn (Prefers POS transfer)',
    matchedProductIds: ['prd_coughcalm_elixir', 'prd_feverease_extra'],
    budget: 6000,
    mood: 'Patient',
    patienceMax: 4,
    preferredPayment: 'pos_transfer',
    dialogue: {
      fairPrice: [
        'Transfer initiated. Receipt generated. Smooth transaction, Chris. Good UX in this pharmacy.',
        'Great, debit alert just arrived on your terminal. Hope this elixir kicks in before standup.',
      ],
      overpriced: [
        'Wait, ₦{price}? The margin on this is wild. Are you running a startup valuation on OTC medicine?',
        'That markup is aggressive even for Victoria Island. Rebalance your pricing model.',
      ],
      wrongProduct: [
        'This is for bacterial wounds... I have an upper respiratory bug. Check your diagnostic index.',
      ],
      exceedsBudget: [
        'Even my monthly wellness allowance did not budget ₦{price} for this.',
      ],
    },
  },
  {
    id: 'cust_iya_basira',
    name: 'Iya Basira',
    title: 'Bode Thomas Buka Matron',
    avatarKey: 'iya_basira',
    initialQuote: 'Chris! Too much smoke from firewood and pepper don choke my chest. E dey scrape my throat!',
    symptoms: ['cough', 'chest_tightness', 'throat_pain'],
    symptomLabel: 'Firewood Smoke Cough & Chest Tightness',
    matchedProductIds: ['prd_coughcalm_elixir'],
    budget: 3500,
    mood: 'Dramatic',
    patienceMax: 3,
    preferredPayment: 'cash',
    dialogue: {
      fairPrice: [
        'Ehen! God bless your hand! If you come my buka this evening, goat meat head is free for you!',
        'Oya take cash. Better daughter with good heart.',
      ],
      overpriced: [
        'Yeepa! Chris do you want to kill Basira mother?! Where I wan see this kind money?!',
        'You wan make me sell my pot of soup to buy cough syrup?! Reduce am!',
      ],
      wrongProduct: [
        'Chest dey rattle like generator and you dey hand me blood pressure pills?! Do you want my pressure to rise?!',
      ],
      exceedsBudget: [
        'My food money for tomorrow is inside this ₦{budget}. My hand cannot stretch reach ₦{price}!',
      ],
    },
  },
];

/**
 * High-signal counter triage dilemmas that interrupt mindless auto-serving
 * and turn regulars into living Lagos pharmacy moments.
 */
export const COUNTER_TRIAGE_SCENARIOS: readonly TriageScenario[] = [
  {
    id: 'triage_emeka_half',
    customerId: 'cust_emeka',
    customerName: 'Emeka',
    customerTitle: 'Okada Rider',
    prompt: '“Madam Chris, pothole scatter my waist! I only hold ₦600 cash — cut half a blister for me now?”',
    kind: 'fractional',
    optionA: { label: 'Cut half blister (₦600)', hint: 'Smaller margin · +4 Trust & street referrals' },
    optionB: { label: 'Full pack only', hint: 'Full price if he pays · −2 Trust' },
  },
  {
    id: 'triage_ngozi_credit',
    customerId: 'cust_mama_ngozi',
    customerName: 'Mama Ngozi',
    customerTitle: 'Bode Thomas Matriarch',
    prompt: '“My grandchild is burning with fever and my purse is ₦1,200 short. Auntie Joke always wrote my name in the book.”',
    kind: 'credit_request',
    optionA: { label: 'Write her in the credit book', hint: 'Pays back +₦2,000 bonus in 2 days · +5 Trust' },
    optionB: { label: 'Insist on full cash today', hint: 'Keep cash flow tight · −4 Trust' },
  },
  {
    id: 'triage_rx_no_script',
    customerId: 'cust_bayo_danfo',
    customerName: 'Bayo Driver',
    customerTitle: 'Danfo Driver',
    prompt: '“No doctor time today, Doc — just pass me Clavumed 625 antibiotics straight, I pay double cash!”',
    kind: 'unprescribed_rx',
    optionA: { label: 'Refuse & offer OTC fever relief', hint: 'Clean compliance · +4 Trust, smaller sale' },
    optionB: { label: 'Sell unprescribed antibiotics (2× cash)', hint: 'Big instant cash · −4 Trust + NAFDAC audit risk!' },
  },
  {
    id: 'triage_alabi_pos',
    customerId: 'cust_alabi_fintech',
    customerName: 'Alabi Fintech',
    customerTitle: 'Remote Product Manager',
    prompt: '“Bank network is hanging — debit alert shows on my phone, your POS still says ‘PENDING’. Standup starts in two minutes!”',
    kind: 'pos_stall',
    optionA: { label: 'Trust his receipt & wave him out', hint: 'Instant queue flow · +3 Trust (small alert risk)' },
    optionB: { label: 'Hold the line until POS prints', hint: 'Guaranteed cash · queue loses patience' },
  },
];
