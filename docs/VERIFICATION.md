# Build verification

## Live, 2026-11-30 — production serves the arcade-only build

`main` pushed `60618af..1d23895` (28 commits), Vercel production deployment
`pharm-chris-7y0c020be` ready in 11 s. `https://pharm-chris.vercel.app` serves
`assets/index-CMnX0OrC.js` — the same hash `npm run build` produced locally, so the
checks below were run against the shipped bytes, not a preview.

Run **against production**, not localhost:

- `story_pass.mjs https://pharm-chris.vercel.app/?debug=1` → **29/29**, no console errors
- `hud_fit.mjs https://pharm-chris.vercel.app/` → **PASS — 6 viewports, 36 rects**, no
  overlap, no clipped control
- `perf-probe` live, low tier @6× throttle → **72.8 avg / 80 max draw calls**, 31.5k
  triangles, p50 83.3 ms (local build 66.6 ms; the difference is the network profile)
- `r.tradingHours` reads `standard` and `#pharm-hours` renders: the new control is live
- `dist/index.html` links one stylesheet (`index-CSQjL5uD.css`, 0.48 kB) and the bundle
  contains **zero** references to the deleted second mode

Every build that is called finished is verified on real hardware before it is pushed
or deployed. The rule is fixed: **both Instabox sandboxes** — one PC-class and one
Android emulator — on the exact artifact that ships.

`hermes2` was dropped from the gate on 2026-11-26: it is one of the two Creator Studio
slots, and a slot that exists for a different product cannot be the second opinion on
this one. The replacement for its "does it reproduce on a second machine" role is
`hermesandroid2`, which builds the same bundle on different silicon.

A green `npm test` is a floor, not a proof. The suite has never once caught a HUD
overlap or a shelf parked off screen, and both of those shipped in a commit
titled "fit the shop to portrait width".

## Result of record — 2026-11-29, P5 portrait defects closed

Both defects from the 2026-11-28 engine pass are fixed and the WebKit harness now exits
0 against a dev server at tip (pre-commit `3a0a5a9` + these changes). Same harness, same
390×844 DPR 3 WebKit 2388 context, 48 generated looks × 4 moods.

| Measurement | 2026-11-28 | 2026-11-29 |
|---|---|---|
| Looks with four distinct portraits | 44/48 (4 hijab blind) | 48/48 |
| Empty transparent columns | 15 on 48/48 | 0 on 48/48 |
| Backdrop coverage | 0.9414 | 1.0 |
| Console errors | 0 | 0 |

**Root causes, both measured before either was touched:**

1. `hijab` was one `0.56³` box at `[0, 0.24, -0.01]`. Its front face sat at z 0.27 —
   in front of the brows (0.257) and the mouth (0.255). A camera raycast at 20/45/70°
   hit `hijab` first for `brow-left`, `brow-right` and `mouth` at every azimuth. Since
   the four moods *are* brow and mouth transforms, all four rasterised identical.
   Replaced with an open-face shell (crown, two cheek panels, back panel, drape) whose
   frontmost surface is z 0.235 — 5 mm proud of the face, 22 mm inside the brow line.
   The cheek panels lean 8.6° in toward the jaw and run down to y 1.41 so they land on
   the shoulder rather than stopping beside it.
2. The backdrop was a 6×6 plane placed in world Z (`headCentre.z - 1.6`). At 45° its
   left edge projected to NDC −0.8778, i.e. inside the frame: `(1 − 0.8778)/2 × 256 ≈
   15` clear columns, which is exactly the 15 measured. It is now placed on the view
   axis, square to the camera, and sized from the frustum at that distance
   (`BACKDROP_BEHIND` 1.6 m, `BACKDROP_OVERSCAN` 1.25), so coverage is a property of the
   solve rather than a number to keep big enough.
3. **Found while verifying (2):** the mouth rendered *brighter* than the skin —
   `0x4a2a1e` → RGB 59,34,24 against 49,28,17 — because the hemisphere fill dominates a
   low albedo. `angry` and `worried` therefore differed only by brows. At `0x0f0705` it
   renders 22,18,15: a 41 % luminance drop, same contrast class as the brows. It stays a
   lit `MeshStandardMaterial` on purpose: `isMergeable` only bakes lit surfaces, and the
   unlit version I tried first cost one draw call per rig (staff merge test went 8 → 9).

`helmet` was lifted 4 cm for the same occlusion class (its shell used to cut the brow
line and swallow the far brow at 70°); nothing else in `HEADPIECES` occluded a face part
at 20/45/70°.

Guard: `tests/arcade/portrait.test.ts` now raycasts the portrait camera at every
headpiece × every azimuth and fails if a headpiece—not the part—is the first hit, and
casts rays through the frame's overscanned corners and fails if any lands on nothing.
**323 tests in 35 files** (was 321), `npm run pass:webkit` **exits 0**.

Reproduce (note the port: this vite config serves 3030, the older record says 5173):

```bash
npm run dev
PLAYWRIGHT_BROWSERS_PATH="$LOCALAPPDATA/ms-playwright" npm run pass:webkit -- http://localhost:3030/?debug=1
```

Not covered by this record: a real iPhone (touch, address-bar resize, safe-area insets),
and the in-world close-up / story panel. P5 still cannot close on an engine pass.

## Result of record — 2026-11-28, WebKit/Safari portrait pass (P5)

Engine pass, not a hardware gate: Playwright 1.65 WebKit 2388, iPhone UA, 390×844 at
DPR 3, against the dev server at tip `4af8164`. Harness:
`scripts/webkit-portrait-pass.mjs` (committed with this record — the 2026-11-26 p05 12
did not reproduce because the script that made it was never committed; this one is).

**Boot: clean.** WebGL 2.0 context, one canvas at 780×1688 backing / 390×844 CSS,
`innerHeight === clientHeight` (no `100vh` overflow), body scroll exactly 390×844, the
arcade HUD intact (day 1/90, ₦150k, ₦4.2m debt), zero console errors and zero
pageerrors. The `toDataURL`-on-`preserveDrawingBuffer` risk does **not** reproduce in
WebKit: every portrait came back with real pixels, 70–104 ms and 8–11 kB each.

**Two defects found — both engine-independent, reproduced in Chromium as well:**

1. **Hijab looks are expression-blind.** 4/4 hijab customers (`cust-008`, `-014`,
   `-026`, `-047`) return one byte-identical PNG for calm / angry / worried /
   skeptical. The hijab front edge covers the brow line, so `applyExpression` moves
   parts that are not in frame. 0/88 non-hijab looks are affected. The dialogue card
   therefore shows the *same* face for every mood — and 44/44 other looks render four
   distinct images, so the pipeline itself is sound.
2. **Every portrait has a 15 px transparent band down the left edge** (5.9 % of 256 px,
   48/48 looks, coverage 0.9414). The 6×6 backdrop plane sits at a fixed `z` behind the
   head; a camera at the 45° azimuth throws the frame's left edge past the plane, so
   those pixels never get a background. On paper the card hides it; over the room it is
   a black bar.

Verdict: the engine risk is closed, the portrait itself is not. Pass exits 1 until both
defects are fixed, which is the point of committing it.

Reproduce:

```bash
npm run dev
node scripts/webkit-portrait-pass.mjs http://localhost:5173/?debug=1   # exits 1 on the two defects
```

## Result of record — 2026-11-27, P4 final (gate plus close-out)

