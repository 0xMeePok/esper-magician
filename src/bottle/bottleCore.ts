import { glyph, screenText } from '../guess/guessCore.ts'

/**
 * Spin the Bottle, exactly as the screen plays and draws it: a copy of firmware/main/bottle_core.c
 * (whole-number maths, the same steps in the same order), so the preview is the screen pixel for
 * pixel. bottleCore.test.ts runs the C and checks. Change both together.
 */

export const BOTTLE_W = 170
export const BOTTLE_H = 320
export const BOTTLE_MAX_PROMPTS = 120
export const BOTTLE_MAX_PROMPT = 90
export const BOTTLE_MIN_SLICES = 2
export const BOTTLE_MAX_SLICES = 20
export const BOTTLE_MAX_NAME = 12
export const BOTTLE_MAX_BYTES = 9 + BOTTLE_MAX_SLICES * (1 + BOTTLE_MAX_NAME) + 2 * BOTTLE_MAX_PROMPTS * (1 + BOTTLE_MAX_PROMPT)
export const BOTTLE_NO_READING = 100000
export const BOTTLE_TURN = 4096
const FRICTION = 2600
export const BOTTLE_TWIST_DPS = 150
export const BOTTLE_HARD_DPS = 480
export const BOTTLE_WIND_MS = 100
const MOST_TURNS = 8
const STILL_DPS = 60
export const BOTTLE_TILT_DEG = 30
const LEVEL_DEG = 15
const GESTURE_MS = 150
export const BOTTLE_POINT_MS = 1500

const rgb = (r: number, g: number, b: number) => ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3)
const BG = rgb(22, 18, 44)
const TABLE = rgb(92, 56, 36)
const TABLE_B = rgb(122, 78, 46)
const TABLE_C = rgb(106, 66, 40)
const SLICE_LIT = rgb(214, 160, 64)
const NAME = rgb(244, 228, 186)
const NAME_LIT = rgb(52, 30, 20)
const RIM = rgb(140, 90, 52)
const SHADOW = rgb(52, 30, 20)
const GLASS = rgb(40, 150, 80)
const HIGHLIGHT = rgb(150, 230, 170)
const OUTLINE = rgb(14, 70, 40)
const LIP = rgb(110, 200, 140)
const CAP = rgb(220, 170, 40)
const CAP_LIT = rgb(255, 240, 150)
const LABEL = rgb(244, 228, 186)
const STRIPE = rgb(214, 58, 72)
const BG_TRUTH = rgb(20, 60, 90)
const BG_DARE = rgb(110, 24, 40)
const WHITE = rgb(255, 255, 255)
const DIM = rgb(170, 170, 200)
const GOLD = rgb(255, 210, 63)
const MINT = rgb(130, 232, 160)
const ORANGE = rgb(255, 150, 60)

const CELL = 5
const CELLS_X = BOTTLE_W / CELL
const CELLS_Y = BOTTLE_H / CELL
const NAME_R = 52
const NAME_FITS = 7
const TABLE_R = 160
const RIM_R = 146
const BLINK_MS = 250

const SINE = [
  0, 25, 50, 75, 100, 125, 150, 175, 200, 224, 249, 273, 297, 321, 345, 369, 392, 415, 438, 460, 483, 505, 526, 548, 569, 590,
  610, 630, 650, 669, 688, 706, 724, 742, 759, 775, 792, 807, 822, 837, 851, 865, 878, 891, 903, 915, 926, 936, 946, 955, 964,
  972, 980, 987, 993, 999, 1004, 1009, 1013, 1016, 1019, 1021, 1023, 1024, 1024,
] as const

function sin256(a: number): number {
  a &= 255
  const i = a & 63
  switch (a >> 6) {
    case 0:
      return SINE[i]!
    case 1:
      return SINE[64 - i]!
    case 2:
      return -SINE[i]!
    default:
      return -SINE[64 - i]!
  }
}

const div = (a: number, b: number) => Math.trunc(a / b)

// ---- The payload ----

const ascii = (text: string) => Array.from(text, (ch) => ch.charCodeAt(0) & 0xff)

/** A truth or dare as the screen's font draws it (capitals, the marks it has), or '' if nothing's left. */
export const promptText = (text: string) => screenText(text, BOTTLE_MAX_PROMPT)

/** A player's name as the screen draws it, or '' (the screen shows the slice's number). */
export const nameText = (text: string) => screenText(text, BOTTLE_MAX_NAME)

