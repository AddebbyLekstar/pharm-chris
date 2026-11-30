import {
  EMPLOYEES,
  EmployeeRole,
  DayReport,
  LICENSE_TIERS,
  PRICE_STANCE,
  PriceStance,
  RUN_CONFIG,
  StoreRun,
  TRADING_HOURS,
  TradingHours,
  TradingHoursQuote,
  UPGRADES,
  UpgradeId,
} from '../../sim/progression';
import { SPEAKER_ROLE, StoryBeat } from '../../sim/story';
import { Onboarding, ONBOARDING_DONE, nextObjective } from '../../sim/onboarding';
import { EndgameReport } from '../../sim/types';
import { OfflineResult, formatDuration } from '../../sim/save';
import { FunnelReport, Telemetry, downloadFunnel } from '../../sim/telemetry';
import { nairaPlainText, nairaToSvgMarkup, setNairaHtml, setNairaText } from './kit/naira';

export interface HudContext {
  stackCount: number;
  stackCapacity: number;
  queueLength: number;
  cashOnFloor: number;
  shelfStock: number;
  playerSpeedLevel: number;
  /** Wet days: the HUD draws the rain because the sim only knows the calendar. */
  rainy?: boolean;
}

export interface HudCallbacks {
  onPurchase: (kind: 'license' | 'upgrade' | 'staff' | 'expansion' | 'debt') => void;
  onSave: () => void;
  onNewGame: () => void;
  onEnding: (decision: 'stay' | 'leave') => void;
  onSkipTutorial?: () => void;
  /** True while the drawer or a modal covers the room: the director pauses. */
  onOverlay?: (open: boolean) => void;
}

interface HudOptions {
  root: HTMLElement;
  run: StoreRun;
  telemetry: Telemetry;
  onboarding: Onboarding;
  callbacks: HudCallbacks;
  debug: boolean;
}

const money = (n: number) => `₦${Math.round(n).toLocaleString('en-NG')}`;

/** Nigerian shorthand for the HUD chips: ₦4.2M, ₦950k. Full numbers stay in the drawer. */
const compact = (n: number): string => {
  const abs = Math.abs(n);
  if (abs >= 1e9) return `₦${(n / 1e9).toFixed(abs >= 1e10 ? 0 : 1)}b`;
  if (abs >= 1e6) return `₦${(n / 1e6).toFixed(abs >= 1e7 ? 0 : 1)}m`;
  if (abs >= 1e5) return `₦${Math.round(n / 1e3)}k`;
  return `₦${Math.round(n).toLocaleString('en-NG')}`;
};

/**
 * Static HUD chrome, exported so the naira render-boundary test runs against
 * the exact markup the game ships. Currency starts at ₦0 here and is converted
 * by the caller, like every other DOM sink in this file.
 */
export const hudShellHtml = (): string => `
      <div class="hud-top">
        <div class="topbar">
          <div class="row">
            <div class="chip chip--cash"><div class="k">Cash</div><div class="v" id="hud-cash">₦0</div></div>
            <div class="chip chip--day"><div class="k">Day</div><div class="v" id="hud-day">1 / 90</div></div>
            <div class="chip chip--stack"><div class="k">Stack</div><div class="v" id="hud-stack">0 / 5</div></div>
          </div>
          <div class="row">
            <div class="chip chip--trust"><div class="k">Trust</div><div class="v" id="hud-trust">50</div></div>
            <div class="chip chip--staff"><div class="k">Staff</div><div class="v" id="hud-staff">0</div></div>
            <div class="chip chip--debt"><div class="k">Debt</div><div class="v" id="hud-debt">₦0</div></div>
          </div>
        </div>
        <div id="pharm-objective"><span>WALK TO THE DOCK</span></div>
        <div id="pharm-toasts"></div>
      </div>
      <div id="pharm-hour" aria-hidden="true"></div>
      <div id="pharm-weather" aria-hidden="true"></div>
      <div id="pharm-shutter" aria-hidden="true"></div>
      <div class="hud-bottom">
        <div class="hint"><span id="hud-hint">WASD / drag to move — hold still on a zone to act</span></div>
        <div id="pharm-hours" role="group" aria-label="Trading hours"></div>
        <div id="pharm-stance" role="group" aria-label="Counter pricing">
          <span class="lab">PRICE</span>
          <button type="button" data-stance="under">−12%</button>
          <button type="button" data-stance="fair" class="on">LIST</button>
          <button type="button" data-stance="premium">+18%</button>
          <em id="pharm-stance-note">list price</em>
        </div>
        <div id="pharm-rush" aria-live="polite"><b>EVENING RUSH</b><span id="pharm-rush-sub">the street is coming</span></div>
        <button id="pharm-invest-btn">INVEST<span class="badge" id="hud-invest-hint">licences · staff · upgrades</span></button>
      </div>
      <div id="pharm-drawer">
        <header><h3>Store Investment</h3><button class="buy ghost hud-icon-btn" id="pharm-drawer-close" aria-label="Close investment drawer">×</button></header>
        <div class="body" id="pharm-drawer-body"></div>
      </div>
      <div id="pharm-debug"></div>
    `;

/**
 * The clock as the shop speaks it: 7–7, 9–9, 10–11. Noon and midnight read as 12.
 */
const clock12 = (hour: number): string => String(hour % 12 === 0 ? 12 : hour % 12);

/**
 * One trading-hours option. The bold word comes from the sim's label and the
 * small line carries the number that moves for that option — derived from the
 * spec, so a rebalance in progression.ts changes the button too.
 */
const hoursButtonHtml = (q: TradingHoursQuote, active: TradingHours): string => {
  const spec = TRADING_HOURS[q.id];
  const on = q.id === active;
  const wagePct = Math.round((1 - spec.wageMultiplier) * 100);
  const bits = [`${clock12(q.opensAt)}–${clock12(q.closesAt)}`];
  if (wagePct > 0) bits.push(`−${wagePct}% wages`);
  if (wagePct < 0) bits.push(`+${-wagePct}% overtime`);
  if (q.eveningRevenuePct > 0) bits.push(`+${q.eveningRevenuePct}% evenings`);
  return `<button type="button" class="hours-btn${on ? ' on' : ''}" data-hours="${q.id}" aria-pressed="${on}" title="${q.blurb}"><b>${q.label.split('·')[0].trim()}</b><span>${bits.join(' · ')}</span></button>`;
};

/**
 * The confirmation line: the actual numbers for the chosen mode, straight from
 * `tradingHoursQuote`. Nothing here is a copy of the balance — the wage figure
 * is today's payroll including staff, and the unstaffed warning only exists
 * because the quote says the shop has no staff.
 */
export const tradingHoursNoteText = (r: StoreRun): string => {
  const q = r.tradingHoursQuote;
  const naira = (n: number) => `₦${Math.round(n).toLocaleString('en-NG')}`;
  const parts = [
    `${q.opensAt}–${q.closesAt}`,
    `${q.customersPerHourPct}% walk-ins/hr`,
    `${q.rushSeconds}s rush`,
    `wages ${naira(q.wageCost)}`,
  ];
  if (q.wagePremium !== 0) parts.push(`(${q.wagePremium > 0 ? '+' : '−'}${naira(Math.abs(q.wagePremium))})`);
  if (q.patiencePct !== 100) parts.push(`patience ${q.patiencePct}%`);
  if (q.nextMorningPatiencePct !== 100) parts.push(`tomorrow ${q.nextMorningPatiencePct}%`);
  if (q.trustDelta < 0) parts.push(`UNSTAFFED: −${Math.abs(q.trustDelta)} trust at close`);
  return parts.join(' · ');
};

/**
 * The whole control, exported so the render test runs against the markup the
 * game ships. The shell ships an empty `#pharm-hours`; the first paint fills it
 * from the sim, so no wage or trust number is ever authored in HTML.
 */
export const tradingHoursPanelHtml = (r: StoreRun): string => {
  const buttons = r.tradingHoursQuotes.map((q) => hoursButtonHtml(q, r.tradingHours)).join('');
  return `<span class="lab">HOURS</span>${buttons}<em id="pharm-hours-note" aria-live="polite">${tradingHoursNoteText(r)}</em>`;
};

/**
 * Drawer markup, exported so the naira render-boundary test covers the real
 * buy buttons and wages, not a copy. Currency stays authored as ₦ here.
 */
