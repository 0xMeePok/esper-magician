/**
 * Little pixel-art scenes for the Shots page's placement picker: the screen (with its ESP32 and gyro
 * board behind it) lying flat, on her forehead, and on the left or right side of her head, each
 * acting out the one tilt that counts there as a shot. Drawn here, a pixel at a time, so they rotate
 * with crisp pixels.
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
  y: [255, 210, 63], // pins, and the +1
  t: [196, 140, 86], // table top
  T: [150, 102, 58], // table edge
  r: [22, 18, 26], // black hair
  R: [70, 58, 86], // its sheen
  h: [244, 226, 222], // pale skin
  H: [214, 190, 192], // skin, shaded: cheekbones and jaw
  p: [236, 196, 200], // blush, high on the cheekbone
  e: [10, 8, 14], // eyeliner
  g: [18, 14, 22], // black eye
  W: [236, 232, 240], // the white of the eye
  l: [96, 24, 52], // plum lips
  L: [140, 44, 82], // their highlight
  c: [12, 10, 16], // choker
  z: [200, 204, 214], // silver: hairclip, earring
  Z: [130, 134, 150], // silver, shaded
  S: [30, 26, 36], // black top
  P: [84, 54, 104], // its purple neckline
}

const SKY_TOP: Rgb = [236, 232, 248]
const SKY_BOTTOM: Rgb = [218, 212, 238]

// Edge on, standing up, the screen facing right.
const DEVICE_SIDE = ['kkk', ...Array<string>(12).fill('dba'), 'kkk'] as const

// Her head in profile facing right: a black wolf cut with a choppy fringe and shaggy layers past the
// jaw, fox eyes in thick winged liner, high cheekbones, plum lips and a choker. The screen sits edge on
// against her forehead, held by a hairclip in the fringe.
const HEAD = [
  '....rrrrrrr.......',
  '..rrrrrRRrrrr.....',
  '.rrrrRRrrrrrrr....',
  '.rrrRrrrrrrrrzzz..',
  'rrrrrrrrrrrrrZrdba',
  'rrrrrrRrrrrrrrrdba',
  'rrrrrRrrrrrrrrrdba',
  'rrrrrrrrrrrrrrrdba',
  'rrrrrrrrrhrrrhrdba',
  'rrrrrrrhhehhhhhdba',
  'rrrrrrhhhheeeeekkk',
  'rrrrrHhhhhheWgehh.',
  '.rrrrHHhhhhhphhhh.',
  'rrrrrHHhhhhpphhhhh',
  'rrrrrhhHHhhhhhhhH.',
  '.rrrr.hhhhhhhhhlL.',
  '.rrrr.hhhhhhhhll..',
  'rrr...hhhhhhhhh...',
  'rrr...hhhhhhHH....',
  '.rr...ccccc.......',
  '......hhhhh.......',
] as const

// The same, with nothing on her forehead and a silver earring: the screen is clipped into her hair over
// the ear (sideHead), facing whoever's beside her.
const SIDE_HEAD = [
  '....rrrrrrr.......',
  '..rrrrrRRrrrr.....',
  '.rrrrRRrrrrrrr....',
  '.rrrRrrrrrrrrrr...',
  'rrrrrrrrrrrrrrrr..',
  'rrrrrrRrrrrrrrrrr.',
  'rrrrrRrrrrrrrrrrr.',
  'rrrrrrrrrrrrrrrrr.',
  'rrrrrrrrrhrrrhrrh.',
  'rrrrrrrhhehhhhhhh.',
  'rrrrrrhhhheeeeehh.',
  'rrrrrHhhhhheWgehh.',
  '.rrrrHHhhhhhphhhh.',
  'rrrrrHHzhhhpphhhhh',
  'rrrrrhhzHhhhhhhhH.',
  '.rrrr.hhhhhhhhhlL.',
  '.rrrr.hhhhhhhhll..',
  'rrr...hhhhhhhhh...',
  'rrr...hhhhhhHH....',
  '.rr...ccccc.......',
  '......hhhhh.......',
] as const

const SHOULDERS = ['...SSSSSSSSSSS...', '.SSSSSSPPPSSSSSS.', 'SSSSSSSSSSSSSSSSS'] as const

/**
 * The screen seen face on, small enough to wear: its pins along the edge the turn puts them on, and the
 * picture (a glass of beer) the right way up whichever way it's turned, as the player draws it.
 */
