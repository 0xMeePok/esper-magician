import { crc32 } from '../flash/mediaImage.ts'
import { parseHubLine, type FailWhy, type HubEvent, type HubMe, type LinkedBoard } from './hubLines.ts'

/**
 * The board plugged in over USB, as a hub for the boards it added (firmware/main/link.h): this
 * sends it "link ..." lines and reads its "link: @..." answers from the screen's log.
 */
export type HubPort = {
  sendLine(text: string): Promise<void>
  sendBytes(bytes: Uint8Array): Promise<void>
  /** Each whole line the board prints, as it arrives. Returns a function that stops listening. */
  onLine(listener: (line: string) => void): () => void
}

/** Why something sent through the hub didn't happen. */
export type HubProblem = FailWhy | 'no-answer' | 'old-firmware' | 'radio-off'

export class HubError extends Error {
  readonly problem: HubProblem
  constructor(problem: HubProblem, detail?: string) {
    super(detail ?? problem)
    this.problem = problem
  }
}

/** Bytes per "link data": what the hub holds of a piece at once (LINK_DATA_MAX). */
export const PIECE = 1024
/** A piece sent again this many times in a row means the line itself is failing. */
const MAX_AGAIN = 5

export type HubList = { me: HubMe; children: LinkedBoard[] }

/**
 * Sends a command to the board and waits for the first answer `pick` takes (anything but
 * undefined), reading its lines with `parse`. Listens before sending, so a quick answer isn't
 * missed. A board whose radio didn't start says so ("@off"), and one that says nothing in time
 * fails with "no-answer".
 */
export function askBoard<E extends { type: string }, T>(
  port: HubPort,
  parse: (line: string) => E | null,
  send: () => Promise<void>,
  pick: (event: E) => T | undefined,
  timeoutMs: number,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let finished = false
    const finish = (action: () => void) => {
      if (finished) return
      finished = true
      clearTimeout(timer)
      stop()
      action()
    }
    const stop = port.onLine((line) => {
      const event = parse(line)
      if (!event) return
      if (event.type === 'off') {
        finish(() => reject(new HubError('radio-off')))
        return
      }
      try {
        const answer = pick(event)
        if (answer !== undefined) finish(() => resolve(answer))
      } catch (error) {
        finish(() => reject(error))
      }
    })
    const timer = setTimeout(() => finish(() => reject(new HubError('no-answer'))), timeoutMs)
    send().catch((error: unknown) => finish(() => reject(error)))
  })
}

