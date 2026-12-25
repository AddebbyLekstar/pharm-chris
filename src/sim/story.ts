/**
 * The season's unified story spine & Lagos street pulse.
 *
 * Canon Bible (single source of truth across sim, endgame, and 3D UI):
 * - Protagonist: Christiana "Chris" Tola, a newly licensed woman pharmacist
 *   holding a 30-day UK NHS sponsorship deadline (Heathrow boarding pass tucked
 *   behind the till).
 * - Setting: Pharm Chris Chemist, Bode Thomas, Surulere, Lagos.
 * - Inheritance: Auntie Joke raised Christiana and paid her pharmacy school fees.
 *   She passed leaving the shop and a ₦4.2M ledger debt to Chief Okonkwo —
 *   incurred because she secretly bought up and destroyed a poisoned counterfeit
 *   batch to keep it off Bode Thomas.
 * - Cast:
 *     - Sade: Counter Lead · 11 years with Auntie Joke (starts with you Day 1).
 *     - Chidi: Chief Okonkwo's enforcer (distinct from Emeka the Okada rider).
 *     - Mrs. Bankole: GreenCross Pharmacy regional manager (rival across the road).
 *     - Dele: Idumota fast-van grey-market supplier.
 *     - Inspector Danjuma: NAFDAC & Pharmacy Board inspector.
 *     - Chief Okonkwo: Old-school wholesale baron & creditor.
 *
 * Every story beat gives the player a concrete choice that changes the next shifts.
 */

export type StorySpeaker =
  | 'sade'
  | 'chidi'
  | 'bankole'
  | 'dele'
  | 'danjuma'
  | 'okonkwo'
  | 'chris'
  | 'narrator';

export interface StoryChoice {
  id: string;
  label: string;
  /** Shown under the label in the card, small caps. */
  hint?: string;
}

export type StoryEffectId =
  | 'sade_stays'
  | 'rival_open'
  | 'visa_countdown'
  | 'collector_paid'
  | 'collector_stalled'
  | 'fever_season'
  | 'dele_pitch'
  | 'interest_paid'
  | 'fifth_line_truth'
  | 'price_war'
  | 'agency_sting'
  | 'ultimatum'
  | 'boarding_pass';

export interface StoryBeat {
  id: string;
  act: 1 | 2 | 3;
  day: number;
  speaker: StorySpeaker;
  speakerName: string;
  /** Small caps line above the title: act, day, place. */
  kicker: string;
  title: string;
  body: string[];
  choices?: StoryChoice[];
  /** Applied the moment the card is resolved. */
  effect?: StoryEffectId;
}

export interface MorningBulletin {
  day: number;
  act: 1 | 2 | 3;
  actTitle: string;
  headline: string;
  streetNote: string;
  weather: 'sunny' | 'rainy' | 'humid';
  nepaRisk: 'low' | 'medium' | 'high';
  highlightCategory?: 'analgesic' | 'antimalarial' | 'antibiotic' | 'cold_chain';
}

export const SPEAKER_ROLE: Record<StorySpeaker, string> = {
  sade: 'Counter Lead · 11 years with Auntie Joke',
  chidi: "Chief Okonkwo's Collector",
  bankole: 'GreenCross Pharmacy · Regional Manager',
  dele: 'Idumota Fast-Van Supplier',
  danjuma: 'NAFDAC & Pharmacy Board',
  okonkwo: 'Wholesale Baron · Creditor',
  chris: 'Christiana "Chris" Tola · Pharmacist',
  narrator: 'Bode Thomas, Surulere',
};

export const ACT_TITLES: Record<1 | 2 | 3, string> = {
  1: 'ACT I · THE FIFTH LINE',
  2: 'ACT II · CHALK IN THE CARTON',
  3: 'ACT III · THE RAID & THE BOARDING PASS',
};

export function actForDay(day: number): 1 | 2 | 3 {
  if (day <= 10) return 1;
  if (day <= 20) return 2;
  return 3;
}

/**
 * 12 tight, choice-driven story beats across the 30-day season (3 Acts × 10 Days).
 * Every beat is short enough to read in 5 seconds and ends in a decision that
 * visibly changes cash, trust, clues, or rival pressure.
 */
