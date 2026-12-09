import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { useI18n } from '../i18n/context'
import { Icon } from './Icon'

const spring = { type: 'spring', stiffness: 380, damping: 34 } as const

/** Right-side drawer ("шухлядка"): scrim, focus trap, Esc / scrim / item click closes. */
export function Drawer({ open, onClose, children, returnFocus }: {
  open: boolean; onClose: () => void; children: ReactNode; returnFocus?: RefObject<HTMLElement | null>
}) {
  const { t } = useI18n()
  const panel = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const back = returnFocus?.current
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const first = panel.current?.querySelector<HTMLElement>('a, button')
    first?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return }
      if (e.key !== 'Tab' || !panel.current) return
      const items = [...panel.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')]
      if (!items.length) return
      const [a, z] = [items[0], items[items.length - 1]]
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus() }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
      back?.focus()
    }
  }, [open, onClose, returnFocus])

  return (
    <AnimatePresence>
      {open && (
        <div className="drawer-root">
          <motion.div className="drawer__scrim" onClick={onClose}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} />
          <motion.div ref={panel} className="drawer" role="dialog" aria-modal="true" aria-label={t('nav.menu')}
            initial={{ x: '105%' }} animate={{ x: 0 }} exit={{ x: '105%' }} transition={spring}>
            <div className="drawer__top">
              <span className="drawer__title">{t('nav.menu')}</span>
              <button type="button" className="iconbtn" onClick={onClose} aria-label={t('nav.close')}>
                <Icon name="close" />
              </button>
            </div>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

