import rawProducts from '../content/products.json';
import {
  AuntyArchetype,
  CustomerArchetype,
  CustomerArchetypeId,
  Product,
  ShelfCategory,
} from './types';
import { Mulberry32 } from './prng';
import { evaluateEndgame } from './endgame';
import { EndgameReport, GameState } from './types';

export type { ShelfCategory } from './types';

/**
 * StoreRun — the idle economy for the 3D arcade pharmacy.
 *
 * Pure, headless, deterministic. No THREE, no DOM, no localStorage. The 3D layer
 * is a *view* of this state; it calls the actions below and renders the events the
 * run emits. Everything that costs or earns money lives here so it can be tested
 * with a bot and replayed under a fixed seed.
 *
 * The loop it models (benchmark: Idle Lumberjack 3D):
 *   pay supplier -> carry to shelf -> customer pays -> reinvest in licences,
 *   capacity, staff, floor space -> repeat, with the 90-day debt clock running.
 */

import {
  STORY_BEATS,
  StoryBeat,
  MorningBulletin,
  actForDay,
  morningBulletinForDay,
  nepaRiskForDay,
} from './story';

export const PRODUCTS: Product[] = rawProducts as Product[];
export const PRODUCTS_BY_ID = new Map<string, Product>(PRODUCTS.map((p) => [p.id, p]));

export function shelfCategoryOf(product: Product): ShelfCategory {
  if (product.isColdChain) return 'cold_chain';
  const c = (product.category || '').toLowerCase();
  if (c.includes('malar')) return 'antimalarial';
  if (c.includes('biotic')) return 'antibiotic';
  return 'analgesic';
}

export interface LicenseTier {
  tier: number;
  id: string;
  name: string;
  cost: number;
  description: string;
  productIds: string[];
  /** Extra basket items each customer buys once this tier is live. */
  basketBonus: number;
  /** Extra walk-ins a day: stocking a line is what makes people come to you. */
  customerBonus: number;
}

export const LICENSE_TIERS: LicenseTier[] = [
  {
    tier: 1,
    id: 'otc',
    name: 'General OTC Permit',
    cost: 0,
    description: 'Analgesics, antacids, vitamins and first aid. The bread and butter.',
    productIds: ['prd_painaway_500', 'prd_feverease_extra', 'prd_stomacare_susp', 'prd_wounda_seal', 'prd_vitaboost_complex'],
    basketBonus: 0,
    customerBonus: 0,
  },
  {
    tier: 2,
    id: 'antimalarial',
    name: 'Antimalarial Licence',
    cost: 60000,
    description: 'Malaguard Forte and cough elixirs: the fever rush that pays the rent.',
    productIds: ['prd_malaguard_forte', 'prd_coughcalm_elixir'],
    basketBonus: 0.2,
    customerBonus: 4,
  },
  {
    tier: 3,
    id: 'antibiotic',
    name: 'Antibiotic & Chronic Licence',
    cost: 110000,
    description: 'Prescription antibiotics and monthly BP refills. Big tickets, thin tempers.',
    productIds: ['prd_clavumed_625', 'prd_bpsteady_5'],
    basketBonus: 0.25,
    customerBonus: 6,
  },
  {
    tier: 4,
    id: 'paediatric',
    name: 'Paediatric Licence',
    cost: 240000,
    description: 'Mothers with crying babies buy three things at once. Basket gold.',
    productIds: ['prd_kidease_paediatric'],
    basketBonus: 0.28,
    customerBonus: 6,
  },
  {
    tier: 5,
    id: 'cold_chain',
    name: 'Cold Chain Licence',
    cost: 480000,
    description: 'Vaccines and biologics at 2-8C. Highest margin, zero forgiveness if the fridge fails.',
    productIds: ['prd_chillvial_safe'],
    basketBonus: 0.3,
    customerBonus: 8,
  },
];

export type EmployeeRole = 'stocker' | 'cashier' | 'cleaner';

export interface EmployeeSpec {
  role: EmployeeRole;
  name: string;
  hireCost: number;
  dailyWage: number;
  description: string;
  /** Units of work per second at morale 100. Interpretation per role. */
  rate: number;
  maxCount: number;
}

export const EMPLOYEES: Record<EmployeeRole, EmployeeSpec> = {
  stocker: {
    role: 'stocker',
    name: 'Tunde the Stocker',
    hireCost: 22000,
    dailyWage: 3500,
    description: 'Buys crates at the dock and walks them onto the shelves without you.',
    rate: 0.7, // crates per second
    maxCount: 2,
  },
  cashier: {
    role: 'cashier',
    name: 'Chinedu the Cashier',
    hireCost: 30000,
    dailyWage: 4000,
    description: 'Takes the register, serves the queue and banks the cash while you restock.',
    rate: 0.5, // customers per second
    maxCount: 2,
  },
  cleaner: {
    role: 'cleaner',
    name: 'Bola the Floor Hand',
    hireCost: 12000,
    dailyWage: 1500,
    description: 'Keeps the terrazzo clean and cools tempers: slower patience decay, steadier trust.',
    rate: 1,
    maxCount: 1,
  },
};

export type UpgradeId = 'carry' | 'speed' | 'dock_rate' | 'marketing';

export interface UpgradeSpec {
  id: UpgradeId;
  name: string;
  description: string;
  baseCost: number;
  costGrowth: number;
  maxLevel: number;
  effectPerLevel: number;
}

export const UPGRADES: Record<UpgradeId, UpgradeSpec> = {
  carry: {
    id: 'carry',
    name: 'Carry Capacity',
    description: '+2 boxes per trip.',
    baseCost: 3000,
    costGrowth: 1.5,
    maxLevel: 30,
    effectPerLevel: 2,
  },
  speed: {
    id: 'speed',
    name: 'Running Speed',
    description: '+18% movement speed.',
    baseCost: 4500,
    costGrowth: 1.5,
    maxLevel: 20,
    effectPerLevel: 0.18,
  },
  dock_rate: {
    id: 'dock_rate',
    name: 'Dock Throughput',
    description: 'Crates load faster at the delivery dock.',
    baseCost: 6000,
    costGrowth: 1.5,
    maxLevel: 20,
    effectPerLevel: 0.25,
  },
  marketing: {
    id: 'marketing',
    name: 'Street Marketing',
    description: '+3 customers per day, faster arrivals.',
    baseCost: 8000,
    costGrowth: 1.5,
    maxLevel: 20,
    effectPerLevel: 2,
  },
};

export interface ExpansionSpec {
  level: number;
  name: string;
  cost: number;
  description: string;
  shelfCapacityBonus: number;
  customerBonus: number;
}

export const EXPANSIONS: ExpansionSpec[] = [
  {
    level: 1,
    name: 'Knock Down the Partition',
    cost: 90000,
    description: 'Adds a second aisle: +10 units per shelf bay, +4 customers a day.',
    shelfCapacityBonus: 10,
    customerBonus: 4,
  },
  {
    level: 2,
    name: 'Super Pharmacy & Consultation Corner',
    cost: 240000,
    description: 'The full store: +12 units per bay, +8 customers a day, rush hour pays double.',
    shelfCapacityBonus: 12,
    customerBonus: 6,
  },
];

export const RUN_CONFIG = {
  seasonLength: 30,
  startingCash: 150000,
  startingDebt: 4200000,
  startingTrust: 50,
  dailyOverhead: 6000,
  baseCustomersPerDay: 28,
  baseShelfCapacity: 24,
  baseSpawnInterval: 6.0,
  /** Wall-clock seconds a full trading day models, for the hour-of-day crowd mix. */
  shiftSeconds: 180,
  minSpawnInterval: 1.6,
  startingShelfStock: 6,
  startingCarry: 5,
  /** Multi-pack Lagos household pricing scale calibrated for a punchy 30-day season. */
  shiftScaleMultiplier: 2.5,
  /** Fraction of the day's net profit paid to Chief Okonkwo. The rest is working capital. */
  debtServiceShare: 0.6,
  /** Every Nth day is a rush: arrivals double and prices carry a bonus. */
  rushEveryNthDay: 3,
  rushSpawnMultiplier: 0.55,
  rushRevenueMultiplier: 1.15,
  /** Counterfeit delivery arrives on these days (1-indexed season days). */
  counterfeitDays: [5, 11, 14, 18, 22, 26],
  /** Offline earnings cap: storage-model, like the benchmark's sawmill. */
  offlineBaseHours: 4,
  offlineHoursPerStaff: 2,
  /** An absence may not burn the whole season: at most this many shifts bank. */
  offlineMaxDays: 3,
  offlineCapSeconds: 8 * 3600,
  /** Trust gained per completed sale. */
  saleTrustGain: 1,
  /** How much of the arrival rate survives at zero trust (0.6 = 40% slower). */
  trustSpawnFloor: 0.6,
  /**
   * A customer who arrives while the player is still walking to the counter is
   * not a customer yet. Patience is frozen this many seconds into each day so a
   * new player is not punished for reading the room.
   */
  patienceWarmupSeconds: 6,
  wageArrearsQuitMorale: 35,
  /** GreenCross opening: fewer walk-ins, thinner margin. */
  rivalArrivalPenalty: 1.12,
  rivalRevenuePenalty: 0.95,
  /** A fever in the estate: more traffic, and antimalarials in everyone's basket. */
  feverArrivalBonus: 0.85,
  feverDemandMultiplier: 3,
  feverDurationDays: 4,
  /** The evening rush inside a single day, once the day is past halfway. */
  rushWindowAtQuotaShare: 0.55,
  rushWindowDuration: 18,
  rushWindowSpawnMultiplier: 0.62,
  rushWindowRevenueBonus: 1.12,
  /** GreenCross price war. */
  priceWarRevenueHit: 0.92,
  priceWarDays: 5,
  /** Okonkwo's collector (Chidi). */
  collectorDemand: 150000,
  collectorInterest: 80000,
  ultimatumDebtShare: 0.4,
  /** NEPA power cuts & cold-chain fridge dynamics. */
  generatorFuelCost: 4500,
  fridgeNormalTemp: 4,
  fridgeSpoilTemp: 10,
  fridgeWarmRate: 0.42,
  fridgeCoolRate: 1.4,
  /** Grey-market fast-van wholesale discount. */
  deleDiscountMultiplier: 0.65,
} as const;

/**
 * The four people who actually queue at a Lagos chemist. Data, not behaviour:
 * every number below is read by the tick, the serve loop and the spawn roller,
 * and the HUD can render `displayName` + `tell` without knowing the economy.
 */
export const CUSTOMER_ARCHETYPES: Record<CustomerArchetypeId, CustomerArchetype> = {
  student: {
    id: 'student',
    displayName: 'Student',
    tell: 'Small basket, counts every naira — an undercut wins her.',
    patienceSeconds: 18,
    basketMin: 1,
    basketMax: 2,
    valueFactor: 1,
    // A student is the first to hear "premium" and the first to walk.
    priceSensitivity: 2,
    preferredCategory: 'analgesic',
    saleTrust: 0,
    trustOnLost: -1,
    trustOnOutOfStock: -2,
    trustOnPriceWalkout: -1,
  },
  mama: {
    id: 'mama',
    displayName: 'Mama with kids',
    tell: 'Bulk basket, no time — she buys whatever is on the shelf.',
    patienceSeconds: 12,
    basketMin: 2,
    basketMax: 3,
    valueFactor: 0.7,
    priceSensitivity: 1.4,
    preferredCategory: 'antimalarial',
    // She tells the other mothers when the shop did right by her children.
    saleTrust: 1,
    trustOnLost: -2,
    trustOnOutOfStock: -3,
    trustOnPriceWalkout: -2,
  },
  runner: {
    id: 'runner',
    displayName: 'Office runner',
    tell: 'In and out — pays the premium, not a lecture.',
    patienceSeconds: 8,
    basketMin: 1,
    basketMax: 1,
    valueFactor: 1.08,
    // Oga's errand does not include a price argument.
    priceSensitivity: 0.1,
    preferredCategory: 'analgesic',
    saleTrust: 0,
    // He is already late; a walk-out is a lost sale, not a grudge.
    trustOnLost: 0,
    trustOnOutOfStock: -3,
    trustOnPriceWalkout: 0,
  },
  aunty: {
    id: 'aunty',
    displayName: 'Aunty with money',
    tell: 'Knows her brand — if the bay is empty she walks immediately.',
    patienceSeconds: 26,
    basketMin: 3,
    basketMax: 4,
    valueFactor: 0.8,
    priceSensitivity: 0.5,
    preferredCategory: 'antibiotic',
    saleTrust: 0,
    trustOnLost: -3,
    trustOnOutOfStock: -5,
    trustOnPriceWalkout: -2,
    requiresExactBrand: true,
  },
};

export const ARCHETYPE_IDS: CustomerArchetypeId[] = ['student', 'mama', 'runner', 'aunty'];

/** Fresh zeroed tally, so a save never shares a record with a previous run. */
export function emptyArchetypeTally(): Record<CustomerArchetypeId, number> {
  return { student: 0, mama: 0, runner: 0, aunty: 0 };
}

export type TimeOfDay = 'morning' | 'midday' | 'evening';