/**
 * The truths and dares as the screen reads them, each made drawable, empty ones left out, and the
 * table cut into `slices` (0 for none, else 2..20) named `names`, clockwise from the top.
 */
export function packBottle(truths: readonly string[], dares: readonly string[], slices = 0, names: readonly string[] = []): Uint8Array {
  const fit = (list: readonly string[]) => list.map(promptText).filter(Boolean).slice(0, BOTTLE_MAX_PROMPTS)
  const t = fit(truths)
  const d = fit(dares)
  const n = slices >= BOTTLE_MIN_SLICES ? Math.min(slices, BOTTLE_MAX_SLICES) : 0
  const bytes: number[] = [0x42, 0x4f, 0x54, 0x4c, 2, 0, t.length, d.length, n]
  for (let k = 0; k < n; k++) {
    const name = nameText(names[k] ?? '')
    bytes.push(name.length, ...ascii(name))
  }
  for (const prompt of [...t, ...d]) bytes.push(prompt.length, ...ascii(prompt))
  return new Uint8Array(bytes)
}

export type BottleDeck = { data: Uint8Array; truths: number; dares: number; slices: number; nameAt: number[]; truthAt: number[]; dareAt: number[] }

/** The payload read as the screen reads it, or null if it isn't one. */
export function parseBottle(p: Uint8Array): BottleDeck | null {
  const len = p.length
  if (len < 8 || len > BOTTLE_MAX_BYTES || String.fromCharCode(...p.subarray(0, 4)) !== 'BOTL') return null
  const version = p[4]! | (p[5]! << 8)
  const truths = p[6]!
  const dares = p[7]!
  if ((version !== 1 && version !== 2) || truths > BOTTLE_MAX_PROMPTS || dares > BOTTLE_MAX_PROMPTS) return null
  const d: BottleDeck = { data: p, truths, dares, slices: 0, nameAt: [], truthAt: [], dareAt: [] }
  let at = 8
  if (version === 2) {
    const slices = len > 8 ? p[8]! : -1
    if (slices !== 0 && (slices < BOTTLE_MIN_SLICES || slices > BOTTLE_MAX_SLICES)) return null
    at = 9
    for (let k = 0; k < slices; k++) {
      const n = at < len ? p[at]! : -1
      if (n < 0 || n > BOTTLE_MAX_NAME || at + 1 + n > len) return null
      d.nameAt.push(at)
      at += 1 + n
    }
    d.slices = slices
  }
  for (let k = 0; k < truths + dares; k++) {
    if (at >= len) return null
    const n = p[at]!
    if (n < 1 || n > BOTTLE_MAX_PROMPT || at + 1 + n > len) return null
    if (k < truths) d.truthAt.push(at)
    else d.dareAt.push(at)
    at += 1 + n
  }
  return at === len ? d : null
}

// ---- The game ----

export const PHASES = ['ready', 'spin', 'point', 'choose', 'truth', 'dare'] as const
export type BottlePhase = (typeof PHASES)[number]
const READY = 0, SPIN = 1, POINT = 2, CHOOSE = 3, TRUTH = 4, DARE = 5

export type Bottle = {
  deck: BottleDeck
  phase: number
  since: number
  from: number
  speed: number
  dir: number
  angle: number
  prompt: number
  truthOrder: Uint8Array
  dareOrder: Uint8Array
  truthDealt: number
  dareDealt: number
  spins: number
  held: number
  heldSince: number
  level: boolean
  still: boolean
  wind: number
  windSince: number
  windDir: number
  gyro: boolean
  rng: number
  wedge: Uint8Array
}

export const bottlePhase = (b: Bottle): BottlePhase => PHASES[b.phase]!

function rnd(b: Bottle, n: number): number {
  let x = b.rng
  x ^= x << 13
  x >>>= 0
  x ^= x >>> 17
  x ^= x << 5
  x >>>= 0
  b.rng = x
  return x % n
}

