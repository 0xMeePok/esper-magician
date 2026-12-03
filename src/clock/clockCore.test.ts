// @vitest-environment node
/**
 * The preview and the screen agree on the digital clock: these tests compile the player's own C
 * (firmware/main/clock_core.c), draw the same times through it and through clockCore.ts, and
 * check every pixel matches. Skipped where there is no C compiler.
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { CLOCK_H, CLOCK_W, clockFaceAt, clockHeight, clockWidth, packClock, parseClock, renderClock, UNKNOWN_FACE, type ClockFace, type ClockTurn } from './clockCore.ts'

const firmware = join(process.cwd(), 'firmware')
const hasCompiler = spawnSync('cc', ['--version']).status === 0
const work = mkdtempSync(join(tmpdir(), 'esper-clock-'))
const host = join(work, 'clock_host')

beforeAll(() => {
  if (!hasCompiler) return
  execFileSync('cc', ['-O2', '-Wall', '-Werror', '-I', join(firmware, 'main'), join(firmware, 'test/clock_host.c'), join(firmware, 'main/clock_core.c'), '-o', host])
})

/** Local seconds since 1970 for a calendar time, as the screen counts it. */
const at = (y: number, m: number, d: number, h: number, min: number, s: number) => Date.UTC(y, m, d, h, min, s) / 1000

// [local seconds (-1: not told yet), 12-hour, separator on, how the screen stands]
const FACES: [number, boolean, boolean, ClockTurn][] = [
  [at(2026, 10, 30, 21, 7, 9), false, true, 0],
  [at(2026, 10, 30, 21, 7, 9), true, false, 0],
  [at(2026, 0, 1, 0, 0, 0), true, true, 0],
  [at(2027, 1, 28, 12, 59, 59), true, true, 0],
  [at(2028, 1, 29, 9, 5, 30), false, false, 0],
  [at(2026, 11, 31, 23, 59, 59), false, true, 0],
  [-1, false, true, 0],
  [at(2026, 10, 30, 21, 7, 9), false, true, 1],
  [at(2026, 10, 30, 9, 7, 9), true, true, 1],
  [-1, false, false, 1],
  [at(2026, 10, 30, 21, 7, 9), false, true, 2],
  [at(2027, 1, 28, 12, 59, 59), true, true, 3],
  [-1, true, true, 3],
]

/**
 * The clock as the person reads it, turned onto the upright screen: worked out here pixel by
 * pixel, apart from the player's own way of doing it in bands (clock_place).
 */
function onScreen(face: ClockFace, dots: boolean, turn: ClockTurn): Uint16Array {
  const w = clockWidth(turn)
  const h = clockHeight(turn)
  const picture = new Uint16Array(w * h)
  renderClock(face, dots, turn, 0, h, picture)
  const screen = new Uint16Array(CLOCK_W * CLOCK_H)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Turned left (pins on the right), the clock's top-left is the screen's top-right; and so on.
      const [sx, sy] = [[x, y], [CLOCK_W - 1 - y, x], [CLOCK_W - 1 - x, CLOCK_H - 1 - y], [y, CLOCK_H - 1 - x]][turn]!
      screen[sy! * CLOCK_W + sx!] = picture[y * w + x]!
    }
  }
  return screen
}

describe.skipIf(!hasCompiler)('the preview draws what the screen draws', () => {
  it('matches the screen pixel for pixel, and reads the same day and time', () => {
    const output = join(work, 'clock.raw')
    const run = spawnSync(host, [output, ...FACES.flatMap(([s, twelve, dots, turn]) => [String(s), twelve ? '1' : '0', dots ? '1' : '0', String(turn)])], {
      encoding: 'utf8',
    })
    expect(run.status).toBe(0)
    const screen = new Uint8Array(readFileSync(output))
    const faces = run.stdout.trim().split('\n').map((line) => JSON.parse(line) as Partial<ClockFace>)
    FACES.forEach(([s, twelve, dots, turn], index) => {
      const face = s < 0 ? UNKNOWN_FACE : clockFaceAt(s, twelve)
      const { known, hour, minute, second, weekday, day, month } = face
      expect(faces[index]).toEqual(s < 0 ? { known, hour: 0, minute: 0, second: 0, weekday: 0, day: 0, month: 0 } : { known, hour, minute, second, weekday, day, month })
      const bytes = new Uint8Array(onScreen(face, dots, turn).buffer)
      const theirs = screen.subarray(index * bytes.length, (index + 1) * bytes.length)
      const differs = bytes.findIndex((value, i) => value !== theirs[i])
      expect(differs, `face ${index} differs at byte ${differs}`).toBe(-1)
    })
  })
})

describe('the clock', () => {
  it('reads the day, date and time from the seconds', () => {
    expect(clockFaceAt(at(2026, 10, 30, 21, 7, 9), true)).toMatchObject({ hour: 21, minute: 7, second: 9, weekday: 1, day: 30, month: 10 })
    expect(clockFaceAt(at(2028, 1, 29, 0, 0, 0), false)).toMatchObject({ weekday: 2, day: 29, month: 1 })
  })

  it('packs the 12- or 24-hour choice, the time zone and how the screen stands', () => {
    expect(parseClock(packClock(true, 480, 1_800_000_000))).toEqual({ twelve: true, offsetMin: 480, turn: 0 })
    expect(parseClock(packClock(false, -300, 0, 3))).toEqual({ twelve: false, offsetMin: -300, turn: 3 })
    expect(parseClock(new Uint8Array(16))).toBeNull()
  })

  it('lies on its side when the screen does', () => {
    expect([clockWidth(0), clockHeight(0), clockWidth(1), clockHeight(1), clockWidth(2), clockWidth(3)]).toEqual([170, 320, 320, 170, 170, 320])
  })
})