export const drawerHtml = (r: StoreRun): string => {
  const nextTier = r.nextLicenseTier();
  const nextExpansion = r.nextExpansion();
  const upgradeRows = (Object.keys(UPGRADES) as UpgradeId[])
    .map((id) => {
      const spec = UPGRADES[id];
      const level = r.state.upgrades[id];
      const cost = r.upgradeCost(id);
      const maxed = !Number.isFinite(cost);
      return `<div class="item">
          <div><div class="t">${spec.name} <span class="s">Lv ${level}/${spec.maxLevel}</span></div><div class="s">${spec.description}</div></div>
          <button class="buy" data-buy="upgrade:${id}" ${maxed || r.cash < cost ? 'disabled' : ''}>${maxed ? 'MAX' : money(cost)}</button>
        </div>`;
    })
    .join('');

  const staffRows = (Object.keys(EMPLOYEES) as EmployeeRole[])
    .map((role) => {
      const spec = EMPLOYEES[role];
      const state = r.state.employees[role];
      const maxed = state.count >= spec.maxCount;
      return `<div class="item">
          <div><div class="t">${spec.name} <span class="s">${state.count}/${spec.maxCount}</span></div>
          <div class="s">${money(spec.dailyWage)}/day · morale ${Math.round(state.morale)}%</div></div>
          <button class="buy" data-buy="staff:${role}" ${maxed || r.cash < spec.hireCost ? 'disabled' : ''}>${maxed ? 'MAX' : `HIRE ${money(spec.hireCost)}`}</button>
        </div>`;
    })
    .join('');

  const ownedLicences = LICENSE_TIERS.filter((t) => r.state.licenses.includes(t.tier))
    .map((t) => `<span class="owned-licence">${t.name}</span>`)
    .join(' · ');

  return `
      <div class="card">
        <h4>Licence desk</h4>
        ${
          nextTier
            ? `<div class="item"><div><div class="t">${nextTier.name}</div><div class="s">${nextTier.description}</div></div>
               <button class="buy" data-buy="license" ${r.cash < nextTier.cost ? 'disabled' : ''}>${money(nextTier.cost)}</button></div>`
            : `<div class="s">Every licence is open. The whole street is yours.</div>`
        }
        <div class="s" style="margin-top:6px">Owned: ${ownedLicences || 'none'}</div>
      </div>

      <div class="card">
        <h4>Upgrades</h4>
        ${upgradeRows}
      </div>

      <div class="card">
        <h4>Staff — ${money(r.dailyWages())}/day wages</h4>
        ${staffRows}
      </div>

      <div class="card">
        <h4>Floor space</h4>
        ${
          nextExpansion
            ? `<div class="item"><div><div class="t">${nextExpansion.name}</div><div class="s">${nextExpansion.description}</div></div>
               <button class="buy" data-buy="expansion" ${r.cash < nextExpansion.cost ? 'disabled' : ''}>${money(nextExpansion.cost)}</button></div>`
            : `<div class="s">Fully expanded: 90-day flagship store.</div>`
        }
      </div>

      <div class="card">
        <h4>Chief Okonkwo — ${money(r.debt)} outstanding</h4>
        <div class="s" style="margin-bottom:6px">Share of daily profit sent to the debt: <b id="debt-share-label">${Math.round(r.debtServiceShare * 100)}%</b></div>
        <input type="range" id="debt-share" min="0" max="100" step="10" value="${Math.round(r.debtServiceShare * 100)}" />
        <div class="item" style="margin-top:6px">
          <div class="s">Cash on hand ${money(r.cash)}</div>
          <button class="buy" data-buy="debt" ${r.cash <= 0 || r.debt <= 0 ? 'disabled' : ''}>PAY ${money(Math.min(r.cash, r.debt))}</button>
        </div>
      </div>

      <div class="card">
        <h4>System</h4>
        <div class="item"><div class="s">Autosaves every day and on every purchase.</div><button class="buy ghost" id="hud-save">SAVE</button></div>
        <div class="item"><div class="s">Local funnel export (no PII leaves this device).</div><button class="buy ghost" id="hud-export">EXPORT</button></div>
        <div class="item"><div class="s">Wipe the save and start a new 90-day season.</div><button class="buy ghost" id="hud-new">NEW RUN</button></div>
      </div>
    `;
};