export function newBottle(deck: BottleDeck, seed: number): Bottle {
  const b: Bottle = {
    deck,
    phase: READY,
    since: 0,
    from: 0,
    speed: 0,
    dir: 1,
    angle: 0,
    prompt: 0,
    truthOrder: new Uint8Array(BOTTLE_MAX_PROMPTS),
    dareOrder: new Uint8Array(BOTTLE_MAX_PROMPTS),
    truthDealt: 0,
    dareDealt: 0,
    spins: 0,
    held: 0,
    heldSince: 0,
    level: false,
    still: true,
    wind: 0,
    windSince: 0,
    windDir: 1,
    gyro: false,
    rng: seed >>> 0 || 0x9e3779b9,
    wedge: new Uint8Array(CELLS_X * CELLS_Y).fill(255),
  }
  b.angle = rnd(b, BOTTLE_TURN)
  // Which slice each block of the table is in: the nearest of 256 ways round.
  const n = deck.slices
  for (let cy = 0; n && cy < CELLS_Y; cy++) {
    for (let cx = 0; cx < CELLS_X; cx++) {
      const x2 = cx * 2 * CELL + CELL - BOTTLE_W
      const y2 = cy * 2 * CELL + CELL - BOTTLE_H
      if (x2 * x2 + y2 * y2 >= RIM_R * RIM_R) continue
      let best = 0
      let most = x2 * sin256(0) - y2 * sin256(64)
      for (let a = 1; a < 256; a++) {
        const dot = x2 * sin256(a) - y2 * sin256(a + 64)
        if (dot > most) {
          most = dot
          best = a
        }
      }
      b.wedge[cy * CELLS_X + cx] = div(best * n, 256)
    }
  }
  return b
}

const wrapAngle = (a: number) => (((a % BOTTLE_TURN) + BOTTLE_TURN) % BOTTLE_TURN)
const spinMs = (b: Bottle) => div(b.speed * 1000, FRICTION)

function travelled(b: Bottle, t: number): number {
  const end = spinMs(b)
  if (t > end) t = end
  return div(b.speed * t, 1000) - div(FRICTION * div(t * t, 1000), 2000)
}

/** Where it points at `now`, 0..BOTTLE_TURN-1 (0 up, clockwise). */
export function bottleAngle(b: Bottle, now: number): number {
  if (b.phase !== SPIN) return b.angle
  return wrapAngle(b.from + b.dir * travelled(b, now - b.since))
}

function deal(b: Bottle, now: number, dare: boolean) {
  const n = dare ? b.deck.dares : b.deck.truths
  const order = dare ? b.dareOrder : b.truthOrder
  let dealt = dare ? b.dareDealt : b.truthDealt
  if (dealt === 0 || dealt >= n) {
    for (let i = 0; i < n; i++) order[i] = i
    for (let i = n - 1; i > 0; i--) {
      const j = rnd(b, i + 1)
      const t = order[i]!
      order[i] = order[j]!
      order[j] = t
    }
    dealt = 0
  }
  b.prompt = order[dealt++]!
  if (dare) b.dareDealt = dealt
  else b.truthDealt = dealt
  b.phase = dare ? DARE : TRUTH
  b.since = now
}

function ask(b: Bottle, now: number) {
  const d = b.deck
  if (d.truths && d.dares) {
    b.phase = CHOOSE
    b.since = now
    b.level = false
    b.held = 0
  } else if (d.truths || d.dares) deal(b, now, d.dares > 0)
  else {
    b.phase = READY
    b.since = now
  }
}

function isqrt(n: number): number {
  let r = 0
  for (let bit = 1 << 30; bit; bit >>= 2) {
    if (n >= r + bit) {
      n -= r + bit
      r = (r >> 1) + bit
    } else r >>= 1
  }
  return r
}

/**
 * Spins it (unless it's spinning): `power` 0..100, `dir` 1 clockwise, -1 the other way, 0 either. Power 0 turns it a
 * 20th of the way round, 100 about MOST_TURNS times, and up to a quarter more by chance.
 */
export function bottleSpin(b: Bottle, now: number, power = 50, dir = 0) {
  if (b.phase === SPIN) return
  power = power < 0 ? 0 : power > 100 ? 100 : power
  b.from = b.angle
  const least = div(BOTTLE_TURN + 19, 20)
  let far = least + div(power * (MOST_TURNS * BOTTLE_TURN - least), 100)
  far += rnd(b, div(far, 4) + 1)
  b.speed = isqrt(2 * FRICTION * far) + 1
  b.dir = dir > 0 ? 1 : dir < 0 ? -1 : rnd(b, 2) ? 1 : -1
  b.phase = SPIN
  b.since = now
  b.spins++
  b.still = false
  b.held = 0
  b.wind = 0
}

/** Truth (false) or dare (true): when it asks, or another of either once one is showing. */
export function bottleChoose(b: Bottle, now: number, dare: boolean) {
  const ok = b.phase === POINT || b.phase === CHOOSE || b.phase === TRUTH || b.phase === DARE
  if (ok && (dare ? b.deck.dares : b.deck.truths) > 0) deal(b, now, dare)
}