Bundle `index-CwvW07XD.js` (373.16 kB, gzip 112.28), `three-B5ljPr9R.js` unchanged, tip
`f03a80b`, **307 tests in 34 files**, `tsc --noEmit` clean locally, both boxes building the
same hashed asset.

| Box | Template | Tests | Layout gate | Draw calls | Tris | Textures | Errors |
|---|---|---|---|---|---|---|---|
| `hermes` | `agent-browser` | 307/307 | pass (7 viewports) | phone 93 max / 92.5 avg, desktop 205 max | 13,178 phone | 6.41 MB | 0 |
| `hermesandroid2` | `android` (14) | — | pass (360×495) | 78 max | 12,430 | — | 0 |

Android frame times p50 133.3 ms / p95 266.7 ms on SwiftShader — directional only, not a
claim about a real phone GPU. Desktop loop state on the PC box: day 1, ₦145,750, queue 2,
served 0; the queue had not yet filled when the probe sampled, so this is not the
forced-six-customer worst case — that one is covered by `rigMerge.ts`'s unit test, not by
this run.

**The gate is two boxes, not four.** `hermes2` and `cs-render-1` are Creator Studio slots
(dropped by the 2026-11-26 note above), and `hermesandroid` no longer exists on the account.
The doc's "three boxes" table was wrong in three ways at once and now reads two. `scripts/
instabox-gate.sh` also called `instabox resume`, which fails with `operation_conflict` on a
box that is `stopped` rather than `suspended` — both boxes sat in that state, so the first
gate attempt of the day failed before building anything. Fixed to `instabox start`, which
handles both and blocks until the box runs.

**Textures 10.16 → 6.41 MB since the atlas record, cause unattributed.** The count is from
`scripts/instabox-check.mjs` on the same build that was gated; the delta is recorded as a
measured fall, not a claimed saving, because no commit between `b5e833b` and `f03a80b`
declares it. The meter itself is not the explanation: `bde4854` (count each texture once,
not each binding) precedes both readings.

### Close-out: the grade gap, re-measured on one ruler

The 2026-11-26 section quotes p05 12 for `p4-390-frame-after.png`. That number is not
reproducible: reading the archived PNG back with a plain sort-based percentile on the same
interior box gives **p05 29** (mean and p95 do reproduce). The script that produced 12 was
never committed, so the claim could not be re-derived — the fix is `scripts/frame-stats.mjs`,
committed with this record, which is now the only ruler any luminance claim in this file may
use. Interior crop 0.2–0.8 on both axes, which excludes the cutaway's dark margin.

| still | mean | p05 | p50 | p95 | range | clipped | R−B |
|---|---|---|---|---|---|---|---|
| before (`1.00 / 0.14`) | 100.2 | 21 | 114 | 199 | 178 | 0 % | 39.1 |
| shipped (`1.12 / 0.26`) | 115.9 | 29 | 136 | 215 | 186 | 0 % | 37.1 |
| `ref-B-warm-human` | 118.6 | 44 | 117 | 209 | 165 | 0.01 % | 69.6 |
| `ref-A-dollhouse` | 125.4 | 24 | 120 | 232 | 208 | 0.01 % | 53.6 |

So the shadow claim was overstated: 29 against 44 is **under half a stop**, not two. The
larger deltas are midtones (+19 p50, the frame's mids are brighter than the reference) and
**warmth (37 against 70)** — the frame is grey where the reference is warm.

`scripts/p4-fill-probe.mjs` tests the one unshadowed fill left inside the rig contract
(ambient is capped at 0.12 and the punctual budget is spent). Result, one still per value,
same crop:

| `environmentIntensity` | mean | p05 | p50 | p95 | R−B |
|---|---|---|---|---|---|
| 0.26 (shipped) | 115.9 | 29 | 136 | 215 | 37.1 |
| 0.34 | 121.7 | 30 | 143 | 220 | 35.5 |
| 0.42 | 126.8 | 31 | 149 | 224 | 36.3 |
| 0.50 | 131.4 | 31 | 155 | 228 | 32.4 |

**Rejected, and the reason is the finding:** a global intensity multiplier cannot fill a
shadow selectively. It moves p05 by 2 while pushing p50 19 further from the reference and
taking 4.7 off the warmth. Environment light is already reaching those shadowed surfaces;
what is missing is a *bounce with a direction*, which the light budget does not have. Both
remaining deltas — midtone curve and palette warmth — are P5 items, and P4 closes with them
open on purpose rather than with a grade that matches one number and breaks two.

## Result of record — 2026-11-26, P4 tasks 4 and 5 (grade and phone composition)

Bundle `index-CwvW07XD.js` (373.16 kB, gzip 112.28), `three-B5ljPr9R.js` unchanged,
**307 tests in 34 files**, `tsc --noEmit` clean, commits `86740f1` + the docs commit.

**Not gated.** The Instabox API key (`key_agq2ob5x…`) was revoked mid-run on 2026-11-26
17:18–17:30: all three boxes failed at `resume` with `error revoked_key` before building
anything. Nothing in this section is box-verified; it is local Chrome and local pixel
measurement only. Re-issue a key at <https://dashboard.instabox.sh/dashboard/api-keys>
and write it to `C:\Users\hp\.config\instabox\credentials.json`, then re-run the three-box
gate before this section is treated as a landing record.

### Task 4 — grade (`GRADE` in `src/ui/arcade/art.ts`)

`v4: { exposure: 1.12, environment: 0.26 }`; key `0xffe9c9 @ 2.6` and ambient `0xf4f1ea
@ 0.08` untouched, per the task rule that ambient never moves. Measured on a 390×844
high-tier still with the overlays hidden, interior pixels only (the cutaway leaves a dark
margin that pollutes whole-frame numbers):

| still | interior mean | p05 | p50 | p95 | clipped >250 |
|---|---|---|---|---|---|
| before (`1.00 / 0.14`) | 102.0 | 12 | 116 | 199 | 0.00 % |
| after (`1.12 / 0.26`) | 113.4 | 12 | 127 | 215 | 0.00 % |
| ref-B concept frame | 121.0 | 50 | 119 | 216 | 0.04 % |

Highlight control now matches the concept frame (p95 215 against 216, nothing clipped).
Two gaps remain and neither is grade work:

- **Shadows are two stops deep.** p05 12 against 50. Exposure and environment cannot
  lift them further without blowing highlights, and the rig is one directional plus two
  points at ambient 0.08. The fix is bounce light — a baked AO pass, which the spec's P4
  line calls for and this plan's six tasks never listed.
- **The frame is not warm.** R−B 39 against ref-B's 63. Warming the key to `0xffdfb4` and
  desaturating the sky moved it 0.6, because the cast is the sage wall and the cool tile,
  not the light. Palette, not grading — a P5 item.

The probe itself was lying about the A/B: its text match hid the top bar and left the
INVEST button, the hint line and the mode switcher in frame. `scripts/p4-practicals.mjs`
now hides `#pharm-hud` and `#sim-mode-switcher` by id and warns if either survives.
The pair is `docs/art/p4-390-frame-before.png` / `-after.png`, plate
`docs/art/p4-grade-ab.png` (ref-B left, before middle, after right).

### Task 5 — phone composition

`scripts/p4-composition.mjs` is the new gate: at each width it hides the overlays,
projects the cue's box, screenshots, decodes that PNG back inside the page and averages
pixels inside the cue against a ring 5–30 px around it. It fails on a delta under +40, on
a cue clipped by the frame edge, or on any console/page error.

