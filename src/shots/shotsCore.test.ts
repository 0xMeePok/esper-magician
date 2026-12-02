// @vitest-environment node
/**
 * The preview and the screen agree on the shot counter. These tests compile the player's own C
 * (firmware/main/shots_core.c) on this computer, play the same tilts, gyro leans, counts, drinks and turns
 * through it and through shotsCore.ts, and check every pixel of every frame matches, on the
 * screen's own rows. The turn is checked with the Text page's orientation maths, so "sideways"
 * means the same on both pages. Skipped where there is no C compiler.
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { apply, orientationMatrix } from '../text/geometry.ts'
import {
  advanceShots,
  leanShots,
  newShots,
  packShots,
  parseShots,
  renderShots,
  setShotsCount,
  setShotsLook,
  SHOTS_MARGIN,
  shotsHeight,
  shotsLevel,
  shotsWidth,
  tiltShots,
  type Shots,
  type Turn,
} from './shotsCore.ts'

const W = 170
const H = 320
const firmware = join(process.cwd(), 'firmware')
const hasCompiler = spawnSync('cc', ['--version']).status === 0
const work = mkdtempSync(join(tmpdir(), 'esper-shots-'))
const host = join(work, 'shots_host')

beforeAll(() => {
  if (!hasCompiler) return
  execFileSync('cc', ['-O2', '-I', join(firmware, 'main'), join(firmware, 'test/shots_host.c'), join(firmware, 'main/shots_core.c'), '-o', host])
})

type End = { count: number; level: number; t: number; tilt: number; counted: number; rng: number; drink: number; turn: number }

/** The picture as it stands, turned onto the screen's own rows the way the Text page turns designs. */
function onScreen(s: Shots): Uint8Array {
  const w = shotsWidth(s)
  const h = shotsHeight(s)
  const picture = new Uint16Array(w * h)
  renderShots(s, 0, h, picture, new Uint16Array((h + 2 * SHOTS_MARGIN) * w))
  const m = orientationMatrix((s.turn * 90) as 0 | 90 | 180 | 270, { width: w, height: h })
  const screen = new Uint16Array(W * H)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = apply(m, x + 0.5, y + 0.5)
      screen[Math.floor(p.y) * W + Math.floor(p.x)] = picture[y * w + x]!
    }
  }
  return new Uint8Array(screen.buffer)
}

/** Plays the steps the way shots_host does, returning its frames and end state. */
function playTs(count: number, seed: number, drink: number, turn: Turn, steps: string[]): { frames: Uint8Array; end: End } {
  const s = newShots(count, seed, drink, turn)
  const chunks: Uint8Array[] = []
  let counted = 0
  for (const step of steps) {
    if (step[0] === 'a') advanceShots(s, Number(step.slice(1)))
    else if (step[0] === 't') counted += tiltShots(s, step[1] === '1') ? 1 : 0
    else if (step[0] === 'g') {
      const [lean, rise] = step.slice(1).split(',').map(Number)
      leanShots(s, lean!, rise ?? 0)
    }
    else if (step[0] === 's') setShotsCount(s, Number(step.slice(1)))
    else if (step[0] === 'l') setShotsLook(s, Number(step[1]), Number(step[2]) as Turn)
    else if (step === 'f') chunks.push(onScreen(s))
  }
  const frames = new Uint8Array(chunks.reduce((n, chunk) => n + chunk.length, 0))
  chunks.reduce((at, chunk) => (frames.set(chunk, at), at + chunk.length), 0)
  return {
    frames,
    end: { count: s.count, level: shotsLevel(s.count), t: s.tMs, tilt: s.tilt, counted, rng: s.rng, drink: s.drink, turn: s.turn },
  }
}

function playC(name: string, count: number, seed: number, drink: number, turn: Turn, steps: string[]): { frames: Uint8Array; end: End } {
  const output = join(work, `${name}.raw`)
  const run = spawnSync(host, [output, String(count), String(seed), String(drink), String(turn), ...steps], { encoding: 'utf8' })
  if (run.status !== 0) throw new Error(run.stderr)
  return { frames: new Uint8Array(readFileSync(output)), end: JSON.parse(run.stdout) as End }
}

