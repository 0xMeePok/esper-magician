import { DIGIT_FONT, LETTER_FONT } from '../clock/clockCore.ts'

/**
 * Forehead, the guessing game, exactly as the screen plays and draws it: a copy of
 * firmware/main/guess_core.c (whole-number maths, the same steps in the same order), so the preview
 * is the screen pixel for pixel. guessCore.test.ts runs the C and checks. Change both together.
 */

export const GUESS_W = 320
export const GUESS_H = 170
export const GUESS_MAX_DECKS = 12
export const GUESS_MAX_WORDS = 250
export const GUESS_MAX_TOTAL = 1500
export const GUESS_MAX_NAME = 24
export const GUESS_MAX_WORD = 32
export const GUESS_MAX_BYTES = 16384
export const GUESS_MIN_SECONDS = 20
export const GUESS_MAX_SECONDS = 180
export const GUESS_MAX_KEPT = 60
export const GUESS_NO_FACING = 1000
export const GUESS_MARKS = `!'&?,.:-+/()"`

const START_MS = 2000
const COUNT_MS = 3000
const GESTURE_MS = 120
const FLASH_MS = 700
const TIME_MS = 1500
const PAGE_MS = 3000
const IDLE_MS = 60000
export const GUESS_TIP_DEG = 45
export const GUESS_TILT_DEG = 35
const LEVEL_DEG = 20

const rgb = (r: number, g: number, b: number) => ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3)
const BG_DECKS = rgb(48, 26, 96)
const BG_COUNT = rgb(24, 64, 150)
const BG_PLAY = rgb(14, 18, 38)
const BG_GOT = rgb(36, 150, 72)
const BG_PASS = rgb(226, 120, 32)
const BG_TIME = rgb(176, 36, 52)
const WHITE = rgb(255, 255, 255)
const DIM = rgb(170, 170, 200)
const GOLD = rgb(255, 210, 63)
const MINT = rgb(130, 232, 160)
const BAR = rgb(60, 200, 100)
const BAR_LOW = rgb(240, 140, 40)
const BAR_ROWS = 6

const MARKS = [
  [0x04, 0x04, 0x04, 0x04, 0x04, 0x00, 0x04], [0x04, 0x04, 0x08, 0x00, 0x00, 0x00, 0x00],
  [0x0c, 0x12, 0x14, 0x08, 0x15, 0x12, 0x0d], [0x0e, 0x11, 0x01, 0x02, 0x04, 0x00, 0x04],
  [0x00, 0x00, 0x00, 0x00, 0x0c, 0x04, 0x08], [0x00, 0x00, 0x00, 0x00, 0x00, 0x0c, 0x0c],
  [0x00, 0x0c, 0x0c, 0x00, 0x0c, 0x0c, 0x00], [0x00, 0x00, 0x00, 0x1f, 0x00, 0x00, 0x00],
  [0x00, 0x04, 0x04, 0x1f, 0x04, 0x04, 0x00], [0x00, 0x01, 0x02, 0x04, 0x08, 0x10, 0x00],
  [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02], [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08],
  [0x0a, 0x0a, 0x00, 0x00, 0x00, 0x00, 0x00],
] as const

export function glyph(c: number): readonly number[] | null {
  if (c >= 48 && c <= 57) return DIGIT_FONT[c - 48]!
  if (c >= 65 && c <= 90) return LETTER_FONT[c - 65]!
  const mark = c ? GUESS_MARKS.indexOf(String.fromCharCode(c)) : -1
  return mark >= 0 ? MARKS[mark]! : null
}

// ---- Words the screen can draw ----

/**
 * A name or word as the screen's font can draw it: capitals, accents dropped (é is E), curly quotes made
 * straight, anything else left out, spaces closed up, and no longer than `max`.
 */