/**
 * Who the street sends, by the hour. This is the day's rhythm: the 10 a.m.
 * queue is students between lectures; midday belongs to mothers doing the
 * household run; from 3 p.m. the office runners and the aunties with money
 * take over. Weights, not fixed slots, so the crowd is legible without being
 * a script.
 */
export const ARCHETYPE_SPAWN_WEIGHTS: Record<TimeOfDay, Record<CustomerArchetypeId, number>> = {
  morning: { student: 6, mama: 2, runner: 1, aunty: 1 },
  midday: { student: 2, mama: 5, runner: 1, aunty: 2 },
  evening: { student: 1, mama: 2, runner: 5, aunty: 3 },
};

export interface EmployeeState {
  count: number;
  morale: number;
  arrearsDays: number;
}

export interface RunStats {
  customersServed: number;
  customersLost: number;
  revenue: number;
  cogs: number;
  wages: number;
  overhead: number;
  net: number;
  bestDayNet: number;
  licensesSpent: number;
  upgradesSpent: number;
  staffSpent: number;
  debtRepaid: number;
  rushHours: number;
  counterfeitAccepted: number;
  unprescribedRxSold: number;
  coldChainSpoiled: number;
  triageResolved: number;
  /** Served/lost split per archetype: the receipt for a day's crowd. */
  archetypeServed: Record<CustomerArchetypeId, number>;
  archetypeLost: Record<CustomerArchetypeId, number>;
}

export interface DayReport {
  day: number;
  served: number;
  revenue: number;
  cogs: number;
  wages: number;
  overhead: number;
  net: number;
  debtRepaid: number;
  cashAfter: number;
  debtAfter: number;
  trust: number;
  bankrupt: boolean;
  /** The hours the day actually traded, so the ledger remembers the decision. */
  hours: TradingHours;
  /** Overtime (or the early-shift saving) inside `wages`. Negative = saved. */
  wagePremium: number;
  /** Fatigue points carried into the next morning. */
  fatigueAfter: number;
}

export interface QueuedCustomer {
  id: string;
  name: string;
  title: string;
  productId: string;
  category: ShelfCategory;
  patience: number;
  patienceMax: number;
  budget: number;
  /** What the basket is worth if the shelf can fill all of it. */
  revenue: number;
  /** Items in the basket (1-3). Each one consumes a shelf unit. */
  items: number;
  unitPrice: number;
  isVip: boolean;
  /** Who this is, straight from CUSTOMER_ARCHETYPES. */
  archetype: CustomerArchetypeId;
  archetypeName: string;
  /** One line the HUD prints so the queue reads without a legend. */
  archetypeTell: string;
  /** The bay this customer walks to first, before licence gaps redirect her. */
  preferredCategory: ShelfCategory;
  /** Her one brand; only the aunty refuses a substitute. */
  brandProductId?: string;
}

export interface PendingCash {
  id: string;
  amount: number;
}

export type SupplierMode = 'verified' | 'dele_fast';

export interface CreditBookEntry {
  customerName: string;
  amount: number;
  dueDay: number;
}

export type TriageAction =
  | 'dispense'
  | 'cut_price'
  | 'fractional'
  | 'credit'
  | 'unprescribed_rx_sell'
  | 'unprescribed_rx_refuse'
  | 'pos_trust'
  | 'pos_hold'
  | 'decline';

export interface RunSnapshot {
  saveVersion: 2;
  createdAt: number;
  lastSeenAt: number;
  seed: number;
  day: number;
  seasonLength: number;
  cash: number;
  debt: number;
  originalDebt: number;
  trust: number;
  licenses: number[];
  expansions: number;
  upgrades: Record<UpgradeId, number>;
  employees: Record<EmployeeRole, EmployeeState>;
  shelves: Record<ShelfCategory, number>;
  pendingCash: PendingCash[];
  queue: QueuedCustomer[];
  servedToday: number;
  dailyQuota: number;
  /** Player's choice: what share of profit goes to Chief Okonkwo (0..1). */
  debtServiceShare: number;
  rushActive: boolean;
  carriedBoxes: { productId: string; cost: number }[];
  stats: RunStats;
  dayLog: DayReport[];
  ended: boolean;
  ending?: string;
  playerDecision?: 'stay' | 'leave';
  boardViolations: number;
  isPremisesSealed: boolean;
  sealedReason?: 'compliance' | 'debt';
  lastInspection?: { day: number; defectType: string; fine: number; trustDelta: number; notes: string[] } | null;
  onboardingStep: number;
  clues: number;
  counterfeitCrate?: { productId: string; unitCost: number; day: number } | null;
  /** Which story cards have been read. Beats fire once, ever. */
  storySeen: string[];
  /**
   * Story-driven modifiers, as absolute day numbers so a save cannot resurrect
   * an expired event: rivalOpen (day it opened), feverUntil, priceWarUntil,
   * priceWarShield, interestDue (naira), collectorPaid, ultimatum.
   */
  storyFlags: Record<string, number>;
  /**
   * How the counter prices the day. The street remembers: premium squeezes the
   * margin upward and patience downward; undercut buys goodwill it cannot bank.
   */
  priceStance: PriceStance;
  /** Today's trading hours: one tap on the HUD, sticky until changed. */
  tradingHours: TradingHours;
  /** Fatigue carried into today (0..2): shorter fuses if the shop is unstaffed. */
  fatigue: number;
  /** Wholesale supplier chosen at morning shutter: verified distributor vs Dele's cheap van. */
  supplierMode: SupplierMode;
  /** NEPA grid blackout currently active during the shift. */
  nepaOut: boolean;
  /** Outdoor generator running to cover a blackout. */
  generatorOn: boolean;
  /** Cold-chain fridge temperature in °C (normal 4°C, spoils at 10°C). */
  fridgeTemp: number;
  /** Neighbourhood credit book entries that pay back on future mornings. */
  creditBook: CreditBookEntry[];
  /** True once Inspector Danjuma's NAFDAC sting dismantled Dele's ring. */
  agencyRaidCompleted: boolean;
}

export type PriceStance = 'under' | 'fair' | 'premium';

/**
 * How the shop trades today. One choice, made on the day HUD, that changes the
 * *shape* of the shift rather than the price of a basket:
 *
 *  - early    opens at 7 and closes when the quota is met. Walk-ins trickle in,
 *             so the day runs long and the crowd is the morning one (students
 *             and small baskets). Wages are cheaper because nobody works late.
 *  - standard is the existing 9-to-9 curve: the balanced, full-price day.
 *  - late     opens at 10 and runs to 11. The after-work crowd is thicker and
 *             pays 12% more after 6pm, but the payroll carries overtime and the
 *             staff (or the owner, if there is no staff) carries the night.
 *
 * The evening premium deliberately shares the rush window's single 12% bonus:
 * the rush is the evening crowd, so the two must not multiply.
 */
export type TradingHours = 'early' | 'standard' | 'late';

export interface TradingHoursSpec {
  id: TradingHours;
  label: string;
  blurb: string;
  /** Displayed opening hour (24h). */
  opensAt: number;
  /** Displayed closing hour if the quota is not met sooner. */
  closesAt: number;
  /** Multiplier on the base spawn interval. >1 means fewer walk-ins per hour. */
  arrivalIntervalMultiplier: number;
  /** Multiplier on the day's wage bill. Overtime for the late shift. */
  wageMultiplier: number;
  /** Revenue multiplier applied to sales after 18:00 (1 = none). */
  lateEveningRevenue: number;
  /** Length of the quota rush window, in seconds. */
  rushWindowSeconds: number;
  /** Spawn-interval multiplier inside the quota rush window (<1 = denser). */
  rushSpawnMultiplier: number;
  /** Trust lost at close when the shop trades these hours with nobody hired. */
  unstaffedTrustCost: number;
  /** Customer patience drain when these hours are worked with no staff. */
  unstaffedPatienceDrain: number;
}

export const TRADING_HOURS: Record<TradingHours, TradingHoursSpec> = {
  early: {
    id: 'early',
    label: 'EARLY · 7am',
    blurb: 'Open at seven, shut when the quota is met. Cheap wages, slow morning trade.',
    opensAt: 7,
    closesAt: 19,
    arrivalIntervalMultiplier: 1.3,
    wageMultiplier: 0.9,
    lateEveningRevenue: 1,
    rushWindowSeconds: 12,
    rushSpawnMultiplier: 0.8,
    unstaffedTrustCost: 0,
    unstaffedPatienceDrain: 1,
  },
  standard: {
    id: 'standard',
    label: 'STANDARD · 9am',
    blurb: 'The usual 9-to-9 curve. No premium, no overtime.',
    opensAt: 9,
    closesAt: 21,
    arrivalIntervalMultiplier: 1,
    wageMultiplier: 1,
    lateEveningRevenue: 1,
    rushWindowSeconds: 18,
    rushSpawnMultiplier: 0.62,
    unstaffedTrustCost: 0,
    unstaffedPatienceDrain: 1,
  },
  late: {
    id: 'late',
    label: 'LATE · 10am',
    blurb: 'Trade to eleven for the after-work crowd: +12% after 6pm, overtime wages.',
    opensAt: 10,
    closesAt: 23,
    arrivalIntervalMultiplier: 1,
    wageMultiplier: 1.25,
    lateEveningRevenue: 1.12,
    rushWindowSeconds: 26,
    rushSpawnMultiplier: 0.55,
    unstaffedTrustCost: -3,
    unstaffedPatienceDrain: 1.25,
  },
};

export const TRADING_HOURS_IDS: TradingHours[] = ['early', 'standard', 'late'];

/** What a trading-hours choice costs and pays, in numbers the HUD can print. */
export interface TradingHoursQuote {
  id: TradingHours;
  label: string;
  blurb: string;
  opensAt: number;
  closesAt: number;
  /** Walk-ins per hour as a % of the standard day (100 = the same). */
  customersPerHourPct: number;
  /** Extra revenue on sales after 18:00. */
  eveningRevenuePct: number;
  /** Today's wage bill at this setting, in naira. */
  wageCost: number;
  /** Extra naira over the standard wage bill. */
  wagePremium: number;
  /** Customer patience as a % of a standard day. Lower means shorter fuses. */
  patiencePct: number;
  /** Trust change at close from working these hours unstaffed. */
  trustDelta: number;
  /** Customer patience tomorrow morning as a % of today's baseline. */
  nextMorningPatiencePct: number;
  /** Quota-rush window in seconds. */
  rushSeconds: number;
  staffed: boolean;
  /** One line that names the trade, not just the modifier. */
  note: string;
}

export const PRICE_STANCE: Record<PriceStance, { label: string; blurb: string; revenue: number; trust: number; patience: number; walkout: number }> = {
  under: { label: 'UNDERCUT', blurb: '−12% · goodwill up', revenue: 0.88, trust: 1, patience: 1.15, walkout: 0 },
  fair: { label: 'FAIR', blurb: 'list price', revenue: 1, trust: 0, patience: 1, walkout: 0 },
  premium: { label: 'PREMIUM', blurb: '+18% · goodwill down', revenue: 1.18, trust: -1, patience: 0.85, walkout: 0.12 },
};

/**
 * Why a customer left. `brand` is the aunty turning around at the door because
 * her line is not on the bay; `stock` is the empty bay discovered at the counter;
 * `patience` is the queue; `price` is the premium stance.
 */
export type CustomerLostReason = 'stock' | 'patience' | 'price' | 'brand';

export type RunEvent =
  | { type: 'cash_dropped'; id: string; amount: number }
  | { type: 'customer_spawned'; customer: QueuedCustomer }
  | { type: 'customer_served'; customer: QueuedCustomer; revenue: number; productId: string }
  | { type: 'customer_lost'; customer: QueuedCustomer; reason: CustomerLostReason }
  | { type: 'box_loaded'; productId: string; cost: number }
  | { type: 'shelf_stocked'; productId: string; category: ShelfCategory }
  | { type: 'day_ended'; report: DayReport }
  | { type: 'season_ended'; report: EndgameReport }
  | { type: 'rush_window'; seconds: number; reason: 'quota' | 'market_day' }
  | { type: 'trading_hours_set'; hours: TradingHours; quote: TradingHoursQuote }
  | { type: 'nepa_out' }
  | { type: 'generator_started'; fuelCost: number }
  | { type: 'cold_chain_spoiled'; lost: number }
  | { type: 'credit_repaid'; customerName: string; amount: number }
  | { type: 'save_due' };

const FEMALE_CUSTOMER_NAMES = [
  ['Mama Ngozi', 'Neighbourhood matriarch'],
  ['Nurse Ify', 'Clinic nurse'],
  ['Bukola', 'Mother of two'],
  ['Iya Basira', 'Market trader'],
];

const CUSTOMER_NAMES = [
  ['Mama Ngozi', 'Neighbourhood matriarch'],
  ['Emeka', 'Okada rider'],
  ['Baba Ibrahim', 'Retired schoolmaster'],
  ['Nurse Ify', 'Clinic nurse'],
  ['Bukola', 'Mother of two'],
  ['Alabi', 'Fintech transfer guy'],
  ['Bayo Driver', 'Danfo driver'],
  ['Iya Basira', 'Market trader'],
];

