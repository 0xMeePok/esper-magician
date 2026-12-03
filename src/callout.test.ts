import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CALLOUT_DEFAULT,
  PICTURE_ERRORS,
  QR_ERRORS,
  QR_MIN_SCALE,
  QR_QUIET,
  calloutContent,
  calloutPictureNow,
  calloutQrCode,
  calloutVersion,
  chooseCalloutPicture,
  drawCallout,
  isAnimatedImage,
  layoutCallout,
  loadCalloutPicture,
  normaliseLink,
  resetCalloutText,
  type CalloutContent,
  type CalloutOp,
  type Measure,
} from './callout.ts'
import { readCalloutPicture } from './calloutPictureDb.ts'
import { SCREEN } from './screens.ts'

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
  resetCalloutText()
  // Node can't decode pictures: a stand-in.
  vi.stubGlobal('createImageBitmap', async (blob: Blob) => ({ width: 300, height: 200, close() {}, size: blob.size }))
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** Roughly how wide system-ui is: just over half the font size per character. */
const measure: Measure = (text, font) => text.length * Number(/(\d+)px/.exec(font)![1]) * 0.56

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const ascii = (text: string) => [...text].map((char) => char.charCodeAt(0))
const chunk = (type: string, length = 0) => [0, 0, 0, length, ...ascii(type), ...Array<number>(length).fill(0), 0, 0, 0, 0]
const STILL_PNG = new Uint8Array([...PNG_SIGNATURE, ...chunk('IHDR', 13), ...chunk('IDAT', 4), ...chunk('IEND')])
const ANIMATED_PNG = new Uint8Array([...PNG_SIGNATURE, ...chunk('IHDR', 13), ...chunk('acTL', 8), ...chunk('IDAT', 4)])
const webp = (flags: number) => new Uint8Array([...ascii('RIFF'), 0, 0, 0, 0, ...ascii('WEBPVP8X'), 10, 0, 0, 0, flags, 0, 0, 0])
const GIF = new Uint8Array([...ascii('GIF89a'), 1, 0, 1, 0])

const LONG_NAME = 'Bartholomew Fitzgerald-Smith'
const LONG_DESCRIPTION =
  'Head bartender and resident storyteller. Ask about the secret menu, the weekly quiz night, and the best seat in the house.'

function rect(op: CalloutOp) {
  const height = op.kind === 'text' ? op.lines.length * op.lineHeight : op.kind === 'bar' ? op.height : op.size
  const width = op.kind === 'text' || op.kind === 'bar' ? op.width : op.size
  const left = op.kind === 'text' && op.align === 'center' ? op.x - op.width / 2 : op.x
  return { left, top: op.y, right: left + width, bottom: op.y + height }
}

/** The screen on its side, as the callout is laid out for it. */
const SIDEWAYS = { width: SCREEN.height, height: SCREEN.width }

function inBounds(op: CalloutOp, size: { width: number; height: number } = SCREEN) {
  const { left, top, right, bottom } = rect(op)
  return left >= 0 && top >= 0 && right <= size.width && bottom <= size.height
}

function overlap(a: CalloutOp, b: CalloutOp) {
  const [p, q] = [rect(a), rect(b)]
  return p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom
}

