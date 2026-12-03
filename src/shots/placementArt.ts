/**
 * Little pixel-art scenes for the Shots page's placement picker: the screen (with its ESP32 and gyro
 * board behind it) lying flat, standing up, on someone's head and on a cup, each acting out the one tilt
 * that counts there as a shot. Drawn here, a pixel at a time, so they rotate with crisp pixels.
 */
import type { PlaceId, Turn } from './shotsCore.ts'

export const ART_W = 48
export const ART_H = 36
/** One go of the move: rest, tip, hold (with a "+1"), back, rest. */
export const ART_PERIOD_MS = 3200

type Rgb = readonly [number, number, number]

const PALETTE: Readonly<Record<string, Rgb>> = {
  k: [27, 31, 42], // outline
  d: [52, 58, 72], // the ESP32 board
  b: [22, 58, 102], // the screen's bezel
  s: [12, 16, 26], // the screen
  a: [246, 166, 35], // beer
  A: [208, 124, 16], // beer, further down
  w: [255, 244, 210], // foam
  W: [255, 255, 255],
  y: [255, 210, 63], // pins, and the +1
  t: [196, 140, 86], // table top
  T: [150, 102, 58], // table edge
  h: [244, 200, 162], // skin
  H: [214, 160, 122], // skin, shaded
  r: [96, 60, 38], // hair
  e: [27, 31, 42], // eye
  m: [200, 84, 80], // mouth
  p: [240, 156, 150], // cheek
  x: [64, 66, 78], // strap
  c: [196, 222, 238], // glass
  C: [150, 182, 204], // glass, shaded
  S: [92, 128, 176], // shirt
  n: [120, 124, 140], // stand
}

const SKY_TOP: Rgb = [236, 232, 248]
const SKY_BOTTOM: Rgb = [218, 212, 238]

// The screen from the front, upright, its pins along the bottom.
const DEVICE_FRONT = [
  'kkkkkkkkkk',
  'kbbbbbbbbk',
  'kbssssssbk',
  'kbsssWssbk',
  'kbssWWssbk',
  'kbsssWssbk',
  'kbsssWssbk',
  'kbssWWWsbk',
  'kbwwwwwwbk',
  'kbaaaaaabk',
  'kbaaaaaabk',
  'kbaAaaaabk',
  'kbAAAAAAbk',
  'kbbbbbbbbk',
  'kdydydydyk',
  'kkkkkkkkkk',
] as const

// Edge on, standing up, the screen facing right.
const DEVICE_SIDE = ['kkk', ...Array<string>(12).fill('dba'), 'kkk'] as const

// A head in profile facing right, the screen on a band across its forehead.
const HEAD = [
  '......rrrrr.......',
  '....rrrrrrrrr.....',
  '...rrrrrrrrrrr....',
  '..rrrrrrrrrrrrr...',
  '..rrrrrrrrrrrrrdba',
  '.rrrrrrrrrrhhhhdba',
  '.xxxxxxxxxxxxxxdba',
  '.rrrrrrhhhhhhhhdba',
  '.rrrrrhhhhhhhhhdba',
  '.rrrrhhhhhhhhhhdba',
  '.rrrrhhhhhhhhhhkkk',
  '.rrrHhhhhhhhehhh..',
  '.rrrHHhhhhhhhhhhh.',
  '..rrHhhhhhhhhhhhhh',
  '..rrhhhhhhhhpphhh.',
  '...rhhhhhhhhhhmm..',
  '....hhhhhhhhhhhh..',
  '.....hhhhhhhhhh...',
  '......hhhhhhh.....',
  '......hhhhh.......',
  '......hhhhh.......',
] as const

const SHOULDERS = ['...SSSSSSSSSSS...', '.SSSSSSSSSSSSSSS.', 'SSSSSSSSSSSSSSSSS'] as const

// A glass of beer with the screen strapped to its far side, facing out.
const CUP = [
  '....c........c..',
  'kkk.cwwwwwwwwc..',
  'abd.cwaaaaaaac..',
  'abd.caaaaaaaac..',
  'abdxxxxxxxxxxx..',
  'abd.caaaaaaaacCC',
  'abd.caaaaaaaac.C',
  'abd.caaaaaaaac.C',
  'abd.cAAAAAAAAcCC',
  'abdxxxxxxxxxxx..',
  'abd.cAAAAAAAAc..',
  'kkk.cAAAAAAAAc..',
  '....cAAAAAAAAc..',
  '.....cccccccc...',
] as const

const STAND = ['..n..', '.nnn.', 'nnnnn'] as const

const PLUS = ['.#.', '###', '.#.'] as const
const ONE = ['.#.', '##.', '.#.', '.#.', '###'] as const

type Canvas = { px: Uint8ClampedArray; w: number; h: number }

function put(c: Canvas, x: number, y: number, rgb: Rgb) {
  if (x < 0 || y < 0 || x >= c.w || y >= c.h) return
  const i = (y * c.w + x) * 4
  c.px[i] = rgb[0]
  c.px[i + 1] = rgb[1]
  c.px[i + 2] = rgb[2]
  c.px[i + 3] = 255
}