export class StoreRun {
  private s: RunSnapshot;
  private rng: Mulberry32;
  private events: RunEvent[] = [];
  private spawnTimer = 0;
  /** Seconds since the current day opened; resets at every day boundary. */
  private dayClock = 0;
  /** Seconds (of dayClock) until which the evening rush keeps arrivals coming. */
  private rushWindowUntil = -1;
  private rushWindowFired = false;
  /** Market days are announced once, at open, not once per frame. */
  private marketDayAnnounced = false;
  /** NEPA outage fires at most once per trading day. */
  private nepaTriggeredToday = false;

  private constructor(snapshot: RunSnapshot, seed: number) {
    this.s = snapshot;
    this.rng = new Mulberry32(seed);
  }

  public static create(opts: { seed?: number; now?: number; cash?: number; debt?: number } = {}): StoreRun {
    const seed = opts.seed ?? 19980812;
    const now = opts.now ?? Date.now();
    const emptyEmployees: Record<EmployeeRole, EmployeeState> = {
      stocker: { count: 0, morale: 100, arrearsDays: 0 },
      cashier: { count: 0, morale: 100, arrearsDays: 0 },
      cleaner: { count: 0, morale: 100, arrearsDays: 0 },
    };
    const snapshot: RunSnapshot = {
      saveVersion: 2,
      createdAt: now,
      lastSeenAt: now,
      seed,
      day: 1,
      seasonLength: RUN_CONFIG.seasonLength,
      cash: opts.cash ?? RUN_CONFIG.startingCash,
      debt: opts.debt ?? RUN_CONFIG.startingDebt,
      originalDebt: RUN_CONFIG.startingDebt,
      trust: RUN_CONFIG.startingTrust,
      licenses: [1],
      expansions: 0,
      upgrades: { carry: 0, speed: 0, dock_rate: 0, marketing: 0 },
      employees: emptyEmployees,
      shelves: {
        analgesic: RUN_CONFIG.startingShelfStock,
        antimalarial: RUN_CONFIG.startingShelfStock,
        antibiotic: RUN_CONFIG.startingShelfStock,
        cold_chain: 0,
      },
      pendingCash: [],
      queue: [],
      servedToday: 0,
      dailyQuota: RUN_CONFIG.baseCustomersPerDay,
      debtServiceShare: RUN_CONFIG.debtServiceShare,
      rushActive: false,
      carriedBoxes: [],
      stats: {
        customersServed: 0,
        customersLost: 0,
        revenue: 0,
        cogs: 0,
        wages: 0,
        overhead: 0,
        net: 0,
        bestDayNet: 0,
        licensesSpent: 0,
        upgradesSpent: 0,
        staffSpent: 0,
        debtRepaid: 0,
        rushHours: 0,
        counterfeitAccepted: 0,
        unprescribedRxSold: 0,
        coldChainSpoiled: 0,
        triageResolved: 0,
        archetypeServed: emptyArchetypeTally(),
        archetypeLost: emptyArchetypeTally(),
      },
      dayLog: [],
      ended: false,
      boardViolations: 0,
      isPremisesSealed: false,
      lastInspection: null,
      onboardingStep: 0,
      clues: 0,
      counterfeitCrate: null,
      storySeen: [],
      storyFlags: {},
      priceStance: 'fair',
      tradingHours: 'standard',
      fatigue: 0,
      supplierMode: 'verified',
      nepaOut: false,
      generatorOn: false,
      fridgeTemp: RUN_CONFIG.fridgeNormalTemp,
      creditBook: [],
      agencyRaidCompleted: false,
    };
    const run = new StoreRun(snapshot, seed);
    run.recomputeQuota();
    return run;
  }

  // ---------------------------------------------------------------- accessors

  public get state(): Readonly<RunSnapshot> {
    return this.s;
  }

  public get cash(): number {
    return this.s.cash;
  }

  public get debt(): number {
    return this.s.debt;
  }

  public get day(): number {
    return this.s.day;
  }

  public get act(): 1 | 2 | 3 {
    return actForDay(this.s.day);
  }

  public get morningBulletin(): MorningBulletin {
    return morningBulletinForDay(this.s.day);
  }

  public get nepaOut(): boolean {
    return Boolean(this.s.nepaOut);
  }

  public get generatorOn(): boolean {
    return Boolean(this.s.generatorOn);
  }

  public get fridgeTemp(): number {
    return this.s.fridgeTemp ?? RUN_CONFIG.fridgeNormalTemp;
  }

  public get supplierMode(): SupplierMode {
    return this.s.supplierMode ?? 'verified';
  }

  public setSupplierMode(mode: SupplierMode): SupplierMode {
    this.s.supplierMode = mode === 'dele_fast' ? 'dele_fast' : 'verified';
    return this.s.supplierMode;
  }

  public get agencyRaidCompleted(): boolean {
    return Boolean(this.s.agencyRaidCompleted || this.storyFlag('agencySting') > 0);
  }

  /** Pull-start the outdoor generator during a NEPA blackout. */
  public pullStartGenerator(): { ok: boolean; fuelCost: number; reason?: 'not_out' | 'running' } {
    if (!this.s.nepaOut) return { ok: false, fuelCost: 0, reason: 'not_out' };
    if (this.s.generatorOn) return { ok: false, fuelCost: 0, reason: 'running' };
    const fuelCost = this.s.cash >= RUN_CONFIG.generatorFuelCost ? RUN_CONFIG.generatorFuelCost : 0;
    this.s.cash -= fuelCost;
    this.s.stats.overhead += fuelCost;
    this.s.generatorOn = true;
    this.emit({ type: 'generator_started', fuelCost });
    return { ok: true, fuelCost };
  }

  /** Real compliance state derived from how the player actually ran the shop. */
  public complianceAuditInputs(): {
    hasLicenseDisplayed: boolean;
    superintendentPresent: boolean;
    hasPoisonRegisterLogged: boolean;
    hasColdChainLogs: boolean;
    hasUnsegregatedFakeStock: boolean;
  } {
    return {
      hasLicenseDisplayed: true,
      superintendentPresent: true,
      hasPoisonRegisterLogged: (this.s.stats.unprescribedRxSold ?? 0) === 0,
      hasColdChainLogs: (this.s.stats.coldChainSpoiled ?? 0) === 0,
      hasUnsegregatedFakeStock: this.s.stats.counterfeitAccepted > 0,
    };
  }

  public get trust(): number {
    return this.s.trust;
  }

  public get ended(): boolean {
    return this.s.ended;
  }

  /** True once the calendar is done but the player has not picked stay/leave yet. */
  public get needsEndingDecision(): boolean {
    return !this.s.ended && this.s.day > this.s.seasonLength;
  }

  public get queue(): QueuedCustomer[] {
    return this.s.queue;
  }

  public get shelfLevels(): Record<ShelfCategory, number> {
    return this.s.shelves;
  }

  public get pendingCash(): PendingCash[] {
    return this.s.pendingCash;
  }

  public get carryCapacity(): number {
    return RUN_CONFIG.startingCarry + this.s.upgrades.carry * UPGRADES.carry.effectPerLevel;
  }

  public get speedMultiplier(): number {
    return 1 + this.s.upgrades.speed * UPGRADES.speed.effectPerLevel;
  }

  public get dockRateMultiplier(): number {
    return 1 + this.s.upgrades.dock_rate * UPGRADES.dock_rate.effectPerLevel;
  }

  public get shelfCapacity(): number {
    return RUN_CONFIG.baseShelfCapacity + this.s.expansions * 10;
  }

  public get spawnInterval(): number {
    const marketingCut = this.s.upgrades.marketing * 0.18;
    const base = RUN_CONFIG.baseSpawnInterval * (1 - Math.min(0.62, marketingCut));
    const rush = this.s.rushActive ? RUN_CONFIG.rushSpawnMultiplier : 1;
    // Trust is not just a price modifier: a shop with no goodwill stops drawing
    // walk-ins. At trust 0 arrivals are 1/0.6 = 1.67x slower, which is a real
    // consequence instead of a red number nobody has to respect.
    const pull = RUN_CONFIG.trustSpawnFloor + (1 - RUN_CONFIG.trustSpawnFloor) * (this.s.trust / 100);
    // GreenCross takes a slice of the street; a fever puts it back and more.
    const rival = this.rivalOpen ? RUN_CONFIG.rivalArrivalPenalty : 1;
    const fever = this.feverActive ? RUN_CONFIG.feverArrivalBonus : 1;
    const event = rival * fever;
    // Early opening thins the street out; the late shift's extra crowd arrives
    // through the longer rush window below, not through a second multiplier.
    const hours = this.tradingHoursSpec.arrivalIntervalMultiplier;
    const window = this.quotaRushActive ? this.tradingHoursSpec.rushSpawnMultiplier : 1;
    return Math.max(
      RUN_CONFIG.minSpawnInterval,
      (base * hours * rush * event * window) / Math.max(0.2, pull)
    );
  }

  public get dailyQuota(): number {
    return this.s.dailyQuota;
  }

  public get servedToday(): number {
    return this.s.servedToday;
  }

  public get highestTier(): number {
    return this.s.licenses.reduce((max, t) => Math.max(max, t), 1);
  }

  public get hasStocker(): boolean {
    return this.s.employees.stocker.count > 0;
  }

  public get hasCashier(): boolean {
    return this.s.employees.cashier.count > 0;
  }

  public get isAutomated(): boolean {
    return this.hasStocker && this.hasCashier;
  }

  public get licensedProducts(): Product[] {
    const ids = new Set<string>();
    for (const t of LICENSE_TIERS) {
      if (this.s.licenses.includes(t.tier)) for (const id of t.productIds) ids.add(id);
    }
    return PRODUCTS.filter((p) => ids.has(p.id));
  }

  /** Licensed products that live on a given shelf bay, cheapest first. */
  public productsForShelf(category: ShelfCategory): Product[] {
    return this.licensedProducts
      .filter((p) => shelfCategoryOf(p) === category)
      .sort((a, b) => a.baseCost - b.baseCost);
  }

  public licenseCost(tier: number): number {
    const spec = LICENSE_TIERS.find((t) => t.tier === tier);
    return spec ? spec.cost : Number.POSITIVE_INFINITY;
  }

  public nextLicenseTier(): LicenseTier | null {
    for (const t of LICENSE_TIERS) {
      if (!this.s.licenses.includes(t.tier)) return t;
    }
    return null;
  }

  public upgradeCost(id: UpgradeId): number {
    const spec = UPGRADES[id];
    const level = this.s.upgrades[id];
    if (level >= spec.maxLevel) return Number.POSITIVE_INFINITY;
    return Math.round(spec.baseCost * Math.pow(spec.costGrowth, level));
  }

  public nextExpansion(): ExpansionSpec | null {
    return EXPANSIONS.find((e) => e.level === this.s.expansions + 1) ?? null;
  }

  public employeeCost(role: EmployeeRole): { hire: number; wage: number; count: number; max: number } {
    const spec = EMPLOYEES[role];
    return {
      hire: spec.hireCost,
      wage: spec.dailyWage,
      count: this.s.employees[role].count,
      max: spec.maxCount,
    };
  }

  /** Base payroll before today's trading-hours premium. */
  public baseDailyWages(): number {
    return (Object.keys(EMPLOYEES) as EmployeeRole[]).reduce(
      (sum, role) => sum + this.s.employees[role].count * EMPLOYEES[role].dailyWage,
      0
    );
  }

  public dailyWages(): number {
    return Math.round(this.baseDailyWages() * this.tradingHoursSpec.wageMultiplier);
  }

  public get staffCount(): number {
    return (Object.keys(EMPLOYEES) as EmployeeRole[]).reduce(
      (sum, role) => sum + this.s.employees[role].count,
      0
    );
  }

  public get hasStaff(): boolean {
    return this.staffCount > 0;
  }

  /** Average gross margin of one basket, used for UI hints and offline estimates. */
  public averageMargin(): number {
    const pool = this.licensedProducts;
    if (!pool.length) return 0;
    const total = pool.reduce((sum, p) => sum + (p.baseRetail - p.baseCost), 0);
    return Math.round(total / pool.length);
  }

  public basketMultiplier(): number {
    // Loyalty compounds: a neighbourhood that trusts you buys the second item too.
    let bonus = (this.s.trust - 50) / 200; // -0.25 .. +0.25
    for (const t of LICENSE_TIERS) if (this.s.licenses.includes(t.tier)) bonus += t.basketBonus;
    return Math.max(0.7, 1 + bonus);
  }

  /**
   * How far through the trading day the shop is. Served quota is the primary
   * clock (the shift ends when the queue is served), and the wall clock covers
   * a shop that is open but idle, so the crowd still turns over.
   */
  public get dayProgress(): number {
    const quota = Math.max(1, this.s.dailyQuota);
    const byQuota = this.s.servedToday / quota;
    const byClock = this.dayClock / RUN_CONFIG.shiftSeconds;
    return Math.min(1, Math.max(0, Math.max(byQuota, byClock)));
  }

  /** The shop's clock follows the chosen shape: 7-19, 9-21 or 10-23. */
  public get hourOfDay(): number {
    const spec = this.tradingHoursSpec;
    return spec.opensAt + (spec.closesAt - spec.opensAt) * this.dayProgress;
  }