describe('the QR code', () => {
  it('takes http(s) links, adds https:// to a bare address, and turns down the rest', () => {
    expect(normaliseLink('https://esper-magician.vercel.app')).toBe('https://esper-magician.vercel.app')
    expect(normaliseLink('  example.com/menu ')).toBe('https://example.com/menu')
    for (const bad of ['', 'hello', 'not a link', 'ftp://example.com', 'javascript:alert(1)', 'https://', 'http://localhost:3000']) {
      expect(normaliseLink(bad)).toBeNull()
    }
    expect(calloutQrCode('')).toEqual({ ok: false, error: QR_ERRORS.empty })
    expect(calloutQrCode('   ')).toEqual({ ok: false, error: QR_ERRORS.empty })
    expect(calloutQrCode('not a link')).toEqual({ ok: false, error: QR_ERRORS.invalid })
    expect(calloutQrCode(`https://example.com/${'a'.repeat(200)}`)).toEqual({ ok: false, error: QR_ERRORS.tooLong })
  })

  it('is big enough to scan: at least 3 screen pixels a module, with its quiet zone, inside the screen', () => {
    for (const link of ['example.com', 'https://esper-magician.vercel.app', `https://example.com/${'menu/'.repeat(20)}`]) {
      const code = calloutQrCode(link)
      if (!code.ok) throw new Error(code.error)
      expect(code.scale).toBeGreaterThanOrEqual(QR_MIN_SCALE)
      const [qr] = layoutCallout(measure, SCREEN, { name: 'Alex', description: 'Hi', picture: false, qr: code }).filter((op) => op.kind === 'qr')
      if (qr?.kind !== 'qr') throw new Error('no QR code laid out')
      expect(qr.size).toBe((code.modules.length + QR_QUIET * 2) * code.scale)
      expect(Number.isInteger(qr.x) && Number.isInteger(qr.y)).toBe(true)
      expect(inBounds(qr)).toBe(true)
      // Finder squares in three corners: dark ring, light ring, dark centre.
      const n = code.modules.length
      for (const [x, y] of [[0, 0], [n - 7, 0], [0, n - 7]] as const) {
        expect(code.modules[y]![x]).toBe(true)
        expect(code.modules[y + 1]![x + 1]).toBe(false)
        expect(code.modules[y + 3]![x + 3]).toBe(true)
      }
    }
  })

  it('draws black modules on whole pixels inside a white square', () => {
    const rects: Array<{ fill: string; x: number; y: number; w: number; h: number }> = []
    const context = {
      fillStyle: '',
      font: '',
      fillRect(x: number, y: number, w: number, h: number) {
        rects.push({ fill: String(this.fillStyle), x, y, w, h })
      },
      measureText: (text: string) => ({ width: measure(text, context.font) }),
      fillText() {},
      save() {},
      restore() {},
      beginPath() {},
      arc() {},
      fill() {},
    }
    drawCallout(context as never, SCREEN, CALLOUT_DEFAULT, { on: true, link: 'esper-magician.vercel.app' })
    const white = rects.find((rect) => rect.fill === '#ffffff')!
    const black = rects.filter((rect) => rect.fill === '#000000')
    expect(black.length).toBeGreaterThan(100)
    const scale = black[0]!.w
    expect(scale).toBeGreaterThanOrEqual(QR_MIN_SCALE)
    for (const rect of black) {
      expect([rect.x, rect.y].every(Number.isInteger)).toBe(true)
      expect(rect.x).toBeGreaterThanOrEqual(white.x + QR_QUIET * scale)
      expect(rect.y).toBeGreaterThanOrEqual(white.y + QR_QUIET * scale)
      expect(rect.x + rect.w).toBeLessThanOrEqual(white.x + white.w - QR_QUIET * scale)
      expect(rect.y + rect.h).toBeLessThanOrEqual(white.y + white.h - QR_QUIET * scale)
    }
  })
})

