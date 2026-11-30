# Performance budget — 360×800, 2GB Android

The player device is a **Tecno/Infinix-class Android phone**, not a desktop. This
document records what we measured, what missed the budget, what was changed, and
what remains unverified.

## Device profile used

| Setting | Value |
|---|---|
| Viewport | 360 × 800 CSS px, DPR 2 (720 × 1600 device px) |
| CPU | Chrome DevTools **6× throttling** (CDP `Emulation.setCPUThrottlingRate`) |
| Network | 1.6 Mbps down / 750 kbps up, 150 ms latency (Slow 4G) |
| Quality tier | `low` (`?quality=low`, what the detector picks on ≤2GB / ≤4 cores) |
| Harness | `scripts/perf-probe.mjs` (Playwright + CDP), 10 samples over a 25 s scripted session: dock → shelf → counter ×3 |

## Budget vs measured

| Metric | Budget | Before | After (low tier) | After (high tier) | Status |
|---|---|---|---|---|---|
| Draw calls / frame | < 120 | **161 max** (145 avg) | **76 max, 75 avg** | 133 max, 111 avg | ✅ low tier |
| Triangles | (no budget set) | 3,480 | 2,408 | 3,024 | ✅ |
| Texture memory | < 40 MB | ~0 (procedural only) | ~0 | 4 MB (shadow map) | ✅ |
| Frame time p50 @6× | 33 ms (30 fps) | 100 ms | **33 ms (30 fps)** | 67 ms (15 fps) | ⚠️ see gaps |
| Frame time p95 | — | 167 ms | 50 ms | 133 ms | — |
| JS heap after GC | flat | — | 6.1 MB, stable | 6.2 MB, stable | ✅ |
| Per-frame allocations in hot paths | zero | 6 alloc sites | 0 | 0 | ✅ |
| Console/page errors | 0 | 0 | 0 | 0 | ✅ |

`Before` is the same harness, same scene, run earlier in this session against the
pre-optimisation build (staff/expansions absent, 2 customers queued).

### Re-measured after the camera rework (2026-11-18)

The camera now solves its framing from the room's projected corners instead of a
fixed aspect multiplier, which changes what is on screen and therefore the draw
counts. Same probe harness, same device profile, run in an Instabox sandbox:

| Where | Draw calls | Triangles | Frame time | Notes |
|---|---|---|---|---|
| Phone profile, low tier, 6× CPU throttle | **76 max, 75 avg** | 2,408 | p50 33.3 ms / p95 50 ms | the budget case; below the 85 of the previous build |
| Desktop 1280×720, high tier | 143 max | — | not measured | higher than before (134): the camera is further out and frames the whole room, so less is culled |
| Android 14 WebView 360×495 (emulator, SwiftShader) | 70 | 2,056 | p50 66.7 ms | software GL; the ms figure is not a phone number |

Desktop is above the 120 draw-call budget by design at the wider framing. The budget
targets the 2GB Android profile, and that profile improved. If the desktop figure
matters, the lever is a distance-based cull on the far shelf bays, not a smaller room.

## What was cut, and why

1. **Shelf display boxes → `InstancedMesh`** (`PharmacyShelves3D`). Nine meshes per
   bay became one instanced draw; four bays: 36 draws → 4.
2. **Removed per-bay contact-shadow meshes** (4 draws) — the floor plate already
   reads as grounded at this camera distance.
3. **Sneeze-guard glass: `MeshPhysicalMaterial` with `transmission` → plain
   transparency.** This was the largest single cost: a transmission material forces
   three.js to render the *entire scene* into an extra buffer every frame, doubling
   draw calls (136 → 85 just from this change) for a detail invisible from the
   isometric camera.
4. **Character rigs merged per material** (`mergeMeshes.ts`). Each customer/player was
   ~21–29 box primitives; merging inside each animated socket keeps the walk cycle and
   the stack lean, and cuts the mesh count by roughly 5× per character.
5. **Quality tier** (`quality.ts`). On `deviceMemory ≤ 2`, `hardwareConcurrency ≤ 4`
   or `prefers-reduced-motion`, the shadow pass is disabled, antialiasing is off and
   pixel ratio is capped at 1. Shadows on a phone cost a second full pass over every
   caster (23 casters ≈ 23 extra draws) plus fill rate.
6. **Zero per-frame allocation** in the hot paths:
   - `InputController.getDirection()` returns a reused `Vector2` (was 1–2 per frame).
   - `MedicineStack.update()` reuses velocity/acceleration scratch vectors (was 3 + a clone).
   - `CashDropManager.update()` reuses target/direction scratch vectors (was 2–3).
   - `ArcadeViewport.updateCameraFollow()` reuses a scratch `Vector3` (was 1 clone).
   - `ArcadeStaff.update()` reuses a steering scratch vector (was 1 clone).
   - `ArcadeGameDirector.handleShelf()` iterates a module-level array (was
     `Object.entries()` per frame).
7. **Economy decoupled from frame rate.** The tick now uses the real elapsed time for
   the simulation (clamped at 1 s) while physics uses a stable ≤100 ms step. Before
   this, a 6 fps device ran the whole economy at 0.6× speed — the shop literally traded
   in slow motion, and offline earnings no longer matched wall clock.
8. **Textures**: everything is procedural (`MedicineTextures` uses canvas at load);
   the only renderer textures are the shadow map and internal targets.

## Gaps — read this before quoting the numbers