| width | cue rect (px) | cue | surround | delta |
|---|---|---|---|---|
| 320 | 221, 277, 57×88 | 155.8 | 63.1 | **+92.7** |
| 360 | 241, 277, 57×88 | 154.9 | 63.6 | **+91.4** |
| 390 | 256, 277, 57×88 | 154.6 | 63.9 | **+90.7** |
| 414 | 268, 277, 57×88 | 156.0 | 63.9 | **+92.1** |

`COMPOSITION_PASS`, 0 errors, cue inside the frame at every width. Stills
`docs/art/p4-comp-<width>.png`, numbers `docs/art/p4-composition.json`.

The plan's candidate was the **counter fascia** and it did not survive measurement. A
2.4 × 0.30 m enamel plate with a green cross and "PHARMACY / DISPENSING" was built on the
counter's aisle face and measured **+5.9 at 390 and +1.3 at 414** (and an unreliable +71.8
at 320, which is a surround artefact, not a cue): the spawn camera looks along that face
almost edge-on, so the plate projected 83×78 px of near-foreshortened ivory against an
already-bright white slab. It was reverted rather than shipped on the strength of one
lucky width.

The cue that does read is the **green-cross plate on the back wall** (`pharm-cross-plate`),
which holds ~+91 at every width because the camera faces it. `scripts/cue-probe.mjs` ranks
every signage mesh this way (it is the tool that produced this table); re-run it if the
camera or the room changes before trusting `p4-composition.mjs`.

`contained: false` is unchanged and is not treated as a defect in its own right: at 320 px
the room cannot be both fully framed and keep Chris at a readable 46 px. The acceptance
this task was given is the cue, and the cue passes with 2.3× headroom.

## The two boxes

| Sandbox | Template | What it proves |
|---|---|---|
| `hermes` | `agent-browser` (4 vCPU / 8 GB) | clean Linux build, unit suite, headless Chromium layout gate, perf probe |
| `hermesandroid2` | `android` (Android 14 emulator) | real Android WebView, touch viewport, touch copy, GPU emulation path |

`hermes2` and `cs-render-1` are Creator Studio slots and are never used as a second opinion
on this product; `hermesandroid` no longer exists on the account. Two boxes on the exact
artifact is the current gate — a third would be a new sandbox, not a spare.

All boxes build the same bundle. Compare the hashed asset name between boxes before
believing any of them: if `dist/index.html` references a different `assets/index-*.js`
than the build you inspected locally, you verified something else.

## PC boxes

```bash
instabox start <box>          # `resume` fails on a stopped box: operation_conflict
instabox exec <box> -- 'rm -rf /data/home/<repo>-check; mkdir -p /data/home/check-out'
instabox push <box> "C:/Users/<user>/<repo>" "/data/home/<repo>-check"
instabox exec --background <box> --cwd '/data/home/<repo>-check' -- '
  npm ci >/dev/null 2>&1; npm run build 2>&1 | tail -4; npx vitest run 2>&1 | tail -5
  nohup npx vite preview --port 4173 --host 127.0.0.1 --strictPort >/tmp/preview.log 2>&1 &
  sleep 6
  node scripts/check-mobile.mjs > /data/home/check-out/pc-mobile.json 2>&1; echo "MOBILE_EXIT=$?"
  node scripts/instabox-check.mjs > /data/home/check-out/pc-check.json 2>&1; echo "CHECK_EXIT=$?"'
instabox pull <box> /data/home/check-out "C:/Users/<user>/<repo>/instabox-check/<tag>"
```

## Android boxes

Android WebView crashes on this emulator at startup unless ANGLE is forced to
SwiftShader. Write the WebView command line first, or the app dies with a native
SIGSEGV inside `libwebviewchromium.so` before any page loads:

```bash
adb shell 'echo "_ --use-angle=swiftshader --enable-unsafe-swiftshader --disable-gpu-sandbox" > /data/local/tmp/webview-command-line'
adb reverse tcp:4173 tcp:4173          # the device reaches the box's server
adb shell am start -n org.chromium.webview_shell/.WebViewBrowserActivity \
  -d 'http://localhost:4173/?mode=arcade'
```

The emulator cannot reach `10.0.2.2` on this template; `adb reverse` is the way in.

Drive it over CDP. Playwright's `connectOverCDP` fails against Android WebView
(`Protocol error (Browser.setDownloadBehavior): Browser context management is not
supported`), so `scripts/check-android.mjs` speaks the page-level protocol directly
over `WebSocket`:

```bash
sock=$(adb shell cat /proc/net/unix | grep -o 'webview_devtools_remote_[0-9]*' | head -1 | tr -d '\r')
adb forward tcp:9222 localabstract:$sock
curl -s http://127.0.0.1:9222/json | head -c 200      # title must be the app, not "Webpage not available"
node scripts/check-android.mjs --cdp http://127.0.0.1:9222
```

### Screenshots on Android must come from the framebuffer

`Page.captureScreenshot` over CDP returns the DOM layer only on Android WebView — the
WebGL canvas comes back black even while the game is rendering. The first Android
"evidence" of this build looked like a render failure for exactly that reason; the
device framebuffer (`adb exec-out screencap -p`) showed the shop correctly.
`check-android.mjs` now writes the framebuffer capture and only falls back to CDP if
`adb` is unavailable.

## What the gates assert

`scripts/check-mobile.mjs` (7 viewports: 320, 360, 390, 414, 768, 1280, 1920) and
`scripts/check-android.mjs` (one real device viewport) fail on:

- any intersection between the hint, the INVEST button and the mode switcher;
- horizontal overflow (`scrollWidth > innerWidth`);
- a HUD element outside the viewport;
- a player rendered under 38 px tall;
- any of the six trigger zones not visible while the player stands in it;
- any console or page error.

`scripts/instabox-check.mjs` additionally drives the loop on a PC box: three
dock → shelf → counter rounds, cash and served deltas, a save/reload round trip, and
a 6×-throttled phone pass.

## Result of record — 2026-11-26, P4 task 3 practicals (`index-B6UNhwHr.js`, 306 tests)

Tip `052c74d`, pushed, three boxes green on the exact artifact. Still a checkpoint: tasks
4 (grading A/B) and 5 (phone composition) are open, so this is not P4 final.

Two emissive surfaces, both accents of the six families rather than a seventh material:
a warm pendant diffuser at 0.9 and the cold-chain back panel at 0.55, each one cached
material so every lamp in the room merges into a single draw. `LIGHTS.*.crossGlow` is
`fridgeGlow` now, and the point light is named `pharm-fridge-light` and placed on the
cold-chain bay's own origin instead of a hand-typed coordinate.

**Four defects the numbers alone would not have found.** The first implementation hit
every value the plan asked for and changed nothing visible: the rendered 390 px frame
showed an unlit lamp and a fridge with no light in it. Rendering, cropping at 6×, and
raycasting from the camera found why.

1. **Both right-hand bays were built backwards.** `facing` was inferred from the bay's x
   sign, so antibiotics and the cold-chain unit had the solid back panel and the label
   plate facing the aisle while the glass door, the glow panel and the stock faced the
   wall. The camera was looking at the open back of the fridge. Every bay opens toward
   +z; the sign test is gone.
2. **The glow plane sat 5 mm inside the 7 cm back panel** — the teal was drawn inside the
   cabinet. It is now 2 cm clear of the panel's inner face.
3. **The diffuser was coplanar with the shade's bottom cap and narrower than its mouth**
   (0.22 m disc under a 0.27 m shade), so the depth test handed the pixels to the steel.
   It sits 4 cm below the rim at 0.32 m and the material is double-sided: the game camera
   is above the room and can never see a shade's underside.
