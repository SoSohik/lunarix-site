import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { useI18n } from '../i18n/context'
import { contentCopy } from '../i18n/content'
import { backend } from '../lib/api'
import {
  contentError, emptyConfig, exportConfig, parseConfig, validTarget,
  type CloudConfig, type ConfigDocument, type ContentError, type Loader, type QueueItem, type QueueRequest,
} from '../lib/api/content'
import { addSelection, catalogVersions, searchCatalog, type CatalogProject, type CatalogVersion } from '../lib/catalog'
import '../styles/content.css'

export function Content() {
  const { user, ready } = useAuth()
  const { lang } = useI18n()
  if (!ready) return <section className="cabinet">{contentCopy[lang].authPending}</section>
  // An account change discards in-memory private lists and does not migrate guest drafts.
  return <ContentEditor key={user?.id ?? 'guest'} uid={user?.id ?? null} />
}

function ContentEditor({ uid }: { uid: string | null }) {
  const { lang } = useI18n(), c = contentCopy[lang]
  const key = `lunarix.content.draft.v1:${uid ?? 'guest'}`
  const [document, setDocument] = useState<ConfigDocument>(() => {
    try { const raw = localStorage.getItem(key); return raw ? parseConfig(raw) : emptyConfig() } catch { return emptyConfig() }
  })
  const [busy, setBusy] = useState(false), [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<ContentError | null>(null), [remoteError, setRemoteError] = useState<ContentError | null>(null)
  const [cloud, setCloud] = useState<CloudConfig[] | null>(null), [queue, setQueue] = useState<QueueItem[] | null>(null)
  const [enabled, setEnabled] = useState(false), [cloudId, setCloudId] = useState<string | undefined>()
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [kind, setKind] = useState<'mod' | 'resourcepack'>('mod'), [query, setQuery] = useState('')
  const [projects, setProjects] = useState<CatalogProject[] | null>(null)
  const [project, setProject] = useState<CatalogProject | null>(null), [versions, setVersions] = useState<CatalogVersion[] | null>(null)
  const [versionId, setVersionId] = useState(''), [filename, setFilename] = useState('')
  const importRef = useRef<HTMLInputElement>(null), request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const refresh = useCallback(async () => {
    if (!uid) return
    try {
      const [status, configs] = await Promise.all([backend.contentStatus(), backend.contentConfigs()])
      setRemoteError(null); setEnabled(status.enabled); setCloud(configs)
      setQueue(status.enabled ? await backend.contentQueue() : null)
    } catch (e) {
      setRemoteError(contentError(e)); setEnabled(false); setCloud(null); setQueue(null)
    }
  }, [uid])
  useEffect(() => { void Promise.resolve().then(refresh) }, [refresh])
  const run = async (action: () => Promise<void> | void) => {
    setBusy(true); setError(null); setNotice(null)
    try { await action() } catch (e) { setError(contentError(e)) } finally { setBusy(false) }
  }
  const count = document.mods.length + document.resourcepacks.length
  const compatible = document.minecraft === '1.21.11' && document.loader === 'fabric'
  const target = { minecraft: document.minecraft, loader: document.loader }
  const selectedVersion = versions?.find((v) => v.id === versionId)
  const selected = project && versionId && filename ? { project_id: project.project_id, version_id: versionId, file_id: filename } : null
  const resetCatalog = () => {
    request.current?.abort()
    setProjects(null); setProject(null); setVersions(null); setVersionId(''); setFilename('')
  }
  const changeTarget = (patch: Partial<Pick<ConfigDocument, 'minecraft' | 'loader'>>) => {
    resetCatalog()
    setDocument((d) => ({ ...d, ...patch }))
  }
  const enqueue = (value: QueueRequest) => run(async () => {
    await backend.enqueueContent(value)
    setNotice(c.queued)
    await refresh()
  })
  const search = (event: FormEvent) => {
    event.preventDefault()
    resetCatalog()
    const controller = new AbortController(); request.current = controller
    void run(async () => {
      const hits = await searchCatalog(query, kind, target, controller.signal)
      if (!controller.signal.aborted) setProjects(hits)
    })
  }
  const choose = (p: CatalogProject) => {
    request.current?.abort()
    const controller = new AbortController(); request.current = controller
    setProject(p); setVersions(null); setVersionId(''); setFilename('')
    void run(async () => {
      const rows = await catalogVersions(p.project_id, kind, target, controller.signal)
      if (!controller.signal.aborted) {
        setVersions(rows); setVersionId(rows[0]?.id ?? ''); setFilename(rows[0]?.files[0]?.filename ?? '')
      }
    })
  }
  return <section className="cabinet content">
    <header className="content__head">
      <span className="chip chip--lime">Modrinth → Lunarix</span>
      <h1 className="h2">{c.title}</h1>
      <p className="lead">{c.intro}</p>
    </header>
    <nav className="content__jump" aria-label={c.nav}>
      {(['editor', 'catalog', 'cloud', 'queue'] as const).map((id) => <button key={id} type="button" onClick={() => window.document.getElementById(id)?.scrollIntoView({ behavior: 'instant', block: 'start' })}>{id === 'editor' ? c.local : c[id]}</button>)}
    </nav>
    {backend.mock && <p className="msg">{c.demo}</p>}
    {remoteError && <p className={remoteError === 'backend_pending' || remoteError === 'queue_disabled' ? 'msg msg--pending' : 'msg msg--err'} role="status">{c[`error_${remoteError}`]}</p>}
    {!enabled && <p className="content__gate">{c.disabled}</p>}
    <div aria-live="polite" className="content__feedback">
      {error && <p className={error === 'backend_pending' || error === 'queue_disabled' ? 'msg msg--pending' : 'msg msg--err'} role={error === 'backend_pending' || error === 'queue_disabled' ? 'status' : 'alert'}>{c[`error_${error}`]}</p>}
      {notice && <p className="msg">{notice}</p>}
    </div>
    <div className="content__workspace">
      <section className="panel content__editor" id="editor">
        <h2 className="h3">{c.local}</h2>
        <p className="muted small">{c.localHint}</p>
        <div className="content__form">
          <label className="field"><span>{c.name}</span><input maxLength={64} value={document.name} onChange={(e) => setDocument({ ...document, name: e.target.value })} /></label>
          <div className="content__target">
            <label className="field"><span>{c.minecraft}</span><input disabled={count > 0} maxLength={24} value={document.minecraft} onChange={(e) => changeTarget({ minecraft: e.target.value })} /></label>
            <label className="field"><span>{c.loader}</span><select disabled={count > 0} value={document.loader} onChange={(e) => changeTarget({ loader: e.target.value as Loader })}>
              {['fabric', 'forge', 'quilt', 'neoforge', 'vanilla'].map((l) => <option key={l} value={l}>{l}</option>)}
            </select></label>
          </div>
          <p className="small muted">{c.targetHint}</p>
          {count > 0 && <div><p className="small muted">{c.targetLocked}</p><button className="btn btn--quiet btn--small" disabled={busy} onClick={() => { setDocument({ ...document, mods: [], resourcepacks: [] }); resetCatalog() }}>{c.clearPins}</button></div>}
          <div className="content__pins">
            <div className="content__sectionTitle"><h3 className="h3">{c.count}</h3><span className="chip chip--soft">{count}/64</span></div>
            {!count && <p className="muted small">{c.emptyPins}</p>}
            {(['mods', 'resourcepacks'] as const).map((key) => document[key].map((pin) => <div className="content__pin" key={pin.project_id}>
              <div><span className="small muted">{c[key]}</span><strong>{pin.file_id}</strong><code>{pin.project_id} / {pin.version_id}</code></div>
              <button className="btn btn--quiet btn--small" disabled={busy} onClick={() => setDocument({ ...document, [key]: document[key].filter((p) => p.project_id !== pin.project_id) })}>{c.remove}</button>
            </div>))}
          </div>
          <div className="content__actions">
            <button className="btn" disabled={busy} onClick={() => void run(() => { localStorage.setItem(key, exportConfig(document)); setNotice(c.saved) })}>{c.saveLocal}</button>
            <button className="btn btn--ghost" disabled={busy} onClick={() => void run(() => {
              const blob = new Blob([exportConfig(document)], { type: 'application/json' }), url = URL.createObjectURL(blob)
              const a = window.document.createElement('a'); a.href = url; a.download = 'lunarix-config.json'; a.click()
              setTimeout(() => URL.revokeObjectURL(url), 1000)
            })}>{c.export}</button>
            <button className="btn btn--ghost" disabled={busy} onClick={() => importRef.current?.click()}>{c.import}</button>
            <button className="btn btn--quiet" disabled={busy} onClick={() => { setDocument(emptyConfig()); setCloudId(undefined); resetCatalog(); setNotice(null); setError(null) }}>{c.create}</button>
          </div>
          <input className="content__fileInput" ref={importRef} type="file" accept=".json,application/json" aria-label={c.import} onChange={(e) => {
            const file = e.target.files?.[0]; e.target.value = ''
            if (!file) return
            void run(async () => {
              if (file.size > 64 * 1024) throw new Error('invalid_document')
              const parsed = parseConfig(await file.text())
              setDocument(parsed); setCloudId(undefined); resetCatalog(); setNotice(c.imported)
            })
          }} />
          <p className="small muted">{c.jsonHint}</p>
        </div>
      </section>
      <aside className="content__remote">
        <section className="panel" id="cloud">
          <div className="content__sectionTitle"><h2 className="h3">{c.cloud}</h2><button className="btn btn--small btn--quiet" disabled={busy || !uid} onClick={() => void run(refresh)}>{c.refresh}</button></div>
          <p className="small muted">{c.cloudHint}</p>
          {!uid ? <Link to="/auth" className="btn btn--ghost">{c.signIn}</Link> : <>
            <button className="btn btn--ghost" disabled={busy || remoteError !== null} onClick={() => void run(async () => {
              const saved = await backend.saveContentConfig(parseConfig(document), cloudId); setCloudId(saved.id); setNotice(c.saved); await refresh()
            })}>{c.private}</button>
            {cloud?.length === 0 && <p className="muted small">{c.cloudEmpty}</p>}
            {cloud?.map((row) => <div className="content__cloudRow" key={row.id}>
              <strong>{row.name}</strong><span className="small muted">{row.document.minecraft} · {row.document.loader}</span>
              <div className="content__actions">
                <button className="btn btn--small btn--ghost" disabled={busy} onClick={() => void run(() => { setDocument(parseConfig(row.document)); setCloudId(row.id); resetCatalog() })}>{c.load}</button>
                <button className="btn btn--small btn--quiet" disabled={busy} onClick={() => {
                  if (confirmDelete !== row.id) { setConfirmDelete(row.id); return }
                  void run(async () => { await backend.deleteContentConfig(row.id); if (cloudId === row.id) setCloudId(undefined); setConfirmDelete(null); await refresh() })
                }}>{confirmDelete === row.id ? c.confirmDelete : c.delete}</button>
              </div>
            </div>)}
          </>}
        </section>
        <section className="panel" id="queue">
          <h2 className="h3">{c.queue}</h2><p className="small muted">{c.queueHint}</p>
          <button className="btn" disabled={busy || !enabled || !uid || !compatible || count === 0} onClick={() => {
            void run(async () => {
              const parsed = parseConfig(document)
              await backend.enqueueContent({ kind: 'config', target, document: parsed }); setNotice(c.queued); await refresh()
            })
          }}>{c.enqueueConfig}</button>
          {queue?.length === 0 && <p className="muted small">{c.queueEmpty}</p>}
          {queue?.map((row) => <div className="content__queueRow" key={row.id}>
            <strong>{row.kind === 'config' ? c.local : row.kind === 'mod' ? c.mods : c.resourcepacks}</strong>
            <span className={`content__status content__status--${row.status}`}>{c[row.status]}</span>
            <code>{row.id.slice(0, 8)} · {row.target.minecraft} / {row.target.loader}</code>
            {row.status === 'failed' && <button className="btn btn--small btn--ghost" disabled={busy} onClick={() => void run(async () => { await backend.retryContent(row.id, row.attempt); await refresh() })}>{c.retry}</button>}
          </div>)}
        </section>
      </aside>
    </div>
    <section className="panel content__catalog" id="catalog">
      <div className="content__sectionTitle"><h2 className="h3">{c.catalog}</h2><span className="chip chip--lilac">Modrinth</span></div>
      <p className="muted small">{c.searchHint}</p>
      <div className="content__actions">
        {(['mod', 'resourcepack'] as const).map((value) => <button className={`btn btn--small ${kind === value ? '' : 'btn--ghost'}`} key={value} aria-pressed={kind === value} disabled={busy} onClick={() => { setKind(value); resetCatalog() }}>{value === 'mod' ? c.mods : c.resourcepacks}</button>)}
      </div>
      <form className="content__search" onSubmit={search}>
        <label className="field"><span>{c.query}</span><input value={query} maxLength={100} onChange={(e) => setQuery(e.target.value)} /></label>
        <button className="btn" disabled={busy || !query.trim() || !validTarget(target) || (kind === 'mod' && target.loader === 'vanilla')}>{busy ? c.busy : c.search}</button>
      </form>
      <div className="content__catalogGrid">
        <div className="content__results">
          {projects?.length === 0 && <p className="muted">{c.noResults}</p>}
          {projects?.map((row) => <article className="content__result" key={row.project_id}>
            <h3>{row.title}</h3><p className="small muted">{row.description}</p>
            <button className="btn btn--small btn--ghost" disabled={busy} onClick={() => choose(row)}>{c.versions}</button>
          </article>)}
        </div>
        {project && <section className="content__version" aria-label={c.versions}>
          <h3 className="h3">{project.title}</h3>
          {versions?.length === 0 && <p className="muted">{c.noVersions}</p>}
          {!!versions?.length && <>
            <label className="field"><span>{c.version}</span><select value={versionId} disabled={busy} onChange={(e) => { setVersionId(e.target.value); setFilename(versions.find((v) => v.id === e.target.value)?.files[0]?.filename ?? '') }}>
              {versions.map((v) => <option key={v.id} value={v.id}>{v.name} · {v.id}</option>)}
            </select></label>
            <label className="field"><span>{c.file}</span><select value={filename} disabled={busy} onChange={(e) => setFilename(e.target.value)}>
              {selectedVersion?.files.map((f) => <option key={f.filename} value={f.filename}>{f.filename} · {(f.size / 1024).toFixed(1)} KiB</option>)}
            </select></label>
            <div className="content__actions">
              <button className="btn" disabled={busy || !selected} onClick={() => void run(() => {
                if (!selected) return
                const next = { ...document, ...addSelection(document, kind, selected) }
                // A blank draft name is permitted during editing; structural validation still runs.
                parseConfig({ ...next, name: next.name || 'Draft' }); setDocument(next); setNotice(c.saved)
              })}>{c.add}</button>
              <button className="btn btn--ghost" disabled={busy || !selected || !uid || !enabled || !compatible} onClick={() => selected && void enqueue({ kind, target, selection: selected })}>{c.enqueueOne}</button>
            </div>
          </>}
        </section>}
      </div>
    </section>
  </section>
}
