import { useCallback, useEffect, useRef, useState } from 'react'

export function useToast(ms = 3200) {
  const [text, setText] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const show = useCallback((s: string) => {
    setText(s)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setText(null), ms)
  }, [ms])
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return { text, show }
}