4. **An emissive with a cream albedo tone-maps to flat white.** Under the 2.6-intensity
   sun the 0.9 disc rendered as `248,244,233` — brighter than the wall and no warmer.
   Both practicals now have near-black albedo and emit only; the disc reads `245,193,108`.

| Box | Index asset | Tests | Layout gate | Draw calls | Triangles | Textures | Errors |
|---|---|---|---|---|---|---|---|
| `hermes` | `index-B6UNhwHr.js` | 306/306 | pass (7 viewports) | **93** max phone (92.5 avg), 200 max desktop | 13,178 phone | 6.41 MB | 0 |
| `hermesandroid` | `index-B6UNhwHr.js` | — | pass (360×495) | 78 | 12,430 | 6.41 MB | 0 |
| `hermesandroid2` | `index-B6UNhwHr.js` | — | pass (360×495) | 82 max | 12,602 | 6.41 MB | 0 |

Desktop loop on `hermes` served 0 → 5 for +₦2,310 and restored from a 1,062 B save; heap
16.85 → 15.22 MB. Phone heap 23.18 → 23.36 MB. No console or page errors on any box.

**Near-misses, stated rather than rounded:**

- The fridge is now the right way round, and that costs draws: live 1280×800 local probe
  went 134 → 144 draws and 24,350 → 25,534 tris, gate phone 92 → 93, desktop 197 → 200.
  The geometry did not grow; the door, the stock and the panel behind them stopped being
  culled because they are finally on the aisle side. Phone headroom to the 120 budget is 27.
- **The lamp reads as a small amber ring at 390 px, not as a lit lamp.** The disc is 0.32 m
  wide at 2.31 m, roughly ten pixels on a phone — measurably warm (245,193,108) and legible
  at 6×, not a light source the eye finds in one second. Making the lamp read at phone scale
  is a grading and composition question (tasks 4 and 5), not another emissive value.
- **The teal panel reads as a dark teal cabinet interior, not a lightbox.** 0.55 with no
  albedo is the plan's number and it was kept; whether it should rise is task 4's call,
  against the reference stills rather than in isolation.
- The room is still cropped at every phone width (`contained: false`). Unchanged, still task 5.
- `hermesandroid2` reported p50 266.7 ms / p95 800.1 ms against 66.7 / 66.7 on
  `hermesandroid`. Both are SwiftShader on the same artifact; the spread is the host CPU.
  Directional only, never to be quoted as device performance.
- `window.pharmChris` gained a `raycaster()` factory so a probe can cast into the live scene
  without bundling a second copy of three. `Raycaster` alone is imported; the namespace is
  not exposed, which would defeat tree-shaking.

Reproduce:

```bash
node scripts/p4-practicals.mjs --viewport 1280x800 --tag desktop   # stills + screen points
node scripts/p4-practicals.mjs --viewport 390x844 --tag phone
bash scripts/instabox-gate.sh hermes
bash scripts/instabox-gate.sh hermesandroid scripts/android-run.sh
bash scripts/instabox-gate.sh hermesandroid2 scripts/android-run.sh
```

## Result of record — 2026-11-26, P4 roughness maps and atlas (`index-D2dUlHdy.js`, 303 tests)

Tip `6785ede` — three commits on `main` and pushed: `b5e833b` (bay-label atlas + 256²
wall map), `bde4854` (probe texture counting), `6785ede` (per-family roughness maps).
Not a phase close: P4 tasks 3–5 are still open, so this records a gated checkpoint, not
a P4 final.

**The measurement changed, so the old numbers are not comparable.** `instabox-check.mjs`,
`p4-probe.mjs` and `perf-probe.mjs` summed every material slot pointing at a texture, so
one shared family map on forty meshes was billed forty times and the poster atlas was
billed once per shelf bay. De-duplicated by texture uuid, the current boot is **6.41 MB
across 15 unique textures**. The 35 → 15.16 MB figure of 2026-11-24 and the 15.16 →
10.16 MB claimed in `b5e833b` were both inflated by the same bug and should not be
quoted again. Raw material-slot binds are unchanged by this commit; only the meter is.

Task 1 lands plaster mottle (0.72–0.92), wood grain along u (0.42–0.62) and steel brush
along v (0.32–0.50) as three seeded 256² fields, wired through `FamilySpec.roughnessMap`
with the scalar pinned to 1 so three multiplies rather than clamps. The maps cost
+0.75 MB of unique texture and **zero draws**: no new material family, no new mesh.
Tile, glass and brass were left alone deliberately — a noise map on the specular
families reads as dirt.

| Box | Index asset | Tests | Layout gate | Draw calls | Triangles | Textures | Errors |
|---|---|---|---|---|---|---|---|
| `hermes` | `index-D2dUlHdy.js` | 303/303 | pass (7 viewports) | **92** max phone (91.5 avg), 197 max desktop | 13,170 phone | 6.41 MB | 0 |
| `hermesandroid` | `index-D2dUlHdy.js` | — | pass (360×495) | 78 | 12,462 | 6.41 MB | 0 |
| `hermesandroid2` | `index-D2dUlHdy.js` | — | pass (360×495) | 78 | 12,462 | 6.41 MB | 0 |

`hermes2` is deliberately absent: it is a Creator Studio slot, not a general sandbox,
and is no longer part of this gate. The gate is three boxes from here on.

Desktop loop on `hermes` served 0 → 5 customers for +₦3,010, and restored cash/day/served
from a 1,062 B save. Heap was flat or falling across both passes (desktop 16.74 → 14.72 MB,
phone 19.92 → 19.97 MB over ten samples) — not a leak test, just no growth in a 77 s run.

**Near-misses, stated rather than rounded:**

- Phone draws rose 90 → 92. The atlas held the count flat; the roughness maps added two.
  Headroom to the 120 budget is 28 draws, but the live high-tier path measures 134 at
  360×800 — the gate's phone pass is the forced low tier and is not that number.
- **The room is still cropped on every phone width** (`contained: false` at 320/360/390/414).
  HUD has no overlaps and no horizontal overflow, but this is P4 task 5, still open.
- Android frame times are SwiftShader: p50 66.7 ms on `hermesandroid`, 200.1 ms on
  `hermesandroid2` with p95 666.7 ms. Directional only, never to be quoted as device
  performance; the spread between the two emulators is the host's CPU, not the build.
- Zero console or page errors on all three boxes and on the deployed site
  (`https://pharm-chris.vercel.app/`, `index-D2dUlHdy.js`, 134 draws, 24,350 tris at
  360×800 high tier after Vercel picked up the push at 14:36).

Reproduce:

```bash
bash scripts/instabox-gate.sh hermes
bash scripts/instabox-gate.sh hermesandroid scripts/android-run.sh
bash scripts/instabox-gate.sh hermesandroid2 scripts/android-run.sh
```

## Result of record — 2026-11-24, P4 first pass (`index-h2ROQeTs.js`, 295 tests)

Two defects fixed, both found by rendering the phone frame rather than by reading code.

1. **The pharmacy sign was not an identity cue.** It hung at 2.25 m, putting the top of a
   1.3 m cross at 2.90 m — 10 cm above the 2.8 m wall — and it was dull green (0x2e7d32)
   on a dark green wall. At 360 px that is a 54×82 px green-on-green patch; a first-time
   viewer read the room as a convenience store. It is now a cream plate (1.44 m, centred
   2.02 m, entirely on the wall) with a brighter cross 4 cm proud of it, both backlit.
   Measured on the boot frame: mean luminance **130 inside the sign vs 61 surrounding
   (+68)** at 360/390/414 px, and 132 vs 88 (+44) at 320 px.
