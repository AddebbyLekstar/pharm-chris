import { Customer, Product } from '../../sim/types';
import { PharmChrisEngine } from '../../sim/engine';
import { setNairaHtml } from './kit/naira';
import { customerLook } from './kit/look';
import { PortraitStudio, type Portrait } from './kit/portrait';

export interface DialogueModalOpenOptions {
  customer: Customer;
  engine: PharmChrisEngine;
  onComplete: (result: { success: boolean; cashEarned: number; productServed?: Product }) => void;
}

/**
 * Warm paper and ink, the same family as the HUD.
 *
 * The card was neon-on-charcoal (`#00E676` on `#1b2621`) while the HUD had already
 * moved to cream stock and a 1px ink rule — two interfaces from two different games,
 * one tap apart. These are literal hexes, not `var(--pharm-*)`, because the modal is
 * appended to `body` and sits outside the HUD's custom-property scope.
 */
const INK = '#2b2119';
const INK_SOFT = '#513f30';
const INK_FAINT = 'rgba(43, 33, 25, 0.22)';
const PAPER = '#f5e9d3';
const PAPER_HI = '#fbf3e2';
const TERRACOTTA = '#a84a24';
const OLIVE = '#55643a';
const BRICK = '#9a3b2a';
const OCHRE = '#8a6220';
const OCHRE_INK = '#6d4c17';
const CREAM = '#fdf6e9';

/** Mood ink: the badge should read before the words do. */
const MOOD_INK: Record<string, string> = {
  Patient: OLIVE,
  Haggling: OCHRE_INK,
  Dramatic: BRICK,
  Hurried: '#4f6577',
  Desperate: TERRACOTTA,
};

/** `Mama Ngozi` → `MN`. The card must be readable when no face can be rendered. */
const monogram = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('');

const portraitSlot = (customer: Customer, portrait: Portrait | null | undefined): string => {
  const frame = `width: 96px; height: 120px; flex: none; border: 1px solid ${INK}; border-radius: 6px; overflow: hidden; background: ${PAPER_HI};`;
  if (portrait) {
    return `<div data-portrait="image" style="${frame}"><img src="${portrait.dataUrl}" alt="${customer.name}" style="width: 100%; height: 100%; object-fit: cover; display: block;" /></div>`;
  }
  return `<div data-portrait="fallback" aria-hidden="true" style="${frame} display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 20px; letter-spacing: 0.04em; color: ${INK_SOFT};">${monogram(customer.name)}</div>`;
};

/**
 * Dialogue card markup, exported so the naira render-boundary test covers the
 * shipped budget chip, quote and collect button. Currency is authored as ₦.
 *
 * `portrait` is optional: pass `null` on a device that cannot rasterise one and the
 * card falls back to the monogram rather than shipping a broken image.
 */
export const dialogueCardHtml = (
  customer: Customer,
  selectedProduct: Product | null,
  offeredPrice: number,
  portrait?: Portrait | null
): string => `
      <div style="background: ${PAPER}; padding: 14px 16px; border-bottom: 1px solid ${INK}; display: flex; gap: 12px; align-items: center;">
        ${portraitSlot(customer, portrait)}
        <div style="flex: 1; min-width: 0;">
          <h3 style="margin: 0; font-size: 1.1rem; color: ${INK}; font-weight: 700; letter-spacing: -0.01em;">${customer.name}</h3>
          <div style="font-size: 0.78rem; color: ${INK_SOFT}; margin-top: 2px; font-weight: 600;">${customer.title}</div>
          <div style="margin-top: 6px; display: inline-block; font-size: 0.64rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: ${MOOD_INK[customer.mood] ?? INK_SOFT}; border: 1px solid ${MOOD_INK[customer.mood] ?? INK_SOFT}; border-radius: 3px; padding: 1px 5px;">
            ${customer.mood}
          </div>
        </div>
        <div style="display: flex; flex-direction: column; align-items: flex-end; gap: 6px; flex: none;">
          <span style="background: ${PAPER_HI}; border: 1px solid ${INK_FAINT}; color: ${INK}; padding: 4px 8px; border-radius: 4px; font-size: 0.72rem; font-weight: 700; white-space: nowrap;">
            Budget: ₦${customer.budget}
          </span>
          <button id="btn-modal-close" style="background: transparent; border: 1px solid ${INK_FAINT}; border-radius: 4px; color: ${INK_SOFT}; font-size: 0.8rem; cursor: pointer; padding: 2px 7px; line-height: 1.2;" title="Dismiss / Cancel">✕</button>
        </div>
      </div>

      <div style="padding: 18px 16px; background: ${PAPER};">
        <div style="background: ${PAPER_HI}; border-left: 3px solid ${TERRACOTTA}; padding: 12px 14px; border-radius: 4px; font-style: italic; font-size: 0.92rem; line-height: 1.45; color: ${INK}; margin-bottom: 16px;">
          "${customer.initialQuote}"
        </div>

        <div style="margin-bottom: 14px;">
          <div style="font-size: 0.7rem; text-transform: uppercase; color: ${INK_SOFT}; margin-bottom: 6px; letter-spacing: 0.08em; font-weight: 700;">Product Selected</div>
          <div style="background: ${PAPER_HI}; padding: 10px 14px; border-radius: 4px; border: 1px solid ${INK_FAINT}; display: flex; justify-content: space-between; align-items: center;">
            <span style="font-weight: 600; font-size: 0.95rem; color: ${INK}; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${selectedProduct?.name}</span>
            <span style="color: ${OCHRE_INK}; font-weight: 700; flex: none; margin-left: 10px;">₦${offeredPrice}</span>
          </div>
        </div>

        <div style="display: flex; gap: 8px; margin-top: 18px;">
          <button id="btn-modal-accept" style="flex: 2; padding: 12px; border-radius: 6px; background: ${OLIVE}; color: ${CREAM}; border: 1px solid ${INK}; font-weight: 700; cursor: pointer; font-size: 0.9rem;">
            Dispense & Collect ₦${offeredPrice}
          </button>
          <button id="btn-modal-discount" style="flex: 1; padding: 12px 10px; border-radius: 6px; background: transparent; color: ${OCHRE_INK}; border: 1px solid ${OCHRE}; font-weight: 700; cursor: pointer; font-size: 0.85rem;">
            Cut Price
          </button>
          <button id="btn-modal-decline" style="padding: 12px 14px; border-radius: 6px; background: transparent; color: ${BRICK}; border: 1px solid ${BRICK}; font-weight: 700; cursor: pointer; font-size: 0.85rem;">
            Decline
          </button>
        </div>
      </div>
`;

