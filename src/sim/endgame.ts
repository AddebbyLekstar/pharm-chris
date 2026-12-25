import { EndgameOutcome, EndgameReport, GameState } from './types';

export const ORIGINAL_DEBT = 4200000;
export const RENEGOTIATE_THRESHOLD = 1680000; // <= 40% of 4.2M (at least 60% paid, i.e. 2.52M paid)

/**
 * Evaluates the final endgame report against the 6 canonical end-states:
 * 1. STAYED_SOLVENT (Debt cleared + Trust >= 50 + Stayed)
 * 2. STAYED_BARELY (Debt renegotiated to <= 40% + Stayed)
 * 3. LEFT_SHOP_TO_SADE (Debt cleared + Boarded flight + Handed shop to Sade)
 * 4. LEFT_SHOP_SOLD (Debt renegotiated to <= 40% + Boarded flight + Shop sold to liquidate remainder)
 * 5. SEALED_DEBT (Debt unpaid on final day -> Chief Okonkwo seizes shop)
 * 6. SEALED_COMPLIANCE (2 Board violations -> Board padlock)
 */
export function evaluateEndgame(state: GameState, decision: 'stay' | 'leave'): EndgameReport {
  const originalDebt = state.originalDebt || ORIGINAL_DEBT;
  const finalDebt = Math.max(0, state.debt);
  const debtRepaid = Math.max(0, originalDebt - finalDebt);
  const finalCash = state.cash;
  const trust = state.trust;
  const boardViolations = state.boardViolations;
  const cluesCount = state.clues.length;
  const customersServed = state.totalCustomersServed;
  const successfulSales = state.successfulSales;
  const syndicateExposed = Boolean(state.agencyRaidCompleted || cluesCount >= 3);

  let outcome: EndgameOutcome;

  if (boardViolations >= 2 || (state.isPremisesSealed && state.sealedReason === 'compliance')) {
    outcome = 'SEALED_COMPLIANCE';
  } else if (state.isPremisesSealed && state.sealedReason === 'debt') {
    outcome = 'SEALED_DEBT';
  } else if (finalDebt > RENEGOTIATE_THRESHOLD) {
    outcome = 'SEALED_DEBT';
  } else if (finalDebt <= 0) {
    if (decision === 'stay') {
      outcome = trust >= 50 ? 'STAYED_SOLVENT' : 'STAYED_BARELY';
    } else {
      outcome = 'LEFT_SHOP_TO_SADE';
    }
  } else {
    if (decision === 'stay') {
      outcome = 'STAYED_BARELY';
    } else {
      outcome = 'LEFT_SHOP_SOLD';
    }
  }

  let trustBadge = '🎖️';
  let trustBadgeTitle = 'Trusted Community Chemist';
  if (trust >= 70) {
    trustBadge = '🏆';
    trustBadgeTitle = 'Pillar of Bode Thomas';
  } else if (trust >= 50) {
    trustBadge = '🎖️';
    trustBadgeTitle = 'Trusted Community Chemist';
  } else if (trust >= 30) {
    trustBadge = '⚖️';
    trustBadgeTitle = 'Compromised Merchant';
  } else {
    trustBadge = '⚠️';
    trustBadgeTitle = 'Discredited Trader';
  }

  const config = OUTCOME_DETAILS[outcome];
  const stingNote =
    syndicateExposed && outcome !== 'SEALED_COMPLIANCE' && outcome !== 'SEALED_DEBT'
      ? " Inspector Danjuma's NAFDAC sting dismantled Dele's Idumota counterfeit ring, vindicating Auntie Joke's famous fifth ledger line and forcing GreenCross's parent distributor into a public recall."
      : '';

  return {
    outcome,
    title: config.title,
    newspaperName: config.newspaperName,
    headline: syndicateExposed && outcome === 'STAYED_SOLVENT'
      ? 'DEBT CLEARED & FAKE RING BUSTED! PHARM CHRIS STANDS UNSHAKEABLE ON BODE THOMAS'
      : config.headline,
    subheadline: config.subheadline,
    narrativeText: `${config.narrativeText}${stingNote}`,
    sadeFinalQuote: config.sadeFinalQuote,
    tolaMonologue: config.tolaMonologue,
    finalCash,
    finalDebt,
    originalDebt,
    debtRepaid,
    trust,
    trustBadge,
    trustBadgeTitle,
    customersServed,
    successfulSales,
    cluesCount,
    boardViolations,
    playerDecision: decision,
    isPremisesSealed: outcome === 'SEALED_COMPLIANCE' || outcome === 'SEALED_DEBT',
  };
}

