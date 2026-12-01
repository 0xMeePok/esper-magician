import { askBoard, HubError, type HubPort } from '../link/hub.ts'
import { ZONES, type Zone } from './nearCore.ts'

/**
 * Proximity on the board plugged in over USB (firmware/main/near.h): this sends it "near ..." lines
 * and reads its "near: @..." answers from the screen's log.
 */

/** A board it's paired with, as it heard it last. */
export type PairedBoard = {
  mac: string
  name: string
  zone: Zone
  /** How far, in centimetres, while it's heard. */
  cm: number | null
  /** How strongly this board hears it (smoothed), and it this board, in dBm. */
  mine: number | null
  theirs: number | null
  /** Seconds since it was last heard; null for not since the board started. */
  seen: number | null
  /** The reading taken as 1 m when the pair was calibrated. */
  ref: number | null
}

export type NearMe = { mac: string; name: string; pairing: boolean }
export type NearList = { me: NearMe; boards: PairedBoard[] }

export type NearEvent =
  | { type: 'me'; me: NearMe }
  | { type: 'board'; board: PairedBoard }
  | { type: 'list' }
  | { type: 'pairing'; seconds: number }
  | { type: 'paired'; mac: string; name: string }
  | { type: 'ok'; mac: string }
  | { type: 'fail'; mac: string | null; why: string }
  | { type: 'off' }

const LINE = /\bnear: @([a-z-]+)(?: (.*))?$/
const MAC = /^[0-9a-f]{2}(?::[0-9a-f]{2}){5}$/

const mac = (value: string | undefined) => (value && MAC.test(value) ? value : null)
function number(value: string | undefined): number | null {
  if (value === undefined || value === '-' || value === '') return null
  const parsed = parseInt(value, 10)
  return Number.isFinite(parsed) ? parsed : null
}

/** Reads one line from the board; null for anything that isn't proximity answering. */
export function parseNearLine(line: string): NearEvent | null {
  const match = line.match(LINE)
  if (!match) return null
  const [, event, rest = ''] = match
  const parts = rest.split(' ')
  switch (event) {
    case 'near-me': {
      const [address, pairing] = parts
      if (!mac(address)) return null
      return { type: 'me', me: { mac: address!, pairing: pairing === '1', name: parts.slice(2).join(' ') } }
    }
    case 'near': {
      const [address, zone, cm, mine, theirs, seen, ref] = parts
      if (!mac(address) || !ZONES.includes(zone as Zone)) return null
      return {
        type: 'board',
        board: {
          mac: address!,
          zone: zone as Zone,
          cm: number(cm),
          mine: number(mine),
          theirs: number(theirs),
          seen: number(seen),
          ref: number(ref),
          name: parts.slice(7).join(' ') || address!,
        },
      }
    }
    case 'near-list':
      return { type: 'list' }
    case 'off':
      return { type: 'off' }
    case 'pairing': {
      const seconds = number(parts[0])
      return seconds === null ? null : { type: 'pairing', seconds }
    }
    case 'paired': {
      const address = mac(parts[0])
      return address ? { type: 'paired', mac: address, name: parts.slice(1).join(' ') || address } : null
    }
    case 'near-ok': {
      const address = mac(parts[0])
      return address ? { type: 'ok', mac: address } : null
    }
    case 'near-fail':
      return { type: 'fail', mac: mac(parts[0]), why: parts[1] ?? 'failed' }
    default:
      return null
  }
}

export class NearBoard {
  private readonly port: HubPort
  private readonly scale: number

  constructor(port: HubPort, scale = 1) {
    this.port = port
    this.scale = scale
  }

  events(listener: (event: NearEvent) => void): () => void {
    return this.port.onLine((line) => {
      const event = parseNearLine(line)
      if (event) listener(event)
    })
  }

  private ask<T>(send: () => Promise<void>, pick: (event: NearEvent) => T | undefined, timeoutMs = 4000): Promise<T> {
    return askBoard(this.port, parseNearLine, send, pick, timeoutMs * this.scale)
  }

  /** This board's name, whether it's pairing, and the boards it's paired with. */
  async list(): Promise<NearList> {
    let me: NearMe | null = null
    const boards: PairedBoard[] = []
    try {
      return await this.ask(
        () => this.port.sendLine('near ?'),
        (event) => {
          if (event.type === 'me') me = event.me
          if (event.type === 'board') boards.push(event.board)
          if (event.type === 'list' && me) return { me, boards }
          return undefined
        },
      )
    } catch (error) {
      if (error instanceof HubError && error.problem === 'no-answer' && !me) throw new HubError('old-firmware')
      throw error
    }
  }

  /** Looks for a board to pair with for a minute: one held right next to it pairs. */
  startPairing(): Promise<number> {
    return this.ask(
      () => this.port.sendLine('near pair'),
      (event) => (event.type === 'pairing' ? event.seconds : undefined),
    )
  }

  stopPairing(): Promise<void> {
    return this.ask(
      () => this.port.sendLine('near pair stop'),
      (event) => (event.type === 'pairing' && event.seconds === 0 ? true : undefined),
    ).then(
      () => {},
      () => {}, // it stops by itself after a minute anyway
    )
  }

  /** The name this board shows, on its screen and to the boards it pairs with. */
  rename(name: string): Promise<NearMe> {
    const clean = name.replace(/[\r\n]+/g, ' ').trim()
    return this.ask(
      () => this.port.sendLine(`near name ${clean}`),
      (event) => (event.type === 'me' ? event.me : undefined),
    )
  }

  private okFrom(mac: string, line: string): Promise<void> {
    return this.ask(
      () => this.port.sendLine(line),
      (event) => {
        if (event.type === 'ok' && event.mac === mac) return true
        if (event.type === 'fail' && (event.mac === mac || event.mac === null)) throw new HubError(event.why === 'unseen' ? 'off' : 'failed')
        return undefined
      },
    ).then(() => {})
  }

  forget(mac: string): Promise<void> {
    return this.okFrom(mac, `near forget ${mac}`)
  }

  /** The two boards are 1 m apart now: what they hear each other at counts as 1 m from here on. */
  calibrate(mac: string): Promise<void> {
    return this.okFrom(mac, `near calibrate ${mac}`)
  }
}
