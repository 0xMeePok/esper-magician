// @vitest-environment node
/**
 * The radio link end to end: the real firmware/main/link.c, built for this computer with stand-ins
 * for the ESP32 (firmware/test/link_sim), runs as a hub and children in separate processes that
 * pass ESP-NOW frames to each other over localhost. The website's own client (hub.ts) drives the
 * hub, as it does over USB. Skipped where there is no C compiler.
 */
import { execFileSync, spawn, spawnSync, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createSocket } from 'node:dgram'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { crc32, packMediaImage } from '../flash/mediaImage.ts'
import { Hub, type HubPort } from './hub.ts'

const firmware = join(process.cwd(), 'firmware')
const hasCompiler = spawnSync('cc', ['--version']).status === 0
const work = mkdtempSync(join(tmpdir(), 'esper-link-sim-'))
const sim = join(work, 'link_sim')

beforeAll(() => {
  if (!hasCompiler) return
  execFileSync('cc', [
    '-std=gnu11',
    '-O1',
    '-Wall',
    '-Werror',
    '-Wno-unused-parameter',
    '-I',
    join(firmware, 'test/link_sim/include'),
    '-I',
    join(firmware, 'main'),
    join(firmware, 'test/link_sim/link_sim.c'),
    join(firmware, 'main/link.c'),
    join(firmware, 'main/link_core.c'),
    join(firmware, 'main/media_format.c'),
    '-lpthread',
    '-o',
    sim,
  ])
})

const mac = (n: number) => `24:6f:28:00:00:${n.toString(16).padStart(2, '0')}`

/** One simulated board: its "serial port" is the process's stdin and stdout. */
class Board implements HubPort {
  readonly mac: string
  lines: string[] = []
  private process: ChildProcessWithoutNullStreams
  private listeners = new Set<(line: string) => void>()
  private pending = ''
  readonly tap: string
  readonly index: number
  readonly base: number
  readonly options: { rssi?: number; image?: string }

  constructor(index: number, base: number, options: { rssi?: number; image?: string } = {}) {
    this.index = index
    this.base = base
    this.options = options
    this.mac = mac(index)
    const nvs = join(work, `nvs-${base}-${index}`)
    mkdirSync(nvs, { recursive: true })
    this.tap = join(work, `tap-${base}-${index}.txt`)
    this.process = this.start(nvs)
  }

  private start(nvs: string) {
    const args = ['--mac', this.mac, '--base', String(this.base), '--rssi', String(this.options.rssi ?? -30), '--nvs', nvs, '--tap', this.tap]
    if (this.options.image) args.push('--image', this.options.image)
    const child = spawn(sim, args)
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      this.pending += chunk
      const parts = this.pending.split('\n')
      this.pending = parts.pop() ?? ''
      for (const line of parts) {
        this.lines.push(line)
        this.listeners.forEach((listener) => listener(line))
      }
    })
    return child
  }

  /** Starts it again, as after a power cut: what it saved in NVS stays. */
  restart() {
    this.process.kill()
    this.process = this.start(join(work, `nvs-${this.base}-${this.index}`))
  }

  async sendLine(text: string) {
    this.process.stdin.write(`${text}\n`)
  }

  async sendBytes(bytes: Uint8Array) {
    this.process.stdin.write(bytes)
  }

  onLine(listener: (line: string) => void) {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Resolves with the first line (from now, or already printed if `seen`) matching `pattern`. */
  waitFor(pattern: RegExp, timeoutMs = 5000, seen = false): Promise<string> {
    const earlier = seen ? this.lines.find((line) => pattern.test(line)) : undefined
    if (earlier) return Promise.resolve(earlier)
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        stop()
        reject(new Error(`${this.mac}: no line like ${pattern} in:\n${this.lines.slice(-30).join('\n')}`))
      }, timeoutMs)
      const stop = this.onLine((line) => {
        if (pattern.test(line)) {
          clearTimeout(timer)
          stop()
          resolve(line)
        }
      })
    })
  }

  /** Waits for its process to end (it restarts itself after new firmware). */
  exited(): Promise<void> {
    return new Promise((resolve) => {
      if (this.process.exitCode !== null) resolve()
      else this.process.once('exit', () => resolve())
    })
  }

  /** The frames it sent: [to, frame] as hex. */
  sent(): Array<[string, string]> {
    try {
      return readFileSync(this.tap, 'utf8')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((line) => line.split(' ') as [string, string])
    } catch {
      return []
    }
  }

  stop() {
    this.process.kill()
  }
}

