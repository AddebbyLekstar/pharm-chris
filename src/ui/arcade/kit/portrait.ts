import * as THREE from 'three';
import type { CustomerMood } from '../../../sim/types';
import { buildCharacterRig, type CharacterRig } from './characterRig';
import type { CharacterLook } from './look';

/**
 * The dialogue portrait.
 *
 * The narrative brief needs a face in the dialogue card, and the spec's P5 hook is
 * specific: a close-up at **22° fov, ~4 m, constrained to the street-side arc of
 * ±25° around the established 45° azimuth**, rendered from the same mesh the room
 * uses so the face in the card is the person standing at the counter. No second art
 * pass, no portrait sprites that drift from the rig.
 *
 * The rig draws its face from named parts (brows, mouth), so the four emotional
 * states are geometry, not textures: `applyExpression` moves those parts and nothing
 * else. Everything here is pure three.js, so it is asserted in tests without a GPU;
 * only `PortraitStudio`'s default renderer touches WebGL, and it degrades to `null`
 * when there is no context (jsdom, a locked-down WebView), which the card treats as
 * "draw the monogram instead".
 */

/** Spec §10: 22° fov at ~4 m. Keep these two numbers together. */
export const PORTRAIT_FOV = 22;
export const PORTRAIT_DISTANCE = 4;

/** Backdrop standoff from the head along the view axis, and its cover margin. */
export const BACKDROP_BEHIND = 1.6;
export const BACKDROP_OVERSCAN = 1.25;

/** The established room azimuth, and how far a cutaway set may swing off it. */
export const PORTRAIT_AZIMUTH_DEG = 45;
export const PORTRAIT_AZIMUTH_SWING_DEG = 25;

export const PORTRAIT_WIDTH = 256;
export const PORTRAIT_HEIGHT = 320;

export type PortraitExpression = 'calm' | 'skeptical' | 'angry' | 'worried';

/**
 * Five customer moods, four faces. Impatience and haggling both read as "not
 * convinced yet", so they share the raised-brow state rather than inventing a fifth
 * expression the rig cannot sell at 256 px.
 */
export function expressionForMood(mood: CustomerMood): PortraitExpression {
  switch (mood) {
    case 'Dramatic':
      return 'angry';
    case 'Desperate':
      return 'worried';
    case 'Haggling':
    case 'Hurried':
      return 'skeptical';
    case 'Patient':
    default:
      return 'calm';
  }
}

/** Clamp a requested yaw into the street-side arc. A cutaway set has no back wall. */
export function portraitAzimuth(requestedDeg: number): number {
  const min = PORTRAIT_AZIMUTH_DEG - PORTRAIT_AZIMUTH_SWING_DEG;
  const max = PORTRAIT_AZIMUTH_DEG + PORTRAIT_AZIMUTH_SWING_DEG;
  return Math.min(max, Math.max(min, requestedDeg));
}

/** Camera position on a level orbit at `PORTRAIT_DISTANCE`, measured from +Z toward +X. */
export function portraitCameraPosition(target: THREE.Vector3, azimuthDeg: number): THREE.Vector3 {
  const radians = (azimuthDeg * Math.PI) / 180;
  return new THREE.Vector3(
    target.x + Math.sin(radians) * PORTRAIT_DISTANCE,
    target.y,
    target.z + Math.cos(radians) * PORTRAIT_DISTANCE
  );
}

interface FacePose {
  /** Brow offsets from the authored rest position, mirror-symmetric unless stated. */
  browY: number;
  /** Absolute z-rotation for each brow; positive lifts the inner end on the left. */
  browRollLeft: number;
  browRollRight: number;
  mouthScale: [number, number];
  mouthY: number;
  mouthRoll: number;
}

const REST: FacePose = {
  browY: 0,
  browRollLeft: 0.12,
  browRollRight: -0.12,
  mouthScale: [1, 1],
  mouthY: 0,
  mouthRoll: 0,
};

/**
 * The four states, written as absolute poses rather than deltas so applying one twice
 * cannot drift the face.
 */
