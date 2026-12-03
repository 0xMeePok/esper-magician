import type { MouseEvent } from 'react'
import { navigate, PAGES, type PageId } from '../route.ts'

const COPY: Record<PageId, { tagline: string; subtitle: string }> = {
  pictures: {
    tagline: 'See how your own pictures and GIFs will look on your screen.',
    subtitle: 'Upload one, crop it to fit your 1.9-inch color screen, then put it on with one click.',
  },
  screens: {
    tagline: 'Ready-made screens: a clock, or a callout with your name.',
    subtitle: 'Pick one, fill it in, then put it on your 1.9-inch color screen with one click.',
  },
  text: {
    tagline: 'Make a sign: scrolling, neon or LED text, with pictures if you like.',
    subtitle: 'Place it, colour it and set it moving, save it to change later, then send it to your screen.',
  },
  shots: {
    tagline: 'A shot counter: every tip of the glass counts one.',
    subtitle: 'The beer sloshes with each tip and the screen gets groggier as the count climbs. Set or reset the count here.',
  },
  forehead: {
    tagline: 'Forehead: a guessing game on your screen.',
    subtitle: 'Hold it to your forehead while your friends describe the word. Tip it down when you get it, up to pass. Pick decks, or make your own.',
  },
  proximity: {
    tagline: 'See how near your other boards are.',
    subtitle: 'Pair boards once by holding them together. After that each one shows how far the others are, by radio, wherever they go.',
  },
  boards: {
    tagline: 'Run several screens from one.',
    subtitle: 'Keep one board plugged in, add others by holding them next to it, then send to any of them by radio from the other pages.',
  },
}

export default function Header({ page }: { page: PageId }) {
  function go(event: MouseEvent<HTMLAnchorElement>, id: PageId) {
    // Ordinary clicks stay on this page; new-tab clicks work as links.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    navigate(id)
  }

  return (
    <header className="site-header">
      <div className="site-header-inner">
        <div className="site-header-top">
          <h1>ESPER-MAGICIAN</h1>
          <nav className="site-nav" aria-label="Pages">
            {PAGES.map((item) => (
              <a
                key={item.id}
                href={item.path}
                className="site-nav__link"
                aria-current={item.id === page ? 'page' : undefined}
                onClick={(event) => go(event, item.id)}
              >
                {item.label}
              </a>
            ))}
          </nav>
        </div>
        <p className="tagline">{COPY[page].tagline}</p>
        <p className="subtitle">{COPY[page].subtitle}</p>
      </div>
    </header>
  )
}