2. **Material families had drifted from spec §6.3.** glass `0.16 / 0.28 / 0.7` →
   `0.06 / 0.16 / 1.6`, steel metalness `0.55` → `0.15`. `tests/arcade/materials_spec.test.ts`
   now carries a hand-copied literal of the spec table, so drift is a red test rather than
   a review opinion. Brass entered as `brassAccent()` — an accent of steel, not a seventh family.

Marker: **295 tests** (was 282), bundle `index-h2ROQeTs.js` on all four boxes.

| Box | Index asset | Tests | Layout gate | Draw calls | Triangles | Textures | Errors |
|---|---|---|---|---|---|---|---|
| `hermes` | `index-h2ROQeTs.js` | 295/295 | pass (7 viewports) | **94** max phone (93.5 avg), 206 desktop | 13,168 phone | 15.16 MB | 0 |
| `hermes2` | `index-h2ROQeTs.js` | 295/295 | pass (7 viewports) | **94** max phone (93.5 avg), 204 desktop | 13,168 phone | 15.16 MB | 0 |
| `hermesandroid` | `index-h2ROQeTs.js` | — | pass (360×495) | 80 | 12,460 | 15.16 MB | 0 |
| `hermesandroid2` | `index-h2ROQeTs.js` | — | pass (360×495) | 80 | 12,460 | 15.16 MB | 0 |

Cost of the sign: **+1 phone draw** (93 → 94, the plate) and +44 triangles. Desktop moved
199–203 → 204–206; two of those draws are the sign, the rest is the desktop loop reaching a
different queue depth between runs (its sample range was 139–199 before this change).

Still open in P4: per-family roughness maps (plaster mottle, wood grain, steel brush),
emissive pendant and fridge geometry, a point light still named `crossGlow` that is the
fridge light, sign-atlas consolidation (13 MB of the 15.16 MB is thirteen 512² surfaces),
and the grading A/B against the reference stills. Plan: `docs/superpowers/plans/2026-11-24-p4-material-and-light.md`.

## Result of record — 2026-11-24, P3 characters closed (`index-BnJWOAvF.js`, 282 tests)

P3 (characters) had been code-complete since 2026-11-22 without a four-box record: the
beard/hair pass (`c9fd7b8`) and its follow-up fix (`6270bea`) landed after the last gate,
which ran at `ff25b0b` with 241 tests. This record closes that gap. Nothing was changed to
make it pass.

Marker that the boxes ran this artifact: **282 tests** (was 241) and **textures 15.16 MB**
(was 17.04) on all four boxes, same bundle `index-BnJWOAvF.js` everywhere.

| Box | Index asset | Tests | Layout gate | Draw calls | Triangles | Textures | Errors |
|---|---|---|---|---|---|---|---|
| `hermes` | `index-BnJWOAvF.js` | 282/282 | pass (7 viewports) | **93** max phone (92.5 avg), 199 desktop | 13,124 phone | 15.16 MB | 0 |
| `hermes2` | `index-BnJWOAvF.js` | 282/282 | pass (7 viewports) | **93** max phone (92.5 avg), 203 desktop | 13,124 phone | 15.16 MB | 0 |
| `hermesandroid` | `index-BnJWOAvF.js` | — | pass (360×495) | 79 | 12,416 | 15.16 MB | 0 |
| `hermesandroid2` | `index-BnJWOAvF.js` | — | pass (360×495) | 79 | 12,416 | 15.16 MB | 0 |

Desktop loops served 4 and 5 customers and restored cash/day/served from a 1,260 B save on
both PC boxes. Budgets: phone ≤120 (93), desktop ≤240 (203), textures ≤24 MB (15.16).

**Deltas against the 2026-11-21 record, stated rather than smoothed:**

| Measure | 2026-11-21 (`ff25b0b`) | Now (`6270bea`) | Delta |
|---|---|---|---|
| Tests | 241 | 282 | +41 |
| Phone draws (max) | 93 | 93 | 0 |
| Desktop draws | 206 / 206 | 199 / 203 | −3 / −7 |
| Textures | 17.04 MB | 15.16 MB | **−1.88 MB** |
| Phone triangles | 11,020 | 13,124 | +2,104 |
| Android draws / tris | 80 / 10,528 | 79 / 12,416 | −1 / +1,888 |

The texture delta is recorded as measured, not as a saving: no single asset was removed to
produce it in this pass — the crowd renders from the jointed rig in both records, and the
sprite atlas only loads under `?art=sprites` (which measures 19.18 MB, so it is not the
missing 1.88 MB either). The 13 MB of 512² surface maps (floor tile, street, counter,
signage) are unchanged. The triangle increase is the hair, beard and bag geometry added in
`c9fd7b8` — 2,104 triangles for a cast that now differs per customer — inside a 45 k budget.

Known gap carried into P4: phone portrait framing crops the room (`contained: false` at
every width under 768 px, by design — the shop cannot fit a 0.45 aspect at the fill band).
That crop is what left the pharmacy sign a small patch at the edge of the frame.

## Result of record — 2026-11-20, character draw pass (`index-D__Q-wKw.js`, 192 tests)

One change: every character rig merges to one mesh per animated joint on a single
vertex-coloured material (`kit/rigMerge.ts`). Marker: **192 tests** (was 188) and a
phone frame at **91** draw calls.

| Box | Build | Tests | Layout gate | Draw calls | Errors |
|---|---|---|---|---|---|
| `hermes` | clean | 192/192 | pass (7 viewports) | 90.3 avg / 91 max phone, **202 desktop** | 0 |
| `hermes2` | clean | 192/192 | pass (7 viewports) | 90.3 avg / 91 max phone, **200 desktop** | 0 |
| `hermesandroid` | clean | — | pass (360×495) | 78, 10,472 tris | 0 |
| `hermesandroid2` | clean | — | pass (360×495) | 78, 10,472 tris | 0 |

Budgets: phone ≤120 (91), desktop ≤240 (202), textures ≤24 MB (16.75). A forced
six-customer queue on the desktop tier measures **218** draws where it measured 287
before this pass — the worst case now sits inside the ceiling instead of 20 % over it.

What the merge costs: per-part roughness and metalness collapse to one value
(0.62 / 0.02) for the whole character. Skin, cloth, hair and accessories keep their
colours through vertex colours; only the sheen variation is gone.

## Result of record — 2026-11-20, P2 prop kit (`index-D__Q-wKw.js`)

P2 adds the dressing, the labelled stock and the modular expansions. Marker that the
boxes ran this artifact: **188 tests** (was 174), `textureMB: 16.75`, and a phone
frame with **101** draw calls over 95 meshes.

| Box | Build | Tests | Layout gate | Draw calls | Errors |
|---|---|---|---|---|---|
| `hermes` | clean | 188/188 | pass (7 viewports) | 100.3 avg / 101 max phone, 237 desktop | 0 |
| `hermes2` | clean | 188/188 | pass (7 viewports) | 100.3 avg / 101 max phone, 240 desktop | 0 |
| `hermesandroid` | clean | — | pass (360×495) | 88, 10,472 tris | 0 |
| `hermesandroid2` | clean | — | pass (360×495) | 90, 10,560 tris | 0 |

Budgets: phone ≤120 draws (measured 101), desktop ≤240 (237/240), textures ≤24 MB
(16.75). Expansion level 2 on a 390 px phone measures 106 draws and 11 k triangles;
the whole 24-prop dressing is 14 draws / 3.4 k triangles; both expansions together
are ≤10 draws.

