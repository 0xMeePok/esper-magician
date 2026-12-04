import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { turnedSize, useExampleTurn } from '../../exampleTurn.ts'
import { BUILT_IN_PROMPTS } from '../../bottle/decks.ts'
import { bottleChoose, bottleImage, bottlePhase, bottleSpin, bottleTick, newBottle, packBottle, parseBottle, BOTTLE_H, BOTTLE_NO_READING, BOTTLE_W } from '../../bottle/bottleCore.ts'
import { BUILT_IN_DECKS } from '../../guess/decks.ts'
import { guessImage, guessTick, newGuess, packGuess, parseGuess, GUESS_H, GUESS_W } from '../../guess/guessCore.ts'
import { nearImageData, nearZoneFor, NEAR_H, NEAR_W, type NearView, type Zone } from '../../near/nearCore.ts'
import { castFrame, CAST_H, CAST_W } from '../../link/castArt.ts'
import { nearArtFrame, NEAR_ART_H, NEAR_ART_W } from '../../near/nearArt.ts'
import { navigate, pathFor, type PageId } from '../../route.ts'
import { SCREEN } from '../../screens.ts'
import { readCount, readLook } from '../../shots/saved.ts'
import { advanceShots, newShots, shotsHeight, shotsImage, shotsWidth, tiltShots } from '../../shots/shotsCore.ts'
import { designSize, newDesign, type Design } from '../../text/design.ts'
import { listDesigns } from '../../text/designsDb.ts'
import { readDraft } from '../../text/draft.ts'
import { loadFont } from '../../text/fonts.ts'
import { buildScene } from '../../text/render.ts'
import { listUploads } from '../../uploadsDb.ts'
import CalloutPreview from '../CalloutPreview.tsx'
import ClockPreview from '../ClockPreview.tsx'
import Footer from '../Footer.tsx'
import Header from '../Header.tsx'
import DesignPreview from '../text/DesignPreview.tsx'
import './home-page.css'

type Size = { width: number; height: number }
const TALL: Size = { width: SCREEN.width, height: SCREEN.height }

type SlideId = 'clock' | 'pictures' | 'text' | 'callout' | 'shots' | 'forehead' | 'bottle' | 'proximity'
type Slide = { id: SlideId; name: string; showing: string; page: PageId; ms: number }

/** Everything the screen can do, one after another. Each draws the way the screen does. */
const SLIDES: readonly Slide[] = [
  { id: 'clock', name: 'Digital clock', showing: 'the time, ticking', page: 'screens', ms: 5000 },
  { id: 'pictures', name: 'Your picture', showing: 'a picture or GIF of your own', page: 'pictures', ms: 5000 },
  { id: 'text', name: 'Sign', showing: 'a sign that scrolls', page: 'text', ms: 6000 },
  { id: 'callout', name: 'Callout', showing: 'your name and a QR code', page: 'screens', ms: 5000 },
  { id: 'shots', name: 'Shot counter', showing: 'shots, sloshing with each tip', page: 'shots', ms: 6000 },
  { id: 'forehead', name: 'Forehead', showing: 'a word for your friends to describe', page: 'forehead', ms: 9000 },
  { id: 'bottle', name: 'Spin the Bottle', showing: 'a bottle to spin, then truth or dare', page: 'bottle', ms: 10000 },
  { id: 'proximity', name: 'Proximity', showing: 'how near your friends are', page: 'proximity', ms: 6000 },
]

