// @vitest-environment node
/**
 * The preview and the screen agree on Forehead: these tests compile the player's own C
 * (firmware/main/guess_core.c), play the same tilts and button presses through it and through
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
  guessButton,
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

/** Plays steps as guess_host does: "t<ms>:<facing>" (n: no reading), "b<ms>", "f<ms>". */
function playTs(set: GuessSet, seed: number, steps: string[]): { frames: Uint8Array; end: Record<string, number> } {
  const g = newGuess(parseGuess(packGuess(set))!, seed)
  const chunks: Uint8Array[] = []
  for (const step of steps) {
    const at = Number.parseInt(step.slice(1), 10)
    if (step[0] === 't') {
      const facing = step.split(':')[1]
      guessTick(g, at, facing === undefined || facing === 'n' ? GUESS_NO_FACING : Number(facing))
    } else if (step[0] === 'b') guessButton(g, at)
    else if (step[0] === 'f') {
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

/** Held level from `from` for `ms`, a tick every 100 ms. */
const level = (from: number, ms: number) => Array.from({ length: ms / 100 + 1 }, (_, k) => `t${from + k * 100}:0`)

const PLAYS: { name: string; seed: number; set?: GuessSet; steps: string[] }[] = [
  { name: 'the decks, with no gyro yet', seed: 1, steps: ['t0:n', 'f0', 'b100', 'f100', 'b200', 'b300', 'f300'] },
  {
    name: 'a round: got it, pass, got it, and the score',
    seed: 7,
    steps: [
      ...level(0, 1300), 'f1300', // held to the forehead: the countdown
      't2400:0', 'f2400', 't4300:0', 'f4300', // 3 .. 1, then the first word
      't5000:-60', 't5200:-60', 'f5200', // face down: got it
      't5950:0', 'f5950', // the next word
      't6500:60', 't6700:60', 'f6700', 't7000:60', 't7500:0', 'f7500', // face up: pass; back level
      'b8000', 'f8000', 't8800:0', // the button passes too
      't9000:-70', 't9200:-70', 't9300:-70', 'f9300', // got it
      't35000:0', 'f35000', 't36600:0', 'f36600', // time's up, then the score
    ],
  },
  {
    name: 'tilts that do not count: not level first, too short, in between',
    seed: 3,
    steps: [...level(0, 1300), 't4400:-60', 't4600:-60', 'f4600', 't4800:0', 't4900:-60', 't4950:0', 't5000:-30', 't5300:-30', 'f5300'],
  },
  {
    name: 'a long, odd deck, held the other way',
    seed: 11,
    set: { ...SET, turn: 3 },
    steps: ['b0', 'b10', 'b20', ...level(100, 1300), 't4500:0', 'f4500', 't4600:-60', 't4800:-60', 't5600:0', 'f5600', 't6000:0', 'f6000', 't6400:-60', 't6600:-60', 't7400:0', 'f7400'],
  },
  {
    name: 'a score of more than a page',
    seed: 5,
    steps: [
      ...level(0, 1300),
      't4400:0',
      ...Array.from({ length: 16 }, (_, k) => [`t${4500 + k * 1000}:${k % 3 ? -60 : 60}`, `t${4700 + k * 1000}:${k % 3 ? -60 : 60}`, `t${5300 + k * 1000}:0`]).flat(),
      't36000:0', 't37600:0', 'f37600', 't40700:0', 'f40700', 'b41000', 'f41000',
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

  it('starts when held to the forehead, counts down, and plays a round', () => {
    const g: Guess = newGuess(parseGuess(packGuess(SET))!, 2)
    guessTick(g, 0, 80) // lying on the table, screen up
    guessTick(g, 2000, 80)
    expect(guessPhase(g)).toBe('menu')
    guessButton(g, 2100)
    expect(g.pick).toBe(1) // the next deck
    for (let t = 2200; t <= 3400; t += 100) guessTick(g, t, 5)
    expect(guessPhase(g)).toBe('countdown')
    guessTick(g, 6400, 5)
    expect(guessPhase(g)).toBe('play')
    const first = deckWord(g.deck, 1, g.word)
    guessTick(g, 6500, -70)
    guessTick(g, 6700, -70)
    expect(guessPhase(g)).toBe('got')
    guessTick(g, 7500, 0)
    expect(guessPhase(g)).toBe('play')
    guessButton(g, 7600)
    expect(guessResult(g)).toEqual({ got: [first], passed: [deckWord(g.deck, 1, g.word)] })
    guessTick(g, 40000, 0)
    expect(guessPhase(g)).toBe('time')
    guessTick(g, 41600, 0)
    expect(guessPhase(g)).toBe('score')
    guessButton(g, 42000)
    expect(guessPhase(g)).toBe('menu')
  })
})