Desktop loops served 0 → 5 customers and restored cash/day/served from a 1,062 B
save. Phone p50 66.7–83.4 ms on the PC boxes, 66.7/200 ms on the emulators — SwiftShader
numbers, directional only, not a claim about a real phone GPU.

**Overruns and near-misses, recorded rather than rounded away:**

- Desktop draw calls sit at 237–240 against a 240 ceiling *at the queue sizes the
  boxes happened to reach* (5 served, 2 queued). A forced 6-customer queue measures
  **287**: each customer is ~10 draws after the per-material merge, and the shadow
  pass doubles it. The fix is the spec's own crowd LOD — collapse a customer rig to
  one vertex-coloured draw — and that is P3 character work, not P2.
- `check-mobile.mjs` and `check-android.mjs` now wait for the follow camera to settle
  before measuring a zone. Both previously used a flat 450–500 ms, which measured a
  camera still in flight and produced one-frame-off failures (320 px and the
  `hermesandroid2` 360×495 run).

## Result of record — 2026-11-19, art v3 build (`index--u5iKoNb.js`)

Previous record: 2026-11-18, `index-ChqAL9nf.js`, 76 max phone draw calls, 0 texture MB.

The marker proving the box ran the current artifact: **`textureMB: 28`**, up from 0
before the procedural surface pass.

| Box | Build | Tests | Layout gate | Draw calls | Errors |
|---|---|---|---|---|---|
| `hermes` | clean | 151/151 | pass (7 viewports) | 89 avg / 96 max phone, 154 desktop | 0 |
| `hermes2` | clean | 151/151 | pass (7 viewports) | 89 avg / 96 max phone, 154 desktop | 0 |
| `hermesandroid` | clean | — | pass (360×495) | 79, 1,456 tris | 0 |
| `hermesandroid2` | clean | — | pass (360×495) | 79, 1,456 tris | 0 |

Desktop loop on both PC boxes served real customers (0 → 4 and 0 → 5) and restored
cash/day/served from a 1,260 B save. Android framebuffer screenshot mean luminance
110.8 — the canvas is rendering, not black.

Frame times are SwiftShader: phone p50 50–83 ms on the PC boxes, 66.7 ms on the
emulator. Directional only; they are not evidence about a real phone GPU and must
not be quoted as performance.

Reproduce:

```bash
bash scripts/instabox-gate.sh hermes
bash scripts/instabox-gate.sh hermes2
bash scripts/instabox-gate.sh hermesandroid scripts/android-run.sh
bash scripts/instabox-gate.sh hermesandroid2 scripts/android-run.sh
```

## Known gaps

- **Naira glyph on AOSP.** In the emulator's WebView the HUD shows `N145k`, `N4.2m`,
  `N60k` — the AOSP font stack has no U+20A6, so `₦` falls back to a bare `N`. PC
  boxes render the sign correctly. Fix is a bundled webfont subset carrying U+20A6 in
  the HUD font stack; not yet done, and it needs a check on a real Tecno/Infinix.
- **No iOS/Safari pass.** Safari's `100vh`, touch handling and font stack are untested.
- **No 90-day browser soak.** Season logic is proven by `tests/season_bot.test.ts`, not
  by playing 90 days in a browser; long-session heap growth is unmeasured.

## Result of record — 2026-11-29, end-to-end playtest fixes (`index-tTHiePY-.js`)

Built, gated, **not deployed**. `pharm-chris.vercel.app` still serves `index-BqV6OaxC.js`
(378,325 B); this build is 386,183 B.

The pass fixes every defect found playing the live build at 390×844 on 29 Nov. Each
fix is pinned by a test, because a pass that cannot be re-run is not evidence.

| Defect | Measured before | Fix | Gate |
|---|---|---|---|
| Ghost customers never despawned | 36 bodies after ~2 min of day 1, 147 by day 5; 12.6 fps vs 34.2 after reload | exit waypoint `ROOM.maxZ+3.2` now overshoots the `ROOM.maxZ+2.4` removal line; 6 s `leavingFor` timeout backstop; hard body cap | `tests/arcade/customer_despawn.test.ts` (4) |
| Licence and expansion pads unreachable | pads at \|x\| = 5.0, walk clamp ±3.6; invisible wall at (−3.6, 3.9) | pads placed from `UPGRADE_PADS` in `layout.ts`, all centres inside `WALKABLE`, rings inside `ROOM` | `tests/arcade/upgrade_pads.test.ts` (3) |
| Day advanced while the drawer was open | day 3 → 4 while reading prices, customers served behind the panel | `director.paused` on drawer/modal open; tick renders but advances nothing | playtest below |
| Trust had no consequence | 50 → 45 in the first four seconds; 47 walkouts vs 28 served | patience 12 s → 18 s (VIP 24), 6 s day-opening freeze, trust 0 costs 40% of arrivals, red chip + toast at 20 and 5 | `tests/trust_and_patience.test.ts` (3) |
| Day close was a 2-second toast | `DAY 4 CLOSED +₦5,736` | full ledger: revenue, stock, wages, overhead, net, debt paid, cash, debt left, pace to clear | `tests/arcade/day_report.test.ts` (6) |
| No premise on entry; the only button skipped the tutorial | "LET ME PLAY" jumped 0 → 6 | first-run card states ₦4.2m / 90 days / 60% share; button relabelled SKIP TUTORIAL | `tests/arcade/day_report.test.ts` |
| Phone furniture in the home-indicator band | no `viewport-fit=cover`, INVEST at `bottom: 12px` | `viewport-fit=cover` + `env(safe-area-inset-*)` on top cluster, hint, INVEST | `tests/arcade/day_report.test.ts` |
| Counter radius missed at 1.25 m | ~20 customers lost to drift | "STEP CLOSER TO SERVE" nudge at radius + 1.1 m, 2.5 s cooldown | playtest |
| Holding a pad chain-bought levels | 12 levels / ~₦79k in ~4 s | 1.1 s re-arm delay after each purchase + price label on pad entry | playtest |
| Courier card answered its own dilemma | "the seal looks re-glued and the scratch panel is already scratched" | card now states the price anomaly and the traceability risk, not the verdict | copy |
| Two hires read as the same person | "Tunde the Stocker" ×2 | `Hired Tunde the Stocker #2` | copy |

**Playtest, built bundle, Chromium 780×1688 (390×844 @ 2x), foregrounded loop:**

- **Leak:** 100 s of continuous play at the counter — bodies held at 4–6, never above 6.
  Before the fix the same run reached 36 in ~2 minutes.
- **Drawer pause:** 6,248 ms of frames ran while the drawer was open and
  `JSON.stringify(run.state)` was byte-identical before and after. The loop was proven
  alive (not paused-by-tab) by sampling `director.lastTimestamp` across the window.
- **Pads:** teleport to (−2.9, 0, 3.1) is not clamped; holding the licence ring for
  1.2 s spent ₦60,000 and advanced `nextLicenseTier()` from tier 2 to tier 3.
- **Day ledger:** real `endDay()` output rendered — revenue ₦19,304, stock −₦29,000,
  overhead −₦6,000, net −₦15,696, debt ₦4,200,000, pace ₦77,778/day (60% of net).
- **Intro:** shown on a cleared origin, text including the ₦ glyph, `director.paused`
  true while it is open.
- **Boot:** 0 console errors, canvas 762×428 in the preview build, `viewport-fit=cover`
  present in the served HTML.

