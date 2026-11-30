import type { CharacterLook, HeadShape } from './look';

/**
 * Characters as vector illustration, not geometry.
 *
 * The concept frame is a painted 2.5D diorama: the room has depth, but the people
 * are drawn. Rebuilding them as boxes inside WebGL was chasing that look with the
 * wrong tool — every edge had to be modelled, lit and merged, and it still read as
 * programmer art.
 *
 * An SVG figure costs no draw calls, no triangles, no texture memory and no merge
 * pass. It scales crisply on a 2x phone, and it can carry the two things boxes can
 * never afford: an ink outline and painted two-tone shading.
 *
 * The camera looks down 43 degrees from the south-east, so the figure is drawn in a
 * three-quarter view with the head largest and the feet foreshortened. Everything is
 * authored in a 64 x 128 box with the feet on y = 124, so one `width` scales the
 * whole cast consistently.
 */

export interface SpriteOptions {
  /** Rendered width in CSS pixels. Height is 2x. */
  width?: number;
  /** Adds a soft contact shadow ellipse. */
  shadow?: boolean;
  /** Flip horizontally so a queued customer can face the counter. */
  flip?: boolean;
}

export interface SpriteGeometry {
  svg: string;
  width: number;
  height: number;
}

const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;

/** Darken a colour by a fraction, for the shadow side of a form. */
export function shade(color: number, amount: number): string {
  const r = Math.round((((color >> 16) & 0xff) * (1 - amount)));
  const g = Math.round((((color >> 8) & 0xff) * (1 - amount)));
  const b = Math.round((color & 0xff) * (1 - amount));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

export function lighten(color: number, amount: number): string {
  const r = Math.round(((color >> 16) & 0xff) + (255 - ((color >> 16) & 0xff)) * amount);
  const g = Math.round(((color >> 8) & 0xff) + (255 - ((color >> 8) & 0xff)) * amount);
  const b = Math.round((color & 0xff) + (255 - (color & 0xff)) * amount);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

const INK = '#241a14';
const WHITE = '#f6f1e6';

/** One decimal, no trailing .0: keeps the markup readable and the tests exact. */
const num = (n: number): string => {
  const v = Math.round(n * 10) / 10;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
};

/** Blend two packed RGB colours, t towards b. */
function mix(a: number, b: number, t: number): number {
  const ch = (shift: number): number =>
    Math.round(((a >> shift) & 0xff) * (1 - t) + ((b >> shift) & 0xff) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/**
 * Skull metrics per head shape, in sprite coordinates. Width and jaw do the reading
 * at 80 px; the chin rise is what separates a soft round jaw from a squared one.
 */
interface HeadMetrics {
  w: number;
  top: number;
  chin: number;
  /** Jaw width as a fraction of skull width. */
  jaw: number;
  /** How far the jaw corners sit above the chin. */
  chinRise: number;
}

const HEAD_METRICS: Record<HeadShape, HeadMetrics> = {
  round: { w: 15.2, top: 11.6, chin: 45.4, jaw: 0.62, chinRise: 2.4 },
  long: { w: 12.6, top: 10.2, chin: 45.8, jaw: 0.52, chinRise: 1.2 },
  square: { w: 15.8, top: 12.0, chin: 45.2, jaw: 0.86, chinRise: 0.8 },
};

/** Symmetric head outline: temples at full width, jaw tapered by the shape. */
function headOutline(m: HeadMetrics): string {
  const h = m.chin - m.top;
  const rx = m.w;
  const jaw = rx * m.jaw;
  const right = 32 + rx;
  const left = 32 - rx;
  const yTemple = m.top + h * 0.34;
  const yWide = m.top + h * 0.62;
  const yJaw = m.top + h * 0.92;
  const corner = m.chin - m.chinRise;
  return [
    `M32 ${num(m.top)}`,
    `C ${num(32 + rx * 0.62)} ${num(m.top)}, ${num(right)} ${num(m.top + h * 0.1)}, ${num(right)} ${num(yTemple)}`,
    `C ${num(right)} ${num(yWide)}, ${num(32 + jaw)} ${num(yJaw)}, ${num(32 + jaw * 0.8)} ${num(corner)}`,
    `Q ${num(32 + jaw * 0.42)} ${num(m.chin)}, 32 ${num(m.chin)}`,
    `Q ${num(32 - jaw * 0.42)} ${num(m.chin)}, ${num(32 - jaw * 0.8)} ${num(corner)}`,
    `C ${num(32 - jaw)} ${num(yJaw)}, ${num(left)} ${num(yWide)}, ${num(left)} ${num(yTemple)}`,
    `C ${num(left)} ${num(m.top + h * 0.1)}, ${num(32 - rx * 0.62)} ${num(m.top)}, 32 ${num(m.top)}`,
    'Z',
  ].join(' ');
}

/** The lit side: a narrow crescent down the right cheek and jaw, inside the outline. */
function cheekShadow(m: HeadMetrics): string {
  const h = m.chin - m.top;
  const rx = m.w;
  const jaw = rx * m.jaw;
  const corner = m.chin - m.chinRise;
  return `M${num(32 + rx * 0.52)} ${num(m.top + 1)} C ${num(32 + rx * 0.92)} ${num(m.top + h * 0.12)}, ${num(32 + rx * 0.99)} ${num(m.top + h * 0.34)}, ${num(32 + rx * 0.94)} ${num(m.top + h * 0.52)} C ${num(32 + rx * 0.88)} ${num(m.top + h * 0.74)}, ${num(32 + jaw * 0.95)} ${num(corner - 1)}, ${num(32 + jaw * 0.6)} ${num(corner)} Q ${num(32 + jaw * 0.3)} ${num(m.chin - 1.8)}, 32 ${num(m.chin - 3)} C ${num(32 + jaw * 0.5)} ${num(m.chin - 5.4)}, ${num(32 + rx * 0.55)} ${num(m.top + h * 0.6)}, ${num(32 + rx * 0.52)} ${num(m.top + 1)} Z`;
}


/**
 * The beard, drawn rather than implied.
 *
 * `look.beard` shipped in the data and was honoured by the rig as a rectangle; the
 * SVG renderer ignored it, so a third of the men had a jaw their data contradicted.
 * Shape is the whole reading at 80 px: boxed fills the jaw, a chin strap draws a
 * line around it, a goatee leaves the cheeks bare. Elders grey out — one mix, no
 * extra texture, and it separates the old men from the young at a glance.
 */
function beardPaths(look: CharacterLook, m: HeadMetrics, eyeY: number, mouthY: number): string {
  if (!look.beard) return '';
  // Value, not just hue. Skin here is #3b200f and hair #1b1512 — a beard drawn in the
  // hair colour is a 6 px shape at 80 px with almost no luminance step, and it vanished
  // in the crowd. Half a step toward warm grey keeps it natural and makes it read.
  const base =
    look.face.age === 'elder'
      ? mix(look.hairColor, 0xd8cdb8, 0.62)
      : mix(look.hairColor, 0x7a6a56, 0.5);
  const colour = hex(base);
  const jaw = m.w * m.jaw;
  const chin = m.chin;
  // A lit rim, not an ink line: against dark skin an ink outline is the same value as
  // the beard, and the whole shape disappears. The rim is the beard's own colour
  // lifted a third, so it separates without looking drawn-on.
  const rim = lighten(base, 0.35);
  const mirror = (d: string): string =>
    `<path d="${d}" fill="${colour}" stroke="${rim}" stroke-width="1.1" stroke-linejoin="round"/>`;

  const moustache = `<path data-part="moustache" d="M${num(32 - 5.4)} ${num(mouthY - 3.2)} q5.4 -2.6 10.8 0 q-2.2 2.3 -5.4 2.1 q-3.2 0.2 -5.4 -2.1 z" fill="${colour}" stroke="${INK}" stroke-width="0.8" stroke-linejoin="round"/>`;

  if (look.beardStyle === 'chin') {
    // A band along the jawline, not a filled face: the cheeks stay bare.
    return `<g data-part="beard" data-beard="chin">
      <path d="M${num(32 - jaw * 1.02)} ${num(eyeY + 4.6)} C ${num(32 - jaw * 1.12)} ${num(chin - 7)}, ${num(32 - jaw * 0.62)} ${num(chin + 1.4)}, 32 ${num(chin + 1.8)} C ${num(32 + jaw * 0.62)} ${num(chin + 1.4)}, ${num(32 + jaw * 1.12)} ${num(chin - 7)}, ${num(32 + jaw * 1.02)} ${num(eyeY + 4.6)}" fill="none" stroke="${colour}" stroke-width="3.4" stroke-linecap="round"/>
      ${moustache}
    </g>`;
  }

  if (look.beardStyle === 'goatee') {
    return `<g data-part="beard" data-beard="goatee">
      ${mirror(
        `M${num(32 - 3.6)} ${num(chin - 9.4)} q3.6 -2 7.2 0 q1.8 4.8 -0.6 8.8 q-3 2.8 -6 0 q-2.4 -4 -0.6 -8.8 Z`,
      )}
      ${moustache}
    </g>`;
  }

  // Boxed: a filled horseshoe from temple to temple, with the mouth left proud.
  // Three strands in the darker base tone are what stop a flat fill reading as a mask.
  return `<g data-part="beard" data-beard="boxed">
    ${mirror(
      `M${num(32 - jaw * 1.06)} ${num(eyeY + 4)} C ${num(32 - jaw * 1.2)} ${num(chin - 9)}, ${num(32 - jaw * 0.92)} ${num(chin + 1)}, ${num(32 - jaw * 0.42)} ${num(chin + 1.6)} Q 32 ${num(chin + 2.2)} ${num(32 + jaw * 0.42)} ${num(chin + 1.6)} C ${num(32 + jaw * 0.92)} ${num(chin + 1)}, ${num(32 + jaw * 1.2)} ${num(chin - 9)}, ${num(32 + jaw * 1.06)} ${num(eyeY + 4)} C ${num(32 + jaw * 0.72)} ${num(eyeY + 8.6)}, ${num(32 - jaw * 0.72)} ${num(eyeY + 8.6)}, ${num(32 - jaw * 1.06)} ${num(eyeY + 4)} Z`,
    )}
    <path d="M${num(28.4)} ${num(mouthY + 1.6)} q-0.6 3 ${num(0.4)} 5 M32 ${num(mouthY + 1.2)} q0.4 3.4 0 5.6 M${num(35.6)} ${num(mouthY + 1.6)} q0.6 3 ${num(-0.4)} 5" fill="none" stroke="${shade(base, 0.45)}" stroke-width="0.9" stroke-linecap="round" opacity="0.75"/>
    ${moustache}
  </g>`;
}

/** The shoulder bag: a diagonal strap and a body at the hip, breaking the box. */
function shoulderBag(accent: number): string {
  const strap = shade(accent, 0.25);
  return `
    <g data-part="bag">
      <path data-part="bag-strap" d="M44 49 L20 86" stroke="${strap}" stroke-width="4.6" stroke-linecap="round" fill="none"/>
      <path d="M7.5 84.5 h12.5 c1.8 0 2.8 1 2.8 2.8 v13 c0 1.8 -1 2.8 -2.8 2.8 h-12.5 c-1.8 0 -2.8 -1 -2.8 -2.8 v-13 c0 -1.8 1 -2.8 2.8 -2.8 z" fill="${hex(accent)}" stroke="${INK}" stroke-width="1.3"/>
      <path d="M12.5 84.5 v-3.6 h4.6 v3.6" fill="none" stroke="${INK}" stroke-width="1.2"/>
      <path d="M8 91.5 h12" stroke="${strap}" stroke-width="1.2" opacity="0.9"/>
    </g>`;
}

/** Torso + hips, per outfit family. All coordinates sit inside the 64 x 128 box. */
function torsoPaths(
  outfit: CharacterLook['outfit'],
  top: number,
  bottom: number,
  accent: number,
): string {
  const topFill = hex(top);
  const shadowFill = shade(top, 0.16);
  const bottomFill = hex(bottom);
  const bottomShadow = shade(bottom, 0.16);

  switch (outfit) {
    case 'shirt':
      // Office runner: collar, placket and tie.
      //
      // This torso used to be whatever the palette rolled, and a third of the runners
      // came out in cream — the same value as the terracotta floor and the sage wall,
      // so the body dissolved at 40 px and the tie was the only thing left. The
      // archetype now pins a cool indigo shirt (3.3:1 against the floor, 2.6:1 against
      // the wall) and widens the tie to 7 units of warm ochre (3.4:1 against the
      // shirt). The collar is cream, not a lighter shirt tone: at 40 px a pale V at the
      // neck plus a bright vertical below it is the whole "shirt and tie" read.
      return `
        <path d="M19 46 h26 c3 0 4 2 4 4 l1 32 c0 2 -2 4 -4 4 h-26 c-2 0 -4 -2 -4 -4 l1 -32 c0 -2 1 -4 4 -4 z" fill="${topFill}" stroke="${INK}" stroke-width="1.3"/>
        <path d="M32 46 h13 c3 0 4 2 4 4 l1 32 c0 2 -2 4 -4 4 h-14 z" fill="${shadowFill}"/>
        <path d="M32 50 v33" stroke="${shade(top, 0.42)}" stroke-width="1"/>
        <path d="M25.6 46 l6.4 7.4 l6.4 -7.4" fill="none" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/>
        <path d="M25.6 46 l5.2 2.4 l-1.6 3.6 l-4.4 -4 z" fill="${hex(0xe8dcc4)}" stroke="${INK}" stroke-width="0.8"/>
        <path d="M38.4 46 l-5.2 2.4 l1.6 3.6 l4.4 -4 z" fill="${hex(0xe8dcc4)}" stroke="${INK}" stroke-width="0.8"/>
        <path d="M32 52.2 l-3.4 2.8 l3.4 5.9 l3.4 -5.9 z" fill="${hex(accent)}" stroke="${INK}" stroke-width="0.9" stroke-linejoin="round"/>
        <path d="M32 60 l-4.1 3.4 l4.1 21.6 l4.1 -21.6 z" fill="${hex(accent)}" stroke="${INK}" stroke-width="1" stroke-linejoin="round"/>
        <path d="M32 62 v19" stroke="${lighten(accent, 0.4)}" stroke-width="0.8" opacity="0.6"/>
        <path d="M39.6 60 h6.4 v6.4 h-6.4 z" fill="none" stroke="${shade(top, 0.42)}" stroke-width="1"/>
        <path d="M40.4 60.8 h4.8" stroke="${hex(accent)}" stroke-width="1.1"/>`;
    case 'agbada':
      return `
        <path d="M18 46 h28 c3 0 5 2 5 5 l6 62 c0 3 -2 5 -5 5 h-40 c-3 0 -5 -2 -5 -5 l6 -62 c0 -3 2 -5 5 -5 z" fill="${topFill}" stroke="${INK}" stroke-width="1.4"/>
        <path d="M36 46 h10 c3 0 5 2 5 5 l6 62 c0 3 -2 5 -5 5 h-10 z" fill="${shadowFill}"/>
        <path d="M24 44 l8 8 l8 -8" fill="none" stroke="${hex(top)}" stroke-width="3"/>
        <path d="M22 108 h24" stroke="${INK}" stroke-width="0.8" opacity="0.25"/>`;
    case 'wrapper':
      return `
        <path d="M20 46 h24 c2 0 4 2 4 4 v20 h-32 v-20 c0 -2 2 -4 4 -4 z" fill="${topFill}" stroke="${INK}" stroke-width="1.3"/>
        <path d="M32 46 h12 c2 0 4 2 4 4 v20 h-16 z" fill="${shadowFill}"/>
        <path d="M15 70 h34 c2 0 3 2 3 4 l3 40 c0 3 -2 4 -4 4 h-38 c-2 0 -4 -1 -4 -4 l3 -40 c0 -2 1 -4 3 -4 z" fill="${bottomFill}" stroke="${INK}" stroke-width="1.3"/>
        <path d="M32 70 h17 c2 0 3 2 3 4 l3 40 c0 3 -2 4 -4 4 h-19 z" fill="${bottomShadow}"/>
        <path d="M14 72 h36" stroke="${hex(top)}" stroke-width="2.4" opacity="0.8"/>`;
    case 'kaftan':
      return `
        <path d="M19 46 h26 c3 0 4 2 4 4 l4 66 c0 3 -2 4 -5 4 h-32 c-3 0 -5 -1 -5 -4 l4 -66 c0 -2 1 -4 4 -4 z" fill="${topFill}" stroke="${INK}" stroke-width="1.4"/>
        <path d="M32 46 h13 c3 0 4 2 4 4 l4 66 c0 3 -2 4 -5 4 h-16 z" fill="${shadowFill}"/>
        <path d="M22 50 h20 v5 h-20 z" fill="${hex(0xd8c9a8)}" opacity="0.75"/>
        <path d="M26 116 h12" stroke="${INK}" stroke-width="0.8" opacity="0.3"/>`;
    case 'hoodie':
      return `
        <path d="M19 48 h26 c3 0 4 2 4 4 l1 36 c0 2 -1 4 -4 4 h-28 c-3 0 -4 -2 -4 -4 l1 -36 c0 -2 1 -4 4 -4 z" fill="${topFill}" stroke="${INK}" stroke-width="1.4"/>
        <path d="M32 48 h13 c3 0 4 2 4 4 l1 36 c0 2 -1 4 -4 4 h-14 z" fill="${shadowFill}"/>
        <path d="M23 34 c-4 2 -5 8 -4 12 c1 3 5 4 7 3 l2 -13 z" fill="${topFill}" stroke="${INK}" stroke-width="1.2"/>
        <path d="M26 58 h-6 v14 h12 v-14 z" fill="${shade(top, 0.1)}" stroke="${INK}" stroke-width="0.8"/>
        <path d="M29 50 v10 M35 50 v10" stroke="${hex(0xd8c9a8)}" stroke-width="1.2"/>`;
    case 'tunic':
      return `
        <path d="M19 46 h26 c3 0 5 2 5 5 l1 30 c0 3 -2 5 -5 5 h-28 c-3 0 -5 -2 -5 -5 l1 -30 c0 -3 2 -5 5 -5 z" fill="${topFill}" stroke="${INK}" stroke-width="1.4"/>
        <path d="M32 46 h13 c3 0 5 2 5 5 l1 30 c0 3 -2 5 -5 5 h-14 z" fill="${shadowFill}"/>
        <path d="M17 78 h30 l-1 8 h-28 z" fill="${shadowFill}" stroke="${INK}" stroke-width="1"/>`;
    case 'tee':
    default:
      return `
        <path d="M20 47 h24 c3 0 4 2 4 4 l1 30 c0 2 -2 4 -4 4 h-26 c-2 0 -4 -2 -4 -4 l1 -30 c0 -2 1 -4 4 -4 z" fill="${topFill}" stroke="${INK}" stroke-width="1.3"/>
        <path d="M32 47 h12 c3 0 4 2 4 4 l1 30 c0 2 -2 4 -4 4 h-13 z" fill="${shadowFill}"/>`;
  }
}

function legs(outfit: CharacterLook['outfit'], bottom: number): string {
  const covered = outfit === 'agbada' || outfit === 'wrapper' || outfit === 'kaftan';
  const trouser = hex(bottom);
  const trouserDark = shade(bottom, 0.18);
  if (covered) {
    // Feet only: the garment hem hides the legs, exactly as it does in the reference.
    return `
      <path d="M21 112 h9 l2 12 h-11 z" fill="${hex(0x2a2320)}" stroke="${INK}" stroke-width="1.1"/>
      <path d="M34 112 h9 l1 12 h-11 z" fill="${hex(0x2a2320)}" stroke="${INK}" stroke-width="1.1"/>`;
  }
  return `
    <path d="M22 84 h9 v34 h-9 z" fill="${trouser}" stroke="${INK}" stroke-width="1.2"/>
    <path d="M33 84 h9 v34 h-9 z" fill="${trouser}" stroke="${INK}" stroke-width="1.2"/>
    <path d="M31 84 h2 v34 h-2 z" fill="${trouserDark}"/>
    <path d="M19 117 h12 l3 7 h-13 z" fill="${hex(0x2a2320)}" stroke="${INK}" stroke-width="1.1"/>
    <path d="M33 117 h12 l2 7 h-13 z" fill="${hex(0x2a2320)}" stroke="${INK}" stroke-width="1.1"/>`;
}

function arms(
  outfit: CharacterLook['outfit'],
  top: number,
  skin: number,
  armOut: -1 | 0 | 1,
): string {
  const sleeve = hex(top);
  const sleeveDark = shade(top, 0.16);
  const bareArm = outfit === 'tee' || outfit === 'wrapper' || outfit === 'hoodie';
  const lower = bareArm ? hex(skin) : sleeve;
  const lowerDark = bareArm ? shade(skin, 0.18) : sleeveDark;

  const left = `
    <path d="M17 50 c-3 0 -5 2 -5 5 l-1 22 c0 2 1 4 3 4 c2 0 4 -2 4 -4 l1 -20 z" fill="${sleeve}" stroke="${INK}" stroke-width="1.2"/>
    <path d="M12 76 c-2 0 -3 2 -3 4 l0 14 c0 2 1 3 3 3 c2 0 3 -1 3 -3 l0 -14 c0 -2 -1 -4 -3 -4 z" fill="${lower}" stroke="${INK}" stroke-width="1.1"/>`;
  const right = `
    <path d="M47 50 c3 0 5 2 5 5 l1 22 c0 2 -1 4 -3 4 c-2 0 -4 -2 -4 -4 l-1 -20 z" fill="${sleeve}" stroke="${INK}" stroke-width="1.2"/>
    <path d="M52 76 c2 0 3 2 3 4 l0 14 c0 2 -1 3 -3 3 c-2 0 -3 -1 -3 -3 l0 -14 c0 -2 1 -4 3 -4 z" fill="${lower}" stroke="${INK}" stroke-width="1.1"/>`;

  // One arm hangs a few degrees away from the body. It is a six-degree rotation
  // around the shoulder: enough to break the outline at 80 px, small enough that the
  // hand never reaches the edge of the box.
  const tilt = (side: 'left' | 'right'): string => {
    const angle = side === 'left' ? (armOut === -1 ? 6 : 0) : armOut === 1 ? -6 : 0;
    if (!angle) return '';
    const pivot = side === 'left' ? '15 53' : '49 53';
    return `rotate(${angle} ${pivot})`;
  };

  return `
    <g${tilt('left') ? ` transform="${tilt('left')}"` : ''}>${left}</g>
    <g${tilt('right') ? ` transform="${tilt('right')}"` : ''}>${right}</g>
    <path d="M45 52 l1 20 l2 0 l-1 -20 z" fill="${sleeveDark}" opacity="0.7"/>
    <path d="M49 78 l0 14 l2 0 l0 -14 z" fill="${lowerDark}" opacity="0.7"/>`;
}

/**
 * What the archetype carries, drawn.
 *
 * All of it is inside the 64 x 128 authoring box, so it survives the atlas cell
 * unchanged and costs the batch nothing: these are paths in the same SVG the body
 * already rasterises once per look.
 */

/** A student's backpack, slung on one shoulder so the block clears the torso. */
function backpack(look: CharacterLook): string {
  // A light canvas block: at 40 px it has to sit against the shirt, not merge with
  // the hair behind it.
  const cloth = mix(look.accent, 0xf6f1e6, 0.3);
  const band = shade(cloth, 0.34);
  return `
    <g data-part="backpack">
      <path d="M5 57 q0 -10 10 -10 h10 q9 0 9 9 v26 q0 9 -9 9 h-10 q-10 0 -10 -10 z" fill="${hex(cloth)}" stroke="${INK}" stroke-width="1.5"/>
      <path d="M13 47 q7 -6 14 0" fill="none" stroke="${INK}" stroke-width="1.4" stroke-linecap="round"/>
      <path d="M6 68 h27" stroke="${band}" stroke-width="2.8"/>
      <path d="M8 81 h23" stroke="${band}" stroke-width="1.8" opacity="0.8"/>
      <path d="M28 60 v26" stroke="${band}" stroke-width="1.2" opacity="0.7"/>
      <rect x="10" y="71" width="8" height="5" rx="1" fill="${band}" opacity="0.85"/>
    </g>`;
}

/** The sling strap, over the far shoulder and across the chest. */
function backpackStraps(look: CharacterLook): string {
  const band = shade(look.accent, 0.34);
  return `
    <g data-part="backpack-straps">
      <path d="M42 47 q-7 8 -16 13" fill="none" stroke="${band}" stroke-width="3.6" stroke-linecap="round"/>
      <path d="M42 47 q-7 8 -16 13" fill="none" stroke="${INK}" stroke-width="0.9" stroke-linecap="round" opacity="0.5"/>
    </g>`;
}

/** A manila folder, held across the chest at a slight angle. */
function folderProp(look: CharacterLook): string {
  // Dark leather cover with cream papers, not the tan-on-tan it used to be: the old
  // folder measured 1.01:1 against the terracotta floor, i.e. a small tan block that
  // vanished whenever he stood in front of the floor rather than a shelf. The cover is
  // now 3.4:1 against the floor, the paper 6.4:1 against the cover, and the whole
  // shape is 27 x 23 authoring units so the corner clears his right silhouette.
  const paper = hex(0xf2e6cf);
  const cover = hex(0x6b4a2f);
  return `
    <g data-part="folder" transform="rotate(-14 46 75)">
      <rect x="34.6" y="57.6" width="21.4" height="10.4" rx="1" fill="${paper}" stroke="${INK}" stroke-width="0.9"/>
      <path d="M37.2 60.4 h13.6 M37.2 63 h10.4" stroke="${shade(0xe8dcc4, 0.28)}" stroke-width="0.9"/>
      <rect x="33" y="63.2" width="27" height="23" rx="1.2" fill="${cover}" stroke="${INK}" stroke-width="1.6"/>
      <path d="M33 69.4 h27" stroke="${shade(0x6b4a2f, 0.32)}" stroke-width="1.4"/>
      <rect x="52.4" y="60.8" width="7.6" height="3.4" rx="1" fill="${cover}" stroke="${INK}" stroke-width="1"/>
      <rect x="35.8" y="73" width="11.6" height="7.6" rx="0.8" fill="${paper}" stroke="${INK}" stroke-width="0.8"/>
      <path d="M37.6 75.4 h7.6 M37.6 77.4 h5.4" stroke="${shade(0xe8dcc4, 0.3)}" stroke-width="0.7"/>
      <path d="M33.4 84.6 h26" stroke="${shade(0x6b4a2f, 0.4)}" stroke-width="1.1" opacity="0.8"/>
    </g>
    <ellipse cx="33.6" cy="86.2" rx="3.6" ry="3.4" fill="${hex(look.skin)}" stroke="${INK}" stroke-width="1"/>`;
}

/** A phone in a raised hand, screen lit: the waiting-student tell. */
function phoneProp(look: CharacterLook): string {
  // Held out to the side, not against the chest. The old phone sat at x 36-47, inside
  // the torso silhouette, so at 40 px it read as a pale patch on his shirt. Out at
  // x 46-58 it clears the shoulder line and the bright screen reads against the wall.
  return `
    <g data-part="phone">
      <path d="M50 82 q-1 -4.6 -4 -7.6" fill="none" stroke="${hex(look.skin)}" stroke-width="3.6" stroke-linecap="round"/>
      <g transform="rotate(-8 52 60)">
        <rect x="46" y="50" width="12" height="18.6" rx="2" fill="${INK}" stroke="${INK}" stroke-width="1"/>
        <rect x="47.6" y="51.8" width="8.8" height="14.8" rx="0.9" fill="${hex(0xeafcff)}" stroke="${WHITE}" stroke-width="0.5"/>
        <path d="M48.8 55 h6.2 M48.8 57.8 h4.8 M48.8 60.6 h5.6" stroke="${hex(0x8fb8c4)}" stroke-width="0.9" opacity="0.9"/>
      </g>
      <ellipse cx="45.4" cy="71.6" rx="3.5" ry="3.4" fill="${hex(look.skin)}" stroke="${INK}" stroke-width="0.9"/>
    </g>`;
}

/** The aunty's handbag, hanging from the hand below the hip. */
function handbagProp(look: CharacterLook): string {
  const leather = look.accent;
  return `
    <g data-part="handbag">
      <path d="M52 91 q1 4 0 6" fill="none" stroke="${shade(leather, 0.35)}" stroke-width="2.4" stroke-linecap="round"/>
      <path d="M41.5 91.5 h17 q2.8 0 2.8 2.8 v13 q0 2.8 -2.8 2.8 h-17 q-2.8 0 -2.8 -2.8 v-13 q0 -2.8 2.8 -2.8 z" fill="${hex(leather)}" stroke="${INK}" stroke-width="1.4"/>
      <path d="M45.5 91.5 v-4.2 q0 -5 4.9 -5 q4.9 0 4.9 5 v4.2" fill="none" stroke="${INK}" stroke-width="1.3"/>
      <path d="M47.6 98.6 h5.8 v3.6 h-5.8 z" fill="${hex(0xd8c9a8)}" stroke="${INK}" stroke-width="0.8"/>
      <path d="M42 105.4 h16.5" stroke="${shade(leather, 0.32)}" stroke-width="1.1" opacity="0.85"/>
    </g>`;
}

/**
 * A child at the mother's hem.
 *
 * 40 authoring units tall — a little over half her height — with the same ink
 * outline and two-tone shading as the adults, so they read as part of the same
 * drawing rather than as decals. `x` is the centre of the child's head; the figure
 * stands on the same y = 124 floor line.
 */
function childFigure(
  x: number,
  look: CharacterLook,
  dress: number,
  opts: { flip: boolean; scale: number; light?: number },
): string {
  const skin = hex(look.skin);
  const cloth = opts.light ? lighten(dress, opts.light) : hex(dress);
  const clothDark = shade(dress, 0.18);
  const hair = hex(look.hairColor);
  const dir = opts.flip ? -1 : 1;
  const s = opts.scale;
  const at = (n: number): string => num(x + n * dir * s);
  const y = (n: number): string => num(124 - (124 - n) * s);
  return `
    <g data-part="child" data-side="${opts.flip ? 'right' : 'left'}">
      <path d="M${at(-3.6)} ${y(112)} h3.2 v12 h-3.2 z" fill="${hex(0x2a2320)}" stroke="${INK}" stroke-width="1"/>
      <path d="M${at(0.4)} ${y(112)} h3.2 v12 h-3.2 z" fill="${hex(0x2a2320)}" stroke="${INK}" stroke-width="1"/>
      <path d="M${at(-6.4)} ${y(94)} q0 -3.4 3.4 -3.4 h6 q3.4 0 3.4 3.4 l1.6 19 h-16 z" fill="${cloth}" stroke="${INK}" stroke-width="1.1"/>
      <path d="M${at(0)} ${y(91)} h4 q3 0 3.2 3 l1.4 19 h-8.6 z" fill="${clothDark}" opacity="0.75"/>
      <path d="M${at(-7.6)} ${y(98)} q-1 6 0 10" fill="none" stroke="${skin}" stroke-width="2.8" stroke-linecap="round"/>
      <path d="M${at(7.6)} ${y(98)} q1 6 0 10" fill="none" stroke="${skin}" stroke-width="2.8" stroke-linecap="round"/>
      <circle cx="${at(0)}" cy="${y(82)}" r="${num(6.5 * s)}" fill="${skin}" stroke="${INK}" stroke-width="1.1"/>
      <path d="M${at(-6.4)} ${y(81)} q2 -7 6.4 -7 q4.4 0 6.4 7 q-6.4 -2.8 -12.8 0 z" fill="${hair}" stroke="${INK}" stroke-width="0.9"/>
      <circle cx="${at(-2.4)}" cy="${y(82.4)}" r="0.9" fill="${INK}"/>
      <circle cx="${at(2.4)}" cy="${y(82.4)}" r="0.9" fill="${INK}"/>
      <path d="M${at(-1.9)} ${y(86)} q1.9 1.5 3.8 0" fill="none" stroke="${INK}" stroke-width="0.9" stroke-linecap="round"/>
    </g>`;
}

/**
 * The two children, both in front of the mother's skirt so they cannot disappear
 * behind it, and in a lighter cloth than hers so they separate at 40 px.
 */
function children(look: CharacterLook, motherBottom: number): { front: string } {
  const count = look.children ?? 0;
  if (count <= 0) return { front: '' };
  const first = childFigure(8.4, look, motherBottom, { flip: false, scale: 1, light: 0.3 });
  const second =
    count >= 2 ? childFigure(55.6, look, look.accent, { flip: true, scale: 0.94 }) : '';
  return { front: `${first}${second}` };
}

function head(look: CharacterLook): string {
  const skin = hex(look.skin);
  const skinDark = shade(look.skin, 0.16);
  const hair = hex(look.hairColor);
  const accent = hex(look.accent);
  const f = look.face;
  const m = HEAD_METRICS[f.headShape];
  const h = m.chin - m.top;
  const rx = m.w;
  const eyeY = m.top + h * 0.47;
  const eyeGap = f.eyeSpacing === 'wide' ? 13 : 9;
  const eyeCx = 32.8;
  const eyeR =
    (f.headShape === 'long' ? 2.75 : 3.1) +
    (f.age === 'young' ? 0.12 : f.age === 'elder' ? -0.22 : 0);
  const eyeRy = eyeR + 0.3;
  const leftEye = eyeCx - eyeGap / 2;
  const rightEye = eyeCx + eyeGap / 2;
  const mouthY = m.chin - 6.2;
  const mouthW = Math.min(9.2, rx * 0.58);
  const mouthX = 32.4;
  const lip = mix(look.skin, 0xb0563f, 0.38);

  const browY =
    eyeY - (f.browWeight === 'heavy' ? 4.3 : f.browWeight === 'medium' ? 5 : 5.5);
  const browW = f.browWeight === 'heavy' ? 2.9 : f.browWeight === 'medium' ? 2 : 1.3;
  const browArch = f.browWeight === 'heavy' ? -0.5 : f.browWeight === 'thin' ? -2.2 : -1.6;

  const mouth =
    f.mouth === 'smile'
      ? `<path data-part="mouth" d="M${num(mouthX - mouthW / 2)} ${num(mouthY)} q${num(mouthW / 2)} ${num(mouthW * 0.34)} ${num(mouthW)} 0" fill="none" stroke="${INK}" stroke-width="1.9" stroke-linecap="round"/>`
      : f.mouth === 'flat'
        ? `<path data-part="mouth" d="M${num(mouthX - mouthW / 2)} ${num(mouthY + 0.5)} h${num(mouthW)}" fill="none" stroke="${INK}" stroke-width="1.7" stroke-linecap="round"/>`
        : `<path data-part="mouth" d="M${num(mouthX - mouthW / 2)} ${num(mouthY)} q${num(mouthW / 2)} -2.3 ${num(mouthW)} 0 q${num(-mouthW / 2)} 4.8 ${num(-mouthW)} 0 Z" fill="${lip}" stroke="${INK}" stroke-width="0.9" stroke-linejoin="round"/>`;

  const cheekCut =
    f.cheek === 'cut'
      ? `
        <path data-part="cheek-left" d="M${num(32 - rx * 0.62)} ${num(eyeY + 4.2)} q-1.4 3.2 0.2 5.6" fill="none" stroke="${shade(look.skin, 0.34)}" stroke-width="1" opacity="0.55" stroke-linecap="round"/>
        <path data-part="cheek-right" d="M${num(32 + rx * 0.62)} ${num(eyeY + 4.2)} q1.4 3.2 -0.2 5.6" fill="none" stroke="${shade(look.skin, 0.34)}" stroke-width="1" opacity="0.55" stroke-linecap="round"/>`
      : '';

  // Age is legible at this size through the set of the mouth and the marks around
  // it, not through wrinkles. Two short nasolabial strokes and a heavier lid line.
  const ageMarks =
    f.age === 'elder'
      ? `
        <path d="M${num(32 + rx * 0.3)} ${num(mouthY - 3.4)} q-1.4 3.2 0.3 5.2" fill="none" stroke="${skinDark}" stroke-width="0.9" opacity="0.6" stroke-linecap="round"/>
        <path d="M${num(32 - rx * 0.3)} ${num(mouthY - 3.4)} q1.4 3.2 -0.3 5.2" fill="none" stroke="${skinDark}" stroke-width="0.9" opacity="0.6" stroke-linecap="round"/>
        <path d="M${num(leftEye - 2.6)} ${num(eyeY + eyeRy + 0.8)} q2.6 1.2 5.2 0" fill="none" stroke="${skinDark}" stroke-width="0.8" opacity="0.45" stroke-linecap="round"/>
        <path d="M${num(rightEye - 2.6)} ${num(eyeY + eyeRy + 0.8)} q2.6 1.2 5.2 0" fill="none" stroke="${skinDark}" stroke-width="0.8" opacity="0.45" stroke-linecap="round"/>`
      : '';

  const lensW = Math.min(7.4, eyeGap - 2.2);
  const glasses = look.glasses
    ? look.shades
      ? `<g data-part="glasses" data-lens="shade">
        <rect x="${num(leftEye - lensW / 2 - 0.8)}" y="${num(eyeY - 3.4)}" width="${num(eyeGap + lensW + 1.6)}" height="7.4" rx="2.6" fill="${INK}" fill-opacity="0.94" stroke="${INK}" stroke-width="1.2"/>
        <path d="M${num(leftEye - lensW * 0.2)} ${num(eyeY - 1.4)} h${num(lensW * 0.7)} M${num(rightEye - lensW * 0.2)} ${num(eyeY - 1.4)} h${num(lensW * 0.7)}" stroke="${WHITE}" stroke-width="0.9" opacity="0.4" stroke-linecap="round"/>
        <path d="M${num(leftEye - lensW / 2 - 0.8)} ${num(eyeY - 1)} h-3.4 M${num(rightEye + lensW / 2 + 0.8)} ${num(eyeY - 1)} h3.4" stroke="${INK}" stroke-width="1.5"/>
      </g>`
      : `<g data-part="glasses" data-lens="clear">
        <rect x="${num(leftEye - lensW / 2)}" y="${num(eyeY - 3)}" width="${num(lensW)}" height="6" rx="1.6" fill="${WHITE}" fill-opacity="0.12" stroke="${INK}" stroke-width="1.5"/>
        <rect x="${num(rightEye - lensW / 2)}" y="${num(eyeY - 3)}" width="${num(lensW)}" height="6" rx="1.6" fill="${WHITE}" fill-opacity="0.12" stroke="${INK}" stroke-width="1.5"/>
        <path d="M${num(leftEye + lensW / 2)} ${num(eyeY - 0.4)} h${num(eyeGap - lensW)}" stroke="${INK}" stroke-width="1.2"/>
        <path d="M${num(leftEye - lensW / 2)} ${num(eyeY - 1)} h-3 M${num(rightEye + lensW / 2)} ${num(eyeY - 1)} h3" stroke="${INK}" stroke-width="1.2"/>
      </g>`
    : '';

  const beard = beardPaths(look, m, eyeY, mouthY);
  const lips = look.beard
    ? `<ellipse cx="${num(mouthX)}" cy="${num(mouthY)}" rx="${num(mouthW * 0.66)}" ry="2.9" fill="${hex(lip)}" stroke="${INK}" stroke-width="0.7" opacity="0.95"/>`
    : '';

  const face = `
    <path data-part="head" d="${headOutline(m)}" fill="${skin}" stroke="${INK}" stroke-width="1.5"/>
    <path d="${cheekShadow(m)}" fill="${skinDark}" opacity="0.45"/>
    ${beard}
    <ellipse data-part="eye-left" cx="${num(leftEye)}" cy="${num(eyeY)}" rx="${num(eyeR)}" ry="${num(eyeRy)}" fill="${WHITE}" stroke="${INK}" stroke-width="0.9"/>
    <ellipse data-part="eye-right" cx="${num(rightEye)}" cy="${num(eyeY)}" rx="${num(eyeR)}" ry="${num(eyeRy)}" fill="${WHITE}" stroke="${INK}" stroke-width="0.9"/>
    <circle cx="${num(leftEye + 0.5)}" cy="${num(eyeY + 0.3)}" r="1.7" fill="${INK}"/>
    <circle cx="${num(rightEye + 0.5)}" cy="${num(eyeY + 0.3)}" r="1.7" fill="${INK}"/>
    <circle cx="${num(leftEye + 1.1)}" cy="${num(eyeY - 0.5)}" r="0.5" fill="${WHITE}" opacity="0.9"/>
    <circle cx="${num(rightEye + 1.1)}" cy="${num(eyeY - 0.5)}" r="0.5" fill="${WHITE}" opacity="0.9"/>
    <path data-part="brow-left" d="M${num(leftEye - 3.9)} ${num(browY + 0.4)} q3.9 ${num(browArch)} 7.6 0" fill="none" stroke="${INK}" stroke-width="${browW}" stroke-linecap="round"/>
    <path data-part="brow-right" d="M${num(rightEye - 3.7)} ${num(browY)} q3.9 ${num(browArch)} 7.6 0" fill="none" stroke="${INK}" stroke-width="${browW}" stroke-linecap="round"/>
    <path data-part="nose" d="M${num(32.8)} ${num(eyeY + 2.6)} q0.3 ${num(f.age === 'elder' ? 4 : 3.4)} -1.6 ${num(f.age === 'elder' ? 5 : 4.4)}" fill="none" stroke="${INK}" stroke-width="1.2" stroke-linecap="round" opacity="0.7"/>
    ${ageMarks}
    ${lips}
    ${mouth}
    ${cheekCut}
    ${glasses}
  `;

  let hairShape = '';
  switch (look.headpiece ?? look.hair) {
    case 'gele':
      // The aunty's crown: taller than the skull, wider at the folds, with the
      // layered wrap lines that separate it from a plain head tie at 50 px.
      hairShape = `
        <path d="M14 24 c-3 -9 5 -17 18 -17 c13 0 21 8 18 17 c-1 5 -4 4 -8 4 c-3 0 -5 -3 -10 -3 c-5 0 -7 3 -10 3 c-4 0 -7 1 -8 -4 z" fill="${accent}" stroke="${INK}" stroke-width="1.4"/>
        <path d="M18 12 c8 -6 20 -6 28 0" fill="none" stroke="${shade(look.accent, 0.3)}" stroke-width="1.7"/>
        <path d="M21 20 c7 2 15 2 22 0" fill="none" stroke="${shade(look.accent, 0.38)}" stroke-width="1.2" opacity="0.85"/>
        <path d="M28 8 q4 4 8 0" fill="none" stroke="${lighten(look.accent, 0.3)}" stroke-width="1.1" opacity="0.8"/>`;
      break;
    case 'headwrap':
      // The mama's tie: lower and softer than a gele, knotted on her left.
      hairShape = `
        <path d="M16 23 c-1 -8 6 -14 16 -14 c10 0 17 6 16 14 c-1 4 -5 3 -8 2 c-3 -1 -5 -2 -8 -2 c-3 0 -5 1 -8 2 c-3 1 -7 2 -8 -2 z" fill="${accent}" stroke="${INK}" stroke-width="1.4"/>
        <path d="M17 14 c3 -5 9 -7 15 -7" fill="none" stroke="${shade(look.accent, 0.3)}" stroke-width="1.4" opacity="0.9"/>
        <path d="M12 20 q-3 4 -1 7 q3 1 4 -2 q-1 -3 0 -5 z" fill="${shade(look.accent, 0.15)}" stroke="${INK}" stroke-width="1"/>`;
      break;
    case 'helmet':
      hairShape = `
        <path d="M16 22 c0 -10 7 -16 16 -16 c9 0 16 6 16 16 c0 3 -4 4 -6 2 c-3 -3 -7 -4 -10 -4 c-4 0 -8 1 -11 4 c-2 2 -5 1 -5 -2 z" fill="${accent}" stroke="${INK}" stroke-width="1.4"/>
        <path d="M19 17 q13 -8 26 1" fill="none" stroke="${WHITE}" stroke-width="1.4" opacity="0.7"/>`;
      break;
    case 'cap':
      hairShape = `
        <path d="M17 21 c0 -9 7 -15 15 -15 c8 0 15 6 15 15 z" fill="${accent}" stroke="${INK}" stroke-width="1.4"/>
        <path d="M47 21 q6 1 6 4 h-14 q5 -1 8 -4 z" fill="${shade(look.accent, 0.2)}" stroke="${INK}" stroke-width="1.2"/>`;
      break;
    case 'fula':
      hairShape = `
        <path d="M19 20 c0 -8 6 -13 13 -13 c7 0 13 5 13 13 z" fill="${hair}" stroke="${INK}" stroke-width="1.3"/>
        <path d="M19 19 h26" stroke="${accent}" stroke-width="2"/>`;
      break;
    case 'hijab':
      hairShape = `
        <path d="M16 30 c-1 -12 6 -20 16 -20 c10 0 17 8 16 20 c0 6 -4 10 -6 12 c-3 -6 -6 -8 -10 -8 c-4 0 -7 2 -10 8 c-2 -2 -6 -6 -6 -12 z" fill="${accent}" stroke="${INK}" stroke-width="1.4"/>`;
      break;
    case 'braids':
      hairShape = `
        <path d="M17 22 c0 -10 7 -16 15 -16 c8 0 15 6 15 16 c0 3 -3 4 -5 2 c-3 -3 -6 -4 -10 -4 c-4 0 -7 1 -10 4 c-2 2 -5 1 -5 -2 z" fill="${hair}" stroke="${INK}" stroke-width="1.3"/>
        <path d="M15 24 q-3 20 0 40 q4 3 6 -1 q-2 -20 -1 -39 z" fill="${hair}" stroke="${INK}" stroke-width="1.2"/>
        <path d="M49 24 q3 20 0 40 q-4 3 -6 -1 q2 -20 1 -39 z" fill="${hair}" stroke="${INK}" stroke-width="1.2"/>
        <path d="M17 30 q11 -6 30 0" fill="none" stroke="${shade(look.hairColor, 0.3)}" stroke-width="1" opacity="0.6"/>`;
      break;
    case 'afro':
      // One wide horseshoe, not a cap with buns: the mass has to clear the skull at
      // the temples, because there is only 3 units of headroom above a head this
      // large. The inner edge stops at the forehead so the eyes and brows stay clear.
      hairShape = `
        <path d="M16 34 C 9 30, 8 18, 15 12 C 19 8.4, 26 7.2, 32 7.2 C 38 7.2, 45 8.4, 49 12 C 56 18, 55 30, 48 34 C 46 30, 45 26, 44 22 C 40 19, 36 18, 32 18 C 28 18, 24 19, 20 22 C 19 26, 18 30, 16 34 Z" fill="${hair}" stroke="${INK}" stroke-width="1.3"/>
        <path d="M20 17 c4 -3 8 -4 12 -4 c4 0 8 1 12 4" fill="none" stroke="${shade(look.hairColor, 0.4)}" stroke-width="1.2" opacity="0.7"/>`;
      break;
    case 'fade':
      hairShape = `
        <path d="M17 22 c0 -10 7 -16 15 -16 c8 0 15 6 15 16 c0 2 -2 3 -4 2 c-3 -3 -7 -4 -11 -4 c-4 0 -8 1 -11 4 c-2 1 -4 0 -4 -2 z" fill="${hair}" stroke="${INK}" stroke-width="1.3"/>
        <path d="M17.5 20 q-1.6 6 0.4 10 q2.2 0.6 2.4 -1.6 q-1.4 -4 -0.6 -8 z" fill="${hair}" opacity="0.9"/>
        <path d="M46.5 20 q1.6 6 -0.4 10 q-2.2 0.6 -2.4 -1.6 q1.4 -4 0.6 -8 z" fill="${hair}" opacity="0.9"/>`;
      break;
    case 'lowcut':
      hairShape = `
        <path d="M18 21 c1 -9 6 -14 14 -14 c8 0 13 5 14 14 c-4 -4 -8 -5 -14 -5 c-6 0 -10 1 -14 5 z" fill="${hair}" stroke="${INK}" stroke-width="1.2"/>`;
      break;
    case 'bald':
    default:
      hairShape = `<path d="M19 18 q13 -6 26 0" fill="none" stroke="${inkish(look)}" stroke-width="1.2" opacity="0.5"/>`;
      break;
  }

  // A styled crop follows the skull: the long head gets a narrower haircut, and age
  // takes volume off the top. Authored headgear is left exactly as drawn, because a
  // gele or a helmet is the identifying feature, not a hairstyle.
  if (!look.headpiece) {
    const volume = f.age === 'young' ? 1.04 : f.age === 'elder' ? 0.95 : 1;
    const squeeze = rx / 15.2;
    const dy = (m.top - 11.6) * 0.6;
    hairShape = `<g data-part="hair" transform="translate(0 ${num(dy)}) translate(32 20) scale(${num(squeeze * volume)} ${num(volume)}) translate(-32 -20)">${hairShape}</g>`;
  } else {
    hairShape = `<g data-part="hair">${hairShape}</g>`;
  }

  return `${face}${hairShape}`;
}

/** A soft hairline tone for bald characters, so the crown is not a flat blob. */
const inkish = (look: CharacterLook): string => shade(look.skin, 0.35);

export function characterSprite(look: CharacterLook, options: SpriteOptions = {}): SpriteGeometry {
  const width = options.width ?? 80;
  const height = width * 2;
  const flip = options.flip ? '<g transform="scale(-1,1) translate(-64,0)">' : '';
  const flipEnd = options.flip ? '</g>' : '';
  const shadow = options.shadow === false
    ? ''
    : `<ellipse cx="32" cy="123.4" rx="19" ry="4.2" fill="#000" opacity="0.16"/>`;

  const tilt = look.posture.headTilt;
  const forward = look.posture.lean ?? 0;
  // Forward lean lifts the head and shoulders toward the counter. The neck is
  // covered by the collar, so a 3-5 unit rise reads as leaning in, not as a gap.
  const headMarkup = `${
    forward ? `<g transform="translate(0 ${num(-forward * 0.55)})">` : ''
  }${
    tilt ? `<g transform="rotate(${num(tilt)} 32 46)">${head(look)}</g>` : head(look)
  }${forward ? '</g>' : ''}`;

  const kids = children(look, look.bottom);

  // Posture: the upper body leans from the hem, not the hips, so the shoulder line
  // tilts while the legs and shoes stay planted on y = 124.
  const lean = look.posture.shoulderTilt;
  const upper = `
    ${torsoPaths(look.outfit, look.top, look.bottom, look.accent)}
    ${look.bag ? shoulderBag(look.accent) : ''}
    ${arms(look.outfit, look.top, look.skin, look.posture.armOut)}
    ${look.carry === 'backpack' ? backpack(look) : ''}
    ${look.carry === 'backpack' ? backpackStraps(look) : ''}
    ${look.carry === 'folder' ? folderProp(look) : ''}
    ${look.phone ? phoneProp(look) : ''}
    ${look.carry === 'handbag' ? handbagProp(look) : ''}
    ${headMarkup}
  `;

  // The runner leans from the hips: a few degrees of body plus the lifted head is
  // enough to read as "in a hurry" without changing where the feet stand.
  const body = `
    ${legs(look.outfit, look.bottom)}
    ${
      lean
        ? `<g transform="rotate(${num(lean)} 32 112)">${
            forward ? `<g transform="rotate(${num(forward * 0.55)} 32 112)">${upper}</g>` : upper
          }</g>`
        : forward
          ? `<g transform="rotate(${num(forward * 0.55)} 32 112)">${upper}</g>`
          : upper
    }
    ${kids.front}
  `;

  // Foreshorten for a camera 43 degrees above the floor, and let the look's build
  // and height reach the drawing: a crowd of identically-proportioned sprites is
  // the same clone problem in a different renderer. 0.93 rather than 0.94 leaves a
  // pixel of headroom so the tallest, fullest-haired figure still fits the box.
  const sx = 0.94 * look.build;
  const sy = 0.93 * look.height;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 128" width="${width}" height="${height}" class="char-sprite" style="overflow:visible">
    ${shadow}
    ${flip}<g transform="translate(32 124) scale(${sx.toFixed(3)} ${sy.toFixed(3)}) translate(-32 -124)">${body}</g>${flipEnd}
  </svg>`;

  return { svg, width, height };
}

/** Inline the sprite as DOM rather than an <img>: no network, no decode, crisp at 2x. */
export function spriteElement(look: CharacterLook, options: SpriteOptions = {}): HTMLSpanElement {
  const { svg, width, height } = characterSprite(look, options);
  const el = document.createElement('span');
  el.className = 'char-sprite-host';
  el.style.cssText = `position:absolute;left:0;top:0;width:${width}px;height:${height}px;pointer-events:none;will-change:transform`;
  el.innerHTML = svg;
  return el;
}
