import { useEffect, useState } from 'react'

const KEY = 'esper-magician:theme'
type Theme = 'light' | 'dark'

function readTheme(): Theme {
  try {
    const kept = localStorage.getItem(KEY)
    if (kept === 'light' || kept === 'dark') return kept
  } catch {
    // Storage off: light, until switched.
  }
  // Paper first, as on ashleychung.xyz: dark only when asked for.
  return 'light'
}

/** Light or dark paper, as on ashleychung.xyz: kept in this browser for next time. */
export default function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(readTheme)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  function flip() {
    const next: Theme = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    try {
      localStorage.setItem(KEY, next)
    } catch {
      // Storage off: lasts until the page reloads.
    }
  }

  return (
    <button type="button" className="theme-toggle" aria-pressed={theme === 'dark'} onClick={flip}>
      <span className="theme-toggle__box" aria-hidden="true" />
      Dark mode
    </button>
  )
}
