/** Round avatar with the candy ring; initial letter when there is no photo. */
export function Avatar({ url, name, size = 56, busy }: { url: string | null; name: string; size?: number; busy?: boolean }) {
  const letter = [...(name.trim() || '?')][0].toUpperCase()
  return (
    <span className={`avatar${busy ? ' avatar--busy' : ''}`} style={{ width: size, height: size, fontSize: size * 0.42 }}>
      <span className="avatar__inner">
        {url ? <img src={url} alt="" width={size} height={size} /> : <span aria-hidden="true">{letter}</span>}
      </span>
    </span>
  )
}
