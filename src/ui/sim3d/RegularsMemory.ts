import { StorySpeaker } from '../../sim/story';

export interface RegularProfile {
  name: string;
  role: string;
  visits: number;
  affinity: number; // -10 .. +20
  creditsHonored: number;
  lastOutcome: 'none' | 'served' | 'kind' | 'credit' | 'declined' | 'harmed';
}

export type CastKey = Exclude<StorySpeaker, 'chris' | 'narrator'>;

export interface CastStanding {
  speaker: CastKey;
  score: number; // -20 .. +20
  label: 'ALLY' | 'RESPECTFUL' | 'WARY' | 'HOSTILE';
  memoryNote: string;
}

export interface PersistentSocialState {
  regulars: Record<string, RegularProfile>;
  castScores: Record<CastKey, number>;
  castNotes: Partial<Record<CastKey, string>>;
  generatorFuel: number; // 0 .. 100
  sadeRole: 'counter' | 'restock' | 'calm';
  pendingFallout: {
    kind: 'counterfeit' | 'unprescribed_rx';
    customerName: string;
    dayTriggered: number;
  } | null;
  falloutCount: number;
}

const SOCIAL_STORAGE_KEY = 'pharm_chris_social_v1';

const DEFAULT_REGULARS: ReadonlyArray<{ name: string; role: string }> = [
  { name: 'Mama Ngozi', role: 'Bode Thomas matriarch' },
  { name: 'Emeka', role: 'Surulere okada rider' },
  { name: 'Baba Ibrahim', role: 'Retired schoolmaster' },
  { name: 'Nurse Ify', role: 'Randle clinic nurse' },
  { name: 'Bukola', role: 'Mother of two' },
  { name: 'Iya Basira', role: 'Ojuelegba market trader' },
  { name: 'Alabi', role: 'Tech bro on Adeniran' },
  { name: 'Bayo Driver', role: 'Bode Thomas danfo driver' },
];

export function createSocialState(): PersistentSocialState {
  const regulars: Record<string, RegularProfile> = {};
  for (const r of DEFAULT_REGULARS) {
    regulars[r.name] = {
      name: r.name,
      role: r.role,
      visits: 0,
      affinity: r.name === 'Mama Ngozi' || r.name === 'Baba Ibrahim' ? 3 : 1,
      creditsHonored: 0,
      lastOutcome: 'none',
    };
  }
  return {
    regulars,
    castScores: {
      sade: 8,
      okonkwo: -6,
      chidi: -2,
      bankole: -4,
      dele: 0,
      danjuma: 2,
    },
    castNotes: {},
    generatorFuel: 80,
    sadeRole: 'counter',
    pendingFallout: null,
    falloutCount: 0,
  };
}

export function loadSocialState(): PersistentSocialState {
  const base = createSocialState();
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(SOCIAL_STORAGE_KEY) : null;
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<PersistentSocialState>;
    return {
      ...base,
      ...parsed,
      regulars: { ...base.regulars, ...(parsed.regulars ?? {}) },
      castScores: { ...base.castScores, ...(parsed.castScores ?? {}) },
      castNotes: { ...(parsed.castNotes ?? {}) },
    };
  } catch {
    return base;
  }
}

export function saveSocialState(state: PersistentSocialState): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SOCIAL_STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // ignore quota errors in private browsing
  }
}

