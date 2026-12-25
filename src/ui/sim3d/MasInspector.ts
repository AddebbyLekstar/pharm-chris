import { PRODUCTS_BY_ID } from '../../sim/progression';

export interface MasCartonSpec {
  productId: string;
  productName: string;
  supplierName: string;
  unitCost: number;
  day: number;
  isCounterfeit: boolean;
  batchCode: string;
  authenticPrefix: string;
  masPin: string;
  expiryLabel: string;
  hologramNote: string;
  smsReply: string;
  redFlags: string[];
}

export interface MasInspectorCallbacks {
  onRefuse: (scratched: boolean) => void;
  onAccept: (scratched: boolean) => void;
  onCancel?: () => void;
  onScratchFeedback?: () => void;
}

function detHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Deterministically builds an inspectable NAFDAC MAS carton dossier for either
 * Dele's grey-market drop (counterfeit) or a verified distributor spot-check.
 */
export function buildMasCarton(opts: {
  productId: string;
  unitCost: number;
  day: number;
  isCounterfeit: boolean;
  supplierName?: string;
}): MasCartonSpec {
  const prod = PRODUCTS_BY_ID.get(opts.productId);
  const productName = prod?.name ?? 'Medicine Carton';
  const h = detHash(`${opts.productId}:${opts.day}:${opts.isCounterfeit ? 'fake' : 'real'}`);
  const authenticPrefix = 'NAFDAC-A4';
  const num4 = String(1000 + (h % 8999));
  const pinA = String(1000 + ((h >>> 3) % 8999));
  const pinB = String(1000 + ((h >>> 7) % 8999));
  const pinC = String(10 + ((h >>> 11) % 89));

  if (opts.isCounterfeit) {
    const queryCount = 11 + (h % 19);
    return {
      productId: opts.productId,
      productName,
      supplierName: opts.supplierName ?? 'Dele’s Idumota Fast Van',
      unitCost: opts.unitCost,
      day: opts.day,
      isCounterfeit: true,
      batchCode: `5L-IDM-${num4}`,
      authenticPrefix,
      masPin: `5519-${pinB}-${pinC}`,
      expiryLabel: 'EXP 02/2025 (OVERSTAMPED)',
      hologramNote: 'Foil corner lifted · matte greenish glare',
      smsReply: `38353 ALERT: PIN ALREADY QUERIED ${queryCount}× IN IDUMOTA — DO NOT DISPENSE!`,
      redFlags: [
        'Batch prefix 5L-IDM matches Auntie Joke’s scratched Fifth Line',
        'Hologram edge peels slightly under thumb pressure',
        'Expiry ink sits on top of a rubbed-out older stamp',
      ],
    };
  }

  return {
    productId: opts.productId,
    productName,
    supplierName: opts.supplierName ?? 'Verified NAFDAC Distributor',
    unitCost: opts.unitCost,
    day: opts.day,
    isCounterfeit: false,
    batchCode: `${authenticPrefix}-${num4}`,
    authenticPrefix,
    masPin: `${pinA}-${pinB}-${pinC}`,
    expiryLabel: 'EXP 11/2028 (EMBOSSED)',
    hologramNote: 'Crisp micro-prism green-to-gold shift',
    smsReply: `38353 OK: ORIGINAL ${productName.toUpperCase()} · BATCH ${authenticPrefix}-${num4} VERIFIED`,
    redFlags: [],
  };
}

/**
 * Pure helper computing scratch progress ratio (0..1) from an alpha-channel pixel buffer.
 */
export function computeScratchCoverage(alphaBytes: Uint8Array | Uint8ClampedArray): number {
  if (alphaBytes.length === 0) return 1;
  let cleared = 0;
  let total = 0;
  // Step by 4 if full RGBA buffer, otherwise treat as raw alpha values
  const stride = alphaBytes.length >= 16 && alphaBytes.length % 4 === 0 ? 4 : 1;
  const offset = stride === 4 ? 3 : 0;
  for (let i = offset; i < alphaBytes.length; i += stride) {
    total += 1;
    if (alphaBytes[i] < 96) cleared += 1;
  }
  return total === 0 ? 1 : cleared / total;
}