  /**
   * The crowd's hour. The quota rush is treated as evening even when the street
   * filled the quota early: the window is the after-work window, and the people
   * who answer it should look like the after-work crowd.
   */
  public get timeOfDay(): TimeOfDay {
    if (this.quotaRushActive) return 'evening';
    const hour = this.hourOfDay;
    if (hour < 11.5) return 'morning';
    if (hour < 15) return 'midday';
    return 'evening';
  }

  /** Spawn odds for the current hour, for a HUD that wants to explain the crowd. */
  public get archetypeMix(): Readonly<Record<CustomerArchetypeId, number>> {
    return ARCHETYPE_SPAWN_WEIGHTS[this.timeOfDay];
  }

  /**
   * The queue as the player reads it: one row per archetype present, with the
   * one-line tell and the shortest fuse in that group. This is the legible
   * pressure signal — two runners means serve fast, an aunty means the bay is
   * already too empty.
   */
  public get queueMix(): Array<{
    archetype: CustomerArchetypeId;
    displayName: string;
    tell: string;
    count: number;
    soonestPatience: number;
  }> {
    return ARCHETYPE_IDS.flatMap((id) => {
      const rows = this.s.queue.filter((c) => c.archetype === id);
      if (!rows.length) return [];
      return [{
        archetype: id,
        displayName: CUSTOMER_ARCHETYPES[id].displayName,
        tell: CUSTOMER_ARCHETYPES[id].tell,
        count: rows.length,
        soonestPatience: Math.min(...rows.map((c) => c.patience)),
      }];
    });
  }

  // ---------------------------------------------------------------- events

  public drainEvents(): RunEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  private emit(e: RunEvent): void {
    this.events.push(e);
  }

  // ---------------------------------------------------------------- demand

  /** Cheap staples walk out ten times for every cold-chain vial. Demand is price-weighted. */
  private pickWeighted(pool: Product[], preferred?: ShelfCategory): Product {
    if (!pool.length) return PRODUCTS[0];
    const weights = pool.map((prod) => {
      const base = Math.pow(1000 / Math.max(200, prod.baseRetail), 0.9);
      const tier = LICENSE_TIERS.find((t) => t.productIds.includes(prod.id))?.tier ?? 1;
      // Stocking a line pulls its own customers in: cheaper staples still dominate,
      // but a licensed category is no longer a rounding error.
      const fever = this.feverActive && shelfCategoryOf(prod) === 'antimalarial' ? RUN_CONFIG.feverDemandMultiplier : 1;
      // The archetype's preferred bay is where they walk first, not the only
      // thing they will buy: the licence gap still fills the basket.
      const preference = preferred && shelfCategoryOf(prod) === preferred ? 2.4 : 1;
      return base * (1 + 0.45 * (tier - 1)) * fever * preference;
    });
    const total = weights.reduce((a, b) => a + b, 0);
    let roll = this.rng.next() * total;
    for (let i = 0; i < pool.length; i++) {
      roll -= weights[i];
      if (roll <= 0) return pool[i];
    }
    return pool[pool.length - 1];
  }

  /**
   * The first walk-in of a fresh run is always the student with 18 seconds:
   * the day-one tutorial promises that number, and a familiar face at the
   * shutter is a better opening beat than a random aunty. Only the opening
   * seconds of day one are reserved — after that the hour owns the crowd.
   */
  private rollArchetype(): CustomerArchetype {
    const opening =
      this.s.day === 1 &&
      this.s.stats.customersServed === 0 &&
      this.s.servedToday === 0 &&
      this.s.queue.length === 0 &&
      this.dayClock < RUN_CONFIG.baseSpawnInterval * 1.5;
    if (opening) return CUSTOMER_ARCHETYPES.student;
    const weights = this.archetypeMix;
    const total = ARCHETYPE_IDS.reduce((sum, id) => sum + weights[id], 0);
    let roll = this.rng.next() * total;
    for (const id of ARCHETYPE_IDS) {
      roll -= weights[id];
      if (roll <= 0) return CUSTOMER_ARCHETYPES[id];
    }
    return CUSTOMER_ARCHETYPES.student;
  }

  /**
   * Basket size for this archetype, widened by at most one item as the street
   * grows loyal — never past the archetype's own ceiling, so a runner never
   * turns into a bulk buyer because the shop is loved.
   */
  private rollBasketSize(a: CustomerArchetype): number {
    const loyalty = Math.min(1, Math.max(0, this.basketMultiplier() - 1));
    const drawn = a.basketMin + this.rng.next() * (a.basketMax - a.basketMin) + loyalty * 0.6;
    return Math.max(1, Math.min(a.basketMax, Math.round(drawn)));
  }

  /** Data-driven brand loyalty: only the archetype that asks for it gets it. */
  private needsExactBrand(a: CustomerArchetype): a is AuntyArchetype {
    return 'requiresExactBrand' in a && a.requiresExactBrand;
  }

  private nextCustomer(): QueuedCustomer {
    const archetype = this.rollArchetype();
    const pool = this.licensedProducts;
    // The aunty will not take the second brand: her line is the priciest licensed
    // product in her bay, and an empty bay is handled by the spawner below.
    const preferredPool = pool.filter((p) => shelfCategoryOf(p) === archetype.preferredCategory);
    const product = this.needsExactBrand(archetype) && preferredPool.length
      ? preferredPool.reduce((best, p) => (p.baseRetail > best.baseRetail ? p : best), preferredPool[0])
      : this.pickWeighted(pool, archetype.preferredCategory);
    const namePool =
      archetype.id === 'aunty' || archetype.id === 'mama' ? FEMALE_CUSTOMER_NAMES : CUSTOMER_NAMES;
    const [name, title] = namePool[Math.floor(this.rng.next() * namePool.length)];
    const trustFactor = 1 + (this.s.trust - 50) / 400; // 0.875 .. 1.125
    const items = this.rollBasketSize(archetype);
    // Per-item price carries the archetype's buying power: bulk buyers pay a
    // little less each and take more; the runner pays for the speed.
    const unitPrice = Math.round(
      product.baseRetail * RUN_CONFIG.shiftScaleMultiplier * trustFactor * archetype.valueFactor
    );
    const revenue = unitPrice * items;
    const budget = Math.round(revenue * 1.15);
    const isVip = this.rng.next() < 0.08 && this.s.licenses.length >= 2;
    return {
      id: `c_${this.s.day}_${Math.floor(this.rng.next() * 1e9).toString(36)}`,
      name,
      title,
      productId: product.id,
      category: shelfCategoryOf(product),
      patience: archetype.patienceSeconds,
      patienceMax: archetype.patienceSeconds,
      budget,
      revenue,
      items,
      unitPrice,
      isVip,
      archetype: archetype.id,
      archetypeName: archetype.displayName,
      archetypeTell: archetype.tell,
      preferredCategory: archetype.preferredCategory,
      ...(archetype.id === 'aunty' ? { brandProductId: product.id } : {}),
    };
  }

  /**
   * Put a spawned customer in the queue. The aunty with money does not join a
   * queue to be told her brand finished: if her bay is empty she turns around
   * at the door, and the street hears about it.
   */
  private admitCustomer(customer: QueuedCustomer): boolean {
    const archetype = CUSTOMER_ARCHETYPES[customer.archetype];
    if (this.needsExactBrand(archetype) && this.s.shelves[customer.category] <= 0) {
      this.s.stats.customersLost += 1;
      this.s.stats.archetypeLost[customer.archetype] += 1;
      this.s.trust = Math.max(0, this.s.trust + archetype.trustOnOutOfStock);
      this.emit({ type: 'customer_lost', customer, reason: 'brand' });
      return false;
    }
    this.s.queue.push(customer);
    this.emit({ type: 'customer_spawned', customer });
    return true;
  }

  /** Public demand probe for the 3D spawner: who wants what, and will pay how much. */
  public peekDemand(): QueuedCustomer {
    return this.s.queue[0] ?? this.nextCustomer();
  }

  // ---------------------------------------------------------------- story

  /** The card that should be on screen today, if it has not been read. */
  public get pendingStory(): StoryBeat | null {
    if (this.s.ended) return null;
    // Not `day === current`: an offline catch-up or a tab left open over a beat
    // day must not swallow the card. A late card is still readable, and its effect
    // is still owed to the player — the alternative is a story that silently skips.
    return STORY_BEATS.find((b) => b.day <= this.s.day && !this.s.storySeen.includes(b.id)) ?? null;
  }

  public get storySeen(): readonly string[] {
    return this.s.storySeen;
  }

  /** Numeric story flag: 0 when unset. */
  public storyFlag(name: string): number {
    return this.s.storyFlags[name] ?? 0;
  }

  public get rivalOpen(): boolean {
    return this.storyFlag('rivalOpen') > 0 && !this.agencyRaidCompleted;
  }

  /** Fever week: arrivals up and antimalarials in every basket, until the end of `feverUntil`. */
  public get feverActive(): boolean {
    const until = this.storyFlag('feverUntil');
    return until > 0 && this.s.day <= until;
  }

  /** GreenCross' price war bites unless the shop's goodwill shields it. */
  public get priceWarActive(): boolean {
    const until = this.storyFlag('priceWarUntil');
    return until > 0 && this.s.day <= until && this.storyFlag('priceWarShield') === 0;
  }

  public get priceStance(): PriceStance {
    return this.s.priceStance;
  }

  public setPriceStance(stance: PriceStance): PriceStance {
    this.s.priceStance = stance;
    return this.s.priceStance;
  }

  // ------------------------------------------------------- trading hours

  public get tradingHours(): TradingHours {
    return this.s.tradingHours;
  }

  public get tradingHoursSpec(): TradingHoursSpec {
    return TRADING_HOURS[this.s.tradingHours] ?? TRADING_HOURS.standard;
  }

  /** Today's hours, one tap. Sticky across days until the player taps again. */
  public setTradingHours(hours: TradingHours): TradingHours {
    const next: TradingHours = TRADING_HOURS[hours] ? hours : 'standard';
    this.s.tradingHours = next;
    const quote = this.tradingHoursQuote;
    this.emit({ type: 'trading_hours_set', hours: next, quote });
    return next;
  }

  /**
   * The customer-facing fuse while the shop is open. A late night with nobody
   * hired shortens tempers; fatigue carried from last night shortens them again.
   * A staffed late shift pays overtime instead, so the queue is not punished.
   */
  public get patienceDrain(): number {
    const spec = this.tradingHoursSpec;
    const hoursDrain = spec.id === 'late' && !this.hasStaff ? spec.unstaffedPatienceDrain : 1;
    const fatigueDrain = this.hasStaff ? 1 : 1 + 0.12 * this.s.fatigue;
    return hoursDrain * fatigueDrain;
  }

  /** Patience available tomorrow morning, as a multiplier (1 = no hangover). */
  public get nextDayPatienceMultiplier(): number {
    if (this.hasStaff) return 1;
    return 1 / (1 + 0.12 * this.s.fatigue);
  }

  /** Late trading with no payroll: the trust cost is taken at close. */
  public get unstaffedHoursTrustCost(): number {
    const spec = this.tradingHoursSpec;
    return spec.id === 'late' && !this.hasStaff ? spec.unstaffedTrustCost : 0;
  }

  /** The concrete numbers behind one option, including today's actual payroll. */
  public quoteFor(hours: TradingHours): TradingHoursQuote {
    const spec = TRADING_HOURS[hours];
    const staffed = this.hasStaff;
    const baseWages = this.baseDailyWages();
    const wageCost = Math.round(baseWages * spec.wageMultiplier);
    const hoursDrain = spec.id === 'late' && !staffed ? spec.unstaffedPatienceDrain : 1;
    const todayDrain = hoursDrain * (staffed ? 1 : 1 + 0.12 * this.s.fatigue);
    // Tonight's late shift leaves fatigue for tomorrow; a staffed shop absorbs it
    // in morale (throughput) rather than in the customer's fuse.
    const nextFatigue = spec.id === 'late' ? (staffed ? 1 : 2) : 0;
    const nextDrain = staffed ? 1 : 1 + 0.12 * nextFatigue;
    const trustDelta = spec.id === 'late' && !staffed ? spec.unstaffedTrustCost : 0;
    const premium = wageCost - baseWages;

    const parts: string[] = [];
    parts.push(`${Math.round(100 / spec.arrivalIntervalMultiplier)}% walk-ins/hr`);
    if (spec.lateEveningRevenue > 1) parts.push(`+${Math.round((spec.lateEveningRevenue - 1) * 100)}% after 6pm`);
    if (premium !== 0) parts.push(`${premium > 0 ? '+' : '−'}₦${Math.abs(premium).toLocaleString()} wages`);
    if (trustDelta < 0) parts.push(`${trustDelta} trust if unstaffed`);
    if (nextFatigue > 0) parts.push(`${nextFatigue} fatigue tomorrow`);

    return {
      id: spec.id,
      label: spec.label,
      blurb: spec.blurb,
      opensAt: spec.opensAt,
      closesAt: spec.closesAt,
      customersPerHourPct: Math.round(100 / spec.arrivalIntervalMultiplier),
      eveningRevenuePct: Math.round((spec.lateEveningRevenue - 1) * 100),
      wageCost,
      wagePremium: premium,
      patiencePct: Math.round(100 / todayDrain),
      trustDelta,
      nextMorningPatiencePct: Math.round(100 / nextDrain),
      rushSeconds: spec.rushWindowSeconds,
      staffed,
      note: parts.join(' · '),
    };
  }

