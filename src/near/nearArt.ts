/**
 * A wide pixel-art scene for the Proximity card: your board on the left, three linked ones each in
 * a lane to the right, drifting nearer and further. Each sends a blip back along its lane, and
 * your screen shows a bar per board, longer the nearer it is.
 */

export const NEAR_ART_W = 96
export const NEAR_ART_H = 40

type Rgb = readonly [number, number, number]

const SKY: Rgb = [11, 15, 28]
const BOARD: Rgb = [29, 59, 58]
const PINS: Rgb = [196, 170, 92]
const OFF: Rgb = [0, 0, 0]
const LANE: Rgb = [38, 46, 66]
const HERE: Rgb = [217, 242, 75]

/** The three linked boards: their colour, and how long each takes to wander out and back. */
export const NEAR_ART_FRIENDS: readonly { colour: Rgb; periodMs: number; phase: number }[] = [
  { colour: [246, 150, 190], periodMs: 7000, phase: 0 },
  { colour: [140, 200, 240], periodMs: 9000, phase: 2.1 },
  { colour: [190, 170, 250], periodMs: 11000, phase: 4.2 },
]

const LANES = [8, 20, 32] as const
const NEAREST_X = 22
const FURTHEST_X = 89
/** Closer than this counts as here: the lane lights up. */
const HERE_X = 34

/** Where friend `k` stands at `tMs`: 0 is right beside you, 1 as far as the card goes. */
export function nearArtDistance(k: number, tMs: number): number {
  const f = NEAR_ART_FRIENDS[k]!
  return 0.5 + 0.5 * Math.sin((2 * Math.PI * tMs) / f.periodMs + f.phase)
}

export function nearArtX(k: number, tMs: number): number {
  return Math.round(NEAREST_X + nearArtDistance(k, tMs) * (FURTHEST_X - NEAREST_X))
}

export function nearArtFrame(tMs: number, out = new Uint8ClampedArray(NEAR_ART_W * NEAR_ART_H * 4)): Uint8ClampedArray {
  const put = (x: number, y: number, [r, g, b]: Rgb) => {
    if (x < 0 || y < 0 || x >= NEAR_ART_W || y >= NEAR_ART_H) return
    const i = (y * NEAR_ART_W + x) * 4
    out[i] = r
    out[i + 1] = g
    out[i + 2] = b
    out[i + 3] = 255
  }
  const rect = (x: number, y: number, w: number, h: number, colour: Rgb) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i, y + j, colour)
  }
  const dim = (c: Rgb, k: number): Rgb => [
    Math.round(SKY[0] + (c[0] - SKY[0]) * k),
    Math.round(SKY[1] + (c[1] - SKY[1]) * k),
    Math.round(SKY[2] + (c[2] - SKY[2]) * k),
  ]

  rect(0, 0, NEAR_ART_W, NEAR_ART_H, SKY)

  // Your board, standing across all three lanes, a bar on its screen for each linked board.
  rect(2, 3, 14, 34, BOARD)
  for (let j = 5; j < 35; j += 2) put(14, j, PINS)
  rect(4, 5, 8, 30, OFF)

  NEAR_ART_FRIENDS.forEach((friend, k) => {
    const y = LANES[k]!
    const x = nearArtX(k, tMs)
    const here = x <= HERE_X

    // The lane: dotted, lit all the way when the board is right here.
    for (let i = NEAREST_X - 4; i < NEAR_ART_W - 2; i += 3) put(i, y, here && i < x ? dim(HERE, 0.8) : LANE)

    // A blip sent back from the board to yours, once a second.
    const blip = (tMs % 1000) / 1000
    const bx = Math.round(x - 3 - blip * (x - NEAREST_X + 2))
    put(bx, y, dim(friend.colour, 0.9))
    put(bx + 1, y, dim(friend.colour, 0.45))

    // The board: a little one, its screen in its colour.
    rect(x - 2, y - 4, 6, 9, BOARD)
    rect(x - 1, y - 3, 4, 5, friend.colour)
    put(x - 1, y + 3, PINS)
    put(x + 2, y + 3, PINS)

    // Its bar on your screen: full when it's beside you.
    const length = Math.max(1, Math.round(7 * (1 - nearArtDistance(k, tMs))))
    rect(5, y - 1, length, 3, here ? HERE : friend.colour)
  })
  return out
}
