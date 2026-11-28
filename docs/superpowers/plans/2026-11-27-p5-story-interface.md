# P5 — Story interface

Status: **in progress** · opened 2026-11-27 · spec `2026-11-19-graphics-redesign-design.md:292`

## Why this phase exists

P1–P4 shipped a room you can stand in: shell and light, dressing, materials, character
art, HUD. What the game still lacks is a *face* — the narrative brief puts every
transaction inside a conversation, and the spec's P5 hook is explicit: a close-up at
**22° fov at ~4 m, constrained to the street-side arc of ±25° around the established
45° azimuth**, with four emotional states, so the person at the counter is legible
rather than a silhouette behind a dialogue box.

P5 was named in the spec but had no plan file. This is that plan.

## Delivered (2026-11-27)

- **HUD restyle** — ink on cream, 1px rule, Naira glyphs as inline SVG (`kit/naira.ts`).
  Shipped in `eec1977`.
- **Portraits from the live rig** — `src/ui/arcade/kit/portrait.ts`. The dialogue card
  no longer shows an emoji or a name alone: `PortraitStudio` renders the same rig the
  room uses, at the spec lens, into a 256×320 PNG, cached per look+expression.
  - `expressionForMood` folds five customer moods onto the four states
    (calm / skeptical / angry / worried).
  - `applyExpression` moves the named face parts — geometry, not textures, so the
    portrait can never drift from the character standing in the room.
  - `portraitAzimuth` clamps any requested yaw into 45° ± 25°.
  - No GL context (jsdom, locked-down WebView) → `null` → the card draws the
    monogram. Never a broken `<img>`.
- **Dialogue card re-skinned** — the card was still neon-on-charcoal (`#00E676` on
  `#1b2621`) while the HUD had moved to paper: two interfaces, one tap apart. It is
  now paper/ink/terracotta/olive, with the portrait in the header and a mood badge
  that carries the emotion in words when 96 px of face cannot.

Verified: 321 tests green (307 before, 14 new), `tsc --noEmit` clean, `vite build`
clean, and four real WebGL portraits rendered in a browser at 22–23 kB each.

## Remaining

1. **In-world close-up.** The card carries a portrait; the room does not yet cut to
   the close-up when a beat fires. Wire `buildPortraitScene`'s camera solve into the
   play camera (tween azimuth to the clamped value, hold ~1.2 s, return). The lens is
   already exported and tested; this is the transition, not new maths.
2. **Story panel for morning brief / evening ledger.** The narrative implementation
   exists in `src/sim`; it surfaces through toasts. Give it the same paper-and-ink
   treatment as the card, at a size where the four expressions are legible (≥160 px).
   Note: at 96 px the brow line sits under the headwear and the expression reads as
   deadpan — the badge carries the mood at card size by design.
3. **Final verification.** Two boxes: the general Instabox box (`hermes`) and the
   Android box (`hermesandroid2`). Never the Creator Studio slots.
4. **iOS/Safari pass.** Engine pass done 2026-11-28 (`scripts/webkit-portrait-pass.mjs`,
   WebKit 2388, iPhone UA): boots clean, `toDataURL` returns real pixels. Still owed on a
   real iPhone — touch-to-move, address-bar resize, safe-area insets. That pass also
   found two portrait defects now tracked: hijab looks render one face for all four
   moods, and every portrait carries a 15 px transparent band on its left edge.
5. **Deploy** — needs explicit approval; pushing `main` redeploys.

## Rules for this phase

- The portrait is the character. No second art pass, no sprite portraits that disagree
  with the rig.
- `scripts/frame-stats.mjs` remains the only producer of p05/p50/p95 numbers.
- The camera never leaves the ±25° arc. There is no back wall to shoot.
