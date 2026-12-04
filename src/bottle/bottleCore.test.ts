// @vitest-environment node
/**
 * The preview and the screen agree on Spin the Bottle: these tests compile the player's own C
 * (firmware/main/bottle_core.c), play the same twists, tips and website presses through it and
 * through bottleCore.ts, and check the game ends up the same and every pixel of every frame matches.
 * Skipped where there is no C compiler.
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { BUILT_IN_PROMPTS } from './decks.ts'
import {
  BOTTLE_H,
  BOTTLE_MAX_PROMPT,
  BOTTLE_NO_READING,
  BOTTLE_POINT_MS,
  BOTTLE_TURN,
  BOTTLE_TWIST_DPS,
  BOTTLE_W,
  bottleAngle,
  bottleChoose,
  bottleKey,
  bottlePhase,
  bottlePrompt,
  bottleName,
  bottleSlice,
  bottleSpin,
  bottleTick,
  newBottle,
  packBottle,
  parseBottle,
  promptText,
  renderBottle,
  type Bottle,
} from './bottleCore.ts'

const firmware = join(process.cwd(), 'firmware')
const hasCompiler = spawnSync('cc', ['--version']).status === 0
const work = mkdtempSync(join(tmpdir(), 'kybernetics-bottle-'))
const host = join(work, 'bottle_host')

beforeAll(() => {
  if (!hasCompiler) return
  execFileSync('cc', ['-O2', '-Wall', '-Werror', '-I', join(firmware, 'main'), join(firmware, 'test/bottle_host.c'), join(firmware, 'main/bottle_core.c'), '-o', host])
})

const of = (kind: 'truth' | 'dare') => BUILT_IN_PROMPTS.filter((deck) => deck.kind === kind).flatMap((deck) => deck.prompts)
const ALL = { truths: of('truth'), dares: of('dare') }
const LISTS: Record<string, { truths: string[]; dares: string[]; slices?: number; names?: string[] }> = {
  all: ALL,
  six: { ...ALL, slices: 6, names: ['Sam', 'Alex', '', 'Jo-Jo', 'Maximiliana', 'Kim'] },
  two: { ...ALL, slices: 2, names: ['Left team', 'Right team'] },
  twenty: { ...ALL, slices: 20, names: Array.from({ length: 20 }, (_, k) => (k % 3 ? `P${k}` : '')) },
  truths: { truths: ['Who here would you call at 3 a.m.?', 'A'.repeat(200)], dares: [] },
  dares: { truths: [], dares: ['Supercalifragilisticexpialidociously long word in a dare!'] },
  none: { truths: [], dares: [] },
}

/** Plays steps as bottle_host does (see firmware/test/bottle_host.c). */
function playTs(list: string, seed: number, steps: string[]): { frames: Uint8Array; end: Record<string, number> } {
  const l = LISTS[list]!
  const b = newBottle(parseBottle(packBottle(l.truths, l.dares, l.slices, l.names))!, seed)
  const chunks: Uint8Array[] = []
  let last = 0
  for (const step of steps) {
    const at = Number.parseInt(step.slice(1), 10)
    const [first, second] = (step.split(':')[1] ?? '').split(',')
    last = at
    if (step[0] === 't') bottleTick(b, at, first === 'n' || first === undefined ? BOTTLE_NO_READING : Number(first), second === undefined ? 0 : Number(second))
    else if (step[0] === 's') bottleSpin(b, at, first ? Number(first) : 50, second ? Number(second) : 0)
    else if (step[0] === 'c') bottleChoose(b, at, first === '1')
    else if (step[0] === 'f') {
      const frame = new Uint16Array(BOTTLE_W * BOTTLE_H)
      renderBottle(b, at, 0, BOTTLE_H, frame)
      chunks.push(new Uint8Array(frame.buffer))
    }
  }
  const frames = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0))
  chunks.reduce((at, c) => (frames.set(c, at), at + c.length), 0)
  return {
    frames,
    end: {
      phase: b.phase,
      angle: bottleAngle(b, last),
      slice: bottleSlice(b, last),
      prompt: b.prompt,
      spins: b.spins,
      truthDealt: b.truthDealt,
      dareDealt: b.dareDealt,
      gyro: b.gyro ? 1 : 0,
      rng: b.rng,
      key: bottleKey(b, last),
    },
  }
}

