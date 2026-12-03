/**
 * The shot counter, drawn exactly as the screen draws it: a copy of firmware/main/shots_core.c
 * (whole-number maths, the same steps in the same order), so the preview is the screen pixel for
 * pixel. shotsCore.test.ts runs the C and checks. Change both together.
 */

export const SHOTS_MAX = 999
export const SHOTS_PAYLOAD_BYTES = 16
export const SHOTS_STEP_MS = 16
export const SHOTS_FLASH_MS = 900
export const SHOTS_MARGIN = 20
const MAX_COLS = 160
const DROPS = 16
const BUBBLES = 10

const WAVE = 120
const SIM_FOAM = 9
const GRAVITY = 64
const ROCK_MS = 3400
const RISE_K = 6
const RISE_DAMP = 8

/** The drinks, in the order the screen numbers them. */
export const DRINKS = [
  { id: 'beer', label: 'Beer' },
  { id: 'tequila', label: 'Tequila' },
  { id: 'cognac', label: 'Cognac' },
  { id: 'cocktail', label: 'Blue cocktail' },
] as const
export type DrinkId = (typeof DRINKS)[number]['id']

/** How the screen stands, in quarter turns: 0 upright, 1 sideways (pins right), 2 upside down, 3 sideways (pins left). */
export type Turn = 0 | 1 | 2 | 3

/** sin(2 pi i / 256) * 256, rounded: the same table as the C. */
const SIN = Int16Array.from({ length: 256 }, (_, i) => Math.round(Math.sin((2 * Math.PI * i) / 256) * 256))

const rgb = (r: number, g: number, b: number) => ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3)

type Layout = {
  w: number
  h: number
  cols: number
  rest: number
  slope: number
  rock: number
  push: number
  substeps: number
  hMin: number
  hMax: number
  glassX: number
  glassY: number
  numCx: number
  numY: number
  band: number
  /** With a gyro: how far (px) the liquid runs up the glass when its top dips a tip's worth. */
  rise: number
}

const LAYOUTS: readonly Layout[] = [
  { w: 170, h: 320, cols: 85, rest: 160, slope: 165, rock: 22, push: 7, substeps: 2, hMin: -140 * 256, hMax: 120 * 256, glassX: 49, glassY: 14, numCx: 85, numY: 93, band: 80, rise: 110 },
  { w: 320, h: 170, cols: 160, rest: 85, slope: 72, rock: 10, push: 3, substeps: 3, hMin: -78 * 256, hMax: 72 * 256, glassX: 61, glassY: 11, numCx: 210, numY: 19, band: 40, rise: 55 },
]

type Drink = {
  bgTop: readonly [number, number, number]
  bgBottom: readonly [number, number, number]
  top: readonly [number, number, number]
  bottom: readonly [number, number, number]
  seeThrough: number
  foam: number
  surface: number
  foamMid: number
  foamDark: number
  bubble: number
  drop: number
  dropShine: number
  glass: readonly string[]
  colours: readonly number[]
}

