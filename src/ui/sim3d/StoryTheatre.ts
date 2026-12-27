import { SPEAKER_ROLE, StoryBeat, StorySpeaker } from '../../sim/story';
import { DialogueTurn } from './StoryScripts';

export const PORTRAIT_PATHS: Record<StorySpeaker, string> = {
  chris: './art/portraits/chris.jpg',
  sade: './art/portraits/sade.jpg',
  chidi: './art/portraits/chidi.jpg',
  bankole: './art/portraits/bankole.svg',
  dele: './art/portraits/dele.jpg',
  danjuma: './art/portraits/danjuma.svg',
  okonkwo: './art/portraits/okonkwo.svg',
  narrator: './art/portraits/chris.jpg',
};

export interface StoryVisitorSpec {
  speaker: StorySpeaker;
  label: string;
  gx: number;
  gy: number;
  spriteKind: 'man' | 'man2' | 'woman';
  accentColor: string;
}

/**
 * Places story cast members physically on the pharmacy diorama during their scenes
 * so conversations happen on the actual Bode Thomas floor instead of abstract popups.
 */
export function visitorPlacementFor(speaker: StorySpeaker): StoryVisitorSpec | null {
  switch (speaker) {
    case 'chidi':
      return {
        speaker: 'chidi',
        label: 'CHIDI · COLLECTOR',
        gx: 0.90,
        gy: 0.50,
        spriteKind: 'man2',
        accentColor: '#ef4444',
      };
    case 'bankole':
      return {
        speaker: 'bankole',
        label: 'MRS. BANKOLE · GREENCROSS',
        gx: 0.60,
        gy: 0.36,
        spriteKind: 'woman',
        accentColor: '#10b981',
      };
    case 'dele':
      return {
        speaker: 'dele',
        label: 'DELE · IDUMOTA VAN',
        gx: 0.23,
        gy: 0.62,
        spriteKind: 'man2',
        accentColor: '#f59e0b',
      };
    case 'danjuma':
      return {
        speaker: 'danjuma',
        label: 'INSPECTOR DANJUMA · NAFDAC',
        gx: 0.60,
        gy: 0.38,
        spriteKind: 'man',
        accentColor: '#38bdf8',
      };
    case 'okonkwo':
      return {
        speaker: 'okonkwo',
        label: 'CHIEF OKONKWO',
        gx: 0.64,
        gy: 0.42,
        spriteKind: 'man',
        accentColor: '#f97316',
      };
    default:
      return null;
  }
}

/** Day 1 Cold Open played live on the shop floor before lifting Auntie Joke's iron shutter. */
export const DAY1_OPENING_BEAT: StoryBeat = {
  id: 'day1_opening',
  act: 1,
  day: 1,
  speaker: 'sade',
  speakerName: 'Sade',
  kicker: 'Act I · Day 1 · Before the shutter lifts',
  title: 'Auntie Joke’s brass keys — and your Heathrow ticket',
  body: [
    'Sade sets a heavy ring of brass shutter keys on the teak counter beside a brown promissory note stamped ₦4,200,000 — Chief Okonkwo.',
    '“Your Auntie paid your pharmacy school fees from this counter, Christiana. She left you the licence, the street’s goodwill, and thirty days before your London NHS visa expires.”',
    'She glances toward the iron gate where morning commuters are already gathering. “Ready to lift the shutter and take your first shift on Bode Thomas?”',
  ],
  choices: [
    {
      id: 'pledge_legacy',
      label: '“We honour Auntie Joke — lift the shutter.”',
      hint: '+2 Trust · Start Morning Prep on Day 1',
    },
    {
      id: 'focused_30days',
      label: '“Thirty days to clear the ledger. Let’s work.”',
      hint: '+₦10,000 opening till float · Start Morning Prep',
    },
  ],
};

export interface AuditCheckItem {
  label: string;
  pass: boolean;
  detail: string;
}

export interface LiveInspectionVerdict {
  day: number;
  passed: boolean;
  defectType: string;
  fine: number;
  trustDelta: number;
  violationsCount: number;
  sealed: boolean;
  headline: string;
  danjumaQuote: string;
  checks: AuditCheckItem[];
}

/**
 * Pure deterministic evaluator for Inspector Danjuma's live Day 15 & Day 25
 * Pharmacy Board floor audits.
 */