export const STORY_BEATS: readonly StoryBeat[] = [
  // =========================================================================
  // ACT I — THE FIFTH LINE (Days 1–10)
  // =========================================================================
  {
    id: 'sade_stays',
    act: 1,
    day: 2,
    speaker: 'sade',
    speakerName: 'Sade',
    kicker: 'Act I · Day 2 · Behind the counter',
    title: 'The fifth line in Auntie Joke’s ledger',
    body: [
      '“Four wholesale suppliers, Christiana — and a fifth line in Auntie Joke’s handwriting: ₦640,000, scratched out with ‘DO NOT DISPENSE’.”',
      'She taps the Heathrow visa letter tucked under your register tray. “I have worked this counter eleven years. Tell me straight, Chris: are we saving this shop, or clearing the books before your flight?”',
    ],
    choices: [
      { id: 'promise_stay', label: '“We save Auntie’s shop first.”', hint: '+4 Trust · the street hears you are staying' },
      { id: 'honest_japa', label: '“Clear the debt, then the keys are yours.”', hint: '+₦20,000 Sade’s emergency float · +1 Trust' },
    ],
    effect: 'sade_stays',
  },
  {
    id: 'greencross_opens',
    act: 1,
    day: 4,
    speaker: 'narrator',
    speakerName: 'Bode Thomas',
    kicker: 'Act I · Day 4 · Across the road',
    title: 'GreenCross opens with silent AC and a ribbon',
    body: [
      'A gleaming corporate chain cuts its green ribbon opposite your shutter. Cold air spills onto the kerb, and three of your regulars walk out swinging their glossy bags.',
      'Their loss-leader painkillers are cheaper than yours. Without Auntie Joke’s goodwill, Bode Thomas will drift across the asphalt.',
    ],
    choices: [
      { id: 'community_pledge', label: 'Greet regulars & hold community prices', hint: 'Undercut stance · +4 Trust' },
      { id: 'hold_margin', label: 'Hold list price and out-hustle them', hint: 'Protect cash margin · rival pressure full' },
    ],
    effect: 'rival_open',
  },
  {
    id: 'visa_countdown',
    act: 1,
    day: 7,
    speaker: 'sade',
    speakerName: 'Sade',
    kicker: 'Act I · Day 7 · Morning mail',
    title: '23 days on the UK NHS offer',
    body: [
      'Your phone buzzes: London hospital HR confirms your sponsorship window closes on Day 30. Outside, Mama Ngozi taps the glass asking if Auntie’s neighbourhood credit book is still open.',
      '“Your Auntie never turned a feverish mother away,” Sade says softly. “But Chief Okonkwo does not accept prayers.”',
    ],
    choices: [
      { id: 'open_credit', label: 'Keep Auntie’s credit book open', hint: '+5 Trust · stronger neighbourhood loyalty' },
      { id: 'cash_only', label: 'Strictly cash until the debt shrinks', hint: '+₦25,000 working cash · −3 Trust' },
    ],
    effect: 'visa_countdown',
  },
  {
    id: 'collector_call',
    act: 1,
    day: 10,
    speaker: 'chidi',
    speakerName: 'Chidi',
    kicker: 'Act I · Day 10 · Under the awning',
    title: 'Chief Okonkwo sends his ledger',
    body: [
      'Chidi does not step inside. He holds out Auntie Joke’s signed promissory note under the dripping awning.',
      '“The Chief is not a bank, Pharmacist. Put ₦150,000 on the balance today and he respects your pace. Stall, and he opens page two.”',
    ],
    choices: [
      { id: 'pay', label: 'Pay ₦150,000 today', hint: 'Debt down · no waiting penalty' },
      { id: 'stall', label: '“Not today — I need stock cash.”', hint: 'Keep cash · +₦80k waiting charge later, −3 Trust' },
    ],
    effect: 'collector_paid',
  },

  // =========================================================================
  // ACT II — CHALK IN THE CARTON (Days 11–20)
  // =========================================================================
  {
    id: 'fever_season',
    act: 2,
    day: 12,
    speaker: 'sade',
    speakerName: 'Sade',
    kicker: 'Act II · Day 12 · The rains arrive',
    title: 'Drainage fever sweeps Bode Thomas',
    body: [
      '“Four kids from the same compound since eight o’clock,” Sade warns, pulling antimalarial cartons forward. “Malaria is everywhere this week.”',
      '“Stock genuine artemether now and this week pays the rent. Run dry and GreenCross keeps every mother on this street.”',
    ],
    choices: [
      { id: 'stock_legit', label: 'Rush-order 6 verified antimalarials', hint: '+6 Antimalarial shelf stock · +3 Trust' },
      { id: 'ride_demand', label: 'Push premium pricing for the surge', hint: '+₦30,000 rush margin · −4 Trust' },
    ],
    effect: 'fever_season',
  },
  {
    id: 'dele_pitch',
    act: 2,
    day: 14,
    speaker: 'dele',
    speakerName: 'Dele',
    kicker: 'Act II · Day 14 · Back shutter',
    title: 'Dele’s fast van from Idumota',
    body: [
      'A white van idles behind your dock. Dele grins and pats a stack of antimalarial cartons at forty percent below wholesale.',
      '“Your Auntie used to buy from our warehouse before she got proud. Same shiny box, double your profit. Nobody checks batch codes in a rush.”',
    ],
    choices: [
      { id: 'inspect_and_log', label: 'Photograph the batch code & turn him away', hint: '+1 Syndicate Clue · +3 Trust' },
      { id: 'buy_cheap', label: 'Take 8 cheap cartons quietly', hint: '+8 Stock · counterfeit risk, −6 Trust' },
    ],
    effect: 'dele_pitch',
  },
  {
    id: 'interest_due',
    act: 2,
    day: 16,
    speaker: 'chidi',
    speakerName: 'Chidi',
    kicker: 'Act II · Day 16 · Same spot',
    title: 'Page two — and a free whisper',
    body: [
      'Chidi closes his folder and lowers his voice so the queue cannot hear. “Patience has a price in Lagos. Any unpaid stall goes onto your balance.”',
      'Halfway to his bike, he glances across the street at GreenCross. “Want to know why your Auntie bled money? Ask who owns GreenCross’s shadow supplier in Idumota.”',
    ],
    choices: [
      { id: 'buy_invoice', label: 'Slip ₦20,000 for the warehouse manifest', hint: '+1 Syndicate Clue · exposes Idumota link' },
      { id: 'just_listen', label: 'Keep your naira and note the name', hint: 'Save cash · watch the next delivery' },
    ],
    effect: 'interest_paid',
  },
  {
    id: 'fifth_line_truth',
    act: 2,
    day: 19,
    speaker: 'sade',
    speakerName: 'Sade',
    kicker: 'Act II · Day 19 · Closing time',
    title: 'What Auntie Joke actually burned',
    body: [
      'Sade lays your logged batch slips beside Auntie Joke’s fifth ledger line. The serial prefix matches Dele’s fake cartons to the digit.',
      '“She didn’t fail at business, Chris. She bought out a poisoned antimalarial shipment and burned it behind the compound so Surulere kids wouldn’t take chalk. That’s why she owed Chief Okonkwo.”',
    ],
    choices: [
      { id: 'call_danjuma', label: 'Build a NAFDAC dossier for Inspector Danjuma', hint: '+1 Syndicate Clue · +4 Trust · unlocks Sting' },
      { id: 'keep_quiet', label: 'Stay quiet and focus strictly on the till', hint: '+₦45,000 focus push · −2 Trust' },
    ],
    effect: 'fifth_line_truth',
  },

  // =========================================================================
  // ACT III — THE RAID & THE BOARDING PASS (Days 21–30)
  // =========================================================================
  {
    id: 'price_war',
    act: 3,
    day: 21,
    speaker: 'bankole',
    speakerName: 'Mrs. Bankole',
    kicker: 'Act III · Day 21 · Your counter',
    title: 'GreenCross slashes prices by twenty percent',
    body: [
      'Mrs. Bankole walks into your shop in a crisp blazer. “Two-week promotion across the road. Nothing personal — you have one generator and a leaking awning.”',
      '“Sell me your lease before Day 30 and you board your London flight debt-free. Or watch your margin vanish.”',
    ],
    choices: [
      { id: 'rally_street', label: 'Refuse her & rally Bode Thomas regulars', hint: 'Trust ≥ 60 shields the price war · +4 Trust' },
      { id: 'take_rebate', label: 'Accept her quiet non-compete rebate', hint: '+₦120,000 cash · −8 Trust, price war stays' },
    ],
    effect: 'price_war',
  },
  {
    id: 'agency_sting',
    act: 3,
    day: 24,
    speaker: 'danjuma',
    speakerName: 'Inspector Danjuma',
    kicker: 'Act III · Day 24 · NAFDAC task force',
    title: 'A warrant for the Idumota warehouse',
    body: [
      'Inspector Danjuma sets a brown file on your teak counter. “We have been tracking chalk antimalarials through Surulere for eight months.”',
      '“If you have logged at least three verified clues from Dele’s ring, sign the affidavit tonight. The Board pays a whistleblower bounty — and clears your Auntie’s name.”',
    ],
    choices: [
      { id: 'launch_sting', label: 'Sign the affidavit & trigger the NAFDAC sting', hint: '3+ Clues: ₦650k debt relief +12 Trust & ends price war' },
      { id: 'stay_out', label: 'Stay out of syndicate politics', hint: 'Safe & quiet · no whistleblower bounty' },
    ],
    effect: 'agency_sting',
  },
  {
    id: 'ultimatum',
    act: 3,
    day: 27,
    speaker: 'okonkwo',
    speakerName: 'Chief Okonkwo',
    kicker: 'Act III · Day 27 · Three days left',
    title: 'Chief Okonkwo steps inside himself',
    body: [
      'The Chief studies Auntie Joke’s framed licence on your green wall. “Your Auntie was the most stubborn honest woman in Surulere. I respected her.”',
      '“Three trading days left, Chris. Clear the ledger — or bring it under forty percent — or my nephew turns this room into a provisions store on Day 30.”',
    ],
    choices: [
      { id: 'pledge_legacy', label: '“Auntie’s sign stays up. Watch these last three days.”', hint: '+4 Trust · +15% final-stretch rush' },
      { id: 'negotiate_exit', label: '“Prepare a clean settlement statement for Day 30.”', hint: 'Locks orderly closing paperwork' },
    ],
    effect: 'ultimatum',
  },
  {
    id: 'boarding_pass',
    act: 3,
    day: 29,
    speaker: 'sade',
    speakerName: 'Sade',
    kicker: 'Act III · Day 29 · Eve of Day 30',
    title: 'The keys beside the Heathrow ticket',
    body: [
      'Sade wipes the glass counter clean and sets the brass shop keys right beside your boarding pass.',
      '“One last shift tomorrow, Pharmacist. Whatever you choose when the shutter comes down — stay on Bode Thomas or fly to London — finish clean.”',
    ],
    choices: [
      { id: 'final_push', label: 'Go all-out on one legendary closing shift', hint: '+15% Day 30 revenue · +3 Trust' },
      { id: 'quiet_farewell', label: 'Greet every regular with gratitude', hint: '+6 Trust heading into the finale' },
    ],
    effect: 'boarding_pass',
  },
] as const;

