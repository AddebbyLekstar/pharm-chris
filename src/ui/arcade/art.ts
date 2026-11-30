import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Art direction switch.
 *
 *   ?art=v1  the original look (flat ambient, no environment lighting)
 *   ?art=v2  environment lighting, rebalanced lights, matte surfaces, baked
 *            contact ambient occlusion
 *   ?art=v3  v2 plus procedural surface textures, signage, a staged backdrop and
 *            restrained interaction rings — the default
 *
 * Every version is reachable from one build so a look can be screenshotted
 * against its predecessor without a branch.
 */
export type ArtVersion = 'v1' | 'v2' | 'v3' | 'v4';

export function artVersion(search?: string): ArtVersion {
  const query = search ?? (typeof window !== 'undefined' ? window.location.search : '');
  const value = new URLSearchParams(query).get('art');
  if (value === 'v1' || value === 'v2' || value === 'v3' || value === 'v4') return value;
  // v4 is the shipped look: dollhouse shell, six material families, one key plus a
  // pendant and the fridge. The older passes stay reachable so a regression can be
  // screenshotted against them from the same build.
  return 'v4';
}

export interface LightSetup {
  ambient: { color: number; intensity: number };
  sun: { color: number; intensity: number };
  hemisphere: { sky: number; ground: number; intensity: number };
  counterSpot: { color: number; intensity: number; distance: number } | null;
  fridgeGlow: { color: number; intensity: number; distance: number } | null;
}

/**
 * Light budgets. v2 spends fewer lights and less ambient, because an environment
 * map now carries the fill: five punctual lights on MeshStandardMaterial cost a
 * fragment loop each, and flat ambient at 0.9 erases every form.
 */
export const LIGHTS: Record<ArtVersion, LightSetup> = {
  v1: {
    ambient: { color: 0xfff7ec, intensity: 0.9 },
    sun: { color: 0xffeed6, intensity: 1.75 },
    hemisphere: { sky: 0xb5e2ff, ground: 0x3d2716, intensity: 0.45 },
    counterSpot: { color: 0xfff3db, intensity: 1.5, distance: 14 },
    fridgeGlow: { color: 0x00e676, intensity: 0.65, distance: 10 },
  },
  v2: {
    ambient: { color: 0xf2f6ff, intensity: 0.1 },
    sun: { color: 0xfff1d8, intensity: 2.6 },
    hemisphere: { sky: 0x9fd4ff, ground: 0x5a3a20, intensity: 0.2 },
    counterSpot: null,
    fridgeGlow: { color: 0x00e676, intensity: 0.3, distance: 9 },
  },
  v3: {
    // Same physical budget as v2. v3 adds detail to the surfaces, not light to
    // the room: another light would only flatten what the textures just built.
    ambient: { color: 0xf2f6ff, intensity: 0.1 },
    sun: { color: 0xfff1d8, intensity: 2.6 },
    hemisphere: { sky: 0x9fd4ff, ground: 0x5a3a20, intensity: 0.2 },
    counterSpot: null,
    fridgeGlow: { color: 0x00e676, intensity: 0.3, distance: 9 },
  },
  v4: {
    // Three lights, each with a job: the sun comes through the front door and is
    // the only shadow caster; a pendant lamp warms the counter so the two metres
    // where the player spends the session read as interior; the fridge spills cool
    // teal on the cold chain so the room has a second colour temperature.
    ambient: { color: 0xf4f1ea, intensity: 0.08 },
    // Colour left at 0xffe9c9 on purpose: warming it to 0xffdfb4 moved the frame's
    // R−B separation by 0.6, because the cast is the sage wall and the cool tile, not
    // the key. That is a palette question for P5, not a grade, so the diff stays small.
    sun: { color: 0xffe9c9, intensity: 2.6 },
    hemisphere: { sky: 0xa8d4ff, ground: 0x8a6440, intensity: 0.24 },
    counterSpot: { color: 0xffc78a, intensity: 2.9, distance: 7 },
    fridgeGlow: { color: 0x2e8b8b, intensity: 1.05, distance: 5 },
  },
};

/**
 * Grade. The plan's knobs for P4 task 4 are exposure, key intensity and environment
 * intensity, and only those — ambient is the one value that must not move, because
 * lifting it flattens the form the roughness pass just built.
 *
 * The numbers are set against `docs/art/references/*` at 390 px: ref-B is the closest
 * frame to this room (terracotta floor, sage wall, warm interior) and a still that
 * matches it has an interior mean around 122 with nothing above 250. v4 sat at 107
 * whole-frame / 122 interior with a full stop of crush in the margin, so the lift is
 * small on purpose: 1.0 → 1.12 exposure and 0.14 → 0.18 environment, sun unchanged.
 */
export const GRADE: Record<Exclude<ArtVersion, 'v1'>, { exposure: number; environment: number }> = {
  v2: { exposure: 1.0, environment: 0.14 },
  v3: { exposure: 1.0, environment: 0.14 },
  v4: { exposure: 1.12, environment: 0.26 },
};

