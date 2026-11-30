/**
 * The season's story spine.
 *
 * Beats are declarative data: a day, a speaker, three or four lines, and an
 * effect the run applies when the card is acknowledged. Keeping them here means
 * the narrative can be read, edited and tested without touching the economy,
 * and it means a beat cannot quietly mutate state — `StoreRun.ackStory` is the
 * only thing that does, and every effect is visible in one object.
 *
 * The rule for the writing: every beat has to change the player's next decision.
 * A card that only decorates is a card the player learns to skip.
 */

export type StorySpeaker = 'sade' | 'emeka' | 'bankole' | 'chris' | 'narrator';

export interface StoryChoice {
  id: string;
  label: string;
  /** Shown under the label in the card, small caps. */
  hint?: string;
}

export type StoryEffectId =
  | 'rival_open'
  | 'fever_season'
  | 'price_war'
  | 'collector_paid'
  | 'collector_stalled'
  | 'interest_paid'
  | 'sade_stays'
  | 'ultimatum';

export interface StoryBeat {
  id: string;
  day: number;
  speaker: StorySpeaker;
  speakerName: string;
  /** Small caps line above the title: place and day. */
  kicker: string;
  title: string;
  body: string[];
  choices?: StoryChoice[];
  /** Applied the moment the card is dismissed (after a choice, if any). */
  effect?: StoryEffectId;
}

export const SPEAKER_ROLE: Record<StorySpeaker, string> = {
  sade: 'Counter · 11 years on this street',
  emeka: "Chief Okonkwo's man",
  bankole: 'GreenCross Pharmacy · Manager',
  chris: 'You',
  narrator: 'Bode Thomas, Surulere',
};

/**
 * Ordered by day. One beat per day at most — two cards in a row is a cutscene,
 * and a cutscene on day 9 of a 90-day run is where players stop reading.
 */
export const STORY_BEATS: readonly StoryBeat[] = [
  {
    id: 'sade_stays',
    day: 2,
    speaker: 'sade',
    speakerName: 'Sade',
    kicker: 'Day 2 · the counter',
    title: 'She already knows the numbers',
    body: [
      '“Your father owed four suppliers when he died. I know because I kept the book he was hiding from you.”',
      'She turns it around: four names, four amounts, and a fifth line in his handwriting that is not a supplier at all.',
      '“I am not going anywhere — this counter is the only job I have had since I was nineteen. But you should know who else is counting. Greet Mama Ngozi by name tomorrow and the street will tell you what it thinks of you.”',
    ],
    effect: 'sade_stays',
  },
  {
    id: 'greencross_opens',
    day: 9,
    speaker: 'narrator',
    speakerName: 'Bode Thomas',
    kicker: 'Day 9 · two doors down',
    title: 'GreenCross opens with a ribbon and a generator',
    body: [
      'They cut the ribbon at 9 a.m. with a photographer and a small generator that does not cough. Air conditioning, white coats, a card machine that works.',
      'By noon, three of your regulars have walked past your door holding their green paper bags. Not stolen — just curious.',
      'Their prices are a little lower than yours. Their queue moves faster. This is the part where a shop either has goodwill or does not.',
    ],
    effect: 'rival_open',
  },
  {
    id: 'fever_season',
    day: 14,
    speaker: 'sade',
    speakerName: 'Sade',
    kicker: 'Day 14 · the estate',
    title: 'Everything is fever this week',
    body: [
      '“Four children from the same compound this morning. The mothers are saying it is the drainage, but it is malaria, and it is everywhere.”',
      '“If we have artemether on the shelf, this week pays for the whole month. If we do not, they will buy it from GreenCross and stay there.”',
      'She does not look up from the ledger. “I am telling you on a Monday so you can do something about it before Friday.”',
    ],
    effect: 'fever_season',
  },
  {
    id: 'collector_call',
    day: 30,
    speaker: 'emeka',
    speakerName: 'Emeka',
    kicker: 'Day 30 · outside the shutter',
    title: 'Chief Okonkwo sends his regards',
    body: [
      'He does not come inside. He stands where the awning drips and holds a folder with your father’s handwriting on it.',
      '“The Chief is not a wicked man. He is also not a bank. He says: one hundred and fifty thousand today, and he stops counting the days.”',
      '“Or you tell me you are not ready, and I write that down. He has a book too.”',
    ],
    choices: [
      { id: 'pay', label: 'Pay ₦150,000 today', hint: 'Debt down, no interest' },
      { id: 'stall', label: '“Not yet.”', hint: 'Keep the cash · he writes it down' },
    ],
    effect: 'collector_paid',
  },
  {
    id: 'interest_due',
    day: 45,
    speaker: 'emeka',
    speakerName: 'Emeka',
    kicker: 'Day 45 · the same spot',
    title: 'The book has a second page',
    body: [
      '“You said not yet. That is fine. The Chief added eighty thousand for the waiting. Not punishment — patience has a price in this market.”',
      'He closes the folder. “He asked me to tell you he likes your shop. He said it used to smell like real medicine.”',
      'Then, halfway out: “The boy who brings your boxes. Ask him where the batch numbers come from. That one is free.”',
    ],
    effect: 'interest_paid',
  },
  {
    id: 'price_war',
    day: 60,
    speaker: 'bankole',
    speakerName: 'Mrs. Bankole',
    kicker: 'Day 60 · GreenCross',
    title: 'They cut prices by twenty percent',
    body: [
      'She comes to your counter herself, which is its own kind of message. “We are running a promotion. Two weeks. I am telling you as a courtesy, so you do not think it is personal.”',
      '“You cannot match us. You have one shop and a generator. But you have something we do not, and I would like to know what it is worth to you.”',
      'Behind her, your queue is still six deep.',
    ],
    effect: 'price_war',
  },
  {
    id: 'ultimatum',
    day: 82,
    speaker: 'emeka',
    speakerName: 'Emeka',
    kicker: 'Day 82 · eight days left',
    title: 'The Chief has a nephew',
    body: [
      '“Eight days. I am not here to frighten you — I am here so nobody can say you were not told.”',
      '“If the balance is still heavy on day ninety, the shop goes to his nephew. The nephew has plans. He wants to sell provisions.”',
      'He looks at the shelves for a while. “I liked your father. That is why I am standing in the rain instead of sending a letter.”',
    ],
    effect: 'ultimatum',
  },
] as const;

/** Deterministic weather: about one trading day in four is wet on Bode Thomas. */
export function isRainyDay(day: number): boolean {
  return (Math.imul(day, 2654435761) >>> 0) % 100 < 24;
}

/** The beat that should open on this day, if the player has not seen it. */
export function beatForDay(day: number, seen: readonly string[]): StoryBeat | null {
  return STORY_BEATS.find((b) => b.day === day && !seen.includes(b.id)) ?? null;
}