- **This is a throttled desktop GPU, not a phone.** p50 50 ms at 6× throttle means the
  fill/GPU cost dominates after the CPU work was removed (the whole `run.tick` +
  game-loop JS is **0.08 ms/frame**, measured in-page). An actual
  `Tecno Spark / Infinix Hot` capture with `chrome://inspect` is still required before
  claiming "30 fps sustained".
- The 6× CPU throttle does not emulate Android's GPU or thermal throttling. Treat the
  frame-time rows as a relative signal (50 % faster p50 after the changes), not as
  device truth.
- Draw-call **max** on the high tier still exceeds 120 when the queue fills (see the
  30 Nov section: 155 at 360×800, 190 on a market day at 390×844). Low tier — the
  shipped phone path — stays under budget.
- No texture atlas / batching pass yet: the scene is ~97 distinct meshes by design
  (procedural geometry, no art pipeline). A merge of the static environment would take
  another ~12 draws off if that becomes the constraint.

## Re-measured 2026-11-30 (after story, stance, rush and the dressing pass)

The table at the top of this document is the **2026-11-18** build. Every geometry number
in it is now stale: the room gained dressing (props, shelves, carts, kerb) between then
and now. Before quoting "76 draws / 2,408 triangles", read this.

Harness: `scripts/perf-probe.mjs`, same 6× CPU throttle, this time on an Intel UHD 620
(ANGLE/D3D11) rather than the sandbox GPU, so **frame times are not comparable to the
2026-11-18 rows** — draw calls and triangles are hardware-independent and are.

| Where | Draw calls (avg / max) | Triangles (avg / max) | p50 / p95 frame |
|---|---|---|---|
| 360×800 DPR2, low tier | 93.6 / 102 | 13,809 / 14,986 | 66.6 / 116.7 ms |
| 360×800 DPR2, high tier | 144.9 / 155 | — | 50 / 199.9 ms |
| 390×844 DPR3, low tier | 96.4 / 104 | — | 50 / 100 ms |
| 390×844 DPR3, high tier | 147.2 / 157 | — | 50 / 399.8 ms, p5 2.5 fps |
| Market day, 360 low | 97 → 106 max | — | — |
| Market day, 390 high | 166 → 190 max | — | — |

What this says:

- **The low tier still fits the budget** (≤104 max against 120) with the dressing pass in
  place: the new props merge into the existing buckets, so 18 new objects cost 0 meshes
  (dressing pass measured 97 meshes before and after, buckets 16 → 16).
- **Geometry grew 5.7×** (2,408 → 13,809 triangles avg). That is the room getting
  dressed, and it is the number to watch: triangles are cheap on a real GPU and not free
  on a Mali-G52.
- **The three overlay layers cost nothing measurable.** Rush banner, market-day tint and
  rain are DOM/CSS: 0 draws, 0 triangles, and with the 3D loop stopped each holds
  16.7 ms p50 (one vsync) alone or stacked. Paired in-game deltas flip sign inside noise
  (±5–15 ms, run-to-run drift up to 33 ms). The market day's real cost is the customers
  its multiplier spawns — max draws 97 → 106 low, 166 → 190 high.
- **High tier on a phone-shaped viewport is the weak spot**: 390×844 DPR3 with shadows
  and AA janks to p95 399.8 ms when the queue fills. High tier is meant for tablets and
  desktop; if a mid-range phone lands on it, the fix is the tier detector, not the scene.

Not yet measured: a real Android GPU, thermal throttle after 5 minutes, and Safari on
iPhone. Those remain the open performance questions.

## 2026-11-30, after the draw-call trim — the budget holds on both tiers

Same harness, same profile (`360×800` DPR2, 6× CPU throttle, `quality=low|high`), run
against the merged build `cc25038`.

| Metric | Budget | Low tier | High tier |
|---|---|---|---|
| Draw calls / frame | < 120 | **76 max, 72.5 avg** | **115 max, 107.4 avg** |
| Triangles | — | 32,326 max | 62,264 max |
| Frame time p50 @6× | 33 ms | 66.6 ms | 83.2 ms |
| Frame time p95 | — | 133.4 ms | 149.9 ms |

The trims that got there are unglamorous and additive: colour families folded into one
draw each, the four shelf category plates and the four ground-contact quads instanced,
the printed poster faces depth-offset so they stop z-fighting into separate passes.
A live scene at 360×800 with two customers now reports **100 meshes for 99 draws** —
the dressing added objects without adding draws, which was the whole point of the bucket
merge.

**Where the next 30 draws are:** a character rig is nine meshes, so a full queue of six
plus the player is 63 of them. Props are no longer the problem — characters are. The next
perf pass is instancing character parts across the crowd (one draw per body part for
everyone), not another prop merge. The device box measured 142–153 draws on the previous
build; that number needs re-running after this merge before anyone claims a phone result.

**A warning for whoever measures next:** four stale `vite preview` servers were still
listening on 4173–4178 from old worktrees. Measuring against 4173 reported 102 draws and
a missing `#pharm-hours` element on a build that no longer existed — the server was
serving a different worktree's `dist`. Always confirm the served bundle hash matches the
one `npm run build` just printed, or measure on a port nobody else has used.



## Re-running

```bash
npm run build
npx vite preview --port 4173            # separate terminal
QUALITY=low  node scripts/perf-probe.mjs   # writes perf-low.json + prints the table
QUALITY=high node scripts/perf-probe.mjs
```

`window.pharmChris.perf()` exposes `{ drawCalls, triangles, textures, geometries, frameMs }`
for ad-hoc checks; `?quality=low|high` forces a tier.
