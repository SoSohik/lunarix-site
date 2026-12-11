import { useEffect, useRef, useState } from 'react'
import { clientAssetUrl } from '../lib/clientCosmetics'
import { cosmeticThumbnail } from '../lib/playerScene'

/** Item snapshot for a catalog tile, rendered once it scrolls near the viewport. */
export function CosmeticThumb({ index }: { index: number }) {
  const box = useRef<HTMLSpanElement>(null)
  const [src, setSrc] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const el = box.current
    if (!el) return
    let gone = false
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return
      observer.disconnect()
      cosmeticThumbnail(index).then(url => { if (!gone) setSrc(url) }, () => { if (!gone) setFailed(true) })
    }, { rootMargin: '200px' })
    observer.observe(el)
    return () => { gone = true; observer.disconnect() }
  }, [index])
  return <span className="thumb" ref={box} aria-hidden="true">
    {src ? <img src={src} alt="" /> : failed ? <img className="thumb__raw" src={clientAssetUrl(index, 'png')} alt="" loading="lazy" /> : <span className="thumb__wait" />}
  </span>
}
