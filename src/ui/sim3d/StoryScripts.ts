import { StoryBeat, StorySpeaker } from '../../sim/story';

export interface DialogueTurn {
  speaker: StorySpeaker;
  speakerName: string;
  text: string;
}

export interface StoryMemoryContext {
  day: number;
  debt: number;
  trust: number;
  clues: number;
  sadePromise: number; // 1 = promised to save shop, 2 = clear debt then keys to Sade
  collectorPaid: number; // >0 if paid Chidi on Day 10
  rivalOpen: boolean;
  agencyRaidCompleted: boolean;
}

/**
 * Generates vivid two-way back-and-forth dialogue turns (Chris speaking back!)
 * with dynamic echoes referencing earlier choices the player actually made.
 */
export function buildDialogueTurns(
  beat: StoryBeat,
  ctx: StoryMemoryContext
): DialogueTurn[] {
  switch (beat.id) {
    case 'day1_opening':
      return [
        {
          speaker: 'sade',
          speakerName: 'Sade',
          text: 'Sade sets a heavy ring of brass shutter keys beside Chief Okonkwo’s brown promissory note — stamped ₦4,200,000.',
        },
        {
          speaker: 'chris',
          speakerName: 'Chris',
          text: '“Four point two million, Auntie Sade... and my London NHS sponsorship closes in thirty days. How did Auntie Joke owe Chief Okonkwo this much?”',
        },
        {
          speaker: 'sade',
          speakerName: 'Sade',
          text: '“That ledger holds a secret, Christiana. For now, Bode Thomas is waiting outside that iron gate. Lift the shutter when you’re ready — let’s see what kind of pharmacist Surulere got.”',
        },
      ];

    case 'sade_stays':
      return [
        {
          speaker: 'sade',
          speakerName: 'Sade',
          text: '“Four wholesale suppliers, Christiana — and a fifth line in Auntie Joke’s handwriting: ₦640,000, scratched out with ‘DO NOT DISPENSE’.”',
        },
        {
          speaker: 'chris',
          speakerName: 'Chris',
          text: '“She paid six hundred and forty thousand naira for stock she refused to sell? Why would she take that loss?”',
        },
        {
          speaker: 'sade',
          speakerName: 'Sade',
          text: 'She taps the Heathrow visa letter tucked under your register tray. “Eleven years I worked this counter, Chris. Tell me straight: are we saving this shop, or clearing the books before your flight?”',
        },
      ];

    case 'greencross_opens':
      return [
        {
          speaker: 'sade',
          speakerName: 'Sade',
          text: '“Look across Bode Thomas — GreenCross just cut their emerald ribbon. Silent AC, glass doors, and painkillers below our list price.”',
        },
        {
          speaker: 'chris',
          speakerName: 'Chris',
          text: '“Corporate chains bleed independents with loss-leaders until the street forgets who stayed open during fuel scarcity. We don’t fold on Day 4.”',
        },
        {
          speaker: 'sade',
          speakerName: 'Sade',
          text: '“Then decide our stance right now, Pharmacist: match them with community prices to keep regulars loyal, or protect our cash margin and out-hustle them.”',
        },
      ];

    case 'visa_countdown':
      return [
        {
          speaker: 'chris',
          speakerName: 'Chris',
          text: 'London HR just emailed: my NHS Tier-2 sponsorship window locks on Day 30. Outside, Mama Ngozi is tapping the glass asking if Auntie’s credit book is still open.',
        },
        {
          speaker: 'sade',
          speakerName: 'Sade',
          text: '“Your Auntie never turned a feverish mother away, Chris. The street remembers kindness — though Chief Okonkwo does not accept prayers.”',
        },
      ];

    case 'collector_call':
      return [
        {
          speaker: 'chidi',
          speakerName: 'Chidi',
          text: 'Chidi leans calmly under the awning, holding out Auntie Joke’s signed promissory note. “Good afternoon, Pharmacist Tola. Chief Okonkwo sends his regards.”',
        },
        {
          speaker: 'chris',
          speakerName: 'Chris',
          text: '“You’re blocking my doorway, Chidi. I’ve only been open ten days — every naira is turning over on the shelves.”',
        },
        {
          speaker: 'chidi',
          speakerName: 'Chidi',
          text: '“The Chief is not a bank, Pharmacist. Put ₦150,000 on the balance today and he respects your pace. Stall, and he opens page two.”',
        },
      ];

    case 'fever_season':
      return [
        {
          speaker: 'sade',
          speakerName: 'Sade',
          text: '“Four kids from the same compound since eight o’clock! Drainage fever is sweeping Bode Thomas — antimalarials are flying off the bay.”',
        },
        {
          speaker: 'chris',
          speakerName: 'Chris',
          text: '“If we run dry this week, mothers will cross the road to GreenCross and never come back. How fast can our distributor drop genuine artemether?”',
        },
      ];

    case 'dele_pitch':
      return [
        {
          speaker: 'dele',
          speakerName: 'Dele',
          text: 'Dele pats a fresh stack of glossy antimalarial cartons behind your dock. “Forty percent below wholesale, fine girl! Same shiny box, double your profit.”',
        },
        {
          speaker: 'chris',
          speakerName: 'Chris',
          text: '“Forty percent off during a malaria surge? Let me see that NAFDAC hologram — the corner is lifting, Dele.”',
        },
        {
          speaker: 'dele',
          speakerName: 'Dele',
          text: 'He grins crookedly. “Nobody scratches MAS foil during a Surulere rush, Pharmacist. Cash now, no receipt — your choice.”',
        },
      ];

    case 'interest_due':
      return [
        {
          speaker: 'chidi',
          speakerName: 'Chidi',
          text: ctx.collectorPaid > 0
            ? 'Chidi nods respectfully. “You honoured your Day 10 instalment — no waiting penalty on your page. Chief Okonkwo noticed.”'
            : 'Chidi snaps his folder shut. “Patience has a price in Lagos, Pharmacist. Your Day 10 stall just rolled onto the balance.”',
        },
        {
          speaker: 'chris',
          speakerName: 'Chris',
          text: '“Hold on, Chidi. You carry the Chief’s invoices — who supplies that cheap antimalarial van running up Bode Thomas?”',
        },
        {
          speaker: 'chidi',
          speakerName: 'Chidi',
          text: 'He lowers his voice near the gate. “Everything has a price, Pharmacist. Slip ₦20,000 for my trouble and I’ll leave an Apapa warehouse manifest on your sill.”',
        },
      ];

    case 'fifth_line_truth':
      return [
        {
          speaker: 'sade',
          speakerName: 'Sade',
          text: 'Sade lays your logged MAS batch slips beside Auntie Joke’s fifth ledger line. Every serial prefix matches Dele’s fake cartons to the digit.',
        },
        {
          speaker: 'chris',
          speakerName: 'Chris',
          text: '“She didn’t fail at business... Auntie Joke bought out a poisoned shipment from Okonkwo’s own depot and burned it behind the compound so Surulere kids wouldn’t swallow chalk.”',
        },
        {
          speaker: 'sade',
          speakerName: 'Sade',
          text: ctx.sadePromise === 1
            ? '“Remember Day 2, Chris? You promised we’d save Auntie’s shop first. Call Inspector Danjuma — clear her name.”'
            : '“I know your London flight is eleven days away, Chris — you were honest with me on Day 2. Still, Auntie Joke deserves justice.”',
        },
      ];

    case 'price_war':
      return [
        {
          speaker: 'bankole',
          speakerName: 'Mrs. Bankole',
          text: 'Mrs. Bankole steps up to your glass counter in a razor-sharp emerald blazer. “Two-week 20% promo across the road, Miss Tola. Nothing personal — you have one noisy generator and a leaking awning.”',
        },
        {
          speaker: 'chris',
          speakerName: 'Chris',
          text: '“You’re trying to choke out a thirty-year neighbourhood pharmacy before my debt matures. Tell me what you actually want, Mrs. Bankole.”',
        },
        {
          speaker: 'bankole',
          speakerName: 'Mrs. Bankole',
          text: '“Take a quiet ₦120,000 non-compete rebate and hand me your lease on Day 30 — board your London flight debt-free. Or test how loyal Bode Thomas really is.”',
        },
      ];

    case 'agency_sting':
      return [
        {
          speaker: 'danjuma',
          speakerName: 'Inspector Danjuma',
          text: 'Inspector Danjuma places a heavy brown NAFDAC docket on your counter. “We have tracked chalk antimalarials through Surulere for eight months, Pharmacist Tola.”',
        },
        {
          speaker: 'chris',
          speakerName: 'Chris',
          text: ctx.clues >= 3
            ? `“I have ${ctx.clues} verified MAS batch clues tying Dele’s van straight to Bay 4 in Apapa, Inspector. Auntie Joke paid ₦4.2M trying to stop them.”`
            : `“I’ve only logged ${ctx.clues} of 3 verified clues so far, Inspector — I need one more hard batch slip from Dele’s van to lock the warrant!”`,
        },
        {
          speaker: 'danjuma',
          speakerName: 'Inspector Danjuma',
          text: ctx.clues >= 3
            ? '“That is enough for a midnight warrant. Sign the affidavit tonight: the Board awards ₦650,000 whistleblower debt relief and clears your Auntie’s name.”'
            : '“Sign our cooperation notice anyway — I’ll tip you off when Dele’s van hits your back dock tomorrow so you can scratch and log the final proof.”',
        },
      ];

    case 'ultimatum':
      return [
        {
          speaker: 'okonkwo',
          speakerName: 'Chief Okonkwo',
          text: 'Chief Okonkwo steps inside himself, studying Auntie Joke’s framed licence. “Your Auntie was the most stubborn honest woman in Surulere.”',
        },
        {
          speaker: 'okonkwo',
          speakerName: 'Chief Okonkwo',
          text: ctx.collectorPaid > 0
            ? '“You respected my ledger when Chidi came on Day 10 — I remember that. Still, three trading days remain, Christiana.”'
            : '“You stalled my boy Chidi under the awning, and yet your shutter is still up. Three trading days remain, Christiana.”',
        },
        {
          speaker: 'chris',
          speakerName: 'Chris',
          text: ctx.agencyRaidCompleted
            ? '“Your Bay 4 warehouse is under NAFDAC padlock, Chief. Watch me finish clearing every legitimate naira on this street in three shifts.”'
            : '“Watch these last three shifts, Chief Okonkwo. Auntie Joke’s green cross doesn’t go down without a fight.”',
        },
      ];

    case 'boarding_pass':
      return [
        {
          speaker: 'sade',
          speakerName: 'Sade',
          text: 'Sade wipes the glass counter spotless and sets the brass shutter keys right beside your Heathrow boarding pass.',
        },
        {
          speaker: 'chris',
          speakerName: 'Chris',
          text: ctx.sadePromise === 1
            ? '“Twenty-nine shifts, Auntie Sade. I promised you on Day 2 we’d fight for this shop — tomorrow we see where Bode Thomas carried us.”'
            : '“Twenty-nine shifts, Auntie Sade. Whatever happens when the shutter comes down tomorrow night, I’m glad we stood behind this glass together.”',
        },
        {
          speaker: 'sade',
          speakerName: 'Sade',
          text: '“One last shift tomorrow, Pharmacist Tola. Finish clean — how do we open Day 30?”',
        },
      ];

    default:
      return beat.body.map((text) => ({
        speaker: beat.speaker,
        speakerName: beat.speakerName,
        text,
      }));
  }
}
