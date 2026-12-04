/**
 * A little pixel-art scene for the Boards card: the board that's plugged in sends a picture out by
 * radio, and each of the others shows it as the wave reaches it. Drawn a pixel at a time, like
 * the Shots page's placement pictures.
 */

export const CAST_W = 72
export const CAST_H = 40
/** One picture sent and shown everywhere, then the next. */
export const CAST_PERIOD_MS = 2600

type Rgb = readonly [number, number, number]

const SKY: Rgb = [11, 15, 28]
const BOARD: Rgb = [29, 59, 58]
const PINS: Rgb = [196, 170, 92]
const OFF: Rgb = [0, 0, 0]
const CABLE: Rgb = [120, 118, 112]
const LED: Rgb = [217, 242, 75]
const WAVE: Rgb = [217, 242, 75]

/** A board: 12 wide, 20 tall, its screen 8 by 14 inside. */
const BOARD_W = 12
const BOARD_H = 20
const SCREEN_X = 2
const SCREEN_Y = 2
const SCREEN_W = 8
const SCREEN_H = 14
const TOP = 12

/** Where each board stands: the first is plugged in and sends. */
export const CAST_BOARDS = [4, 30, 44, 58] as const
/** Where the waves start: the plugged-in board's aerial. */
const AERIAL = { x: CAST_BOARDS[0] + BOARD_W - 2, y: TOP - 2 }
const WAVE_FROM_MS = 250
const WAVE_PX_PER_MS = 0.07

/** Seven by seven pictures, a letter a colour; '.' shows the screen's own colour. */
const PICTURES: readonly { back: Rgb; rows: readonly string[]; colours: Record<string, Rgb> }[] = [
  {
    back: [58, 16, 40],
    colours: { p: [246, 120, 170] },
    rows: ['.pp.pp.', 'ppppppp', 'ppppppp', '.ppppp.', '..ppp..', '...p...', '.......'],
  },
  {
    back: [20, 28, 60],
    colours: { y: [250, 214, 70], k: [40, 30, 10] },
    rows: ['.yyyyy.', 'yyyyyyy', 'ykyyyky', 'yyyyyyy', 'ykyyyky', 'yykkkyy', '.yyyyy.'],
  },
  {
    back: [16, 40, 36],
    colours: { w: [236, 244, 200] },
    rows: ['...w...', '...w...', 'wwwwwww', '.wwwww.', '..www..', '.ww.ww.', 'w.....w'],
  },
]

/** The picture on board `k` at time `tMs`, as an index into PICTURES. */
export function castPicture(k: number, tMs: number): number {
  const cycle = Math.floor(tMs / CAST_PERIOD_MS)
  const at = tMs - cycle * CAST_PERIOD_MS
  const now = cycle % PICTURES.length
  if (k === 0) return now
  const before = (now + PICTURES.length - 1) % PICTURES.length
  return at >= arrivesAt(k) ? now : before
}

/** When, into each picture's turn, the wave reaches board `k`. */
function arrivesAt(k: number): number {
  const x = CAST_BOARDS[k]! + SCREEN_X + SCREEN_W / 2
  const y = TOP + SCREEN_Y + SCREEN_H / 2
  return WAVE_FROM_MS + Math.hypot(x - AERIAL.x, y - AERIAL.y) / WAVE_PX_PER_MS
}

export function castFrame(tMs: number, out = new Uint8ClampedArray(CAST_W * CAST_H * 4)): Uint8ClampedArray {
  const put = (x: number, y: number, [r, g, b]: Rgb) => {
    if (x < 0 || y < 0 || x >= CAST_W || y >= CAST_H) return
    const i = (y * CAST_W + x) * 4
    out[i] = r
    out[i + 1] = g
    out[i + 2] = b
    out[i + 3] = 255
  }
  const rect = (x: number, y: number, w: number, h: number, colour: Rgb) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i, y + j, colour)
  }

  rect(0, 0, CAST_W, CAST_H, SKY)
  const at = tMs % CAST_PERIOD_MS

  // The waves: three rings going out to the right of the aerial.
  for (let ring = 0; ring < 3; ring++) {
    const r = (at - WAVE_FROM_MS) * WAVE_PX_PER_MS - ring * 5
    if (r < 2 || r > 66) continue
    const fade = 1 - r / 70
    const colour: Rgb = [
      Math.round(SKY[0] + (WAVE[0] - SKY[0]) * fade),
      Math.round(SKY[1] + (WAVE[1] - SKY[1]) * fade),
      Math.round(SKY[2] + (WAVE[2] - SKY[2]) * fade),
    ]
    for (let a = -70; a <= 70; a += 2) {
      const rad = (a * Math.PI) / 180
      put(Math.round(AERIAL.x + r * Math.cos(rad)), Math.round(AERIAL.y + r * Math.sin(rad)), colour)
    }
  }

  CAST_BOARDS.forEach((x, k) => {
    rect(x, TOP, BOARD_W, BOARD_H, BOARD)
    // Pins along the bottom edge.
    for (let i = 1; i < BOARD_W - 1; i += 2) put(x + i, TOP + BOARD_H - 2, PINS)
    // The screen, showing the picture it has.
    const picture = PICTURES[castPicture(k, tMs)]!
    rect(x + SCREEN_X, TOP + SCREEN_Y, SCREEN_W, SCREEN_H, OFF)
    rect(x + SCREEN_X, TOP + SCREEN_Y, SCREEN_W, SCREEN_H, picture.back)
    picture.rows.forEach((row, j) => {
      ;[...row].forEach((c, i) => {
        const colour = picture.colours[c]
        if (colour) put(x + SCREEN_X + i, TOP + SCREEN_Y + 4 + j, colour)
      })
    })
  })

  // The plugged-in board: its aerial, a light that blinks as it sends, and the cable down.
  const hub = CAST_BOARDS[0]
  rect(AERIAL.x, AERIAL.y, 1, 2, PINS)
  if (at >= WAVE_FROM_MS && at < WAVE_FROM_MS + 900 && Math.floor(at / 120) % 2 === 0) put(hub + 1, TOP + 1, LED)
  rect(hub + 5, TOP + BOARD_H, 2, CAST_H - TOP - BOARD_H, CABLE)
  return out
}