export function evaluateBoardAudit(opts: {
  day: number;
  fridgeTemp: number;
  unprescribedRxSold: number;
  counterfeitAccepted: number;
  existingViolations: number;
}): LiveInspectionVerdict {
  const fridgeOk = opts.fridgeTemp <= 8.0;
  const rxOk = opts.unprescribedRxSold === 0;
  const supplyOk = opts.counterfeitAccepted === 0;

  const checks: AuditCheckItem[] = [
    {
      label: 'Cold-Chain Thermometer (2–8°C)',
      pass: fridgeOk,
      detail: fridgeOk
        ? `Measured ${opts.fridgeTemp.toFixed(1)}°C — compliant`
        : `Measured ${opts.fridgeTemp.toFixed(1)}°C — thermal excursion!`,
    },
    {
      label: 'Prescription & Poison Register',
      pass: rxOk,
      detail: rxOk
        ? 'Zero unprescribed Rx sales logged'
        : `${opts.unprescribedRxSold} unprescribed Rx sale(s) flagged`,
    },
    {
      label: 'NAFDAC MAS Supply Integrity',
      pass: supplyOk,
      detail: supplyOk
        ? 'All sampled batches verified original'
        : `${opts.counterfeitAccepted} unverified cut-price batch(es) traced to shelf`,
    },
  ];

  const failures = checks.filter((c) => !c.pass);
  if (failures.length === 0) {
    return {
      day: opts.day,
      passed: true,
      defectType: 'clean_pass',
      fine: 0,
      trustDelta: 6,
      violationsCount: 0,
      sealed: false,
      headline: 'CLEAN BOARD CLEARANCE',
      danjumaQuote:
        '“Your Auntie taught you well, Pharmacist Tola. Clean register, honest stock, steady cold-chain. Bode Thomas needs counters like yours.”',
      checks,
    };
  }

  const fine = (!supplyOk ? 120_000 : 0) + (!rxOk ? 65_000 : 0) + (!fridgeOk ? 40_000 : 0);
  const nextViolations = opts.existingViolations + 1;
  const sealed = nextViolations >= 2;
  const defectType = !supplyOk ? 'counterfeit_stock' : !rxOk ? 'unprescribed_rx' : 'cold_chain_breach';

  return {
    day: opts.day,
    passed: false,
    defectType,
    fine,
    trustDelta: sealed ? -15 : -7,
    violationsCount: 1,
    sealed,
    headline: sealed ? 'SECOND STRIKE — PREMISES SEALED' : 'COMPLIANCE CITATION ISSUED (STRIKE 1/2)',
    danjumaQuote: sealed
      ? '“Two Board citations in one season leaves me no choice, Christiana. I am placing the red seal on this shutter today.”'
      : '“This is your first formal Board strike, Pharmacist. Pay the fine, clean up your register, and do not fail me on the next audit.”',
    checks,
  };
}

/**
 * Mounts the bottom-docked visual-novel Story Theatre over the live diorama.
 * Supports two-way alternating Chris <-> Cast turns with live portrait switching!
 */
export function mountStoryTheatre(
  host: HTMLElement,
  beat: StoryBeat,
  onChoose: (choiceId: string) => void,
  turns?: DialogueTurn[]
): () => void {
  let lineIdx = 0;
  const choices = beat.choices?.length ? beat.choices : [{ id: 'ack', label: 'Continue' }];
  const script: DialogueTurn[] =
    turns && turns.length > 0
      ? turns
      : beat.body.map((text) => ({ speaker: beat.speaker, speakerName: beat.speakerName, text }));

  const render = () => {
    const turn = script[Math.min(lineIdx, script.length - 1)];
    const atEnd = lineIdx >= script.length - 1;
    const portraitSrc = PORTRAIT_PATHS[turn.speaker] ?? PORTRAIT_PATHS.chris;
    const isChrisTurn = turn.speaker === 'chris';
    const progressDots = script
      .map((_, i) => `<span class="st-dot ${i <= lineIdx ? 'st-dot--on' : ''}"></span>`)
      .join('');

    host.innerHTML = `
      <div class="story-theatre">
        <div class="st-card ${isChrisTurn ? 'st-card--chris' : ''}">
          <div class="st-portrait-col">
            <div class="st-portrait-frame">
              <img src="${portraitSrc}" alt="${turn.speakerName}" onerror="this.style.display='none'" />
              <div class="st-portrait-fallback">${turn.speakerName.slice(0, 2).toUpperCase()}</div>
            </div>
            <div class="st-speaker-pill ${isChrisTurn ? 'st-speaker-pill--chris' : ''}">${turn.speakerName}</div>
          </div>

          <div class="st-body-col">
            <div class="st-meta-row">
              <span class="sim-modal-kicker">${beat.kicker} · ${SPEAKER_ROLE[turn.speaker]}</span>
              <div class="st-dots">${progressDots}</div>
            </div>
            <h2 class="st-title">${beat.title}</h2>
            <p class="st-line">${turn.text}</p>

            ${
              atEnd
                ? `<div class="st-choices">
                    ${choices
                      .map(
                        (c, i) => `
                      <button type="button" class="sim-choice st-choice-btn" data-st-choice="${c.id}">
                        <span class="triage-key">${i + 1}</span>
                        <div>
                          <b>${c.label}</b>
                          ${c.hint ? `<span>${c.hint}</span>` : ''}
                        </div>
                      </button>`
                      )
                      .join('')}
                  </div>`
                : `<div class="st-next-row">
                    <button type="button" class="bc-btn bc-btn--accent" id="st-next">Continue<span class="kb-hint"> (Space)</span> →</button>
                    <button type="button" class="bc-btn" id="st-skip">Skip to Decision</button>
                  </div>`
            }
          </div>
        </div>
      </div>
    `;

    host.querySelector('#st-next')?.addEventListener('click', () => {
      lineIdx = Math.min(script.length - 1, lineIdx + 1);
      render();
    });
    host.querySelector('#st-skip')?.addEventListener('click', () => {
      lineIdx = script.length - 1;
      render();
    });
    host.querySelectorAll<HTMLElement>('[data-st-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        cleanup();
        onChoose(btn.dataset.stChoice!);
      });
    });
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.code === 'Space' || e.code === 'Enter') {
      if (lineIdx < script.length - 1) {
        e.preventDefault();
        lineIdx += 1;
        render();
      }
    } else if (lineIdx >= script.length - 1) {
      if (e.code === 'Digit1' && choices[0]) {
        e.preventDefault();
        cleanup();
        onChoose(choices[0].id);
      } else if (e.code === 'Digit2' && choices[1]) {
        e.preventDefault();
        cleanup();
        onChoose(choices[1].id);
      }
    }
  };

  const cleanup = () => {
    window.removeEventListener('keydown', onKey);
  };

  window.addEventListener('keydown', onKey);
  render();
  return cleanup;
}