const fmtNaira = (n: number): string => `₦${Math.round(n).toLocaleString('en-NG')}`;

/**
 * Mounts the hands-on NAFDAC MAS Silver Foil Scratch-and-Inspect Tray inside `modalEl`.
 * Returns a cleanup function.
 */
export function mountMasInspector(
  modalEl: HTMLElement,
  carton: MasCartonSpec,
  cluesNow: number,
  callbacks: MasInspectorCallbacks
): () => void {
  const safeCancel = Boolean(callbacks.onCancel);
  modalEl.innerHTML = `
    <div class="mas-tray">
      <div class="mas-head">
        <div>
          <div class="sim-modal-kicker">BACK DOCK · HANDS-ON NAFDAC MAS INSPECTION</div>
          <h2>${carton.productName} — ${carton.supplierName}</h2>
        </div>
        ${safeCancel ? `<button type="button" class="bc-btn" id="mas-cancel">Close</button>` : ''}
      </div>

      <div class="mas-grid">
        <div class="mas-carton">
          <div class="mas-carton-top">
            <span class="mas-tag">INSPECTED CARTON</span>
            <span class="mas-cost">${fmtNaira(carton.unitCost)} / unit</span>
          </div>
          <div class="mas-field"><span>BATCH CODE</span><b class="${carton.isCounterfeit ? 'mas-bad' : 'mas-good'}">${carton.batchCode}</b></div>
          <div class="mas-field"><span>EXPIRY STAMP</span><b>${carton.expiryLabel}</b></div>
          <div class="mas-field"><span>HOLOGRAM SEAL</span><b>${carton.hologramNote}</b></div>

          <div class="mas-scratch-wrap">
            <div class="mas-scratch-label">
              <span>NAFDAC MAS SILVER FOIL (DRAG TO SCRATCH)</span>
              <button type="button" class="mas-quick-btn" id="mas-quick-scratch">Quick Scratch</button>
            </div>
            <div class="mas-scratch-box">
              <div class="mas-pin-under">
                <div class="mas-pin-code">${carton.masPin}</div>
                <div class="mas-pin-sub">SMS TO 38353</div>
              </div>
              <canvas class="mas-scratch-canvas" id="mas-canvas" width="320" height="74"></canvas>
            </div>
            <div class="mas-sms-box" id="mas-sms-box">
              Scratch off the silver foil to check the PIN via NAFDAC SMS 38353...
            </div>
          </div>
        </div>

        <div class="mas-ledger">
          <div class="mas-carton-top">
            <span class="mas-tag mas-tag--ledger">AUNTIE JOKE’S REFERENCE LEDGER</span>
            <span class="mas-cost">CLUES: ${cluesNow}/3</span>
          </div>
          <div class="mas-field"><span>VERIFIED PREFIX</span><b class="mas-good">${carton.authenticPrefix}-XXXX</b></div>
          <div class="mas-field"><span>FIFTH LINE FLAG</span><b class="mas-bad">5L-IDM-XXXX (“DO NOT DISPENSE”)</b></div>
          <div class="mas-field"><span>REAL HOLOGRAM</span><b>Sharp green-to-gold micro-prism</b></div>
          <div class="mas-field"><span>REAL EXPIRY</span><b>Cleanly embossed, never overstamped</b></div>
          <div class="mas-hint-box" id="mas-verdict-hint">
            Compare the carton’s batch code, hologram, and scratched MAS PIN against Auntie Joke’s ledger before deciding.
          </div>
        </div>
      </div>

      <div class="mas-actions">
        <button type="button" class="sim-choice mas-act--refuse" id="mas-refuse">
          <b>${carton.isCounterfeit ? `Refuse Carton & Log Syndicate Clue (${Math.min(3, cluesNow + 1)}/3)` : 'Flag & Return Carton'}</b>
          <span>${carton.isCounterfeit ? 'Protects Surulere patients · +Trust · Advances NAFDAC Sting' : 'Careful! Verify whether this batch is actually genuine first'}</span>
        </button>
        <button type="button" class="sim-choice mas-act--accept" id="mas-accept">
          <b>${carton.isCounterfeit ? `Shelf 6 Cut-Price Units (−${fmtNaira(carton.unitCost * 6)})` : 'Approve & Verify Genuine Batch'}</b>
          <span>${carton.isCounterfeit ? 'Cheap margin today · Risks Pharmacy Board strike & −6 Trust' : 'Confirms clean supply · +2 Trust'}</span>
        </button>
      </div>
    </div>
  `;

  const canvas = modalEl.querySelector('#mas-canvas') as HTMLCanvasElement | null;
  const smsBox = modalEl.querySelector('#mas-sms-box') as HTMLElement | null;
  const verdictHint = modalEl.querySelector('#mas-verdict-hint') as HTMLElement | null;

  let scratched = false;
  let dragging = false;
  let lastTick = 0;

  const revealSms = () => {
    if (scratched) return;
    scratched = true;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    if (smsBox) {
      smsBox.textContent = carton.smsReply;
      smsBox.classList.add(carton.isCounterfeit ? 'mas-sms--danger' : 'mas-sms--ok');
    }
    if (verdictHint) {
      verdictHint.innerHTML = carton.isCounterfeit
        ? `<b style="color:#fca5a5">COUNTERFEIT CONFIRMED:</b> ${carton.redFlags.join(' · ')}.`
        : `<b style="color:#6ee7b7">AUTHENTIC BATCH CONFIRMED:</b> PIN verified clean on NAFDAC 38353.`;
    }
    callbacks.onScratchFeedback?.();
  };

  if (canvas) {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      // Paint realistic brushed silver NAFDAC scratch foil
      const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      grad.addColorStop(0, '#c7cdd6');
      grad.addColorStop(0.45, '#e5e9f0');
      grad.addColorStop(0.55, '#9ea7b4');
      grad.addColorStop(1, '#cfd5de');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1;
      for (let x = -canvas.height; x < canvas.width + canvas.height; x += 10) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + canvas.height, canvas.height);
        ctx.stroke();
      }
      ctx.fillStyle = '#334155';
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SCRATCH SILVER FOIL · NAFDAC 38353', canvas.width / 2, canvas.height / 2);

      const scratchAt = (clientX: number, clientY: number) => {
        if (scratched) return;
        const rect = canvas.getBoundingClientRect();
        const sx = ((clientX - rect.left) / Math.max(1, rect.width)) * canvas.width;
        const sy = ((clientY - rect.top) / Math.max(1, rect.height)) * canvas.height;
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        ctx.beginPath();
        ctx.arc(sx, sy, 19, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        const now = performance.now();
        if (now - lastTick > 95) {
          lastTick = now;
          callbacks.onScratchFeedback?.();
          const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          if (computeScratchCoverage(data) >= 0.42) {
            revealSms();
          }
        }
      };

      const onDown = (e: PointerEvent) => {
        dragging = true;
        canvas.setPointerCapture?.(e.pointerId);
        scratchAt(e.clientX, e.clientY);
      };
      const onMove = (e: PointerEvent) => {
        if (!dragging) return;
        scratchAt(e.clientX, e.clientY);
      };
      const onUp = () => {
        dragging = false;
      };

      canvas.addEventListener('pointerdown', onDown);
      canvas.addEventListener('pointermove', onMove);
      canvas.addEventListener('pointerup', onUp);
      canvas.addEventListener('pointercancel', onUp);
    }
  }

  modalEl.querySelector('#mas-quick-scratch')?.addEventListener('click', () => revealSms());
  modalEl.querySelector('#mas-refuse')?.addEventListener('click', () => callbacks.onRefuse(scratched));
  modalEl.querySelector('#mas-accept')?.addEventListener('click', () => callbacks.onAccept(scratched));
  modalEl.querySelector('#mas-cancel')?.addEventListener('click', () => callbacks.onCancel?.());

  return () => {
    dragging = false;
  };
}