const DRINK_LOOKS: readonly Drink[] = [
  {
    bgTop: [18, 12, 32],
    bgBottom: [52, 26, 48],
    top: [252, 178, 38],
    bottom: [196, 104, 8],
    seeThrough: 0,
    foam: 9,
    surface: rgb(255, 252, 242),
    foamMid: rgb(255, 239, 204),
    foamDark: rgb(236, 212, 165),
    bubble: rgb(255, 220, 130),
    drop: rgb(252, 190, 60),
    dropShine: rgb(255, 244, 210),
    glass: [
      '....33...333......', '..333333333333....', '.33333333333333...', '.13333333333331...',
      '.14434444344341...', '.15555555555551...', '.1525555555551111.', '.1525575555551..1.',
      '.1525555557551..1.', '.1525755555551..1.', '.1525555575551..1.', '.1525555555551111.',
      '.1555555555551....', '.1566666666661....', '.1666666666661....', '.1111111111111....',
    ],
    colours: [0, rgb(58, 29, 10), rgb(255, 244, 208), rgb(255, 248, 234), rgb(233, 211, 166), rgb(246, 166, 35), rgb(208, 124, 16), rgb(255, 211, 107)],
  },
  {
    bgTop: [10, 22, 24],
    bgBottom: [24, 52, 46],
    top: [236, 242, 222],
    bottom: [206, 218, 186],
    seeThrough: 17,
    foam: 0,
    surface: rgb(245, 250, 255),
    foamMid: 0,
    foamDark: 0,
    bubble: rgb(235, 242, 245),
    drop: rgb(226, 238, 242),
    dropShine: rgb(255, 255, 255),
    glass: [
      '.............66...', '............6776..', '...........677776.', '.3333333333667776.',
      '.12.........1666..', '.12.........1.....', '..12........1.....', '..12........1.....',
      '..12555555551.....', '..12555555551.....', '...125555551......', '...144444441......',
      '...144444441......', '...11111111.......', '...11111111.......', '..................',
    ],
    colours: [0, rgb(190, 214, 224), rgb(255, 255, 255), rgb(250, 250, 250), rgb(222, 208, 150), rgb(246, 238, 200), rgb(120, 190, 60), rgb(206, 240, 130)],
  },
  {
    bgTop: [24, 12, 8],
    bgBottom: [58, 30, 18],
    top: [205, 110, 30],
    bottom: [120, 48, 10],
    seeThrough: 0,
    foam: 0,
    surface: rgb(255, 196, 96),
    foamMid: 0,
    foamDark: 0,
    bubble: 0,
    drop: rgb(210, 120, 40),
    dropShine: rgb(255, 210, 140),
    glass: [
      '.....1111111......', '....1.......1.....', '...1.........1....', '..12..........1...',
      '.12............1..', '.125555555555551..', '.155555555555561..', '.155555555555661..',
      '..1666666666661...', '..1666666666661...', '...16666666661....', '....111111111.....',
      '........1.........', '........1.........', '.....1111111......', '..................',
    ],
    colours: [0, rgb(196, 214, 224), rgb(255, 230, 180), 0, 0, rgb(214, 118, 34), rgb(150, 62, 14), 0],
  },
  {
    bgTop: [8, 10, 36],
    bgBottom: [26, 20, 70],
    top: [70, 195, 255],
    bottom: [16, 70, 200],
    seeThrough: 0,
    foam: 0,
    surface: rgb(210, 245, 255),
    foamMid: 0,
    foamDark: 0,
    bubble: rgb(190, 240, 255),
    drop: rgb(90, 200, 255),
    dropShine: rgb(230, 250, 255),
    glass: [
      '..............44..', '.............4774.', '............344...', '111111111113111...',
      '.12555555553551...', '..125555555551....', '...1255555551.....', '....15555551......',
      '.....155551.......', '......1551........', '.......11.........', '.......11.........',
      '.......11.........', '.......11.........', '....11111111......', '..................',
    ],
    colours: [0, rgb(196, 214, 224), rgb(255, 255, 255), rgb(120, 80, 40), rgb(230, 30, 60), rgb(70, 195, 255), 0, rgb(255, 170, 180)],
  },
]

const GLASS_SCALE = 4
const GLASS_COLS = 18
const GLASS_ROWS = 16

const WHITE = rgb(255, 255, 255)
const FLASH = rgb(255, 214, 64)
const SHADOW = rgb(20, 10, 20)

function mix(a: readonly number[], b: readonly number[], t: number, n: number): number {
  return rgb(
    Math.floor((a[0]! * (n - t) + b[0]! * t) / n),
    Math.floor((a[1]! * (n - t) + b[1]! * t) / n),
    Math.floor((a[2]! * (n - t) + b[2]! * t) / n),
  )
}

/** fg over bg, `a` of 32 parts fg. */
function blend(bg: number, fg: number, a: number): number {
  const b = (bg | (bg << 16)) & 0x07e0f81f
  const f = (fg | (fg << 16)) & 0x07e0f81f
  const m = Math.floor((f * a + b * (32 - a)) / 32) & 0x07e0f81f
  return (m | (m >>> 16)) & 0xffff
}