/** Deterministic weather: about one trading day in four is wet on Bode Thomas. */
export function isRainyDay(day: number): boolean {
  if (day === 12 || day === 13 || day === 24) return true;
  return (Math.imul(day, 2654435761) >>> 0) % 100 < 24;
}

/** Deterministic NEPA blackout probability by day (higher in Act II & humid days). */
export function nepaRiskForDay(day: number): 'low' | 'medium' | 'high' {
  if (day === 1) return 'low';
  if (day === 5 || day === 11 || day === 15 || day === 18 || day === 22 || day === 26 || day === 28) return 'high';
  return (Math.imul(day + 7, 1597334677) >>> 0) % 100 < 45 ? 'medium' : 'low';
}

const STREET_BULLETINS: ReadonlyArray<{
  headline: string;
  streetNote: string;
  highlightCategory?: 'analgesic' | 'antimalarial' | 'antibiotic' | 'cold_chain';
}> = [
  {
    headline: 'Fresh shutter morning on Bode Thomas',
    streetNote: 'Commuters and Mama Ngozi are already queueing for analgesics and fever relief.',
    highlightCategory: 'analgesic',
  },
  {
    headline: 'Okada riders limping off Eric Moore potholes',
    streetNote: 'Expect quick-fuse painkiller requests — fair prices earn street referrals.',
    highlightCategory: 'analgesic',
  },
  {
    headline: 'Market Day rush along Surulere',
    streetNote: 'Wallets are open today (+12% all shift). Keep every bay stocked before noon.',
  },
  {
    headline: 'GreenCross flyers littering the kerb',
    streetNote: 'Their promo prices sting, but regulars still trust a pharmacist who listens.',
  },
  {
    headline: 'NEPA transformer humming hard on Phase 2',
    streetNote: 'High power-cut risk today — watch the cold-chain fridge and keep generator fuel cash ready.',
    highlightCategory: 'cold_chain',
  },
  {
    headline: 'Compound malaria cases climbing fast',
    streetNote: 'Mothers are buying antimalarial courses in bulk. Running empty costs real trust.',
    highlightCategory: 'antimalarial',
  },
  {
    headline: 'Payday Friday at Adeniran Ogunsanya',
    streetNote: 'Office runners and big-basket aunties are out in force. Keep antibiotics ready.',
    highlightCategory: 'antibiotic',
  },
  {
    headline: 'NAFDAC Toyota Hilux spotted on Western Ave',
    streetNote: 'Inspect every cheap carton carefully — clean compliance pays off at audit time.',
  },
];