  public get tradingHoursQuote(): TradingHoursQuote {
    return this.quoteFor(this.s.tradingHours);
  }

  /** All three options, in the order the HUD should show them. */
  public get tradingHoursQuotes(): TradingHoursQuote[] {
    return TRADING_HOURS_IDS.map((id) => this.quoteFor(id));
  }

  /** Sales after 6pm pay the late premium; the rush pays the same bonus once. */
  public get lateEveningActive(): boolean {
    return this.tradingHoursSpec.lateEveningRevenue > 1 && this.hourOfDay >= 18;
  }

  /**
   * What a sale is actually worth. Four things move it: the counter's stance,
   * GreenCross' presence, their price war, and the evening. The evening bonus is
   * a single 12%: the quota rush, a market day and late trading all describe the
   * same after-work crowd, so they must not stack into 25%.
   */
  public get revenueMultiplier(): number {
    let m = PRICE_STANCE[this.s.priceStance].revenue;
    if (this.rivalOpen) m *= RUN_CONFIG.rivalRevenuePenalty;
    if (this.priceWarActive) m *= RUN_CONFIG.priceWarRevenueHit;
    if (this.rushWindowActive || this.lateEveningActive) m *= RUN_CONFIG.rushWindowRevenueBonus;
    if (this.storyFlag('finalRushBoost') > 0 && this.s.day >= 27) m *= 1.15;
    if (this.storyFlag('finalDayBoost') > 0 && this.s.day >= 30) m *= 1.15;
    return m;
  }

  /** A human-readable reason for the margin, for the HUD. */
  public get marginNote(): string {
    const stance = `${PRICE_STANCE[this.s.priceStance].label.toLowerCase()} · ${PRICE_STANCE[this.s.priceStance].blurb}`;
    // The market condition used to replace the stance line outright, so exactly
    // when the street was undercutting you the panel stopped saying what your
    // own price was doing. Both, in one line.
    if (this.priceWarActive) return `GreenCross price war −8% · ${stance}`;
    if (this.rivalOpen) return `GreenCross −5% · ${stance}`;
    return stance;
  }

  /**
   * Mark a beat read and apply what it changes. A beat with choices only counts
   * the choice the player actually made — there is no silent default.
   */
  public ackStory(beatId: string, choiceId?: string): StoryBeat | null {
    const beat = STORY_BEATS.find((b) => b.id === beatId);
    if (!beat) return null;
    if (this.s.storySeen.includes(beat.id)) return null;
    if (beat.day > this.s.day) return null;
    if (beat.choices?.length && !choiceId) return null;

    const effect = beat.id === 'collector_call'
      ? (choiceId === 'stall' ? 'collector_stalled' : 'collector_paid')
      : beat.effect;
    this.applyStoryEffect(effect, choiceId);
    this.s.storySeen.push(beat.id);
    return beat;
  }

  private applyStoryEffect(effect: StoryBeat['effect'] | 'collector_stalled', choiceId?: string): void {
    switch (effect) {
      case 'sade_stays':
        this.s.storyFlags.sadeStays = this.s.day;
        if (choiceId === 'honest_japa') {
          this.s.cash += 20000;
          this.s.trust = Math.min(100, this.s.trust + 1);
          this.s.storyFlags.sadePromise = 2;
        } else {
          this.s.trust = Math.min(100, this.s.trust + 4);
          this.s.storyFlags.sadePromise = 1;
        }
        break;
      case 'rival_open':
        this.s.storyFlags.rivalOpen = this.s.day;
        if (choiceId === 'community_pledge') {
          this.s.priceStance = 'under';
          this.s.trust = Math.min(100, this.s.trust + 4);
        }
        break;
      case 'visa_countdown':
        this.s.storyFlags.visaCountdown = this.s.day;
        if (choiceId === 'cash_only') {
          this.s.cash += 25000;
          this.s.trust = Math.max(0, this.s.trust - 3);
        } else {
          this.s.storyFlags.creditBookOpen = 1;
          this.s.trust = Math.min(100, this.s.trust + 5);
        }
        break;
      case 'collector_paid': {
        const demand = Math.min(RUN_CONFIG.collectorDemand, this.s.debt, Math.floor(this.s.cash * 0.7));
        this.s.cash -= demand;
        this.s.debt -= demand;
        this.s.stats.debtRepaid += demand;
        this.s.storyFlags.collectorPaid = this.s.day;
        break;
      }
      case 'collector_stalled':
        this.s.storyFlags.interestDue = RUN_CONFIG.collectorInterest;
        this.s.trust = Math.max(0, this.s.trust - 3);
        break;
      case 'fever_season':
        this.s.storyFlags.feverUntil = this.s.day + RUN_CONFIG.feverDurationDays;
        if (choiceId === 'ride_demand') {
          this.s.priceStance = 'premium';
          this.s.cash += 30000;
          this.s.trust = Math.max(0, this.s.trust - 4);
        } else {
          this.s.shelves.antimalarial = Math.min(this.shelfCapacity, this.s.shelves.antimalarial + 6);
          this.s.trust = Math.min(100, this.s.trust + 3);
        }
        break;
      case 'dele_pitch':
        this.s.storyFlags.delePitch = this.s.day;
        if (choiceId === 'buy_cheap') {
          this.s.shelves.antimalarial = Math.min(this.shelfCapacity, this.s.shelves.antimalarial + 8);
          this.s.stats.counterfeitAccepted += 1;
          this.s.trust = Math.max(0, this.s.trust - 6);
        } else {
          this.addClue(1);
          this.s.trust = Math.min(100, this.s.trust + 3);
        }
        break;
      case 'interest_paid': {
        const due = this.s.storyFlags.interestDue ?? 0;
        if (due > 0 && !this.s.storyFlags.collectorPaid) {
          this.s.debt += due;
          this.s.originalDebt += due;
        }
        this.s.storyFlags.interestDue = 0;
        if (choiceId === 'buy_invoice' && this.s.cash >= 20000) {
          this.s.cash -= 20000;
          this.addClue(1);
        }
        break;
      }
      case 'fifth_line_truth':
        this.s.storyFlags.fifthLineTruth = this.s.day;
        if (choiceId === 'keep_quiet') {
          this.s.cash += 45000;
          this.s.trust = Math.max(0, this.s.trust - 2);
        } else {
          this.addClue(1);
          this.s.storyFlags.dossierActive = 1;
          this.s.trust = Math.min(100, this.s.trust + 4);
        }
        break;
      case 'price_war': {
        this.s.storyFlags.priceWarUntil = this.s.day + RUN_CONFIG.priceWarDays;
        if (choiceId === 'take_rebate') {
          this.s.cash += 120000;
          this.s.trust = Math.max(0, this.s.trust - 8);
          this.s.storyFlags.priceWarShield = 0;
        } else if (this.s.trust >= 60) {
          this.s.storyFlags.priceWarShield = 1;
          this.s.trust = Math.min(100, this.s.trust + 4);
        } else {
          this.s.storyFlags.priceWarShield = 0;
        }
        break;
      }
      case 'agency_sting':
        if (choiceId === 'launch_sting') {
          if (this.s.clues >= 3) {
            this.s.storyFlags.agencySting = this.s.day;
            this.s.agencyRaidCompleted = true;
            this.applyAgencyReward(650000);
            this.s.trust = Math.min(100, this.s.trust + 12);
            this.s.storyFlags.priceWarShield = 1;
          } else {
            this.s.trust = Math.min(100, this.s.trust + 3);
          }
        }
        break;
      case 'ultimatum':
        this.s.storyFlags.ultimatum = this.s.day;
        if (choiceId === 'negotiate_exit') {
          this.s.storyFlags.cleanExit = 1;
        } else {
          this.s.storyFlags.finalRushBoost = 1;
          this.s.trust = Math.min(100, this.s.trust + 4);
        }
        break;
      case 'boarding_pass':
        this.s.storyFlags.boardingPass = this.s.day;
        if (choiceId === 'quiet_farewell') {
          this.s.trust = Math.min(100, this.s.trust + 6);
        } else {
          this.s.storyFlags.finalDayBoost = 1;
          this.s.trust = Math.min(100, this.s.trust + 3);
        }
        break;
      default:
        break;
    }
  }

  // ---------------------------------------------------------------- rush

  /** The quota rush window only: the part of the day the street arrives at once. */
  public get quotaRushActive(): boolean {
    return this.dayClock < this.rushWindowUntil;
  }

  /** Either rush — the quota window or a market day. Both pay the same bonus. */
  public get rushWindowActive(): boolean {
    return this.quotaRushActive || this.s.rushActive;
  }

  /**
   * A market day: the whole day trades at the market multiplier, not just the
   * 18-second evening window. Named separately from `rushWindowActive` because a
   * market day does not raise the spawn rate — it raises the price of every sale.
   */
  public get marketDayActive(): boolean {
    return this.s.rushActive;
  }

  public get rushWindowRemaining(): number {
    return Math.max(0, this.rushWindowUntil - this.dayClock);
  }


  // ---------------------------------------------------------------- loop

  /**
   * Advance the run. `dt` is wall-clock seconds. Returns events for the 3D layer.
   * Employees act automatically; the player's own actions come through the
   * explicit methods below.
   */
  public tick(dt: number): RunEvent[] {
    if (this.s.ended) return this.drainEvents();
    const step = Math.min(1, Math.max(0, dt));
    if (step <= 0) return this.drainEvents();

    this.dayClock += step;

    // 0. The evening rush: the day is past halfway and the street decides to
    //    come at once. One window a day, announced, and it pays better.
    if (this.s.rushActive && !this.marketDayAnnounced) {
      this.marketDayAnnounced = true;
      this.emit({ type: 'rush_window', seconds: 8, reason: 'market_day' });
    }
    if (!this.rushWindowFired && !this.s.rushActive && this.s.servedToday >= this.s.dailyQuota * RUN_CONFIG.rushWindowAtQuotaShare) {
      this.rushWindowFired = true;
      this.rushWindowUntil = this.dayClock + this.tradingHoursSpec.rushWindowSeconds;
      this.emit({ type: 'rush_window', seconds: this.tradingHoursSpec.rushWindowSeconds, reason: 'quota' });
    }

    // 0b. NEPA power-cut simulation: humid / high-risk Lagos afternoons can drop
    //     the grid mid-shift, warming the cold-chain fridge until you pull-start
    //     the outdoor generator.
    if (!this.nepaTriggeredToday && this.s.day >= 5 && this.dayProgress >= 0.38) {
      const risk = nepaRiskForDay(this.s.day);
      if (risk === 'high' || (risk === 'medium' && this.s.day % 2 === 1)) {
        this.nepaTriggeredToday = true;
        this.s.nepaOut = true;
        this.s.generatorOn = false;
        this.emit({ type: 'nepa_out' });
      }
    }
    if (this.s.nepaOut && !this.s.generatorOn) {
      this.s.fridgeTemp = Math.min(14, (this.s.fridgeTemp ?? RUN_CONFIG.fridgeNormalTemp) + RUN_CONFIG.fridgeWarmRate * step);
      if (this.s.fridgeTemp >= RUN_CONFIG.fridgeSpoilTemp && this.s.shelves.cold_chain > 0) {
        const lost = this.spoilColdChain(0.35);
        this.s.stats.coldChainSpoiled = (this.s.stats.coldChainSpoiled ?? 0) + 1;
        this.s.fridgeTemp = RUN_CONFIG.fridgeNormalTemp + 2;
        if (lost > 0) this.emit({ type: 'cold_chain_spoiled', lost });
      }
    } else if ((this.s.fridgeTemp ?? RUN_CONFIG.fridgeNormalTemp) > RUN_CONFIG.fridgeNormalTemp) {
      this.s.fridgeTemp = Math.max(
        RUN_CONFIG.fridgeNormalTemp,
        (this.s.fridgeTemp ?? RUN_CONFIG.fridgeNormalTemp) - RUN_CONFIG.fridgeCoolRate * step
      );
    }

    // 1. Customer arrivals, capped by the day's quota and the queue.
    this.spawnTimer += step;
    if (this.spawnTimer >= this.spawnInterval) {
      this.spawnTimer = 0;
      const room = 6 - this.s.queue.length;
      if (room > 0 && this.s.servedToday + this.s.queue.length < this.s.dailyQuota) {
        const customer = this.nextCustomer();
        this.admitCustomer(customer);
      }
    }

    // 2. Patience decay and walk-outs.
    const cleanerDamping = this.s.employees.cleaner.count > 0 ? 0.6 : 1;
    // Premium pricing costs patience: a customer who feels overcharged leaves
    // faster, which is the counterweight that makes the extra 18% a decision.
    const stancePatience = PRICE_STANCE[this.s.priceStance].patience;
    const hoursPatience = this.patienceDrain;
    const blackoutHeat = this.s.nepaOut && !this.s.generatorOn ? 1.18 : 1;
    for (let i = this.s.queue.length - 1; i >= 0; i--) {
      const c = this.s.queue[i];
      // Warmup: the first seconds of a day belong to the player getting oriented,
      // not to the queue. Trust used to bleed before the player could move.
      if (this.dayClock > RUN_CONFIG.patienceWarmupSeconds) {
        c.patience -= (step * cleanerDamping * hoursPatience * blackoutHeat) / stancePatience;
      }
      if (c.patience <= 0) {
        this.s.queue.splice(i, 1);
        this.s.stats.customersLost += 1;
        const archetype = CUSTOMER_ARCHETYPES[c.archetype] ?? CUSTOMER_ARCHETYPES.student;
        this.s.stats.archetypeLost[c.archetype] = (this.s.stats.archetypeLost[c.archetype] ?? 0) + 1;
        // The street charges different people different amounts of goodwill:
        // a runner is simply gone, an aunty tells the whole compound.
        this.s.trust = Math.max(0, this.s.trust + archetype.trustOnLost);
        this.emit({ type: 'customer_lost', customer: c, reason: 'patience' });
      }
    }

    // 3. Staff automation.
    if (this.hasStocker) {
      const spec = EMPLOYEES.stocker;
      const morale = this.s.employees.stocker.morale / 100;
      const crates = this.s.employees.stocker.count * spec.rate * morale * step;
      this.autoStock(crates);
    }
    if (this.hasCashier) {
      const spec = EMPLOYEES.cashier;
      const morale = this.s.employees.cashier.morale / 100;
      const throughput = this.s.employees.cashier.count * spec.rate * morale * step;
      this.autoServe(throughput);
    }

    // 4. Shift ends when the day's quota is served.
    if (this.s.servedToday >= this.s.dailyQuota) this.endDay();

    return this.drainEvents();
  }

