import { useMemo, useState, type CSSProperties } from 'react'
import { GUI_MODULES, type GuiCategory, type GuiModule, type GuiSetting } from '../data/clickGui'
import { useI18n } from '../i18n/context'
import type { Lang } from '../i18n/dict'

const CATS: { id: GuiCategory; icon: string; name: Record<Lang, string> }[] = [
  { id: 'COMBAT', icon: 'B', name: { ua: 'Бій', ru: 'Бой', en: 'Combat' } },
  { id: 'MOVEMENT', icon: 'H', name: { ua: 'Рух', ru: 'Движение', en: 'Movement' } },
  { id: 'PLAYER', icon: 'N', name: { ua: 'Гравець', ru: 'Игрок', en: 'Player' } },
  { id: 'OTHER', icon: 'L', name: { ua: 'Інше', ru: 'Другое', en: 'Misc' } },
  { id: 'RENDER', icon: 'Q', name: { ua: 'Рендер', ru: 'Рендер', en: 'Render' } },
]
const SUBTABS: Record<GuiCategory, Record<Lang, string>[]> = {
  COMBAT: [{ ua: 'Усі', ru: 'Все', en: 'All' }, { ua: 'Рейдж', ru: 'Рейдж', en: 'Rage' }, { ua: 'Легіт', ru: 'Легит', en: 'Legit' }, { ua: 'Захист', ru: 'Защита', en: 'Defense' }],
  MOVEMENT: [{ ua: 'Усі', ru: 'Все', en: 'All' }, { ua: 'Швидкість', ru: 'Скорость', en: 'Speed' }, { ua: 'Обходи', ru: 'Обходы', en: 'Bypass' }],
  PLAYER: [{ ua: 'Усі', ru: 'Все', en: 'All' }, { ua: 'Авто', ru: 'Авто', en: 'Auto' }, { ua: 'Утиліти', ru: 'Утилиты', en: 'Utils' }],
  OTHER: [{ ua: 'Усі', ru: 'Все', en: 'All' }, { ua: 'Фарм', ru: 'Фарм', en: 'Farm' }, { ua: 'Утиліти', ru: 'Утилиты', en: 'Utils' }, { ua: 'Клієнт', ru: 'Клиент', en: 'Client' }],
  RENDER: [{ ua: 'Усі', ru: 'Все', en: 'All' }, { ua: 'ESP', ru: 'ESP', en: 'ESP' }, { ua: 'Візуали', ru: 'Визуалы', en: 'Visuals' }, { ua: 'Світ', ru: 'Мир', en: 'World' }],
}
const COPY = {
  ua: { search: 'Пошук', label: 'Інтерактивне прев’ю ClickGUI', results: 'результатів', empty: 'Нічого не знайдено', na: 'н/д', choose: 'Виберіть модуль', themes: 'Теми', profile: 'Профіль', configs: 'Конфіги', friends: 'Друзі', settings: 'Налаштування' },
  ru: { search: 'Поиск', label: 'Интерактивное превью ClickGUI', results: 'результатов', empty: 'Ничего не найдено', na: 'н/д', choose: 'Выберите модуль', themes: 'Темы', profile: 'Профиль', configs: 'Конфиги', friends: 'Друзья', settings: 'Настройки' },
  en: { search: 'Search', label: 'Interactive ClickGUI preview', results: 'results', empty: 'Nothing found', na: 'n/a', choose: 'Choose a module', themes: 'Themes', profile: 'Profile', configs: 'Configs', friends: 'Friends', settings: 'Settings' },
} satisfies Record<Lang, Record<string, string>>

type Values = Record<string, boolean | number | string>
const settingKey = (m: GuiModule, s: GuiSetting) => `${m.name}\u0000${s.n}`
const iconUrl = (name: string) => `${import.meta.env.BASE_URL}gui/icons/${name}.png`
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