export const hudCss = (): string => `
      /* ------------------------------------------------------------------
         Warm paper & ink HUD.

         The room is painted in sun-faded cloth tones; the HUD is the paper
         the shop runs on: cream stock, a 1px ink rule, a warm shadow and a
         whisper of grain (gradient dots, no images). Terracotta is the one
         primary action, olive reads as money coming in, brick as money owed.
         ------------------------------------------------------------------ */
      #pharm-hud, #pharm-modal-host {
        --pharm-ink: #2b2119;
        --pharm-ink-soft: #513f30;
        --pharm-ink-faint: rgba(43, 33, 25, 0.22);
        --pharm-paper: #f5e9d3;
        --pharm-paper-hi: #fbf3e2;
        --pharm-paper-lo: #e6d5b6;
        --pharm-sign: #f2e2c1;
        --pharm-terracotta: #a84a24;
        --pharm-terracotta-deep: #853818;
        --pharm-olive: #55643a;
        --pharm-brick: #9a3b2a;
        --pharm-ochre: #8a6220;
        --pharm-ochre-ink: #6d4c17;
        --pharm-denim: #4f6577;
        --pharm-cream: #fdf6e9;
        --pharm-display: 'Silkscreen', 'Press Start 2P', monospace;
        --pharm-body: 'Space Grotesk', system-ui, -apple-system, sans-serif;
        /* Paper tooth: two dot grids, 3px and 5px, at a chroma too low to read
           as pattern on a phone but enough to kill the flat plastic fill. */
        --pharm-grain: radial-gradient(rgba(90, 60, 30, 0.07) 0.5px, transparent 0.7px),
          radial-gradient(rgba(90, 60, 30, 0.05) 0.5px, transparent 0.7px);
        --pharm-shadow: 0 1px 0 rgba(43, 33, 25, 0.3), 0 5px 14px rgba(40, 25, 12, 0.28);
      }
      #pharm-hud {
        /* One place the notch and the home indicator are read. Suites can
           override these four vars to simulate an iPhone inset. */
        --safe-top: env(safe-area-inset-top, 0px);
        --safe-right: env(safe-area-inset-right, 0px);
        --safe-bottom: env(safe-area-inset-bottom, 0px);
        --safe-left: env(safe-area-inset-left, 0px);
        --hud-gutter: 10px;
        position: absolute; inset: 0; pointer-events: none; z-index: 10;
        font-family: var(--pharm-body);
        font-variant-numeric: tabular-nums;
        font-feature-settings: 'tnum' 1;
        color: var(--pharm-ink);
        -webkit-font-smoothing: antialiased;
      }

      /* ---- top cluster: one ledger band, the sign, then toasts ---- */
      #pharm-hud .hud-top {
        position: absolute; top: calc(var(--hud-gutter) + var(--safe-top)); left: calc(var(--hud-gutter) + var(--safe-left)); right: calc(var(--hud-gutter) + var(--safe-right)); z-index: 12;
        display: flex; flex-direction: column; align-items: stretch; gap: 10px;
        pointer-events: none;
      }
      #pharm-hud .topbar {
        align-self: center; width: max-content; max-width: 100%;
        display: flex; justify-content: space-between; gap: 8px;
        background-color: var(--pharm-paper);
        background-image: var(--pharm-grain);
        background-size: 3px 3px, 5px 5px;
        border: 1px solid var(--pharm-ink);
        border-radius: 2px;
        padding: 2px 4px;
        box-shadow: var(--pharm-shadow);
        pointer-events: auto;
      }
      #pharm-hud .row { display: flex; align-items: stretch; min-width: 0; }
      #pharm-hud .topbar .row + .row {
        border-left: 1px solid var(--pharm-ink-faint);
        padding-left: 6px; margin-left: 6px;
      }
      #pharm-hud .chip {
        display: flex; flex-direction: column; justify-content: center;
        min-width: 0; padding: 5px 14px;
      }
      #pharm-hud .chip + .chip { border-left: 1px solid var(--pharm-ink-faint); }
      #pharm-hud .chip .k {
        font-size: 0.56rem; line-height: 1; margin-bottom: 3px;
        letter-spacing: 0.16em; text-transform: uppercase;
        color: var(--pharm-ink-soft); font-weight: 700;
        white-space: nowrap;
      }
      #pharm-hud .chip .v {
        font-size: 0.98rem; line-height: 1.1; font-weight: 700;
        letter-spacing: -0.01em; color: var(--pharm-ink);
        white-space: nowrap; display: flex; align-items: baseline; gap: 1px;
      }
      #pharm-hud .chip--cash .v { color: var(--pharm-olive); }
      #pharm-hud .chip--stack .v { color: var(--pharm-ochre-ink); }
      #pharm-hud .chip--staff .v { color: var(--pharm-denim); }
      #pharm-hud .chip--debt .v, #pharm-hud .chip--debt .k { color: var(--pharm-brick); }

      /* ---- objective: a painted plank, not a notification ---- */
      #pharm-objective {
        position: relative; align-self: center; max-width: 100%;
        display: flex; align-items: center; justify-content: center;
        background-color: var(--pharm-sign);
        background-image: var(--pharm-grain),
          repeating-linear-gradient(91deg, rgba(120, 78, 40, 0.11) 0 1px, transparent 1px 9px),
          repeating-linear-gradient(89deg, rgba(120, 78, 40, 0.06) 0 1px, transparent 1px 4px),
          linear-gradient(180deg, #f7e8c6 0%, #efdcb7 58%, #e3c99d 100%);
        background-size: 3px 3px, 5px 5px, auto, auto, 100% 100%;
        border: 1px solid var(--pharm-ink);
        border-radius: 2px 4px 3px 5px;
        padding: 8px 22px;
        color: var(--pharm-ink);
        font-family: var(--pharm-display);
        font-size: 0.68rem; line-height: 1.35;
        letter-spacing: 0.01em; text-transform: uppercase;
        white-space: nowrap;
        box-shadow: inset 0 0 0 3px var(--pharm-sign), inset 0 0 0 4px rgba(168, 74, 36, 0.32),
          inset 0 1px 0 rgba(255, 255, 255, 0.5), 0 2px 0 rgba(43, 33, 25, 0.34), 0 7px 16px rgba(40, 25, 12, 0.32);
        pointer-events: none; z-index: 1;
      }
      /* Two nail heads: the cheapest tell that this is a board, not a pill. */
      #pharm-objective::before, #pharm-objective::after {
        content: ''; position: absolute; top: 7px; width: 4px; height: 4px;
        border-radius: 50%;
        background: radial-gradient(circle at 35% 30%, #7b6a57, #2b2119 72%);
        box-shadow: 0 0 0 0.5px rgba(43, 33, 25, 0.55);
      }
      #pharm-objective::before { left: 8px; }
      #pharm-objective::after { right: 8px; }
      #pharm-objective span { overflow: hidden; text-overflow: ellipsis; min-width: 0; }
      #pharm-objective .hud-skip {
        flex: none; pointer-events: auto; margin-left: 10px;
        min-height: 44px; min-width: 44px; padding: 4px 8px;
        background: transparent;
        border: 1px solid var(--pharm-ink); border-radius: 2px;
        color: var(--pharm-ink);
        font-family: var(--pharm-body); font-size: 0.52rem; font-weight: 700;
        letter-spacing: 0.12em; text-transform: uppercase; line-height: 1;
        cursor: pointer;
      }
      #pharm-objective .hud-skip:hover { background: rgba(43, 33, 25, 0.08); }

      /* ---- toasts: paper slips with an accent rule ---- */
      #pharm-toasts {
        align-self: center; max-width: 100%;
        display: flex; flex-direction: column; gap: 6px; align-items: center;
        z-index: 13; pointer-events: none;
      }
      #pharm-toasts .toast {
        max-width: 100%;
        background-color: var(--pharm-paper);
        background-image: var(--pharm-grain);
        background-size: 3px 3px, 5px 5px;
        border: 1px solid var(--pharm-ink);
        border-left: 4px solid var(--pharm-olive);
        border-radius: 2px;
        color: var(--pharm-ink);
        padding: 6px 12px;
        font-size: 0.78rem; font-weight: 600; letter-spacing: 0.005em;
        box-shadow: var(--pharm-shadow);
        animation: pharm-toast-in 0.18s ease-out;
      }
      @keyframes pharm-toast-in { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: none; } }

      /* ---- bottom rail ---------------------------------------------------
         One grid owns the whole bottom band: the hint above, the stance on
         the left and INVEST on the right. Before this, the three were placed
         with independent bottom offsets, so every font or safe-area change
         moved them into each other. In the grid they cannot overlap: rows and
         columns are solved, not guessed.
         ------------------------------------------------------------------ */
      #pharm-hud .hud-bottom {
        position: absolute; z-index: 14; pointer-events: none;
        left: calc(var(--hud-gutter) + var(--safe-left));
        right: calc(var(--hud-gutter) + var(--safe-right));
        bottom: calc(var(--hud-gutter) + var(--safe-bottom));
        display: grid; gap: 8px;
        grid-template-columns: minmax(0, 1fr) auto;
        grid-template-areas: 'hint hint' 'hours hours' 'stance invest';
        align-items: end;
      }
      #pharm-hud .hint {
        grid-area: hint; justify-self: stretch; box-sizing: border-box;
        background-color: var(--pharm-paper);
        background-image: var(--pharm-grain);
        background-size: 3px 3px, 5px 5px;
        border: 1px solid var(--pharm-ink); border-radius: 2px;
        padding: 5px 12px;
        color: var(--pharm-ink-soft);
        font-size: 0.72rem; line-height: 1.3; font-weight: 600; letter-spacing: 0.015em;
        text-align: center; max-width: 100%;
        box-shadow: var(--pharm-shadow);
      }
      #pharm-invest-btn {
        grid-area: invest; justify-self: end; align-self: end;
        min-height: 52px; min-width: 52px; padding: 0 18px;
        border: 1px solid var(--pharm-ink); border-radius: 3px;
        background: linear-gradient(180deg, #b5552c, var(--pharm-terracotta) 58%, var(--pharm-terracotta-deep));
        color: var(--pharm-cream);
        font-family: var(--pharm-body);
        font-weight: 700; font-size: 0.86rem; letter-spacing: 0.14em; text-transform: uppercase;
        text-shadow: 0 1px 0 rgba(43, 33, 25, 0.35);
        box-shadow: 0 2px 0 var(--pharm-ink), 0 8px 18px rgba(40, 25, 12, 0.4);
        cursor: pointer; pointer-events: auto;
      }
      #pharm-invest-btn:hover { background: linear-gradient(180deg, #bd5c31, #af4d26 58%, var(--pharm-terracotta-deep)); }
      #pharm-invest-btn:active { transform: translateY(2px); box-shadow: 0 0 0 var(--pharm-ink), 0 4px 10px rgba(40, 25, 12, 0.35); }
      #pharm-invest-btn:focus-visible { outline: 2px solid var(--pharm-ochre); outline-offset: 2px; }
      #pharm-invest-btn .badge {
        display: block; margin-top: 2px;
        font-size: 0.56rem; font-weight: 600; letter-spacing: 0.06em;
        text-transform: none; opacity: 0.85;
      }
      /* Phones: the hint stays a readable line and INVEST gives up its label
         width before the stance panel does — the price buttons are the game. */
      @media (max-width: 560px) {
        #pharm-hud .hint { font-size: 0.66rem; padding: 5px 10px; }
        #pharm-hud .hud-bottom { gap: 6px; }
        #pharm-invest-btn { padding: 0 12px; font-size: 0.78rem; }
        #pharm-invest-btn .badge { font-size: 0.54rem; max-width: 104px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        #pharm-debug { bottom: 210px; }
      }
      /* Short landscape: chip band and tutorial strip move to the left edge so
         the top-right shelf bay (which projects under the centre strip) stays
         visible, and the hint rides above the stance instead of across the
         bottom-centre where the cold-chain bay projects. The hours row cannot
         span the band here — its full-width row lands on the counter and the
         antibiotic bay — so it stacks in the right column above INVEST, where
         the floor is empty. */
      @media (orientation: landscape) and (max-height: 560px) {
        #pharm-hud .hud-top { align-items: flex-start; }
        #pharm-hud .topbar, #pharm-hud #pharm-objective, #pharm-hud #pharm-toasts { align-self: flex-start; }
        #pharm-hud .hud-bottom { grid-template-areas: 'hint hours' 'stance invest'; }
        #pharm-hud .hint { justify-self: start; width: max-content; text-align: left; }
        #pharm-hours { max-width: 160px; }
        #pharm-hours .lab { display: none; }
        #pharm-hours button b { font-size: 0.5rem; letter-spacing: 0.02em; }
        #pharm-hours button span { font-size: 0.44rem; }
        #pharm-hours em { font-size: 0.46rem; }
      }
      /* Narrow phones: six stats become a 3 x 2 ledger, equal cells, no ragged wrap. */
      @media (max-width: 430px) {
        #pharm-hud .topbar { width: 100%; flex-direction: column; gap: 0; padding: 3px 2px; }
        #pharm-hud .row { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }
        #pharm-hud .topbar .row + .row {
          border-left: none; border-top: 1px solid var(--pharm-ink-faint);
          margin: 0; padding: 0;
        }
        #pharm-hud .chip { padding: 5px 9px; }
        #pharm-hud .chip .v { font-size: 0.9rem; }
        #pharm-hud .chip .k { font-size: 0.52rem; letter-spacing: 0.13em; }
        #pharm-objective { font-size: 0.58rem; padding: 7px 12px; }
        #pharm-objective .hud-skip { font-size: 0.46rem; padding: 4px 5px; margin-left: 6px; }
      }

      /* ---- investment drawer: a paper ledger on cream stock ---- */
      #pharm-drawer {
        position: absolute; top: 0; right: 0; bottom: 0; width: min(360px, 92vw); max-width: 100%;
        background-color: var(--pharm-paper);
        background-image: var(--pharm-grain);
        background-size: 3px 3px, 5px 5px;
        border-left: 1px solid var(--pharm-ink);
        color: var(--pharm-ink);
        box-shadow: -10px 0 30px rgba(20, 12, 6, 0.45);
        z-index: 60; display: none; flex-direction: column; pointer-events: auto;
      }
      #pharm-drawer.open { display: flex; }
      #pharm-drawer header {
        flex: none;
        display: flex; justify-content: space-between; align-items: center;
        padding: calc(10px + var(--safe-top, 0px)) 12px 10px;
        border-bottom: 1px solid var(--pharm-ink);
        background: rgba(43, 33, 25, 0.05);
      }
      #pharm-drawer header h3 {
        margin: 0; font-family: var(--pharm-display);
        font-size: 0.78rem; letter-spacing: 0.04em; text-transform: uppercase;
        color: var(--pharm-ink);
      }
      /* The body is the scroller, not the drawer. A flex child defaults to
         min-height:auto, which is what let a long licence list push the last
         cards past the screen edge instead of scrolling. */
      #pharm-drawer .body {
        flex: 1 1 auto; min-height: 0;
        overflow-y: auto; overflow-x: hidden;
        -webkit-overflow-scrolling: touch;
        overscroll-behavior: contain; touch-action: pan-y;
        padding: 12px 12px calc(12px + var(--safe-bottom, 0px));
        display: flex; flex-direction: column; gap: 10px;
      }
      #pharm-drawer .card {
        background-color: var(--pharm-paper-hi);
        background-image: var(--pharm-grain);
        background-size: 3px 3px, 5px 5px;
        border: 1px solid var(--pharm-ink); border-radius: 2px;
        padding: 9px 11px; box-shadow: var(--pharm-shadow);
      }
      #pharm-drawer .card h4 {
        margin: 0 0 6px; padding-bottom: 4px;
        border-bottom: 1px dashed rgba(43, 33, 25, 0.3);
        font-size: 0.66rem; font-weight: 700;
        text-transform: uppercase; letter-spacing: 0.14em;
        color: var(--pharm-ink-soft);
      }
      #pharm-drawer .item {
        display: flex; justify-content: space-between; gap: 8px; align-items: center;
        padding: 6px 0; border-bottom: 1px dashed rgba(43, 33, 25, 0.16);
        min-width: 0;
      }
      #pharm-drawer .item:last-child { border-bottom: none; }
      #pharm-drawer .item > div:first-child { min-width: 0; overflow-wrap: anywhere; }
      #pharm-drawer .item .t { font-size: 0.8rem; font-weight: 700; color: var(--pharm-ink); letter-spacing: -0.005em; }
      #pharm-drawer .item .s { font-size: 0.68rem; color: var(--pharm-ink-soft); line-height: 1.35; }
      #pharm-drawer .item .s .owned-licence { color: var(--pharm-denim); font-weight: 600; }
      #pharm-drawer button.buy {
        flex: none; min-height: 44px; padding: 6px 10px; border-radius: 2px;
        border: 1px solid var(--pharm-ink);
        font-family: var(--pharm-body); font-weight: 700; font-size: 0.7rem;
        letter-spacing: 0.04em;
        background: var(--pharm-terracotta); color: var(--pharm-cream);
        box-shadow: 0 1px 0 var(--pharm-ink);
        cursor: pointer; white-space: nowrap;
      }
      #pharm-drawer button.buy:active { transform: translateY(1px); box-shadow: none; }
      #pharm-drawer button.buy[disabled] {
        background: var(--pharm-paper-lo); color: #8a7a68;
        border: 1px dashed rgba(43, 33, 25, 0.35); box-shadow: none; cursor: not-allowed;
      }
      #pharm-drawer button.ghost {
        background: transparent; color: var(--pharm-ink);
        border: 1px solid var(--pharm-ink); box-shadow: none;
      }
      #pharm-drawer button.ghost:hover { background: rgba(43, 33, 25, 0.07); }
      #pharm-drawer button.hud-icon-btn {
        min-height: 44px; min-width: 44px; padding: 0; font-size: 1rem; letter-spacing: 0;
      }
      #pharm-drawer input[type=range] { width: 100%; min-height: 44px; accent-color: var(--pharm-terracotta); }

      /* ---- modals ---- */
      #pharm-modal-host {
        position: fixed; inset: 0; z-index: 70; display: none;
        align-items: center; justify-content: center;
        background: rgba(26, 17, 10, 0.74); backdrop-filter: blur(5px);
        pointer-events: auto; padding: calc(16px + env(safe-area-inset-top, 0px)) calc(16px + env(safe-area-inset-right, 0px)) calc(16px + env(safe-area-inset-bottom, 0px)) calc(16px + env(safe-area-inset-left, 0px));
        font-family: var(--pharm-body); font-variant-numeric: tabular-nums;
      }
      #pharm-modal-host.open { display: flex; }
      #pharm-modal-host .modal {
        width: 100%; max-width: 440px;
        background-color: var(--pharm-paper);
        background-image: var(--pharm-grain);
        background-size: 3px 3px, 5px 5px;
        border: 1px solid var(--pharm-ink); border-radius: 3px;
        color: var(--pharm-ink); padding: 18px;
        box-shadow: 0 24px 60px rgba(20, 12, 6, 0.6), 0 2px 0 rgba(43, 33, 25, 0.35);
        max-height: 86vh; overflow-y: auto;
      }
      #pharm-modal-host .modal h2 {
        margin: 0 0 8px; padding-bottom: 6px;
        border-bottom: 1px solid rgba(43, 33, 25, 0.25);
        font-family: var(--pharm-display);
        font-size: 0.86rem; line-height: 1.4; letter-spacing: 0.02em;
        text-transform: uppercase; color: var(--pharm-ink);
      }
      #pharm-modal-host .modal p { font-size: 0.84rem; line-height: 1.5; color: #4a3b2c; margin: 0 0 12px; }
      #pharm-modal-host .modal .muted { color: var(--pharm-ink-soft); }
      #pharm-modal-host .modal .money-in { color: var(--pharm-olive); }
      #pharm-modal-host .modal .actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
      #pharm-modal-host .modal button {
        flex: 1; min-height: 46px; border-radius: 2px;
        border: 1px solid var(--pharm-ink);
        font-family: var(--pharm-body); font-weight: 700; font-size: 0.78rem;
        letter-spacing: 0.06em; text-transform: uppercase;
        cursor: pointer; background: var(--pharm-terracotta); color: var(--pharm-cream);
        box-shadow: 0 1px 0 var(--pharm-ink);
      }
      #pharm-modal-host .modal button:active { transform: translateY(1px); box-shadow: none; }
      #pharm-modal-host .modal button.secondary {
        background: transparent; color: var(--pharm-ink);
        border: 1px solid var(--pharm-ink); box-shadow: none; text-transform: none;
      }
      #pharm-modal-host .modal button[disabled] { opacity: 0.45; cursor: not-allowed; }
      #pharm-modal-host .inspection-list {
        background: var(--pharm-paper-hi);
        border: 1px solid var(--pharm-ink); border-radius: 2px;
        padding: 8px 10px;
      }
      #pharm-modal-host .inspection-list .item {
        display: flex; justify-content: space-between; gap: 8px; align-items: center;
        padding: 5px 0; border-bottom: 1px dashed rgba(43, 33, 25, 0.16);
      }
      #pharm-modal-host .inspection-list .item:last-child { border-bottom: none; }
      #pharm-modal-host .inspection-list .t { font-size: 0.78rem; font-weight: 700; }
      #pharm-modal-host .inspection-list .s { font-size: 0.66rem; color: var(--pharm-ink-soft); }
      #pharm-modal-host .insp-tag {
        display: inline-block; margin-right: 5px; padding: 1px 5px;
        border: 1px solid currentColor; border-radius: 1px;
        font-size: 0.5rem; font-weight: 700; letter-spacing: 0.12em;
        text-transform: uppercase; vertical-align: 1px;
      }
      #pharm-modal-host .insp-tag--pass { color: var(--pharm-olive); }
      #pharm-modal-host .insp-tag--warn { color: var(--pharm-ochre); }
      #pharm-modal-host .insp-tag--fail { color: var(--pharm-brick); }

      /* ---- dev overlay: inverted ink sheet, still warm ---- */
      #pharm-debug {
        position: absolute; left: 10px; bottom: 70px; z-index: 15;
        background: rgba(43, 33, 25, 0.94);
        border: 1px solid rgba(245, 233, 211, 0.28); border-radius: 2px;
        padding: 8px 10px; color: #d8c9a8;
        font-family: ui-monospace, Menlo, monospace;
        font-size: 0.62rem; line-height: 1.45;
        white-space: pre; display: none; pointer-events: auto;
        max-height: 52vh; overflow: auto;
      }
      #pharm-debug.open { display: block; }

      /* ---- day-close ledger: the screen that explains the game ---- */
      /* Counter pricing: three honest positions, and the reason for the current margin. */
      #pharm-stance {
        grid-area: stance; justify-self: start; align-self: end;
        z-index: 14; pointer-events: auto; display: flex; align-items: center; gap: 4px; flex-wrap: wrap;
        min-height: 52px; box-sizing: border-box;
        padding: 4px 7px 4px 8px; border: 1px solid var(--pharm-ink); border-radius: 3px;
        background: rgba(244, 234, 216, 0.94); box-shadow: 0 2px 0 rgba(43, 33, 25, 0.5);
        font-family: var(--pharm-body); color: var(--pharm-ink);
      }
      #pharm-stance .lab { font-size: 0.5rem; letter-spacing: 0.16em; opacity: 0.6; margin-right: 2px; }
      /* 44 x 44 is the touch floor, not a style choice: the three price buttons
         were 38 x 30 on a phone and missed taps decided the margin. */
      #pharm-stance button {
        min-height: 44px; min-width: 44px; padding: 0 8px;
        border: 1px solid rgba(43, 33, 25, 0.35); border-radius: 2px;
        background: transparent; color: var(--pharm-ink);
        font-family: inherit; font-weight: 700; font-size: 0.62rem; letter-spacing: 0.04em;
        font-variant-numeric: tabular-nums; cursor: pointer;
      }
      #pharm-stance button.on { background: var(--pharm-ink); color: var(--pharm-cream); border-color: var(--pharm-ink); }
      #pharm-stance em { font-style: normal; font-size: 0.52rem; line-height: 1.1; opacity: 0.68; max-width: 96px; }
      @media (max-width: 560px) {
        /* The stance blurb repeats the selected button, so it stays hidden — but a
           market move (a rival's price war) is not on any button, so that line shows. */
        #pharm-stance em { display: none; }
        #pharm-stance em.cond { display: block; flex-basis: 100%; max-width: none; font-size: 0.5rem; line-height: 1.2; }
        #pharm-stance button { padding: 0 6px; font-size: 0.58rem; }
      }

      /* Trading hours: one tap, and the numbers it moves. The three buttons are
         44 high so a thumb can hit one; the note underneath is the sim's own
         quote for the chosen mode. Both rows share one panel because the band
         is already tight: a second bordered card cost 14px of shop floor. */
      #pharm-hours {
        grid-area: hours; justify-self: stretch;
        z-index: 14; pointer-events: auto;
        display: flex; flex-wrap: wrap; align-items: stretch; gap: 3px 4px;
        box-sizing: border-box; min-height: 52px;
        padding: 3px 5px; border: 1px solid var(--pharm-ink); border-radius: 3px;
        background: rgba(244, 234, 216, 0.94); box-shadow: 0 2px 0 rgba(43, 33, 25, 0.5);
        font-family: var(--pharm-body); color: var(--pharm-ink);
      }
      #pharm-hours .lab { font-size: 0.5rem; letter-spacing: 0.16em; opacity: 0.6; align-self: center; }
      #pharm-hours button {
        flex: 1 1 0; min-width: 44px; min-height: 44px;
        display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px;
        padding: 2px 3px;
        border: 1px solid rgba(43, 33, 25, 0.35); border-radius: 2px;
        background: transparent; color: inherit;
        font-family: inherit; font-variant-numeric: tabular-nums; cursor: pointer;
        line-height: 1.08;
      }
      #pharm-hours button b { font-size: 0.6rem; font-weight: 800; letter-spacing: 0.05em; }
      #pharm-hours button span { font-size: 0.46rem; opacity: 0.7; }
      #pharm-hours button.on { background: var(--pharm-ink); color: var(--pharm-cream); border-color: var(--pharm-ink); }
      #pharm-hours button.on span { opacity: 0.84; }
      #pharm-hours button:focus-visible { outline: 2px solid var(--pharm-ochre); outline-offset: 1px; }
      #pharm-hours em {
        flex: 1 1 100%; font-style: normal; font-size: 0.54rem; line-height: 1.2;
        opacity: 0.92; font-weight: 600; font-variant-numeric: tabular-nums;
      }
      /* The unstaffed late night is the one line that must not read as detail. */
      #pharm-hours em.warn { color: #9a3b2a; opacity: 1; font-weight: 700; }
      @media (max-width: 560px) {
        #pharm-hours { padding: 3px 4px; }
        #pharm-hours button b { font-size: 0.55rem; }
      }

      /* Evening rush: one window a day, announced, +12% on every sale.
         Anchored to the rail it lives in, so it always clears the controls
         below it no matter how tall the stance panel gets. */
      #pharm-rush {
        position: absolute; left: 50%; bottom: calc(100% + 8px);
        transform: translate(-50%, 8px); z-index: 15;
        display: flex; flex-direction: column; align-items: center; gap: 1px;
        padding: 6px 16px; border: 1px solid var(--pharm-ink); border-radius: 2px;
        background: var(--pharm-ochre, #d8a13a); color: #2b2119;
        opacity: 0; pointer-events: none; transition: opacity 0.28s ease, transform 0.28s ease;
      }
      #pharm-rush.open { opacity: 1; transform: translate(-50%, 0); }
      #pharm-rush b { font-size: 0.72rem; letter-spacing: 0.2em; }
      #pharm-rush span { font-size: 0.56rem; letter-spacing: 0.04em; opacity: 0.8; }

      /* Story cards: a page from the ledger, not a dialogue box.
         Scoped to #pharm-modal-host so the base .modal button styling (the red
         primary button) cannot leak into a two-choice card. */
      #pharm-modal-host .modal.story { background: #f6efdf; padding: 16px 16px 14px; }
      #pharm-modal-host .modal.story .kicker {
        font-size: 0.56rem; letter-spacing: 0.2em; text-transform: uppercase;
        color: var(--pharm-ink-soft); margin-bottom: 7px;
      }
      #pharm-modal-host .modal.story .speaker { display: flex; align-items: baseline; gap: 8px; margin-bottom: 3px; }
      #pharm-modal-host .modal.story .speaker b {
        font-family: var(--pharm-display); font-size: 0.9rem; letter-spacing: 0.02em; text-transform: none;
      }
      #pharm-modal-host .modal.story .speaker span {
        font-size: 0.56rem; letter-spacing: 0.1em; text-transform: uppercase; color: var(--pharm-ink-soft);
      }
      #pharm-modal-host .modal.story h2 {
        margin: 3px 0 9px; padding-bottom: 7px; border-bottom: 1px solid rgba(43, 33, 25, 0.25);
        font-size: 0.96rem; line-height: 1.28; letter-spacing: 0.01em; text-transform: none;
      }
      #pharm-modal-host .modal.story p {
        font-size: 0.78rem; line-height: 1.46; margin: 0 0 8px; color: #3a2f22;
        font-family: var(--pharm-body);
      }
      #pharm-modal-host .modal.story .choices { display: flex; flex-direction: column; gap: 6px; margin-top: 10px; }
      #pharm-modal-host .modal.story .choices button {
        display: flex; flex-direction: column; align-items: flex-start; gap: 2px;
        width: 100%; flex: none; min-height: 44px; padding: 9px 11px; text-align: left;
        border: 1px solid var(--pharm-ink); border-radius: 2px;
        background: transparent; color: var(--pharm-ink); box-shadow: none;
        text-transform: none; letter-spacing: 0; font-family: var(--pharm-body); cursor: pointer;
      }
      #pharm-modal-host .modal.story .choices button:hover,
      #pharm-modal-host .modal.story .choices button:focus-visible { background: rgba(43, 33, 25, 0.07); }
      #pharm-modal-host .modal.story .choices button b { font-size: 0.76rem; letter-spacing: 0.01em; text-transform: none; }
      #pharm-modal-host .modal.story .choices button span {
        font-size: 0.6rem; letter-spacing: 0.07em; text-transform: uppercase; opacity: 0.72;
      }

      /* The hour, painted over the room: one multiply layer that warms and
         darkens as the quota fills, so dusk reads even on the unlit materials
         the lamps cannot reach. Opacity-only changes, so the compositor owns it. */
      #pharm-hour {
        position: absolute; inset: 0; z-index: 5; pointer-events: none;
        opacity: 0; mix-blend-mode: multiply; transition: opacity 1.6s ease;
        background: radial-gradient(115% 85% at 50% 40%,
          rgba(255, 176, 96, 0.10) 0%,
          rgba(96, 62, 30, 0.38) 46%,
          rgba(26, 17, 9, 0.72) 100%);
      }

      /* Rain on a wet trading day. The streaks live on one layer and fall with a
         transform, so the compositor moves them instead of the main thread
         repainting two full-screen gradients every frame. */
      #pharm-weather {
        position: absolute; inset: 0; z-index: 6; pointer-events: none;
        opacity: 0; transition: opacity 1.2s ease; overflow: hidden;
      }
      #pharm-weather::before {
        content: ''; position: absolute; left: -20px; right: -20px; top: -80px; bottom: -80px;
        background-image: repeating-linear-gradient(
          100deg,
          rgba(198, 220, 230, 0.22) 0 1px,
          transparent 1px 9px
        );
        transform: translate3d(0, 0, 0);
      }
      #pharm-weather.rain { opacity: 1; }
      #pharm-weather.rain::before { animation: pharmRain 0.75s linear infinite; will-change: transform; }
      @keyframes pharmRain {
        from { transform: translate3d(0, -72px, 0); }
        to { transform: translate3d(-16px, 0, 0); }
      }

      /* The day closes with the shutter coming down: the shop, then the ledger. */
      #pharm-shutter { position: absolute; inset: 0; z-index: 20; pointer-events: none; overflow: hidden; }
      #pharm-shutter::before {
        content: ''; position: absolute; left: 0; right: 0; top: 0; height: 100%;
        background: repeating-linear-gradient(180deg, #1b2420 0 14px, #26312b 14px 28px);
        box-shadow: inset 0 0 60px rgba(0, 0, 0, 0.55);
        transform: translateY(-101%);
      }
      #pharm-shutter.closing::before { animation: pharmShutter 1.15s cubic-bezier(0.7, 0, 0.3, 1) forwards; }
      @keyframes pharmShutter {
        0% { transform: translateY(-101%); }
        42% { transform: translateY(0); }
        58% { transform: translateY(0); }
        100% { transform: translateY(101%); }
      }

      #pharm-day-report {
        position: absolute; left: 50%; top: 50%;
        transform: translate(-50%, calc(-50% + 6px)) scale(0.98);
        width: min(330px, calc(100vw - 24px));
        /* Centred with a height cap: the ledger used to start at 26 % of the
           screen and grow downwards, so a big-number day ran off the bottom
           edge with no way to scroll to the last lines. */
        max-height: calc(100% - 24px - var(--safe-top) - var(--safe-bottom));
        overflow-y: auto; overflow-x: hidden;
        box-sizing: border-box;
        overscroll-behavior: contain; touch-action: pan-y;
        -webkit-overflow-scrolling: touch;
        background-color: var(--pharm-paper);
        background-image: var(--pharm-grain);
        background-size: 3px 3px, 5px 5px;
        border: 1px solid var(--pharm-ink); border-radius: 3px;
        box-shadow: 0 14px 34px rgba(30, 20, 10, 0.35);
        color: var(--pharm-ink);
        padding: 12px 14px;
        z-index: 18; pointer-events: none;
        opacity: 0; transition: opacity 0.18s ease, transform 0.18s ease;
      }
      #pharm-day-report.open { opacity: 1; pointer-events: auto; transform: translate(-50%, -50%) scale(1); }
      #pharm-day-report header {
        display: flex; justify-content: space-between; align-items: baseline; gap: 8px; flex-wrap: wrap;
        font-size: 0.86rem; font-weight: 800; letter-spacing: 0.02em; text-transform: uppercase;
        border-bottom: 1px solid var(--pharm-ink-faint); padding-bottom: 6px; margin-bottom: 6px;
      }
      #pharm-day-report header .muted { font-size: 0.62rem; font-weight: 600; color: var(--pharm-ink-soft); text-transform: none; letter-spacing: 0; }
      #pharm-day-report .line { display: flex; justify-content: space-between; gap: 10px; font-size: 0.7rem; padding: 2px 0; min-width: 0; }
      #pharm-day-report .line span { color: var(--pharm-ink-soft); min-width: 0; overflow-wrap: anywhere; }
      #pharm-day-report .line b { font-variant-numeric: tabular-nums; white-space: nowrap; }
      #pharm-day-report .line.total { border-top: 1px solid var(--pharm-ink-faint); margin-top: 4px; padding-top: 5px; font-size: 0.78rem; font-weight: 800; }
      #pharm-day-report .line.total span { color: var(--pharm-ink); font-weight: 700; }
      #pharm-day-report .in { color: #2f6b34; }
      #pharm-day-report .out { color: #9a3b2a; }
      #pharm-day-report .pace { margin-top: 8px; font-size: 0.6rem; line-height: 1.35; color: var(--pharm-ink-soft); border-top: 1px dashed var(--pharm-ink-faint); padding-top: 6px; }
      #pharm-day-report .dismiss { margin-top: 4px; font-size: 0.54rem; letter-spacing: 0.06em; text-transform: uppercase; color: var(--pharm-ink-soft); opacity: 0.7; text-align: right; }
`;