describe('the callout layout', () => {
  const cases: Array<[string, CalloutContent]> = []
  for (const qr of [null, calloutQrCode('https://esper-magician.vercel.app'), calloutQrCode(`https://example.com/${'menu/'.repeat(20)}`)]) {
    for (const picture of [false, true]) {
      cases.push([`short, qr ${qr ? 'on' : 'off'}, picture ${picture}`, { name: 'Alex', description: 'Host tonight.', picture, qr }])
      cases.push([`long, qr ${qr ? 'on' : 'off'}, picture ${picture}`, { name: LONG_NAME, description: LONG_DESCRIPTION, picture, qr }])
      cases.push([`no description, qr ${qr ? 'on' : 'off'}, picture ${picture}`, { name: 'Alex', description: '', picture, qr }])
    }
  }

  const sizes = cases.flatMap(([name, content]) => [
    [`upright, ${name}`, SCREEN, content] as const,
    [`on its side, ${name}`, SIDEWAYS, content] as const,
  ])

  it.each(sizes)('keeps everything on the screen without overlapping: %s', (_, size, content) => {
    const ops = layoutCallout(measure, size, content)
    expect(ops.find((op) => op.kind === 'avatar')).toBeTruthy()
    expect(ops.some((op) => op.kind === 'qr')).toBe(Boolean(content.qr?.ok))
    for (const op of ops) expect(inBounds(op, size), JSON.stringify({ ...op, modules: undefined })).toBe(true)
    for (const [index, op] of ops.entries()) {
      for (const other of ops.slice(index + 1)) expect(overlap(op, other), `${op.kind} and ${other.kind}`).toBe(false)
    }
    for (const op of ops) {
      if (op.kind !== 'text') continue
      for (const line of op.lines) expect(measure(line, op.font)).toBeLessThanOrEqual(op.width)
      // Readable on a 1.9-inch screen.
      expect(Number(/(\d+)px/.exec(op.font)![1])).toBeGreaterThanOrEqual(13)
    }
  })

  it('on its side, puts the picture beside the words and the QR code beside both', () => {
    const plain = layoutCallout(measure, SIDEWAYS, { name: 'Alex', description: CALLOUT_DEFAULT.description, picture: true, qr: null })
    const avatar = rect(plain.find((op) => op.kind === 'avatar')!)
    const words = plain.filter((op) => op.kind === 'text').map(rect)
    expect(words.every((word) => word.left >= avatar.right)).toBe(true)
    expect(plain.filter((op) => op.kind === 'text').every((op) => !op.truncated)).toBe(true)

    const withQr = layoutCallout(measure, SIDEWAYS, { name: 'Alex', description: CALLOUT_DEFAULT.description, picture: true, qr: calloutQrCode('example.com') })
    const code = rect(withQr.find((op) => op.kind === 'qr')!)
    expect(withQr.filter((op) => op.kind !== 'qr').every((op) => rect(op).right <= code.left)).toBe(true)
    // As big as it is upright: it scans just as well.
    const upright = rect(layoutCallout(measure, SCREEN, calloutContent(CALLOUT_DEFAULT, { on: true, link: 'example.com' }, null)).find((op) => op.kind === 'qr')!)
    expect(code.right - code.left).toBe(upright.right - upright.left)
  })

  it('shows short words whole, and ends long ones in an ellipsis rather than dropping them', () => {
    const withQr = calloutQrCode('https://esper-magician.vercel.app')
    for (const qr of [null, withQr]) {
      const short = layoutCallout(measure, SCREEN, { name: 'Alex', description: CALLOUT_DEFAULT.description, picture: true, qr })
      expect(short.filter((op) => op.kind === 'text').every((op) => !op.truncated)).toBe(true)
      expect(short.filter((op) => op.kind === 'text').map((op) => op.lines.join(' '))).toEqual(['Alex', CALLOUT_DEFAULT.description])
    }
    const long = layoutCallout(measure, SCREEN, { name: LONG_NAME, description: LONG_DESCRIPTION.repeat(2), picture: true, qr: withQr })
    const description = long.find((op) => op.kind === 'text' && op.role === 'description')
    if (description?.kind !== 'text') throw new Error('no description')
    expect(description.truncated).toBe(true)
    expect(description.lines.at(-1)).toMatch(/…$/)
  })

  it('keeps a long name whole, breaking only after a hyphen', () => {
    for (const qr of [null, calloutQrCode('https://esper-magician.vercel.app')]) {
      for (const description of ['Hi', LONG_DESCRIPTION]) {
        const name = layoutCallout(measure, SCREEN, { name: LONG_NAME, description, picture: true, qr }).find((op) => op.kind === 'text' && op.role === 'name')
        if (name?.kind !== 'text') throw new Error('no name')
        expect(name.broken || name.truncated).toBe(false)
        expect(name.lines.join(' ').replace('- ', '-')).toBe(LONG_NAME)
      }
    }
  })

  it('makes room for a picture: bigger without a QR code than with one', () => {
    const size = (content: CalloutContent) => layoutCallout(measure, SCREEN, content).find((op) => op.kind === 'avatar')!
    const base = { name: 'Alex', description: 'Host tonight.', qr: null }
    expect((size({ ...base, picture: true }) as { size: number }).size).toBeGreaterThan((size({ ...base, picture: false }) as { size: number }).size)
    expect((size({ ...base, picture: true, qr: calloutQrCode('example.com') }) as { size: number }).size).toBeLessThan(
      (size({ ...base, picture: true }) as { size: number }).size,
    )
  })

  it('leaves the QR code off when the link is wrong, and says so in the version only when it is on', () => {
    expect(calloutContent(CALLOUT_DEFAULT, { on: true, link: 'nope' }, null).qr).toEqual({ ok: false, error: QR_ERRORS.invalid })
    expect(layoutCallout(measure, SCREEN, calloutContent(CALLOUT_DEFAULT, { on: true, link: 'nope' }, null)).some((op) => op.kind === 'qr')).toBe(false)
    const plain = calloutVersion(CALLOUT_DEFAULT, { on: false, link: 'example.com' }, null)
    expect(plain).toBe(`${CALLOUT_DEFAULT.name}\n${CALLOUT_DEFAULT.description}`)
    expect(calloutVersion(CALLOUT_DEFAULT, { on: true, link: 'example.com' }, null)).not.toBe(plain)
    expect(calloutVersion(CALLOUT_DEFAULT, { on: true, link: 'nope' }, null)).toBe(plain)
  })
})

