import { useId } from 'react'

/** Lunarix mark: a chunky rounded crescent "sticker" in the candy gradient with a lime star. */
export function LogoMark({ size = 36, className }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#9D8CFF" />
          <stop offset=".55" stopColor="#FF5FB0" />
          <stop offset="1" stopColor="#FFB36B" />
        </linearGradient>
        <mask id={`m${id}`}>
          <rect width="64" height="64" fill="#000" />
          <circle cx="30" cy="33" r="24" fill="#fff" />
          <circle cx="42" cy="25" r="18" fill="#000" />
        </mask>
      </defs>
      <circle cx="30" cy="33" r="24" fill={`url(#g${id})`} mask={`url(#m${id})`} />
      <path d="M50 6l2.6 6.4L59 15l-6.4 2.6L50 24l-2.6-6.4L41 15l6.4-2.6z" fill="#C6FF3D" />
    </svg>
  )
}

export function Wordmark() {
  return (
    <span className="wordmark">
      <LogoMark size={34} />
      <span className="wordmark__txt">lunarix</span>
    </span>
  )
}
