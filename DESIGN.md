# Design: Candy Orbit (web)

Replaces "Night Arena". Shared with the launcher; full tokens in the job's
`design/lunarix-style.md` (copied below in short).

- Mood: youthful, loud-but-smooth, rounded; sticker-pack + game lobby.
- Ground grape-black `#100C1C` / `#151026`; surfaces `#1C1630` → `#251E3D` → `#30284D`,
  separated by fill steps + soft shadow, never stroke + radius.
- One action color: lime `#C6FF3D` (text `#141021`). Fun accents: pink `#FF5FB0`, lilac
  `#9D8CFF`. The candy gradient (lilac → pink → peach) is reserved for the logo crescent, the
  hero's second word, the Forever plan, the lifetime status and the avatar ring.
- Type (OFL): Unbounded (display 600–800) + Onest (text) + JetBrains Mono (codes). Scale:
  display clamp(44, 7.2vw, 104) / 44 / 28 / 20, text 18 / 16 / 14 / 12.
- Radii: 10 chips, 14 inputs/rows, 22 cards, 32 hero cards/drawer, pill buttons.
- Signature: the chunky crescent sticker with a lime star; the tilted lime marquee band.
- Navigation: glass pill header + right-side drawer ("Меню") with nav, language, download;
  Esc / scrim closes, focus trapped and returned.
- Motion: springs for drawer, pills, hero words; reveals 0.55 s; floating hero blobs/chips and
  the marquee stop under `prefers-reduced-motion`.
- References: Discord 2023 marketing (chunky rounded display, color fields), Arc/Raycast (glass,
  springs), Lunar Client / Modrinth (gamer pill nav, rounded cards).

## Cosmetics fitting room

An app surface, not a new marketing theme: preserve Candy Orbit's grape surfaces, 44/20/16/14/12 type scale and lime action color. Workflow: public introduction → large working turntable → adjacent local texture controls → real client type availability → honest collection boundary.

References stay the existing Discord/Modrinth direction: gamer-lobby density and controls (Modrinth), rounded expressive display and separated fill planes (Discord). Deliberate deviation: one asymmetric working mannequin stage instead of a decorative asset grid. No third-party images; all sample pixel art is original. Scoped radii use 14/22/32px tokens; standard 24/28/32px spacing; lime pressed states and native accessible controls.

Visual review: increase original mannequin limb contrast against the grape stage; initial rear angle exposes the cape. Desktop/mobile and UA/EN/RU reviewed with reduced motion.