function playC(name: string, list: string, seed: number, steps: string[]) {
  const payload = join(work, `${name}.bin`)
  const l = LISTS[list]!
  writeFileSync(payload, packBottle(l.truths, l.dares, l.slices, l.names))
  const output = join(work, `${name}.raw`)
  const run = spawnSync(host, [payload, output, String(seed), ...steps], { encoding: 'utf8' })
  if (run.status !== 0) throw new Error(run.stderr)
  return { frames: new Uint8Array(readFileSync(output)), end: JSON.parse(run.stdout) as Record<string, number> }
}

function firstDifference(a: Uint8Array, b: Uint8Array): string | null {
  if (a.length !== b.length) return `lengths ${a.length} and ${b.length}`
  for (let i = 0; i < a.length; i += 2) {
    if (a[i] !== b[i] || a[i + 1] !== b[i + 1]) {
      const pixel = i / 2
      const at = pixel % (BOTTLE_W * BOTTLE_H)
      return `frame ${Math.floor(pixel / (BOTTLE_W * BOTTLE_H))}, x ${at % BOTTLE_W}, y ${Math.floor(at / BOTTLE_W)}`
    }
  }
  return null
}

/** Lying still on the table from `from` for `ms`, a reading every 100 ms. */
const still = (from: number, ms: number, tilt = 0) => Array.from({ length: ms / 100 + 1 }, (_, k) => `t${from + k * 100}:0,${tilt}`)
/** Frames every `every` ms from `from` for `ms`. */
const frames = (from: number, ms: number, every: number) => Array.from({ length: ms / every + 1 }, (_, k) => `f${from + k * every}`)

const PLAYS: { name: string; list: string; seed: number; steps: string[] }[] = [
  {
    name: 'spun from the website with no gyro: it spins, points, asks, and deals a dare then a truth',
    list: 'all',
    seed: 1,
    steps: ['t0:n', 'f0', 's100:50,0', ...frames(150, 6000, 333), 't7000:n', 'f7000', 't7100:n', 'f7100', 't8700:n', 'f8700', 'c8800:1', 'f8800', 'c9000:0', 'f9000'],
  },
  {
    name: 'twisted on the table, then tilted away for a dare and towards for a truth after another twist',
    list: 'all',
    seed: 7,
    steps: [
      ...still(0, 300), 'f300', 't400:-420', 'f400', 't500:-500', 't600:20', ...frames(700, 5400, 450).flatMap((f) => [`t${f.slice(1)}:5`, f]),
      ...still(6200, 2000), 'f8200', 't8300:0,40', 't8400:0,40', 't8500:0,40', 'f8500', // tipped right: a dare
      't9000:300', 't9100:0', ...still(9200, 7000), 'f16200', 't16300:0,-40', 't16500:0,-40', 'f16500', // spun again; tipped left: a truth
    ],
  },
  {
    name: 'moves that do not count: a slow turn, a twist while spinning, a tip before it lay level, too short a tip',
    list: 'all',
    seed: 3,
    steps: [
      't0:100', 't100:140', 'f100', 't200:200', 't300:400', 'f300', 't1000:30', 't1100:-500', 'f1100', ...still(8000, 1700, 45), 'f9700',
      't9800:0,0', 't9900:0,-40', 't10000:0,0', 't10100:0,40', 'f10100',
    ],
  },
  {
    name: 'only truths: straight to one, with a word too long for a line',
    list: 'truths',
    seed: 11,
    steps: ['s0:100,1', ...still(100, 9000), 'f9100', 'c9200:0', 'f9200', 'c9300:1', 'f9300'],
  },
  {
    name: 'only dares, spun the other way',
    list: 'dares',
    seed: 5,
    steps: ['s0:0,-1', 'f1000', ...still(100, 5000), 'f5100', ...still(5200, 1600), 'f6800'],
  },
  {
    name: 'six named slices: it lights up whoever it stops on, and names them',
    list: 'six',
    seed: 21,
    steps: ['t0:0', 'f0', 's100:60,1', 'f1500', ...still(200, 6000), 'f6200', 'f6300', ...still(6400, 1500), 'f7900', 't8000:0,-40', 't8200:0,-40', 'f8200', 'c8300:1', 'f8300'],
  },
  {
    name: 'two slices, spun from the website',
    list: 'two',
    seed: 4,
    steps: ['s0:20,-1', ...still(100, 7500), 'f7600', 'c7700:0', 'f7700'],
  },
  {
    name: 'twenty slices, some unnamed',
    list: 'twenty',
    seed: 13,
    steps: ['t0:n', 'f0', 's100:90,0', 'f2000', 't9000:n', 'f9000', 't10600:n', 'f10600'],
  },
  {
    name: 'just the bottle',
    list: 'none',
    seed: 9,
    steps: ['s0:30', ...still(100, 8000), 'f8100', 't8200:-300', 'f8300'],
  },
]