  /**
   * How deep staff keep each bay: enough for roughly half a day's walk-ins, not
   * the whole shelf. Filling to capacity ties up cash and is how a fresh hire
   * empties the till.
   */
  private get staffStockTarget(): number {
    return Math.max(8, Math.min(this.shelfCapacity, Math.ceil(this.s.dailyQuota / 2)));
  }

  /** Buy `amount` crates off the dock and put them on the shelves (stocker labour). */
  private autoStock(amount: number): void {
    // Staff must not spend the last naira: keep a day of wages plus a float.
    const reserve = this.dailyWages() + 10000;
    let remaining = amount;
    while (remaining > 0.0001) {
      const want = this.pickDockProduct();
      if (!want) return;
      const cost = want.baseCost;
      if (this.s.cash - cost < reserve) return;
      const category = shelfCategoryOf(want);
      if (this.s.shelves[category] >= this.staffStockTarget) return;
      const take = Math.min(1, remaining);
      this.s.cash -= cost;
      this.s.stats.cogs += cost;
      this.s.shelves[category] = Math.min(this.shelfCapacity, this.s.shelves[category] + 1);
      remaining -= take;
    }
  }

  /** Cashier labour: serve from the front of the queue. */
  private autoServe(amount: number): void {
    let remaining = amount;
    while (remaining > 0.0001) {
      const front = this.s.queue[0];
      if (!front) return;
      const served = this.serveFront(true);
      if (!served) return;
      remaining -= 1;
    }
  }

  /** Which product the dock should hand over next: licensed, and wanted by the queue. */
  public pickDockProduct(): Product | null {
    const wanted = this.s.queue[0];
    if (wanted) {
      const product = PRODUCTS_BY_ID.get(wanted.productId);
      if (product && this.s.shelves[wanted.category] < this.shelfCapacity) return product;
    }
    const pool = this.licensedProducts.filter((p) => this.s.shelves[shelfCategoryOf(p)] < this.shelfCapacity);
    if (!pool.length) return null;
    // Prefer the emptiest shelf so the store stays balanced.
    return pool.reduce((best, p) => {
      const a = this.s.shelves[shelfCategoryOf(p)];
      const b = this.s.shelves[shelfCategoryOf(best)];
      return a < b ? p : best;
    }, pool[0]);
  }

  /** Player collects a crate at the dock. Pays its wholesale cost immediately. */
  public loadBox(productId?: string): { ok: boolean; productId?: string; cost?: number; reason?: 'cash' | 'capacity' | 'none' } {
    if (this.s.ended) return { ok: false, reason: 'none' };
    if (this.s.carriedBoxes.length >= this.carryCapacity) return { ok: false, reason: 'capacity' };
    const product = productId ? PRODUCTS_BY_ID.get(productId) : this.pickDockProduct();
    if (!product) return { ok: false, reason: 'none' };
    if (!this.licensedProducts.some((p) => p.id === product.id)) return { ok: false, reason: 'none' };
    const category = shelfCategoryOf(product);
    if (this.s.shelves[category] >= this.shelfCapacity) return { ok: false, reason: 'capacity' };
    const unitCost =
      this.s.supplierMode === 'dele_fast' && category !== 'cold_chain'
        ? Math.round(product.baseCost * RUN_CONFIG.deleDiscountMultiplier)
        : product.baseCost;
    if (this.s.cash < unitCost) return { ok: false, reason: 'cash' };

    this.s.cash -= unitCost;
    this.s.stats.cogs += unitCost;
    this.s.carriedBoxes.push({ productId: product.id, cost: unitCost });
    this.emit({ type: 'box_loaded', productId: product.id, cost: unitCost });
    return { ok: true, productId: product.id, cost: unitCost };
  }

  /** Player drops the carried box matching `category` onto that shelf. */
  public stockShelf(category: ShelfCategory): { ok: boolean; productId?: string; stockAfter?: number } {
    if (this.s.ended) return { ok: false };
    const idx = this.s.carriedBoxes.findIndex((b) => shelfCategoryOf(PRODUCTS_BY_ID.get(b.productId)!) === category);
    if (idx < 0) return { ok: false };
    if (this.s.shelves[category] >= this.shelfCapacity) return { ok: false };
    const [box] = this.s.carriedBoxes.splice(idx, 1);
    this.s.shelves[category] = Math.min(this.shelfCapacity, this.s.shelves[category] + 1);
    this.emit({ type: 'shelf_stocked', productId: box.productId, category });
    return { ok: true, productId: box.productId, stockAfter: this.s.shelves[category] };
  }

  /**
   * Serve the front customer. When `viaStaff` is true the cash is banked directly
   * (the cashier walks it to the till); otherwise it drops on the floor for the
   * player to collect, which is the tactile part of the loop.
   */
  public serveFront(viaStaff = false): { ok: boolean; customer?: QueuedCustomer; revenue?: number; reason?: 'none' | 'stock' | 'price' } {
    if (this.s.ended) return { ok: false, reason: 'none' };
    const front = this.s.queue[0];
    if (!front) return { ok: false, reason: 'none' };
    const archetype = CUSTOMER_ARCHETYPES[front.archetype] ?? CUSTOMER_ARCHETYPES.student;
    const available = this.s.shelves[front.category];
    if (available <= 0) {
      this.s.queue.shift();
      this.s.stats.customersLost += 1;
      this.s.stats.archetypeLost[front.archetype] = (this.s.stats.archetypeLost[front.archetype] ?? 0) + 1;
      this.s.trust = Math.max(0, this.s.trust + archetype.trustOnOutOfStock);
      this.emit({ type: 'customer_lost', customer: front, reason: 'stock' });
      return { ok: false, reason: 'stock' };
    }

    const stance = PRICE_STANCE[this.s.priceStance];
    // Premium has a cost the player pays in public: the customer who was only
    // browsing hears the price and leaves, and the street hears about it. The
    // chance is the archetype's, not a flat number — the runner does not care,
    // the student was never going to pay it.
    if (stance.walkout > 0 && this.rng.next() < stance.walkout * archetype.priceSensitivity) {
      this.s.queue.shift();
      this.s.stats.customersLost += 1;
      this.s.stats.archetypeLost[front.archetype] = (this.s.stats.archetypeLost[front.archetype] ?? 0) + 1;
      this.s.trust = Math.max(0, this.s.trust + archetype.trustOnPriceWalkout);
      this.emit({ type: 'customer_lost', customer: front, reason: 'price' });
      return { ok: false, reason: 'price' };
    }

    // A short shelf means a short basket: the customer buys what is actually there.
    const sold = Math.min(available, front.items);
    const revenue = Math.round(front.unitPrice * sold * this.revenueMultiplier);
    this.s.shelves[front.category] = available - sold;
    this.s.queue.shift();
    this.s.servedToday += 1;
    this.s.stats.customersServed += 1;
    this.s.stats.archetypeServed[front.archetype] = (this.s.stats.archetypeServed[front.archetype] ?? 0) + 1;
    this.s.stats.revenue += revenue;
    this.s.trust = Math.max(0, Math.min(100, this.s.trust + RUN_CONFIG.saleTrustGain + stance.trust + archetype.saleTrust));

    if (viaStaff) {
      this.s.cash += revenue;
    } else {
      this.s.pendingCash.push({ id: front.id, amount: revenue });
      this.emit({ type: 'cash_dropped', id: front.id, amount: revenue });
    }
    this.emit({ type: 'customer_served', customer: front, revenue, productId: front.productId });

    return { ok: true, customer: front, revenue };
  }

  /**
   * Resolves an interactive counter triage / negotiation moment with the front
   * customer so player decisions genuinely mutate cash, trust, compliance,
   * credit-book repayments, and queue patience.
   */
  public resolveCounterTriage(
    action: TriageAction,
    offeredPrice?: number
  ): { ok: boolean; revenue: number; trustDelta: number; note: string } {
    if (this.s.ended) return { ok: false, revenue: 0, trustDelta: 0, note: '' };
    const front = this.s.queue[0];
    if (!front) return { ok: false, revenue: 0, trustDelta: 0, note: '' };

    if (action === 'decline') {
      this.s.queue.shift();
      this.s.stats.customersLost += 1;
      this.s.trust = Math.max(0, this.s.trust - 2);
      this.emit({ type: 'customer_lost', customer: front, reason: 'price' });
      return { ok: true, revenue: 0, trustDelta: -2, note: 'TURNED AWAY' };
    }

    const available = this.s.shelves[front.category];
    const consumeStock = (units: number) => {
      this.s.shelves[front.category] = Math.max(0, available - units);
    };

    let revenue: number = Math.round(front.revenue * this.revenueMultiplier);
    let trustDelta: number = RUN_CONFIG.saleTrustGain;
    let note = 'DISPENSED';

    if (action === 'cut_price') {
      revenue = Math.max(200, Math.round(offeredPrice ?? revenue * 0.8));
      trustDelta = 3;
      note = 'FAIR DEAL · +3 TRUST';
      consumeStock(Math.min(available, front.items));
    } else if (action === 'fractional') {
      revenue = Math.max(600, Math.round(revenue * 0.55));
      trustDelta = 4;
      note = 'HALF BLISTER · +4 TRUST';
      consumeStock(Math.min(available, 1));
    } else if (action === 'credit') {
      const creditAmount = Math.max(2000, Math.round(revenue * 1.15));
      revenue = Math.round(revenue * 0.35);
      trustDelta = 5;
      this.s.creditBook.push({
        customerName: front.name,
        amount: creditAmount,
        dueDay: this.s.day + 2,
      });
      note = `CREDIT BOOK · +₦${creditAmount.toLocaleString()} IN 2D`;
      consumeStock(Math.min(available, front.items));
    } else if (action === 'unprescribed_rx_sell') {
      revenue = Math.round(revenue * 1.9);
      trustDelta = -4;
      this.s.stats.unprescribedRxSold = (this.s.stats.unprescribedRxSold ?? 0) + 1;
      note = 'RX SOLD NO SCRIPT · AUDIT RISK!';
      consumeStock(Math.min(available, front.items));
    } else if (action === 'unprescribed_rx_refuse') {
      revenue = Math.round(revenue * 0.55);
      trustDelta = 4;
      note = 'ETHICAL OTC · +4 TRUST';
      consumeStock(Math.min(available, 1));
    } else if (action === 'pos_trust') {
      trustDelta = 3;
      note = 'TRUSTED ALERT · +3 TRUST';
      consumeStock(Math.min(available, front.items));
    } else if (action === 'pos_hold') {
      trustDelta = -1;
      for (let i = 1; i < this.s.queue.length; i++) {
        this.s.queue[i].patience = Math.max(1, this.s.queue[i].patience - 3.5);
      }
      note = 'POS CONFIRMED · QUEUE WAITED';
      consumeStock(Math.min(available, front.items));
    } else {
      if (typeof offeredPrice === 'number' && offeredPrice > 0) {
        revenue = Math.round(offeredPrice);
      }
      consumeStock(Math.min(available, front.items));
    }

    this.s.queue.shift();
    this.s.servedToday += 1;
    this.s.stats.customersServed += 1;
    this.s.stats.triageResolved = (this.s.stats.triageResolved ?? 0) + 1;
    this.s.stats.archetypeServed[front.archetype] = (this.s.stats.archetypeServed[front.archetype] ?? 0) + 1;
    this.s.stats.revenue += revenue;
    this.s.trust = Math.max(0, Math.min(100, this.s.trust + trustDelta));

    if (revenue > 0) {
      this.s.pendingCash.push({ id: front.id, amount: revenue });
      this.emit({ type: 'cash_dropped', id: front.id, amount: revenue });
    }
    this.emit({ type: 'customer_served', customer: front, revenue, productId: front.productId });
    return { ok: true, revenue, trustDelta, note };
  }