const hex = (value: number) => (value >>> 0).toString(16).padStart(8, '0')

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Waits for a board just opened over USB to take "link" commands, so nobody has to restart it by
 * hand. Opening the port restarts some boards (a DevKit's USB chip is wired to its EN pin): while
 * one starts it says nothing, then "@off" until its radio is up, about 1.5 s in. It's asked every
 * so often; if its radio still isn't on after a while, `restart` restarts it once and it's asked
 * again. A board that never answers (firmware from before linking) is left for the caller to find.
 */
export async function hubReady(port: HubPort, restart: () => Promise<void>, scale = 1): Promise<void> {
  for (let round = 0; round < 2; round++) {
    let off = false
    for (let tries = 0; tries < 8; tries++) {
      const answer = await askBoard(
        port,
        parseHubLine,
        () => port.sendLine('link ?'),
        (event) => (event.type === 'me' ? 'ready' : undefined),
        1000 * scale,
      ).catch((error: unknown) => {
        if (error instanceof HubError) return error.problem
        throw error
      })
      if (answer === 'ready') return
      if (answer !== 'radio-off') continue // no answer yet: still starting, or old firmware
      off = true
      await pause(500 * scale)
    }
    if (!off) return
    await restart()
  }
}

export class Hub {
  private readonly port: HubPort
  /** Timeouts, shorter in tests. */
  private readonly scale: number

  constructor(port: HubPort, scale = 1) {
    this.port = port
    this.scale = scale
  }

  /** Listens to everything the hub says. */
  events(listener: (event: HubEvent) => void): () => void {
    return this.port.onLine((line) => {
      const event = parseHubLine(line)
      if (event) listener(event)
    })
  }

  private ask<T>(send: () => Promise<void>, pick: (event: HubEvent) => T | undefined, timeoutMs: number): Promise<T> {
    return askBoard(this.port, parseHubLine, send, pick, timeoutMs * this.scale)
  }

  /**
   * What the plugged-in board is, and the boards it added. With `ping`, it asks each of them how it
   * is first (a few seconds); without, it says what it last heard. A board that never answers has
   * firmware from before linking.
   */
  async list(ping = false): Promise<HubList> {
    // What it already knows comes back at once: firmware from before linking shows quickly.
    const known = await this.listOnce(false, 4000)
    if (!ping || known.children.length === 0) return known
    // A ping waits up to about a second for each board that's switched off.
    return this.listOnce(true, 4000 + 2000 * known.children.length)
  }

  private async listOnce(ping: boolean, timeoutMs: number): Promise<HubList> {
    let me: HubMe | null = null
    const children: LinkedBoard[] = []
    try {
      return await this.ask(
        () => this.port.sendLine(ping ? 'link ping' : 'link ?'),
        (event) => {
          if (event.type === 'me') me = event.me
          if (event.type === 'child') children.push(event.child)
          if (event.type === 'list' && me) return { me, children }
          return undefined
        },
        timeoutMs,
      )
    } catch (error) {
      if (error instanceof HubError && error.problem === 'no-answer' && !me) throw new HubError('old-firmware')
      throw error
    }
  }

  /** Looks for boards to add for a minute: each one held right next to the hub joins. */
  startAdding(): Promise<number> {
    return this.ask(
      () => this.port.sendLine('link add'),
      (event) => {
        if (event.type === 'adding') return event.seconds
        if (event.type === 'fail' && event.mac === null) throw new HubError(event.why)
        return undefined
      },
      4000,
    )
  }

  stopAdding(): Promise<void> {
    return this.ask(
      () => this.port.sendLine('link add stop'),
      (event) => (event.type === 'adding' && event.seconds === 0 ? true : undefined),
      4000,
    ).then(
      () => {},
      () => {}, // it stops by itself after a minute anyway
    )
  }

  /** Waits for `ok` from the board at `mac`, or its `fail`. */
  private okFrom(mac: string, send: () => Promise<void>, timeoutMs: number): Promise<void> {
    return this.ask(
      send,
      (event) => {
        if (event.type === 'ok' && event.mac === mac) return true
        if (event.type === 'fail' && event.mac === mac) throw new HubError(event.why)
        return undefined
      },
      timeoutMs,
    ).then(() => {})
  }

  rename(mac: string, name: string): Promise<void> {
    const clean = name.replace(/[\r\n]+/g, ' ').trim()
    return this.okFrom(mac, () => this.port.sendLine(`link name ${mac} ${clean}`), 4000)
  }

  /** The hub forgets the board, and tells the board to forget the hub (if it's on). */
  forget(mac: string): Promise<void> {
    return this.okFrom(mac, () => this.port.sendLine(`link forget ${mac}`), 8000)
  }

  /** On a board that is a child: it forgets its hub. */
  leave(): Promise<HubMe> {
    return this.ask(
      () => this.port.sendLine('link leave'),
      (event) => (event.type === 'me' && event.me.role !== 'child' ? event.me : undefined),
      4000,
    )
  }

  /** One of the player's USB commands ("shots 3"), run on the board at `mac`. */
  command(mac: string, line: string): Promise<void> {
    return this.okFrom(mac, () => this.port.sendLine(`link cmd ${mac} ${line}`), 8000)
  }

  /** A picture for the board at `mac`: the same bytes USB writes to the media partition. */
  sendMedia(mac: string, image: Uint8Array, onProgress: (fraction: number) => void = () => {}): Promise<void> {
    return this.transfer(mac, 'media', image, onProgress)
  }

  /** Firmware (the player only, esper_player.bin) for the board at `mac`, sent from this page. */
  sendFirmware(mac: string, app: Uint8Array, onProgress: (fraction: number) => void = () => {}): Promise<void> {
    return this.transfer(mac, 'firmware', app, onProgress)
  }

  /**
   * The hub copies its own firmware to the board at `mac`, by radio: much quicker than sending it
   * from here. Only for a board of the same kind as the hub. The board restarts on it.
   */
  async copyFirmware(mac: string, onProgress: (fraction: number) => void = () => {}): Promise<void> {
    let total = 0
    await this.ask(
      () => this.port.sendLine(`link update ${mac}`),
      (event) => {
        if (event.type === 'ready' && event.mac === mac) total = event.total
        if (event.type === 'ack' && event.mac === mac && total) onProgress(Math.min(1, event.sent / total))
        if (event.type === 'done' && event.mac === mac) return true
        if (event.type === 'fail' && event.mac === mac) throw new HubError(event.why)
        return undefined
      },
      // About 750 KB: allow for a slow radio.
      180000,
    )
    onProgress(1)
  }

  private async transfer(mac: string, what: 'media' | 'firmware', bytes: Uint8Array, onProgress: (fraction: number) => void) {
    await this.ask(
      () => this.port.sendLine(`link send ${mac} ${what} ${bytes.length} ${hex(crc32(bytes))}`),
      (event) => {
        if (event.type === 'ready' && event.mac === mac) return true
        if (event.type === 'fail' && event.mac === mac) throw new HubError(event.why)
        return undefined
      },
      12000,
    )
    let sent = 0
    let again = 0
    onProgress(0)
    try {
      while (sent < bytes.length) {
        const piece = bytes.subarray(sent, sent + PIECE)
        const head = new TextEncoder().encode(`link data ${sent} ${piece.length} ${hex(crc32(piece))}\n`)
        const message = new Uint8Array(head.length + piece.length)
        message.set(head)
        message.set(piece, head.length)
        const answer = await this.ask(
          () => this.port.sendBytes(message),
          (event) => {
            if ((event.type === 'ack' || event.type === 'again') && event.mac === mac) return event
            if (event.type === 'fail' && (event.mac === mac || event.mac === null)) throw new HubError(event.why)
            return undefined
          },
          15000,
        )
        if (answer.type === 'again') {
          if (++again > MAX_AGAIN) throw new HubError('lost', 'Pieces kept arriving damaged over USB.')
        } else {
          again = 0
        }
        sent = Math.min(answer.sent, bytes.length)
        onProgress(sent / bytes.length)
      }
      await this.ask(
        () => this.port.sendLine('link end'),
        (event) => {
          if (event.type === 'done' && event.mac === mac) return true
          if (event.type === 'fail' && (event.mac === mac || event.mac === null)) throw new HubError(event.why)
          return undefined
        },
        15000,
      )
    } catch (error) {
      // Let the board go back to what it showed rather than wait for the rest.
      if (error instanceof HubError && error.problem === 'no-answer') await this.port.sendLine('link cancel').catch(() => {})
      throw error
    }
  }
}
