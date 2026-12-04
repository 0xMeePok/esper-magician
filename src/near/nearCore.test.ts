// @vitest-environment node
/**
 * The preview and the screen agree on proximity: these tests compile the player's own C
 * (firmware/main/near_core.c), and check that its maths and every pixel it draws match nearCore.ts.
 * Skipped where there is no C compiler.
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import {
  NEAR_H,
  NEAR_W,
  ZONES,
  nearDbm,
  nearDefaultRef,
  nearDistanceCm,
  nearLabel,
  nearShared,
  nearSmooth,
  nearZoneFor,
  packNear,
  parseNear,
  renderNear,
  type NearView,
  type Zone,
} from './nearCore.ts'

const firmware = join(process.cwd(), 'firmware')
const hasCompiler = spawnSync('cc', ['--version']).status === 0
const work = mkdtempSync(join(tmpdir(), 'esper-near-'))
const host = join(work, 'near_host')

beforeAll(() => {
  if (!hasCompiler) return
  execFileSync('cc', ['-O2', '-Wall', '-Werror', '-I', join(firmware, 'main'), join(firmware, 'test/near_host.c'), join(firmware, 'main/near_core.c'), '-o', host])
})

const zone = (name: Zone) => ZONES.indexOf(name)

const VIEWS: NearView[] = [
  { own: 'ESPER-F5C0', pairing: false, items: [] },
  { own: 'Bar hub', pairing: true, items: [] },
  {
    own: 'Alex',
    pairing: false,
    items: [
      { name: 'Bar left', zone: 'here', cm: 21 },
      { name: 'Door', zone: 'close', cm: 151 },
      { name: 'Sam', zone: 'room', cm: 640 },
      { name: 'Kitchen', zone: 'far20', cm: 2500 },
      { name: 'Café ☕', zone: 'away', cm: 0 },
      { name: 'unseen', zone: 'unseen', cm: 0 },
    ],
  },
  {
    // More than the list holds, and readings just over and under the zone edges.
    own: 'a very long board name indeed',
    pairing: true,
    items: [
      { name: 'one', zone: 'here', cm: 49 },
      { name: 'two', zone: 'close', cm: 45 },
      { name: 'three', zone: 'close', cm: 320 },
      { name: 'four', zone: 'room', cm: 280 },
      { name: 'five', zone: 'room', cm: 1100 },
      { name: 'six', zone: 'far10', cm: 999 },
      { name: 'seven', zone: 'close', cm: 300 },
      { name: 'eight', zone: 'here', cm: 5 },
    ],
  },
  {
    // One in each far band, at their edges and in the middle.
    own: 'Hub',
    pairing: false,
    items: [
      { name: 'ten', zone: 'far10', cm: 1000 },
      { name: 'fifteen', zone: 'far10', cm: 1500 },
      { name: 'twenty', zone: 'far20', cm: 2999 },
      { name: 'thirty', zone: 'far30', cm: 3400 },
      { name: 'forty', zone: 'far40', cm: 9000 },
      { name: 'room', zone: 'room', cm: 999 },
    ],
  },
]

function viewArg(view: NearView): string {
  return [view.own, view.pairing ? '1' : '0', ...view.items.map((item) => `${item.name}:${zone(item.zone)}:${item.cm}`)].join('|')
}

describe.skipIf(!hasCompiler)('the preview draws what the screen draws', () => {
  it('matches the screen pixel for pixel', () => {
    const output = join(work, 'near.raw')
    execFileSync(host, ['draw', output, ...VIEWS.map(viewArg)])
    const screen = new Uint8Array(readFileSync(output))
    VIEWS.forEach((view, index) => {
      const frame = new Uint16Array(NEAR_W * NEAR_H)
      renderNear(view, 0, NEAR_H, frame)
      const bytes = new Uint8Array(frame.buffer)
      const theirs = screen.subarray(index * bytes.length, (index + 1) * bytes.length)
      const differs = bytes.findIndex((value, i) => value !== theirs[i])
      expect(differs, `view ${index} differs at pixel ${differs >> 1} (row ${Math.floor((differs >> 1) / NEAR_W)})`).toBe(-1)
    })
  })

  it('works out distances, zones, smoothing and labels the same way', () => {
    const asks: string[] = []
    const ours: string[] = []
    for (let rssi = -95; rssi <= -15; rssi += 3) {
      for (const ref of [-50, -42, -61]) {
        asks.push(`dist ${ref} ${rssi}`)
        ours.push(String(nearDistanceCm(ref, rssi)))
      }
    }
    for (const [mine, theirs] of [[0, 0], [0, 20], [20, 0], [20, 20], [55, 0], [-3, 20]] as const) {
      asks.push(`ref ${mine} ${theirs}`)
      ours.push(String(nearDefaultRef(mine, theirs)))
    }
    for (const cm of [10, 44, 49, 50, 56, 58, 250, 254, 300, 344, 346, 840, 850, 1000, 1149, 1151, 1690, 1710, 2000, 2299, 2301, 2540, 2560, 3000, 3449, 3451, 3390, 3410, 4000, 4601, 9999]) {
      for (const current of ZONES) {
        asks.push(`zone ${cm} ${zone(current)}`)
        ours.push(String(zone(nearZoneFor(cm, current))))
      }
    }
    for (const q of [-797, -792, -800, -808, -8, -7, 0, 9]) {
      asks.push(`dbm ${q} 0`)
      ours.push(String(nearDbm(q)))
    }
    for (const [q, rssi] of [[0, -40], [-640, -40], [-640, -80], [-1203, -31], [-5, -90], [-797, -50], [-803, -50]] as const) {
      asks.push(`smooth ${q} ${rssi}`)
      ours.push(String(nearSmooth(q, rssi)))
    }
    for (const [q, theirs] of [[0, 0], [0, -61], [-650, 0], [-650, -61], [-651, -44]] as const) {
      asks.push(`shared ${q} ${theirs}`)
      ours.push(String(nearShared(q, theirs)))
    }
    for (const [z, cm] of [
      ['here', 20],
      ['close', 54],
      ['close', 149],
      ['close', 155],
      ['room', 949],
      ['room', 995],
      ['room', 1100],
      ['far10', 1500],
      ['far20', 2500],
      ['far30', 3500],
      ['far40', 6000],
      ['away', 0],
      ['unseen', 0],
    ] as const) {
      asks.push(`label ${zone(z)} ${cm}`)
      ours.push(nearLabel({ zone: z, cm }))
    }
    const theirs = execFileSync(host, ['calc'], { input: asks.join('\n') + '\n', encoding: 'utf8' }).trim().split('\n')
    expect(theirs).toEqual(ours)
  })
})

describe('proximity', () => {
  it('counts 1 m at the reference reading, and ten times further for each 25 dB weaker', () => {
    expect(nearDistanceCm(-50, -50)).toBe(100)
    expect(nearDistanceCm(-50, -75)).toBe(1000)
    expect(nearDistanceCm(-50, -30)).toBe(16) // as close as it goes
    expect(nearDistanceCm(-50, -120)).toBe(10000) // as far as it goes
  })

  it("allows for a weak antenna until a pair is calibrated", () => {
    expect(nearDefaultRef(0, 0)).toBe(-50) // two DevKits
    expect(nearDefaultRef(0, 20)).toBe(-70) // a DevKit and a C3 Super Mini
    expect(nearDefaultRef(20, 0)).toBe(-70) // the same, seen from the C3
    expect(nearDistanceCm(nearDefaultRef(0, 20), -70)).toBe(100)
  })

  it('settles on a steady reading exactly, and rounds to the nearest dB', () => {
    let q = nearSmooth(0, -30)
    for (let i = 0; i < 40; i++) q = nearSmooth(q, -50)
    expect(q).toBe(-800)
    // Reading -50 after about 13 (seconds, one reading a second), well before that.
    q = nearSmooth(0, -30)
    for (let i = 0; i < 14; i++) q = nearSmooth(q, -50)
    expect(nearDbm(q)).toBe(-50)
    expect(nearDbm(-797)).toBe(-50)
    expect(nearDbm(-792)).toBe(-50) // -49.5: halves go away from zero
    expect(nearDbm(-791)).toBe(-49)
  })

  it('says whole metres up to 10 m, then only the 10 m band', () => {
    expect(nearLabel({ zone: 'close', cm: 60 })).toBe('~1M')
    expect(nearLabel({ zone: 'close', cm: 151 })).toBe('~2M')
    expect(nearLabel({ zone: 'room', cm: 640 })).toBe('~6M')
    expect(nearLabel({ zone: 'room', cm: 999 })).toBe('~10M')
    expect([1500, 2500, 3500, 6000].map((cm) => nearLabel({ zone: nearZoneFor(cm, 'unseen'), cm }))).toEqual([
      '10-20',
      '20-30',
      '30-40',
      '40M+',
    ])
  })

  it('needs a reading 15% past an edge to change zone, so it does not flicker', () => {
    expect(nearZoneFor(320, 'close')).toBe('close')
    expect(nearZoneFor(346, 'close')).toBe('room')
    expect(nearZoneFor(280, 'room')).toBe('room')
    expect(nearZoneFor(254, 'room')).toBe('close')
    // Coming back from away, it goes straight to where it is.
    expect(nearZoneFor(320, 'away')).toBe('room')
    // And between the far bands too.
    expect(nearZoneFor(2200, 'far10')).toBe('far10')
    expect(nearZoneFor(2400, 'far10')).toBe('far20')
    expect(nearZoneFor(3800, 'far40')).toBe('far40')
    expect(nearZoneFor(3300, 'far40')).toBe('far30')
  })

  it('packs the proximity screen for the media partition', () => {
    const payload = packNear()
    expect(new TextDecoder().decode(payload.subarray(0, 4))).toBe('NEAR')
    expect(parseNear(payload)).toBe(true)
    expect(parseNear(new Uint8Array(8))).toBe(false)
  })
})