describe('the callout picture', () => {
  it('spots GIFs and moving PNGs and WebPs from their bytes', () => {
    expect(isAnimatedImage(GIF)).toBe(true)
    expect(isAnimatedImage(ANIMATED_PNG)).toBe(true)
    expect(isAnimatedImage(STILL_PNG)).toBe(false)
    expect(isAnimatedImage(webp(0x02))).toBe(true)
    expect(isAnimatedImage(webp(0x10))).toBe(false)
  })

  it('turns down GIFs, moving pictures and other files, keeping what it had', async () => {
    expect(await chooseCalloutPicture(new File([GIF], 'party.gif', { type: 'image/gif' }))).toBe(PICTURE_ERRORS.gif)
    expect(await chooseCalloutPicture(new File([GIF], 'sneaky.png', { type: 'image/png' }))).toBe(PICTURE_ERRORS.gif)
    expect(await chooseCalloutPicture(new File([ANIMATED_PNG], 'moving.png', { type: 'image/png' }))).toBe(PICTURE_ERRORS.animated)
    expect(await chooseCalloutPicture(new File([webp(0x02)], 'moving.webp', { type: 'image/webp' }))).toBe(PICTURE_ERRORS.animated)
    expect(await chooseCalloutPicture(new File(['hi'], 'notes.txt', { type: 'text/plain' }))).toBe(PICTURE_ERRORS.type)
    vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('broken')))
    expect(await chooseCalloutPicture(new File([STILL_PNG], 'broken.png', { type: 'image/png' }))).toBe(PICTURE_ERRORS.unreadable)
    expect(calloutPictureNow()).toBeNull()
    expect(await readCalloutPicture()).toBeNull()
  })

  it('keeps a still picture in this browser and brings it back next visit', async () => {
    expect(await chooseCalloutPicture(new File([STILL_PNG], 'me.png', { type: 'image/png' }))).toBeNull()
    const chosen = calloutPictureNow()
    expect(chosen?.name).toBe('me.png')
    expect(calloutVersion()).toContain(`picture:${chosen!.id}`)
    expect((await readCalloutPicture())?.name).toBe('me.png')
    resetCalloutText() // a new visit
    expect(calloutPictureNow()).toBeNull()
    await loadCalloutPicture()
    expect(calloutPictureNow()?.id).toBe(chosen!.id)
  })
})