/**
 * Build the environment map once and hang it on the scene. This is the single
 * biggest shading change available: without it, metallic and low-roughness
 * surfaces have nothing to reflect and every PBR material reads as plastic.
 */
export function applyEnvironment(scene: THREE.Scene, renderer: THREE.WebGLRenderer | null, version: ArtVersion): void {
  if (version === 'v1' || !renderer) return;
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const room = new RoomEnvironment();
  const target = pmrem.fromScene(room, 0.04);
  scene.environment = target.texture;
  scene.environmentIntensity = GRADE[version].environment;
  room.dispose?.();
  pmrem.dispose();
}

/**
 * v2 surface pass: matte the surfaces that should be matte and let the few that
 * should be glossy keep their sheen. Colour stays untouched — this changes how
 * light sits on a surface, not what colour it is.
 */
export function tuneSurfaceMaterials(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      const mat = material as THREE.MeshStandardMaterial;
      if (!mat || mat.type !== 'MeshStandardMaterial') continue;
      mat.envMapIntensity = 1.15;
      // Anything mid-rough and non-metallic is a painted/plastic surface: push it
      // matte. Deliberately glossy things (counter slab at 0.2) are left alone.
      if (!mat.metalness && mat.roughness >= 0.5 && mat.roughness <= 0.75) {
        mat.roughness = 0.88;
      }
      mat.needsUpdate = true;
    }
  });
}

/**
 * Cheap contact occlusion, baked at build time.
 *
 * Every vertex of a standing object is darkened by its height above the floor, so
 * walls, counters and fixtures meet the ground with a gradient instead of a hard
 * edge. No depth pass, no SSAO, no per-frame cost — the attribute is static.
 *
 * Flat sheets (the floor, runner, street) are skipped: their vertices all sit at
 * floor level and would be uniformly darkened.
 */
export function bakeContactAO(root: THREE.Object3D, floorY = 0, falloff = 0.9): void {
  const box = new THREE.Box3();
  const world = new THREE.Vector3();

  // Collect first: adding vertex colours mutates geometry, and we do not want to
  // bake into an object we have already touched twice.
  const targets: THREE.Mesh[] = [];
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (!mesh.geometry?.attributes?.position) return;
    if (mesh.geometry.attributes.color) return; // already baked
    box.setFromObject(mesh);
    if (!Number.isFinite(box.min.y)) return;
    if (box.max.y - box.min.y < 0.3) return; // flat sheet
    targets.push(mesh);
  });

  for (const mesh of targets) {
    const geometry = mesh.geometry as THREE.BufferGeometry;
    const position = geometry.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(position.count * 3);
    mesh.updateWorldMatrix(true, false);

    for (let i = 0; i < position.count; i++) {
      world.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      const height = world.y - floorY;
      const t = Math.min(1, Math.max(0, height / falloff));
      // smoothstep so the gradient dies out rather than banding
      const k = 0.58 + 0.42 * (t * t * (3 - 2 * t));
      colors[i * 3] = k;
      colors[i * 3 + 1] = k;
      colors[i * 3 + 2] = k;
    }

    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      const mat = material as THREE.MeshStandardMaterial;
      if (!mat) continue;
      mat.vertexColors = true;
      mat.needsUpdate = true;
    }
  }
}

/**
 * Collapse the static family materials of one group into one mesh per
 * (family signature, shadow flags).
 *
 * The six kit families are already shared per family+colour, which is why the
 * dressing lands in sixteen buckets. Sixteen buckets is still sixteen draw calls
 * — and in the shadow pass, sixteen more. Colour is the only thing that differs
 * between the buckets of one family, so fold it into the vertex colours (which
 * the contact-AO pass already owns) and the family becomes one draw.
 *
 * Multiplication is exact: before, the shader did `familyColour * aoVertex`;
 * after, the vertex carries `familyColour * aoVertex` and the material is white.
 * Normals, UVs and the roughness map are untouched, so the pixels do not move.
 *
 * Runs after `bakeContactAO`, never before: a geometry that already has a colour
 * attribute is skipped by the bake, so folding colour first would silently drop
 * the contact gradient.
 *
 * Only family materials with no albedo map, no transparency and no emissive are
 * eligible. Textured meshes (floor, counter, stock atlas, wallpaper), glass, the
 * lamp/fridge practicals and the sign are left alone — their draw is the map,
 * not the colour.
 */
export interface FlattenStats {
  before: number;
  after: number;
}

interface FlatBucket {
  key: string;
  material: THREE.MeshStandardMaterial;
  castShadow: boolean;
  receiveShadow: boolean;
  meshes: THREE.Mesh[];
  geos: THREE.BufferGeometry[];
}