export class DialogueModal {
  public isOpen: boolean = false;
  private container: HTMLElement | null = null;
  private modalEl: HTMLElement | null = null;
  private currentCustomer: Customer | null = null;
  public engine: PharmChrisEngine | null = null;
  private onCompleteCallback: ((res: any) => void) | null = null;
  private offeredPrice: number = 0;
  private selectedProduct: Product | null = null;
  /** Created on the first dialogue, so a session that never opens a card pays no GL context. */
  private studio: PortraitStudio | null = null;

  public mount(container: HTMLElement): void {
    this.container = container;
    this.buildModalDom();
  }

  private buildModalDom(): void {
    if (typeof document === 'undefined') return;

    const modal = document.createElement('div');
    modal.className = 'arcade-dialogue-modal';
    modal.style.position = 'fixed';
    modal.style.inset = '0';
    modal.style.backgroundColor = 'rgba(43, 33, 25, 0.55)';
    modal.style.backdropFilter = 'blur(3px)';
    modal.style.display = 'none';
    modal.style.alignItems = 'center';
    modal.style.justifyContent = 'center';
    modal.style.zIndex = '1000';
    modal.style.padding = '16px';

    const card = document.createElement('div');
    card.className = 'arcade-dialogue-card';
    card.style.width = '100%';
    card.style.maxWidth = '460px';
    card.style.background = PAPER;
    card.style.border = `1px solid ${INK}`;
    card.style.borderRadius = '10px';
    card.style.boxShadow = '0 18px 34px rgba(43, 33, 25, 0.28)';
    card.style.color = INK;
    card.style.fontFamily = 'system-ui, sans-serif';
    card.style.overflow = 'hidden';

    modal.appendChild(card);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        this.close();
      }
    });
    this.modalEl = modal;
    if (this.container) {
      this.container.appendChild(modal);
    }
  }

  public open(options: DialogueModalOpenOptions): void {
    this.isOpen = true;
    this.currentCustomer = options.customer;
    this.engine = options.engine;
    this.onCompleteCallback = options.onComplete;

    const matchedId = options.customer.matchedProductIds[0];
    this.selectedProduct = options.engine.getAllProducts().find((p) => p.id === matchedId) || options.engine.getAllProducts()[0];
    this.offeredPrice = this.selectedProduct ? this.selectedProduct.baseRetail : 1000;

    if (this.modalEl) {
      this.modalEl.style.display = 'flex';
      this.renderCardContent();
    }
  }

  public getOfferedPrice(): number {
    return this.offeredPrice;
  }

  /**
   * The face in the card is the person at the counter: same rig, same look, solved at
   * the spec's close-up. A device that cannot give us a GL context gets `null` and the
   * monogram, never a broken `<img>`.
   */
  private portraitFor(customer: Customer): Portrait | null {
    try {
      if (!this.studio) this.studio = new PortraitStudio();
      return this.studio.portraitFor(customerLook(customer), customer.mood);
    } catch {
      return null;
    }
  }

  private renderCardContent(): void {
    if (!this.modalEl || !this.currentCustomer) return;
    const card = this.modalEl.querySelector('.arcade-dialogue-card') as HTMLElement;
    if (!card) return;

    const portrait = this.portraitFor(this.currentCustomer);
    setNairaHtml(card, dialogueCardHtml(this.currentCustomer, this.selectedProduct, this.offeredPrice, portrait));
    const btnAccept = card.querySelector('#btn-modal-accept');
    const btnDiscount = card.querySelector('#btn-modal-discount');
    const btnDecline = card.querySelector('#btn-modal-decline');
    const btnClose = card.querySelector('#btn-modal-close');

    btnDiscount?.addEventListener('click', () => {
      this.offeredPrice = Math.max(100, Math.floor(this.offeredPrice * 0.8));
      this.renderCardContent();
    });

    btnAccept?.addEventListener('click', () => {
      const earned = Math.min(this.currentCustomer?.budget ?? this.offeredPrice, this.offeredPrice);
      const cb = this.onCompleteCallback;
      this.onCompleteCallback = null;
      this.close();
      if (cb) {
        cb({
          success: true,
          cashEarned: earned,
          productServed: this.selectedProduct ?? undefined,
        });
      }
    });

    btnDecline?.addEventListener('click', () => {
      this.close();
    });

    btnClose?.addEventListener('click', () => {
      this.close();
    });
  }

  public close(): void {
    this.isOpen = false;
    if (this.modalEl) {
      this.modalEl.style.display = 'none';
    }
    if (this.onCompleteCallback) {
      const cb = this.onCompleteCallback;
      this.onCompleteCallback = null;
      cb({
        success: false,
        cashEarned: 0,
      });
    }
  }
}