const OUTCOME_DETAILS: Record<EndgameOutcome, {
  title: string;
  newspaperName: string;
  headline: string;
  subheadline: string;
  narrativeText: string;
  sadeFinalQuote: string;
  tolaMonologue: string;
}> = {
  STAYED_SOLVENT: {
    title: 'THE LAGOS DAILY CHRONICLE',
    newspaperName: 'THE LAGOS DAILY CHRONICLE · SURULERE EDITION',
    headline: 'DEBT CLEARED! PHARM CHRIS BECOMES INDESTRUCTIBLE PILLAR OF BODE THOMAS',
    subheadline: 'Ethical Medicine Prevails: ₦4.2M Chief Okonkwo Ledger Settled in Full',
    narrativeText: "Against corporate price wars, NEPA blackouts, and Idumota counterfeits, Christiana 'Chris' Tola tore up her Heathrow boarding pass. Auntie Joke's ₦4,200,000 debt to Chief Okonkwo has been cleared to the last kobo without dispensing a single grain of chalk. Mama Ngozi brings hot pepper soup on Sundays, Emeka rides up on his okada waving a Pharm Chris reflective vest, and the green cross shines steady over Bode Thomas.",
    sadeFinalQuote: "Christiana, I knew you had iron in your chest. Auntie Joke is looking down right now smiling with all thirty-two teeth.",
    tolaMonologue: "Six years of pharmacy school in the books. I traded London drizzle for something real and incorruptible on Surulere asphalt.",
  },
  STAYED_BARELY: {
    title: 'MAINLAND BUSINESS RECORDER',
    newspaperName: 'MAINLAND BUSINESS RECORDER · EVENING DISPATCH',
    headline: 'BODE THOMAS CHEMIST RESTRUCTURES DEBT: LANDMARK SHOP SURVIVES CRUNCH',
    subheadline: 'Chief Okonkwo Grants Extended Credit After 60% Repayment',
    narrativeText: "Christiana 'Chris' Tola chose to stay and weather the storm on Bode Thomas. With over 60% of Auntie Joke's balance repaid in good faith, Chief Okonkwo agreed to a multi-year refinancing note. The generator still rumbles outside the shutter and margins stay razor-thin, but the doors stay open, the stock is genuine, and Surulere knows where to find honest medicine.",
    sadeFinalQuote: "Chief Okonkwo didn't padlock us, Madam Chris. Small small, the goat will eat yam until the harvest grows.",
    tolaMonologue: "We are bruised and the shelves are lean, but Auntie Joke's roof is still ours. Shutter goes up at eight tomorrow.",
  },
  LEFT_SHOP_TO_SADE: {
    title: 'LAGOS DIASPORA & HEATHROW HERALD',
    newspaperName: 'LAGOS DIASPORA & HEATHROW HERALD',
    headline: 'PHARMACIST FLIES TO UK WITH CLEAN SLATE; HANDS BODE THOMAS KEYS TO SADE',
    subheadline: '₦4.2M Debt Fully Retired · Dispensary Continues Under 11-Year Counter Lead',
    narrativeText: "Christiana 'Chris' Tola paid off every last naira owed to Chief Okonkwo, signed full ownership of Pharm Chris over to Sade at the High Court, and boarded the overnight flight to Heathrow. As the plane banked over Third Mainland Bridge, Sade rolled up the Bode Thomas shutter as Managing Director. A clean exit, an empowered partner, and Auntie Joke's legacy intact.",
    sadeFinalQuote: "Go safe, Christiana! Send us UK chocolate, and rest easy — nobody will sell fake antimalarials on my watch!",
    tolaMonologue: "Looking down at the lights of Surulere from 30,000 feet, the ledger is zero and Auntie Joke's shop is in the best hands on the street.",
  },
  LEFT_SHOP_SOLD: {
    title: 'METROPOLITAN COMMERCIAL ADVERTISER',
    newspaperName: 'METROPOLITAN COMMERCIAL ADVERTISER',
    headline: 'SURULERE CHEMIST SOLD TO CLEAR REMAINING DEBT AS OWNER RELOCATES',
    subheadline: 'Chief Okonkwo Recoups Capital · GreenCross Acquires Bode Thomas Lease',
    narrativeText: "Christiana 'Chris' Tola boarded her scheduled flight to London. With part of Chief Okonkwo's balance still open, the Bode Thomas lease and inventory were sold to Mrs. Bankole's GreenCross chain to clear the remainder. Sade left with a fair severance, yet watching workmen unscrew Auntie Joke's wooden sign stung all the way to Murtala Muhammed Airport.",
    sadeFinalQuote: "Safe journey, Christiana. It hurts seeing GreenCross paint over Auntie's wall, but at least your hands are free.",
    tolaMonologue: "I caught my UK visa and a fresh start, though part of me will always wonder what Bode Thomas could have been if we held on.",
  },
  SEALED_DEBT: {
    title: 'CREDITORS TRIBUNAL & RECOVERY NOTICE',
    newspaperName: 'CREDITORS TRIBUNAL & RECOVERY NOTICE',
    headline: 'FORECLOSURE ON BODE THOMAS: CHIEF OKONKWO SEIZES PHARM CHRIS',
    subheadline: 'Deadline Default Leaves ₦4.2M Note Unresolved · Heavy Chains Padlock Shutter',
    narrativeText: "The deadline arrived with too much of Auntie Joke's debt still unpaid. Chidi and Chief Okonkwo's recovery crew rolled up at dawn, clearing the glass cabinets and chaining the iron shutter shut for his nephew's provisions store. Creditor injunctions froze Christiana's Letter of Good Standing, grounding both the business and her UK flight.",
    sadeFinalQuote: "Christiana... I told you Chief Okonkwo never jokes with his book. Where do we go from here?",
    tolaMonologue: "The padlock clicked shut. No pharmacy, no Heathrow flight — just an empty counter gathering Surulere dust.",
  },
  SEALED_COMPLIANCE: {
    title: 'THE REGULATORY ENFORCER (STATE PHARMACY BOARD)',
    newspaperName: 'THE REGULATORY ENFORCER · OFFICIAL GAZETTE',
    headline: 'NAFDAC & BOARD TASK FORCE SEALS PHARM CHRIS OVER COMPLIANCE FAILURES',
    subheadline: 'Two Regulatory Strikes Trigger Red Seal Padlock & Licence Suspension',
    narrativeText: "Inspector Danjuma returned to Bode Thomas with task force escorts. Following a second severe compliance breach — unsegregated counterfeit stock and breached prescription controls — the Board ordered immediate closure. Red wax tape seals the shutter, Christiana's practising licence is suspended, and her UK sponsorship is revoked.",
    sadeFinalQuote: "Ah, Pharmacist Chris! I warned you about Dele's dirty cartons! Now task force has waxed our lock!",
    tolaMonologue: "Two strikes. Inspector Danjuma pressed the red sticker onto the glass. My licence is suspended and the flight is gone.",
  },
};
