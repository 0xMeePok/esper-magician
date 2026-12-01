import { crc32 } from '../flash/mediaImage.ts'
import type { HubPort } from './hub.ts'

export const HUB = '24:6f:28:00:00:01'
export const BAR = '24:6f:28:aa:bb:cc'
export const DOOR = '24:6f:28:11:22:33'

/**
 * A pretend hub for tests: it answers "link ..." commands as firmware/main/link.c does, with
 * ESP-IDF's log prefix, so the website is tested against the lines a real board prints. `out` gets
 * each line too, for a test that feeds them to a page as the board's serial output.
 */
export class FakeHub implements HubPort {
  private readonly out: (line: string) => void

  constructor(out: (line: string) => void = () => {}) {
    this.out = out
  }

  /** What the board plugged in is: a hub, a child of another, or neither. */
  role: 'hub' | 'child' | 'free' = 'hub'
  version = '1.9.0'

  lines: string[] = []
  received = new Map<string, Uint8Array>()
  listeners = new Set<(line: string) => void>()
  /** Pieces to answer "again" to once (by offset), as if they came over USB damaged. */
  garble = new Set<number>()
  /** A child that stops answering after this many bytes. */
  dropAfter: number | null = null
  silent = false
  /** Goes quiet once a transfer has started. */
  quietAfterReady = false
  oldFirmware = false
  radioOff = false
  private transfer: { mac: string; total: number; data: Uint8Array; sent: number } | null = null
  private pending: { offset: number; length: number; crc: number } | null = null
  private buffer = new Uint8Array(0)

  children = [
    { mac: BAR, name: 'Bar left', board: 'devkit-30', on: true, version: '1.9.0' },
    { mac: DOOR, name: 'Door', board: 'devkit-38', on: false, version: '1.8.1' },
  ]

  /** A board held next to the hub while it looks for boards. */
  addBoard(mac: string, name: string) {
    this.children.push({ mac, name, board: 'devkit-30', on: true, version: '1.9.0' })
    this.say(`@added ${mac} devkit-30 1.9.0 ${name}`)
  }

  /** A line of the board's own, not a hub answer. */
  print(text: string) {
    queueMicrotask(() => this.out(text))
  }

  say(text: string) {
    const line = `I (1234) link: ${text}`
    queueMicrotask(() => {
      this.listeners.forEach((listener) => listener(line))
      this.out(line)
    })
  }

  onLine(listener: (line: string) => void) {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  async sendLine(text: string) {
    this.lines.push(text)
    if (this.oldFirmware || this.silent) return
    if (this.radioOff) return this.say('@off')
    const [, verb, ...rest] = text.split(' ')
    const mac = rest[0]
    const child = this.children.find((item) => item.mac === mac)
    switch (verb) {
      case '?':
      case 'ping':
        this.say(
          this.role === 'child'
            ? `@me ${HUB} child devkit-30 ${this.version} ${BAR} Bar hub`
            : `@me ${HUB} ${this.children.length ? 'hub' : 'free'} devkit-30 ${this.version} - -`,
        )
        for (const item of this.role === 'child' ? [] : this.children) {
          this.say(
            item.on
              ? `@child ${item.mac} on -41 ${item.board} ${item.version} 1 0a0b0c0d 5420 ${item.name}`
              : `@child ${item.mac} off - ${item.board} ${item.version} - - - ${item.name}`,
          )
        }
        return this.say('@list')
      case 'leave':
        this.role = 'free'
        return this.say(`@me ${HUB} free devkit-30 ${this.version} - -`)
      case 'add':
        return this.say(rest[0] === 'stop' ? '@adding 0' : '@adding 60')
      case 'name':
        if (child) child.name = rest.slice(1).join(' ')
        return this.say(child ? `@ok ${mac}` : `@fail ${mac} lost`)
      case 'forget':
        this.children = this.children.filter((item) => item !== child)
        return this.say(`@ok ${mac}`)
      case 'cmd':
        return this.say(child?.on ? `@ok ${mac}` : `@fail ${mac} off`)
      case 'update':
        if (child?.board !== 'devkit-30') return this.say(`@fail ${mac} other-board`)
        this.say(`@ready ${mac} 65536`)
        this.say(`@ack ${mac} 32768`)
        this.say(`@ack ${mac} 65536`)
        child.version = this.version
        return this.say(`@done ${mac}`)
      case 'send': {
        if (!child?.on) return this.say(`@fail ${mac} off`)
        const total = Number(rest[2])
        this.transfer = { mac: mac!, total, data: new Uint8Array(total), sent: 0 }
        this.say(`@ready ${mac} ${total}`)
        if (this.quietAfterReady) this.silent = true
        return
      }
      case 'end': {
        const transfer = this.transfer
        if (!transfer) return this.say('@fail - lost')
        this.transfer = null
        if (transfer.sent !== transfer.total) return this.say(`@fail ${transfer.mac} damaged`)
        this.received.set(transfer.mac, transfer.data)
        return this.say(`@done ${transfer.mac}`)
      }
      case 'cancel':
        this.transfer = null
        return
    }
  }

  async sendBytes(bytes: Uint8Array) {
    const joined = new Uint8Array(this.buffer.length + bytes.length)
    joined.set(this.buffer)
    joined.set(bytes, this.buffer.length)
    this.buffer = joined
    for (;;) {
      if (!this.pending) {
        const newline = this.buffer.indexOf(10)
        if (newline < 0) return
        const text = new TextDecoder().decode(this.buffer.subarray(0, newline))
        this.buffer = this.buffer.subarray(newline + 1)
        this.lines.push(text)
        const [, , offset, length, crc] = text.split(' ')
        this.pending = { offset: Number(offset), length: Number(length), crc: parseInt(crc!, 16) }
      }
      if (this.buffer.length < this.pending.length) return
      const piece = this.buffer.subarray(0, this.pending.length)
      this.buffer = this.buffer.subarray(this.pending.length)
      const { offset, crc } = this.pending
      this.pending = null
      const transfer = this.transfer!
      if (this.silent) continue
      if (this.dropAfter !== null && transfer.sent >= this.dropAfter) {
        this.say(`@fail ${transfer.mac} off`)
        continue
      }
      if (this.garble.delete(offset) || crc32(piece) !== crc || offset !== transfer.sent) {
        this.say(`@again ${transfer.mac} ${transfer.sent}`)
        continue
      }
      transfer.data.set(piece, offset)
      transfer.sent += piece.length
      this.say(`@ack ${transfer.mac} ${transfer.sent}`)
    }
  }
}