  /** Wholesale value of everything on the shelves, at the cheapest licensed cost. */
   public shelfValue(): number {
     let total = 0;
     for (const category of ['analgesic', 'antimalarial', 'antibiotic', 'cold_chain'] as ShelfCategory[]) {
       const units = this.s.shelves[category] ?? 0;
       if (!units) continue;
       const products = this.productsForShelf(category);
       if (!products.length) continue;
       total += units * products[0].baseCost;
     }
     return Math.round(total);
   }

   /**
    * Spoiled, expired or damaged stock leaves the shelf with no sale. Used by the
    * cold-chain blackout event and by the "expired stock" compliance beat.
    */
  public writeOffShelf(category: ShelfCategory, amount: number): number {
    const removed = Math.max(0, Math.min(Math.floor(amount), this.s.shelves[category]));
    this.s.shelves[category] -= removed;
    return removed;
  }

  /** A blackout that the generator did not cover destroys 30% of cold stock. */
  public spoilColdChain(rate = 0.3): number {
    const lost = Math.round(this.s.shelves.cold_chain * rate);
    if (lost <= 0) return 0;
    this.s.shelves.cold_chain -= lost;
    this.s.trust = Math.max(0, this.s.trust - 3);
    return lost;
  }

  /** Player walks over a cash pile. */
  public collectCash(id?: string): number {
    if (!this.s.pendingCash.length) return 0;
    if (id) {
      const idx = this.s.pendingCash.findIndex((c) => c.id === id);
      if (idx < 0) return 0;
      const [entry] = this.s.pendingCash.splice(idx, 1);
      this.s.cash += entry.amount;
      return entry.amount;
    }
    const total = this.s.pendingCash.reduce((sum, c) => sum + c.amount, 0);
    this.s.pendingCash = [];
    this.s.cash += total;
    return total;
  }

  // ---------------------------------------------------------------- spending

  public buyLicense(tier: number): { ok: boolean; reason?: 'cash' | 'owned' | 'locked' } {
    const spec = LICENSE_TIERS.find((t) => t.tier === tier);
    if (!spec) return { ok: false, reason: 'locked' };
    if (this.s.licenses.includes(tier)) return { ok: false, reason: 'owned' };
    const previous = LICENSE_TIERS.filter((t) => t.tier < tier);
    if (previous.some((t) => !this.s.licenses.includes(t.tier))) return { ok: false, reason: 'locked' };
    if (this.s.cash < spec.cost) return { ok: false, reason: 'cash' };
    this.s.cash -= spec.cost;
    this.s.stats.licensesSpent += spec.cost;
    this.s.licenses.push(tier);
    this.recomputeQuota();
    return { ok: true };
  }

  public buyUpgrade(id: UpgradeId): { ok: boolean; level?: number; cost?: number; reason?: 'cash' | 'maxed' } {
    const cost = this.upgradeCost(id);
    if (!Number.isFinite(cost)) return { ok: false, reason: 'maxed' };
    if (this.s.cash < cost) return { ok: false, reason: 'cash' };
    this.s.cash -= cost;
    this.s.stats.upgradesSpent += cost;
    this.s.upgrades[id] += 1;
    if (id === 'marketing') this.recomputeQuota();
    return { ok: true, level: this.s.upgrades[id], cost };
  }

  public hire(role: EmployeeRole): { ok: boolean; reason?: 'cash' | 'maxed' } {
    const spec = EMPLOYEES[role];
    const current = this.s.employees[role];
    if (current.count >= spec.maxCount) return { ok: false, reason: 'maxed' };
    if (this.s.cash < spec.hireCost) return { ok: false, reason: 'cash' };
    this.s.cash -= spec.hireCost;
    this.s.stats.staffSpent += spec.hireCost;
    current.count += 1;
    current.morale = Math.max(current.morale, 80);
    current.arrearsDays = 0;
    return { ok: true };
  }

  public fire(role: EmployeeRole): boolean {
    const current = this.s.employees[role];
    if (current.count <= 0) return false;
    current.count -= 1;
    return true;
  }

  public expand(): { ok: boolean; level?: number; reason?: 'cash' | 'maxed' } {
    const next = this.nextExpansion();
    if (!next) return { ok: false, reason: 'maxed' };
    if (this.s.cash < next.cost) return { ok: false, reason: 'cash' };
    this.s.cash -= next.cost;
    this.s.stats.upgradesSpent += next.cost;
    this.s.expansions = next.level;
    this.recomputeQuota();
    return { ok: true, level: next.level };
  }

  /** Player lever: reinvest everything (0) vs clear the debt as fast as possible (1). */
  public setDebtServiceShare(share: number): void {
    this.s.debtServiceShare = Math.max(0, Math.min(1, share));
  }

  public get debtServiceShare(): number {
    return this.s.debtServiceShare ?? RUN_CONFIG.debtServiceShare;
  }

  public payDebt(amount: number): number {
    const paid = Math.min(Math.max(0, Math.floor(amount)), this.s.cash, this.s.debt);
    this.s.cash -= paid;
    this.s.debt -= paid;
    this.s.stats.debtRepaid += paid;
    return paid;
  }

  private recomputeQuota(): void {
    const marketing = this.s.upgrades.marketing * UPGRADES.marketing.effectPerLevel;
    const expansion = this.s.expansions > 0
      ? EXPANSIONS.filter((e) => e.level <= this.s.expansions).reduce((sum, e) => sum + e.customerBonus, 0)
      : 0;
    const tierBonus = LICENSE_TIERS.filter((t) => this.s.licenses.includes(t.tier)).reduce(
      (sum, t) => sum + t.customerBonus,
      0
    );
    this.s.dailyQuota = RUN_CONFIG.baseCustomersPerDay + marketing + expansion + tierBonus;
  }

  // ---------------------------------------------------------------- day cycle

  /** End the shift: pay wages and overhead, service debt, advance the day. */
  public endDay(): DayReport {
    if (this.s.ended) {
      return {
        day: this.s.day,
        served: 0,
        revenue: 0,
        cogs: 0,
        wages: 0,
        overhead: 0,
        net: 0,
        debtRepaid: 0,
        cashAfter: this.s.cash,
        debtAfter: this.s.debt,
        trust: this.s.trust,
        bankrupt: true,
        hours: this.s.tradingHours,
        wagePremium: 0,
        fatigueAfter: this.s.fatigue,
      };
    }
    const spec = this.tradingHoursSpec;
    const staffed = this.hasStaff;
    const baseWages = this.baseDailyWages();
    const wages = Math.round(baseWages * spec.wageMultiplier);
    const wagePremium = wages - baseWages;
    const overhead = RUN_CONFIG.dailyOverhead;
    const revenue = this.s.stats.revenue;
    const cogs = this.s.stats.cogs;
    const net = revenue - cogs - wages - overhead;

    // Late trading without a payroll is the owner's own back: the street sees a
    // tired counter and charges for it. With staff, the cost is the overtime in
    // `wages` above, not a trust hit.
    const hoursTrustCost = spec.id === 'late' && !staffed ? spec.unstaffedTrustCost : 0;
    if (hoursTrustCost !== 0) {
      this.s.trust = Math.max(0, Math.min(100, this.s.trust + hoursTrustCost));
    }

    this.s.cash -= wages + overhead;
    this.s.stats.wages += wages;
    this.s.stats.overhead += overhead;
    this.s.stats.net = net;
    if (net > this.s.stats.bestDayNet) this.s.stats.bestDayNet = net;

    // Unpaid wages: morale drops, staff may quit. A paid late shift still costs
    // the staff their evening: the fatigue shows up as tomorrow's throughput.
    const arrears = this.s.cash < 0;
    for (const role of Object.keys(EMPLOYEES) as EmployeeRole[]) {
      const emp = this.s.employees[role];
      if (emp.count <= 0) continue;
      if (arrears) {
        emp.arrearsDays += 1;
        emp.morale = Math.max(0, emp.morale - 18);
        if (emp.morale < RUN_CONFIG.wageArrearsQuitMorale) {
          emp.count = Math.max(0, emp.count - 1);
          emp.arrearsDays = 0;
        }
      } else {
        emp.arrearsDays = 0;
        // A late shift costs the staff their recovery: morale holds instead of
        // climbing. It is a real cost the next morning, not a death spiral.
        const rest = spec.id === 'late' ? 0 : 4;
        emp.morale = Math.max(0, Math.min(100, emp.morale + rest));
      }
    }
    if (this.s.cash < 0) this.s.cash = 0;

    // Debt service: Chief Okonkwo takes a share of profit, not the whole till.
    // The rest stays as working capital — the player has to choose stock vs debt.
    const profit = Math.max(0, net);
    const debtRepaid = this.payDebt(Math.floor(profit * (this.s.debtServiceShare ?? RUN_CONFIG.debtServiceShare)));

    const nextFatigue = spec.id === 'late' ? (staffed ? 1 : 2) : 0;
    const report: DayReport = {
      day: this.s.day,
      served: this.s.servedToday,
      revenue,
      cogs,
      wages,
      overhead,
      net,
      debtRepaid,
      cashAfter: this.s.cash,
      debtAfter: this.s.debt,
      trust: this.s.trust,
      bankrupt: this.s.cash <= 0 && this.s.debt > 0 && !this.isAutomated,
      hours: spec.id,
      wagePremium,
      fatigueAfter: nextFatigue,
    };
    this.s.dayLog.push(report);
    this.emit({ type: 'day_ended', report });
    this.emit({ type: 'save_due' });

    // Advance the calendar.
    this.s.day += 1;
    this.s.servedToday = 0;
    this.s.fatigue = nextFatigue;
    this.dayClock = 0;
    this.rushWindowUntil = -1;
    this.rushWindowFired = false;
    this.marketDayAnnounced = false;
    this.s.stats.revenue = 0;
    this.s.stats.cogs = 0;
    this.s.rushActive =
      RUN_CONFIG.rushEveryNthDay > 0 && this.s.day % RUN_CONFIG.rushEveryNthDay === 0;
    if (this.s.rushActive) {
      this.s.stats.rushHours += 1;
    }
    this.spawnTimer = 0;
    this.nepaTriggeredToday = false;
    this.s.nepaOut = false;
    this.s.generatorOn = false;
    this.s.fridgeTemp = RUN_CONFIG.fridgeNormalTemp;
    // Settle any matured neighbourhood credit book entries at morning open.
    if (this.s.creditBook?.length) {
      const remaining: CreditBookEntry[] = [];
      for (const entry of this.s.creditBook) {
        if (entry.dueDay <= this.s.day) {
          this.s.cash += entry.amount;
          this.emit({ type: 'credit_repaid', customerName: entry.customerName, amount: entry.amount });
        } else {
          remaining.push(entry);
        }
      }
      this.s.creditBook = remaining;
    }
    this.s.counterfeitCrate = this.maybeCounterfeitCrate();

    // Day 90 closes the season, but the stay/leave choice belongs to the player:
    // wait for it instead of guessing on their behalf.
    if (this.s.day > this.s.seasonLength && !this.s.ended && this.s.playerDecision) {
      this.finishSeason(this.s.playerDecision);
    }
    return report;
  }

  private maybeCounterfeitCrate(): RunSnapshot['counterfeitCrate'] {
    if (!(RUN_CONFIG.counterfeitDays as readonly number[]).includes(this.s.day)) return null;
    const pool = this.licensedProducts.filter((p) => shelfCategoryOf(p) !== 'cold_chain');
    if (!pool.length) return null;
    const product = pool[Math.floor(this.rng.next() * pool.length)];
    return { productId: product.id, unitCost: Math.round(product.baseCost * 0.6), day: this.s.day };
  }

  /** Accepting a cut-price crate is cheap stock and a trust bomb waiting to go off. */
  public resolveCounterfeitCrate(action: 'accept' | 'refuse'): { cashDelta: number; trustDelta: number; clue: boolean } {
    const crate = this.s.counterfeitCrate;
    if (!crate) return { cashDelta: 0, trustDelta: 0, clue: false };
    this.s.counterfeitCrate = null;
    if (action === 'refuse') {
      this.s.clues += 1;
      this.s.trust = Math.min(100, this.s.trust + 2);
      return { cashDelta: 0, trustDelta: 2, clue: true };
    }
    const product = PRODUCTS_BY_ID.get(crate.productId);
    if (!product) return { cashDelta: 0, trustDelta: 0, clue: false };
    const units = 6;
    const cost = crate.unitCost * units;
    if (this.s.cash < cost) return { cashDelta: 0, trustDelta: 0, clue: false };
    this.s.cash -= cost;
    this.s.stats.cogs += cost;
    const category = shelfCategoryOf(product);
    this.s.shelves[category] = Math.min(this.shelfCapacity, this.s.shelves[category] + units);
    this.s.trust = Math.max(0, this.s.trust - 6);
    this.s.stats.counterfeitAccepted += 1;
    return { cashDelta: -cost, trustDelta: -6, clue: false };
  }

  public finishSeason(decision: 'stay' | 'leave' = 'stay'): EndgameReport {
    const report = evaluateEndgame(this.toEndgameState(), decision);
    this.s.ended = true;
    this.s.ending = report.outcome;
    this.s.playerDecision = decision;
    this.emit({ type: 'season_ended', report });
    return report;
  }