export function flattenStaticMaterials(
  group: THREE.Object3D,
  options: { skip?: Set<THREE.Object3D>; keepSources?: boolean } = {}
): FlattenStats {
  const skip = options.skip ?? new Set<THREE.Object3D>();
  const keepSources = options.keepSources ?? false;
  group.updateMatrixWorld(true);
  const toLocal = new THREE.Matrix4().copy(group.matrixWorld).invert();

  const buckets = new Map<string, FlatBucket>();
  let before = 0;

  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    const kind = obj as unknown as { isInstancedMesh?: boolean; isSkinnedMesh?: boolean };
    if (!mesh.isMesh || kind.isInstancedMesh || kind.isSkinnedMesh) return;
    // A hidden mesh already draws nothing; re-merging it would add a second copy
    // of the same triangles (and the shell keeps named, hidden sources so the
    // layout tests can still measure where a wall is).
    if (!mesh.visible) return;
    if (Array.isArray(mesh.material)) return;
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (!mat || mat.type !== 'MeshStandardMaterial') return;
    // Family instances only. `material()` names every one of them kit-<family>.
    if (!mat.name?.startsWith('kit-')) return;
    if (mat.map || mat.normalMap || mat.alphaMap || mat.transparent) return;
    if (mat.emissive && mat.emissive.getHex() !== 0) return;
    if (mat.side !== THREE.FrontSide) return;
    if (mesh.userData.flattened) return;
    if (skip.has(mesh)) return;
    const geo = mesh.geometry;
    if (!geo?.attributes?.position || !geo.attributes.normal || !geo.attributes.uv) return;
    // A draw range means something trims this mesh at runtime (shelf stock).
    if (geo.drawRange.count !== Infinity) return;
    if (mesh.morphTargetInfluences?.length) return;
    if (mesh.children.length) return;
    before++;

    const key = [
      mat.name,
      mat.roughness.toFixed(3),
      mat.metalness.toFixed(3),
      mat.envMapIntensity.toFixed(3),
      mesh.castShadow ? 'c' : '-',
      mesh.receiveShadow ? 'r' : '-',
    ].join('|');
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        key,
        material: mat,
        castShadow: mesh.castShadow,
        receiveShadow: mesh.receiveShadow,
        meshes: [],
        geos: [],
      };
      buckets.set(key, bucket);
    }
    bucket.meshes.push(mesh);
    bucket.geos.push(extractFlatGeometry(mesh, toLocal, mat.color));
  });

  let after = 0;
  for (const bucket of buckets.values()) {
    // A single mesh is already one draw; merging it would only churn buffers.
    if (bucket.meshes.length < 2) {
      for (const geo of bucket.geos) geo.dispose();
      continue;
    }
    const merged = mergeGeometries(bucket.geos, false);
    for (const geo of bucket.geos) geo.dispose();
    if (!merged) continue;

    const material = bucket.material.clone();
    material.name = bucket.material.name;
    material.color.setRGB(1, 1, 1);
    material.vertexColors = true;
    material.needsUpdate = true;

    const mesh = new THREE.Mesh(merged, material);
    mesh.name = `flat-${bucket.material.name}-${after}`;
    mesh.castShadow = bucket.castShadow;
    mesh.receiveShadow = bucket.receiveShadow;
    mesh.userData.flattened = true;

    for (const source of bucket.meshes) {
      if (keepSources) {
        // Keep the authored node (and its name/bounds) as a zero-draw handle for
        // the layout tests and for anything that measures the room by wall.
        source.visible = false;
      } else {
        source.removeFromParent();
        source.geometry.dispose();
      }
    }
    group.add(mesh);
    after++;
  }

  return { before, after };
}

/**
 * One mesh's geometry in the group's frame, carrying its material colour in the
 * vertex-colour slot. Non-indexed so merged boxes, cylinders and circles agree
 * on an index; the triangle count does not change.
 */
function extractFlatGeometry(
  mesh: THREE.Mesh,
  toLocal: THREE.Matrix4,
  color: THREE.Color
): THREE.BufferGeometry {
  const source = mesh.geometry;
  const geo = source.index ? source.toNonIndexed() : source.clone();
  geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toLocal, mesh.matrixWorld));

  const position = geo.getAttribute('position');
  const existing = geo.getAttribute('color');
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const k = existing ? existing.getX(i) : 1;
    colors[i * 3] = k * color.r;
    colors[i * 3 + 1] = k * color.g;
    colors[i * 3 + 2] = k * color.b;
  }

  // Rebuild with exactly the four attributes the family material reads, so a
  // stray uv2 or tangent on one source cannot make mergeGeometries bail.
  const clean = new THREE.BufferGeometry();
  clean.setAttribute('position', position);
  clean.setAttribute('normal', geo.getAttribute('normal'));
  clean.setAttribute('uv', geo.getAttribute('uv'));
  clean.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.dispose();
  return clean;
}

/** One call from the director once the renderer exists. */
export function applyArtDirection(
  scene: THREE.Scene,
  root: THREE.Object3D,
  renderer: THREE.WebGLRenderer | null,
  version: ArtVersion
): void {
  if (version === 'v1') return;
  applyEnvironment(scene, renderer, version);
  tuneSurfaceMaterials(root);
  if (renderer) {
    // v2 lights the room with the sun and the environment map instead of a flat
    // ambient wash, so it needs a little less exposure, not more. v4's exposure is
    // graded against the concept frames; v1 returns above and keeps its own.
    renderer.toneMappingExposure = GRADE[version].exposure;
  }
}