/**
 * The ledger that closes a day.
 *
 * Closing a day used to be a two-second floating number. In a game about margins
 * the reconciliation *is* the payoff, so every line is shown, plus the pace the
 * player now has to run to clear the debt before day 90.
 */
export const dayReportHtml = (r: DayReport): string => {
  const show = (n: number) => `${n < 0 ? '−' : ''}${money(Math.abs(n))}`;
  const remaining = Math.max(1, RUN_CONFIG.seasonLength - r.day + 1);
  const pace = Math.ceil(r.debtAfter / (remaining * RUN_CONFIG.debtServiceShare));
  const netClass = r.net >= 0 ? 'in' : 'out';
  return `
    <header><span>Day ${r.day} closed</span><span class="muted">${r.served} served</span></header>
    <div class="line"><span>Revenue</span><b class="in">${money(r.revenue)}</b></div>
    <div class="line"><span>Stock bought</span><b>${show(-r.cogs)}</b></div>
    <div class="line"><span>Wages</span><b>${show(-r.wages)}</b></div>
    <div class="line"><span>Overhead</span><b>${show(-r.overhead)}</b></div>
    <div class="line total"><span>Net profit</span><b class="${netClass}">${show(r.net)}</b></div>
    <div class="line"><span>Paid to Chief Okonkwo</span><b>${money(r.debtRepaid)}</b></div>
    <div class="line"><span>Cash in hand</span><b>${money(r.cashAfter)}</b></div>
    <div class="line"><span>Debt left</span><b>${money(r.debtAfter)}</b></div>
    <div class="pace">Pace to clear: <b>${money(pace)}</b> net every day for ${remaining} day${remaining === 1 ? '' : 's'} — ${Math.round(RUN_CONFIG.debtServiceShare * 100)}% of profit goes to the debt.</div>
    <div class="dismiss">tap to dismiss</div>
  `;
};