  /**
   * Launches Inspector Danjuma's Apapa NAFDAC raid once the player has collected
   * 3+ verified syndicate clues on Day 24+ (including late-earned 3rd clues).
   */
  public triggerLateAgencyRaid(): { ok: boolean; toDebt: number; toCash: number } {
    if (this.s.ended || this.s.agencyRaidCompleted || this.s.clues < 3 || this.s.day < 24) {
      return { ok: false, toDebt: 0, toCash: 0 };
    }
    this.s.storyFlags.agencySting = this.s.day;
    this.s.agencyRaidCompleted = true;
    const reward = this.applyAgencyReward(650000);
    this.s.trust = Math.min(100, this.s.trust + 12);
    this.s.storyFlags.priceWarShield = 1;
    return { ok: true, ...reward };
  }

  /** Marks the Day 1 cold-open intro complete, optionally crediting an opening float. */
  public completeOnboarding(bonusCash = 0): void {
    this.s.onboardingStep = Math.max(1, this.s.onboardingStep);
    if (bonusCash > 0) {
      this.s.cash += Math.round(bonusCash);
    }
  }

  /** Deducts an operational cash expense (e.g., generator petrol or honest customer refund). */
  public spendCash(amount: number): boolean {
    const cost = Math.max(0, Math.round(amount));
    if (this.s.cash < cost) return false;
    this.s.cash -= cost;
    return true;
  }

  /** The player's day-90 choice. Ignored once the season is already resolved. */
  public adjustTrust(delta: number): number {
    this.s.trust = Math.max(0, Math.min(100, this.s.trust + delta));
    return this.s.trust;
  }

  /** A new piece of evidence for the Agency docket. */
  public addClue(n = 1): number {
    this.s.clues = Math.min(10, this.s.clues + n);
    return this.s.clues;
  }

  /**
   * Enforcement reward from an Agency raid: it clears debt first and any surplus
   * lands in the till, so the raid is never worthless on a debt-free run.
   */
  public applyAgencyReward(amount: number): { toDebt: number; toCash: number } {
    const total = Math.max(0, Math.round(amount));
    const toDebt = Math.min(total, this.s.debt);
    this.s.debt -= toDebt;
    this.s.stats.debtRepaid += toDebt;
    const toCash = total - toDebt;
    this.s.cash += toCash;
    return { toDebt, toCash };
  }

  public chooseEnding(decision: 'stay' | 'leave'): EndgameReport | null {
    this.s.playerDecision = decision;
    if (!this.s.ended && this.s.day > this.s.seasonLength) return this.finishSeason(decision);
    return null;
  }

  /**
   * Applies a Pharmacy Board inspection (produced by PharmChrisEngine) to the run:
   * fine out of the till, trust hit, strikes, and the padlock on the second failure.
   */
  public applyInspection(result: {
    defectType: string;
    fine: number;
    trustDelta: number;
    violationsCount: number;
    sealed: boolean;
    notes?: string[];
    day?: number;
  }): { sealed: boolean; fine: number } {
    const fine = Math.max(0, Math.round(result.fine));
    this.s.cash = Math.max(0, this.s.cash - fine);
    this.s.trust = Math.max(0, Math.min(100, this.s.trust + result.trustDelta));
    this.s.boardViolations += Math.max(0, result.violationsCount);
    this.s.lastInspection = {
      day: result.day ?? this.s.day,
      defectType: result.defectType,
      fine,
      trustDelta: result.trustDelta,
      notes: result.notes ?? [],
    };
    const sealed = result.sealed || this.s.boardViolations >= 2;
    if (sealed && !this.s.ended) {
      this.s.isPremisesSealed = true;
      this.s.sealedReason = 'compliance';
      this.finishSeason(this.s.playerDecision ?? 'stay');
    }
    return { sealed, fine };
  }

  /** Adapter so the tested endgame matrix stays the single source of truth. */
  public toEndgameState(): GameState {
    return {
      saveVersion: 1,
      seed: this.s.seed,
      day: Math.min(this.s.day, this.s.seasonLength),
      daysRemaining: Math.max(0, this.s.seasonLength - this.s.day),
      seasonLength: this.s.seasonLength,
      cash: this.s.cash,
      trust: this.s.trust,
      debt: this.s.debt,
      originalDebt: this.s.originalDebt,
      inventory: {},
      quarantinedStock: {},
      clues: new Array(this.s.clues).fill('clue'),
      dailyScratchQuota: 3,
      currentCustomerIndex: 0,
      totalCustomersServed: this.s.stats.customersServed,
      successfulSales: this.s.stats.customersServed,
      reputationScore: this.s.trust,
      day1Phase: 'free_play',
      day1Stats: { mamaNgoziServed: false, emekaServed: false, ledgerOpened: false, cashEarned: 0 },
      boardViolations: this.s.boardViolations,
      isPremisesSealed: this.s.isPremisesSealed,
      sealedReason: this.s.sealedReason,
      activeShocks: [],
      agencyRaidCompleted: this.agencyRaidCompleted,
      milestonesTriggered: [],
      inspectionHistory: [],
    };
  }

  // ---------------------------------------------------------------- offline

  /** How many hours of trade the shop can bank unattended (staff scale it). */
  public get offlineCapHours(): number {
    const staffed = (Object.keys(EMPLOYEES) as EmployeeRole[]).filter((r) => this.s.employees[r].count > 0).length;
    return Math.min(RUN_CONFIG.offlineCapSeconds / 3600, RUN_CONFIG.offlineBaseHours + staffed * RUN_CONFIG.offlineHoursPerStaff);
  }

  /**
   * Simulate a stretch of unattended time at the current staffing level.
   * Returns what the store actually earned, never a fabricated number.
   */
  public simulateOffline(secondsRaw: number): {
    seconds: number;
    earned: number;
    served: number;
    capped: boolean;
    days: number;
  } {
    const capSeconds = this.offlineCapHours * 3600;
    const seconds = Math.max(0, Math.min(capSeconds, secondsRaw));
    if (!this.isAutomated || seconds < 60) {
      return { seconds, earned: 0, served: 0, capped: secondsRaw > seconds, days: 0 };
    }
    const startCash = this.s.cash;
    const startStock = this.shelfValue();
    const startServed = this.s.stats.customersServed;
    const startDay = this.s.day;
    const step = 1;
    const steps = Math.floor(seconds / step);
    for (let i = 0; i < steps && !this.s.ended && this.s.day <= this.s.seasonLength; i++) {
      this.tick(step);
      this.drainEvents();
      if (this.s.day - startDay >= RUN_CONFIG.offlineMaxDays) break;
    }
    // Offline is not a place for loose cash; sweep the till.
    this.collectCash();
    // Net worth, not raw cash: stock bought overnight is still the shop's money.
    const earned = Math.round(this.s.cash - startCash + (this.shelfValue() - startStock));
    return {
      seconds,
      earned,
      served: this.s.stats.customersServed - startServed,
      capped: secondsRaw > seconds,
      days: this.s.day - startDay,
    };
  }

  // ---------------------------------------------------------------- save

  public toJSON(): RunSnapshot {
    return JSON.parse(JSON.stringify(this.s)) as RunSnapshot;
  }

  public static fromJSON(raw: unknown): StoreRun | null {
    if (!raw || typeof raw !== 'object') return null;
    const candidate = migrateToSnapshot(raw as Record<string, unknown>);
    if (!candidate) return null;
    // Saves written before trading hours existed (or with a bad value) trade the
    // standard day; fatigue is a 0..2 counter and never negative.
    if (!TRADING_HOURS[candidate.tradingHours as TradingHours]) candidate.tradingHours = 'standard';
    candidate.fatigue = Math.max(0, Math.min(2, Math.round(Number(candidate.fatigue) || 0)));
    const run = new StoreRun(candidate, candidate.seed);
    return run;
  }

  public touch(now = Date.now()): void {
    this.s.lastSeenAt = now;
  }

  public setOnboardingStep(step: number): void {
    this.s.onboardingStep = Math.max(this.s.onboardingStep, Math.min(6, step));
  }

  public get onboardingStep(): number {
    return this.s.onboardingStep;
  }

  public get stats(): RunStats {
    return this.s.stats;
  }

  public get clues(): number {
    return this.s.clues;
  }

  public get counterfeitCrate(): RunSnapshot['counterfeitCrate'] {
    return this.s.counterfeitCrate;
  }

  public get dayLog(): DayReport[] {
    return this.s.dayLog;
  }

  /** Net profit per second over the last N days, used for the idle-rate readout. */
  public recentNetPerSecond(dayWindow = 5): number {
    const log = this.s.dayLog.slice(-dayWindow);
    if (!log.length) return 0;
    const net = log.reduce((sum, d) => sum + d.net, 0) / log.length;
    // A shift is modelled as a 120s working day for pacing purposes.
    return net / 120;
  }
}

/**
 * Fill the archetype fields on a queued customer from a save written before
 * archetypes existed. Old patience is kept (a customer mid-fuse stays mid-fuse);
 * everything the HUD reads is filled in.
 */
export function normalizeQueuedCustomer(raw: Partial<QueuedCustomer>): QueuedCustomer {
  const candidate = raw.archetype as CustomerArchetypeId | undefined;
  const id: CustomerArchetypeId = candidate && ARCHETYPE_IDS.includes(candidate) ? candidate : 'student';
  const archetype = CUSTOMER_ARCHETYPES[id];
  const product = raw.productId ? PRODUCTS_BY_ID.get(raw.productId) : undefined;
  const patienceMax = raw.patienceMax ?? archetype.patienceSeconds;
  return {
    id: raw.id ?? 'c_legacy',
    name: raw.name ?? 'Walk-in',
    title: raw.title ?? 'Customer',
    productId: raw.productId ?? PRODUCTS[0].id,
    category: raw.category ?? (product ? shelfCategoryOf(product) : archetype.preferredCategory),
    patience: raw.patience ?? patienceMax,
    patienceMax,
    budget: raw.budget ?? 0,
    revenue: raw.revenue ?? 0,
    items: raw.items ?? 1,
    unitPrice: raw.unitPrice ?? 0,
    isVip: raw.isVip ?? false,
    archetype: id,
    archetypeName: raw.archetypeName ?? archetype.displayName,
    archetypeTell: raw.archetypeTell ?? archetype.tell,
    preferredCategory: raw.preferredCategory ?? archetype.preferredCategory,
    ...(raw.brandProductId ? { brandProductId: raw.brandProductId } : {}),
  };
}

/**
 * Migrates any historical save shape into the v2 snapshot.
 * v1 was the narrative GameState (saveVersion 1) with no store economy, so its
 * cash/debt/day carry over and everything else starts fresh. Unknown or
 * malformed payloads return null so the caller starts a clean run.
 */
export function migrateToSnapshot(raw: Record<string, unknown>): RunSnapshot | null {
  const version = Number(raw.saveVersion ?? 1);
  if (version === 2) {
    const s = raw as unknown as RunSnapshot;
    if (typeof s.cash !== 'number' || typeof s.day !== 'number' || typeof s.debt !== 'number') return null;
    if (!s.employees || !s.upgrades || !s.shelves) return null;
    const base = StoreRun.create({ seed: s.seed ?? 19980812, now: s.createdAt ?? Date.now() });
    const merged = base.toJSON();
    return {
      ...merged,
      ...s,
      employees: { ...merged.employees, ...s.employees },
      upgrades: { ...merged.upgrades, ...s.upgrades },
      shelves: { ...merged.shelves, ...s.shelves },
      stats: {
        ...merged.stats,
        ...(s.stats ?? {}),
        archetypeServed: { ...merged.stats.archetypeServed, ...(s.stats?.archetypeServed ?? {}) },
        archetypeLost: { ...merged.stats.archetypeLost, ...(s.stats?.archetypeLost ?? {}) },
      },
      // A queue saved before archetypes existed still belongs to somebody: the
      // entry keeps its product, patience and money, and gains a readable name.
      queue: Array.isArray(s.queue) ? s.queue.map((c) => normalizeQueuedCustomer(c as Partial<QueuedCustomer>)) : merged.queue,
      dayLog: Array.isArray(s.dayLog) ? s.dayLog.slice(-120) : [],
      licenses: Array.isArray(s.licenses) && s.licenses.length ? s.licenses : [1],
      saveVersion: 2,
    };
  }
  if (version === 1) {
    const cash = typeof raw.cash === 'number' && Number.isFinite(raw.cash) ? raw.cash : RUN_CONFIG.startingCash;
    const debt = typeof raw.debt === 'number' && Number.isFinite(raw.debt) ? raw.debt : RUN_CONFIG.startingDebt;
    const day = typeof raw.day === 'number' && raw.day >= 1 && raw.day <= RUN_CONFIG.seasonLength ? raw.day : 1;
    const base = StoreRun.create({ seed: Number(raw.seed) || 19980812, cash, debt });
    const snapshot = base.toJSON();
    snapshot.day = day;
    snapshot.trust = typeof raw.trust === 'number' ? Math.max(0, Math.min(100, raw.trust)) : RUN_CONFIG.startingTrust;
    snapshot.originalDebt = typeof raw.originalDebt === 'number' ? raw.originalDebt : RUN_CONFIG.startingDebt;
    return snapshot;
  }
  return null;
}