const CARDS: readonly { page: PageId; tag: 'Show' | 'Play' | 'Link'; title: string; body: string; shows: SlideId | 'boards' | 'nearby' }[] = [
  { page: 'pictures', shows: 'pictures', tag: 'Show', title: 'Pictures', body: 'Your own picture or GIF, cropped to fit.' },
  { page: 'screens', shows: 'clock', tag: 'Show', title: 'Screens', body: 'A clock, or a callout with your name and a QR code.' },
  { page: 'text', shows: 'text', tag: 'Show', title: 'Text', body: 'A sign: scrolling, neon or LED letters.' },
  { page: 'shots', shows: 'shots', tag: 'Play', title: 'Shots', body: 'A shot counter: every tip of the glass counts one.' },
  { page: 'forehead', shows: 'forehead', tag: 'Play', title: 'Forehead', body: 'A guessing game: tip down if you got it, up to pass.' },
  { page: 'bottle', shows: 'bottle', tag: 'Play', title: 'Spin the Bottle', body: 'Twist it to spin, then truth or dare, family or 18+.' },
  { page: 'boards', shows: 'boards', tag: 'Link', title: 'Boards', body: 'Run several screens from one, by radio.' },
  { page: 'proximity', shows: 'nearby', tag: 'Link', title: 'Proximity', body: 'How near other linked Kybernetics are.' },
]

function go(event: MouseEvent<HTMLAnchorElement>, id: PageId) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  navigate(id)
}

function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** A canvas the size of the screen's pixels, redrawn each frame by `draw`. */
function useScreenCanvas(draw: (ctx: CanvasRenderingContext2D, t: number, image: { current?: ImageData }) => void, every = 33) {
  const ref = useRef<HTMLCanvasElement>(null)
  const latest = useRef(draw)
  const image = useRef<ImageData | undefined>(undefined)
  useEffect(() => {
    latest.current = draw
  })
  useEffect(() => {
    const ctx = ref.current?.getContext('2d')
    if (!ctx || typeof ImageData === 'undefined' || typeof requestAnimationFrame !== 'function') return
    let last = -Infinity
    let start: number | null = null
    let frame = requestAnimationFrame(function step(now) {
      frame = requestAnimationFrame(step)
      start ??= now
      if (now - last < every) return
      last = now
      latest.current(ctx, now - start, image)
    })
    return () => cancelAnimationFrame(frame)
  }, [every])
  return ref
}

function ShotsScreen() {
  // The count and drink you set on the Shots page; the preview tips the glass every few seconds.
  const [shots] = useState(() => {
    const look = readLook()
    return newShots(readCount(), (Math.random() * 0xffffffff) >>> 0, look.drink, look.turn)
  })
  const size = { width: shotsWidth(shots), height: shotsHeight(shots) }
  const ref = useScreenCanvas((ctx, t, image) => {
    const phase = t % 3000
    tiltShots(shots, phase > 1400 && phase < 2000)
    advanceShots(shots, t)
    image.current = shotsImage(shots, image.current)
    ctx.putImageData(image.current, 0, 0)
  })
  return <canvas ref={ref} width={size.width} height={size.height} role="img" aria-label="The shot counter, tipping" />
}

function ForeheadScreen() {
  const deck = useMemo(() => parseGuess(packGuess({ turn: 1, seconds: 60, decks: [...BUILT_IN_DECKS] })), [])
  const game = useRef<{ g: ReturnType<typeof newGuess>; from: number } | null>(null)
  const ref = useScreenCanvas((ctx, t, image) => {
    if (!deck) return
    // A round as it goes on a forehead: held steady to start, a countdown, then a word got.
    if (!game.current || t - game.current.from > 9000) game.current = { g: newGuess(deck, (Math.random() * 0xffffffff) >>> 0), from: t }
    const { g, from } = game.current
    const at = t - from
    guessTick(g, at, at >= 6800 && at < 7400 ? -60 : 0, at >= 400 && at < 700 ? 45 : 0)
    image.current = guessImage(g, at, image.current)
    ctx.putImageData(image.current, 0, 0)
  }, 40)
  return <canvas ref={ref} width={GUESS_W} height={GUESS_H} role="img" aria-label="Forehead: a word to guess" />
}

