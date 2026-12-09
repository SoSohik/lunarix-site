import { motion } from 'framer-motion'
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useI18n } from '../i18n/context'
import type { Key } from '../i18n/dict'
import { backend } from '../lib/api'
import type { Profile } from '../lib/api/types'
import { AVATAR_TYPES, BIO_MAX, DISPLAY_MAX, avatarFileError, cleanBio, cleanDisplayName, toAvatarPng } from '../lib/profile'
import { useNameCheck } from '../lib/useNameCheck'
import { Avatar } from './Avatar'
import { Icon } from './Icon'

type Msg = { kind: 'ok' | 'err'; key: Key } | null

export function ProfileEditor({ profile, fallbackName, onSaved }: { profile: Profile; fallbackName: string; onSaved: (p: Profile, toast?: boolean) => void }) {
  const { t } = useI18n()
  const [display, setDisplay] = useState(profile.display_name ?? '')
  const [username, setUsername] = useState(profile.username ?? '')
  const [bio, setBio] = useState(profile.bio)
  const [busy, setBusy] = useState(false)
  const [avatarBusy, setAvatarBusy] = useState(false)
  const [msg, setMsg] = useState<Msg>(null)
  const file = useRef<HTMLInputElement>(null)
  const check = useNameCheck(username, profile.username)
  const nameChanged = username.trim() !== (profile.username ?? '')
  const nameBlocked = nameChanged && check !== 'free'
  const dirty = nameChanged || display.trim() !== (profile.display_name ?? '') || bio.trim() !== profile.bio

  const pickAvatar = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    const err = avatarFileError(f)
    if (err) { setMsg({ kind: 'err', key: `prof.err.${err}` }); return }
    setAvatarBusy(true); setMsg(null)
    try { onSaved(await backend.uploadAvatar(await toAvatarPng(f))) }
    catch { setMsg({ kind: 'err', key: 'prof.err.generic' }) }
    finally { setAvatarBusy(false) }
  }
  const dropAvatar = async () => {
    setAvatarBusy(true); setMsg(null)
    try { onSaved(await backend.removeAvatar()) }
    catch { setMsg({ kind: 'err', key: 'prof.err.generic' }) }
    finally { setAvatarBusy(false) }
  }

  const save = async (e: FormEvent) => {
    e.preventDefault()
    let display_name: string | null, cleanText: string
    try { display_name = cleanDisplayName(display) } catch { setMsg({ kind: 'err', key: 'prof.err.invalid_display_name' }); return }
    try { cleanText = cleanBio(bio) } catch { setMsg({ kind: 'err', key: 'prof.err.invalid_bio' }); return }
    setBusy(true); setMsg(null)
    try {
      let next = profile
      if (nameChanged) {
        const r = await backend.setUsername(username)
        if (!r.ok) { setMsg({ kind: 'err', key: `prof.err.${r.error}` }); return }
        next = { ...next, username: r.username }
      }
      next = await backend.updateProfile({ display_name, bio: cleanText })
      setDisplay(next.display_name ?? ''); setBio(next.bio); setUsername(next.username ?? '')
      onSaved(next, true)
    } catch {
      setMsg({ kind: 'err', key: 'prof.err.generic' })
    } finally { setBusy(false) }
  }

  const checkKey = check ? (`prof.name.${check}` as Key) : null
  return (
    <motion.form className="panel profile" onSubmit={save} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.15 }}>
      <div className="profile__side">
        <h2 className="h3">{t('prof.title')}</h2>
        <Avatar url={profile.avatar_url} name={display || username || fallbackName} size={132} busy={avatarBusy} />
        <div className="profile__avatarBtns">
          <input ref={file} type="file" accept={AVATAR_TYPES.join(',')} hidden onChange={pickAvatar} />
          <button type="button" className="btn btn--small btn--ghost" disabled={avatarBusy} onClick={() => file.current?.click()}>
            <Icon name="camera" size={18} />{t('prof.avatarPick')}
          </button>
          {profile.avatar_url && (
            <button type="button" className="btn btn--small btn--quiet" disabled={avatarBusy} onClick={dropAvatar}>{t('prof.avatarRemove')}</button>
          )}
        </div>
        <p className="small faint">{t('prof.avatarHint')}</p>
      </div>
      <div className="profile__fields">
        {!profile.username && <p className="chip chip--pink">{t('prof.pickName')}</p>}
        <label className="field">
          <span>{t('prof.display')}</span>
          <input value={display} onChange={(e) => setDisplay(e.target.value)} maxLength={DISPLAY_MAX} placeholder={profile.username ?? fallbackName} autoComplete="nickname" />
          <small className="field__hint">{t('prof.displayHint')}</small>
        </label>
        <label className="field">
          <span>{t('prof.username')}</span>
          <div className="field__at">
            <span aria-hidden="true">@</span>
            <input value={username} onChange={(e) => setUsername(e.target.value)} maxLength={16} spellCheck={false}
              autoComplete="username" aria-describedby="name-check" aria-invalid={check === 'taken' || check === 'invalid'} />
          </div>
          <small id="name-check" className={`field__hint namecheck namecheck--${check ?? 'idle'}`} aria-live="polite">
            {check === 'free' && <Icon name="check" size={14} />}
            {checkKey ? t(checkKey) : t('prof.usernameHint')}
          </small>
        </label>
        <label className="field">
          <span>{t('prof.bio')}</span>
          <textarea value={bio} onChange={(e) => setBio(e.target.value)} maxLength={BIO_MAX} rows={4} placeholder={t('prof.bioPlaceholder')} />
          <small className="field__hint field__count">{[...bio].length}/{BIO_MAX}</small>
        </label>
        {msg && <p className={`msg msg--${msg.kind}`} role="alert">{t(msg.key)}</p>}
        <div className="profile__actions">
          <button className="btn" type="submit" disabled={busy || !dirty || nameBlocked}>{t('prof.save')}</button>
        </div>
      </div>
    </motion.form>
  )
}
