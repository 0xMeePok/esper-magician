// @vitest-environment node
/**
 * Proximity end to end: the real firmware/main/near.c and link.c, built for this computer
 * (src/link/simBoards.ts), as boards in separate processes that pair, then tell each other how well
 * they hear each other every second. The website's own client (nearBoard.ts) drives them, as it does
 * over USB. How strongly two boards hear each other is set per board ("rssi"). Skipped where there
 * is no C compiler.
 */
import { createSocket } from 'node:dgram'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { air, another, buildSim, hasCompiler, stopBoards, type Board } from '../link/simBoards.ts'
import { NearBoard, type PairedBoard } from './nearBoard.ts'

beforeAll(buildSim)
afterEach(stopBoards)

/** Pairs `b` with `a` the way the Proximity page does. */
async function pair(a: Board, b: Board) {
  const paired = b.waitFor(/near: paired with/)
  await new NearBoard(a).startPairing()
  await paired
  await new NearBoard(a).stopPairing()
}

/** What `board` says about `other`, once `test` holds (asking every half second). */
async function until(board: Board, other: Board, test: (seen: PairedBoard) => boolean, ms = 15000): Promise<PairedBoard> {
  const end = Date.now() + ms
  let last: PairedBoard | undefined
  while (Date.now() < end) {
    last = (await new NearBoard(board).list()).boards.find((item) => item.mac === other.mac)
    if (last && test(last)) return last
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error(`${board.mac} about ${other.mac}: still ${JSON.stringify(last)}`)
}

/** Sends a frame to `to` as if `from` sent it over the air. */
async function inject(from: Board, to: Board, frame: Buffer, rssi = -30) {
  const socket = createSocket('udp4')
  const packet = Buffer.concat([Buffer.from(from.mac.replace(/:/g, ''), 'hex'), Buffer.from([rssi & 0xff]), frame])
  await new Promise<void>((resolve) => socket.send(packet, to.base + parseInt(to.mac.slice(-2), 16), '127.0.0.1', () => resolve()))
  socket.close()
}

const PRESENCE = 18

describe.skipIf(!hasCompiler)('proximity between paired boards', () => {
  it('pairs two boards held together, and both see each other right here', async () => {
    const [a, b] = await air({}, {})
    const near = new NearBoard(a!)
    expect(await near.list()).toEqual({ me: { mac: a!.mac, name: 'ESPER-0001', pairing: false }, boards: [] })
    await pair(a!, b!)
    // The board that joined flashes blue.
    await b!.waitFor(/SIM screen 041f/, 3000, true)
    // Shared: each says how well it hears the other (from its second frame on).
    const fromA = await until(a!, b!, (seen) => seen.zone === 'here' && seen.theirs !== null)
    const fromB = await until(b!, a!, (seen) => seen.zone === 'here' && seen.theirs !== null)
    expect(fromA).toMatchObject({ name: 'ESPER-0002', mine: -30, theirs: -30, cm: 16, ref: null })
    expect(fromB).toMatchObject({ name: 'ESPER-0001', mine: -30, theirs: -30, cm: 16 })
  })

  it("doesn't pair with a board that isn't right next to it", async () => {
    const [a, far] = await air({}, { rssi: -70 })
    await new NearBoard(a!).startPairing()
    await far!.waitFor(/ESPER-0001 wants to pair \(heard at -70 dBm, needs -45\): hold this board right next to it/)
    await new NearBoard(a!).stopPairing()
    expect((await new NearBoard(a!).list()).boards).toEqual([])
  })

  it("pairs a DevKit with a C3 Super Mini, allowing for the C3's weak antenna", async () => {
    const [a, c3] = await air({}, { rssi: -60, c3: true })
    await pair(a!, c3!)
    expect((await new NearBoard(a!).list()).boards).toEqual([expect.objectContaining({ name: 'ESPER-0002' })])
  })

  it("counts 20 dB weaker as 1 m for a DevKit and a C3 that aren't calibrated", { timeout: 30000 }, async () => {
    const [a, c3] = await air({}, { rssi: -60, c3: true })
    await pair(a!, c3!)
    // What two DevKits would hear at 10 m is about 1 m with the C3's antenna.
    await c3!.sendLine('rssi -70')
    const fromA = await until(a!, c3!, (seen) => seen.mine === -70 && seen.theirs === -70)
    const fromC3 = await until(c3!, a!, (seen) => seen.mine === -70 && seen.theirs === -70)
    expect(fromA).toMatchObject({ cm: 100, zone: 'close', ref: null })
    expect(fromC3).toMatchObject({ cm: 100, zone: 'close', ref: null })
  })

  it('follows a board moving away, on both boards alike', { timeout: 40000 }, async () => {
    const [a, b] = await air({}, {})
    await pair(a!, b!)
    await until(a!, b!, (seen) => seen.zone === 'here')
    await b!.sendLine('rssi -80')
    // About 16 m at -80 dBm (10 to 20 m): the readings ease there over a few seconds.
    const fromA = await until(a!, b!, (seen) => seen.zone === 'far10', 25000)
    const fromB = await until(b!, a!, (seen) => seen.zone === 'far10', 5000)
    expect(fromA.cm).toBeGreaterThanOrEqual(1000)
    expect(fromB.cm).toBeGreaterThanOrEqual(1000)
  })

  it('calibrates a pair on one board, and the other takes it too', { timeout: 45000 }, async () => {
    const [a, b] = await air({}, {})
    await pair(a!, b!)
    // Then 1 m apart.
    await b!.sendLine('rssi -50')
    // The readings ease down to -50 over about 15 s.
    await until(a!, b!, (seen) => seen.mine === -50 && seen.theirs === -50, 30000)
    await new NearBoard(a!).calibrate(b!.mac)
    expect(await until(a!, b!, (seen) => seen.ref === -50)).toMatchObject({ cm: 100, zone: 'close' })
    expect(await until(b!, a!, (seen) => seen.ref === -50, 5000)).toMatchObject({ ref: -50 })
  })

  it("can't calibrate a board it can't hear", async () => {
    const [a, b] = await air({}, {})
    await pair(a!, b!)
    b!.stop()
    const c = await another(3, a!)
    await expect(new NearBoard(a!).calibrate(c.mac)).rejects.toBeTruthy()
  })

  it('shows a new name on the other board', { timeout: 20000 }, async () => {
    const [a, b] = await air({}, {})
    await pair(a!, b!)
    expect((await new NearBoard(a!).rename('Alex')).name).toBe('Alex')
    await until(b!, a!, (seen) => seen.name === 'Alex', 8000)
  })

  it('says a board is away once it stops being heard, and refuses its old frames played back', { timeout: 30000 }, async () => {
    const [a, b] = await air({}, {})
    await pair(a!, b!)
    await until(a!, b!, (seen) => seen.zone === 'here')
    const frames = b!
      .sent()
      .map(([, hex]) => Buffer.from(hex, 'hex'))
      .filter((frame) => frame[3] === PRESENCE)
    b!.stop()
    await new Promise((resolve) => setTimeout(resolve, 2500))
    // Someone plays one of its old frames back, and a changed one.
    await inject(b!, a!, frames[0]!)
    const changed = Buffer.from(frames.at(-1)!)
    changed[20]! ^= 1
    await inject(b!, a!, changed)
    const seen = (await new NearBoard(a!).list()).boards[0]!
    expect(seen.seen).toBeGreaterThanOrEqual(2)
    expect(await until(a!, b!, (item) => item.zone === 'away', 15000)).toMatchObject({ cm: null, mine: null })
  })

  it('forgets a board on request', async () => {
    const [a, b] = await air({}, {})
    await pair(a!, b!)
    await new NearBoard(a!).forget(b!.mac)
    expect((await new NearBoard(a!).list()).boards).toEqual([])
  })
})