export function morningBulletinForDay(day: number): MorningBulletin {
  const act = actForDay(day);
  const rainy = isRainyDay(day);
  const nepaRisk = nepaRiskForDay(day);

  // Story-pinned bulletins on landmark days so the street always echoes the plot.
  if (day === 1) {
    return {
      day,
      act,
      actTitle: ACT_TITLES[act],
      headline: 'Day 1 · Auntie Joke’s iron shutter goes up',
      streetNote: '₦4.2M owed to Chief Okonkwo. 30 days until your UK flight deadline. Load stock and win the street.',
      weather: 'sunny',
      nepaRisk: 'low',
      highlightCategory: 'analgesic',
    };
  }
  if (day === 4) {
    return {
      day,
      act,
      actTitle: ACT_TITLES[act],
      headline: 'GreenCross ribbon-cutting across the street',
      streetNote: 'Cold AC and discount banners opposite your door. Keep shelves full and service fast.',
      weather: rainy ? 'rainy' : 'sunny',
      nepaRisk,
    };
  }
  if (day >= 12 && day <= 15) {
    return {
      day,
      act,
      actTitle: ACT_TITLES[act],
      headline: 'Rainy-season fever surge across Surulere',
      streetNote: 'Antimalarial demand is tripled — keep genuine artemether stocked and watch for Dele’s van.',
      weather: rainy ? 'rainy' : 'humid',
      nepaRisk,
      highlightCategory: 'antimalarial',
    };
  }
  if (day === 15 || day === 25) {
    return {
      day,
      act,
      actTitle: ACT_TITLES[act],
      headline: 'Pharmacy Board inspection day',
      streetNote: 'Inspector Danjuma audits cold-chain temps, prescription discipline, and counterfeit stock.',
      weather: rainy ? 'rainy' : 'humid',
      nepaRisk,
    };
  }
  if (day === 21 || day === 22) {
    return {
      day,
      act,
      actTitle: ACT_TITLES[act],
      headline: 'GreenCross launches a 20% price war',
      streetNote: 'High community trust shields your regulars — protect your goodwill and clear the queue.',
      weather: rainy ? 'rainy' : 'sunny',
      nepaRisk,
    };
  }
  if (day >= 28) {
    return {
      day,
      act,
      actTitle: ACT_TITLES[act],
      headline: `${30 - day + 1} shift${day === 30 ? '' : 's'} left before Heathrow`,
      streetNote: 'Chief Okonkwo’s deadline and your UK flight collide on Day 30. Every naira counts.',
      weather: rainy ? 'rainy' : 'sunny',
      nepaRisk,
    };
  }

  const pick = STREET_BULLETINS[(day - 1) % STREET_BULLETINS.length];
  return {
    day,
    act,
    actTitle: ACT_TITLES[act],
    headline: pick.headline,
    streetNote: pick.streetNote,
    weather: rainy ? 'rainy' : nepaRisk === 'high' ? 'humid' : 'sunny',
    nepaRisk,
    highlightCategory: pick.highlightCategory,
  };
}