/**
 * Moves the game on: the screen turning `spinDps` on the table (+ anticlockwise), and tilted `tilt`: + its top edge
 * lower (away from whoever reads it: a dare), - higher (towards them: a truth).
 */
export function bottleTick(b: Bottle, now: number, spinDps: number, tilt = 0) {
  const reading = spinDps !== BOTTLE_NO_READING
  const rate = spinDps < 0 ? -spinDps : spinDps
  if (reading) {
    b.gyro = true
    if (rate < STILL_DPS) b.still = true
  }
  switch (b.phase) {
    case SPIN:
      if (now - b.since >= spinMs(b)) {
        b.angle = wrapAngle(b.from + b.dir * travelled(b, spinMs(b)))
        b.phase = POINT
        b.since = now
      }
      break
    case POINT:
      if (now - b.since >= BOTTLE_POINT_MS) ask(b, now)
      break
    case CHOOSE: {
      if (!reading) {
        b.held = 0
        break
      }
      const way = tilt >= BOTTLE_TILT_DEG ? 2 : tilt <= -BOTTLE_TILT_DEG ? 1 : 0
      if (tilt <= LEVEL_DEG && tilt >= -LEVEL_DEG) b.level = true
      if (!b.level || way !== b.held) {
        b.held = b.level ? way : 0
        b.heldSince = now
      } else if (way && now - b.heldSince >= GESTURE_MS) deal(b, now, way === 2)
      break
    }
  }
  // The harder the twist the further: felt for BOTTLE_WIND_MS (or until it slows) for its fastest.
  if (b.phase === SPIN) b.wind = 0
  else if (reading && b.wind) {
    if (rate > b.wind) b.wind = rate
    if (rate < BOTTLE_TWIST_DPS || now - b.windSince >= BOTTLE_WIND_MS) {
      bottleSpin(b, now, div((b.wind - BOTTLE_TWIST_DPS) * 100, BOTTLE_HARD_DPS - BOTTLE_TWIST_DPS), b.windDir)
    }
  } else if (reading && b.still && rate >= BOTTLE_TWIST_DPS) {
    b.wind = rate
    b.windSince = now
    b.windDir = spinDps > 0 ? -1 : 1
  }
}

/** The truth or dare showing, as the screen spells it, or null. */
export function bottlePrompt(b: Bottle): string | null {
  if (b.phase !== TRUTH && b.phase !== DARE) return null
  const at = b.phase === DARE ? b.deck.dareAt[b.prompt]! : b.deck.truthAt[b.prompt]!
  return String.fromCharCode(...b.deck.data.subarray(at + 1, at + 1 + b.deck.data[at]!))
}

/** The slice it points to at `now`, or -1 on a plain table. */
export function bottleSlice(b: Bottle, now: number): number {
  const n = b.deck.slices
  return n ? ((bottleAngle(b, now) >> 4) * n) >> 8 : -1
}

/** Slice `k`'s name as the screen spells it, or its number when it has none. */
export function bottleName(b: Bottle, k: number): string {
  const at = b.deck.nameAt[k]!
  const len = b.deck.data[at]!
  return len ? String.fromCharCode(...b.deck.data.subarray(at + 1, at + 1 + len)) : String(k + 1)
}

const blinking = (b: Bottle, now: number) => b.phase === POINT && div(now - b.since, BLINK_MS) % 2 === 0

/** Changes whenever the picture does: draw again only then. */
export function bottleKey(b: Bottle, now: number): number {
  const key = b.phase | (b.gyro ? 8 : 0)
  if (b.phase === TRUTH || b.phase === DARE) return key | (b.prompt << 4)
  return key | ((bottleAngle(b, now) >> 4) << 4) | (blinking(b, now) ? 1 << 12 : 0)
}

// ---- Drawing ----

type Item = { text: number[]; x: number; y: number; scale: number; colour: number }
type View = { bg: number; bottle: boolean; items: Item[]; names: Item[]; lit: number }

const MAX_ITEMS = 24
const MAX_LINES = 10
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
    for (let s = top; s >= 1; s--) {
      const per = div(w + s, 6 * s)
      const max = Math.min(div(h + 2 * s, 9 * s), MAX_LINES)
      const lines = per > 0 && max > 0 ? wrap(t, per, max, hard) : null
      if (lines && lines.length > 0) {
        const y = y0 + div(h - (lines.length * 9 * s - 2 * s), 2)
        lines.forEach(([start, count], k) =>
          add(v, t.slice(start, start + count), x0 + div(w - (count * 6 * s - s), 2), y + k * 9 * s, s, colour),
        )
        return
      }
    }
  }
  add(v, t.slice(0, Math.min(t.length, div(w + 1, 6))), x0, y0, 1, colour)
}

