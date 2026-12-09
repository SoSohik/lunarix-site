import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { isLang, translate, type Lang } from './dict'
import { I18nContext } from './context'

const STORAGE = 'lunarix.lang'
const HTML_LANG: Record<Lang, string> = { ua: 'uk', en: 'en', ru: 'ru' }

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE) : null
    return isLang(saved) ? saved : 'ua'
  })
  useEffect(() => { document.documentElement.lang = HTML_LANG[lang] }, [lang])
  const setLang = useCallback((l: Lang) => { localStorage.setItem(STORAGE, l); setLangState(l) }, [])
  const value = useMemo(() => ({ lang, setLang, t: (k: Parameters<typeof translate>[1], v?: Record<string, string | number>) => translate(lang, k, v) }), [lang, setLang])
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}