let boards: Board[] = []
let nextBase = 41000 + Math.floor(Math.random() * 2000) * 16

/** A hub and boards on their own set of ports. */
async function air(...specs: Array<{ rssi?: number; image?: string }>): Promise<Board[]> {
  const base = (nextBase += 16)
  const made = specs.map((spec, i) => new Board(i + 1, base, spec))
  boards.push(...made)
  await Promise.all(made.map((board) => board.waitFor(/SIM ready/, 5000, true)))
  return made
}

/** Adds `child` to `hub` the way the Boards page does, and waits until both agree. */
async function link(hub: Hub, child: Board) {
  const joined = child.waitFor(/linked to ESPER-0001/)
  await hub.startAdding()
  await joined
  await hub.stopAdding()
}

afterEach(() => {
  boards.forEach((board) => board.stop())
  boards = []
})

function picture(length: number) {
  return packMediaImage('jpeg', Uint8Array.from({ length }, (_, i) => (i * 31 + (i >> 7)) & 0xff), { width: 170, height: 320 })
}

describe.skipIf(!hasCompiler)('the radio link, hub and children together', () => {
  it('adds a board held next to the hub, and both remember it after a restart', async () => {
    const [hubBoard, child] = await air({}, {})
    const hub = new Hub(hubBoard!)
    expect((await hub.list()).me.role).toBe('free')
    await link(hub, child!)
    // The child flashes green when it joins.
    await child!.waitFor(/SIM screen 07e0/, 3000, true)
    const { me, children } = await hub.list(true)
    expect(me.role).toBe('hub')
    expect(children).toEqual([expect.objectContaining({ mac: child!.mac, name: 'ESPER-0002', on: true, board: 'devkit-30', version: expect.any(String) })])

    child!.restart()
    await child!.waitFor(/linked to ESPER-0001/, 5000)
    hubBoard!.restart()
    await hubBoard!.waitFor(/hub for 1 board/, 5000)
    const after = await new Hub(hubBoard!).list(true)
    expect(after.children[0]).toMatchObject({ mac: child!.mac, on: true })
  })

  it("leaves a board that isn't right next to the hub alone", async () => {
    const [hubBoard, far] = await air({}, { rssi: -70 })
    const hub = new Hub(hubBoard!)
    await hub.startAdding()
    await far!.waitFor(/is adding boards \(heard at -70 dBm\): hold this board right next to it/)
    await hub.stopAdding()
    expect((await hub.list()).children).toEqual([])
  })

  it('sends a picture by radio, piece by piece, and the board keeps it', async () => {
    const [hubBoard, child] = await air({}, {})
    const hub = new Hub(hubBoard!)
    await link(hub, child!)
    const image = picture(9000)
    const progress: number[] = []
    const saved = child!.waitFor(/SIM media saved/)
    await hub.sendMedia(child!.mac, image, (fraction) => progress.push(fraction))
    const payloadCrc = new DataView(image.buffer).getUint32(16, true)
    expect(await saved).toContain(`kind 1, 9000 bytes, crc ${payloadCrc.toString(16).padStart(8, '0')}`)
    expect(progress.at(-1)).toBe(1)
    // And says so when asked.
    const { children } = await hub.list(true)
    expect(children[0]).toMatchObject({ kind: 1, crc32: payloadCrc, length: 9000 })
  })

  it("runs a command on the board, once, and refuses the same frame played back", async () => {
    const [hubBoard, child] = await air({}, {})
    const hub = new Hub(hubBoard!)
    await link(hub, child!)
    await hub.command(child!.mac, 'shots 3')
    await child!.waitFor(/SIM ran shots 3/, 2000, true)

    // Someone records the command frame and plays it to the board again.
    const frame = hubBoard!
      .sent()
      .map(([, hex]) => Buffer.from(hex, 'hex'))
      .find((bytes) => bytes[3] === 10 /* LINK_CMD */)!
    const socket = createSocket('udp4')
    const packet = Buffer.concat([Buffer.from(hubBoard!.mac.replace(/:/g, ''), 'hex'), Buffer.from([0xe2]), frame])
    await new Promise<void>((resolve) => socket.send(packet, hubBoard!.base + 2, '127.0.0.1', () => resolve()))
    // A frame changed on the way isn't taken either.
    const changed = Buffer.from(packet)
    changed[changed.length - 20]! ^= 0x20
    await new Promise<void>((resolve) => socket.send(changed, hubBoard!.base + 2, '127.0.0.1', () => resolve()))
    socket.close()
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(child!.lines.filter((line) => line.includes('SIM ran')).length).toBe(1)

    // A newer command still goes through.
    await hub.command(child!.mac, 'shots drink 2')
    await child!.waitFor(/SIM ran shots drink 2/, 2000, true)
  })

  it('copies the hub’s own firmware to the board, which restarts on it and is still linked', async () => {
    const app = new Uint8Array(70000).map((_, i) => (i * 13) & 0xff)
    app[0] = 0xe9 // an ESP32 app starts with this
    const image = join(work, 'app.bin')
    writeFileSync(image, app)
    const [hubBoard, child] = await air({ image }, {})
    const hub = new Hub(hubBoard!)
    await link(hub, child!)
    const progress: number[] = []
    const exited = child!.exited()
    await hub.copyFirmware(child!.mac, (fraction) => progress.push(fraction))
    await child!.waitFor(new RegExp(`SIM ota 70000 bytes crc ${crc32(app).toString(16).padStart(8, '0')}`), 2000, true)
    await child!.waitFor(/SIM boot from ota_1/, 2000, true)
    await exited
    expect(progress.at(-1)).toBe(1)
    expect(progress.length).toBeGreaterThan(2)
    child!.restart()
    await child!.waitFor(/linked to ESPER-0001/)
    expect((await hub.list(true)).children[0]).toMatchObject({ on: true })
  })

  it('keeps what the board had when firmware arrives damaged', async () => {
    const app = new Uint8Array(5000) // doesn't start like an app
    const image = join(work, 'bad.bin')
    writeFileSync(image, app)
    const [hubBoard, child] = await air({ image }, {})
    const hub = new Hub(hubBoard!)
    await link(hub, child!)
    await expect(hub.copyFirmware(child!.mac)).rejects.toMatchObject({ problem: 'damaged' })
    expect(child!.lines.some((line) => line.includes('SIM boot from'))).toBe(false)
  })

  it('passes the time to a board whose clock asks, and its notes back to the website', async () => {
    const [hubBoard, child] = await air({}, {})
    const hub = new Hub(hubBoard!)
    await link(hub, child!)
    const asked = hubBoard!.waitFor(/clock: needs the time for ESPER-0002/)
    await child!.sendLine('ask-time')
    await asked
    // The website answers the hub, as it answers the hub's own clock.
    await hubBoard!.sendLine('time 1800000000000 480')
    await child!.waitFor(/SIM clock 18000000\d{5} 480/)

    const notes: string[] = []
    hub.events((event) => {
      if (event.type === 'note') notes.push(`${event.mac} ${event.text}`)
    })
    await child!.sendLine('note shots: count 4 (tilt)')
    await hubBoard!.waitFor(/@note/)
    expect(notes).toEqual([`${child!.mac} shots: count 4 (tilt)`])
  })

  // A board that's off takes a few seconds to give up on, each time it's asked.
  it("says a board is off when it doesn't answer, and forgets it when asked", { timeout: 20000 }, async () => {
    const [hubBoard, child] = await air({}, {})
    const hub = new Hub(hubBoard!)
    await link(hub, child!)
    child!.stop()
    await expect(hub.command(child!.mac, 'shots 1')).rejects.toMatchObject({ problem: 'off' })
    expect((await hub.list(true)).children[0]).toMatchObject({ on: false })
    await hub.forget(child!.mac)
    expect((await hub.list()).children).toEqual([])
  })

  it('lets a removed board go, and a board that left can be added to another hub', async () => {
    const [hubBoard, child] = await air({}, {})
    const hub = new Hub(hubBoard!)
    await link(hub, child!)
    const left = child!.waitFor(/not linked to a hub any more/)
    await hub.forget(child!.mac)
    await left
    // Now it can join another hub (switched on only now, so it wasn't added to the first).
    const other = new Board(3, hubBoard!.base)
    boards.push(other)
    await other.waitFor(/SIM ready/, 5000, true)
    const otherHub = new Hub(other)
    const joined = child!.waitFor(/linked to ESPER-0003/)
    await otherHub.startAdding()
    await joined
    // (The first hub, with no boards left, is a plain board again: next to it here, it joins too.)
    expect((await otherHub.list()).children.map((board) => board.mac)).toContain(child!.mac)
  })
})
