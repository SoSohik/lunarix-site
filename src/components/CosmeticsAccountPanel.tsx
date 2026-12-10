import { Link } from 'react-router-dom'
import { CLIENT_COSMETICS } from '../data/clientCosmetics'
import { useI18n } from '../i18n/context'
import { ACCOUNT_COSMETICS_COPY } from '../i18n/cosmeticsAccount'
import { COSMETICS_COPY } from '../i18n/cosmetics'
import { backend } from '../lib/api'
import { COSMETIC_TYPES } from '../lib/cosmetics'
import type { LoadoutState } from '../lib/useLoadout'

/** What the account wears now, per slot; items are put on from the catalog above. */
export function CosmeticsAccountPanel({ loadout }: { loadout: LoadoutState }) {
  const { lang } = useI18n()
  const c = ACCOUNT_COSMETICS_COPY[lang]
  const { signedIn, ready, data, error, busy, saved } = loadout
  return <section className="cos-account" aria-labelledby="cos-account-title" aria-busy={busy}>
    <h2 id="cos-account-title" className="h2">{c.title}</h2>
    <p className="muted">{c.hint}</p>
    <p className="small muted">{c.sync}</p>
    {!ready ? <p role="status">{c.loading}</p> : !signedIn
      ? <Link className="btn btn--ghost" to="/auth">{c.login}</Link>
      : <div>
        {backend.mock && <p className="small muted">{c.demo}</p>}
        <button type="button" className="btn btn--ghost btn--small" disabled={busy} onClick={loadout.refresh}>{c.refresh}</button>
        {busy && <p role="status">{c.loading}</p>}
        {error && <p className="msg msg--err" role="alert">{c[error]}</p>}
        {saved && <p className="msg msg--ok" role="status">{c.saved}</p>}
        {data && <ul className="cos-account-items">{COSMETIC_TYPES.map(type => {
          const index = loadout.worn(type)
          const item = index === null ? null : CLIENT_COSMETICS.find(x => x.index === index)
          return <li className="cos-account-item" key={type}>
            <div><span className="small muted">{COSMETICS_COPY[lang][type]}</span>
              <h3 className="h3">{index === null ? c.nothing : item ? item.name.replaceAll('_', ' ') : `#${index}`}</h3></div>
            {index !== null && <button type="button" className="btn btn--small btn--ghost" disabled={busy}
              aria-label={`${c.unequip}: ${item?.name ?? `#${index}`}`} onClick={() => loadout.equip(type, null)}>{c.unequip}</button>}
          </li>
        })}</ul>}
      </div>}
  </section>
}