function placeNames(b: Bottle, v: View) {
  const n = b.deck.slices
  const per = Math.min(Math.max(div(div(364, n), 6), 2), NAME_FITS)
  for (let k = 0; k < n; k++) {
    const text = ascii(bottleName(b, k)).slice(0, per)
    const mid = div((2 * k + 1) * 256, 2 * n)
    const x = BOTTLE_W / 2 + ((NAME_R * sin256(mid)) >> 10)
    const y = BOTTLE_H / 2 - ((NAME_R * sin256(mid + 64)) >> 10)
    v.names.push({ text, x: x - div(text.length * 6 - 1, 2), y: y - 3, scale: 1, colour: k === v.lit ? NAME_LIT : NAME })
  }
}

function build(b: Bottle, now: number): View {
  const v: View = { bg: BG, bottle: true, items: [], names: [], lit: -1 }
  const W = BOTTLE_W
  const slice = bottleSlice(b, now)
  v.lit = b.phase === CHOOSE || blinking(b, now) ? slice : -1
  const name = slice >= 0 ? ascii(bottleName(b, slice)) : []
  if (slice >= 0) placeNames(b, v)
  switch (b.phase) {
    case READY:
    case SPIN:
      block(v, ascii('SPIN THE BOTTLE'), 0, 12, W, 40, 3, GOLD)
      if (b.phase === READY) block(v, ascii(b.gyro ? 'TWIST IT TO SPIN' : 'SPIN IT FROM THE WEBSITE'), 0, 268, W, 40, 2, DIM)
      break
    case POINT:
      block(v, slice >= 0 ? [...name, 33] : ascii('THIS WAY!'), 0, 12, W, 40, 3, GOLD)
      break
    case CHOOSE:
      if (slice >= 0) {
        block(v, name, 0, 6, W, 22, 3, GOLD)
        block(v, ascii('TRUTH OR DARE?'), 0, 34, W, 16, 2, WHITE)
      } else block(v, ascii('TRUTH OR DARE?'), 0, 12, W, 40, 3, GOLD)
      if (b.gyro) {
        block(v, ascii('LIFT IT AND TILT IT'), 0, 250, W, 8, 1, DIM)
        add(v, ascii('TRUTH'), 8, 264, 2, MINT)
        add(v, ascii('TOWARDS YOU'), 72, 268, 1, WHITE)
        add(v, ascii('DARE'), 8, 288, 2, ORANGE)
        add(v, ascii('AWAY FROM YOU'), 72, 292, 1, WHITE)
      } else {
        add(v, ascii('TRUTH'), 10, 280, 2, MINT)
        add(v, ascii('DARE'), W - 10 - 46, 280, 2, ORANGE)
        block(v, ascii('PICK ON THE WEBSITE'), 0, 300, W, 12, 1, DIM)
      }
      break
    case TRUTH:
    case DARE: {
      const dare = b.phase === DARE
      v.bg = dare ? BG_DARE : BG_TRUTH
      v.bottle = false
      block(v, ascii(dare ? 'DARE' : 'TRUTH'), 0, 10, W, 36, 5, dare ? ORANGE : MINT)
      if (slice >= 0) block(v, name, 0, 50, W, 14, 2, WHITE)
      block(v, ascii(bottlePrompt(b) ?? ''), 8, 70, W - 16, 192, 3, WHITE)
      block(v, ascii(b.gyro ? 'TWIST TO SPIN AGAIN' : 'SPIN AGAIN FROM THE WEBSITE'), 0, 276, W, 36, 2, DIM)
      break
    }
  }
  return v
}

/** The bottle's colour at (x2, y2) half pixels from the middle, pointing s/c; -1 where it isn't. */
function bottleAt(x2: number, y2: number, s: number, c: number, lit: boolean): number {
  const u = (x2 * s - y2 * c) >> 10
  const v = (x2 * c + y2 * s) >> 10
  if (u < -144 || u >= 144) return -1
  const hw = u < -136 ? 28 : u < 20 ? 36 : u < 60 ? 36 - div((u - 20) * 22, 40) : u < 124 ? 14 : u < 132 ? 18 : 16
  const av = v < 0 ? -v : v
  if (av >= hw) return -1
  if (u >= 132) return lit ? CAP_LIT : CAP
  if (u >= 124) return LIP
  if ((u < 60 && av >= hw - 10) || u < -134) return OUTLINE
  if (u >= -90 && u < -10) return u >= -60 && u < -40 ? STRIPE : LABEL
  if (u < 60 ? v < -hw + 20 : v < -4) return HIGHLIGHT
  return GLASS
}