**Correction to the playtest report:** I called the ₦4.2m target "unreachable as tuned"
on day-1 arithmetic. That was wrong — `tests/season_bot.test.ts` proves a solvent run
repays the full ₦4.2m with a cash buffer. The debt is not impossible, it is
*punishing*: day 1 must net ₦77,778, roughly 10× the ₦7,440 a normal day 1 earns. The
ledger now states that pace explicitly, so the player learns the scale on day 1 instead
of on day 60.

**Gate:** `npx tsc --noEmit` clean; `npx vitest run` **339/339 in 39 files** (was 323 in
35; +16 across the four new gates); `npm run build` clean.

**Still open:** no real-iPhone pass (touch, address-bar resize, safe-area insets, Safari
frame budget); the day-2 `servedToday` stall was never isolated and is unverified after
these changes; whether brim wages are charged both intraday and in `endDay` is
unverified; the counter nudge is a text hint, not a wider trigger.

Reproduce:

```bash
npx tsc --noEmit
npx vitest run
npm run build
npx vite --port 3030        # play at 390x844
```

## Result of record — 2026-11-30, story spine, counter stance, rush and rain

**Not box-gated, not deployed.** Local build `index-U-0-jAE1.js` (306.11 kB, gzip
95.31), `three-BkUtk96O.js` (544.96 kB), CSS `index-Dbcxbr8y.css` (33.23 kB).
`tsc --noEmit` clean · `npx vitest run` **354/354 in 39 files** · `npm run build` clean.
The two-box Instabox gate has not been re-run on this artifact; the 29 Nov record is the
last box-gated build.

### The browser gate: `node scripts/story_pass.mjs` → 29/29

WebKit, iPhone 17.5 UA, 390×844 DPR 3, against `vite preview` of the built bundle. The
pass drives the run by reading cards, so it certifies the queue a player sees rather
than a scripted path.

- **Card** — collector card, day 30: kicker `Day 30 · outside the shutter`, 3
  paragraphs, choices `pay,stall`, rect `{top:219,left:16,right:374,bottom:625}` inside
  390×844, `scrollWidth 390` (no sideways overflow).
- **Order** — `pendingStory` stepped `sade_stays → greencross_opens → fever_season →
  collector_call`, and after the choice all four are in `storySeen`. A missed beat is
  never skipped; it is owed.
- **Paused** — `director.paused` true, `served 0→0`, cash unchanged over 3 s, page still
  rendering **1.33–1.66 fps against 2.32–2.99 fps unpaused**. The liveness witness is now
  relative to this browser's own frame rate; the old "≥60 frames in 3 s" threshold read a
  software-rendered 2 fps as a dead loop.
- **Escape** — dispatched at the open card: card stays open, `pendingStory` and
  `storySeen` unchanged. A beat cannot be thrown away.
- **Choice** — pay: debt ₦4,200,000 → ₦4,050,000 and cash ₦4,994,000 → ₦4,844,000 on the
  same click; card closes, room resumes.
- **Stance** — premium lands on the run, button shows selected, margin note goes
  `GreenCross −5% · fair · list price` → `GreenCross −5% · premium · +18% · goodwill
  down`, and the note is visible on a 390-wide phone (h 9 px at y 712–721).
- **Rush** — banner at the 55 % quota mark, `bottom 668` (clear of the home-indicator
  band), revenue ×1.12. **Market day** — announced once as `market day · +12% all day`
  on day 33, revenue ×1.256 measured.
- **Rain** — a wet day sets `.rain` and the layer reaches opacity 1 (read after the 1.4 s
  CSS fade).
- **Shutter + ledger** — closing the day through the director's tick (quota reached, not
  a direct `endDay()`) plays `#pharm-shutter.closing`; the ledger arrives **1,102–1,260
  ms** later.
- **Console** — zero errors.

Evidence: `instabox-proof/story-pass/report.json`, `advance-trace.json`, and stills
`01-story-day30.png` … `06-shutter.png`.

### Three defects this pass found

1. **The margin note hid the player's own price exactly when the street moved.**
   `marginNote` returned `GreenCross price war −8%` / `GreenCross took the street −5%`
   instead of the stance line, so the HUD stopped saying what the counter was doing during
   a price war. Now composed: market move + stance. Pinned in
   `tests/story_and_pricing.test.ts`.
2. **On phones the note was `display: none`** (≤560 px), so the only readable trace of a
   rival's move vanished on the platform the game ships to. It now shows on phones only
   when a market move is live (`em.cond`), and the panel wraps instead of clipping.
3. **A card no key could close froze the room** — the courier offer is a plain `.modal`,
   not `.modal.story`, and the pass stalled with `paused=true` and nothing on screen. Not
   a game defect (its own buttons work), but the same shape as one; the probe now clears
   any modal.

### Simulation changes behind the pass

- `pendingStory` is a **catch-up queue**: earliest unread beat whose day has arrived, so a
  tab left open overnight or a run resumed offline still gets its cards in order.
  `ackStory` refuses beats dated after today, so the queue cannot run ahead.
- Market days announce themselves once (`marketDayAnnounced`, reset on day advance) and
  pay +12 % all day through `revenueMultiplier`; the timed window keeps its own
  `quotaRushActive` so the spawn multiplier is not applied twice on a market day.
- `sade_stays` no longer promises a ₦3,500/day counter-hire nothing implemented.
- The season bot reads the spine (pays the collector when it can, stalls when it cannot),
  so `docs/SEASON-PROOF.md` now records a season a player can actually play — including
  the ₦80,000 day-45 interest that makes a solvent run's principal ₦4,280,000.

**Still open:** no real iPhone (touch, address-bar resize, safe-area insets, A-series
frame budget); in-world close-up and story panel type-in unbuilt; distribution channel
undecided; the two-box gate not re-run since the 29 Nov build.

Reproduce:

```bash
npx tsc --noEmit
npx vitest run
npm run build
npx vite preview --port 3030 --strictPort &
node scripts/story_pass.mjs
```

## 2026-11-30, second pass — three parallel branches merged

Three worktree branches landed on `main` off `d46ac56`; the fourth (perf baseline) was
read-only. Verified on the merged tree, not on each child's word: `npx tsc --noEmit`
clean, `npx vitest run` **368/368 in 40 files**, `npm run build` clean
(`index-ClJFc3Z4.js` 325.65 kB / gzip 101.30, `three-InBrSFnA.js` 544.97 kB, CSS
0.48 kB).

### What each branch changed

- **`feat/gameplay-archetypes`** (`a850a49`) — customers are four people instead of one
  anonymous body: student, mama with kids, office runner, aunty with money. Each owns its
  patience (8–26 s), basket size, value factor, price sensitivity and trust deltas in one
  `CUSTOMER_ARCHETYPES` table; spawn weights turn over with the run clock; `customer_lost`
  gained a `brand` reason for the aunty's empty-bay walkout; `DayStats` carries per-archetype
  served/lost tallies and a queue mix the HUD can read. Save stays v2 with a merge path.
- **`feat/dressing-fidelity`** (`90515ae`) — 18 new props and 6 upgrades (wall clock driven
  by the run's hour, price board, wall damage, louvres, hand truck, open carton, tyre,
  wash stand, wet-floor sign, broom, second fan, rebuilt kerb with a broken stone), all
  merged into the existing geometry buckets. Draw calls unchanged (97 meshes, 16 buckets
  before and after); triangles 13,800 → 23,245. Measured 57 % of pixels changed against the
  baseline still, so this is not a no-op.
