/**
 * What a hub board says back to the website's "link ..." commands (firmware/main/link.h): log
 * lines like `I (1234) link: @child 24:6f:28:aa:bb:cc on -42 devkit-30 1.9.0 2 1a2b3c4d 5420 Bar left`.
 */

export type Role = 'hub' | 'child' | 'free'

/** The board plugged in over USB. */
export type HubMe = {
  mac: string
  role: Role
  board: string
  version: string
  /** When it is itself a child: the hub it obeys. */
  hubMac: string | null
  hubName: string | null
}

/** A board the hub added, as the hub last heard from it. */
export type LinkedBoard = {
  mac: string
  name: string
  /** Answered the last time the hub asked. */
  on: boolean
  /** How strongly the hub hears it, in dBm. */
  rssi: number | null
  board: string | null
  version: string | null
  /** What it shows: the media kind (1 picture, 2 GIF, 3 text design, 4 shot counter, 5 clock), CRC and size. */
  kind: number | null
  crc32: number | null
  length: number | null
}

/** Why the hub couldn't do something (link.h, "WHY"). */
export type FailWhy = 'off' | 'busy' | 'too-big' | 'damaged' | 'lost' | 'failed' | 'other-board' | 'child'

export type HubEvent =
  | { type: 'me'; me: HubMe }
  | { type: 'child'; child: LinkedBoard }
  | { type: 'list' }
  | { type: 'adding'; seconds: number }
  | { type: 'added'; mac: string; board: string; version: string; name: string }
  | { type: 'ok'; mac: string }
  | { type: 'fail'; mac: string | null; why: FailWhy }
  | { type: 'ready'; mac: string; total: number }
  | { type: 'ack'; mac: string; sent: number }
  | { type: 'again'; mac: string; sent: number }
  | { type: 'done'; mac: string }
  | { type: 'note'; mac: string; text: string }
  /** The board's radio didn't start. */
  | { type: 'off' }

const LINE = /\blink: @([a-z]+)(?: (.*))?$/
const MAC = /^[0-9a-f]{2}(?::[0-9a-f]{2}){5}$/
const WHYS: readonly FailWhy[] = ['off', 'busy', 'too-big', 'damaged', 'lost', 'failed', 'other-board', 'child']

const word = (value: string | undefined) => (value === undefined || value === '-' ? null : value)
const mac = (value: string | undefined) => (value && MAC.test(value) ? value : null)

function number(value: string | undefined, radix = 10): number | null {
  if (value === undefined || value === '-' || value === '') return null
  const parsed = parseInt(value, radix)
  return Number.isFinite(parsed) ? parsed : null
}

/** The fields before the free text at the end (a name, or a note). */
function split(rest: string, fields: number): [string[], string] {
  const parts = rest.split(' ')
  return [parts.slice(0, fields), parts.slice(fields).join(' ')]
}

/** Reads one line from the board; null for anything that isn't the hub answering. */
export function parseHubLine(line: string): HubEvent | null {
  const match = line.match(LINE)
  if (!match) return null
  const [, event, rest = ''] = match
  switch (event) {
    case 'me': {
      const [[address, role, board, version, hubMac], hubName] = split(rest, 5)
      if (!mac(address) || (role !== 'hub' && role !== 'child' && role !== 'free') || !board || !version) return null
      return {
        type: 'me',
        me: { mac: address!, role, board, version, hubMac: mac(hubMac), hubName: word(hubName.trim() || undefined) },
      }
    }
    case 'child': {
      const [[address, state, rssi, board, version, kind, crc, length], name] = split(rest, 8)
      if (!mac(address) || (state !== 'on' && state !== 'off')) return null
      const on = state === 'on'
      return {
        type: 'child',
        child: {
          mac: address!,
          name: name.trim() || address!,
          on,
          rssi: on ? number(rssi) : null,
          board: word(board),
          version: word(version),
          kind: on ? number(kind) : null,
          crc32: on ? number(crc, 16) : null,
          length: on ? number(length) : null,
        },
      }
    }
    case 'list':
      return { type: 'list' }
    case 'off':
      return { type: 'off' }
    case 'adding': {
      const seconds = number(rest)
      return seconds === null ? null : { type: 'adding', seconds }
    }
    case 'added': {
      const [[address, board, version], name] = split(rest, 3)
      if (!mac(address) || !board || !version) return null
      return { type: 'added', mac: address!, board, version, name: name.trim() || address! }
    }
    case 'ok':
    case 'done': {
      const address = mac(rest.trim())
      return address ? { type: event, mac: address } : null
    }
    case 'fail': {
      const [address, why] = rest.split(' ')
      const reason = WHYS.find((item) => item === why) ?? 'failed'
      return { type: 'fail', mac: mac(address), why: reason }
    }
    case 'ready':
    case 'ack':
    case 'again': {
      const [address, value] = rest.split(' ')
      const amount = number(value)
      if (!mac(address) || amount === null) return null
      return event === 'ready'
        ? { type: 'ready', mac: address!, total: amount }
        : { type: event as 'ack' | 'again', mac: address!, sent: amount }
    }
    case 'note': {
      const [[address], text] = split(rest, 1)
      return mac(address) ? { type: 'note', mac: address!, text } : null
    }
    default:
      return null
  }
}
