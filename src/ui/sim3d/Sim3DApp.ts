import './sim3d.css';
import {
  DayReport,
  EMPLOYEES,
  EmployeeRole,
  PRICE_STANCE,
  PriceStance,
  PRODUCTS_BY_ID,
  RUN_CONFIG,
  ShelfCategory,
  shelfCategoryOf,
  StoreRun,
  SupplierMode,
  TRADING_HOURS_IDS,
  TradingHours,
  TriageAction,
  UPGRADES,
  UpgradeId,
} from '../../sim/progression';
import { ACT_TITLES, StoryBeat, StorySpeaker, buildCasebook, isRainyDay } from '../../sim/story';
import { clearSave, formatDuration, loadRun, OfflineResult, saveRun, settleOffline } from '../../sim/save';
import { ORIGINAL_DEBT, RENEGOTIATE_THRESHOLD } from '../../sim/endgame';
import { soundFx } from '../../audio/sfx';
import { lagosMusic } from '../../audio/music';
import { EndgameReport } from '../../sim/types';
import { IllustratedStage, ROOM_ZONES, StageViewportInsets } from './IllustratedStage';
import { buildTriagePrompt, TriageOption, TriagePrompt } from './TriageDirector';
import { buildMasCarton, mountMasInspector } from './MasInspector';
import {
  DAY1_OPENING_BEAT,
  evaluateBoardAudit,
  mountStoryTheatre,
  PORTRAIT_PATHS,
  StoryVisitorSpec,
  visitorPlacementFor,
} from './StoryTheatre';
import { buildDialogueTurns } from './StoryScripts';
import {
  adjustCastStanding,
  applyStoryChoiceToCast,
  CastKey,
  clearSocialState,
  createSocialState,
  loadSocialState,
  PersistentSocialState,
  recordRegularInteraction,
  regularLoyaltyBadge,
  saveSocialState,
  standingLabelFor,
} from './RegularsMemory';

type CamMode = 'diorama' | 'closeup';
type ShiftPhase = 'title' | 'opening' | 'prep' | 'live';
const DAY1_OPENING_TARGET = 6;

export interface DebtPaceSummary {
  repaidPct: number;
  daysLeft: number;
  neededPerDayToClear: number;
  neededPerDayToRenegotiate: number;
  status: 'cleared' | 'on_track_clear' | 'on_track_renegotiate' | 'behind';
  label: string;
}

export function computeDebtPace(opts: {
  day: number;
  seasonLength: number;
  debt: number;
  originalDebt?: number;
}): DebtPaceSummary {
  const original = Math.max(1, opts.originalDebt ?? ORIGINAL_DEBT);
  const debt = Math.max(0, opts.debt);
  const repaidPct = Math.max(0, Math.min(100, Math.round(((original - debt) / original) * 100)));
  const daysLeft = Math.max(1, opts.seasonLength - opts.day + 1);
  const neededPerDayToClear = Math.ceil(debt / daysLeft);
  const aboveRenegotiate = Math.max(0, debt - RENEGOTIATE_THRESHOLD);
  const neededPerDayToRenegotiate = Math.ceil(aboveRenegotiate / daysLeft);

  if (debt <= 0) {
    return {
      repaidPct: 100,
      daysLeft,
      neededPerDayToClear: 0,
      neededPerDayToRenegotiate: 0,
      status: 'cleared',
      label: 'DEBT CLEARED IN FULL — AUNTIE’S SHOP IS YOURS!',
    };
  }
  if (debt <= RENEGOTIATE_THRESHOLD) {
    return {
      repaidPct,
      daysLeft,
      neededPerDayToClear,
      neededPerDayToRenegotiate: 0,
      status: 'on_track_clear',
      label: `SAFE FOR RENEGOTIATION · Need ~₦${neededPerDayToClear.toLocaleString('en-NG')}/day for 0 debt`,
    };
  }
  const expectedClearedPct = Math.round((opts.day / Math.max(1, opts.seasonLength)) * 60);
  if (repaidPct >= expectedClearedPct) {
    return {
      repaidPct,
      daysLeft,
      neededPerDayToClear,
      neededPerDayToRenegotiate,
      status: 'on_track_renegotiate',
      label: `ON PACE · Need ~₦${neededPerDayToRenegotiate.toLocaleString('en-NG')}/day to pass ₦1.68M mark`,
    };
  }
  return {
    repaidPct,
    daysLeft,
    neededPerDayToClear,
    neededPerDayToRenegotiate,
    status: 'behind',
    label: `BEHIND PACE · Need ~₦${neededPerDayToRenegotiate.toLocaleString('en-NG')}/day to avoid seizure`,
  };
}

interface AutoTask {
  kind: 'restock' | 'serve' | 'generator';
  category?: ShelfCategory;
  phase: 'to_dock' | 'to_shelf' | 'to_counter' | 'to_gen';
  pathSetForPhase?: string;
  pendingAction?: TriageAction;
  pendingCustomerId?: string;
  pendingOption?: TriageOption;
}

const SHELF_META: ReadonlyArray<{
  cat: ShelfCategory;
  short: string;
  label: string;
  color: string;
  zoneId: string;
}> = [
  { cat: 'analgesic',    short: 'PAIN',    label: 'ANALGESICS',    color: '#10b981', zoneId: 'shelf_analgesic' },
  { cat: 'antimalarial', short: 'MALARIA', label: 'ANTIMALARIALS', color: '#ea580c', zoneId: 'shelf_antimalarial' },
  { cat: 'antibiotic',   short: 'RX',      label: 'ANTIBIOTICS',   color: '#3b82f6', zoneId: 'shelf_antibiotic' },
  { cat: 'cold_chain',   short: 'COLD',    label: 'COLD-CHAIN',    color: '#06b6d4', zoneId: 'shelf_cold_chain' },
];

const money = (n: number): string => `₦${Math.round(n).toLocaleString('en-NG')}`;
const compact = (n: number): string => {
  const abs = Math.abs(n);
  if (abs >= 1e6) return `₦${(n / 1e6).toFixed(2)}M`;
  if (abs >= 1e5) return `₦${Math.round(n / 1e3)}k`;
  return money(n);
};

const ICON_MAGNIFIER = `<svg class="bc-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14"/></svg>`;
const ICON_CAM = `<svg class="bc-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><rect x="1.5" y="4" width="9" height="8" rx="1.6"/><path d="M10.5 6.8 14.5 4.8v6.4l-4-2Z"/></svg>`;
const ICON_ZOOM = `<svg class="bc-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="7" cy="7" r="4.5"/><path d="M7 5v4M5 7h4M10.5 10.5 14 14"/></svg>`;
const ICON_AUDIO_ON = `<svg class="bc-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 6.2h2.6l3.4-3v9.6l-3.4-3H2.5Z"/><path d="M11 5.6a3.4 3.4 0 0 1 0 4.8M12.9 3.8a6 6 0 0 1 0 8.4"/></svg>`;
const ICON_AUDIO_OFF = `<svg class="bc-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 6.2h2.6l3.4-3v9.6l-3.4-3H2.5Z"/><path d="M11 6l3.5 4M14.5 6 11 10"/></svg>`;

export function formatLagosClock(
  progress: number,
  opensAt = 9,
  closesAt = 21
): { time: string; period: string } {
  const clamped = Math.max(0, Math.min(1, progress));
  const spanHours = Math.max(1, closesAt - opensAt);
  const totalMins = Math.round(opensAt * 60 + clamped * spanHours * 60);
  const h24 = Math.floor(totalMins / 60) % 24;
  const mins = totalMins % 60;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const time = `${h12}:${mins.toString().padStart(2, '0')} ${suffix}`;
  const period = h24 < 12 ? 'MORNING' : h24 < 17 ? 'AFTERNOON' : 'EVENING';
  return { time, period };
}

export class Sim3DApp {
  public readonly root: HTMLElement;
  public run: StoreRun;

  private stage: IllustratedStage;
  private hudEl: HTMLElement;
  private triageHost: HTMLElement;
  private prepHost: HTMLElement;
  private theatreHost: HTMLElement;
  private titleHost: HTMLElement;
  private rackHost: HTMLElement;
  private popLayer: HTMLElement;
  private modalHost: HTMLElement;

  private camMode: CamMode = 'diorama';
  private shiftPhase: ShiftPhase = 'title';
  private hasExistingSave = false;
  private offlineSummary: OfflineResult | null = null;
  private returnToPrepAfterModal = false;
  private keys: Record<string, boolean> = {};
  private moveGoal: { gx: number; gy: number } | null = null;
  private autoTask: AutoTask | null = null;
  private activeZoneId: string | null = null;
  private hoveredZoneId: string | null = null;

  private stamina = 100;
  private isSprinting = false;
  private streak = 0;
  private dayElapsedSec = 0;
  private masChecksToday = 0;
  private lastAuditDay = 0;
  private sadeWorkAccum = 0;
  private social: PersistentSocialState = createSocialState();

  private currentPrompt: TriagePrompt | null = null;
  private renderedPromptKey = '';
  private renderedPromptCustomerId = '';
  private triageSwapGuardSec = 0;

  private activeStoryVisitor: StoryVisitorSpec | null = null;
  private activeStorySpeaker: StorySpeaker | null = null;
  private cleanupTheatre: (() => void) | null = null;
  private cleanupMas: (() => void) | null = null;

  private paused = false;
  private blockingModal = false;
  private actionCooldown = 0;
  private storyShownFor: string | null = null;
  private counterfeitShown = false;
  private endingPrompted = false;
  private hudAccum = 0;
  private lastTs = 0;
  private audioUnlocked = false;
  private rafId: number | null = null;
  private destroyed = false;
  private cleanupListeners: Array<() => void> = [];

  private get carriedCount(): number {
    return this.run.state.carriedBoxes.length;
  }

  private carriedCountFor(cat: ShelfCategory): number {
    let count = 0;
    for (const box of this.run.state.carriedBoxes) {
      const prod = PRODUCTS_BY_ID.get(box.productId);
      if (prod && shelfCategoryOf(prod) === cat) count += 1;
    }
    return count;
  }

  private firstCarriedCategory(): ShelfCategory | null {
    for (const box of this.run.state.carriedBoxes) {
      const prod = PRODUCTS_BY_ID.get(box.productId);
      if (prod) return shelfCategoryOf(prod);
    }
    return null;
  }

