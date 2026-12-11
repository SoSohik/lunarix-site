import { useEffect, useRef, useState } from 'react'
import { loadThree, PlayerStage } from '../lib/playerScene'

/** The 3D player with worn cosmetics. Drag to turn; renders only when something changes. */
export function PlayerStageView({ skin, slim, worn, yaw, onYaw, label, loadingText, errorText }: {
  skin: string; slim: boolean; worn: number[]; yaw: number; onYaw(yaw: number): void
  label: string; loadingText: string; errorText: string
}) {
  const host = useRef<HTMLDivElement>(null)
  const stage = useRef<PlayerStage | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const drag = useRef<{ x: number; yaw: number } | null>(null)
  const latest = useRef({ skin, slim, worn, yaw })
  useEffect(() => { latest.current = { skin, slim, worn, yaw } })

  useEffect(() => {
    let gone = false
    const fail = () => { if (!gone) setStatus('error') }
    loadThree().then(async T => {
      if (gone || !host.current) return
      const s = new PlayerStage(T, host.current, fail)
      stage.current = s
      const { skin, slim, worn, yaw } = latest.current
      s.setView({ yaw })
      await Promise.all([s.setSkin(skin, slim), s.setWorn(worn)])
      if (!gone) setStatus('ready')
    }).catch(fail)
    return () => { gone = true; stage.current?.dispose(); stage.current = null }
  }, [])

  useEffect(() => { void stage.current?.setSkin(skin, slim).catch(() => setStatus('error')) }, [skin, slim])
  const key = worn.join(',')
  useEffect(() => { void stage.current?.setWorn(latest.current.worn) }, [key])
  useEffect(() => { stage.current?.setView({ yaw }) }, [yaw])

  return <div className="stage3d" ref={host} role="img" aria-label={label} data-status={status}
    onPointerDown={e => { if (!e.isPrimary || e.button !== 0) return; drag.current = { x: e.clientX, yaw }; e.currentTarget.setPointerCapture(e.pointerId) }}
    onPointerMove={e => { if (drag.current) onYaw(((drag.current.yaw + (e.clientX - drag.current.x) * 0.8) % 360 + 540) % 360 - 180) }}
    onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }} onLostPointerCapture={() => { drag.current = null }}>
    {status !== 'ready' && <span className="stage3d__status small muted">{status === 'error' ? errorText : loadingText}</span>}
  </div>
}