/** The first pixel that differs, for a readable failure. */
function firstDifference(a: Uint8Array, b: Uint8Array): string | null {
  if (a.length !== b.length) return `lengths ${a.length} and ${b.length}`
  for (let i = 0; i < a.length; i += 2) {
    if (a[i] !== b[i] || a[i + 1] !== b[i + 1]) {
      const pixel = i / 2
      const frame = Math.floor(pixel / (W * H))
      const at = pixel % (W * H)
      return `frame ${frame}, x ${at % W}, y ${Math.floor(at / W)}`
    }
  }
  return null
}

const PLAYS: { name: string; count: number; seed: number; drink: number; turn: Turn; steps: string[] }[] = [
  { name: 'calm beer', count: 1, seed: 7, drink: 0, turn: 0, steps: ['a1000', 'f', 'a1500', 't1', 'a1650', 'f', 'a2300', 'f', 't0', 'a2700', 'f', 'a3400', 'f'] },
  { name: 'groggy beer', count: 4, seed: 11, drink: 0, turn: 0, steps: ['a1200', 'f', 's7', 'a2600', 'f', 's9', 'a4300', 'f', 't1', 'a4450', 'f', 't0', 'a5000', 'f'] },
  { name: 'many tilts', count: 0, seed: 99, drink: 3, turn: 0, steps: ['t1', 'a300', 't0', 'a1100', 't1', 'a1300', 't1', 't0', 'a2100', 't1', 'a2200', 'f', 't0', 'a4000', 'f'] },
  { name: 'top of the range', count: 998, seed: 3, drink: 2, turn: 2, steps: ['a200', 't1', 'a900', 't0', 'a1500', 't1', 'a1700', 'f'] },
  { name: 'tequila sideways', count: 2, seed: 21, drink: 1, turn: 1, steps: ['a800', 'f', 't1', 'a1100', 'f', 's6', 'a1800', 'f', 't0', 's9', 'a2600', 'f'] },
  { name: 'cognac the other way', count: 5, seed: 8, drink: 2, turn: 3, steps: ['a900', 'f', 't1', 'a1200', 'f', 's12', 'a2000', 'f'] },
  { name: 'changing drink and turn', count: 3, seed: 5, drink: 0, turn: 0, steps: ['a600', 'f', 'l31', 'a1400', 'f', 'l12', 'a2000', 't1', 'a2300', 'f', 'l23', 'a3000', 'f'] },
  { name: 'long run', count: 6, seed: 12345, drink: 3, turn: 1, steps: ['a20000', 'f', 'a40000', 'f'] },
  // A gyro leans it part way, then tips it to the low side, then the other way.
  { name: 'leaning with a gyro', count: 2, seed: 31, drink: 0, turn: 0, steps: ['g90', 'a900', 'f', 'g-180', 'a1700', 'f', 'g-256', 't1', 'a2000', 'f', 't0', 'g40', 'a2800', 'f', 'g256', 't1', 'a3100', 'f'] },
  { name: 'leaning sideways', count: 7, seed: 4, drink: 1, turn: 3, steps: ['g-120,60', 'a1200', 'f', 'g300,40', 't1', 'a1500', 'f', 't0', 'g0', 'a2400', 'f'] },
  // Its top dipped, as if drinking it: the liquid runs up the glass, a tip that way throws it over the
  // rim, and it runs back down. Then a tip towards the bottom slams it down.
  { name: 'drinking it', count: 1, seed: 17, drink: 0, turn: 0, steps: ['g0,120', 'a900', 'f', 'g30,300', 't1', 'a1150', 'f', 'a1700', 'f', 't0', 'g0,0', 'a2300', 'f', 'g-20,-300', 't1', 'a2550', 'f', 't0', 'a3400', 'f'] },
  { name: 'drinking it sideways and groggy', count: 6, seed: 23, drink: 3, turn: 1, steps: ['g-40,200', 'a1000', 'f', 't1', 'a1300', 'f', 't0', 'g0,-50', 'a2200', 'f'] },
]