function sprite(c: Canvas, rows: readonly string[], x0: number, y0: number) {
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const rgb = PALETTE[row[x]!]
      if (rgb) put(c, x0 + x, y0 + y, rgb)
    }
  })
}

/**
 * Draws `rows` turned `degrees` clockwise about its point (px, py), which lands at (sx, sy) in the
 * scene. Each scene pixel takes the sprite pixel under its centre: nearest, so the pixels stay crisp.
 */
function turned(c: Canvas, rows: readonly string[], px: number, py: number, sx: number, sy: number, degrees: number) {
  const t = (degrees * Math.PI) / 180
  const cos = Math.cos(t)
  const sin = Math.sin(t)
  for (let y = 0; y < c.h; y++) {
    for (let x = 0; x < c.w; x++) {
      const dx = x + 0.5 - sx
      const dy = y + 0.5 - sy
      const u = Math.floor(px + cos * dx + sin * dy)
      const v = Math.floor(py - sin * dx + cos * dy)
      const row = rows[v]
      if (row === undefined || u < 0 || u >= row.length) continue
      const rgb = PALETTE[row[u]!]
      if (rgb) put(c, x, y, rgb)
    }
  }
}

function table(c: Canvas, top: number) {
  for (let x = 0; x < c.w; x++) {
    put(c, x, top, PALETTE.t!)
    put(c, x, top + 1, PALETTE.t!)
    for (let y = top + 2; y < c.h; y++) put(c, x, y, PALETTE.T!)
  }
}

function plusOne(c: Canvas, x: number, y: number) {
  for (const [dx, dy, colour] of [
    [1, 1, PALETTE.k!],
    [0, 0, PALETTE.y!],
  ] as const) {
    const glyph = (rows: readonly string[], gx: number, gy: number) =>
      rows.forEach((row, j) => [...row].forEach((ch, i) => ch === '#' && put(c, gx + i + dx, gy + j + dy, colour)))
    glyph(PLUS, x, y + 1)
    glyph(ONE, x + 4, y)
  }
}

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t))

/** How far through the move: 0 resting .. 1 fully tipped, whether the +1 shows, and which go this is. */
export function artPhase(tMs: number): { amount: number; counted: boolean; go: number } {
  const go = Math.floor(tMs / ART_PERIOD_MS)
  const t = tMs - go * ART_PERIOD_MS
  if (t < 900) return { amount: 0, counted: false, go }
  if (t < 1400) return { amount: ease((t - 900) / 500), counted: false, go }
  if (t < 2200) return { amount: 1, counted: true, go }
  if (t < 2700) return { amount: ease(1 - (t - 2200) / 500), counted: false, go }
  return { amount: 0, counted: false, go }
}

/**
 * One frame of a placement's scene, ART_W x ART_H, RGBA. `still` draws the tipped moment instead of
 * playing the move (for people who'd rather not see things move).
 */
export function placementFrame(place: PlaceId, turn: Turn, tMs: number, still = false, out?: Uint8ClampedArray): Uint8ClampedArray {
  const c: Canvas = { px: out ?? new Uint8ClampedArray(ART_W * ART_H * 4), w: ART_W, h: ART_H }
  for (let y = 0; y < ART_H; y++) {
    const k = y / (ART_H - 1)
    const rgb = SKY_TOP.map((v, i) => Math.round(v + (SKY_BOTTOM[i]! - v) * k)) as unknown as Rgb
    for (let x = 0; x < ART_W; x++) put(c, x, y, rgb)
  }
  const { amount, counted, go } = still ? { amount: 1, counted: true, go: 0 } : artPhase(tMs)
  const side = go % 2 === 0 ? 1 : -1 // lying flat or standing, it tips one way, then the other

  switch (place) {
    case 'flat': {
      table(c, 28)
      // Lying screen up; one end lifts as it's tipped like a glass.
      if (side > 0) turned(c, DEVICE_SIDE, 0, 0, 17, 28, -90 - 45 * amount)
      else turned(c, DEVICE_SIDE, 0, DEVICE_SIDE.length, 31, 28, -90 + 45 * amount)
      break
    }
    case 'standing': {
      table(c, 31)
      sprite(c, STAND, 22, 28)
      // On a stand, rocking to one side, then the other; turned the way the screen stands.
      const base = turn === 1 ? -90 : turn === 2 ? 180 : turn === 3 ? 90 : 0
      const foot: [number, number] =
        turn === 1 ? [0, 8] : turn === 2 ? [5, 0] : turn === 3 ? [10, 8] : [5, DEVICE_FRONT.length]
      turned(c, DEVICE_FRONT, foot[0], foot[1], 24.5, 28, base + 40 * side * amount)
      break
    }
    case 'head': {
      sprite(c, SHOULDERS, 14, 33)
      // Head back, as when knocking a shot back: the screen on the forehead faces up.
      turned(c, HEAD, 8.5, 20.5, 23.5, 33, -45 * amount)
      break
    }
    case 'cup': {
      table(c, 31)
      // Tipped over its far edge towards whoever's drinking.
      turned(c, CUP, 13.5, 14, 30.5, 31, 60 * amount)
      break
    }
  }
  if (counted) plusOne(c, 39, 3)
  return c.px
}