export function ClickGuiPreview() {
  const { lang } = useI18n(); const c = COPY[lang]
  const [cat, setCat] = useState<GuiCategory>('RENDER'); const [sub, setSub] = useState(0); const [query, setQuery] = useState('')
  const [enabled, setEnabled] = useState<Set<string>>(() => new Set(['Name Tag', 'Structures', 'Target Esp', 'ClickAction']))
  const [selected, setSelected] = useState<GuiModule | null>(() => GUI_MODULES.find(m => m.name === 'Name Tag') ?? null)
  const [values, setValues] = useState<Values>({}); const accent = '#4d88ff'
  const q = query.trim().toLowerCase()
  const list = useMemo(() => GUI_MODULES.filter(m => (!q ? m.cat === cat : m.name.toLowerCase().includes(q) || m.desc.toLowerCase().includes(q))), [cat, q])
  const style = { '--gui-accent': accent } as CSSProperties
  const toggle = (name: string) => setEnabled(old => { const next = new Set(old); if (next.has(name)) next.delete(name); else next.add(name); return next })
  const change = (m: GuiModule, s: GuiSetting, v: boolean | number | string) => setValues(old => ({ ...old, [settingKey(m, s)]: v }))
  const value = (m: GuiModule, s: GuiSetting) => values[settingKey(m, s)] ?? s.v
  const title = CATS.find(x => x.id === cat)!.name[lang]

  return <div className="gui" style={style} role="group" aria-label={c.label}>
    <aside className="gui__side">
      <div className="gui__brand"><img src={`${import.meta.env.BASE_URL}gui/logo.png`} alt="" /><span>Lunarix</span></div>
      <nav className="gui__cats" aria-label="Categories">{CATS.map(x => <button key={x.id} type="button" className="gui__cat" aria-pressed={cat === x.id} onClick={() => { setCat(x.id); setSub(0); setSelected(null); setQuery('') }}><img src={iconUrl(x.icon)} alt="" /> <span>{x.name[lang]}</span><small>{GUI_MODULES.filter(m => m.cat === x.id).length}</small></button>)}</nav>
      <div className="gui__sideRule" />
      <div className="gui__extra" aria-label="Other menu items">{[['E', c.themes], ['P', 'Events'], ['L', 'Macros'], ['F', c.configs], ['D', c.friends], ['G', c.settings]].map(([i, label]) => <div className="gui__extraItem" key={label}><img src={iconUrl(i)} alt="" /><span>{label}</span></div>)}</div>
      <div className="gui__user"><span className="gui__avatar">L</span><span><strong>lunarix</strong><small>client beta</small></span></div>
    </aside>
    <main className="gui__main">
      <header className="gui__header"><div className="gui__headerTop"><div className="gui__crumb"><img src={iconUrl(CATS.find(x => x.id === cat)!.icon)} alt="" /><strong>{title}</strong></div><label className="gui__search"><img src={iconUrl('search-A')} alt="" /><input type="search" placeholder={c.search} aria-label={c.search} value={query} onChange={e => setQuery(e.target.value)} /></label><span className="gui__result">{list.length} {c.results}</span></div>{!q && <div className="gui__subtabs">{SUBTABS[cat].map((x, i) => <button key={i} type="button" aria-pressed={sub === i} onClick={() => setSub(i)}>{x[lang]}</button>)}</div>}</header>
      <div className="gui__workspace">
        <section className="gui__modulePane"><div className="gui__mods">{list.length ? list.map(m => <ModuleCard key={m.name} module={m} active={enabled.has(m.name)} selected={selected?.name === m.name} onSelect={() => setSelected(m)} onToggle={() => toggle(m.name)} />) : <p className="gui__empty">{c.empty}</p>}</div></section>
        <aside className="gui__settingsPane"><div className="gui__settingsTitle">{selected ? selected.name : c.choose}<span>⌄</span></div>{selected ? <div className="gui__settingsList">{selected.s.length ? selected.s.map(s => <Setting key={s.n} s={s} value={value(selected, s)} onChange={v => change(selected, s, v)} />) : <p className="gui__none">{c.na}</p>}</div> : <div className="gui__settingsBlank"><span>◈</span><p>{c.choose}</p></div>}</aside>
      </div>
    </main>
  </div>
}

function ModuleCard({ module, active, selected, onSelect, onToggle }: { module: GuiModule; active: boolean; selected: boolean; onSelect(): void; onToggle(): void }) {
  return <article className={`gui__mod${active ? ' gui__mod--on' : ''}${selected ? ' gui__mod--selected' : ''}`}><button className="gui__modButton" type="button" onClick={onSelect}><strong>{module.name}</strong><span>{module.desc || ' '}</span></button><span className="gui__bind">n/a</span><Switch on={active} onChange={onToggle} label={module.name} /></article>
}
function Switch({ on, onChange, label }: { on: boolean; onChange(): void; label: string }) { return <button type="button" role="switch" aria-checked={on} aria-label={label} className="gui__switch" onClick={onChange}><span /></button> }
function Setting({ s, value, onChange }: { s: GuiSetting; value: boolean | number | string; onChange(v: boolean | number | string): void }) {
  if (s.k === 'b') return <div className="gui__settingRow"><span>{s.n}</span><Switch on={value === true} onChange={() => onChange(value !== true)} label={s.n} /></div>
  if (s.k === 's') { const n = Number(value); const pct = ((n - s.min) / (s.max - s.min)) * 100; return <label className="gui__settingSlider"><span>{s.n}<output>{Number.isInteger(s.step) ? n.toFixed(1) : n.toFixed(2)}</output></span><input type="range" min={s.min} max={s.max} step={s.step || 'any'} value={n} style={{ '--fill': `${clamp(pct, 0, 100)}%` } as CSSProperties} onChange={e => onChange(Number(e.target.value))} /></label> }
  return <div className="gui__settingMode"><span>{s.n}<b>{String(value)}</b></span><div>{s.o.map(o => <button key={o} type="button" aria-pressed={value === o} onClick={() => onChange(o)}>{o}</button>)}</div></div>
}
