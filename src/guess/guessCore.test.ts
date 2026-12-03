// @vitest-environment node
/**
 * The preview and the screen agree on Forehead: these tests compile the player's own C
 * (firmware/main/guess_core.c), play the same tips and tilts through it and through
 * guessCore.ts, and check the game ends up the same and every pixel of every frame matches.
 * Skipped where there is no C compiler.
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { BUILT_IN_DECKS } from './decks.ts'
import {
  GUESS_H,
  GUESS_MAX_WORD,
  GUESS_NO_FACING,
  GUESS_W,
  deckName,
  deckWord,
  guessKey,
  guessPhase,
  guessResult,
  guessTick,
  newGuess,
  packGuess,
  parseGuess,
  renderGuess,
  screenText,
  type Guess,
  type GuessSet,
} from './guessCore.ts'

const firmware = join(process.cwd(), 'firmware')
const hasCompiler = spawnSync('cc', ['--version']).status === 0
const work = mkdtempSync(join(tmpdir(), 'esper-guess-'))
const host = join(work, 'guess_host')

beforeAll(() => {
  if (!hasCompiler) return
  execFileSync('cc', ['-O2', '-Wall', '-Werror', '-I', join(firmware, 'main'), join(firmware, 'test/guess_host.c'), join(firmware, 'main/guess_core.c'), '-o', host])
})

const SET: GuessSet = {
  turn: 1,
  seconds: 30,
  decks: [...BUILT_IN_DECKS, { name: 'Our café ☕', words: ['Señor Pepe’s', 'The big “one”', 'Supercalifragilisticexpialidocious!', 'A b c d e f g h i j k l m n o p q r'] }],
}

/** Plays steps as guess_host does: "t<ms>:<facing>[,<tilt>]" (n: no reading), "f<ms>". */
function playTs(set: GuessSet, seed: number, steps: string[]): { frames: Uint8Array; end: Record<string, number> } {
  const g = newGuess(parseGuess(packGuess(set))!, seed)
  const chunks: Uint8Array[] = []
  for (const step of steps) {
    const at = Number.parseInt(step.slice(1), 10)
    if (step[0] === 't') {
      const [facing, tilt] = (step.split(':')[1] ?? 'n').split(',')
      guessTick(g, at, facing === 'n' ? GUESS_NO_FACING : Number(facing), tilt === undefined ? 0 : Number(tilt))
    } else if (step[0] === 'f') {
      const frame = new Uint16Array(GUESS_W * GUESS_H)
      renderGuess(g, at, 0, GUESS_H, frame)
      chunks.push(new Uint8Array(frame.buffer))
    }
  }
  const frames = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0))
  chunks.reduce((at, c) => (frames.set(c, at), at + c.length), 0)
  return {
    frames,
    end: { phase: g.phase, pick: g.pick, word: g.word, got: g.gotN, passed: g.passedN, dealt: g.dealt, rng: g.rng, key: guessKey(g, 0) },
  }
}

function playC(name: string, set: GuessSet, seed: number, steps: string[]) {
  const payload = join(work, `${name}.bin`)
  writeFileSync(payload, packGuess(set))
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
      const at = pixel % (GUESS_W * GUESS_H)
      return `frame ${Math.floor(pixel / (GUESS_W * GUESS_H))}, x ${at % GUESS_W}, y ${Math.floor(at / GUESS_W)}`
    }
  }
  return null
}

/** Held level and steady from `from` for `ms`, a tick every 100 ms. */
const level = (from: number, ms: number) => Array.from({ length: ms / 100 + 1 }, (_, k) => `t${from + k * 100}:0`)
/** Tilted `tilt` degrees at `at` for 200 ms, then level again: the next or previous deck. */
const tilt = (at: number, by: number) => [`t${at}:0,${by}`, `t${at + 200}:0,${by}`, `t${at + 300}:0`]

const PLAYS: { name: string; seed: number; set?: GuessSet; steps: string[] }[] = [
  {
    name: 'the decks, with no gyro yet, then tilted through',
    seed: 1,
    steps: ['t0:n', 'f0', 't100:0', ...tilt(200, 45), 'f500', ...tilt(600, 50), ...tilt(1000, -45), 'f1300', ...tilt(1400, -60), 'f1700'],
  },
  {
    name: 'a round: got it, pass, got it, and the score',
    seed: 7,
    steps: [
      ...level(0, 2100), 'f2100', // held steady: the countdown
      't3200:0', 'f3200', 't5100:0', 'f5100', // 3 .. 1, then the first word
      't5800:-60', 't6000:-60', 'f6000', // face down: got it
      't6750:0', 'f6750', // the next word
      't7300:60', 't7500:60', 'f7500', 't7800:60', 't8300:0', 'f8300', // face up: pass; back level
      't8500:10,40', 't8800:10,40', 'f8800', // a tilt mid-round does nothing
      't9000:-70', 't9200:-70', 't9300:-70', 'f9300', // got it
      't36000:0', 'f36000', 't37600:0', 'f37600', // time's up, then the score
      ...tilt(38000, 40), 'f38300', // a tilt goes back to the decks, without changing deck
    ],
  },
  {
    name: 'moves that do not count: not level first, too short, in between, a tilt that never comes back',
    seed: 3,
    steps: [
      ...level(0, 2100), 't5200:-60', 't5400:-60', 'f5400', 't5600:0', 't5700:-60', 't5750:0', 't5800:-30', 't6100:-30', 'f6100',
    ],
  },
  {
    name: 'a long, odd deck, held the other way',
    seed: 11,
    set: { ...SET, turn: 3 },
    steps: [
      't0:0', ...tilt(100, -45), ...level(500, 2100), 't5700:0', 'f5700', 't5800:-60', 't6000:-60', 't6800:0', 'f6800', 't7200:0', 'f7200',
      't7600:-60', 't7800:-60', 't8600:0', 'f8600',
    ],
  },
  {
    name: 'a score of more than a page',
    seed: 5,
    steps: [
      ...level(0, 2100),
      't5200:0',
      ...Array.from({ length: 16 }, (_, k) => [`t${5300 + k * 1000}:${k % 3 ? -60 : 60}`, `t${5500 + k * 1000}:${k % 3 ? -60 : 60}`, `t${6100 + k * 1000}:0`]).flat(),
      't36800:0', 't38400:0', 'f38400', 't41500:0', 'f41500', ...tilt(41600, -50), 'f41900',
    ],
  },
]

