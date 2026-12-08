# Design: Night Arena (web)

Same system as the launcher redesign: deep navy ground (#070a12 / #0b1020), surfaces separated
by fill steps (#10162a, #161e36), never outline + radius. One accent: cyan #3dd9ff; the
crescent gradient cyan -> #2b8cf5 -> violet #6848e6 is reserved for the moon, the hero's second
word, feature numerals, the Forever plan and an active status.

- Type: Oswald (display, 600, caps, tight leading) + Manrope (body). Sizes 13 / 16 / 18 / 22 /
  28 / display clamps.
- Signature: the hero crescent (launcher geometry: outer disc minus offset disc) with an
  orbiting star, twinkling pixel stars and pointer parallax.
- Motion: hero line-mask reveal, scroll reveals, plan cards stagger + lift on hover, sliding
  pill for language and auth tabs, page fade. `MotionConfig reducedMotion="user"` plus a CSS
  `prefers-reduced-motion` guard; loops stop under reduced motion.
- References: the launcher's Night Arena palette; Linear-style dark product pages (fill-step
  surfaces); Minecraft client sites' big condensed display type.