const POSES: Record<PortraitExpression, FacePose> = {
  calm: REST,
  // One brow up, mouth pulled to one side: the customer who has already decided you
  // are about to overcharge them.
  skeptical: {
    browY: 0.012,
    browRollLeft: -0.02,
    browRollRight: -0.34,
    mouthScale: [0.92, 1],
    mouthY: 0,
    mouthRoll: 0.18,
  },
  // Inner ends down, mouth tight and tall: a complaint, not a cartoon scowl.
  angry: {
    browY: -0.018,
    browRollLeft: -0.38,
    browRollRight: 0.38,
    mouthScale: [0.82, 1.45],
    mouthY: -0.002,
    mouthRoll: 0,
  },
  // Inner ends up, mouth compressed: the face that asks "are you sure this is real?"
  worried: {
    browY: 0.01,
    browRollLeft: 0.32,
    browRollRight: -0.32,
    mouthScale: [0.74, 1.12],
    mouthY: -0.004,
    mouthRoll: 0,
  },
};

const BROW_REST_Y = 0.355;
const MOUTH_REST_Y = 0.115;

/** Move the named face parts. Never rebuilds the rig, so the caller's geometry is reused. */
export function applyExpression(rig: CharacterRig, expression: PortraitExpression): void {
  const pose = POSES[expression] ?? REST;
  const brows: Array<[string, number]> = [
    ['brow-left', pose.browRollLeft],
    ['brow-right', pose.browRollRight],
  ];
  for (const [name, roll] of brows) {
    const mesh = rig.head.getObjectByName(name) as THREE.Mesh | undefined;
    if (!mesh) continue;
    mesh.position.y = BROW_REST_Y + pose.browY;
    mesh.rotation.z = roll;
  }
  const mouth = rig.head.getObjectByName('mouth') as THREE.Mesh | undefined;
  if (mouth) {
    mouth.position.y = MOUTH_REST_Y + pose.mouthY;
    mouth.rotation.z = pose.mouthRoll;
    mouth.scale.set(pose.mouthScale[0], pose.mouthScale[1], 1);
  }
}

export interface Portrait {
  dataUrl: string;
  expression: PortraitExpression;
}

/** Rasterise the built scene. Returns null when there is no usable GL context. */
export type PortraitRender = (scene: THREE.Scene, camera: THREE.PerspectiveCamera) => string | null;

export interface PortraitStudioOptions {
  render?: PortraitRender;
  width?: number;
  height?: number;
  /** Yaw inside the ±25° arc. Defaults to the established 45°. */
  azimuthDeg?: number;
}

/**
 * One renderer, one cache, one place that knows how a portrait is made.
 *
 * Keyed by the look and the expression: the same customer in the same mood is the
 * same 30 kB of PNG for the whole session, and a mood change is a different frame.
 * A null render is not cached — a transient context loss must not poison the card.
 */
export class PortraitStudio {
  public readonly width: number;
  public readonly height: number;
  private readonly render: PortraitRender;
  private readonly azimuthDeg: number;
  private readonly cache = new Map<string, Portrait>();

  constructor(options: PortraitStudioOptions = {}) {
    this.width = options.width ?? PORTRAIT_WIDTH;
    this.height = options.height ?? PORTRAIT_HEIGHT;
    this.azimuthDeg = portraitAzimuth(options.azimuthDeg ?? PORTRAIT_AZIMUTH_DEG);
    this.render = options.render ?? createWebGLPortraitRender(this.width, this.height);
  }

  /** The portrait for a look and mood, or null when this device cannot rasterise one. */
  public portraitFor(look: CharacterLook, mood: CustomerMood): Portrait | null {
    const expression = expressionForMood(mood);
    const key = `${lookKey(look)}|${expression}`;
    const cached = this.cache.get(key);
    if (cached) return cached;

    const { scene, camera } = buildPortraitScene(look, expression, {
      width: this.width,
      height: this.height,
      azimuthDeg: this.azimuthDeg,
    });
    const dataUrl = this.render(scene, camera);
    disposeScene(scene);
    if (!dataUrl) return null;

    const portrait: Portrait = { dataUrl, expression };
    this.cache.set(key, portrait);
    return portrait;
  }

  public clear(): void {
    this.cache.clear();
  }
}

interface SceneOptions {
  width: number;
  height: number;
  azimuthDeg: number;
}

/**
 * The stage: the rig, a paper backdrop, and a key/fill pair that flatters a face
 * rather than the room. Exported for the camera test and for future story beats that
 * need a second angle.
 */