export class ArcadeStoreHud {
  public root: HTMLElement;
  public run: StoreRun;
  public telemetry: Telemetry;
  public onboarding: Onboarding;
  private cb: HudCallbacks;
  private debug: boolean;

  private bar!: HTMLElement;
  private cashEl!: HTMLElement;
  private dayEl!: HTMLElement;
  private debtEl!: HTMLElement;
  private trustEl!: HTMLElement;
  private staffEl!: HTMLElement;
  private stackEl!: HTMLElement;
  private objectiveEl!: HTMLElement;
  private toastWrap!: HTMLElement;
  private drawer!: HTMLElement;
  private drawerBody!: HTMLElement;
  private debugEl!: HTMLElement;
  private modalHost!: HTMLElement;
  private stanceEl!: HTMLElement;
  private stanceNote!: HTMLElement;
  private hoursEl!: HTMLElement;
  private hoursNote!: HTMLElement;
  private lastHoursNote = '';
  private rushEl!: HTMLElement;
  private rushTimer: number | null = null;
  private weatherEl!: HTMLElement;
  private hourEl!: HTMLElement;
  private shutterEl!: HTMLElement;
  private raining = false;
  /** A day report that arrived while another card was open. */
  private queuedReport: DayReport | null = null;
  /** A card the player cannot dismiss without answering it. */
  private blocking = false;
  private dayReportEl!: HTMLElement;
  private dayReportTimer: number | null = null;
  private lastObjective = '';
  /** Last margin note painted; the note is a currency sink like any other. */
  private lastStanceNote = '';
  private lastKey = '';
  private lastTrustBand = 100;