  constructor(root: HTMLElement) {
    this.root = root;
    const loaded = loadRun();
    this.hasExistingSave = Boolean(loaded.run);
    this.run = loaded.run ?? StoreRun.create();
    this.social = loaded.run ? loadSocialState() : createSocialState();
    if (loaded.run && loaded.savedAt) {
      const off = settleOffline(this.run, loaded.savedAt);
      if (off.earned > 0 || off.served > 0) {
        this.offlineSummary = off;
        saveRun(this.run);
      }
    }
    this.dayElapsedSec = Math.min(
      RUN_CONFIG.shiftSeconds * 0.9,
      (this.run.servedToday / Math.max(1, this.run.dailyQuota)) * RUN_CONFIG.shiftSeconds
    );

    this.root.innerHTML = '';
    const wrapper = document.createElement('div');
    wrapper.className = 'sim3d-root';
    this.root.appendChild(wrapper);

    const canvasHost = document.createElement('div');
    canvasHost.className = 'sim3d-canvas-host';
    wrapper.appendChild(canvasHost);

    this.popLayer = document.createElement('div');
    this.popLayer.className = 'pop-layer';
    wrapper.appendChild(this.popLayer);

    this.hudEl = document.createElement('div');
    this.hudEl.className = 'sim3d-hud';
    this.hudEl.innerHTML = this.hudMarkup();
    wrapper.appendChild(this.hudEl);

    this.rackHost = this.hudEl.querySelector('#shelf-rack') as HTMLElement;
    this.triageHost = this.hudEl.querySelector('#triage-dock') as HTMLElement;
    this.prepHost = this.hudEl.querySelector('#prep-dock') as HTMLElement;

    this.theatreHost = document.createElement('div');
    this.theatreHost.className = 'story-theatre-host';
    wrapper.appendChild(this.theatreHost);

    this.titleHost = document.createElement('div');
    this.titleHost.className = 'title-overlay-host';
    wrapper.appendChild(this.titleHost);

    this.modalHost = document.createElement('div');
    this.modalHost.className = 'sim-modal-host';
    wrapper.appendChild(this.modalHost);

    this.stage = new IllustratedStage(canvasHost);
    this.lastAuditDay = this.run.state.lastInspection?.day ?? 0;

    this.bindEvents(canvasHost);
    this.paintHud();
    this.paintShelfRack();

    // Open with the atmospheric Title / Continue screen so audio unlocks cleanly on first click
    this.showTitleOverlay();

    this.lastTs = performance.now();
    const loop = (ts: number) => {
      if (this.destroyed) return;
      const dt = Math.min(0.08, Math.max(0.001, (ts - this.lastTs) / 1000));
      this.lastTs = ts;
      this.tick(dt);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.cleanupTheatre?.();
    this.cleanupTheatre = null;
    this.cleanupMas?.();
    this.cleanupMas = null;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    for (const off of this.cleanupListeners) off();
    this.cleanupListeners = [];
    this.root.innerHTML = '';
  }

  private hudMarkup(): string {
    return `
      <div class="bc-top">
        <div class="bc-left-stack">
          <div class="bc-scoreboard">
            <div class="bc-brand"><span>+</span> PHARM CHRIS</div>
            <div class="bc-cell"><div class="bc-k">Cash</div><div class="bc-v bc-v--cash" id="bc-cash">₦0</div></div>
            <div class="bc-cell"><div class="bc-k">Debt</div><div class="bc-v bc-v--debt" id="bc-debt">₦4.2M</div></div>
            <div class="bc-cell"><div class="bc-k">Day</div><div class="bc-v bc-v--day" id="bc-day">1 / ${RUN_CONFIG.seasonLength}</div></div>
            <div class="bc-cell"><div class="bc-k">Trust</div><div class="bc-v bc-v--trust" id="bc-trust">50</div></div>
            <div class="bc-cell"><div class="bc-k">Served</div><div class="bc-v" id="bc-served">0 / 28</div></div>
          </div>
          <div class="bc-status-pills">
            <div class="bc-pill" id="bc-clock">9:00 AM · MORNING</div>
            <button type="button" class="bc-pill bc-pill--btn" id="bc-sade-role" title="Click to assign Sade’s shift duty (Counter / Restock / Calm Queue)">SADE: COUNTER</button>
            <div class="bc-pill" id="bc-fuel" style="display:none">FUEL 80%</div>
            <button type="button" class="bc-pill bc-pill--btn bc-pill--close" id="bc-close-day" style="display:none" title="Close the shutter and reconcile today’s ledger">CLOSE SHUTTER</button>
            <div class="bc-pill bc-pill--streak" id="bc-streak" style="display:none">STREAK ×2</div>
            <div class="bc-pill bc-pill--rush" id="bc-rush" style="display:none">RUSH · +15%</div>
            <div class="bc-pill bc-pill--fridge" id="bc-fridge" style="display:none">FRIDGE 4.0°C</div>
          </div>
        </div>

        <div class="bc-controls">
          <button type="button" class="bc-btn bc-btn--danger" id="bc-nepa" style="display:none">GEN (G)</button>
          <button type="button" class="bc-btn" id="bc-mas" title="NAFDAC MAS Scratch Check (V)">${ICON_MAGNIFIER}<span>MAS</span></button>
          <button type="button" class="bc-btn" id="bc-casebook" title="Casebook & Ledger (J)">CASEBOOK</button>
          <button type="button" class="bc-btn bc-btn--accent" id="bc-invest" title="Store Investment & Policy (I)">INVEST</button>
          <button type="button" class="bc-btn bc-btn--icon" id="bc-cam" title="Toggle Camera View (C)" aria-label="Toggle Camera View">${ICON_CAM}</button>
          <button type="button" class="bc-btn bc-btn--icon" id="bc-music" title="Toggle Music & SFX (M)" aria-label="Toggle Music and SFX">${ICON_AUDIO_ON}</button>
        </div>
      </div>

      <div class="bc-mid-overlay">
        <div class="shelf-rack" id="shelf-rack"></div>
      </div>

      <div class="bc-dock-zone">
        <div class="triage-dock" id="triage-dock"></div>
        <div class="prep-dock" id="prep-dock"></div>
        <div class="bc-bottom" id="bc-bottom">
          <div class="bc-keys-hint">1-4 SERVE · R RESTOCK · V MAS · G GEN</div>
          <div class="bc-objective"><span class="bc-dot"></span><span id="bc-obj-text">Welcome to Bode Thomas — greet your first patient!</span></div>
          <div class="bc-mobile-quick" id="bc-mobile-quick">
            <button type="button" class="bc-btn bc-btn--accent" id="mob-restock">Restock Shelf</button>
            <button type="button" class="bc-btn" id="mob-sade">Switch Sade Duty</button>
          </div>
          <div class="bc-keys-hint" id="bc-queue-hint">QUEUE: 0</div>
        </div>
      </div>
    `;
  }

  private unlockAudio(): void {
    if (this.audioUnlocked) return;
    this.audioUnlocked = true;
    lagosMusic.start();
  }

  private bindEvents(canvasHost: HTMLElement): void {
    const onResize = () => this.stage.resize();
    const onKeyDown = (e: KeyboardEvent) => {
      this.unlockAudio();
      this.keys[e.code] = true;
      if (e.code === 'Escape' && !this.blockingModal) this.closeModal();
      if (
        this.modalHost.classList.contains('open') ||
        this.theatreHost.classList.contains('open') ||
        this.titleHost.classList.contains('open')
      ) {
        return;
      }

      if (this.shiftPhase === 'prep' && (e.code === 'Space' || e.code === 'Enter')) {
        e.preventDefault();
        this.liftShutterAndStartShift();
        return;
      }

      if (e.code === 'Digit1' || e.code === 'Space' || e.code === 'KeyE') {
        if (this.tryTriageKey('1')) {
          e.preventDefault();
          return;
        }
      }
      if (e.code === 'Digit2') {
        if (this.tryTriageKey('2')) return;
      }
      if (e.code === 'Digit3') {
        if (this.tryTriageKey('3')) return;
      }
      if (e.code === 'Digit4') {
        if (this.tryTriageKey('4')) return;
      }
      if (e.code === 'KeyR') {
        const front = this.run.queue[0];
        this.startSmartRestock(front && this.isCategoryLicensed(front.category) ? front.category : this.lowestStockCategory());
        return;
      }

      if (e.code === 'KeyV') this.openSpotMasCheck();
      if (e.code === 'KeyC') this.toggleCamera();
      if (e.code === 'KeyM') this.toggleMusic();
      if (e.code === 'KeyJ') this.openCasebook();
      if (e.code === 'KeyI' || e.code === 'KeyB') this.openInvestment();
      if (e.code === 'KeyG') this.dispatchGeneratorRun(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      this.keys[e.code] = false;
    };
    const onPageHide = () => saveRun(this.run);

    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('pagehide', onPageHide);
    this.cleanupListeners.push(
      () => window.removeEventListener('resize', onResize),
      () => window.removeEventListener('orientationchange', onResize),
      () => window.visualViewport?.removeEventListener('resize', onResize),
      () => window.removeEventListener('keydown', onKeyDown),
      () => window.removeEventListener('keyup', onKeyUp),
      () => window.removeEventListener('pagehide', onPageHide)
    );

    this.modalHost.addEventListener('click', (e) => {
      if (e.target === this.modalHost && !this.blockingModal) {
        this.closeModal();
      }
    });

    canvasHost.addEventListener('pointermove', (e) => {
      const z = this.stage.zoneAtClient(e.clientX, e.clientY);
      this.hoveredZoneId = z?.id ?? null;
      canvasHost.style.cursor = z ? 'pointer' : 'default';
    });

    canvasHost.addEventListener('pointerdown', (e) => {
      this.unlockAudio();
      if (this.paused) return;
      const zone = this.stage.zoneAtClient(e.clientX, e.clientY);
      if (zone?.id === 'generator') {
        this.dispatchGeneratorRun(true);
        return;
      }
      if (zone?.category && this.isCategoryLicensed(zone.category)) {
        this.startSmartRestock(zone.category);
        return;
      }
      const pt = this.stage.clientToRoom(e.clientX, e.clientY);
      if (pt) {
        this.autoTask = null;
        this.moveGoal = this.stage.setPlayerDestination(pt.gx, pt.gy);
        soundFx.playTap?.();
      }
    });

    this.hudEl.querySelector('#bc-sade-role')?.addEventListener('click', () => {
      this.unlockAudio();
      this.cycleSadeRole();
    });
    this.hudEl.querySelector('#bc-close-day')?.addEventListener('click', () => {
      this.unlockAudio();
      this.finishShiftNow();
    });
    this.hudEl.querySelector('#bc-mas')?.addEventListener('click', () => {
      this.unlockAudio();
      this.openSpotMasCheck();
    });
    this.hudEl.querySelector('#bc-cam')?.addEventListener('click', () => this.toggleCamera());
    this.hudEl.querySelector('#bc-music')?.addEventListener('click', () => this.toggleMusic());
    this.hudEl.querySelector('#bc-casebook')?.addEventListener('click', () => this.openCasebook());
    this.hudEl.querySelector('#bc-invest')?.addEventListener('click', () => this.openInvestment());
    this.hudEl.querySelector('#bc-nepa')?.addEventListener('click', () => this.dispatchGeneratorRun(true));
    this.hudEl.querySelector('#mob-restock')?.addEventListener('click', () => {
      this.unlockAudio();
      const front = this.run.queue[0];
      this.startSmartRestock(front && this.isCategoryLicensed(front.category) ? front.category : this.lowestStockCategory());
    });
    this.hudEl.querySelector('#mob-sade')?.addEventListener('click', () => {
      this.unlockAudio();
      this.cycleSadeRole();
    });
  }

  private cycleSadeRole(): void {
    const order: Array<PersistentSocialState['sadeRole']> = ['counter', 'restock', 'calm'];
    const idx = order.indexOf(this.social.sadeRole);
    this.social.sadeRole = order[(idx + 1) % order.length];
    saveSocialState(this.social);
    soundFx.playTap?.();
    const label =
      this.social.sadeRole === 'counter'
        ? 'SADE HELPING COUNTER'
        : this.social.sadeRole === 'restock'
          ? 'SADE AUTO-RESTOCKING'
          : 'SADE CALMING QUEUE';
    this.spawnRoomPop(label, 0.34, 0.22, '#38bdf8');
    this.paintHud();
  }

  private refuelGenerator(): void {
    const cost = 4000;
    if (this.social.generatorFuel >= 99) {
      this.spawnRoomPop('GENERATOR TANK FULL!', 0.88, 0.50, '#fde68a');
      return;
    }
    if (!this.run.spendCash(cost)) {
      soundFx.playBuzz?.();
      this.spawnRoomPop('NEED ₦4,000 FOR PETROL!', 0.88, 0.50, '#f87171');
      return;
    }
    this.social.generatorFuel = Math.min(100, this.social.generatorFuel + 50);
    saveRun(this.run);
    saveSocialState(this.social);
    soundFx.playChimeSuccess?.();
    this.spawnRoomPop(`FUEL REFILLED (${Math.round(this.social.generatorFuel)}%) −₦4,000`, 0.88, 0.50, '#fbbf24');
    this.paintHud();
    if (this.shiftPhase === 'prep') this.paintMorningPrepDock();
  }

  private finishShiftNow(): void {
    if (this.shiftPhase !== 'live' || this.run.ended) return;
    this.shiftPhase = 'prep';
    this.autoTask = null;
    this.clearTriageDock();
    this.dayElapsedSec = 0;
    const report = this.run.endDay();
    // Drain endDay()'s queued events so stale `day_ended` never re-fires on the next morning's first tick!
    const drained = this.run.drainEvents();
    for (const ev of drained) {
      if (ev.type === 'credit_repaid') {
        soundFx.playSmsChime?.();
        this.spawnRoomPop(`CREDIT REPAID! +${money(ev.amount)} (${ev.customerName})`, 0.48, 0.30, '#38bdf8');
      }
    }
    saveRun(this.run);
    saveSocialState(this.social);
    this.openDayReport(report);
  }

  // --------------------------------------------------- title, opening & morning prep

  private showTitleOverlay(): void {
    this.shiftPhase = 'title';
    this.clearPrepDock();
    this.clearTriageDock();
    const r = this.run;
    const off = this.offlineSummary;
    const canContinue = this.hasExistingSave && !r.ended && (r.day > 1 || r.servedToday > 0 || r.state.onboardingStep > 0);
    const offlineBanner =
      off && (off.earned > 0 || off.served > 0)
        ? `<div class="title-offline-banner">
             <b>WHILE YOU WERE AWAY (${formatDuration(off.seconds)})</b>
             <span>Sade & staff served ${off.served} patient${off.served === 1 ? '' : 's'} and banked <b style="color:#34d399">+${money(off.earned)}</b>${off.capped ? ' (offline cap reached)' : ''}.</span>
           </div>`
        : '';

    this.titleHost.innerHTML = `
      <div class="title-card">
        <div class="title-kicker">BODE THOMAS, SURULERE · LAGOS</div>
        <h1 class="title-logo"><span>+</span> PHARM CHRIS</h1>
        <p class="title-tagline">
          Auntie Joke left you her pharmacy licence, a <b>₦4.2M ledger</b> owed to Chief Okonkwo,
          and a <b>30-day UK NHS flight deadline</b>. Clear the debt, expose the Fifth Line counterfeit ring,
          and decide your future.
        </p>
        ${offlineBanner}
        ${
          canContinue
            ? `<div class="title-save-meta">
                 <span>DAY <b>${r.day}/${RUN_CONFIG.seasonLength}</b></span>
                 <span>CASH <b style="color:#34d399">${compact(r.cash)}</b></span>
                 <span>DEBT <b style="color:#f87171">${compact(r.debt)}</b></span>
                 <span>TRUST <b style="color:#38bdf8">${Math.round(r.trust)}</b></span>
               </div>`
            : ''
        }
        <div class="title-actions">
          ${
            canContinue
              ? `<button type="button" class="bc-btn bc-btn--accent title-cta" id="title-continue">Continue Day ${r.day} Shift</button>
                 <button type="button" class="bc-btn title-sec" id="title-new">Start New 30-Day Season</button>`
              : `<button type="button" class="bc-btn bc-btn--accent title-cta" id="title-start">Open Auntie Joke’s Pharmacy (Day 1)</button>`
          }
        </div>
      </div>
    `;
    this.titleHost.classList.add('open');
    this.syncBottomVisibility();

    this.titleHost.querySelector('#title-continue')?.addEventListener('click', () => {
      this.unlockAudio();
      this.dismissTitleAndResume();
    });
    this.titleHost.querySelector('#title-start')?.addEventListener('click', () => {
      this.unlockAudio();
      this.dismissTitleAndResume();
    });
    this.titleHost.querySelector('#title-new')?.addEventListener('click', () => {
      this.unlockAudio();
      this.titleHost.classList.remove('open');
      this.titleHost.innerHTML = '';
      this.startFreshRun();
    });
  }

  private dismissTitleAndResume(): void {
    this.titleHost.classList.remove('open');
    this.titleHost.innerHTML = '';
    if (this.run.day === 1 && this.run.servedToday === 0 && !this.run.state.onboardingStep) {
      this.enterOpeningScene();
    } else if (this.run.servedToday === 0 && this.run.queue.length === 0) {
      this.enterMorningPrep();
    } else {
      this.shiftPhase = 'live';
      this.syncBottomVisibility();
      this.paintHud();
    }
  }

  private enterOpeningScene(): void {
    this.shiftPhase = 'opening';
    this.clearPrepDock();
    this.openStoryTheatreBeat(DAY1_OPENING_BEAT, (choiceId) => {
      applyStoryChoiceToCast(this.social, DAY1_OPENING_BEAT.id, choiceId);
      if (choiceId === 'focused_30days') {
        this.run.completeOnboarding(10_000);
        this.spawnRoomPop('+₦10,000 OPENING FLOAT', 0.36, 0.34, '#34d399');
      } else {
        this.run.completeOnboarding(0);
        this.run.adjustTrust(2);
        this.spawnRoomPop('+2 TRUST · AUNTIE’S LEGACY', 0.36, 0.34, '#38bdf8');
      }
      saveRun(this.run);
      saveSocialState(this.social);
      this.paintHud();
      this.enterMorningPrep();
    });
  }

  private enterMorningPrep(): void {
    this.shiftPhase = 'prep';
    this.dayElapsedSec = 0;
    this.masChecksToday = 0;
    this.autoTask = null;
    // Clear any leftover evening walk-ins (and stage sprites) from yesterday so the morning shutter opens on a fresh floor
    (this.run.state as { queue: unknown[] }).queue = [];
    this.stage.clearCustomers();
    this.clearTriageDock();
    this.paintMorningPrepDock();
    this.paintHud();
    this.paintShelfRack();
  }

  private clearPrepDock(): void {
    this.prepHost.innerHTML = '';
    this.prepHost.classList.remove('open');
    this.syncBottomVisibility();
  }

  private liftShutterAndStartShift(): void {
    if (this.shiftPhase !== 'prep') return;
    this.unlockAudio();
    this.shiftPhase = 'live';
    this.clearPrepDock();
    soundFx.playShutter?.();
    this.stage.spawnBurst(0.88, 0.50, '#fbbf24', 12);
    this.spawnRoomPop(`DAY ${this.run.day} · SHUTTER UP!`, 0.72, 0.44, '#fde68a');
    this.paintHud();
  }

  private paintMorningPrepDock(): void {
    if (this.shiftPhase !== 'prep') {
      this.clearPrepDock();
      return;
    }
    const r = this.run;
    const b = r.morningBulletin;
    const stances: PriceStance[] = ['under', 'fair', 'premium'];
    const nextStance = stances[(stances.indexOf(r.priceStance) + 1) % stances.length];
    const nextHours = TRADING_HOURS_IDS[(TRADING_HOURS_IDS.indexOf(r.tradingHours) + 1) % TRADING_HOURS_IDS.length];
    const nextSup: SupplierMode = r.supplierMode === 'verified' ? 'dele_fast' : 'verified';

    this.prepHost.innerHTML = `
      <div class="prep-ribbon">
        <div class="prep-ribbon-info">
          <div class="prep-ribbon-meta">
            <span class="triage-badge triage-badge--haggle">MORNING PREP · DAY ${r.day}/${RUN_CONFIG.seasonLength}</span>
            <span class="prep-weather-inline">${b.weather === 'rainy' ? 'RAIN' : b.weather === 'humid' ? 'HUMID' : 'SUNNY'} · <b class="${b.nepaRisk === 'high' ? 'prep-risk--high' : ''}">NEPA ${b.nepaRisk.toUpperCase()}</b></span>
          </div>
          <div class="prep-title">${b.headline}</div>
          <div class="prep-sub">${b.streetNote}</div>
        </div>

        <div class="prep-ribbon-right">
          <div class="prep-cycle-row">
            <button type="button" class="prep-pill prep-pill--on" id="prep-cycle-stance" title="Click to cycle Counter Pricing">PRICE: ${PRICE_STANCE[r.priceStance].label}</button>
            <button type="button" class="prep-pill prep-pill--on" id="prep-cycle-hours" title="Click to cycle Trading Hours">HOURS: ${r.tradingHours.toUpperCase()}</button>
            <button type="button" class="prep-pill ${r.supplierMode === 'dele_fast' ? 'prep-pill--warn' : 'prep-pill--on'}" id="prep-cycle-sup" title="Click to switch Supplier">STOCK: ${r.supplierMode === 'dele_fast' ? 'DELE −35%' : 'VERIFIED'}</button>
            <button type="button" class="prep-pill ${this.social.generatorFuel < 40 ? 'prep-pill--warn' : 'prep-pill--on'}" id="prep-refuel" title="Refuel outdoor generator (+50% for ₦4,000)">FUEL ${Math.round(this.social.generatorFuel)}%${this.social.generatorFuel < 95 ? ' +TOP UP' : ''}</button>
          </div>
          <div class="prep-action-row">
            <button type="button" class="bc-btn" id="prep-restock">Restock<span class="kb-hint"> (R)</span></button>
            <button type="button" class="bc-btn bc-btn--accent prep-open-btn" id="prep-open">LIFT SHUTTER & OPEN<span class="kb-hint"> (Space)</span></button>
          </div>
        </div>
      </div>
    `;
    this.prepHost.classList.add('open');
    this.syncBottomVisibility();

    this.prepHost.querySelector('#prep-open')?.addEventListener('click', () => this.liftShutterAndStartShift());
    this.prepHost.querySelector('#prep-restock')?.addEventListener('click', () => {
      this.unlockAudio();
      this.startSmartRestock(this.lowestStockCategory());
    });
    this.prepHost.querySelector('#prep-refuel')?.addEventListener('click', () => {
      this.unlockAudio();
      this.refuelGenerator();
    });
    this.prepHost.querySelector('#prep-cycle-stance')?.addEventListener('click', () => {
      this.run.setPriceStance(nextStance);
      saveRun(this.run);
      this.paintMorningPrepDock();
    });
    this.prepHost.querySelector('#prep-cycle-hours')?.addEventListener('click', () => {
      this.run.setTradingHours(nextHours);
      saveRun(this.run);
      this.paintHud();
      this.paintMorningPrepDock();
    });
    this.prepHost.querySelector('#prep-cycle-sup')?.addEventListener('click', () => {
      this.run.setSupplierMode(nextSup);
      saveRun(this.run);
      this.paintMorningPrepDock();
    });
  }

  private syncBottomVisibility(): void {
    const bottom = this.hudEl.querySelector('#bc-bottom') as HTMLElement | null;
    if (!bottom) return;
    const hide =
      this.titleHost.classList.contains('open') ||
      this.prepHost.classList.contains('open') ||
      this.triageHost.classList.contains('open') ||
      this.theatreHost.classList.contains('open');
    bottom.style.display = hide ? 'none' : '';
  }

  private isCategoryLicensed(cat: ShelfCategory): boolean {
    return this.run.productsForShelf(cat).length > 0;
  }

  private lowestStockCategory(): ShelfCategory {
    let best: ShelfCategory = 'analgesic';
    let bestLevel = Infinity;
    for (const meta of SHELF_META) {
      if (!this.isCategoryLicensed(meta.cat)) continue;
      const lvl = this.run.shelfLevels[meta.cat] ?? 0;
      if (lvl < bestLevel) {
        bestLevel = lvl;
        best = meta.cat;
      }
    }
    return best;
  }

  private startSmartRestock(cat: ShelfCategory): void {
    if (!this.isCategoryLicensed(cat)) {
      this.openInvestment();
      return;
    }
    soundFx.playDashWhoosh?.();
    const maxCarry = this.run.carryCapacity;
    const haveForCat = this.carriedCountFor(cat);
    const shelfNeed = Math.max(0, this.run.shelfCapacity - (this.run.shelfLevels[cat] ?? 0));
    let targetCat: ShelfCategory = cat;
    let startPhase: 'to_dock' | 'to_shelf' = 'to_dock';

    if (haveForCat > 0 && (this.carriedCount >= maxCarry || haveForCat >= Math.max(1, shelfNeed))) {
      startPhase = 'to_shelf';
    } else if (this.carriedCount >= maxCarry) {
      const heldCat = this.firstCarriedCategory();
      if (heldCat) {
        targetCat = heldCat;
        startPhase = 'to_shelf';
      }
    }

    this.autoTask = {
      kind: 'restock',
      category: targetCat,
      phase: startPhase,
    };
    this.moveGoal = null;
    this.spawnRoomPop(`RESTOCKING ${targetCat.toUpperCase()}...`, this.stage.player.gx, this.stage.player.gy, '#fbbf24');
  }

  private dispatchGeneratorRun(feedbackIfSteady = false): void {
    if (!this.run.nepaOut || this.run.generatorOn) {
      if (feedbackIfSteady) {
        soundFx.playTap?.();
        const msg = this.run.generatorOn
          ? 'Generator already humming smoothly!'
          : 'NEPA power steady — Generator on standby';
        this.spawnRoomPop(msg, 0.90, 0.50, '#fde68a');
      }
      return;
    }
    const genZone = ROOM_ZONES.find((z) => z.id === 'generator')!;
    const dist = Math.hypot(this.stage.player.gx - genZone.gx, this.stage.player.gy - genZone.gy);
    if (dist <= genZone.radius * 1.4) {
      this.pullGenerator();
    } else {
      soundFx.playDashWhoosh?.();
      this.autoTask = { kind: 'generator', phase: 'to_gen' };
      this.moveGoal = null;
    }
  }

  private tryTriageKey(key: '1' | '2' | '3' | '4'): boolean {
    if (!this.currentPrompt || this.triageSwapGuardSec > 0) return false;
    const front = this.run.queue[0];
    if (!front || front.id !== this.currentPrompt.customerId) {
      this.clearTriageDock();
      return false;
    }
    const opt = this.currentPrompt.options.find((o) => o.key === key);
    if (!opt) return false;
    this.triggerTriageAction(opt.action, front.id, opt.minUnits, opt);
    return true;
  }

  private triggerTriageAction(
    action: TriageAction,
    expectedCustomerId: string,
    minUnits: number,
    opt?: TriageOption
  ): void {
    if (this.triageSwapGuardSec > 0) return;
    const front = this.run.queue[0];
    if (!front || front.id !== expectedCustomerId) {
      this.clearTriageDock();
      return;
    }

    const stock = this.run.shelfLevels[front.category] ?? 0;
    if (minUnits > 0 && stock < minUnits) {
      soundFx.playBuzz?.();
      this.spawnRoomPop(`NEED ${minUnits} ${front.category.toUpperCase()} (HAVE ${stock})!`, 0.48, 0.36, '#f87171');
      if (this.isCategoryLicensed(front.category)) {
        this.startSmartRestock(front.category);
      }
      return;
    }

    const counterZone = ROOM_ZONES.find((z) => z.id === 'counter')!;
    const dist = Math.hypot(this.stage.player.gx - counterZone.gx, this.stage.player.gy - counterZone.gy);
    if (dist > counterZone.radius * 1.35) {
      this.autoTask = {
        kind: 'serve',
        phase: 'to_counter',
        pendingAction: action,
        pendingCustomerId: front.id,
        pendingOption: opt,
      };
      this.moveGoal = null;
      return;
    }

    this.executeTriageNow(action, front.id, opt);
  }

  private executeTriageNow(
    action: TriageAction,
    expectedCustomerId: string,
    opt?: TriageOption
  ): void {
    const front = this.run.queue[0];
    if (!front || front.id !== expectedCustomerId) {
      this.clearTriageDock();
      return;
    }

    const promptSnapshot = this.currentPrompt;
    const isCorrectDiagnosis = opt?.diagnosisMatch === 'correct';
    const isWrongDiagnosis = opt?.diagnosisMatch === 'wrong';
    const isCounsel = promptSnapshot?.scenario === 'counsel_check';
    const isPosBounce = action === 'pos_trust' && Boolean(promptSnapshot?.posWillBounce);
    const loyalty = regularLoyaltyBadge(this.social.regulars[front.name]);
    const tipMult = 1 + (loyalty?.tipBonusPct ?? 0) / 100;

    if (isPosBounce) {
      // Unfamiliar customer's transfer reversed! Stock leaves the shelf, zero cash lands.
      this.run.writeOffShelf(front.category, Math.min(this.run.shelfLevels[front.category] ?? 0, front.items));
      this.run.resolveCounterTriage('decline');
      recordRegularInteraction(this.social, front.name, 'harmed');
      this.streak = 0;
      soundFx.playBuzz?.();
      this.spawnRoomPop(`TRANSFER REVERSED! UNVERIFIED POS BOUNCED!`, 0.48, 0.36, '#f87171');
      this.clearTriageDock();
      this.actionCooldown = 0.22;
      saveRun(this.run);
      saveSocialState(this.social);
      this.paintHud();
      this.paintShelfRack();
      this.paintTriageDock();
      return;
    }

    const offered = isCorrectDiagnosis && !isCounsel
      ? Math.round(front.revenue * this.run.revenueMultiplier * 1.15 * tipMult)
      : action === 'cut_price'
        ? Math.max(200, Math.round(front.revenue * this.run.revenueMultiplier * 0.85))
        : action === 'dispense' && tipMult > 1
          ? Math.round(front.revenue * this.run.revenueMultiplier * tipMult)
          : undefined;

    if (action !== 'decline') {
      this.stage.markCustomerServed(front.id, false);
    }

    const res = this.run.resolveCounterTriage(action, offered);
    if (!res.ok) {
      this.clearTriageDock();
      return;
    }

    if (isCorrectDiagnosis) {
      this.run.adjustTrust(isCounsel ? 3 : 2);
    } else if (isWrongDiagnosis && isCounsel) {
      this.run.adjustTrust(-3);
    }

    // Track Bode Thomas regular memory & human fallout triggers
    if (action === 'decline') {
      recordRegularInteraction(this.social, front.name, isWrongDiagnosis && isCounsel ? 'harmed' : 'declined');
    } else if (action === 'credit') {
      recordRegularInteraction(this.social, front.name, 'credit');
    } else if (action === 'cut_price' || action === 'fractional' || isCorrectDiagnosis) {
      recordRegularInteraction(this.social, front.name, 'kind');
    } else {
      recordRegularInteraction(this.social, front.name, 'served');
    }
    if (action === 'unprescribed_rx_sell' && !this.social.pendingFallout) {
      this.social.pendingFallout = {
        kind: 'unprescribed_rx',
        customerName: front.name,
        dayTriggered: this.run.day,
      };
    }

    const collected = this.run.collectCash();
    const payout = collected > 0 ? collected : res.revenue;

    if (action === 'decline') {
      this.streak = 0;
      soundFx.playBuzz?.();
      const popMsg = isWrongDiagnosis && isCounsel
        ? 'UNSAFE ADVICE! −5 TRUST · PATIENT REFUSED!'
        : isWrongDiagnosis
          ? `WRONG MATCH — NEEDED ${promptSnapshot?.productName.toUpperCase() ?? 'OTHER'}!`
          : res.note;
      this.spawnRoomPop(popMsg, 0.48, 0.38, '#f87171');
    } else {
      this.streak += 1;
      if (action === 'pos_trust' || action === 'pos_hold') {
        soundFx.playPosBeep?.();
      } else {
        soundFx.playCashRegister?.();
      }
      if (this.streak >= 2) {
        soundFx.playComboChime?.(this.streak);
      }
      soundFx.triggerHaptic?.('success');

      const burstColor = isCorrectDiagnosis
        ? '#fbbf24'
        : action === 'unprescribed_rx_sell'
          ? '#f97316'
          : '#34d399';
      this.stage.spawnBurst(0.46, 0.36, burstColor, this.streak >= 3 || isCorrectDiagnosis ? 18 : 12);
      this.stage.spawnCounterSlide(burstColor);
      const streakTag = this.streak >= 2 ? ` · STREAK ×${this.streak}` : '';
      const noteText =
        isCorrectDiagnosis && isCounsel
          ? 'SAFE COUNSEL! +4 TRUST'
          : isCorrectDiagnosis
            ? 'SPOT-ON DIAGNOSIS! +3 TRUST'
            : res.note;
      this.spawnRoomPop(
        payout > 0 ? `+${money(payout)} · ${noteText}${streakTag}` : `${noteText}${streakTag}`,
        0.48,
        0.34,
        isCorrectDiagnosis ? '#fde68a' : action === 'unprescribed_rx_sell' ? '#fb923c' : '#34d399'
      );
    }

    this.clearTriageDock();
    this.actionCooldown = 0.22;
    saveRun(this.run);
    saveSocialState(this.social);
    this.paintHud();
    this.paintShelfRack();
    this.paintTriageDock();

    // Curated Day 1 Opening Shift concludes crisply after 6 served patients!
    if (this.run.day === 1 && this.run.servedToday >= DAY1_OPENING_TARGET && !this.run.ended) {
      this.finishShiftNow();
    }
  }

  private clearTriageDock(): void {
    this.renderedPromptKey = '';
    this.renderedPromptCustomerId = '';
    this.currentPrompt = null;
    this.triageHost.innerHTML = '';
    this.triageHost.classList.remove('open');
    this.syncBottomVisibility();
  }

  private startFreshRun(): void {
    clearSave();
    clearSocialState();
    this.run = StoreRun.create();
    this.social = createSocialState();
    this.streak = 0;
    this.dayElapsedSec = 0;
    this.autoTask = null;
    this.moveGoal = null;
    this.storyShownFor = null;
    this.counterfeitShown = false;
    this.endingPrompted = false;
    this.masChecksToday = 0;
    this.lastAuditDay = 0;
    this.sadeWorkAccum = 0;
    this.clearTriageDock();
    this.closeStoryTheatre();
    this.stage.resetActors();
    this.closeModal();
    this.paintHud();
    this.paintShelfRack();
    saveRun(this.run);
    saveSocialState(this.social);
    this.enterOpeningScene();
  }

  private toggleCamera(): void {
    this.camMode = this.camMode === 'diorama' ? 'closeup' : 'diorama';
    const btn = this.hudEl.querySelector('#bc-cam');
    if (btn) {
      btn.innerHTML = this.camMode === 'diorama' ? ICON_CAM : ICON_ZOOM;
      btn.setAttribute('title', this.camMode === 'diorama' ? 'Camera: Diorama (C)' : 'Camera: Close-Up (C)');
    }
  }

  private toggleMusic(): void {
    const muted = lagosMusic.toggleMute();
    soundFx.isMuted = muted;
    const btn = this.hudEl.querySelector('#bc-music');
    if (btn) {
      btn.innerHTML = muted ? ICON_AUDIO_OFF : ICON_AUDIO_ON;
      btn.setAttribute('title', muted ? 'Audio Muted (M)' : 'Audio On (M)');
    }
  }

  private pullGenerator(): void {
    if (this.social.generatorFuel <= 2) {
      if (this.run.cash >= 4000) {
        this.refuelGenerator();
      } else {
        soundFx.playBuzz?.();
        this.spawnRoomPop('GENERATOR DRY! NEED ₦4,000 PETROL!', 0.88, 0.48, '#f87171');
        return;
      }
    }
    const res = this.run.pullStartGenerator();
    if (!res.ok) return;
    soundFx.playShutter?.();
    soundFx.playChimeSuccess?.();
    this.stage.spawnBurst(0.95, 0.50, '#fbbf24', 18);
    this.spawnRoomPop(`GENERATOR ONLINE! (${Math.round(this.social.generatorFuel)}% fuel)`, 0.92, 0.45, '#fbbf24');
    saveRun(this.run);
    saveSocialState(this.social);
  }

  // ------------------------------------------------------------------ main tick

  private tick(dt: number): void {
    const overlayOpen =
      this.theatreHost.classList.contains('open') || this.titleHost.classList.contains('open');
    if (!this.paused && !overlayOpen) {
      this.actionCooldown = Math.max(0, this.actionCooldown - dt);
      this.triageSwapGuardSec = Math.max(0, this.triageSwapGuardSec - dt);
      if (this.shiftPhase === 'live') {
        this.dayElapsedSec = Math.min(RUN_CONFIG.shiftSeconds, this.dayElapsedSec + dt);
      }

      // 1. Player locomotion (WASD manual vs A* waypoint pathing — works even during Morning Prep!)
      let dirX = 0;
      let dirY = 0;
      if (this.keys['KeyW'] || this.keys['ArrowUp']) dirY -= 1;
      if (this.keys['KeyS'] || this.keys['ArrowDown']) dirY += 1;
      if (this.keys['KeyA'] || this.keys['ArrowLeft']) dirX -= 1;
      if (this.keys['KeyD'] || this.keys['ArrowRight']) dirX += 1;

      const wantSprint = Boolean(
        this.keys['ShiftLeft'] || this.keys['ShiftRight'] || this.autoTask !== null
      );
      const movingInput = dirX !== 0 || dirY !== 0 || this.moveGoal !== null || this.autoTask !== null;
      if (wantSprint && movingInput && this.stamina > 5) {
        this.isSprinting = true;
        this.stamina = Math.max(0, this.stamina - dt * 28);
      } else {
        this.isSprinting = false;
        this.stamina = Math.min(100, this.stamina + dt * (movingInput ? 18 : 38));
      }

      const speed = 0.52 * this.run.speedMultiplier * (this.isSprinting ? 1.48 : 1.0);
      if (dirX !== 0 || dirY !== 0) {
        this.moveGoal = null;
        this.autoTask = null;
        this.stage.clearPlayerPath();
        this.stage.updatePlayerManual(dt, dirX, dirY, speed);
      } else if (this.autoTask) {
        this.stepAutoTask(dt, speed);
      } else if (this.moveGoal) {
        const arrived = this.stage.stepPlayerPath(dt, speed);
        if (arrived) this.moveGoal = null;
      } else {
        this.stage.updatePlayerManual(dt, 0, 0, 0);
      }

      // 2. Advance simulation economy ONLY once the shutter is lifted!
      if (this.shiftPhase === 'live') {
        // Give patients fair reading time while walking to the counter or presenting a clinical consult / Day 1 prompt
        const preFront = this.run.queue[0];
        const preAtCounter = preFront ? this.stage.isFrontCustomerAtCounter(preFront.id) : false;
        const readingClinical =
          this.currentPrompt &&
          preFront &&
          this.currentPrompt.customerId === preFront.id &&
          (this.currentPrompt.scenario === 'symptom_consult' ||
            this.currentPrompt.scenario === 'counsel_check' ||
            this.currentPrompt.scenario === 'rx_dilemma' ||
            this.run.day === 1);

        const events = this.run.tick(dt);
        if (preFront && this.run.queue[0]?.id === preFront.id) {
          if (!preAtCounter) {
            preFront.patience = Math.min(preFront.patienceMax, preFront.patience + dt);
          } else if (readingClinical) {
            preFront.patience = Math.min(preFront.patienceMax, preFront.patience + dt * 0.65);
          }
        }
        let queueMutated = false;
        let dayClosedThisTick = false;
        for (const ev of events) {
          if (ev.type === 'customer_spawned') {
            soundFx.playDoorChime?.();
            queueMutated = true;
          } else if (ev.type === 'customer_served') {
            // Staff automation (Chinedu / Sade) served a customer!
            this.stage.markCustomerServed(ev.customer.id, true);
            this.stage.spawnCounterSlide('#34d399');
            queueMutated = true;
          } else if (ev.type === 'customer_lost') {
            this.streak = 0;
            soundFx.playBuzz?.();
            this.spawnRoomPop(`${ev.customer.name} LEFT!`, 0.72, 0.48, '#f87171');
            queueMutated = true;
          } else if (ev.type === 'credit_repaid') {
            soundFx.playSmsChime?.();
            this.stage.spawnBurst(0.46, 0.36, '#38bdf8', 14);
            this.spawnRoomPop(`CREDIT REPAID! +${money(ev.amount)} (${ev.customerName})`, 0.48, 0.30, '#38bdf8');
          } else if (ev.type === 'rush_window') {
            soundFx.playActSting?.();
            this.spawnRoomPop('LAGOS RUSH HOUR! +15% PAYOUT', 0.48, 0.25, '#fbbf24');
          } else if (ev.type === 'cold_chain_spoiled') {
            soundFx.playBuzz?.();
            this.spawnRoomPop(`COLD-CHAIN SPOILED (−${ev.lost})!`, 0.22, 0.42, '#f87171');
          } else if (ev.type === 'day_ended') {
            dayClosedThisTick = true;
            this.dayElapsedSec = 0;
            this.shiftPhase = 'prep';
            this.autoTask = null;
            this.clearTriageDock();
            saveRun(this.run);
            this.openDayReport(ev.report);
            queueMutated = true;
          } else if (ev.type === 'nepa_out') {
            soundFx.playShutter?.();
            this.spawnRoomPop('NEPA OUT! START GENERATOR (G)', 0.52, 0.34, '#ef4444');
          }
        }
        if (queueMutated && !dayClosedThisTick) {
          this.paintTriageDock();
          this.paintShelfRack();
        }

        // 2b. Generator fuel drain during NEPA blackout
        if (this.run.nepaOut && this.run.generatorOn) {
          this.social.generatorFuel = Math.max(0, this.social.generatorFuel - dt * 4.5);
          if (this.social.generatorFuel <= 0) {
            this.spawnRoomPop('GENERATOR SPUTTERED DRY! REFUEL (G)!', 0.84, 0.46, '#ef4444');
            // Let fridge resume warming until player refuels & pulls again
            (this.run.state as { generatorOn: boolean }).generatorOn = false;
          }
        }

        // 2c. Sade's active shift duty (Counter Assist / Auto-Restock / Queue Calm)
        this.tickSadeDuty(dt);

        // 2d. Real shift closing time! Never freeze at closing hour.
        if (this.dayElapsedSec >= RUN_CONFIG.shiftSeconds && !this.run.ended) {
          this.finishShiftNow();
        }
      }

      // 3. Check proximity zones (manual dock / shelf / generator)
      this.handleZones();

      // 4. Story Theatre, Hands-On Counterfeit MAS Inspection, Human Fallout, Live Board Audits & Finale triggers
      const noOverlay =
        !this.modalHost.classList.contains('open') &&
        !this.theatreHost.classList.contains('open') &&
        !this.titleHost.classList.contains('open');
      if (noOverlay) {
        const beat = this.run.pendingStory;
        if (beat && this.storyShownFor !== beat.id) {
          this.storyShownFor = beat.id;
          this.openStoryModal(beat);
        } else if (this.run.counterfeitCrate && !this.counterfeitShown) {
          this.counterfeitShown = true;
          this.openCounterfeitModal(this.run.counterfeitCrate);
        } else if (
          this.shiftPhase === 'live' &&
          this.social.pendingFallout &&
          this.run.day > this.social.pendingFallout.dayTriggered &&
          this.run.servedToday >= 1
        ) {
          this.openHumanFalloutConfrontation();
        } else if (
          this.shiftPhase === 'live' &&
          (this.run.day === 15 || this.run.day === 25) &&
          this.run.servedToday >= 3 &&
          this.lastAuditDay < this.run.day &&
          !this.run.ended
        ) {
          this.lastAuditDay = this.run.day;
          this.openLiveBoardAudit();
        } else if (this.run.needsEndingDecision && !this.endingPrompted) {
          this.endingPrompted = true;
          this.openEndingChoice();
        }
      }
      if (!this.run.counterfeitCrate) this.counterfeitShown = false;
    }

    // 5. Sync illustrated customers & render multi-layered 2.5D diorama
    this.stage.syncQueue(this.run.queue, this.paused || overlayOpen ? 0 : dt);
    const dayProgress = Math.max(
      this.dayElapsedSec / RUN_CONFIG.shiftSeconds,
      (this.run.servedToday / Math.max(1, this.run.dailyQuota)) * 0.4
    );
    const cap = Math.max(1, this.run.shelfCapacity);
    const shelfRatios: Partial<Record<ShelfCategory, number>> = {};
    for (const m of SHELF_META) {
      if (this.isCategoryLicensed(m.cat)) {
        shelfRatios[m.cat] = (this.run.shelfLevels[m.cat] ?? 0) / cap;
      }
    }
    this.stage.updateAndRender(dt, {
      dayProgress: Math.min(1, dayProgress),
      rainy: isRainyDay(this.run.day),
      nepaOut: this.run.nepaOut,
      generatorOn: this.run.generatorOn,
      rushActive: this.run.state.rushActive || this.run.rushWindowRemaining > 0,
      activeZoneId: this.activeZoneId,
      hoveredZoneId: this.hoveredZoneId,
      moveGoal: this.moveGoal,
      playerCarriedCount: this.carriedCount,
      playerSprinting: this.isSprinting,
      camZoomMode: this.camMode,
      viewportInsets: this.computeViewportInsets(),
      shutterClosed: this.shiftPhase !== 'live',
      rivalOpen: this.run.rivalOpen,
      shelfRatios,
      fridgeTemp: this.run.fridgeTemp,
      storyVisitor: this.activeStoryVisitor,
      storySpeaker: this.activeStorySpeaker,
    });

    this.hudAccum += dt;
    if (this.hudAccum >= 0.12) {
      this.hudAccum = 0;
      this.paintHud();
      this.paintShelfRack();
      this.paintTriageDock();
    }
  }

  private computeViewportInsets(): StageViewportInsets {
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    const isPortrait = vw <= 640 && vh > vw;
    const isShortLandscape = vh <= 500 && vw > vh;
    if (!isPortrait && !isShortLandscape) {
      return { top: 0, right: 0, bottom: 0, left: 0 };
    }

    const topEl = this.hudEl.querySelector('.bc-top') as HTMLElement | null;
    const top = topEl ? Math.max(0, Math.ceil(topEl.getBoundingClientRect().bottom)) : isPortrait ? 78 : 40;

    if (isPortrait) {
      // Reserve the lower thumb console deck cleanly so the upper stage never overlaps cards or shelf pills
      const dockEl = this.hudEl.querySelector('.bc-dock-zone') as HTMLElement | null;
      const rackEl = this.rackHost;
      const theatreCard = this.theatreHost.classList.contains('open')
        ? (this.theatreHost.querySelector('.st-card') as HTMLElement | null)
        : null;
      let bottomTop = vh;
      if (dockEl) bottomTop = Math.min(bottomTop, dockEl.getBoundingClientRect().top);
      if (rackEl && rackEl.getBoundingClientRect().height > 0) {
        bottomTop = Math.min(bottomTop, rackEl.getBoundingClientRect().top);
      }
      if (theatreCard && theatreCard.getBoundingClientRect().height > 0) {
        bottomTop = Math.min(bottomTop, theatreCard.getBoundingClientRect().top);
      }
      const bottom = Math.max(0, Math.min(Math.round(vh * 0.62), Math.ceil(vh - bottomTop)));
      return { top, right: 0, bottom, left: 0 };
    }

    // Mobile Landscape: frame the diorama cleanly inside the left-center window beside any open right-thumb panel
    let right = 0;
    const sidePanel =
      (this.theatreHost.classList.contains('open')
        ? (this.theatreHost.querySelector('.st-card') as HTMLElement | null)
        : null) ??
      (this.triageHost.classList.contains('open')
        ? (this.triageHost.querySelector('.triage-tray') as HTMLElement | null)
        : null) ??
      (this.prepHost.classList.contains('open')
        ? (this.prepHost.querySelector('.prep-ribbon') as HTMLElement | null)
        : null);
    if (sidePanel) {
      const r = sidePanel.getBoundingClientRect();
      if (r.width > 0 && r.left > vw * 0.45) {
        right = Math.max(0, Math.min(Math.round(vw * 0.48), Math.ceil(vw - r.left)));
      }
    }
    return { top, right, bottom: 0, left: 0 };
  }

  private tickSadeDuty(dt: number): void {
    if (this.run.ended) return;
    if (this.social.sadeRole === 'calm') {
      for (const c of this.run.queue) {
        c.patience = Math.min(c.patienceMax, c.patience + dt * 0.38);
      }
      return;
    }

    this.sadeWorkAccum += dt;
    if (this.social.sadeRole === 'restock' && this.sadeWorkAccum >= 7.5) {
      this.sadeWorkAccum = 0;
      const lowCat = this.lowestStockCategory();
      if ((this.run.shelfLevels[lowCat] ?? 0) < this.run.shelfCapacity && this.run.cash >= 15_000) {
        const prods = this.run.productsForShelf(lowCat);
        const prod = prods[0];
        if (prod && this.run.state.carriedBoxes.length < this.run.carryCapacity) {
          const loaded = this.run.loadBox(prod.id);
          if (loaded.ok) {
            const stocked = this.run.stockShelf(lowCat);
            if (stocked.ok) {
              this.stage.spawnBurst(0.32, 0.24, '#38bdf8', 6);
              this.spawnRoomPop(`SADE STOCKED ${lowCat.toUpperCase()}`, 0.34, 0.22, '#38bdf8');
              this.paintShelfRack();
            }
          }
        }
      }
    } else if (this.social.sadeRole === 'counter' && this.sadeWorkAccum >= 11 && this.run.day >= 2) {
      // On Days 2+, if a line builds up (2+ customers), Sade helps serve the back-up customer!
      if (this.run.queue.length >= 2) {
        this.sadeWorkAccum = 0;
        const front = this.run.queue[0];
        if (front && (this.run.shelfLevels[front.category] ?? 0) >= front.items) {
          const served = this.run.serveFront(true);
          if (served.ok && served.customer) {
            this.stage.markCustomerServed(served.customer.id, true);
            this.stage.spawnCounterSlide('#34d399');
            this.spawnRoomPop(`SADE SERVED ${served.customer.name} (+${money(served.revenue ?? 0)})`, 0.40, 0.26, '#34d399');
            this.clearTriageDock();
            this.paintHud();
            this.paintShelfRack();
          }
        }
      }
    }
  }

  private ensureTaskPath(task: AutoTask, key: string, gx: number, gy: number): void {
    if (task.pathSetForPhase !== key) {
      task.pathSetForPhase = key;
      this.stage.setPlayerDestination(gx, gy);
    }
  }

  private stepAutoTask(dt: number, speed: number): void {
    const task = this.autoTask;
    if (!task) return;

    if (task.kind === 'generator') {
      const gz = ROOM_ZONES.find((z) => z.id === 'generator')!;
      this.ensureTaskPath(task, 'gen', gz.gx, gz.gy);
      if (this.stage.stepPlayerPath(dt, speed)) {
        this.pullGenerator();
        this.autoTask = null;
      }
      return;
    }

    if (task.kind === 'serve') {
      const cz = ROOM_ZONES.find((z) => z.id === 'counter')!;
      this.ensureTaskPath(task, 'serve', cz.gx, cz.gy);
      if (this.stage.stepPlayerPath(dt, speed)) {
        const act = task.pendingAction;
        const cid = task.pendingCustomerId;
        const opt = task.pendingOption;
        this.autoTask = null;
        if (act && cid && this.run.queue[0]?.id === cid) {
          this.executeTriageNow(act, cid, opt);
        }
      }
      return;
    }

    // Smart Restock via real obstacle-free A* waypoint path: Dock -> Shelf -> Counter!
    const cat = task.category ?? 'analgesic';
    const maxCarry = this.run.carryCapacity;
    const shelfNeed = Math.max(0, this.run.shelfCapacity - (this.run.shelfLevels[cat] ?? 0));
    const carriedForCat = this.carriedCountFor(cat);
    const dockCooldown = Math.max(0.03, 0.11 / this.run.dockRateMultiplier);

    if (task.phase === 'to_dock') {
      const dock = ROOM_ZONES.find((z) => z.id === 'dock')!;
      this.ensureTaskPath(task, 'to_dock', dock.gx, dock.gy);
      if (this.stage.stepPlayerPath(dt, speed)) {
        const targetLoad = Math.min(maxCarry, Math.max(1, shelfNeed));
        if (carriedForCat < targetLoad && this.carriedCount < maxCarry) {
          if (this.actionCooldown <= 0) {
            const prods = this.run.productsForShelf(cat);
            const chosen = prods[0] ?? this.run.pickDockProduct();
            if (chosen) {
              const loaded = this.run.loadBox(chosen.id);
              if (loaded.ok) {
                soundFx.playStackSnap?.();
                this.stage.spawnBurst(dock.gx, dock.gy, '#fbbf24', 5);
                this.spawnRoomPop(`+1 ${cat.toUpperCase()}`, dock.gx, dock.gy, '#fbbf24');
                this.actionCooldown = dockCooldown;
              } else if (this.carriedCountFor(cat) > 0) {
                task.phase = 'to_shelf';
              } else if (loaded.reason === 'capacity' && this.firstCarriedCategory()) {
                task.category = this.firstCarriedCategory()!;
                task.phase = 'to_shelf';
              } else {
                this.spawnRoomPop(
                  loaded.reason === 'cash' ? 'NOT ENOUGH CASH FOR STOCK!' : `${cat.toUpperCase()} SHELF FULL`,
                  dock.gx,
                  dock.gy,
                  '#f87171'
                );
                this.autoTask = null;
              }
            }
          }
        } else if (carriedForCat > 0) {
          task.phase = 'to_shelf';
        } else if (this.firstCarriedCategory()) {
          task.category = this.firstCarriedCategory()!;
          task.phase = 'to_shelf';
        } else {
          task.phase = 'to_counter';
        }
      }
    } else if (task.phase === 'to_shelf') {
      const meta = SHELF_META.find((m) => m.cat === cat)!;
      const sz = ROOM_ZONES.find((z) => z.id === meta.zoneId)!;
      this.ensureTaskPath(task, `to_shelf_${cat}`, sz.gx, sz.gy);
      if (this.stage.stepPlayerPath(dt, speed)) {
        if (this.carriedCountFor(cat) > 0) {
          if (this.actionCooldown <= 0) {
            const res = this.run.stockShelf(cat);
            if (res.ok) {
              soundFx.playPillRattle?.();
              this.stage.spawnBurst(sz.gx, sz.gy, meta.color, 7);
              this.spawnRoomPop(`STOCKED ${meta.short}!`, sz.gx, sz.gy, meta.color);
              this.actionCooldown = 0.09;
            } else {
              task.phase = 'to_counter';
            }
          }
        } else {
          task.phase = 'to_counter';
        }
      }
    } else if (task.phase === 'to_counter') {
      const cz = ROOM_ZONES.find((z) => z.id === 'counter')!;
      this.ensureTaskPath(task, 'to_counter', cz.gx, cz.gy);
      if (this.stage.stepPlayerPath(dt, speed)) {
        this.autoTask = null;
      }
    }
  }

  private handleZones(): void {
    const px = this.stage.player.gx;
    const py = this.stage.player.gy;
    let activeZone: string | null = null;
    let bestDist = Infinity;

    for (const z of ROOM_ZONES) {
      const d = Math.hypot(px - z.gx, py - z.gy);
      if (d <= z.radius && d < bestDist) {
        bestDist = d;
        activeZone = z.id;
      }
    }
    this.activeZoneId = activeZone;
    if (this.autoTask || !activeZone || this.actionCooldown > 0) return;

    if (activeZone === 'dock') {
      if (this.carriedCount < this.run.carryCapacity) {
        const prod = this.run.pickDockProduct();
        if (prod) {
          const loaded = this.run.loadBox(prod.id);
          if (loaded.ok) {
            soundFx.playStackSnap?.();
            this.stage.spawnBurst(px, py, '#fbbf24', 5);
            this.spawnRoomPop(`+1 ${shelfCategoryOf(prod).toUpperCase()}`, px, py, '#fbbf24');
            this.actionCooldown = Math.max(0.05, 0.24 / this.run.dockRateMultiplier);
          }
        }
      }
    } else if (activeZone.startsWith('shelf_')) {
      const zone = ROOM_ZONES.find((z) => z.id === activeZone)!;
      const cat = zone.category!;
      if (this.carriedCountFor(cat) > 0) {
        const res = this.run.stockShelf(cat);
        if (res.ok) {
          soundFx.playPillRattle?.();
          this.stage.spawnBurst(px, py, zone.color, 7);
          this.spawnRoomPop(`STOCKED ${cat.toUpperCase()}`, px, py, '#38bdf8');
          this.actionCooldown = 0.20;
        }
      }
    } else if (activeZone === 'generator' && this.run.nepaOut && !this.run.generatorOn) {
      this.pullGenerator();
      this.actionCooldown = 1.0;
    }
  }

  private spawnRoomPop(text: string, gx: number, gy: number, color: string): void {
    const pt = this.stage.roomToScreen(gx, gy, 0.20);
    const activeCount = this.popLayer.children.length;
    const staggerY = (activeCount % 3) * 28;
    const el = document.createElement('div');
    el.className = 'pop-tag';
    el.textContent = text;
    el.style.color = color;
    el.style.left = `${pt.x}px`;
    el.style.top = `${Math.max(92, pt.y - staggerY)}px`;
    this.popLayer.appendChild(el);
    window.setTimeout(() => el.remove(), 1450);
  }

  private paintHud(): void {
    const r = this.run;
    const set = (sel: string, val: string) => {
      const el = this.hudEl.querySelector(sel);
      if (el && el.textContent !== val) el.textContent = val;
    };
    set('#bc-cash', compact(r.cash));
    set('#bc-debt', compact(r.debt));
    set('#bc-day', `${r.day} / ${RUN_CONFIG.seasonLength}`);
    set('#bc-trust', `${Math.round(r.trust)}`);
    const targetServed = r.day === 1 ? DAY1_OPENING_TARGET : r.dailyQuota;
    set('#bc-served', `${r.servedToday} / ${targetServed}`);
    const carryPart = this.carriedCount > 0 ? ` · CARRY: ${this.carriedCount}/${r.carryCapacity}` : '';
    set('#bc-queue-hint', `QUEUE: ${r.queue.length}${carryPart}`);

    const sadeBtn = this.hudEl.querySelector('#bc-sade-role') as HTMLElement | null;
    if (sadeBtn) {
      const lbl =
        this.social.sadeRole === 'counter'
          ? 'SADE: COUNTER'
          : this.social.sadeRole === 'restock'
            ? 'SADE: RESTOCK'
            : 'SADE: CALM QUEUE';
      if (sadeBtn.textContent !== lbl) sadeBtn.textContent = lbl;
    }

    const fuelEl = this.hudEl.querySelector('#bc-fuel') as HTMLElement | null;
    if (fuelEl) {
      const showFuel = r.nepaOut || this.social.generatorFuel < 45;
      fuelEl.style.display = showFuel ? 'inline-flex' : 'none';
      if (showFuel) {
        fuelEl.textContent = `FUEL ${Math.round(this.social.generatorFuel)}%`;
        fuelEl.classList.toggle('bc-pill--danger', this.social.generatorFuel < 20);
      }
    }

    const closeBtn = this.hudEl.querySelector('#bc-close-day') as HTMLElement | null;
    if (closeBtn) {
      const canClose = this.shiftPhase === 'live' && r.servedToday >= 4 && !r.ended;
      closeBtn.style.display = canClose ? 'inline-flex' : 'none';
    }

    // Monotonic Lagos trading clock synced to today's trading hours
    const hoursSpec = r.tradingHoursSpec;
    const clk = formatLagosClock(
      this.dayElapsedSec / RUN_CONFIG.shiftSeconds,
      hoursSpec.opensAt,
      hoursSpec.closesAt
    );
    set('#bc-clock', `${clk.time} · ${clk.period}`);

    const streakEl = this.hudEl.querySelector('#bc-streak') as HTMLElement | null;
    if (streakEl) {
      streakEl.style.display = this.streak >= 2 ? 'inline-flex' : 'none';
      if (this.streak >= 2) streakEl.textContent = `STREAK ×${this.streak}`;
    }

    const rushEl = this.hudEl.querySelector('#bc-rush') as HTMLElement | null;
    if (rushEl) {
      const isRush = r.state.rushActive || r.rushWindowRemaining > 0;
      rushEl.style.display = isRush ? 'inline-flex' : 'none';
    }

    const fridgeEl = this.hudEl.querySelector('#bc-fridge') as HTMLElement | null;
    if (fridgeEl) {
      const showFridge = r.nepaOut || r.fridgeTemp > 4.6;
      fridgeEl.style.display = showFridge ? 'inline-flex' : 'none';
      if (showFridge) {
        fridgeEl.textContent = `FRIDGE ${r.fridgeTemp.toFixed(1)}°C${r.nepaOut && !r.generatorOn ? ' ↑' : ''}`;
        fridgeEl.classList.toggle('bc-pill--danger', r.fridgeTemp >= 6.5);
      }
    }

    const nepaBtn = this.hudEl.querySelector('#bc-nepa') as HTMLElement | null;
    if (nepaBtn) {
      nepaBtn.style.display = r.nepaOut && !r.generatorOn ? 'inline-flex' : 'none';
    }

    let obj = 'Patients are walking in from Bode Thomas';
    const front = r.queue[0];
    if (this.shiftPhase === 'opening') {
      obj = 'Sade is speaking at the counter — press Space or choose a response';
    } else if (this.shiftPhase === 'prep') {
      obj = 'Morning Prep: top up shelves (R), set pricing/hours, then LIFT SHUTTER (Space)!';
    } else if (r.nepaOut && !r.generatorOn) {
      obj = 'NEPA blackout! Click the orange generator or press G before fridge spoils!';
    } else if (this.autoTask?.kind === 'restock') {
      obj = `Smart-restocking ${this.autoTask.category?.toUpperCase()} shelf...`;
    } else if (front && (r.shelfLevels[front.category] ?? 0) === 0) {
      obj = `${front.name} needs ${front.category.replace('_', ' ')} — press R or click bay to auto-restock!`;
    } else if (front && this.stage.isFrontCustomerAtCounter(front.id)) {
      obj = `Consult ${front.name} at the counter`;
    } else if (front) {
      obj = `${front.name} is walking in through the gate...`;
    } else {
      obj = 'Restock a shelf bay before the next patient arrives';
    }
    set('#bc-obj-text', obj);
  }

  private paintShelfRack(): void {
    const cap = this.run.shelfCapacity;
    const licensedMetas = SHELF_META.filter((m) => this.isCategoryLicensed(m.cat));
    const lockedCount = SHELF_META.length - licensedMetas.length;

    const baysHtml = licensedMetas
      .map((m) => {
        const count = this.run.shelfLevels[m.cat] ?? 0;
        const pct = Math.min(100, Math.round((count / Math.max(1, cap)) * 100));
        const stateCls = count === 0 ? 'empty' : count <= 3 ? 'low' : 'ok';
        return `
        <button type="button" class="rack-bay rack-bay--${stateCls}" data-restock="${m.cat}" title="Click to auto-restock ${m.label}">
          <div class="rack-top">
            <span class="rack-dot" style="background:${m.color}"></span>
            <span class="rack-name">${m.short}</span>
            <span class="rack-num">${count}/${cap}</span>
          </div>
          <div class="rack-bar"><div class="rack-fill" style="width:${pct}%;background:${m.color}"></div></div>
        </button>
      `;
      })
      .join('');

    const unlockHtml =
      lockedCount > 0
        ? `<button type="button" class="rack-bay rack-bay--unlock" id="rack-unlock-btn" title="Unlock more medicine bays in Invest (I)">+ ${lockedCount} LOCKED · INVEST</button>`
        : '';

    const html = baysHtml + unlockHtml;
    if (this.rackHost.dataset.sig !== html) {
      this.rackHost.dataset.sig = html;
      this.rackHost.innerHTML = html;
      this.rackHost.querySelectorAll<HTMLButtonElement>('[data-restock]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.unlockAudio();
          this.startSmartRestock(btn.dataset.restock as ShelfCategory);
        });
      });
      this.rackHost.querySelector('#rack-unlock-btn')?.addEventListener('click', () => {
        this.unlockAudio();
        this.openInvestment();
      });
    }
  }

  private paintTriageDock(): void {
    const front = this.run.queue[0];
    if (this.shiftPhase !== 'live' || !front || !this.stage.isFrontCustomerAtCounter(front.id)) {
      if (this.renderedPromptKey !== '') {
        this.clearTriageDock();
      }
      return;
    }

    const stock = this.run.shelfLevels[front.category] ?? 0;
    const patPct = Math.max(0, Math.min(100, Math.round((front.patience / Math.max(1, front.patienceMax)) * 100)));
    // Include exact stock, itemsNeeded, and revenueMultiplier in render key so partial-stock & pricing updates reflect instantly!
    const stockState = stock === 0 ? 'zero' : stock < front.items ? `low_${stock}` : 'ok';
    const key = `${front.id}:${stockState}:${this.run.revenueMultiplier.toFixed(2)}`;

    if (this.renderedPromptKey !== key) {
      if (this.renderedPromptCustomerId !== '' && this.renderedPromptCustomerId !== front.id) {
        this.triageSwapGuardSec = 0.35;
      }
      this.renderedPromptKey = key;
      this.renderedPromptCustomerId = front.id;
      const regProfile = this.social.regulars[front.name];
      const loyalty = regularLoyaltyBadge(regProfile);
      const prompt = buildTriagePrompt(front, this.run.revenueMultiplier, {
        enableSymptomConsult: true,
        enableCounselCheck: true,
        isTrustedRegular: Boolean(loyalty?.isTrustedForPos),
        regularBadge: loyalty?.label,
        day1Step: this.run.day === 1 ? this.run.servedToday : undefined,
      });
      this.currentPrompt = prompt;
      const needsRestock = stock < prompt.itemsNeeded;

      this.triageHost.innerHTML = `
        <div class="triage-tray">
          <div class="triage-tray-top">
            <div class="triage-tray-who">
              <span class="triage-badge triage-badge--${prompt.scenario}">${prompt.scenarioBadge}</span>
              ${prompt.regularBadge ? `<span class="triage-regular-pill">${prompt.regularBadge}</span>` : ''}
              <span class="triage-name">${front.name}</span>
              <span class="triage-quote-inline">“${prompt.quote}”</span>
            </div>
            <div class="triage-req">
              <b>${prompt.hideProductInHeader ? 'Clinical Consult' : prompt.productName}</b>
              <span>${prompt.hideProductInHeader ? `${prompt.itemsNeeded}× dose` : prompt.unitDesc} · <span class="triage-stock" style="color:${needsRestock ? '#f87171' : '#34d399'}">Stock: ${stock}</span></span>
            </div>
          </div>
          <div class="triage-pat-track"><div class="triage-pat-fill" id="triage-pat-fill" style="width:${patPct}%"></div></div>
          ${
            prompt.rxSlip
              ? `<div class="rx-slip rx-slip--inline">
                   <span class="rx-slip-flag">${prompt.rxSlip.dateLabel}</span>
                   <span><b>${prompt.rxSlip.doctor}</b> (${prompt.rxSlip.clinic}) — ${prompt.rxSlip.issue}</span>
                 </div>`
              : ''
          }
          <div class="triage-opts-grid">
            ${
              needsRestock && this.isCategoryLicensed(prompt.category)
                ? `<button type="button" class="triage-opt triage-opt--restock" id="triage-restock">
                     <span class="triage-key">R</span>
                     <span class="triage-opt-body"><b>Auto-Restock ${prompt.category.replace('_', ' ').toUpperCase()}</b><span>Need ${prompt.itemsNeeded} on shelf</span></span>
                   </button>`
                : ''
            }
            ${prompt.options
              .map((o, idx) => {
                const blocked = o.minUnits > 0 && stock < o.minUnits;
                const subTag = blocked ? `Need ${o.minUnits} (have ${stock})` : o.tag;
                return `
              <button type="button" class="triage-opt triage-opt--${o.tone}" data-triage="${o.action}" data-cid="${front.id}" data-min="${o.minUnits}" data-opt-idx="${idx}" ${blocked ? 'disabled' : ''}>
                <span class="triage-key">${o.key}</span>
                <span class="triage-opt-body"><b>${o.label}</b><span>${subTag}</span></span>
              </button>`;
              })
              .join('')}
          </div>
        </div>
      `;
      this.triageHost.classList.add('open');
      this.syncBottomVisibility();

      this.triageHost.querySelector('#triage-restock')?.addEventListener('click', () => {
        this.unlockAudio();
        this.startSmartRestock(front.category);
      });
      this.triageHost.querySelectorAll<HTMLButtonElement>('[data-triage]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.unlockAudio();
          const idx = Number(btn.dataset.optIdx ?? -1);
          const opt = idx >= 0 ? this.currentPrompt?.options[idx] : undefined;
          this.triggerTriageAction(
            btn.dataset.triage as TriageAction,
            btn.dataset.cid!,
            Number(btn.dataset.min || 0),
            opt
          );
        });
      });
    } else {
      const fill = this.triageHost.querySelector('#triage-pat-fill') as HTMLElement | null;
      if (fill) {
        fill.style.width = `${patPct}%`;
        fill.style.background = patPct > 45 ? '#34d399' : patPct > 22 ? '#fbbf24' : '#f87171';
      }
    }
  }

  // ------------------------------------------------------------------ modals

  private openModal(html: string, blocking = false): void {
    this.paused = true;
    this.blockingModal = blocking;
    this.modalHost.innerHTML = `<div class="sim-modal">${html}</div>`;
    this.modalHost.classList.add('open');
  }

  private closeModal(): void {
    this.cleanupMas?.();
    this.cleanupMas = null;
    this.paused = false;
    this.blockingModal = false;
    if (!this.theatreHost.classList.contains('open')) {
      this.activeStoryVisitor = null;
      this.activeStorySpeaker = null;
    }
    this.modalHost.classList.remove('open');
    this.modalHost.innerHTML = '';
    if (this.returnToPrepAfterModal) {
      this.returnToPrepAfterModal = false;
      if (!this.run.needsEndingDecision && !this.run.ended) {
        this.enterMorningPrep();
      }
    }
  }

  private openStoryTheatreBeat(beat: StoryBeat, onResolved: (choiceId: string) => void): void {
    this.cleanupTheatre?.();
    this.activeStorySpeaker = beat.speaker;
    this.activeStoryVisitor = visitorPlacementFor(beat.speaker);
    this.theatreHost.classList.add('open');
    this.syncBottomVisibility();
    soundFx.playActSting?.();
    const turns = buildDialogueTurns(beat, {
      day: this.run.day,
      debt: this.run.debt,
      trust: this.run.trust,
      clues: this.run.clues,
      sadePromise: this.run.storyFlag('sadePromise'),
      collectorPaid: this.run.storyFlag('collectorPaid'),
      rivalOpen: this.run.rivalOpen,
      agencyRaidCompleted: this.run.agencyRaidCompleted,
    });
    this.cleanupTheatre = mountStoryTheatre(
      this.theatreHost,
      beat,
      (choiceId) => {
        this.closeStoryTheatre();
        onResolved(choiceId);
      },
      turns
    );
  }

  private closeStoryTheatre(): void {
    this.cleanupTheatre?.();
    this.cleanupTheatre = null;
    this.theatreHost.classList.remove('open');
    this.theatreHost.innerHTML = '';
    this.activeStoryVisitor = null;
    this.activeStorySpeaker = null;
    this.syncBottomVisibility();
  }

  private openStoryModal(beat: StoryBeat): void {
    this.openStoryTheatreBeat(beat, (choiceId) => {
      applyStoryChoiceToCast(this.social, beat.id, choiceId);
      this.run.ackStory(beat.id, choiceId);
      // If Day 24 sting fired with <3 clues, give the player a tense emergency lead (fresh Dele drop!)
      if (beat.id === 'agency_sting' && choiceId === 'launch_sting' && this.run.clues < 3) {
        (this.run.state as { counterfeitCrate?: { productId: string; unitCost: number; day: number } | null }).counterfeitCrate = {
          productId: 'prd_malaguard_forte',
          unitCost: 900,
          day: this.run.day,
        };
        this.spawnRoomPop('DANJUMA TIP: DELE’S VAN JUST PULLED UP!', 0.46, 0.34, '#38bdf8');
      }
      saveRun(this.run);
      saveSocialState(this.social);
      this.stage.spawnBurst(0.46, 0.36, '#fbbf24', 12);
      this.paintHud();
      this.paintShelfRack();
      if (this.shiftPhase === 'prep') this.paintMorningPrepDock();
    });
  }

  private openHumanFalloutConfrontation(): void {
    const f = this.social.pendingFallout;
    if (!f) return;
    this.social.pendingFallout = null;
    this.social.falloutCount += 1;
    const isFake = f.kind === 'counterfeit';
    const falloutBeat: StoryBeat = {
      id: `fallout_${this.social.falloutCount}`,
      act: this.run.act,
      day: this.run.day,
      speaker: 'sade',
      speakerName: 'Sade',
      kicker: `BODE THOMAS FALLOUT · DAY ${this.run.day}`,
      title: isFake
        ? `${f.customerName} returns holding crumbled chalk tablets`
        : `${f.customerName} had a severe reaction to unprescribed Rx`,
      body: isFake
        ? [
            `“Pharmacist! My child’s fever didn’t break all night — I broke open the tablet from your counter and it crumbled like chalk!”`,
            `Sade whispers quietly: “That came from Dele’s cheap carton, Chris. The whole queue is listening.”`,
          ]
        : [
            `“That strong antibiotic you sold me without a doctor’s paper sent me straight to Randle clinic with rashes!”`,
            `Sade looks down at the register. “Make it right now, Christiana — before Bode Thomas stops trusting this counter.”`,
          ],
      choices: [
        {
          id: 'refund_make_right',
          label: 'Refund ₦8,000 & replace with verified stock honestly',
          hint: '−₦8,000 cash · −2 Trust (limits street damage)',
        },
        {
          id: 'deny_it',
          label: 'Deny responsibility and protect the till',
          hint: 'Keep cash · −10 Trust · regular turns hostile',
        },
      ],
    };

    this.openStoryTheatreBeat(falloutBeat, (choiceId) => {
      if (choiceId === 'refund_make_right') {
        const refund = Math.min(8000, this.run.cash);
        this.run.spendCash(refund);
        this.run.adjustTrust(-2);
        recordRegularInteraction(this.social, f.customerName, 'kind');
        adjustCastStanding(this.social, 'sade', 2, 'Took responsibility honestly when a bad pack hurt a patient.');
        this.spawnRoomPop('REFUNDED & REPLACED HONESTLY · −2 TRUST', 0.48, 0.34, '#fbbf24');
      } else {
        this.run.adjustTrust(-10);
        recordRegularInteraction(this.social, f.customerName, 'harmed');
        adjustCastStanding(this.social, 'sade', -4, 'Denied responsibility when a patient came back harmed.');
        soundFx.playBuzz?.();
        this.spawnRoomPop('STREET OUTRAGE! −10 TRUST', 0.48, 0.34, '#f87171');
      }
      saveRun(this.run);
      saveSocialState(this.social);
      this.paintHud();
    });
  }

  private openCounterfeitModal(crate: { productId: string; unitCost: number }): void {
    this.activeStorySpeaker = 'dele';
    this.activeStoryVisitor = visitorPlacementFor('dele');
    const carton = buildMasCarton({
      productId: crate.productId,
      unitCost: crate.unitCost,
      day: this.run.day,
      isCounterfeit: true,
    });
    this.openModal('', true);
    const modalBox = this.modalHost.querySelector('.sim-modal') as HTMLElement;
    soundFx.playActSting?.();
    this.cleanupMas = mountMasInspector(modalBox, carton, this.run.clues, {
      onScratchFeedback: () => soundFx.playTap?.(),
      onRefuse: (scratched) => {
        this.run.resolveCounterfeitCrate('refuse');
        if (scratched) this.run.adjustTrust(1);
        saveRun(this.run);
        soundFx.playChimeSuccess?.();
        this.stage.spawnBurst(0.22, 0.58, '#38bdf8', 16);
        this.spawnRoomPop(
          scratched ? `MAS FAKE LOGGED! CLUE ${this.run.clues}/3 · +3 TRUST` : `REFUSED CARTON · CLUE ${this.run.clues}/3`,
          0.26,
          0.52,
          '#38bdf8'
        );
        this.closeModal();
        this.paintHud();
      },
      onAccept: () => {
        this.run.resolveCounterfeitCrate('accept');
        adjustCastStanding(this.social, 'dele', 4, 'Quietly shelved his cut-price carton.');
        adjustCastStanding(this.social, 'danjuma', -4, 'Accepted unverified cut-price cartons.');
        this.social.pendingFallout = {
          kind: 'counterfeit',
          customerName: 'Mama Ngozi',
          dayTriggered: this.run.day,
        };
        saveRun(this.run);
        saveSocialState(this.social);
        soundFx.playBuzz?.();
        this.spawnRoomPop('SHELVED CUT-PRICE STOCK · FALLOUT RISK!', 0.26, 0.52, '#f97316');
        this.closeModal();
        this.paintHud();
        this.paintShelfRack();
      },
    });
  }

  private openSpotMasCheck(): void {
    if (this.modalHost.classList.contains('open') || this.theatreHost.classList.contains('open')) return;
    if (this.masChecksToday >= 3) {
      soundFx.playTap?.();
      this.spawnRoomPop('3/3 DAILY NAFDAC MAS CHECKS USED TODAY', 0.42, 0.34, '#fde68a');
      return;
    }
    const sampleProd = this.run.pickDockProduct() ?? PRODUCTS_BY_ID.get('prd_painaway_500')!;
    const usingDele = this.run.supplierMode === 'dele_fast';
    const isFake = usingDele && (this.run.day + this.masChecksToday) % 2 === 0;
    const carton = buildMasCarton({
      productId: sampleProd.id,
      unitCost: usingDele ? Math.round(sampleProd.baseCost * 0.65) : sampleProd.baseCost,
      day: this.run.day + this.masChecksToday,
      isCounterfeit: isFake,
    });
    this.openModal('', false);
    const modalBox = this.modalHost.querySelector('.sim-modal') as HTMLElement;
    this.cleanupMas = mountMasInspector(modalBox, carton, this.run.clues, {
      onScratchFeedback: () => soundFx.playTap?.(),
      onCancel: () => this.closeModal(),
      onRefuse: (scratched) => {
        this.masChecksToday += 1;
        if (carton.isCounterfeit) {
          this.run.addClue(1);
          this.run.adjustTrust(scratched ? 3 : 2);
          soundFx.playChimeSuccess?.();
          this.spawnRoomPop(`CAUGHT CHALK BATCH! CLUE ${this.run.clues}/3`, 0.42, 0.34, '#38bdf8');
        } else {
          soundFx.playTap?.();
          this.spawnRoomPop('BATCH WAS GENUINE — RETURNED TO SUPPLIER', 0.42, 0.34, '#fbbf24');
        }
        saveRun(this.run);
        this.closeModal();
        this.paintHud();
      },
      onAccept: (scratched) => {
        this.masChecksToday += 1;
        if (!carton.isCounterfeit) {
          this.run.adjustTrust(scratched ? 2 : 1);
          soundFx.playChimeSuccess?.();
          this.spawnRoomPop(scratched ? 'MAS ORIGINAL VERIFIED · +2 TRUST' : 'BATCH APPROVED · +1 TRUST', 0.42, 0.34, '#34d399');
        } else {
          this.run.adjustTrust(-4);
          this.run.state.stats.counterfeitAccepted += 1;
          soundFx.playBuzz?.();
          this.spawnRoomPop('APPROVED FAKE BATCH! −4 TRUST · AUDIT RISK', 0.42, 0.34, '#f87171');
        }
        saveRun(this.run);
        this.closeModal();
        this.paintHud();
      },
    });
  }

  private openLiveBoardAudit(): void {
    this.activeStorySpeaker = 'danjuma';
    this.activeStoryVisitor = visitorPlacementFor('danjuma');
    const verdict = evaluateBoardAudit({
      day: this.run.day,
      fridgeTemp: this.run.fridgeTemp,
      unprescribedRxSold: this.run.state.stats.unprescribedRxSold ?? 0,
      counterfeitAccepted: this.run.state.stats.counterfeitAccepted ?? 0,
      existingViolations: this.run.state.boardViolations,
    });
    const portrait = PORTRAIT_PATHS.danjuma;
    soundFx.playActSting?.();
    this.openModal(
      `
      <div class="audit-head">
        <div class="st-portrait-frame st-portrait-frame--sm">
          <img src="${portrait}" alt="Inspector Danjuma" onerror="this.style.display='none'" />
          <div class="st-portrait-fallback">ID</div>
        </div>
        <div>
          <div class="sim-modal-kicker">DAY ${verdict.day} · PHARMACY BOARD LIVE AUDIT</div>
          <h2>${verdict.headline}</h2>
        </div>
      </div>
      <p>${verdict.danjumaQuote}</p>
      ${verdict.checks
        .map(
          (chk) => `
        <div class="sim-row">
          <div>
            <b>${chk.pass ? '✓' : '✕'} ${chk.label}</b>
            <div style="font-size:0.74rem;color:#cbd5e1">${chk.detail}</div>
          </div>
          <span style="font-weight:800;font-size:0.72rem;color:${chk.pass ? '#34d399' : '#f87171'}">${chk.pass ? 'PASS' : 'FAIL'}</span>
        </div>`
        )
        .join('')}
      ${
        verdict.fine > 0
          ? `<div class="sim-row"><span>Board Penalty & Trust</span><b style="color:#f87171">−${money(verdict.fine)} · ${verdict.trustDelta} Trust</b></div>`
          : `<div class="sim-row"><span>Compliance Commendation</span><b style="color:#34d399">+${verdict.trustDelta} Trust</b></div>`
      }
      <button type="button" class="sim-choice" id="audit-ack">
        <b>${verdict.sealed ? 'View Final Board Notice' : 'Sign Inspection Sheet & Resume Shift'}</b>
        <span>${verdict.passed ? 'Bode Thomas sees Inspector Danjuma leave smiling' : 'Resolve any compliance issues before the next inspection'}</span>
      </button>
    `,
      true
    );
    this.modalHost.querySelector('#audit-ack')?.addEventListener('click', () => {
      const applied = this.run.applyInspection({
        defectType: verdict.defectType,
        fine: verdict.fine,
        trustDelta: verdict.trustDelta,
        violationsCount: verdict.violationsCount,
        sealed: verdict.sealed,
        notes: verdict.checks.map((c) => `${c.label}: ${c.detail}`),
        day: verdict.day,
      });
      saveRun(this.run);
      this.closeModal();
      this.paintHud();
      if (applied.sealed) {
        const rep = this.run.finishSeason(this.run.state.playerDecision ?? 'stay');
        this.openEndgameReport(rep);
      }
    });
  }

  private openCasebook(): void {
    const { clues, dossiers } = buildCasebook({
      day: this.run.day,
      trust: this.run.trust,
      debt: this.run.debt,
      clues: this.run.clues,
      seenStories: this.run.state.storySeen ?? [],
      rivalOpen: this.run.rivalOpen,
    });
    const unlockedClues = clues.filter((c) => c.unlocked);
    const creditEntries = this.run.state.creditBook ?? [];
    const bulletin = this.run.morningBulletin;
    this.openModal(`
      <div class="sim-modal-sticky-head">
        <div class="sim-modal-kicker">${ACT_TITLES[this.run.act]} · DAY ${this.run.day}/${RUN_CONFIG.seasonLength}</div>
        <div style="display:flex;gap:8px">
          <button type="button" class="bc-btn" id="m-reset">New Season</button>
          <button type="button" class="bc-btn bc-btn--accent" id="m-close">Close</button>
        </div>
      </div>
      <h2>Auntie Joke’s Casebook & Credit Ledger</h2>
      <div class="sim-row">
        <div>
          <b>Today on Bode Thomas: ${bulletin.headline}</b>
          <div style="font-size:0.75rem;color:#cbd5e1">${bulletin.streetNote}</div>
        </div>
        <span style="color:#fbbf24;font-weight:700;font-size:0.7rem;white-space:nowrap">${bulletin.weather.toUpperCase()} · NEPA ${bulletin.nepaRisk.toUpperCase()}</span>
      </div>
      ${
        creditEntries.length
          ? `<div class="sim-modal-kicker">ACTIVE CREDIT BOOK (${creditEntries.length})</div>${creditEntries
              .map(
                (cr) =>
                  `<div class="sim-row"><div><b>${cr.customerName}</b><div style="font-size:0.74rem;color:#cbd5e1">Due Day ${cr.dueDay}</div></div><span style="color:#34d399;font-weight:700">+${money(cr.amount)}</span></div>`
              )
              .join('')}`
          : ''
      }
      <div class="sim-modal-kicker" style="margin-top:4px">NAFDAC SYNDICATE INVESTIGATION (${this.run.clues}/3 CLUES)</div>
      ${
        this.run.clues >= 3 && !this.run.agencyRaidCompleted && this.run.day >= 24
          ? `<button type="button" class="sim-choice raid-trigger-btn" id="m-launch-raid">
               <b>LAUNCH INSPECTOR DANJUMA’S APAPA RAID!</b>
               <span>3+ Clues Verified · Clears ₦650,000 Debt + 12 Trust & Dismantles Price War</span>
             </button>`
          : ''
      }
      ${
        unlockedClues.length
          ? unlockedClues
              .map(
                (c) =>
                  `<div class="sim-row"><div><b>${c.title}</b><div style="font-size:0.76rem;color:#cbd5e1">${c.summary}</div></div></div>`
              )
              .join('')
          : `<div class="sim-row"><div><b>Investigation Open</b><div style="font-size:0.76rem;color:#cbd5e1">Watch for Mr. Dele’s cut-price delivery crates starting Day 5. Refuse suspicious stock to gather 3 clues for the NAFDAC sting.</div></div></div>`
      }
      <div class="sim-modal-kicker" style="margin-top:6px">BODE THOMAS CAST STANDINGS</div>
      ${dossiers
        .map((d) => {
          const castKey = d.speaker as CastKey;
          const score = this.social.castScores[castKey] ?? 0;
          const standing = standingLabelFor(score);
          const customNote = this.social.castNotes[castKey];
          const color =
            standing === 'ALLY'
              ? '#34d399'
              : standing === 'RESPECTFUL'
                ? '#38bdf8'
                : standing === 'WARY'
                  ? '#fbbf24'
                  : '#f87171';
          return `<div class="sim-row"><div><b>${d.name}</b> (${d.role})<div style="font-size:0.74rem;color:#cbd5e1">${customNote ?? d.note}</div></div><span style="color:${color};font-weight:800;font-size:0.72rem;white-space:nowrap">${standing} (${score >= 0 ? '+' : ''}${score})</span></div>`;
        })
        .join('')}
      <div class="sim-modal-kicker" style="margin-top:6px">RETURNING BODE THOMAS REGULARS</div>
      ${Object.values(this.social.regulars)
        .filter((reg) => reg.visits > 0 || reg.affinity >= 3)
        .slice(0, 6)
        .map((reg) => {
          const badge = regularLoyaltyBadge(reg);
          return `<div class="sim-row"><div><b>${reg.name}</b> (${reg.role})<div style="font-size:0.72rem;color:#cbd5e1">${reg.visits} visit${reg.visits === 1 ? '' : 's'} · ${reg.creditsHonored} credit book${reg.creditsHonored === 1 ? '' : 's'}</div></div><span style="color:#fde68a;font-weight:700;font-size:0.7rem">${badge?.label ?? 'NEIGHBOUR'}</span></div>`;
        })
        .join('')}
    `);
    this.modalHost.querySelector('#m-close')?.addEventListener('click', () => this.closeModal());
    this.modalHost.querySelector('#m-reset')?.addEventListener('click', () => this.startFreshRun());
    this.modalHost.querySelector('#m-launch-raid')?.addEventListener('click', () => {
      const res = this.run.triggerLateAgencyRaid();
      if (res.ok) {
        applyStoryChoiceToCast(this.social, 'agency_sting', 'launch_sting');
        saveRun(this.run);
        saveSocialState(this.social);
        soundFx.playChimeSuccess?.();
        this.stage.spawnBurst(0.46, 0.36, '#38bdf8', 22);
        this.spawnRoomPop('NAFDAC APAPA RAID COMPLETE! −₦650k DEBT · +12 TRUST', 0.48, 0.32, '#38bdf8');
        this.paintHud();
        this.openCasebook();
      }
    });
  }

  private openInvestment(): void {
    const r = this.run;
    const nextLic = r.nextLicenseTier();
    const nextExp = r.nextExpansion();
    const hoursQuote = r.tradingHoursQuote;
    const debtShares = [0, 0.3, 0.6, 0.8];
    const currentShare = r.debtServiceShare;
    const stances: PriceStance[] = ['under', 'fair', 'premium'];
    let recBanner = '';
    if (nextLic && r.cash >= nextLic.cost) {
      recBanner = `<div class="invest-rec"><span>★ RECOMMENDED NEXT STEP</span><b>Unlock ${nextLic.name} (${money(nextLic.cost)})</b> — boosts daily walk-ins & basket value!</div>`;
    } else if (nextExp && r.cash >= nextExp.cost) {
      recBanner = `<div class="invest-rec"><span>★ RECOMMENDED NEXT STEP</span><b>${nextExp.name} (${money(nextExp.cost)})</b> — raises every shelf cap & adds customers!</div>`;
    } else if (r.state.employees.stocker.count === 0 && r.cash >= EMPLOYEES.stocker.hireCost + 20_000) {
      recBanner = `<div class="invest-rec"><span>★ RECOMMENDED NEXT STEP</span><b>Hire ${EMPLOYEES.stocker.name} (${money(EMPLOYEES.stocker.hireCost)})</b> — keeps shelves full automatically!</div>`;
    }

    this.openModal(`
      <div class="sim-modal-sticky-head">
        <div class="sim-modal-kicker">STORE INVESTMENT & POLICY · CASH ${money(r.cash)}</div>
        <button type="button" class="bc-btn" id="m-close">Close</button>
      </div>
      <h2>Expand Pharm Chris Chemist</h2>
      ${recBanner}
      <div class="sim-row sim-row--stack">
        <div class="sim-row-head">
          <div><b>Counter Pricing</b><div style="font-size:0.74rem;color:#cbd5e1">${r.marginNote}</div></div>
        </div>
        <div class="sim-seg-group">
          ${stances
            .map((st) => {
              const spec = PRICE_STANCE[st];
              const active = r.priceStance === st;
              return `<button type="button" class="bc-btn ${active ? 'bc-btn--accent' : ''}" data-stance="${st}">${spec.label}</button>`;
            })
            .join('')}
        </div>
      </div>
      <div class="sim-row sim-row--stack">
        <div class="sim-row-head">
          <div><b>Trading Hours</b><div style="font-size:0.74rem;color:#cbd5e1">${hoursQuote.note}</div></div>
        </div>
        <div class="sim-seg-group">
          ${TRADING_HOURS_IDS.map((hId) => {
            const q = r.quoteFor(hId);
            const active = r.tradingHours === hId;
            return `<button type="button" class="bc-btn ${active ? 'bc-btn--accent' : ''}" data-hours="${hId}">${q.label}</button>`;
          }).join('')}
        </div>
      </div>
      <div class="sim-row sim-row--stack">
        <div class="sim-row-head">
          <div><b>Daily Profit to Debt</b><div style="font-size:0.74rem;color:#cbd5e1">${Math.round(currentShare * 100)}% of daily net profit goes to Chief Okonkwo automatically</div></div>
        </div>
        <div class="sim-seg-group">
          ${debtShares
            .map((sh) => {
              const active = Math.abs(currentShare - sh) < 0.05;
              return `<button type="button" class="bc-btn ${active ? 'bc-btn--accent' : ''}" data-debt-share="${sh}">${Math.round(sh * 100)}%</button>`;
            })
            .join('')}
        </div>
      </div>
      <div class="sim-row">
        <div><b>Wholesale Supplier</b><div style="font-size:0.74rem;color:#cbd5e1">${r.supplierMode === 'dele_fast' ? "Dele's Fast Van (−35% cost, counterfeit risk)" : 'Verified NAFDAC Distributor'}</div></div>
        <button type="button" class="bc-btn" id="m-sup">Switch Supplier</button>
      </div>
      ${nextLic ? `<div class="sim-row"><div><b>${nextLic.name}</b><div style="font-size:0.74rem;color:#cbd5e1">${nextLic.description}</div></div><button type="button" class="bc-btn bc-btn--accent" data-buy="license" ${r.cash < nextLic.cost ? 'disabled' : ''}>${money(nextLic.cost)}</button></div>` : ''}
      ${nextExp ? `<div class="sim-row"><div><b>${nextExp.name}</b><div style="font-size:0.74rem;color:#cbd5e1">${nextExp.description}</div></div><button type="button" class="bc-btn bc-btn--accent" data-buy="expand" ${r.cash < nextExp.cost ? 'disabled' : ''}>${money(nextExp.cost)}</button></div>` : ''}
      ${(Object.keys(EMPLOYEES) as EmployeeRole[])
        .map((role) => {
          const spec = EMPLOYEES[role];
          const count = r.state.employees[role].count;
          return `<div class="sim-row"><div><b>${spec.name} (${count}/${spec.maxCount})</b><div style="font-size:0.72rem;color:#cbd5e1">${spec.description} · ${money(spec.dailyWage)}/day</div></div><button type="button" class="bc-btn" data-buy="staff:${role}" ${count >= spec.maxCount || r.cash < spec.hireCost ? 'disabled' : ''}>Hire ${money(spec.hireCost)}</button></div>`;
        })
        .join('')}
      ${(Object.keys(UPGRADES) as UpgradeId[])
        .map((id) => {
          const spec = UPGRADES[id];
          const cost = r.upgradeCost(id);
          return `<div class="sim-row"><div><b>${spec.name} (Lv ${r.state.upgrades[id]}/${spec.maxLevel})</b><div style="font-size:0.72rem;color:#cbd5e1">${spec.description}</div></div><button type="button" class="bc-btn" data-buy="upgrade:${id}" ${!Number.isFinite(cost) || r.cash < cost ? 'disabled' : ''}>${Number.isFinite(cost) ? money(cost) : 'MAX'}</button></div>`;
        })
        .join('')}
      <div class="sim-row">
        <div><b>Pay Chief Okonkwo</b><div style="font-size:0.72rem;color:#cbd5e1">Debt remaining: ${money(r.debt)}</div></div>
        <button type="button" class="bc-btn bc-btn--accent" data-buy="debt" ${r.cash <= 0 || r.debt <= 0 ? 'disabled' : ''}>Pay ${money(Math.min(r.cash, r.debt))}</button>
      </div>
    `);
    this.modalHost.querySelector('#m-close')?.addEventListener('click', () => this.closeModal());
    this.modalHost.querySelector('#m-sup')?.addEventListener('click', () => {
      const next: SupplierMode = this.run.supplierMode === 'verified' ? 'dele_fast' : 'verified';
      this.run.setSupplierMode(next);
      saveRun(this.run);
      this.openInvestment();
    });
    this.modalHost.querySelectorAll<HTMLElement>('[data-stance]').forEach((b) => {
      b.addEventListener('click', () => {
        this.run.setPriceStance(b.dataset.stance as PriceStance);
        saveRun(this.run);
        this.paintTriageDock();
        this.openInvestment();
      });
    });
    this.modalHost.querySelectorAll<HTMLElement>('[data-hours]').forEach((b) => {
      b.addEventListener('click', () => {
        this.run.setTradingHours(b.dataset.hours as TradingHours);
        saveRun(this.run);
        this.paintHud();
        this.openInvestment();
      });
    });
    this.modalHost.querySelectorAll<HTMLElement>('[data-debt-share]').forEach((b) => {
      b.addEventListener('click', () => {
        this.run.setDebtServiceShare(Number(b.dataset.debtShare));
        saveRun(this.run);
        this.openInvestment();
      });
    });
    this.modalHost.querySelectorAll<HTMLElement>('[data-buy]').forEach((b) => {
      b.addEventListener('click', () => {
        const [kind, arg] = b.dataset.buy!.split(':');
        if (kind === 'license' && nextLic) this.run.buyLicense(nextLic.tier);
        else if (kind === 'expand') this.run.expand();
        else if (kind === 'staff') this.run.hire(arg as EmployeeRole);
        else if (kind === 'upgrade') this.run.buyUpgrade(arg as UpgradeId);
        else if (kind === 'debt') this.run.payDebt(Math.min(this.run.cash, this.run.debt));
        soundFx.playChimeSuccess?.();
        saveRun(this.run);
        this.paintHud();
        this.paintShelfRack();
        this.openInvestment();
      });
    });
  }

  private openDayReport(report: DayReport): void {
    this.shiftPhase = 'prep';
    this.autoTask = null;
    this.clearTriageDock();
    const pace = computeDebtPace({
      day: report.day,
      seasonLength: RUN_CONFIG.seasonLength,
      debt: report.debtAfter,
      originalDebt: this.run.state.originalDebt,
    });
    const nextLic = this.run.nextLicenseTier();
    const investHint =
      nextLic && this.run.cash >= nextLic.cost
        ? `You can unlock ${nextLic.name} (${money(nextLic.cost)}) right now!`
        : `Cash on hand: ${money(this.run.cash)} · Licenses, Staff & Upgrades`;

    this.openModal(
      `
      <div class="sim-modal-kicker">DAY ${report.day} CLOSED · BODE THOMAS RECONCILIATION</div>
      <h2>Daily Ledger & 30-Day Debt Pace</h2>
      <div class="pace-card pace-card--${pace.status}">
        <div class="pace-top">
          <span>CHIEF OKONKWO LEDGER · ${pace.repaidPct}% CLEARED</span>
          <span>${pace.daysLeft} SHIFT${pace.daysLeft === 1 ? '' : 'S'} LEFT</span>
        </div>
        <div class="pace-track">
          <div class="pace-fill" style="width:${pace.repaidPct}%"></div>
          <div class="pace-marker" title="60% Renegotiation Threshold (₦1.68M remaining)"></div>
        </div>
        <div class="pace-label">${pace.label}</div>
      </div>
      <div class="pnl-grid">
        <div class="sim-row"><span>Customers Served</span><b>${report.served}</b></div>
        <div class="sim-row"><span>Gross Revenue</span><b style="color:#34d399">+${money(report.revenue)}</b></div>
        <div class="sim-row"><span>Stock COGS</span><b style="color:#cbd5e1">−${money(report.cogs)}</b></div>
        <div class="sim-row"><span>Wages & Overhead</span><b style="color:#cbd5e1">−${money(report.wages + report.overhead)}</b></div>
        <div class="sim-row"><span>Net Profit</span><b style="color:${report.net >= 0 ? '#34d399' : '#f87171'}">${money(report.net)}</b></div>
        <div class="sim-row"><span>Auto Debt Paid</span><b style="color:#fbbf24">${money(report.debtRepaid)}</b></div>
        <div class="sim-row"><span>Cash After Close</span><b style="color:#34d399">${money(report.cashAfter)}</b></div>
        <div class="sim-row"><span>Debt Remaining</span><b style="color:#f87171">${money(report.debtAfter)}</b></div>
      </div>
      <div class="day-report-actions">
        <button type="button" class="sim-choice" id="m-invest-before">
          <b>Invest & Expand Before Day ${this.run.day}</b>
          <span>${investHint}</span>
        </button>
        <button type="button" class="sim-choice" id="m-next">
          <b>Prepare Morning Shutter · Day ${this.run.day}</b>
          <span>${this.run.morningBulletin.headline}</span>
        </button>
      </div>
    `,
      true
    );
    this.modalHost.querySelector('#m-invest-before')?.addEventListener('click', () => {
      this.returnToPrepAfterModal = true;
      this.openInvestment();
    });
    this.modalHost.querySelector('#m-next')?.addEventListener('click', () => {
      this.closeModal();
      if (!this.run.needsEndingDecision && !this.run.ended) {
        this.enterMorningPrep();
      }
    });
  }

  private openEndingChoice(): void {
    const r = this.run;
    const debtStatus =
      r.debt <= 0
        ? 'DEBT CLEARED IN FULL'
        : r.debt <= RENEGOTIATE_THRESHOLD
          ? `RENEGOTIABLE (${money(r.debt)} ≤ ₦1.68M)`
          : `FORECLOSURE RISK (${money(r.debt)} > ₦1.68M)`;
    const sadeStanding = standingLabelFor(this.social.castScores.sade ?? 0);
    const chiefStanding = standingLabelFor(this.social.castScores.okonkwo ?? 0);

    this.openModal(
      `
      <div class="sim-modal-kicker">DAY ${RUN_CONFIG.seasonLength} FINALE · HEATHROW OR BODE THOMAS</div>
      <h2>Your London Flight Boards Tonight</h2>
      <div class="pnl-grid">
        <div class="sim-row"><span>Chief Okonkwo Ledger</span><b style="color:${r.debt <= RENEGOTIATE_THRESHOLD ? '#34d399' : '#f87171'}">${debtStatus}</b></div>
        <div class="sim-row"><span>Cash / Street Trust</span><b>${money(r.cash)} · ★ ${Math.round(r.trust)}</b></div>
        <div class="sim-row"><span>Fifth Line Syndicate</span><b style="color:${r.agencyRaidCompleted ? '#38bdf8' : '#fbbf24'}">${r.agencyRaidCompleted ? 'APAPA RAID COMPLETE' : `${r.clues}/3 CLUES LOGGED`}</b></div>
        <div class="sim-row"><span>Sade / Chief Standing</span><b>${sadeStanding} / ${chiefStanding}</b></div>
      </div>
      <p>Sade sets Auntie Joke’s brass keys right beside your Heathrow boarding pass. Thirty shifts on Bode Thomas have come down to one final decision.</p>
      <button type="button" class="sim-choice" id="end-stay"><b>Stay on Bode Thomas</b><span>Tear up the boarding pass & build Auntie Joke’s legacy</span></button>
      <button type="button" class="sim-choice" id="end-leave"><b>Board the UK NHS Flight</b><span>Leave Lagos & settle the pharmacy’s fate tonight</span></button>
    `,
      true
    );
    this.modalHost.querySelector('#end-stay')?.addEventListener('click', () => {
      const rep = this.run.chooseEnding('stay');
      if (rep) this.openEndgameReport(rep);
    });
    this.modalHost.querySelector('#end-leave')?.addEventListener('click', () => {
      const rep = this.run.chooseEnding('leave');
      if (rep) this.openEndgameReport(rep);
    });
  }

  private openEndgameReport(report: EndgameReport): void {
    this.openModal(
      `
      <div class="news-masthead">
        <div class="sim-modal-kicker">${report.newspaperName}</div>
        <span class="news-badge">${report.trustBadge} ${report.trustBadgeTitle}</span>
      </div>
      <h2 class="news-headline">${report.headline}</h2>
      <p class="news-sub"><i>${report.subheadline}</i></p>
      <p>${report.narrativeText}</p>
      <div class="news-quotes">
        <div class="news-quote-card">
          <div class="st-portrait-frame st-portrait-frame--sm">
            <img src="${PORTRAIT_PATHS.sade}" alt="Sade" onerror="this.style.display='none'" />
            <div class="st-portrait-fallback">SA</div>
          </div>
          <div>
            <div class="sim-modal-kicker">SADE ADEYEMI</div>
            <p>“${report.sadeFinalQuote}”</p>
          </div>
        </div>
        <div class="news-quote-card">
          <div class="st-portrait-frame st-portrait-frame--sm">
            <img src="${PORTRAIT_PATHS.chris}" alt="Chris" onerror="this.style.display='none'" />
            <div class="st-portrait-fallback">CH</div>
          </div>
          <div>
            <div class="sim-modal-kicker">CHRISTIANA “CHRIS” TOLA</div>
            <p>“${report.tolaMonologue}”</p>
          </div>
        </div>
      </div>
      <div class="pnl-grid">
        <div class="sim-row"><span>Debt Repaid</span><b style="color:#fbbf24">${money(report.debtRepaid)} / ${money(report.originalDebt)}</b></div>
        <div class="sim-row"><span>Final Cash</span><b style="color:#34d399">${money(report.finalCash)}</b></div>
        <div class="sim-row"><span>Patients Served</span><b>${report.customersServed}</b></div>
        <div class="sim-row"><span>Trust · Clues · Strikes</span><b>${Math.round(report.trust)} · ${report.cluesCount}/3 · ${report.boardViolations}/2</b></div>
      </div>
      <button type="button" class="sim-choice" id="end-restart">
        <b>Play Again (Start New 30-Day Season)</b>
        <span>Try another strategy, alliance, or ending on Bode Thomas</span>
      </button>
    `,
      true
    );
    this.modalHost.querySelector('#end-restart')?.addEventListener('click', () => this.startFreshRun());
  }
}
