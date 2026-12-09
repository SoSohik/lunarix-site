import { LogoMark } from './Logo'

// Product vocabulary, same in every language.
const WORDS = ['ClickGUI', 'HUD Editor', 'Minimap', 'GPS', 'Cloud configs', 'Macros', 'Friends', 'Cosmetics', 'Emotes', 'Shaders', 'Themes', 'Music']

/** Tilted lime band with the module names scrolling past (static under reduced motion). */
export function Marquee() {
  const row = WORDS.flatMap((w) => [w, '★'])
  return (
    <div className="marquee" aria-hidden="true">
      <div className="marquee__track">
        {[0, 1].map((k) => (
          <span className="marquee__row" key={k}>
            {row.map((w, i) => w === '★' ? <LogoMark key={i} size={28} className="marquee__star" /> : <span key={i}>{w}</span>)}
          </span>
        ))}
      </div>
    </div>
  )
}