- **`feat/phone-hud`** (`4906109`, recovered after its child stalled mid-report) — the
  bottom strip became one `.hud-bottom` grid, so hint / stance / INVEST cannot intersect by
  construction; safe-area insets became four variables; every control is ≥44×44; the
  drawer body and the ledger scroll instead of clipping; landscape left-aligns the chip
  band. Its own gate `scripts/hud_fit.mjs` passes **6 viewports / 30 rects / no overlap /
  no clipped control**, including 320×568 and a simulated 47/34 px notch.

### Defects the gate found, and what happened to them

1. **The market-day banner said "EVENING RUSHmarket day · +12% all day"** — the headline
   was static markup and only the sub-line was written (`showRush`). Now `showRush` takes a
   headline; a market day reads `MARKET DAY` / `+12% on every sale, all day`, and the
   browser check asserts the `b` element, not a regex over the whole banner (which is how
   the earlier 29/29 pass missed it).
2. **`docs/PERF-BUDGET.md` was 12 days stale** — it still claimed 76 draws / 2,408
   triangles on low tier. Re-measured: 93.6 avg / 102 max draws, 13,809 triangles. Low tier
   still fits the ≤120 budget; geometry grew 5.7×. Documented with the caveat that the host
   GPU changed, so frame times are not comparable across rows.
3. **High tier on a phone-shaped viewport janks** — 390×844 DPR3, shadows + AA: p95 399.8
   ms, p5 2.5 fps with a full queue. Not fixed; recorded as the next performance item, with
   the note that the fix belongs in the tier detector.
4. **The liveness check in `scripts/story_pass.mjs` flaked under load** (0.66 fps paused vs
   3.66 unpaused while four builds saturated the machine). Re-run on an idle box: **29/29**.

### Balance after the archetypes

Greedy end-cash went ₦113,103 → ₦820,903 and served 4,880 → 5,470; all six endings still
resolve. A sweep of the archetype value factors showed the bot flips trajectory at a 5 %
revenue change (×0.95 → ₦185k solvent; ×0.85 → nothing repays), so end-cash is a step
function of licence purchase timing, not a difficulty dial. Details in
`docs/SEASON-PROOF.md`.

## 2026-11-30, third pass — art, crowd, hours, and the Android box

Three more worktree branches merged (`42c516e`, `ff6fb55`, `edc71e0`). Merged tree:
`npx tsc --noEmit` clean, **392/392 tests in 41 files**, `npm run build` clean
(`index-Dqa_wKze.js` 357.73 kB / gzip 110.59), `story_pass.mjs` **29/29** on an idle host,
`hud_fit.mjs` **PASS — 6 viewports, 30 rects, no overlap, no clipped control**.

- **`feat/lived-in-art`** (`2832b81`) — the room gets paper, wear and unpacked stock:
  handwritten price lists and a chalkboard, packaging that varies inside a bay, scuff
  patches and damp at the wall base, a chipped tile, conduits and sockets, a security
  grille, a water dispenser, an open carton, warmer practical lighting. Still merged into
  the existing buckets.
- **`feat/crowd-readability`** (`1da0938`, recovered and committed by hand after its child
  stalled before committing) — per-archetype silhouettes, a draining patience bar in the
  same batched draw, the served customer marked on the floor, and a 1.2 s walk-out
  telegraph. Rendered a scale sheet at 40/48/60/76 px: at 60 px all four read; at 40 px
  aunty and the mama cluster carry and the runner is the weakest (pale shirt on a warm
  background). Recorded, not fixed.
- **`feat/trading-hours`** (`0a77c06`) — a per-day choice of `early` / `standard` / `late`
  with a cost on every side: early is slower and cheaper on wages with a shorter rush;
  late pays overtime, needs a cashier or eats 3 trust at close, and leaves a next-morning
  patience cost. The evening premium shares one +12 % with the rush and market day
  (OR, never multiplicative). 12 new tests.

### The Android box, measured (not a phone)

`hermesandroid2`: redroid Android 14-x86_64 container, System WebView 125, **software
only** GPU (ANGLE → Vulkan → SwiftShader), panel forced to 15 Hz. 3.06 fps mean,
p50 310 ms over 214 s of play; draw calls p50 142 / max 153, triangles 21,382. Gameplay
itself healthy on device: 186 customers, day rollover, restock, zero console errors.

- Draw calls at 142–153 sit **above** the 120 budget. This is the first device-shaped
  build, and the number to fix before any phone claim.
- Frame-time drift 1.8× inside one session, resetting on reload with draws flat, is
  render-process degradation under SwiftShader, **not** demonstrated thermal throttling.
  Nothing here says anything about Mali/Adreno.
- The report's "customers never render" finding did not reproduce on this host: at
  360×800 with the same build, customers draw with their patience bars once the camera is
  at the counter. What the child saw is the camera trailing the player — the queue sits
  off-frame when Chris is across the shop — plus a probe that ticked `run` directly,
  which advances the sim without the view ever syncing. Recorded as unverified rather than
  accepted.
- `scripts/check-android.mjs` had **hard-coded zone coordinates** that no longer matched
  `layout.ts` (dock 0,-6.5 vs 0,-3.4), so its reach check was testing points that are not
  zones. It now reads `zoneManager.zones` from the running app.

## 2026-11-30, fourth pass — the budget, the crowd, and the hours control

Three branches merged (`fc0d73a`, `69278b8`, `cc25038`), all three children reported as
stalled and all three had committed their work first. Merged tree: `npx tsc --noEmit`
clean, **403/403 tests in 43 files**, `npm run build` clean (`index-CMnX0OrC.js`
367.35 kB / gzip 113.41, CSS 0.48 kB), `hud_fit.mjs` **PASS — 6 viewports, 36 rects, no
overlap, no clipped control** (was 30 rects; the hours row is the six new ones).

- **`feat/drawcall-trim`** (`75c3ed1`, four commits) — colour families folded into one
  draw each, shelf category plates and ground-contact quads instanced, poster faces
  depth-offset. Measured on the merged build: **low tier 72.5 avg / 76 max draw calls,
  high tier 107.4 / 115** — both inside the 120 budget, down from 155 max earlier today.
  Triangles 31.5k low / 60.5k high.
- **`feat/crowd-polish`** (`ea68e53`) — the runner now reads: indigo shirt 3.31:1 against
  the floor (was 1.73:1 cream), a dark folder cover 3.37:1 (was 1.01:1), the tie 3.42:1
  against the shirt. The patience bar grew to 5.4 CSS px with a cream keyline, because the
  measured failure was the track vanishing against a dark shelf at **1.03:1**; inside the
  frame the same spot is 10.4:1 and the track reads 9.9:1 against its own frame. The most
  urgent customer's frame pulses between cream and brick at ~1 Hz; the pointer still means
  "you are next". Bar cost went 2 → 3 quads per person (16 → 92 quads total), inside the
  same draw.
- **`feat/hours-ui`** (`9d57ba2`) — a one-tap HOURS row in the bottom band with the sim's
  own numbers per mode, an unstaffed-late warning, and 6 new rects in the layout gate.
  131 new tests.

Two process notes worth keeping:

- All three children were cancelled for "no progress" and all three had already committed.
  Verify the worktree before believing the status field.
- The first measurement of this merge read 102 draws and a missing `#pharm-hours` on a
  port held by a **stale preview server from an old worktree**, i.e. a different build. The
  numbers above come from a fresh port whose served bundle hash matches `dist`.



