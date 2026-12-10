import { useEffect, useId, useRef, useState } from 'react'
import { useI18n } from '../i18n/context'
import { fetchLauncherRelease, type LauncherRelease } from '../lib/launcher'
import { Icon } from './Icon'

type State = 'loading' | 'ready' | 'pending' | 'error'

/** No href is rendered: even an open tab must validate the channel again on click. */
export function LauncherDownload({ className = 'btn btn--big' }: { className?: string }) {
  const { t } = useI18n()
  const [state, setState] = useState<State>('loading')
  const [release, setRelease] = useState<LauncherRelease | null>(null)
  const busy = useRef(false)
  const id = useId()
  useEffect(() => {
    let active = true
    fetchLauncherRelease().then(result => {
      if (active) { setRelease(result); setState(result ? 'ready' : 'pending') }
    }).catch(() => { if (active) { setRelease(null); setState('error') } })
    return () => { active = false }
  }, [])

  async function download() {
    if (busy.current) return
    busy.current = true
    setRelease(null)
    setState('loading')
    try {
      const current = await fetchLauncherRelease()
      setRelease(current)
      setState(current ? 'ready' : 'pending')
      if (current) window.location.assign(current.url)
    } catch {
      setRelease(null)
      setState('error')
    } finally {
      busy.current = false
    }
  }

  return <div className="launcher-download">
    <button type="button" className={className} onClick={download} disabled={state === 'loading'} aria-describedby={id}>
      <Icon name="download" />{t(state === 'loading' ? 'download.checking' : state === 'ready' ? 'hero.download' : 'download.retry')}
    </button>
    <p id={id} className="launcher-download__status muted" role="status">
      {state === 'ready' ? t('download.ready', { version: release!.version }) : t(`download.${state}`)}
    </p>
  </div>
}