function BottleScreen() {
  const deck = useMemo(() => {
    const family = BUILT_IN_PROMPTS.filter((list) => list.rating === 'family')
    const of = (kind: string) => family.filter((list) => list.kind === kind).flatMap((list) => list.prompts)
    return parseBottle(packBottle(of('truth'), of('dare'), 6, ['Sam', 'Alex', 'Jo', 'Max', 'Lee', 'Kim']))
  }, [])
  const game = useRef<{ b: ReturnType<typeof newBottle>; from: number; dare: boolean } | null>(null)
  const ref = useScreenCanvas((ctx, t, image) => {
    if (!deck) return
    // A spin, a stop, and a truth or dare picked on the website.
    if (!game.current || t - game.current.from > 10000) {
      const seed = (Math.random() * 0xffffffff) >>> 0
      game.current = { b: newBottle(deck, seed), from: t, dare: seed % 2 === 1 }
    }
    const { b, from, dare } = game.current
    const at = t - from
    if (at >= 200 && b.spins === 0) bottleSpin(b, 200, 40, 1)
    bottleTick(b, at, BOTTLE_NO_READING)
    if (at >= 7600 && bottlePhase(b) === 'choose') bottleChoose(b, 7600, dare)
    image.current = bottleImage(b, at, image.current)
    ctx.putImageData(image.current, 0, 0)
  }, 40)
  return <canvas ref={ref} width={BOTTLE_W} height={BOTTLE_H} role="img" aria-label="Spin the Bottle, spinning" />
}

function ProximityScreen() {
  const zone = useRef<Zone>('room')
  const ref = useScreenCanvas((ctx, t, image) => {
    // Sam walks over from across the room, then back.
    const k = (t % 8000) / 8000
    const cm = Math.round(700 - 600 * Math.sin(Math.PI * k))
    zone.current = nearZoneFor(cm, zone.current)
    const view: NearView = {
      own: 'Your board',
      pairing: false,
      items: [
        { name: 'Bar left', zone: 'here', cm: 25 },
        { name: 'Sam', zone: zone.current, cm },
        { name: 'Door', zone: 'close', cm: 160 },
        { name: 'Patio', zone: 'far20', cm: 2500 },
        { name: 'Kitchen', zone: 'away', cm: 0 },
      ],
    }
    image.current = nearImageData(view, image.current)
    ctx.putImageData(image.current, 0, 0)
  }, 200)
  return <canvas ref={ref} width={NEAR_W} height={NEAR_H} role="img" aria-label="Proximity: how near your boards are" />
}

/** Your newest upload, or a place for one. */
function PictureScreen({ size }: { size: Size }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let made: string | null = null
    let live = true
    listUploads()
      .then((uploads) => {
        if (!live || !uploads[0]) return
        made = URL.createObjectURL(uploads[0].blob)
        setUrl(made)
      })
      .catch(() => {})
    return () => {
      live = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [])
  if (url) return <img src={url} alt="Your newest upload" width={size.width} height={size.height} />
  return (
    <span className="home-screen__empty">
      <span>Your picture</span>
      <span>or GIF here</span>
    </span>
  )
}

/** Your newest saved sign (or the one you're making), else the first sign the Text page offers. */
function SignScreen({ onSize }: { onSize: (size: Size) => void }) {
  const [design, setDesign] = useState<Design>(() => usable(readDraft()?.design) ?? newDesign(TALL))
  const [fonts, setFonts] = useState(0)
  useEffect(() => {
    let live = true
    if (!usable(readDraft()?.design)) {
      listDesigns()
        .then((saved) => {
          const mine = saved.find((item) => usable(item))
          if (live && mine) setDesign(mine)
        })
        .catch(() => {})
    }
    return () => {
      live = false
    }
  }, [])
  useEffect(() => {
    onSize(designSize(design.orientation, TALL))
  }, [design.orientation, onSize])
  useEffect(() => {
    const ids = [...new Set(design.layers.flatMap((layer) => (layer.kind === 'text' ? [layer.font] : [])))]
    void Promise.all(ids.map(loadFont)).then(() => setFonts((n) => n + 1))
  }, [design])
  // fonts: letters drawn before a font arrived are drawn again with it.
  const built = useMemo(() => {
    try {
      return fonts >= 0 ? buildScene(design, new Map(), TALL) : null
    } catch {
      // No 2D canvas here: the sign's frame stays dark.
      return null
    }
  }, [design, fonts])
  return (
    <DesignPreview design={design} built={built} scale={1} selectedId={null} onSelect={() => {}} onMove={() => {}} label={`Sign: ${design.name}`} />
  )
}