describe.skipIf(!hasCompiler)('the preview plays and draws what the screen does', () => {
  for (const play of PLAYS) {
    it(`matches pixel for pixel: ${play.name}`, () => {
      const c = playC(play.name.replace(/[^a-z]+/gi, '-').slice(0, 60), play.list, play.seed, play.steps)
      const ts = playTs(play.list, play.seed, play.steps)
      expect(ts.end).toEqual(c.end)
      expect(firstDifference(ts.frames, c.frames)).toBeNull()
    })
  }
})

describe('Spin the Bottle', () => {
  it('has truths and dares the screen can show, family and 18+', () => {
    for (const deck of BUILT_IN_PROMPTS) {
      expect(deck.prompts.length).toBeGreaterThanOrEqual(30)
      for (const prompt of deck.prompts) {
        const shown = promptText(prompt)
        // Nothing dropped but accents and the like: every letter, digit and mark makes it.
        expect(shown.replace(/[^A-Z0-9]/g, '')).toBe(prompt.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().replace(/[^A-Z0-9]/g, ''))
        expect(shown.length).toBeLessThanOrEqual(BOTTLE_MAX_PROMPT)
      }
    }
    expect(BUILT_IN_PROMPTS.map((deck) => `${deck.kind} ${deck.rating}`).sort()).toEqual(['dare adult', 'dare family', 'truth adult', 'truth family'])
  })

  it('packs the lists and reads them back', () => {
    const d = parseBottle(packBottle(['Who’s your crush?', '☕', ' '], ['Sing!']))!
    expect([d.truths, d.dares, d.slices]).toEqual([1, 1, 0])
    const named = newBottle(parseBottle(packBottle([], [], 3, ['Zoë', '', 'A really long name here']))!, 1)
    expect([0, 1, 2].map((k) => bottleName(named, k))).toEqual(['ZOE', '2', 'A REALLY LON'])
    expect(parseBottle(packBottle([], [], 1))!.slices).toBe(0) // one slice is none
    expect(parseBottle(packBottle([], [], 40))!.slices).toBe(20)
    expect(parseBottle(packBottle(ALL.truths, ALL.dares))).not.toBeNull()
    expect(parseBottle(new Uint8Array(20))).toBeNull()
  })

  it('spins, slows to a stop, asks, and deals without repeating until all are shown', () => {
    const b: Bottle = newBottle(parseBottle(packBottle(['One', 'Two', 'Three'], ['Dare']))!, 2)
    const start = bottleAngle(b, 0)
    bottleSpin(b, 0)
    expect(bottlePhase(b)).toBe('spin')
    expect(bottleAngle(b, 500)).not.toBe(start)
    bottleTick(b, 10000, BOTTLE_NO_READING)
    expect(bottlePhase(b)).toBe('point')
    bottleTick(b, 10000 + BOTTLE_POINT_MS, BOTTLE_NO_READING)
    expect(bottlePhase(b)).toBe('choose')
    const seen = new Set<string>()
    for (let k = 0; k < 3; k++) {
      bottleChoose(b, 12000 + k, false)
      seen.add(bottlePrompt(b)!)
    }
    expect([...seen].sort()).toEqual(['ONE', 'THREE', 'TWO'])
    bottleChoose(b, 13000, true)
    expect([bottlePhase(b), bottlePrompt(b)]).toEqual(['dare', 'DARE'])
  })

  it('spins further the harder it is twisted, a 20th of a turn at the least', () => {
    /** How far it goes round (in turns) after a flick that reads these speeds, 33 ms apart. */
    const turns = (readings: number[], seed: number) => {
      const b = newBottle(parseBottle(packBottle(['One'], ['Dare']))!, seed)
      bottleTick(b, 0, 0)
      readings.forEach((dps, k) => bottleTick(b, 33 * (k + 1), dps))
      expect(bottlePhase(b)).toBe('spin')
      let now = 33 * readings.length
      let last = bottleAngle(b, now)
      let gone = 0
      while (bottlePhase(b) === 'spin') {
        now += 10
        bottleTick(b, now, 0)
        const angle = bottleAngle(b, now)
        const step = Math.abs(angle - last)
        gone += Math.min(step, BOTTLE_TURN - step)
        last = angle
      }
      return gone / BOTTLE_TURN
    }
    for (let seed = 1; seed <= 20; seed++) {
      const soft = turns([BOTTLE_TWIST_DPS, 0], seed)
      expect(soft).toBeGreaterThanOrEqual(1 / 20)
      expect(soft).toBeLessThan(1 / 20 * 1.3)
      const middling = turns([300, 0], seed)
      // A flick is still speeding up when it first counts: its fastest is what spins it.
      const hard = turns([200, 480, 400, 0], seed)
      expect(middling).toBeGreaterThan(soft)
      expect(hard).toBeGreaterThan(middling)
      expect(hard).toBeGreaterThanOrEqual(8)
    }
  })

  it('cuts the table into slices clockwise from the top, and knows which it points to', () => {
    const b = newBottle(parseBottle(packBottle([], [], 4, ['N', 'E', 'S', 'W']))!, 1)
    for (const [angle, name] of [[100, 'N'], [1100, 'E'], [2100, 'S'], [3100, 'W'], [4000, 'W']] as const) {
      b.angle = angle
      expect(bottleName(b, bottleSlice(b, 0))).toBe(name)
    }
    // Just right of straight up from the middle is the first slice; just left of straight down, the third.
    expect(b.wedge[20 * 34 + 17]).toBe(0)
    expect(b.wedge[44 * 34 + 16]).toBe(2)
    expect(b.wedge[2 * 34 + 17]).toBe(255) // off the table
  })

  it('takes tilting towards you (top edge up) as truth and away (top edge down) as dare', () => {
    const deck = parseBottle(packBottle(['T'], ['D']))!
    for (const [tilt, kind] of [[-40, 'truth'], [40, 'dare']] as const) {
      const b = newBottle(deck, 3)
      bottleSpin(b, 0)
      bottleTick(b, 10000, 0)
      bottleTick(b, 12000, 0)
      expect(bottlePhase(b)).toBe('choose')
      bottleTick(b, 12050, 0) // lying level first
      bottleTick(b, 12100, 0, tilt)
      bottleTick(b, 12300, 0, tilt)
      expect(bottlePhase(b)).toBe(kind)
    }
  })
})