describe.skipIf(!hasCompiler)('the preview draws what the screen draws', () => {
  for (const play of PLAYS) {
    it(`matches pixel for pixel: ${play.name}`, () => {
      const c = playC(play.name.replace(/ /g, '-'), play.count, play.seed, play.drink, play.turn, play.steps)
      const ts = playTs(play.count, play.seed, play.drink, play.turn, play.steps)
      expect(ts.end).toEqual(c.end)
      expect(firstDifference(ts.frames, c.frames)).toBeNull()
    })
  }
})

describe('the shot counter', () => {
  it('counts one per tip, never past 999, and gets groggier as it goes', () => {
    const s = newShots(0, 1)
    expect(tiltShots(s, true)).toBe(true)
    expect(tiltShots(s, true)).toBe(false) // still tipped: no second count
    tiltShots(s, false)
    tiltShots(s, true)
    expect(s.count).toBe(2)
    expect([0, 2, 3, 5, 6, 7, 8, 10, 999].map(shotsLevel)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 3])
    setShotsCount(s, 999)
    tiltShots(s, false)
    tiltShots(s, true)
    expect(s.count).toBe(999)
    setShotsCount(s, 5000)
    expect(s.count).toBe(999)
    setShotsCount(s, -4)
    expect(s.count).toBe(0)
  })

  it('runs to the side a gyro says is lower, and leans with it short of a tip', () => {
    const left = newShots(0, 1)
    leanShots(left, -40)
    tiltShots(left, true)
    expect(left.tilt).toBe(-1)
    const right = newShots(0, 1)
    leanShots(right, 900) // kept to 63°
    expect(right.lean).toBe(512)
    tiltShots(right, true)
    expect(right.tilt).toBe(1)
    // Leaning right, the liquid settles lower on the left than leaning left does.
    const settled = (lean: number) => {
      const s = newShots(0, 1)
      leanShots(s, lean)
      advanceShots(s, 3000)
      return s.h[0]!
    }
    expect(settled(200)).toBeLessThan(settled(0))
    expect(settled(0)).toBeLessThan(settled(-200))
  })

  it('runs up the glass as its top dips, and a tip that way throws it up and over', () => {
    const s = newShots(0, 1)
    leanShots(s, 0, 256)
    advanceShots(s, 3000)
    expect(s.shift >> 8).toBeGreaterThan(100) // most of the 110 px it can run
    tiltShots(s, true)
    expect(s.tilt).toBe(2)
    leanShots(s, 0, 0)
    advanceShots(s, 6000)
    expect(s.shift >> 8).toBe(0) // back down
    // Tipped towards the bottom it stays put, and slams down.
    const down = newShots(0, 1)
    leanShots(down, 30, -300)
    tiltShots(down, true)
    expect([down.tilt, down.shift]).toEqual([-2, 0])
  })

  it('stands sideways as a wide glass, and keeps the count when turned or poured another drink', () => {
    const s = newShots(4, 1, 0, 0)
    expect([shotsWidth(s), shotsHeight(s)]).toEqual([170, 320])
    setShotsLook(s, 2, 1)
    expect([shotsWidth(s), shotsHeight(s), s.count, s.drink]).toEqual([320, 170, 4, 2])
    setShotsLook(s, 3, 2)
    expect([shotsWidth(s), shotsHeight(s), s.count, s.drink, s.turn]).toEqual([170, 320, 4, 3, 2])
  })

  it('packs the count, drink, turn and placement to start from, and reads them back', () => {
    expect(parseShots(packShots(42, 7, 2, 3, 2))).toEqual({ count: 42, drink: 2, turn: 3, place: 2 })
    expect(parseShots(packShots(1234))).toEqual({ count: 999, drink: 0, turn: 0, place: 0 })
    // Sent before there were placements: lying flat.
    expect(parseShots(packShots(3, 0, 1, 1, 3).subarray(0, 14))).toEqual({ count: 3, drink: 1, turn: 1, place: 0 })
    expect(parseShots(new Uint8Array(16))).toBeNull()
  })
})