  constructor(opts: HudOptions) {
    this.root = opts.root;
    this.run = opts.run;
    this.telemetry = opts.telemetry;
    this.onboarding = opts.onboarding;
    this.cb = opts.callbacks;
    this.debug = opts.debug;
    this.build();
  }

  // ------------------------------------------------------------------ build

  private build(): void {
    const style = document.createElement('style');
    style.id = 'pharm-hud-styles';
    style.textContent = hudCss();
    this.root.appendChild(style);

    const hud = document.createElement('div');
    hud.id = 'pharm-hud';
    hud.innerHTML = nairaToSvgMarkup(hudShellHtml());
    this.root.appendChild(hud);

    this.bar = hud;
    this.cashEl = hud.querySelector('#hud-cash')!;
    this.dayEl = hud.querySelector('#hud-day')!;
    this.debtEl = hud.querySelector('#hud-debt')!;
    this.trustEl = hud.querySelector('#hud-trust')!;
    this.staffEl = hud.querySelector('#hud-staff')!;
    this.stackEl = hud.querySelector('#hud-stack')!;
    this.objectiveEl = hud.querySelector('#pharm-objective')!;
    this.toastWrap = hud.querySelector('#pharm-toasts')!;
    this.drawer = hud.querySelector('#pharm-drawer')!;
    this.drawerBody = hud.querySelector('#pharm-drawer-body')!;
    this.debugEl = hud.querySelector('#pharm-debug')!;

    // Touch devices get touch copy: WASD is meaningless on a phone.
    const coarse = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
    const hintEl = hud.querySelector('#hud-hint');
    if (hintEl && coarse) {
      hintEl.textContent = 'Drag to move · hold still on a zone to act';
    }

    const modalHost = document.createElement('div');
    modalHost.id = 'pharm-modal-host';
    this.root.appendChild(modalHost);
    this.modalHost = modalHost;

    hud.querySelector('#pharm-invest-btn')!.addEventListener('click', () => this.toggleDrawer());
    hud.querySelector('#pharm-drawer-close')!.addEventListener('click', () => this.toggleDrawer(false));

    this.stanceEl = hud.querySelector('#pharm-stance')!;
    this.stanceNote = hud.querySelector('#pharm-stance-note')!;
    this.stanceEl.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement).closest('button[data-stance]') as HTMLElement | null;
      if (!btn) return;
      const stance = btn.dataset.stance as PriceStance;
      this.run.setPriceStance(stance);
      this.setStanceUi(stance);
      this.cb.onSave();
    });
    this.setStanceUi(this.run.priceStance);

    // Trading hours: the same one-tap pattern as the price. The panel is painted
    // from the sim once, then only the active mark and the quote line move.
    this.hoursEl = hud.querySelector('#pharm-hours')!;
    setNairaHtml(this.hoursEl, tradingHoursPanelHtml(this.run));
    this.hoursNote = this.hoursEl.querySelector('#pharm-hours-note') as HTMLElement;
    this.lastHoursNote = tradingHoursNoteText(this.run);
    this.hoursEl.addEventListener('click', (ev) => {
      const btn = (ev.target as HTMLElement).closest('button[data-hours]') as HTMLElement | null;
      if (!btn) return;
      const hours = btn.dataset.hours as TradingHours;
      if (!hours || hours === this.run.tradingHours) return;
      this.run.setTradingHours(hours);
      this.setHoursUi();
      this.cb.onSave();
    });
    this.rushEl = hud.querySelector('#pharm-rush')!;
    this.weatherEl = hud.querySelector('#pharm-weather')!;
    this.hourEl = hud.querySelector('#pharm-hour')!;
    this.shutterEl = hud.querySelector('#pharm-shutter')!;

    const dayReport = document.createElement('div');
    dayReport.id = 'pharm-day-report';
    dayReport.addEventListener('click', () => dayReport.classList.remove('open'));
    hud.appendChild(dayReport);
    this.dayReportEl = dayReport;
  }

  /** Day-close reconciliation. Non-blocking: it fades after 7 s or on tap. */
  public showDayReport(report: DayReport): void {
    if (this.modalOpen) {
      this.queuedReport = report;
      return;
    }
    setNairaHtml(this.dayReportEl, dayReportHtml(report));
    this.dayReportEl.classList.add('open');
    if (this.dayReportTimer !== null) window.clearTimeout(this.dayReportTimer);
    this.dayReportTimer = window.setTimeout(() => {
      this.dayReportEl.classList.remove('open');
      this.dayReportTimer = null;
    }, 7000);
  }

  /**
   * First-run hook. Without this a new visitor lands in a room full of numbers
   * and never learns that the premise is a ₦4.2m debt and a 90-day clock.
   */
  public showIntro(onStart: () => void): void {
    this.openModal(`
      <h2>Chief Okonkwo's shop</h2>
      <p>You run the pharmacy on Bode Thomas. The stock is thin, the shelves are half empty,
         and the man who bankrolled you wants his money.</p>
      <p><b>₦4.2m in 90 days.</b> Every day you close, he takes 60% of the profit. Everything
         else — stock, staff, licences — comes out of what's left.</p>
      <p class="muted">Buy crates at the dock, stock the shelves, serve the queue, collect the cash.</p>
      <div class="actions"><button id="modal-start">OPEN THE SHUTTERS</button></div>
    `);
    this.modalHost.querySelector('#modal-start')?.addEventListener('click', () => {
      this.closeModal();
      onStart();
    });
  }

  // ------------------------------------------------------------------ frame

  /** Wet day on the street: draw the rain. */
  /** 0 = shutters up, 1 = the last hour before close. */
  setHour(progress: number): void {
    if (!this.hourEl) return;
    const t = Math.max(0, Math.min(1, progress));
    const dark = Math.max(0, Math.min(1, (t - 0.34) / 0.66));
    this.hourEl.style.opacity = (dark * 0.9).toFixed(3);
  }

  public setRain(rainy: boolean): void {
    if (!this.weatherEl || rainy === this.raining) return;
    this.raining = rainy;
    this.weatherEl.classList.toggle('rain', rainy);
  }

  /** The shutter comes down and the day's ledger gets read behind it. */
  public closeShutter(): void {
    if (!this.shutterEl) return;
    this.shutterEl.classList.remove('closing');
    // Force a reflow so a second close in the same frame restarts the animation.
    void this.shutterEl.offsetWidth;
    this.shutterEl.classList.add('closing');
    window.setTimeout(() => this.shutterEl.classList.remove('closing'), 1300);
  }

  /** Paint the three pricing positions and the reason the margin is what it is. */
  public setStanceUi(stance: PriceStance): void {
    if (!this.stanceEl) return;
    for (const btn of Array.from(this.stanceEl.querySelectorAll('button[data-stance]'))) {
      const el = btn as HTMLElement;
      el.classList.toggle('on', el.dataset.stance === stance);
      el.title = PRICE_STANCE[el.dataset.stance as PriceStance].blurb;
    }
    this.lastStanceNote = this.run.marginNote;
    setNairaText(this.stanceNote, this.lastStanceNote);
    // On a phone the note line is hidden unless the street itself has moved —
    // then it is the one thing the buttons cannot tell you.
    this.stanceNote.classList.toggle('cond', /GreenCross/.test(this.run.marginNote));
    this.stanceNote.style.color = stance === 'premium' ? '#9a3b2a' : '';
  }

  /**
   * Mark the chosen shift and print what it costs today. The numbers come from
   * `tradingHoursQuote`, so hiring a cashier changes the wage line and the
   * unstaffed warning disappears without the HUD knowing why.
   */
  public setHoursUi(): void {
    if (!this.hoursEl) return;
    for (const btn of Array.from(this.hoursEl.querySelectorAll('button[data-hours]'))) {
      const el = btn as HTMLElement;
      const on = el.dataset.hours === this.run.tradingHours;
      el.classList.toggle('on', on);
      el.setAttribute('aria-pressed', String(on));
    }
    const note = tradingHoursNoteText(this.run);
    if (note === this.lastHoursNote) return;
    this.lastHoursNote = note;
    setNairaText(this.hoursNote, note);
    this.hoursNote.classList.toggle('warn', this.run.tradingHoursQuote.trustDelta < 0);
  }

  /**
   * A story card. Blocking by design: the room is paused behind it, so the
   * player reads rather than tapping through while serving a queue.
   */
  public showStory(beat: StoryBeat, onDone: (choiceId?: string) => void, opts: { late?: boolean } = {}): void {
    const role = SPEAKER_ROLE[beat.speaker] ?? '';
    // A narrator beat has no face at the counter: the kicker already names the
    // street, and repeating it as a "speaker" reads like a placeholder.
    const speakerRow =
      beat.speaker === 'narrator'
        ? ''
        : `<div class="speaker"><b>${beat.speakerName}</b><span>${role}</span></div>`;
    // A story card outranks the day ledger: read the scene, then the numbers.
    this.dayReportEl?.classList.remove('open');
    if (this.dayReportTimer !== null) {
      window.clearTimeout(this.dayReportTimer);
      this.dayReportTimer = null;
    }
    const choices = beat.choices?.length
      ? `<div class="choices">${beat.choices
          .map(
            (c) =>
              `<button type="button" data-choice="${c.id}"><b>${c.label}</b>${c.hint ? `<span>${c.hint}</span>` : ''}</button>`
          )
          .join('')}</div>`
      : `<div class="actions"><button id="modal-story-ok">CONTINUE</button></div>`;

    this.openModal(`
      <div class="kicker">${beat.kicker}${opts.late ? ' · read late' : ''}</div>
      ${speakerRow}
      <h2>${beat.title}</h2>
      ${beat.body.map((p) => `<p>${p}</p>`).join('')}
      ${choices}
    `);
    this.modalHost.querySelector('.modal')?.classList.add('story');
    this.blocking = true;

    let settled = false;
    const finish = (choiceId?: string) => {
      if (settled) return;
      settled = true;
      this.closeModal();
      onDone(choiceId);
    };

    this.modalHost.querySelectorAll<HTMLElement>('button[data-choice]').forEach((btn) => {
      btn.addEventListener('click', () => finish(btn.dataset.choice));
    });
    this.modalHost.querySelector('#modal-story-ok')?.addEventListener('click', () => finish());
  }

  /** The evening rush banner. Auto-hides; the sim owns the window, not the HUD. */
  public showRush(seconds: number, sub = 'the street is coming · +12%', headline = 'EVENING RUSH'): void {
    if (!this.rushEl) return;
    const head = this.rushEl.querySelector('b');
    if (head && head.textContent !== headline) head.textContent = headline;
    const label = this.rushEl.querySelector('#pharm-rush-sub');
    if (label) label.textContent = sub;
    this.rushEl.classList.add('open');
    if (this.rushTimer !== null) window.clearTimeout(this.rushTimer);
    this.rushTimer = window.setTimeout(() => {
      this.rushEl.classList.remove('open');
      this.rushTimer = null;
    }, Math.max(1200, seconds * 1000));
  }

  public update(ctx: HudContext): void {
    const key = [
      Math.round(this.run.cash),
      this.run.day,
      Math.round(this.run.debt),
      Math.round(this.run.trust),
      ctx.stackCount,
      ctx.stackCapacity,
    ].join('|');
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.cashEl.innerHTML = nairaToSvgMarkup(compact(this.run.cash));
      this.cashEl.title = nairaPlainText(money(this.run.cash));
      this.dayEl.textContent = `${Math.min(this.run.day, 90)} / 90`;
      this.debtEl.innerHTML = nairaToSvgMarkup(compact(this.run.debt));
      this.debtEl.title = nairaPlainText(money(this.run.debt));
      this.trustEl.textContent = String(Math.round(this.run.trust));
      // Zero trust used to look identical to fifty. Colour the chip and say it out
      // loud once per band, because it now slows arrivals as well as cutting prices.
      const low = this.run.trust <= 25;
      this.trustEl.style.color = low ? '#b3261e' : '';
      this.trustEl.style.fontWeight = low ? '800' : '';
      if (this.lastTrustBand > 20 && this.run.trust <= 20) {
        this.toast('TRUST FALLING — walk-ins are slowing down', '#9a3b2a');
      }
      if (this.lastTrustBand > 5 && this.run.trust <= 5) {
        this.toast('TRUST GONE — the street is avoiding you', '#9a3b2a');
      }
      this.lastTrustBand = this.run.trust;
      this.stackEl.textContent = `${ctx.stackCount} / ${ctx.stackCapacity}`;
      const staffCount = (Object.keys(EMPLOYEES) as EmployeeRole[]).reduce(
        (sum, role) => sum + this.run.state.employees[role].count,
        0
      );
      this.staffEl.textContent = String(staffCount);
      this.updateInvestBadge();
    }

    const objective = this.objectiveFor(ctx);
    if (objective !== this.lastObjective) {
      this.lastObjective = objective;
      const tutorial = !this.onboarding.isComplete;
      setNairaHtml(
        this.objectiveEl,
        tutorial
          ? `<span>${objective}</span> <button id="pharm-skip-tutorial" class="hud-skip">SKIP TUTORIAL</button>`
          : `<span>${objective}</span>`
      );
      this.objectiveEl.querySelector('#pharm-skip-tutorial')?.addEventListener('click', () => {
        this.onboarding.skip();
        this.cb.onSkipTutorial?.();
        this.lastObjective = '';
      });
    }

    if (this.debug && this.debugEl.classList.contains('open')) this.renderDebug();
    // The margin reason changes without a click: a price war expires, GreenCross
    // opens, the rush starts. Keep the note honest even when the player does not
    // touch the buttons.
    if (this.stanceNote && this.lastStanceNote !== this.run.marginNote) {
      this.setStanceUi(this.run.priceStance);
    }
    // The hours quote depends on payroll and on what the player tapped, not on
    // the cash key: keep it honest after a hire, a fire or a day change.
    this.setHoursUi();
  }

  private objectiveFor(ctx: HudContext): string {
    const step = this.onboarding.current();
    if (step) return step.banner;
    const next = this.run.nextLicenseTier();
    return nextObjective({
      carried: ctx.stackCount,
      shelfStock: ctx.shelfStock,
      shelfCapacity: this.run.shelfCapacity,
      queue: ctx.queueLength,
      cashOnFloor: ctx.cashOnFloor,
      affordableUpgrade: this.run.cash > this.run.upgradeCost('carry'),
      nextLicenseCost: next ? next.cost : null,
      cash: this.run.cash,
      rushActive: this.run.state.rushActive,
    });
  }

  private updateInvestBadge(): void {
    const hint = this.bar.querySelector('#hud-invest-hint') as HTMLElement | null;
    if (!hint) return;
    const next = this.run.nextLicenseTier();
    // Phones get the price only: the full "buy: <name>" string does not fit a
    // 320px row next to the INVEST label and ends up ellipsised mid-word.
    const narrow = typeof window !== 'undefined' && window.innerWidth <= 560;
    if (next && this.run.cash >= next.cost) {
      setNairaText(hint, narrow ? `₦${(next.cost / 1000).toFixed(0)}k licence` : `buy: ${next.name}`);
    } else if (this.run.cash >= this.run.upgradeCost('carry')) {
      hint.textContent = narrow ? 'upgrade ready' : 'upgrades ready';
    } else {
      hint.textContent = narrow ? 'licences · staff' : 'licences · staff · upgrades';
    }
  }

  // ------------------------------------------------------------------ drawer

  public toggleDrawer(force?: boolean): void {
    const open = force ?? !this.drawer.classList.contains('open');
    this.drawer.classList.toggle('open', open);
    if (open) this.renderDrawer();
    this.notifyOverlay();
  }

  /** Tells the app whether the room is covered, so the economy can stop. */
  private notifyOverlay(): void {
    this.cb.onOverlay?.(this.drawer.classList.contains('open') || this.modalOpen);
  }

  private renderDrawer(): void {
    setNairaHtml(this.drawerBody, drawerHtml(this.run));

    this.drawerBody.querySelectorAll('[data-buy]').forEach((el) => {
      el.addEventListener('click', () => this.handleBuy((el as HTMLElement).dataset.buy!));
    });

    const slider = this.drawerBody.querySelector('#debt-share') as HTMLInputElement | null;
    slider?.addEventListener('input', () => {
      const pct = Number(slider.value);
      this.run.setDebtServiceShare(pct / 100);
      const label = this.drawerBody.querySelector('#debt-share-label');
      if (label) label.textContent = `${pct}%`;
    });

    this.drawerBody.querySelector('#hud-save')?.addEventListener('click', () => {
      this.cb.onSave();
      this.toast('Progress saved.', '#55643a');
    });
    this.drawerBody.querySelector('#hud-export')?.addEventListener('click', () => {
      downloadFunnel(this.telemetry);
      this.toast('Funnel exported as JSON.', '#4f6577');
    });
    this.drawerBody.querySelector('#hud-new')?.addEventListener('click', () => this.confirmNewGame());
  }

  private handleBuy(key: string): void {
    const [kind, arg] = key.split(':');
    let result: { ok: boolean; reason?: string } = { ok: false };
    let message = '';

    if (kind === 'upgrade') {
      const id = arg as UpgradeId;
      result = this.run.buyUpgrade(id);
      message = result.ok ? `${UPGRADES[id].name} upgraded.` : 'Not enough cash for that upgrade.';
      if (result.ok) this.cb.onPurchase('upgrade');
    } else if (kind === 'license') {
      const next = this.run.nextLicenseTier();
      if (next) {
        result = this.run.buyLicense(next.tier);
        message = result.ok ? `${next.name} unlocked — new stock and more walk-ins.` : 'The licence desk wants cash first.';
        if (result.ok) this.cb.onPurchase('license');
      }
    } else if (kind === 'staff') {
      const role = arg as EmployeeRole;
      result = this.run.hire(role);
      // Staff are a headcount, not an identity: two hires used to read as two
      // people both called "Tunde the Stocker", which looked like a bug.
      message = result.ok
        ? `Hired ${EMPLOYEES[role].name} #${this.run.state.employees[role].count} — ${money(EMPLOYEES[role].dailyWage)}/day.`
        : 'Wages are paid upfront.';
      if (result.ok) this.cb.onPurchase('staff');
    } else if (kind === 'expansion') {
      result = this.run.expand();
      message = result.ok ? 'Floor expanded. New aisles, more stock, more walk-ins.' : 'Not enough cash to knock down that wall.';
      if (result.ok) this.cb.onPurchase('expansion');
    } else if (kind === 'debt') {
      const paid = this.run.payDebt(Math.min(this.run.cash, this.run.debt));
      result = { ok: paid > 0 };
      message = paid > 0 ? `Paid ${money(paid)} to Chief Okonkwo.` : 'Nothing to pay with.';
      if (paid > 0) this.cb.onPurchase('debt');
    }

    this.toast(message, result.ok ? '#55643a' : '#9a3b2a');
    this.renderDrawer();
    if (result.ok) this.cb.onSave();
  }

  private confirmNewGame(): void {
    this.openModal(`
      <h2>Start a new season?</h2>
      <p>This wipes the current save: cash, licences, staff and the debt clock all reset to day 1.</p>
      <div class="actions">
        <button class="secondary" id="modal-cancel">Keep playing</button>
        <button id="modal-confirm">Wipe & restart</button>
      </div>
    `);
    this.modalHost.querySelector('#modal-cancel')?.addEventListener('click', () => this.closeModal());
    this.modalHost.querySelector('#modal-confirm')?.addEventListener('click', () => {
      this.closeModal();
      this.cb.onNewGame();
    });
  }

  // ------------------------------------------------------------------ modals

  private openModal(html: string): void {
    setNairaHtml(this.modalHost, `<div class="modal">${html}</div>`);
    this.modalHost.classList.add('open');
    this.notifyOverlay();
  }

  public closeModal(): void {
    this.blocking = false;
    this.modalHost.classList.remove('open');
    this.modalHost.innerHTML = '';
    this.notifyOverlay();
    // A day can end while a story card is up. The ledger waits its turn rather
    // than stacking two cards on top of each other.
    if (this.queuedReport) {
      const report = this.queuedReport;
      this.queuedReport = null;
      this.showDayReport(report);
    }
  }

  public get modalOpen(): boolean {
    return this.modalHost.classList.contains('open');
  }

  /** True while a card is waiting for an answer (a story beat, not a ledger). */
  public get blockingModalOpen(): boolean {
    return this.blocking && this.modalOpen;
  }

  public showOffline(result: OfflineResult): void {
    const body =
      result.earned > 0
        ? `<p>You were away for <b>${formatDuration(result.seconds)}</b>${result.capped ? ' (the shop can hold 8h of trade)' : ''}.
             Your staff worked <b>${result.days} shift${result.days === 1 ? '' : 's'}</b>, served <b>${result.served}</b> customers and banked <b class="money-in">${money(result.earned)}</b>.</p>`
        : `<p>You were away for <b>${formatDuration(result.seconds)}</b>. Nothing was banked — a store with no cashier and stocker cannot trade while you sleep. Hire staff first.</p>`;
    this.openModal(`
      <h2>While you were away</h2>
      ${body}
      <div class="actions"><button id="modal-ok">Open the shutters</button></div>
    `);
    this.modalHost.querySelector('#modal-ok')?.addEventListener('click', () => this.closeModal());
  }

  /** Day 90: the last decision of the season belongs to the player. */
  public showEndingChoice(run: StoreRun, onDecision: (decision: 'stay' | 'leave') => void): void {
    this.openModal(`
      <h2>Day 90 — the flight is tonight</h2>
      <p>Chief Okonkwo's balance stands at <b>${money(run.debt)}</b> with <b>${money(run.cash)}</b> in the till.
      The Heathrow boarding pass is on the counter next to the poison register.</p>
      <p>Stay and fight for Auntie Joke's shop, or board the flight and hand the keys to Sade?</p>
      <div class="actions">
        <button class="secondary" id="modal-stay">Stay in Orile-Koka</button>
        <button id="modal-leave">Board the flight</button>
      </div>
    `);
    this.modalHost.querySelector('#modal-stay')?.addEventListener('click', () => {
      this.closeModal();
      onDecision('stay');
    });
    this.modalHost.querySelector('#modal-leave')?.addEventListener('click', () => {
      this.closeModal();
      onDecision('leave');
    });
  }

  public showEndgame(report: EndgameReport): void {
    const decisions = report.playerDecision;
    this.openModal(`
      <h2>${report.headline}</h2>
      <p style="font-style:italic">${report.subheadline}</p>
      <p>${report.narrativeText}</p>
      <p class="muted">Sade: “${report.sadeFinalQuote}”</p>
      <p><b>Debt repaid:</b> ${money(report.debtRepaid)} of ${money(report.originalDebt)}<br/>
         <b>Cash:</b> ${money(report.finalCash)} · <b>Trust:</b> ${Math.round(report.trust)} ${report.trustBadge}<br/>
         <b>Customers served:</b> ${report.customersServed} · <b>Clues:</b> ${report.cluesCount}</p>
      <div class="actions">
        <button class="secondary" id="modal-stay" ${decisions === 'stay' ? 'disabled' : ''}>Stay in Orile-Koka</button>
        <button id="modal-leave" ${decisions === 'leave' ? 'disabled' : ''}>Board the flight</button>
      </div>
      <div class="actions"><button class="secondary" id="modal-restart">New 90-day season</button></div>
    `);
    this.modalHost.querySelector('#modal-stay')?.addEventListener('click', () => this.cb.onEnding('stay'));
    this.modalHost.querySelector('#modal-leave')?.addEventListener('click', () => this.cb.onEnding('leave'));
    this.modalHost.querySelector('#modal-restart')?.addEventListener('click', () => this.cb.onNewGame());
  }

  public showInspection(result: {
    passed: boolean;
    defectType: string;
    fine: number;
    inspectorDialogue: string;
    areas: Array<{ name: string; status: string; detail: string }>;
    sealed: boolean;
  }): void {
    const tag = (status: string): string =>
      status === 'pass'
        ? '<span class="insp-tag insp-tag--pass">pass</span>'
        : status === 'minor_defect'
          ? '<span class="insp-tag insp-tag--warn">minor</span>'
          : '<span class="insp-tag insp-tag--fail">fail</span>';
    const rows = result.areas
      .map(
        (a) =>
          `<div class="item"><div><div class="t">${tag(a.status)}${a.name}</div>
           <div class="s">${a.detail}</div></div></div>`
      )
      .join('');
    this.openModal(`
      <h2>Pharmacy Board inspection</h2>
      <p style="font-style:italic">“${result.inspectorDialogue}”</p>
      <div class="inspection-list">${rows}</div>
      <p style="margin-top:10px">${result.sealed ? 'The premises are sealed. That is two strikes.' : result.fine > 0 ? `Fine: ${money(result.fine)} deducted from the till.` : 'No fine. The file is clean.'}</p>
      <div class="actions"><button id="modal-ok">Continue</button></div>
    `);
    this.modalHost.querySelector('#modal-ok')?.addEventListener('click', () => this.closeModal());
  }

  public showCounterfeit(crate: { productId: string; unitCost: number }, onDecide: (accept: boolean) => void): void {
    this.openModal(`
      <h2>Dele's courier is at the door</h2>
      <p>“Bros, sealed cartons, batch-stamped and all — 40% under market. Cash only, no invoice.
         Which depot? No need to ask questions like that, na.”</p>
      <p>The box is <b>${money(crate.unitCost)}</b> per unit instead of market price. The cardboard
         and the batch stamp look right; the price does not. If the batch fails an inspection, the
         Board will trace the stock to your shelves, not to Dele.</p>
      <div class="actions">
        <button class="secondary" id="modal-refuse">Refuse & log the clue</button>
        <button id="modal-accept">Take the discount</button>
      </div>
    `);
    this.modalHost.querySelector('#modal-refuse')?.addEventListener('click', () => {
      this.closeModal();
      onDecide(false);
    });
    this.modalHost.querySelector('#modal-accept')?.addEventListener('click', () => {
      this.closeModal();
      onDecide(true);
    });
  }

  // ------------------------------------------------------------------ misc

  public toast(text: string, color = '#55643a'): void {
    const el = document.createElement('div');
    el.className = 'toast';
    setNairaText(el, text);
    el.style.borderLeftColor = color;
    this.toastWrap.appendChild(el);
    setTimeout(() => el.remove(), 3200);
    while (this.toastWrap.children.length > 3) this.toastWrap.firstElementChild?.remove();
  }

  public setOnboardingStep(step: number): void {
    this.onboarding = new Onboarding(step);
  }

  public get onboardingComplete(): boolean {
    return this.onboarding.currentStep >= ONBOARDING_DONE;
  }

  public toggleDebug(): void {
    this.debugEl.classList.toggle('open');
    if (this.debugEl.classList.contains('open')) this.renderDebug();
  }

  public renderDebug(): void {
    const report: FunnelReport = this.telemetry.funnel();
    const r = this.run;
    const lines = [
      `day ${r.day}/90  cash ${money(r.cash)}  debt ${money(r.debt)}`,
      `tier ${r.highestTier}  exp ${r.state.expansions}  staff ${(Object.keys(EMPLOYEES) as EmployeeRole[]).reduce((s, k) => s + r.state.employees[k].count, 0)}`,
      `quota ${r.dailyQuota}  servedToday ${r.servedToday}  queue ${r.queue.length}`,
      `shelf ${JSON.stringify(r.shelfLevels)}`,
      `stats sold ${r.stats.customersServed} lost ${r.stats.customersLost} rev ${money(r.stats.revenue)} cogs ${money(r.stats.cogs)}`,
      '--- funnel ---',
      ...this.telemetry.debugLines(),
      `drop-off ${report.dropOff}  median day ${report.medianDayReached}`,
    ];
    setNairaText(this.debugEl, lines.join('\n'));
  }

  public pulseObjective(): void {
    this.objectiveEl.animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.05)' }, { transform: 'scale(1)' }],
      { duration: 320, easing: 'ease-out' }
    );
  }

  public destroy(): void {
    this.bar.remove();
    this.modalHost.remove();
  }
}