/** Signs with pictures need their pictures loaded: those wait for the Text page. */
function usable(design: Design | undefined): Design | null {
  return design && design.layers.length > 0 && design.layers.every((layer) => layer.kind === 'text') ? design : null
}

function sizeOf(id: SlideId, turn: number, sign: Size): Size {
  if (id === 'text') return sign
  if (id === 'clock' || id === 'callout') return turnedSize(TALL, turn)
  if (id === 'forehead') return { width: GUESS_W, height: GUESS_H }
  if (id === 'shots') return turnedSize(TALL, readLook().turn)
  return TALL
}

function SlideScreen({ id, size, onSignSize }: { id: SlideId; size: Size; onSignSize: (size: Size) => void }) {
  if (id === 'clock') return <ClockPreview width={size.width} height={size.height} />
  if (id === 'callout') return <CalloutPreview width={size.width} height={size.height} />
  if (id === 'pictures') return <PictureScreen size={size} />
  if (id === 'text') return <SignScreen onSize={onSignSize} />
  if (id === 'shots') return <ShotsScreen />
  if (id === 'forehead') return <ForeheadScreen />
  if (id === 'bottle') return <BottleScreen />
  return <ProximityScreen />
}

const THUMB_H = 116

/** True once the element is on screen (or near it), false when it scrolls away: only shown cards play. */
function useOnScreen<T extends Element>() {
  const ref = useRef<T>(null)
  // With no way to tell, always on.
  const [seen, setSeen] = useState(() => typeof IntersectionObserver !== 'function')
  useEffect(() => {
    const element = ref.current
    if (!element || typeof IntersectionObserver !== 'function') return
    const watch = new IntersectionObserver(([entry]) => setSeen(Boolean(entry?.isIntersecting)), { rootMargin: '120px' })
    watch.observe(element)
    return () => watch.disconnect()
  }, [])
  return [ref, seen] as const
}

/** A screen drawn at its own pixels, shrunk to the card's height. */
function SmallScreen({ id, size, onSignSize }: { id: SlideId; size: Size; onSignSize: (size: Size) => void }) {
  const k = THUMB_H / size.height
  return (
    <span className="home-thumb__screen" style={{ width: Math.round(size.width * k), height: Math.round(size.height * k) }}>
      <span className="home-thumb__pixels" style={{ width: size.width, height: size.height, transform: `scale(${k})` }}>
        <SlideScreen id={id} size={size} onSignSize={onSignSize} />
      </span>
    </span>
  )
}

/** A wide pixel-art scene, drawn a frame at a time, as wide as the card. */
function PixelScene({ width, height, frame, label }: { width: number; height: number; frame: (tMs: number, out: Uint8ClampedArray<ArrayBuffer>) => unknown; label: string }) {
  const ref = useScreenCanvas((ctx, t, image) => {
    image.current ??= new ImageData(width, height)
    frame(t, image.current.data)
    ctx.putImageData(image.current, 0, 0)
  }, 50)
  return <canvas ref={ref} className="home-thumb__scene" width={width} height={height} role="img" aria-label={label} />
}