export function buildPortraitScene(
  look: CharacterLook,
  expression: PortraitExpression,
  options: SceneOptions
): { scene: THREE.Scene; camera: THREE.PerspectiveCamera; rig: CharacterRig } {
  const scene = new THREE.Scene();

  const rig = buildCharacterRig(look);
  applyExpression(rig, expression);
  rig.root.position.set(0, 0, 0);
  scene.add(rig.root);
  rig.root.updateMatrixWorld(true);

  const headCentre = new THREE.Vector3();
  rig.head.getWorldPosition(headCentre);
  headCentre.y += 0.23 * look.height;
  headCentre.z += 0.05;

  const camera = new THREE.PerspectiveCamera(
    PORTRAIT_FOV,
    options.width / Math.max(1, options.height),
    0.1,
    30
  );
  camera.position.copy(portraitCameraPosition(headCentre, options.azimuthDeg));
  camera.lookAt(headCentre);
  camera.updateMatrixWorld(true);

  /*
   * The backdrop is solved from the frustum, not eyeballed.
   *
   * It used to be a 6 x 6 plane stuck 1.6 m behind the head in world Z. At 45° its
   * left edge projected to NDC -0.878 — inside the frame — and every portrait shipped
   * with 15 fully transparent columns down the left side. Placing it on the view axis,
   * square to the camera and sized from the frustum at that distance, makes coverage a
   * property of the solve instead of a number someone has to keep big enough.
   */
  const view = new THREE.Vector3().subVectors(headCentre, camera.position).normalize();
  const backdropDistance = PORTRAIT_DISTANCE + BACKDROP_BEHIND;
  const halfHeight = Math.tan((PORTRAIT_FOV * Math.PI) / 360) * backdropDistance;
  const halfWidth = halfHeight * camera.aspect;
  const backdropSize = 2 * Math.max(halfWidth, halfHeight) * BACKDROP_OVERSCAN;

  const backdrop = new THREE.Mesh(
    new THREE.PlaneGeometry(backdropSize, backdropSize),
    new THREE.MeshBasicMaterial({ color: 0xf5e9d3 })
  );
  backdrop.name = 'portrait-backdrop';
  backdrop.position.copy(headCentre).addScaledVector(view, BACKDROP_BEHIND);
  backdrop.quaternion.copy(camera.quaternion);
  scene.add(backdrop);

  const key = new THREE.DirectionalLight(0xfff3df, 2.1);
  key.position.set(1.6, headCentre.y + 1.1, 2.2);
  scene.add(key);
  const fill = new THREE.HemisphereLight(0xf5e9d3, 0x513f30, 1.15);
  scene.add(fill);

  // Leave the scene render-ready and raycast-ready: the WebGL path updates world
  // matrices itself, but any measurement taken off `buildPortraitScene` would silently
  // read identity transforms and hit a backdrop that is not where it was placed.
  scene.updateMatrixWorld(true);

  return { scene, camera, rig };
}

/**
 * A throwaway renderer for portraits, created on first use and kept alive.
 *
 * One extra GL context for the session, not one per customer. `preserveDrawingBuffer`
 * is on because the only way out of this canvas is `toDataURL`; without it the
 * browser is free to hand back a blank frame.
 */
function createWebGLPortraitRender(width: number, height: number): PortraitRender {
  let renderer: THREE.WebGLRenderer | null = null;
  let failed = false;

  const ensure = (): THREE.WebGLRenderer | null => {
    if (renderer || failed) return renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        preserveDrawingBuffer: true,
        powerPreference: 'low-power',
      });
      renderer.setPixelRatio(1);
      renderer.setSize(width, height, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.setClearAlpha(0);
    } catch {
      failed = true;
      renderer = null;
    }
    return renderer;
  };

  return (scene, camera) => {
    const active = ensure();
    if (!active) return null;
    try {
      active.render(scene, camera);
      return active.domElement.toDataURL('image/png');
    } catch {
      failed = true;
      return null;
    }
  };
}

/** Stable, order-preserving key: the look IS the person, so the JSON is the identity. */
function lookKey(look: CharacterLook): string {
  return JSON.stringify([
    look.skin,
    look.top,
    look.bottom,
    look.accent,
    look.hairColor,
    look.outfit,
    look.hair,
    look.headpiece,
    look.build,
    look.height,
    look.beard,
    look.beardStyle,
    look.glasses,
    look.bag,
    look.face,
    look.posture,
  ]);
}

function disposeScene(scene: THREE.Scene): void {
  scene.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry?.dispose();
    const material = mesh.material;
    if (Array.isArray(material)) material.forEach((m) => m.dispose());
    else material?.dispose();
  });
}