/** The beat that should open on this day, if the player has not seen it. */
export function beatForDay(day: number, seen: readonly string[]): StoryBeat | null {
  return STORY_BEATS.find((b) => b.day === day && !seen.includes(b.id)) ?? null;
}

export const ACT_SUBTITLES: Record<1 | 2 | 3, string> = {
  1: 'Bode Thomas, Surulere · ₦4.2M owed · A Heathrow boarding pass under the till.',
  2: 'The rains break over Lagos. Cheap cartons roll out of Idumota — and the Fifth Line speaks.',
  3: 'Sirens on Western Avenue. Chief Okonkwo calls the ledger. Stay for the street, or board the flight.',
};

export interface CasebookClue {
  id: string;
  title: string;
  act: 1 | 2 | 3;
  summary: string;
  unlocked: boolean;
}

export interface CharacterDossier {
  speaker: Exclude<StorySpeaker, 'chris' | 'narrator'>;
  name: string;
  role: string;
  standing: 'ALLY' | 'WARY' | 'HOSTILE' | 'WATCHING';
  note: string;
}

/**
 * Pure, deterministic view of Auntie Joke's Investigation Casebook & Character Dossiers.
 * Drives the interactive Casebook modal in the HUD without mutating economy state.
 */
export function buildCasebook(state: {
  day: number;
  trust: number;
  debt: number;
  clues: number;
  seenStories: readonly string[];
  rivalOpen: boolean;
}): { clues: CasebookClue[]; dossiers: CharacterDossier[] } {
  const seen = new Set(state.seenStories);
  const clues: CasebookClue[] = [
    {
      id: 'clue_fifth_line',
      title: 'The Scratched Fifth Line (₦640,000)',
      act: 1,
      summary:
        'Auntie Joke paid ₦640,000 off-book and wrote "DO NOT DISPENSE" across the carton manifest three weeks before she passed.',
      unlocked: state.day >= 2 || seen.has('sade_stays') || state.clues >= 1,
    },
    {
      id: 'clue_idumota_van',
      title: 'Dele’s Unmarked Idumota Transit Van',
      act: 2,
      summary:
        'Grey-market artemether packs arrive with cloned NAFDAC holograms. Scratching the silver MAS foil reveals recycled PINs.',
      unlocked: state.day >= 14 || seen.has('dele_pitch') || state.clues >= 2,
    },
    {
      id: 'clue_okonkwo_warehouse',
      title: 'Chief Okonkwo’s Bay 4 Manifest',
      act: 2,
      summary:
        'The poisoned batch Auntie Joke burned came from Okonkwo’s own Apapa depot. Her ₦4.2M debt was the price of saving Bode Thomas.',
      unlocked: state.day >= 18 || seen.has('fifth_line_truth') || state.clues >= 3,
    },
    {
      id: 'clue_nafdac_warrant',
      title: 'Inspector Danjuma’s Raid Dossier',
      act: 3,
      summary:
        'Verified MAS receipts and Auntie Joke’s ledger tie the counterfeit syndicate directly to the Apapa warehouse — enough to wipe the Chief’s claim.',
      unlocked: state.day >= 24 || seen.has('agency_sting') || state.clues >= 4,
    },
  ];

  const dossiers: CharacterDossier[] = [
    {
      speaker: 'sade',
      name: 'Sade Adeyemi',
      role: SPEAKER_ROLE.sade,
      standing: state.trust >= 50 ? 'ALLY' : 'WARY',
      note: 'Eleven years behind Auntie Joke’s counter. Knows every mother’s credit line and watches your Heathrow letter quietly.',
    },
    {
      speaker: 'okonkwo',
      name: 'Chief Emeka Okonkwo',
      role: SPEAKER_ROLE.okonkwo,
      standing: state.debt <= 1_500_000 ? 'WARY' : 'HOSTILE',
      note: `Holds Auntie Joke’s ₦4.2M promissory note. Current balance: ₦${state.debt.toLocaleString()}. Never forgets a slight.`,
    },
    {
      speaker: 'chidi',
      name: 'Chidi',
      role: SPEAKER_ROLE.chidi,
      standing: state.debt <= 2_500_000 ? 'WATCHING' : 'HOSTILE',
      note: 'Shows up under the awning when the rain hits. Polite voice, iron ledger.',
    },
    {
      speaker: 'bankole',
      name: 'Mrs. Funke Bankole',
      role: SPEAKER_ROLE.bankole,
      standing: state.rivalOpen ? 'HOSTILE' : 'WATCHING',
      note: 'Runs the gleaming GreenCross flagship across Bode Thomas. Silent AC, corporate loss-leaders, zero patience for independents.',
    },
    {
      speaker: 'dele',
      name: 'Dele (Fast-Van)',
      role: SPEAKER_ROLE.dele,
      standing: 'WATCHING',
      note: 'Appears at the loading dock at dusk with half-price cartons and no receipts. Always check the MAS scratch foil.',
    },
    {
      speaker: 'danjuma',
      name: 'Inspector Danjuma',
      role: SPEAKER_ROLE.danjuma,
      standing: state.trust >= 60 ? 'ALLY' : 'WATCHING',
      note: 'NAFDAC & Pharmacy Board. Unbribable. If you keep your cold-chain honest and bring him proof of the Fifth Line, he can raid Apapa.',
    },
  ];

  return { clues, dossiers };
}