/** What the card's page puts on the screen, playing while the card is in view. */
function CardPreview({ shows, turn }: { shows: SlideId | 'boards' | 'nearby'; turn: number }) {
  const [ref, seen] = useOnScreen<HTMLSpanElement>()
  const [sign, setSign] = useState<Size>(() => designSize((usable(readDraft()?.design) ?? newDesign(TALL)).orientation, TALL))
  const onSignSize = useCallback((next: Size) => setSign((now) => (now.width === next.width && now.height === next.height ? now : next)), [])
  return (
    <span ref={ref} className="home-thumb" aria-hidden="true">
      {!seen ? null : shows === 'boards' ? (
        <PixelScene width={CAST_W} height={CAST_H} frame={castFrame} label="One board sending a picture to the others by radio" />
      ) : shows === 'nearby' ? (
        <PixelScene width={NEAR_ART_W} height={NEAR_ART_H} frame={nearArtFrame} label="Linked boards drifting nearer and further" />
      ) : (
        <SmallScreen key={`${shows}:${turn}`} id={shows} size={sizeOf(shows, turn, sign)} onSignSize={onSignSize} />
      )}
    </span>
  )
}

export default function HomePage() {
  const [at, setAt] = useState(0)
  const [playing, setPlaying] = useState(() => !reducedMotion())
  const turn = useExampleTurn()
  const slide = SLIDES[at]!
  const [sign, setSign] = useState<Size>(() => designSize((usable(readDraft()?.design) ?? newDesign(TALL)).orientation, TALL))
  const onSignSize = useCallback((next: Size) => setSign((now) => (now.width === next.width && now.height === next.height ? now : next)), [])
  const size = sizeOf(slide.id, turn, sign)
  const wide = size.width > size.height

  useEffect(() => {
    if (!playing) return
    const id = window.setTimeout(() => setAt((i) => (i + 1) % SLIDES.length), slide.ms)
    return () => window.clearTimeout(id)
  }, [playing, at, slide.ms])

  return (
    <div className="page home-page">
      <Header page="home" />
      <main className="home-main">
        <section className="home-hero" aria-labelledby="home-heading">
          <div className="home-hero__lead">
            <span className="home-hello">hello!</span>
            <h1 id="home-heading">make this keychain an accessory that</h1>
          </div>

          <div className="home-stage">
            <div className="home-frame">
              <a
                className="home-screen"
                data-wide={wide || undefined}
                href={pathFor(slide.page)}
                onClick={(event) => go(event, slide.page)}
                aria-label={`${slide.name}: open its page`}
                style={{ width: size.width, height: size.height }}
              >
                <SlideScreen key={`${slide.id}:${turn}`} id={slide.id} size={size} onSignSize={onSignSize} />
              </a>
            </div>
            <div className="home-caption">
              <span>{slide.name}</span>
              <span>
                {wide ? 'on its side · ' : ''}
                {size.width} × {size.height}
              </span>
            </div>
            <div className="home-controls">
              <button type="button" className="home-chip home-chip--pause" aria-pressed={!playing} onClick={() => setPlaying((p) => !p)}>
                {playing ? 'pause' : 'play'}
              </button>
              <div className="home-chips" role="group" aria-label="What the screen can show">
                {SLIDES.map((item, i) => (
                  <button key={item.id} type="button" className="home-chip" aria-pressed={i === at} onClick={() => setAt(i)}>
                    {item.id}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="home-hero__tail">
            <p className="home-benefits">benefits, aids and adds fun :3</p>
            <p className="home-now" aria-live="polite">
              now showing: {slide.showing}
            </p>
          </div>
        </section>

        <section className="home-section" aria-labelledby="home-what">
          <div className="home-section__head">
            <h2 id="home-what">What goes on it</h2>
            <span className="home-section__meta">{CARDS.length} things · show / play / link</span>
          </div>
          <ul className="home-cards">
            {CARDS.map((card) => (
              <li key={card.page}>
                <a className="home-card" data-tag={card.tag} href={pathFor(card.page)} onClick={(event) => go(event, card.page)}>
                  <CardPreview shows={card.shows} turn={turn} />
                  <span className="home-card__tag">{card.tag}</span>
                  <span className="home-card__title">{card.title}</span>
                  <span className="home-card__body">{card.body}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <Footer />
    </div>
  )
}