const NUM_SCALE = 7
const DIGIT_STEP = 42
const FONT = [
  [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e],
  [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  [0x0e, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1f],
  [0x1f, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0e],
  [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02],
  [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e],
  [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e],
  [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
]

const SWAY_PX = [0, 4, 7, 10]
const SWAY_K = [0, 252, 298, 364]
const SWAY_MS = [1, 2600, 2000, 1500]
const BOB_PX = [0, 0, 3, 6]
const BOB_MS = 2900
const GHOST_ALPHA = [0, 11, 13, 15]
const GHOST_PX = [0, 5, 7, 10]
const GHOST_MS = [1, 3100, 2300, 1700]
const SPLIT_PX = [0, 0, 2, 3]
const VIGNETTE = [0, 0, 12, 22]

const phase = (t: number, period: number) => Math.floor(((t % period) * 256) / period)
const clampTo = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)

type Drop = { x: number; y: number; vx: number; vy: number; alive: boolean }
type Bubble = { x: number; y: number; vy: number }

export type Shots = {
  h: Int32Array
  v: Int32Array
  drops: Drop[]
  bubbles: Bubble[]
  rng: number
  steps: number
  tMs: number
  /** While tipped, the way it threw the liquid: -1 left, 1 right, and with a gyro 2 towards the top, -2 the bottom; 0 upright. */
  tilt: number
  count: number
  flashUntil: number
  drink: number
  turn: Turn
  /** The gentle lean it rocks with between tips. */
  rock: number
  /** From a gyro: the slope the surface settles at, tan x 256, + when the right side is lower; 0 without one. */
  lean: number
  /** From a gyro: how far the picture's top has dipped, tan x 256, + when it's lower. */
  rise: number
  /** How far the level has risen up the glass (1/256 px), and how fast. */
  shift: number
  shiftV: number
  /** A gyro has said: the liquid follows it. */
  gyro: boolean
}

// ---- The payload ----

/** Where the screen goes, which says which tilts count as a shot (firmware/main/imu_core.h). */
export type Place = 0 | 1 | 2 | 3
export const PLACES = ['flat', 'forehead', 'left', 'right'] as const
export type PlaceId = (typeof PLACES)[number]

export type ShotsPayload = { count: number; drink: number; turn: Turn; place: Place }

/** What a payload starts the screen on, or null if it isn't a shot counter. */
export function parseShots(p: Uint8Array): ShotsPayload | null {
  if (p.length < 12 || String.fromCharCode(...p.subarray(0, 4)) !== 'SHOT' || (p[4]! | (p[5]! << 8)) !== 1) return null
  return {
    count: clampTo(p[6]! | (p[7]! << 8), 0, SHOTS_MAX),
    drink: p.length >= 14 ? clampTo(p[12]!, 0, DRINKS.length - 1) : 0,
    turn: (p.length >= 14 ? p[13]! & 3 : 0) as Turn,
    place: (p.length >= 15 ? clampTo(p[14]!, 0, PLACES.length - 1) : 0) as Place,
  }
}

/** `sent` (seconds) makes every send new, so the screen starts from this count. */
export function packShots(count: number, sent = 0, drink = 0, turn: Turn = 0, place: Place = 0): Uint8Array {
  const out = new Uint8Array(SHOTS_PAYLOAD_BYTES)
  const view = new DataView(out.buffer)
  out.set([0x53, 0x48, 0x4f, 0x54])
  view.setUint16(4, 1, true)
  view.setUint16(6, clampCount(count), true)
  view.setUint32(8, sent >>> 0, true)
  out[12] = clampTo(drink, 0, DRINKS.length - 1)
  out[13] = turn & 3
  out[14] = clampTo(place, 0, PLACES.length - 1)
  return out
}

// ---- The liquid ----

function rnd(s: Shots, n: number): number {
  let x = s.rng
  x = (x ^ (x << 13)) >>> 0
  x = (x ^ (x >>> 17)) >>> 0
  x = (x ^ (x << 5)) >>> 0
  s.rng = x
  return x % n
}

export function clampCount(count: number): number {
  const n = Math.round(Number.isFinite(count) ? count : 0)
  return clampTo(n, 0, SHOTS_MAX)
}

const layout = (s: Shots) => LAYOUTS[s.turn & 1]!
export const shotsWidth = (s: Shots) => layout(s).w
export const shotsHeight = (s: Shots) => layout(s).h

const surface = (s: Shots, x: number) => layout(s).rest - (s.h[x >> 1]! >> 8) - (s.shift >> 8)
const target = (s: Shots, l: Layout, i: number) => ((s.gyro ? s.lean : s.tilt * l.slope) + s.rock) * (2 * i - (l.cols - 1))

function spawnDrop(s: Shots, col: number) {
  const d = s.drops.find((drop) => !drop.alive)
  if (!d) return
  const inward = col === 0 ? 1 : col === layout(s).cols - 1 ? -1 : rnd(s, 2) ? 1 : -1
  d.x = (col * 2 + 1) * 256
  d.y = (surface(s, col * 2) - 2) * 256
  d.vx = inward * (128 + rnd(s, 256))
  d.vy = -(512 + rnd(s, 768))
  d.alive = true
}

function newBubble(s: Shots, b: Bubble, top: number) {
  const l = layout(s)
  b.x = (2 + rnd(s, l.w - 4)) * 256
  b.y = (top + rnd(s, l.h - 2 - top)) * 256
  b.vy = -(40 + rnd(s, 80))
}

function pour(s: Shots) {
  s.h.fill(0)
  s.v.fill(0)
  for (const d of s.drops) Object.assign(d, { x: 0, y: 0, vx: 0, vy: 0, alive: false })
  for (const b of s.bubbles) newBubble(s, b, layout(s).rest + 10)
}

export function newShots(count: number, seed: number, drink = 0, turn: Turn = 0): Shots {
  const s: Shots = {
    h: new Int32Array(MAX_COLS),
    v: new Int32Array(MAX_COLS),
    drops: Array.from({ length: DROPS }, () => ({ x: 0, y: 0, vx: 0, vy: 0, alive: false })),
    bubbles: Array.from({ length: BUBBLES }, () => ({ x: 0, y: 0, vy: 0 })),
    rng: seed >>> 0 || 0x9e3779b9,
    steps: 0,
    tMs: 0,
    tilt: 0,
    count: clampCount(count),
    flashUntil: 0,
    drink: clampTo(drink, 0, DRINKS.length - 1),
    turn: (turn & 3) as Turn,
    rock: 0,
    lean: 0,
    rise: 0,
    shift: 0,
    shiftV: 0,
    gyro: false,
  }
  pour(s)
  return s
}

/** Another drink, or another way up. Turning between upright and sideways pours it afresh. */
export function setShotsLook(s: Shots, drink: number, turn: Turn) {
  const reshaped = ((turn ^ s.turn) & 1) !== 0
  s.drink = clampTo(drink, 0, DRINKS.length - 1)
  s.turn = (turn & 3) as Turn
  if (reshaped) {
    s.tilt = 0
    pour(s)
  }
}

/** 0 normal (0-2), 1 groggy (3-5), 2 stronger (6-7), 3 the most (8 and up). */
export function shotsLevel(count: number): 0 | 1 | 2 | 3 {
  return count >= 8 ? 3 : count >= 6 ? 2 : count >= 3 ? 1 : 0
}

function substep(s: Shots, l: Layout) {
  const n = l.cols
  const e = new Int32Array(n)
  const v = new Int32Array(n)
  for (let i = 0; i < n; i++) e[i] = s.h[i]! - target(s, l, i)
  for (let i = 0; i < n; i++) {
    const left = i > 0 ? e[i - 1]! : e[i]!
    const right = i < n - 1 ? e[i + 1]! : e[i]!
    s.v[i] = s.v[i]! + (((left + right - 2 * e[i]!) * WAVE) >> 8)
  }
  for (let i = 0; i < n; i++) {
    const left = i > 0 ? s.v[i - 1]! : s.v[i]!
    const right = i < n - 1 ? s.v[i + 1]! : s.v[i]!
    v[i] = s.v[i]! + ((left + right - 2 * s.v[i]!) >> 3)
  }
  for (let i = 0; i < n; i++) {
    s.v[i] = v[i]! - Math.trunc(v[i]! / 100)
    s.h[i] = s.h[i]! + s.v[i]!
  }
}

function step(s: Shots) {
  const l = layout(s)
  const n = l.cols
  s.rock = (l.rock * SIN[phase(s.tMs, ROCK_MS)]!) >> 8
  const goal = s.gyro && s.rise > 0 ? l.rise * (s.rise > 256 ? 256 : s.rise) : 0
  s.shiftV += ((goal - s.shift) * RISE_K) >> 8
  s.shiftV -= Math.trunc(s.shiftV / RISE_DAMP)
  s.shift += s.shiftV
  if (s.shift < 0) {
    s.shift = 0
    s.shiftV = 0
  } else if (s.shift > l.rest * 256) {
    s.shift = l.rest * 256
    s.shiftV = 0
  }
  for (let k = 0; k < l.substeps; k++) substep(s, l)
  let sum = 0
  for (let i = 0; i < n; i++) sum += s.h[i]! - target(s, l, i)
  const mean = Math.trunc(sum / n)
  for (let i = 0; i < n; i++) {
    const h = s.h[i]! - mean
    s.h[i] = h < l.hMin ? l.hMin : h > l.hMax ? l.hMax : h
  }
  s.steps++

  if (s.steps % 6 === 0) {
    const i = 2 + rnd(s, n - 4)
    const k = rnd(s, 161) - 80
    s.v[i] = s.v[i]! + 2 * k
    s.v[i - 1] = s.v[i - 1]! - k
    s.v[i + 1] = s.v[i + 1]! - k
  }
  for (let side = 0; side < 2; side++) {
    const col = side ? n - 1 : 0
    if (s.v[col]! > 260 && s.h[col]! > 20 * 256 && rnd(s, 4) === 0) spawnDrop(s, col)
  }
  for (const d of s.drops) {
    if (!d.alive) continue
    d.vy += GRAVITY
    d.x += d.vx
    d.y += d.vy
    const px = d.x >> 8
    const py = d.y >> 8
    if (px < 0 || px >= l.w || py >= l.h || (d.vy > 0 && py >= surface(s, px))) d.alive = false
  }
  s.bubbles.forEach((b, k) => {
    b.y += b.vy
    b.x += SIN[(s.steps * 4 + k * 37) & 255]! >> 2
    if (b.x < 2 * 256) b.x = 2 * 256
    if (b.x > (l.w - 3) * 256) b.x = (l.w - 3) * 256
    if (b.y >> 8 <= surface(s, b.x >> 8) + SIM_FOAM) newBubble(s, b, l.h - 62)
  })
  s.tMs += SHOTS_STEP_MS
}

/** Moves the liquid on to `tMs` (since it started), a step at a time. */
export function advanceShots(s: Shots, tMs: number) {
  if (tMs > s.tMs + 2000) s.tMs = tMs - 2000
  while (s.tMs + SHOTS_STEP_MS <= tMs) step(s)
}

/** Tipped (true), as the gyro counts one or the preview's button does, or back upright. True when it counted one. With a gyro it throws the liquid the way it was tipped. */
export function tiltShots(s: Shots, tilted: boolean): boolean {
  if (!tilted) {
    s.tilt = 0
    return false
  }
  if (s.tilt) return false
  const l = layout(s)
  if (s.gyro && Math.abs(s.rise) > Math.abs(s.lean)) {
    s.tilt = s.rise > 0 ? 2 : -2
    if (s.rise > 0) s.shiftV += Math.trunc((l.rise * 256) / 12)
    else {
      for (let i = 0; i < l.cols; i++) s.v[i] = s.v[i]! + l.push * (Math.abs(2 * i - (l.cols - 1)) - (l.cols >> 1))
    }
    for (let k = 0; k < 8; k++) spawnDrop(s, rnd(s, l.cols))
  } else {
    const dir = s.lean > 0 ? 1 : s.lean < 0 ? -1 : rnd(s, 2) ? 1 : -1
    s.tilt = dir
    for (let i = 0; i < l.cols; i++) s.v[i] = s.v[i]! + dir * l.push * (2 * i - (l.cols - 1))
    for (let k = 0; k < 8; k++) spawnDrop(s, dir > 0 ? l.cols - 1 : 0)
  }
  if (s.count < SHOTS_MAX) s.count++
  s.flashUntil = s.tMs + SHOTS_FLASH_MS
  return true
}

/**
 * From a gyro, every frame: the slope across the picture the surface settles at (tan x 256, -512..512,
 * + when the right side is lower), and the same for the picture's top (+ when it's lower: the liquid runs
 * up the glass). From the first call the liquid follows the gyro.
 */
export function leanShots(s: Shots, lean: number, rise = 0) {
  s.lean = clampTo(Math.trunc(lean), -512, 512)
  s.rise = clampTo(Math.trunc(rise), -512, 512)
  s.gyro = true
}

export function setShotsCount(s: Shots, count: number) {
  s.count = clampCount(count)
  s.flashUntil = s.tMs + SHOTS_FLASH_MS
}

// ---- Drawing ----

function drawDigits(s: Shots, l: Layout, y: number, row: Uint16Array, ox: number, oy: number, colour: number, bold: number) {
  const n = s.count >= 100 ? 3 : s.count >= 10 ? 2 : 1
  const digits: number[] = []
  for (let k = 0, v = s.count; k < n; k++, v = Math.floor(v / 10)) digits[n - 1 - k] = v % 10
  const x0 = l.numCx - Math.floor((n * DIGIT_STEP - (DIGIT_STEP - 5 * NUM_SCALE)) / 2) + ox
  for (let r = 0; r < 7; r++) {
    const ry = l.numY + oy + r * NUM_SCALE
    if (y < ry - bold || y >= ry + NUM_SCALE + bold) continue
    for (let k = 0; k < n; k++) {
      const bits = FONT[digits[k]!]![r]!
      for (let c = 0; c < 5; c++) {
        if (!(bits & (0x10 >> c))) continue
        const from = x0 + k * DIGIT_STEP + c * NUM_SCALE - bold
        const to = from + NUM_SCALE + 2 * bold
        for (let x = from < 0 ? 0 : from; x < to && x < l.w; x++) row[x] = colour
      }
    }
  }
}

function sceneRow(s: Shots, y: number, row: Uint16Array, surf: Int32Array) {
  const l = layout(s)
  const d = DRINK_LOOKS[s.drink]!
  const bg = mix(d.bgTop, d.bgBottom, y, l.h - 1)
  const shift = s.shift >> 8
  const span = l.h - 1 - (l.rest - 60)
  const top = l.rest - 60 - shift
  const band = y < top ? 0 : ((y - top) >> 3) << 3
  let liquid = mix(d.top, d.bottom, band > span ? span : band, span)
  if (d.seeThrough) liquid = blend(bg, liquid, 32 - d.seeThrough)
  for (let x = 0; x < l.w; x++) {
    const depth = y - surf[x]!
    let c = bg
    if (depth >= 0) {
      if (depth < 2) c = d.surface
      else if (depth < d.foam) c = depth >= 5 && ((x >> 1) + (y >> 1)) & 1 ? d.foamDark : d.foamMid
      else c = liquid
    }
    row[x] = c
  }
  if (d.bubble) {
    const below = d.foam > 2 ? d.foam : 2
    for (const b of s.bubbles) {
      const bx = b.x >> 8
      const by = b.y >> 8
      if ((y === by || y === by + 1) && by >= surf[bx]! + below) {
        row[bx] = d.bubble
        row[bx + 1] = d.bubble
      }
    }
  }
  for (const p of s.drops) {
    if (!p.alive) continue
    const dx = (p.x >> 8) - 1
    const dy = (p.y >> 8) - 1
    if (y < dy || y >= dy + 3) continue
    for (let x = dx; x < dx + 3; x++) {
      if (x >= 0 && x < l.w) row[x] = y === dy && x === dx ? d.dropShine : d.drop
    }
  }
  if (y >= l.glassY && y < l.glassY + GLASS_ROWS * GLASS_SCALE) {
    const line = d.glass[Math.floor((y - l.glassY) / GLASS_SCALE)]!
    for (let c = 0; c < GLASS_COLS; c++) {
      if (line[c] === '.') continue
      const colour = d.colours[Number(line[c])]!
      for (let x = l.glassX + c * GLASS_SCALE; x < l.glassX + (c + 1) * GLASS_SCALE; x++) row[x] = colour
    }
  }
  const bold = s.tMs < s.flashUntil ? 1 : 0
  let colour = WHITE
  if (bold) {
    const since = s.tMs + SHOTS_FLASH_MS - s.flashUntil
    colour = Math.floor(since / 120) & 1 ? WHITE : FLASH
  }
  drawDigits(s, l, y, row, 3, 3, SHADOW, bold)
  drawDigits(s, l, y, row, 0, 0, colour, bold)
}

function at(line: Uint16Array, x: number, w: number): number {
  return line[x < 0 ? 0 : x >= w ? w - 1 : x]!
}

function atSplit(line: Uint16Array, x: number, split: number, w: number): number {
  const c = at(line, x, w)
  if (!split) return c
  return (at(line, x + split, w) & 0xf800) | (c & 0x07e0) | (at(line, x - split, w) & 0x001f)
}

const clampRow = (y: number, rows: number) => (y < 0 ? 0 : y >= rows ? rows - 1 : y)

function edge(v: number, n: number): number {
  const d = 2 * v - (n - 1)
  return Math.floor((d * d * 64) / ((n - 1) * (n - 1)))
}

/**
 * Rows y0..y0+rows-1 of the picture as it stands, as RGB565, row after row. `scratch` holds
 * (rows + 2 * SHOTS_MARGIN) rows of shotsWidth() pixels.
 */
export function renderShots(s: Shots, y0: number, rows: number, out: Uint16Array, scratch: Uint16Array) {
  const l = layout(s)
  const w = l.w
  const surf = new Int32Array(w)
  for (let x = 0; x < w; x++) surf[x] = surface(s, x)
  const level = shotsLevel(s.count)
  if (level === 0) {
    for (let r = 0; r < rows; r++) sceneRow(s, y0 + r, out.subarray(r * w, (r + 1) * w), surf)
    return
  }
  const span = rows + 2 * SHOTS_MARGIN
  for (let r = 0; r < span; r++) {
    const y = y0 - SHOTS_MARGIN + r
    sceneRow(s, y < 0 ? 0 : y >= l.h ? l.h - 1 : y, scratch.subarray(r * w, (r + 1) * w), surf)
  }
  const t = s.tMs
  const sway = phase(t, SWAY_MS[level]!)
  const bob = (BOB_PX[level]! * SIN[phase(t, BOB_MS)]!) >> 8
  const ghost = phase(t, GHOST_MS[level]!)
  const gx = (GHOST_PX[level]! * SIN[(ghost + 64) & 255]!) >> 8
  const gy = (GHOST_PX[level]! * SIN[ghost]!) >> 8
  const alpha = GHOST_ALPHA[level]!
  const split = SPLIT_PX[level]!
  const vignette = VIGNETTE[level]!
  for (let r = 0; r < rows; r++) {
    const y = y0 + r
    const shift = (SWAY_PX[level]! * SIN[(sway + ((y * SWAY_K[level]!) >> 8)) & 255]!) >> 8
    const sy = r + SHOTS_MARGIN + bob
    const src = scratch.subarray(clampRow(sy, span) * w, (clampRow(sy, span) + 1) * w)
    const twin = scratch.subarray(clampRow(sy + gy, span) * w, (clampRow(sy + gy, span) + 1) * w)
    const ey = edge(y, l.h) - 24
    const base = r * w
    for (let x = 0; x < w; x++) {
      const sx = x - shift
      let c = atSplit(src, sx, split, w)
      if (alpha) {
        const g = atSplit(twin, sx + gx, split, w)
        if (g !== c) c = blend(c, g, alpha)
      }
      if (vignette) {
        const e = edge(x, w) + ey
        if (e > 0) {
          const dark = Math.floor((vignette * e) / 104)
          c = blend(0, c, 32 - (dark > vignette ? vignette : dark))
        }
      }
      out[base + x] = c
    }
  }
}

/** The whole picture as it stands, as RGBA for a canvas of shotsWidth() x shotsHeight(). */
export function shotsImage(s: Shots, into?: ImageData): ImageData {
  const w = shotsWidth(s)
  const h = shotsHeight(s)
  const frame = new Uint16Array(w * h)
  renderShots(s, 0, h, frame, new Uint16Array((h + 2 * SHOTS_MARGIN) * w))
  const image = into && into.width === w && into.height === h ? into : new ImageData(w, h)
  const data = image.data
  for (let i = 0; i < frame.length; i++) {
    const v = frame[i]!
    const r = (v >> 11) & 31
    const g = (v >> 5) & 63
    const b = v & 31
    data[i * 4] = (r << 3) | (r >> 2)
    data[i * 4 + 1] = (g << 2) | (g >> 4)
    data[i * 4 + 2] = (b << 3) | (b >> 2)
    data[i * 4 + 3] = 255
  }
  return image
}