export function screenFace(turn: Turn): string[] {
  const sideways = turn % 2 === 1
  const w = sideways ? 11 : 8
  const h = sideways ? 8 : 11
  const rows = Array.from({ length: h }, () => Array<string>(w).fill('k'))
  // Inside the outline: the pin strip along one edge, the bezel round the rest, the picture within.
  let [left, top, right, bottom] = [1, 1, w - 2, h - 2]
  const pins = (x: number, y: number, k: number) => (rows[y]![x] = k % 2 === 0 ? 'd' : 'y')
  if (turn === 0) for (let x = left; x <= right; x++) pins(x, bottom, x - left)
  if (turn === 1) for (let y = top; y <= bottom; y++) pins(right, y, y - top)
  if (turn === 2) for (let x = left; x <= right; x++) pins(x, top, x - left)
  if (turn === 3) for (let y = top; y <= bottom; y++) pins(left, y, y - top)
  if (turn === 0) bottom--
  if (turn === 1) right--
  if (turn === 2) top++
  if (turn === 3) left++
  const tall = bottom - top - 1
  const foam = Math.max(1, tall - 4)
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const i = y - top - 1
      const edge = y === top || y === bottom || x === left || x === right
      rows[y]![x] = edge ? 'b' : i === tall - 1 ? 'A' : i > foam ? 'a' : i === foam ? 'w' : 's'
    }
  }
  return rows.map((row) => row.join(''))
}

/** `rows` with `over` laid on top at (x0, y0), where it has a pixel. */
function overlay(rows: readonly string[], over: readonly string[], x0: number, y0: number): string[] {
  return rows.map((row, y) =>
    [...row].map((ch, x) => {
      const o = over[y - y0]?.[x - x0]
      return o && o !== '.' ? o : ch
    }).join(''),
  )
}

/** Her head side on with the screen clipped in over her ear, facing the way `facing` says. */
function sideHead(facing: 'left' | 'right', turn: Turn): string[] {
  const face = screenFace(turn)
  const head = facing === 'right' ? [...SIDE_HEAD] : SIDE_HEAD.map((row) => [...row].reverse().join(''))
  // Over the ear, its middle a little behind the eye.
  const cx = facing === 'right' ? 7 : SIDE_HEAD[0].length - 1 - 7
  const cy = 8
  const x0 = cx - Math.floor(face[0]!.length / 2)
  const y0 = cy - Math.floor(face.length / 2)
  // A hairclip across its top edge, its teeth in her hair.
  const w = face[0]!.length
  const clip = ['z'.repeat(w - 3), `Z${'.'.repeat(w - 5)}Z`]
  return overlay(overlay(head, face, x0, y0), clip, x0 + 1, y0 - 2)
}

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
  const side = go % 2 === 0 ? 1 : -1 // lying flat, it tips one way, then the other

  switch (place) {
    case 'flat': {
      table(c, 28)
      // Lying screen up; one end lifts as it's tipped like a glass.
      if (side > 0) turned(c, DEVICE_SIDE, 0, 0, 17, 28, -90 - 45 * amount)
      else turned(c, DEVICE_SIDE, 0, DEVICE_SIDE.length, 31, 28, -90 + 45 * amount)
      break
    }
    case 'forehead': {
      sprite(c, SHOULDERS, 14, 33)
      // Head back, as when knocking a shot back: the screen on the forehead faces up.
      turned(c, HEAD, 8.5, 20.5, 23.5, 33, -45 * amount)
      break
    }
    case 'left':
    case 'right': {
      sprite(c, SHOULDERS, 14, 33)
      // Seen from beside you, the screen facing out: your head going back turns it in its own plane,
      // your face (on the left of the scene when it's on your left side) rising.
      const head = sideHead(place === 'right' ? 'right' : 'left', turn)
      const neck = place === 'right' ? 8.5 : SIDE_HEAD[0].length - 8.5
      turned(c, head, neck, 20.5, 23.5, 33, (place === 'right' ? -45 : 45) * amount)
      break
    }
  }
  if (counted) plusOne(c, 39, 3)
  return c.px
}