export function screenText(text: string, max: number): string {
  const plain = text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[‘’`´]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .toUpperCase()
  let out = ''
  for (const ch of plain) {
    if (/[A-Z0-9 ]/.test(ch) || GUESS_MARKS.includes(ch)) out += ch
    else if (/\s/.test(ch)) out += ' '
  }
  return out.replace(/ +/g, ' ').trim().slice(0, max).trim()
}

// ---- The payload ----

export type GuessDeck = { name: string; words: string[] }
/** How it's held: 1 sideways with the screen's pins on the right, 3 with them on the left. */
export type GuessTurn = 1 | 3
export type GuessSet = { turn: GuessTurn; seconds: number; decks: GuessDeck[] }

const ascii = (text: string) => Array.from(text, (ch) => ch.charCodeAt(0) & 0xff)

/** The decks as the screen reads them, each name and word made drawable, empty ones left out. */
export function packGuess(set: GuessSet): Uint8Array {
  const bytes: number[] = [0x47, 0x55, 0x45, 0x53, 1, 0, set.turn === 3 ? 3 : 1]
  bytes.push(Math.min(Math.max(Math.round(set.seconds), GUESS_MIN_SECONDS), GUESS_MAX_SECONDS))
  const decks = set.decks
    .map((deck) => ({
      name: screenText(deck.name, GUESS_MAX_NAME),
      words: deck.words.map((word) => screenText(word, GUESS_MAX_WORD)).filter(Boolean).slice(0, GUESS_MAX_WORDS),
    }))
    .filter((deck) => deck.name && deck.words.length)
    .slice(0, GUESS_MAX_DECKS)
  bytes.push(decks.length)
  let total = 0
  for (const deck of decks) {
    const words = deck.words.slice(0, GUESS_MAX_TOTAL - total)
    if (!words.length) break
    total += words.length
    bytes.push(deck.name.length, ...ascii(deck.name), words.length)
    for (const word of words) bytes.push(word.length, ...ascii(word))
  }
  return new Uint8Array(bytes)
}

export type GuessDeckIndex = {
  data: Uint8Array
  turn: GuessTurn
  seconds: number
  decks: number
  nameAt: number[]
  nameLen: number[]
  first: number[]
  count: number[]
  wordAt: number[]
}

/** The payload read as the screen reads it, or null if it isn't one. */
export function parseGuess(p: Uint8Array): GuessDeckIndex | null {
  const len = p.length
  if (len < 9 || len > GUESS_MAX_BYTES || String.fromCharCode(...p.subarray(0, 4)) !== 'GUES' || (p[4]! | (p[5]! << 8)) !== 1) return null
  const decks = p[8]!
  if (decks < 1 || decks > GUESS_MAX_DECKS) return null
  const d: GuessDeckIndex = { data: p, turn: p[6] === 3 ? 3 : 1, seconds: 0, decks, nameAt: [], nameLen: [], first: [], count: [], wordAt: [] }
  let at = 9
  for (let k = 0; k < decks; k++) {
    const n = at < len ? p[at]! : 0
    if (n < 1 || n > GUESS_MAX_NAME || at + 1 + n >= len) return null
    d.nameAt.push(at + 1)
    d.nameLen.push(n)
    at += 1 + n
    const words = p[at++]!
    if (words < 1 || words > GUESS_MAX_WORDS || d.wordAt.length + words > GUESS_MAX_TOTAL) return null
    d.first.push(d.wordAt.length)
    d.count.push(words)
    for (let w = 0; w < words; w++) {
      const m = at < len ? p[at]! : 0
      if (m < 1 || m > GUESS_MAX_WORD || at + 1 + m > len) return null
      d.wordAt.push(at)
      at += 1 + m
    }
  }
  d.seconds = Math.min(Math.max(p[7]!, GUESS_MIN_SECONDS), GUESS_MAX_SECONDS)
  return d
}

/** A deck's name as the screen shows it. */
export function deckName(d: GuessDeckIndex, k: number): string {
  return String.fromCharCode(...d.data.subarray(d.nameAt[k]!, d.nameAt[k]! + d.nameLen[k]!))
}

/** A word of a deck as the screen shows it. */
export function deckWord(d: GuessDeckIndex, deck: number, word: number): string {
  const at = d.wordAt[d.first[deck]! + word]!
  return String.fromCharCode(...d.data.subarray(at + 1, at + 1 + d.data[at]!))
}

// ---- The game ----

export const PHASES = ['menu', 'countdown', 'play', 'got', 'passed', 'time', 'score'] as const
export type GuessPhase = (typeof PHASES)[number]
const MENU = 0, COUNTDOWN = 1, PLAY = 2, GOT = 3, PASSED = 4, TIME = 5, SCORE = 6

export type Guess = {
  deck: GuessDeckIndex
  pick: number
  phase: number
  since: number
  ends: number
  order: Uint8Array
  dealt: number
  word: number
  got: Uint8Array
  passed: Uint8Array
  gotN: number
  passedN: number
  held: number
  heldSince: number
  ready: boolean
  gyro: boolean
  rng: number
}

export const guessPhase = (g: Guess): GuessPhase => PHASES[g.phase]!

function rnd(g: Guess, n: number): number {
  let x = g.rng
  x ^= x << 13
  x >>>= 0
  x ^= x >>> 17
  x ^= x << 5
  x >>>= 0
  g.rng = x
  return x % n
}

export function newGuess(deck: GuessDeckIndex, seed: number): Guess {
  return {
    deck,
    pick: 0,
    phase: MENU,
    since: 0,
    ends: 0,
    order: new Uint8Array(GUESS_MAX_WORDS),
    dealt: 0,
    word: 0,
    got: new Uint8Array(GUESS_MAX_KEPT),
    passed: new Uint8Array(GUESS_MAX_KEPT),
    gotN: 0,
    passedN: 0,
    held: 0,
    heldSince: 0,
    ready: false,
    gyro: false,
    rng: seed >>> 0 || 0x9e3779b9,
  }
}

function shuffle(g: Guess) {
  const n = g.deck.count[g.pick]!
  for (let i = 0; i < n; i++) g.order[i] = i
  for (let i = n - 1; i > 0; i--) {
    const j = rnd(g, i + 1)
    const t = g.order[i]!
    g.order[i] = g.order[j]!
    g.order[j] = t
  }
  g.dealt = 0
}

function deal(g: Guess) {
  if (g.dealt >= g.deck.count[g.pick]!) shuffle(g)
  g.word = g.order[g.dealt++]!
}

function startRound(g: Guess, now: number) {
  shuffle(g)
  g.gotN = 0
  g.passedN = 0
  deal(g)
  g.phase = PLAY
  g.since = now
  g.ends = now + g.deck.seconds * 1000
}

function answer(g: Guess, now: number, got: boolean) {
  if (got) {
    if (g.gotN < GUESS_MAX_KEPT) g.got[g.gotN] = g.word
    g.gotN++
  } else {
    if (g.passedN < GUESS_MAX_KEPT) g.passed[g.passedN] = g.word
    g.passedN++
  }
  g.phase = got ? GOT : PASSED
  g.since = now
  g.ready = false
}

function howHeld(facing: number, tilt: number): number {
  if (facing === GUESS_NO_FACING) return 0
  if (facing <= -GUESS_TIP_DEG) return 2
  if (facing >= GUESS_TIP_DEG) return 3
  if (tilt >= GUESS_TILT_DEG) return 4
  if (tilt <= -GUESS_TILT_DEG) return 5
  const level = facing >= -LEVEL_DEG && facing <= LEVEL_DEG
  return level && tilt >= -LEVEL_DEG && tilt <= LEVEL_DEG ? 1 : 0
}

/**
 * Moves the game on to `now`, the screen facing `facing` degrees up (+) or down (-), or GUESS_NO_FACING,
 * and tilted `tilt` degrees in its own plane (+ right side lower): between rounds a tilt picks the deck,
 * and after one it goes back to the decks.
 */
export function guessTick(g: Guess, now: number, facing: number, tilt = 0) {
  if (facing !== GUESS_NO_FACING) g.gyro = true
  const held = howHeld(facing, tilt)
  if (held !== g.held) {
    g.held = held
    g.heldSince = now
  }
  const heldMs = now - g.heldSince
  if (held === 1) g.ready = true
  switch (g.phase) {
    case MENU:
      if (g.ready && held >= 4 && heldMs >= GESTURE_MS) {
        g.pick = (g.pick + (held === 4 ? 1 : g.deck.decks - 1)) % g.deck.decks
        g.since = now
        g.ready = false
      } else if (held === 1 && heldMs >= START_MS) {
        g.phase = COUNTDOWN
        g.since = now
      }
      break
    case COUNTDOWN:
      if (now - g.since >= COUNT_MS) startRound(g, now)
      break
    case PLAY:
      if (now >= g.ends) {
        g.phase = TIME
        g.since = now
      } else if (g.ready && held >= 2 && heldMs >= GESTURE_MS) answer(g, now, held === 2)
      break
    case GOT:
    case PASSED:
      if (now - g.since >= FLASH_MS) {
        if (now >= g.ends) g.phase = TIME
        else {
          deal(g)
          g.phase = PLAY
        }
        g.since = now
      }
      break
    case TIME:
      if (now - g.since >= TIME_MS) {
        g.phase = SCORE
        g.since = now
      }
      break
    case SCORE:
      if ((g.ready && held >= 4 && heldMs >= GESTURE_MS) || now - g.since >= IDLE_MS) {
        g.phase = MENU
        g.since = now
        g.ready = false
      }
      break
  }
}

const secondsLeft = (g: Guess, now: number) => (now >= g.ends ? 0 : Math.floor((g.ends - now + 999) / 1000))
const PER_PAGE = 12
const scoreEntries = (g: Guess) => Math.min(g.gotN, GUESS_MAX_KEPT) + Math.min(g.passedN, GUESS_MAX_KEPT)

function scorePage(g: Guess, now: number): number {
  const pages = Math.floor((scoreEntries(g) + PER_PAGE - 1) / PER_PAGE)
  return pages > 1 ? Math.floor((now - g.since) / PAGE_MS) % pages : 0
}

/** Changes whenever the picture does. */
export function guessKey(g: Guess, now: number): number {
  let clock = 0
  if (g.phase === COUNTDOWN) clock = Math.floor((now - g.since) / 1000)
  else if (g.phase === PLAY) clock = secondsLeft(g, now)
  else if (g.phase === SCORE) clock = scorePage(g, now)
  let h = 2166136261
  for (const part of [g.phase, g.pick, g.word, g.gotN, g.passedN, g.gyro ? 1 : 0, clock]) h = Math.imul(h ^ part, 16777619) >>> 0
  return h
}

/** What the round came to: the words got and passed, in order (as many as the screen keeps). */
export function guessResult(g: Guess): { got: string[]; passed: string[] } {
  const words = (list: Uint8Array, n: number) => Array.from(list.subarray(0, Math.min(n, GUESS_MAX_KEPT)), (w) => deckWord(g.deck, g.pick, w))
  return { got: words(g.got, g.gotN), passed: words(g.passed, g.passedN) }
}

// ---- Drawing ----

type Item = { text: number[]; x: number; y: number; scale: number; colour: number }
type View = { bg: number; barW: number; barColour: number; items: Item[] }

const MAX_ITEMS = 24
const add = (v: View, text: number[], x: number, y: number, scale: number, colour: number) => {
  if (v.items.length < MAX_ITEMS && text.length > 0) v.items.push({ text, x, y, scale, colour })
}

function wrap(t: number[], per: number, max: number, hard: boolean): [number, number][] | null {
  const lines: [number, number][] = []
  const len = t.length
  let i = 0
  while (i < len) {
    while (i < len && t[i] === 32) i++
    if (i >= len) break
    const s = i
    let end = i
    let j = i
    while (j < len) {
      let w = j
      while (w < len && t[w] !== 32) w++
      if (w - s > per) {
        if (j === s) {
          if (!hard) return null
          end = s + per
        }
        break
      }
      end = w
      j = w
      while (j < len && t[j] === 32) j++
    }
    if (lines.length === max) return null
    lines.push([s, end - s])
    i = end
  }
  return lines
}

function block(v: View, t: number[], x0: number, y0: number, w: number, h: number, top: number, colour: number) {
  for (const hard of [false, true]) {
    for (let s = top; s >= 2; s--) {
      const per = Math.floor((w + s) / (6 * s))
      const max = Math.min(Math.floor((h + 2 * s) / (9 * s)), 6)
      const lines = per > 0 && max > 0 ? wrap(t, per, max, hard) : null
      if (lines && lines.length > 0) {
        const y = y0 + Math.floor((h - (lines.length * 9 * s - 2 * s)) / 2)
        lines.forEach(([start, count], k) =>
          add(v, t.slice(start, start + count), x0 + Math.floor((w - (count * 6 * s - s)) / 2), y + k * 9 * s, s, colour),
        )
        return
      }
    }
  }
  const per = Math.floor((w + 1) / 6)
  add(v, t.slice(0, Math.min(t.length, per)), x0, y0, 1, colour)
}

const codes = (text: string) => ascii(text)
const bytesAt = (data: Uint8Array, at: number, len: number) => Array.from(data.subarray(at, at + len))

function build(g: Guess, now: number): View {
  const d = g.deck
  const v: View = { bg: BG_DECKS, barW: 0, barColour: BAR, items: [] }
  switch (g.phase) {
    case MENU:
      v.bg = BG_DECKS
      block(v, codes(`DECK ${g.pick + 1}/${d.decks}`), 0, 8, GUESS_W, 16, 2, DIM)
      block(v, bytesAt(d.data, d.nameAt[g.pick]!, d.nameLen[g.pick]!), 10, 30, GUESS_W - 20, 90, 6, WHITE)
      if (!g.gyro) block(v, codes('NO GYRO BOARD'), 0, 126, GUESS_W, 16, 2, GOLD)
      else if (d.decks > 1) block(v, codes('TILT LEFT/RIGHT: DECKS'), 0, 126, GUESS_W, 16, 2, DIM)
      block(v, codes('HOLD STEADY TO START'), 0, 148, GUESS_W, 16, 2, GOLD)
      break
    case COUNTDOWN: {
      v.bg = BG_COUNT
      const left = 3 - Math.floor((now - g.since) / 1000)
      block(v, codes('GET READY'), 0, 12, GUESS_W, 16, 2, DIM)
      block(v, codes(String(left < 1 ? 1 : left)), 0, 40, GUESS_W, 110, 12, WHITE)
      break
    }
    case PLAY: {
      v.bg = BG_PLAY
      const left = now >= g.ends ? 0 : g.ends - now
      v.barW = Math.floor((GUESS_W * left) / (d.seconds * 1000))
      v.barColour = left > 10000 ? BAR : BAR_LOW
      add(v, codes(`+${g.gotN}`), 8, 14, 2, MINT)
      const seconds = codes(String(secondsLeft(g, now)))
      add(v, seconds, GUESS_W - 8 - (seconds.length * 12 - 2), 14, 2, WHITE)
      const at = d.wordAt[d.first[g.pick]! + g.word]!
      block(v, bytesAt(d.data, at + 1, d.data[at]!), 10, 36, GUESS_W - 20, 126, 7, WHITE)
      break
    }
    case GOT:
      v.bg = BG_GOT
      block(v, codes('GOT IT!'), 0, 0, GUESS_W, GUESS_H, 7, WHITE)
      break
    case PASSED:
      v.bg = BG_PASS
      block(v, codes('PASS'), 0, 0, GUESS_W, GUESS_H, 7, WHITE)
      break
    case TIME:
      v.bg = BG_TIME
      block(v, codes("TIME'S UP!"), 0, 0, GUESS_W, GUESS_H, 7, WHITE)
      break
    case SCORE: {
      v.bg = BG_DECKS
      add(v, codes(`SCORE ${g.gotN}`), 8, 10, 3, GOLD)
      add(v, codes('TILT: DECKS'), GUESS_W - 8 - (11 * 12 - 2), 14, 2, DIM)
      const got = Math.min(g.gotN, GUESS_MAX_KEPT)
      const entries = scoreEntries(g)
      if (!entries) {
        block(v, codes('NO WORDS'), 0, 60, GUESS_W, 60, 3, DIM)
        break
      }
      const from = scorePage(g, now) * PER_PAGE
      for (let k = from; k < entries && k < from + PER_PAGE; k++) {
        const won = k < got
        const word = won ? g.got[k]! : g.passed[k - got]!
        const at = d.wordAt[d.first[g.pick]! + word]!
        const slot = k - from
        add(v, bytesAt(d.data, at + 1, Math.min(d.data[at]!, 12)), 8 + Math.floor(slot / 6) * 160, 48 + (slot % 6) * 20, 2, won ? MINT : DIM)
      }
      break
    }
  }
  return v
}

/** Draws rows y0..y0+rows-1 of the picture into `out` (GUESS_W a row), as the screen does. */
export function renderGuess(g: Guess, now: number, y0: number, rows: number, out: Uint16Array) {
  const v = build(g, now)
  const line = new Uint16Array(GUESS_W)
  for (let r = 0; r < rows; r++) {
    const y = y0 + r
    for (let x = 0; x < GUESS_W; x++) line[x] = x < v.barW && y < BAR_ROWS ? v.barColour : v.bg
    for (const it of v.items) {
      if (y < it.y || y >= it.y + 7 * it.scale) continue
      const gy = Math.floor((y - it.y) / it.scale)
      it.text.forEach((c, k) => {
        const dots = glyph(c)
        if (!dots) return
        const x0 = it.x + k * 6 * it.scale
        for (let c2 = 0; c2 < 5; c2++) {
          if (!(dots[gy]! & (0x10 >> c2))) continue
          for (let p = 0; p < it.scale; p++) {
            const x = x0 + c2 * it.scale + p
            if (x >= 0 && x < GUESS_W) line[x] = it.colour
          }
        }
      })
    }
    out.set(line, r * GUESS_W)
  }
}

/** The whole picture, for a canvas. */
export function guessImage(g: Guess, now: number, into?: ImageData): ImageData {
  const frame = new Uint16Array(GUESS_W * GUESS_H)
  renderGuess(g, now, 0, GUESS_H, frame)
  const image = into && into.width === GUESS_W && into.height === GUESS_H ? into : new ImageData(GUESS_W, GUESS_H)
  const data = image.data
  for (let i = 0; i < frame.length; i++) {
    const v = frame[i]!
    const r = (v >> 11) & 31
    const gg = (v >> 5) & 63
    const b = v & 31
    data[i * 4] = (r << 3) | (r >> 2)
    data[i * 4 + 1] = (gg << 2) | (gg >> 4)
    data[i * 4 + 2] = (b << 3) | (b >> 2)
    data[i * 4 + 3] = 255
  }
  return image
}
