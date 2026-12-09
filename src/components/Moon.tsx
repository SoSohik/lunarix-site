import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion'
import { useEffect } from 'react'

// Deterministic star field (same every render).
const STARS = (() => {
  let seed = 11
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  return Array.from({ length: 34 }, () => ({ x: rnd() * 600, y: rnd() * 600, s: rnd() < 0.7 ? 3 : 5, d: rnd() * 3 }))
})()

/** Hero crescent: same geometry as the launcher hero (outer disc minus offset disc), cyan -> violet. */
export function Moon() {
  const reduce = useReducedMotion()
  const mx = useMotionValue(0)
  const my = useMotionValue(0)
  const sx = useSpring(mx, { stiffness: 40, damping: 14 })
  const sy = useSpring(my, { stiffness: 40, damping: 14 })
  const moonX = useTransform(sx, (v) => v * 18)
  const moonY = useTransform(sy, (v) => v * 14)
  const starX = useTransform(sx, (v) => v * -10)
  const starY = useTransform(sy, (v) => v * -8)

  useEffect(() => {
    if (reduce) return
    const onMove = (e: PointerEvent) => {
      mx.set(e.clientX / window.innerWidth - 0.5)
      my.set(e.clientY / window.innerHeight - 0.5)
    }
    window.addEventListener('pointermove', onMove)
    return () => window.removeEventListener('pointermove', onMove)
  }, [mx, my, reduce])


  return (
    <div className="moon" aria-hidden="true">
      <motion.svg className="moon__stars" viewBox="0 0 600 600" style={{ x: starX, y: starY }}>
        {STARS.map((st, i) => (
          <motion.rect key={i} x={st.x} y={st.y} width={st.s} height={st.s} fill="#c8ecff"
            initial={{ opacity: 0 }}
            animate={reduce ? { opacity: 0.6 } : { opacity: [0.15, 0.9, 0.15] }}
            transition={reduce ? { duration: 0 } : { duration: 2.6 + st.d, repeat: Infinity, delay: st.d, ease: 'easeInOut' }} />
        ))}
      </motion.svg>
      <motion.div className="moon__glow"
        animate={reduce ? undefined : { scale: [1, 1.08, 1], opacity: [0.55, 0.8, 0.55] }}
        transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }} />
      <motion.svg className="moon__disc" viewBox="0 0 600 600" style={{ x: moonX, y: moonY }}
        initial={{ opacity: 0, rotate: -35, scale: 0.8 }}
        animate={{ opacity: 1, rotate: 0, scale: 1 }}
        transition={{ duration: 1.6, ease: [0.16, 1, 0.3, 1] }}>
        <defs>
          <linearGradient id="moonGrad" x1="0" y1="0" x2="0.35" y2="1">
            <stop offset="0" stopColor="#3dd9ff" />
            <stop offset="0.55" stopColor="#2b8cf5" />
            <stop offset="1" stopColor="#6848e6" />
          </linearGradient>
          <mask id="crescent">
            <rect width="600" height="600" fill="black" />
            <circle cx="300" cy="300" r="240" fill="white" />
            <circle cx="400" cy="252" r="206" fill="black" />
          </mask>
        </defs>
        <g mask="url(#crescent)">
          <circle cx="300" cy="300" r="240" fill="url(#moonGrad)" />
          <circle cx="400" cy="252" r="216" fill="none" stroke="#bff3ff" strokeOpacity="0.55" strokeWidth="10" />
        </g>
        <motion.g
          animate={reduce ? undefined : { rotate: 360 }}
          transition={{ duration: 40, repeat: Infinity, ease: 'linear' }}
          style={{ originX: '300px', originY: '300px' }}>
          <circle cx="300" cy="28" r="9" fill="#bff3ff" />
          <circle cx="300" cy="28" r="20" fill="none" stroke="#bff3ff" strokeOpacity="0.5" strokeWidth="3" />
        </motion.g>
      </motion.svg>
    </div>
  )
}