describe.skipIf(!hasCompiler)('the preview plays and draws what the screen does', () => {
  for (const play of PLAYS) {
    it(`matches pixel for pixel: ${play.name}`, () => {
      const set = play.set ?? SET
      const c = playC(play.name.replace(/[^a-z]+/gi, '-'), set, play.seed, play.steps)
      const ts = playTs(set, play.seed, play.steps)
      expect(ts.end).toEqual(c.end)
      expect(firstDifference(ts.frames, c.frames)).toBeNull()
    })
  }
})

describe('Forehead', () => {
  it('turns typed words into what the screen can draw', () => {
    expect(screenText('  Señor  Pepe’s café ☕ ', 32)).toBe("SENOR PEPE'S CAFE")
    expect(screenText('“Quoted” – dash', 32)).toBe('"QUOTED" - DASH')
    expect(screenText('x'.repeat(40), GUESS_MAX_WORD)).toHaveLength(32)
    expect(screenText('☕🎉', 32)).toBe('')
  })

  it('packs decks and reads them back, leaving out what can’t be shown', () => {
    const d = parseGuess(packGuess({ turn: 3, seconds: 999, decks: [{ name: 'Mine', words: ['One', ' ', 'Two'] }, { name: '☕', words: ['x'] }] }))!
    expect([d.turn, d.seconds, d.decks]).toEqual([3, 180, 1])
    expect([deckName(d, 0), deckWord(d, 0, 0), deckWord(d, 0, 1)]).toEqual(['MINE', 'ONE', 'TWO'])
    expect(parseGuess(new Uint8Array(20))).toBeNull()
  })

  it('picks decks by tilting, starts when held steady, and plays a round', () => {
    const g: Guess = newGuess(parseGuess(packGuess(SET))!, 2)
    guessTick(g, 0, 80) // lying on the table, screen up
    guessTick(g, 3000, 80)
    expect(guessPhase(g)).toBe('menu')
    // Picked up, then tilted right: the next deck, once, however long it's held.
    guessTick(g, 3100, 0)
    guessTick(g, 3200, 0, 45)
    guessTick(g, 3400, 0, 45)
    guessTick(g, 4000, 0, 45)
    expect(g.pick).toBe(1)
    // Back level, then left twice: the deck before, then round to the last.
    for (const [at, by] of [[4100, 0], [4200, -45], [4400, -45], [4500, 0], [4600, -45], [4800, -45], [4900, 0]]) guessTick(g, at!, 0, by!)
    expect(g.pick).toBe(SET.decks.length - 1)
    // Tilting keeps it from starting; held steady for 2 s, it counts down.
    for (let t = 5000; t <= 6800; t += 100) guessTick(g, t, 5, 3)
    expect(guessPhase(g)).toBe('menu')
    guessTick(g, 7000, 5, 3)
    expect(guessPhase(g)).toBe('countdown')
    guessTick(g, 10000, 5)
    expect(guessPhase(g)).toBe('play')
    const deck = SET.decks.length - 1
    const first = deckWord(g.deck, deck, g.word)
    guessTick(g, 10100, -70)
    guessTick(g, 10300, -70)
    expect(guessPhase(g)).toBe('got')
    guessTick(g, 11100, 0)
    expect(guessPhase(g)).toBe('play')
    guessTick(g, 11200, 70)
    guessTick(g, 11400, 70)
    expect(guessResult(g)).toEqual({ got: [first], passed: [deckWord(g.deck, deck, g.word)] })
    guessTick(g, 41000, 0)
    expect(guessPhase(g)).toBe('time')
    guessTick(g, 42600, 0)
    expect(guessPhase(g)).toBe('score')
    // A tilt goes back to the decks, and doesn't change deck as it does.
    guessTick(g, 43000, 0, 50)
    guessTick(g, 43200, 0, 50)
    expect([guessPhase(g), g.pick]).toEqual(['menu', deck])
  })
})