export function clearSocialState(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(SOCIAL_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

export function recordRegularInteraction(
  social: PersistentSocialState,
  name: string,
  outcome: RegularProfile['lastOutcome']
): RegularProfile {
  const existing = social.regulars[name] ?? {
    name,
    role: 'Bode Thomas neighbour',
    visits: 0,
    affinity: 0,
    creditsHonored: 0,
    lastOutcome: 'none' as const,
  };
  existing.visits += 1;
  existing.lastOutcome = outcome;
  if (outcome === 'served') existing.affinity = Math.min(20, existing.affinity + 1);
  else if (outcome === 'kind') existing.affinity = Math.min(20, existing.affinity + 3);
  else if (outcome === 'credit') {
    existing.affinity = Math.min(20, existing.affinity + 4);
    existing.creditsHonored += 1;
  } else if (outcome === 'declined') existing.affinity = Math.max(-10, existing.affinity - 2);
  else if (outcome === 'harmed') existing.affinity = Math.max(-10, existing.affinity - 6);
  social.regulars[name] = existing;
  return existing;
}

export function regularLoyaltyBadge(profile: RegularProfile | undefined): {
  label: string;
  isTrustedForPos: boolean;
  tipBonusPct: number;
} | null {
  if (!profile) return null;
  if (profile.affinity >= 6) {
    return { label: '♥ LOYAL REGULAR', isTrustedForPos: true, tipBonusPct: 8 };
  }
  if (profile.affinity >= 3 || profile.visits >= 2) {
    return { label: '★ KNOWN NEIGHBOUR', isTrustedForPos: true, tipBonusPct: 0 };
  }
  if (profile.affinity <= -3) {
    return { label: '⚠ SKEPTICAL', isTrustedForPos: false, tipBonusPct: 0 };
  }
  return null;
}

export function adjustCastStanding(
  social: PersistentSocialState,
  speaker: CastKey,
  delta: number,
  note?: string
): void {
  social.castScores[speaker] = Math.max(-20, Math.min(20, (social.castScores[speaker] ?? 0) + delta));
  if (note) social.castNotes[speaker] = note;
}

export function standingLabelFor(score: number): CastStanding['label'] {
  if (score >= 8) return 'ALLY';
  if (score >= 2) return 'RESPECTFUL';
  if (score >= -4) return 'WARY';
  return 'HOSTILE';
}

export function applyStoryChoiceToCast(
  social: PersistentSocialState,
  beatId: string,
  choiceId: string
): void {
  switch (beatId) {
    case 'day1_opening':
      if (choiceId === 'pledge_legacy') adjustCastStanding(social, 'sade', 3, 'Pledged to honour Auntie Joke’s legacy on Day 1.');
      else adjustCastStanding(social, 'sade', 1, 'Focused squarely on the 30-day ledger deadline.');
      break;
    case 'sade_stays':
      if (choiceId === 'promise_stay') adjustCastStanding(social, 'sade', 5, 'You promised Sade you would save Auntie’s shop first.');
      else adjustCastStanding(social, 'sade', 2, 'You promised Sade the keys once the debt is cleared.');
      break;
    case 'greencross_opens':
      if (choiceId === 'community_pledge') adjustCastStanding(social, 'bankole', -3, 'You undercut GreenCross’s opening week to protect regulars.');
      else adjustCastStanding(social, 'bankole', -1, 'Held your ground across Bode Thomas.');
      break;
    case 'collector_call':
      if (choiceId === 'pay') {
        adjustCastStanding(social, 'okonkwo', 5, 'Paid Chidi ₦150k on Day 10 — Chief Okonkwo noticed your honour.');
        adjustCastStanding(social, 'chidi', 4, 'Respected your prompt Day 10 payment.');
      } else {
        adjustCastStanding(social, 'okonkwo', -5, 'Stalled Chidi under the awning — Chief opened page two.');
        adjustCastStanding(social, 'chidi', -3, 'Logged your Day 10 stall in the Chief’s ledger.');
      }
      break;
    case 'dele_pitch':
      if (choiceId === 'inspect_and_log') {
        adjustCastStanding(social, 'dele', -6, 'Turned away his cut-price van and photographed the batch code.');
        adjustCastStanding(social, 'danjuma', 4, 'Started logging Idumota syndicate evidence.');
      } else {
        adjustCastStanding(social, 'dele', 5, 'Bought 8 cheap cartons off his back dock.');
        adjustCastStanding(social, 'danjuma', -5, 'Risked Board sanctions with unverified cartons.');
      }
      break;
    case 'interest_due':
      if (choiceId === 'buy_invoice') {
        adjustCastStanding(social, 'chidi', 3, 'Slipped ₦20k for the Apapa warehouse manifest.');
        adjustCastStanding(social, 'danjuma', 3, 'Secured paperwork linking GreenCross’s shadow supply.');
      }
      break;
    case 'fifth_line_truth':
      if (choiceId === 'call_danjuma') {
        adjustCastStanding(social, 'sade', 5, 'Backed Auntie Joke’s truth and opened a NAFDAC dossier.');
        adjustCastStanding(social, 'danjuma', 5, 'Partnered to expose the Fifth Line batch.');
      } else {
        adjustCastStanding(social, 'sade', -3, 'Chose to stay quiet about the burned batch.');
      }
      break;
    case 'price_war':
      if (choiceId === 'rally_street') {
        adjustCastStanding(social, 'bankole', -5, 'Refused her lease buyout and rallied Bode Thomas regulars.');
        adjustCastStanding(social, 'sade', 3, 'Stood firm against GreenCross.');
      } else {
        adjustCastStanding(social, 'bankole', 4, 'Accepted her quiet non-compete rebate.');
        adjustCastStanding(social, 'sade', -5, 'Disappointed that you took Bankole’s rebate.');
      }
      break;
    case 'agency_sting':
      if (choiceId === 'launch_sting') {
        adjustCastStanding(social, 'danjuma', 8, 'Signed the affidavit that raided the Idumota/Apapa ring.');
        adjustCastStanding(social, 'okonkwo', -4, 'Your NAFDAC raid exposed Bay 4 and shook his monopoly.');
        adjustCastStanding(social, 'dele', -10, 'His fast-van syndicate was dismantled by NAFDAC.');
      }
      break;
    case 'ultimatum':
      if (choiceId === 'pledge_legacy') adjustCastStanding(social, 'okonkwo', 3, 'Stood eye-to-eye with the Chief for the final 3 shifts.');
      break;
    default:
      break;
  }
}
