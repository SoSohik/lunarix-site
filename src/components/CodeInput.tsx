/** One field for a 6-digit code (paste-friendly, OS one-time-code autofill). */
export function CodeInput({ value, onChange, label, autoFocus }: { value: string; onChange: (v: string) => void; label: string; autoFocus?: boolean }) {
  return (
    <input className="code" value={value} aria-label={label} inputMode="numeric" autoComplete="one-time-code"
      pattern="[0-9]{6}" maxLength={6} placeholder="••••••" autoFocus={autoFocus} spellCheck={false}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))} />
  )
}