function tableAt(b: Bottle, cx: number, cy: number, x2: number, y2: number, lit: number): number {
  const d2 = x2 * x2 + y2 * y2
  if (d2 >= TABLE_R * TABLE_R) return BG
  if (d2 >= RIM_R * RIM_R) return RIM
  const n = b.deck.slices
  const k = b.wedge[cy * CELLS_X + cx]!
  if (!n || k === 255) return TABLE
  if (k === lit) return SLICE_LIT
  return n % 2 && k === n - 1 ? TABLE_C : k % 2 ? TABLE_B : TABLE
}

/** One block of the table and the bottle, and whether it's the bottle. */
function cell(b: Bottle, cx: number, cy: number, s: number, c: number, capLit: boolean, lit: number): [number, boolean] {
  const x2 = cx * 2 * CELL + CELL - BOTTLE_W
  const y2 = cy * 2 * CELL + CELL - BOTTLE_H
  let colour = tableAt(b, cx, cy, x2, y2, lit)
  if (colour !== BG && bottleAt(x2 - 2 * CELL, y2 - 2 * CELL, s, c, false) >= 0) colour = SHADOW
  const glass = bottleAt(x2, y2, s, c, capLit)
  return glass >= 0 ? [glass, true] : [colour, false]
}

function drawText(it: Item, y: number, line: Uint16Array, under: Uint8Array | null) {
  if (y < it.y || y >= it.y + 7 * it.scale) return
  const gy = div(y - it.y, it.scale)
  it.text.forEach((ch, k) => {
    const dots = glyph(ch)
    if (!dots) return
    const x0 = it.x + k * 6 * it.scale
    for (let col = 0; col < 5; col++) {
      if (!(dots[gy]! & (0x10 >> col))) continue
      for (let p = 0; p < it.scale; p++) {
        const x = x0 + col * it.scale + p
        if (x >= 0 && x < BOTTLE_W && !(under && under[div(x, CELL)])) line[x] = it.colour
      }
    }
  })
}

/** Draws rows y0..y0+rows-1 of the picture into `out` (BOTTLE_W a row), as the screen does. */
export function renderBottle(b: Bottle, now: number, y0: number, rows: number, out: Uint16Array) {
  const v = build(b, now)
  const a = bottleAngle(b, now) >> 4
  const s = sin256(a)
  const c = sin256(a + 64)
  const capLit = blinking(b, now)
  const cells = new Uint16Array(CELLS_X)
  const glass = new Uint8Array(CELLS_X)
  let cellsRow = -1
  for (let r = 0; r < rows; r++) {
    const y = y0 + r
    const line = out.subarray(r * BOTTLE_W, (r + 1) * BOTTLE_W)
    if (v.bottle) {
      const cy = div(y, CELL)
      if (cy !== cellsRow) {
        cellsRow = cy
        for (let cx = 0; cx < CELLS_X; cx++) {
          const [colour, isGlass] = cell(b, cx, cy, s, c, capLit, v.lit)
          cells[cx] = colour
          glass[cx] = isGlass ? 1 : 0
        }
      }
      for (let x = 0; x < BOTTLE_W; x++) line[x] = cells[div(x, CELL)]!
      for (const it of v.names) drawText(it, y, line, glass)
    } else line.fill(v.bg)
    for (const it of v.items) drawText(it, y, line, null)
  }
}

/** The whole picture, for a canvas. */
export function bottleImage(b: Bottle, now: number, into?: ImageData): ImageData {
  const frame = new Uint16Array(BOTTLE_W * BOTTLE_H)
  renderBottle(b, now, 0, BOTTLE_H, frame)
  const image = into && into.width === BOTTLE_W && into.height === BOTTLE_H ? into : new ImageData(BOTTLE_W, BOTTLE_H)
  const data = image.data
  for (let i = 0; i < frame.length; i++) {
    const v = frame[i]!
    const r = (v >> 11) & 31
    const g = (v >> 5) & 63
    const bl = v & 31
    data[i * 4] = (r << 3) | (r >> 2)
    data[i * 4 + 1] = (g << 2) | (g >> 4)
    data[i * 4 + 2] = (bl << 3) | (bl >> 2)
    data[i * 4 + 3] = 255
  }
  return image
}
