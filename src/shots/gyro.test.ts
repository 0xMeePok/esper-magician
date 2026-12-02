// @vitest-environment node
/**
 * The gyro maths the player runs for the shot counter (firmware/main/imu_core.c), compiled and
 * run on this computer: how far a reading is tipped from upright, and which side of the picture
 * it says is lower for each way the screen can stand. Skipped where there is no C compiler.
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'

const firmware = join(process.cwd(), 'firmware')
const hasCompiler = spawnSync('cc', ['--version']).status === 0
const host = join(mkdtempSync(join(tmpdir(), 'esper-imu-')), 'imu_host')

beforeAll(() => {
  if (!hasCompiler) return
  execFileSync('cc', ['-O2', '-Wall', '-Werror', '-I', join(firmware, 'main'), join(firmware, 'test/imu_host.c'), join(firmware, 'main/imu_core.c'), '-lm', '-o', host])
})

const ask = (lines: string[]) => execFileSync(host, { input: lines.join('\n') + '\n', encoding: 'utf8' }).trim().split('\n')

const G = 16384 // 1 g
const FLAT = `0 0 ${G}` // lying chip up, as on the breadboard
const sin = (deg: number) => Math.round(G * Math.sin((deg * Math.PI) / 180))
const cos = (deg: number) => Math.round(G * Math.cos((deg * Math.PI) / 180))

describe.skipIf(!hasCompiler)('the gyro, for the shot counter', () => {
  it('measures how far it is tipped from lying flat, and which side went down', () => {
    expect(
      ask([
        `tilt 0 0 ${G} ${FLAT} 0`, // flat
        `tilt 0 ${sin(30)} ${cos(30)} ${FLAT} 0`, // the screen's right side 30° down
        `tilt 0 ${-sin(30)} ${cos(30)} ${FLAT} 0`, // its left side
        `tilt ${sin(60)} 0 ${cos(60)} ${FLAT} 0`, // tipped 60° away from its pins: neither side lower
        `tilt 0 ${sin(50)} ${cos(50)} ${FLAT} 0`, // past a tip: as far as a tip leans
        `tilt 0 0 ${-G} ${FLAT} 0`, // upside down
      ]),
    ).toEqual(['0 0', '30 181', '30 -181', '60 0', '50 256', '180 0'])
  })

  it('knows which side of the picture is which, however the screen is turned', () => {
    // The same tip, towards the chip's +X (away from the screen's pins), for each turn.
    const tip = `${sin(30)} 0 ${cos(30)} ${FLAT}`
    expect(ask([`tilt ${tip} 0`, `tilt ${tip} 1`, `tilt ${tip} 2`, `tilt ${tip} 3`])).toEqual(['30 0', '30 181', '30 0', '30 -181'])
    // The right side down, upside down: the picture's left.
    expect(ask([`tilt 0 ${sin(30)} ${cos(30)} ${FLAT} 2`])).toEqual(['30 -181'])
  })

  it('takes whatever way it was set upright as upright', () => {
    expect(
      ask([
        `tilt ${G} 0 0 ${G} 0 0 0`, // standing up on the screen's pin edge, as set
        `tilt ${cos(20)} ${sin(20)} 0 ${G} 0 0 0`, // turned 20° so the right side dips
        `tilt 0 2000 16262 0 2000 16262 0`, // set upright leaning a little: that's level
      ]),
    ).toEqual(['0 0', '20 124', '0 0'])
  })

  it('ignores readings that are no use: falling, nothing read, or shaken past what it can measure', () => {
    expect(ask([`tilt 0 0 100 ${FLAT} 0`, `tilt 0 0 ${G} 0 0 0 0`, `tilt 32767 32767 0 ${FLAT} 0`, `tilt 0 ${G} ${G} ${FLAT} 0`])).toEqual([
      'none',
      'none',
      'none',
      '45 256', // 1.4 g: still fine
    ])
  })

  it('tips at 45°, and stands back up below 30°', () => {
    expect(ask(['tipped 44 0', 'tipped 45 0', 'tipped 31 1', 'tipped 30 1'])).toEqual(['0', '1', '1', '0'])
  })

  it('reads the chip’s registers and names it', () => {
    expect(ask(['unpack 40 00 FF 38 00 05 0C 80 FF FF 00 41 80 00'])).toEqual(['16384 -200 5 3200 -1 65 -32768'])
    expect(ask(['name 71', 'name 70', 'name 73', 'name 68', 'name 12'])).toEqual(['MPU-9250', 'MPU-6500', 'MPU-9255', 'MPU-6050', 'MPU (unknown kind)'])
  })
})
