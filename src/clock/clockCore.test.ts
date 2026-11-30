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
import { CLOCK_H, CLOCK_W, clockFaceAt, packClock, parseClock, renderClock, UNKNOWN_FACE, type ClockFace } from './clockCore.ts'

const firmware = join(process.cwd(), 'firmware')
const hasCompiler = spawnSync('cc', ['--version']).status === 0
const work = mkdtempSync(join(tmpdir(), 'esper-clock-'))
const host = join(work, 'clock_host')

beforeAll(() => {
  if (!hasCompiler) return
  execFileSync('cc', ['-O2', '-I', join(firmware, 'main'), join(firmware, 'test/clock_host.c'), join(firmware, 'main/clock_core.c'), '-o', host])
})

/** Local seconds since 1970 for a calendar time, as the screen counts it. */
const at = (y: number, m: number, d: number, h: number, min: number, s: number) => Date.UTC(y, m, d, h, min, s) / 1000

// [local seconds (-1: not told yet), 12-hour, separator on]
const FACES: [number, boolean, boolean][] = [
  [at(2026, 10, 30, 21, 7, 9), false, true],
  [at(2026, 10, 30, 21, 7, 9), true, false],
  [at(2026, 0, 1, 0, 0, 0), true, true],
  [at(2027, 1, 28, 12, 59, 59), true, true],
  [at(2028, 1, 29, 9, 5, 30), false, false],
  [at(2026, 11, 31, 23, 59, 59), false, true],
  [-1, false, true],
]

describe.skipIf(!hasCompiler)('the preview draws what the screen draws', () => {
  it('matches the screen pixel for pixel, and reads the same day and time', () => {
    const output = join(work, 'clock.raw')
    const run = spawnSync(host, [output, ...FACES.flatMap(([s, twelve, dots]) => [String(s), twelve ? '1' : '0', dots ? '1' : '0'])], {
      encoding: 'utf8',
    })
    expect(run.status).toBe(0)
    const screen = new Uint8Array(readFileSync(output))
    const faces = run.stdout.trim().split('\n').map((line) => JSON.parse(line) as Partial<ClockFace>)
    FACES.forEach(([s, twelve, dots], index) => {
      const face = s < 0 ? UNKNOWN_FACE : clockFaceAt(s, twelve)
      const { known, hour, minute, second, weekday, day, month } = face
      expect(faces[index]).toEqual(s < 0 ? { known, hour: 0, minute: 0, second: 0, weekday: 0, day: 0, month: 0 } : { known, hour, minute, second, weekday, day, month })
      const frame = new Uint16Array(CLOCK_W * CLOCK_H)
      renderClock(face, dots, 0, CLOCK_H, frame)
      const bytes = new Uint8Array(frame.buffer)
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

  it('packs the 12- or 24-hour choice and the time zone', () => {
    expect(parseClock(packClock(true, 480, 1_800_000_000))).toEqual({ twelve: true, offsetMin: 480 })
    expect(parseClock(packClock(false, -300, 0))).toEqual({ twelve: false, offsetMin: -300 })
    expect(parseClock(new Uint8Array(16))).toBeNull()
  })
})
