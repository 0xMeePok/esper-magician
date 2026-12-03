import { useSyncExternalStore } from 'react'
import { encode } from 'uqr'
import { clearCalloutPicture, readCalloutPicture, writeCalloutPicture } from './calloutPictureDb.ts'
import type { Size } from './crop.ts'
import { mediaKind } from './upload.ts'

/**
 * The Callout example: a name and a short description, typed on the Pictures page, with an
 * optional picture and an optional QR code for a link. It goes on the screen as a still picture,
 * drawn here so the preview and what is sent match.
 */
export type CalloutText = { name: string; description: string }
/** The QR code: on or off, and the link it opens. The link is kept while it is off. */
export type CalloutQr = { on: boolean; link: string }
/** The picture chosen for the callout, decoded and ready to draw. */
export type CalloutPicture = { id: string; name: string; image: ImageBitmap }

export const CALLOUT_DEFAULT: CalloutText = { name: 'Alex', description: 'Host tonight. Ask me about the specials.' }
export const CALLOUT_QR_DEFAULT: CalloutQr = { on: false, link: '' }
export const CALLOUT_LIMITS = { name: 28, description: 120, link: 300 } as const

const KEY = 'esper-magician:callout'
const QR_KEY = 'esper-magician:callout-qr'

function readText(): CalloutText {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<CalloutText> | null
    if (!raw) return CALLOUT_DEFAULT
    return {
      name: typeof raw.name === 'string' ? raw.name.slice(0, CALLOUT_LIMITS.name) : CALLOUT_DEFAULT.name,
      description: typeof raw.description === 'string' ? raw.description.slice(0, CALLOUT_LIMITS.description) : CALLOUT_DEFAULT.description,
    }
  } catch {
    return CALLOUT_DEFAULT
  }
}

function readQr(): CalloutQr {
  try {
    const raw = JSON.parse(localStorage.getItem(QR_KEY) ?? 'null') as Partial<CalloutQr> | null
    if (!raw) return CALLOUT_QR_DEFAULT
    return { on: raw.on === true, link: typeof raw.link === 'string' ? raw.link.slice(0, CALLOUT_LIMITS.link) : '' }
  } catch {
    return CALLOUT_QR_DEFAULT
  }
}

function store(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage off: it lasts until the page reloads.
  }
}

type State = { text: CalloutText; qr: CalloutQr; picture: CalloutPicture | null }

let state: State | null = null
const listeners = new Set<() => void>()

function calloutState(): State {
  state ??= { text: readText(), qr: readQr(), picture: null }
  return state
}

function update(next: Partial<State>) {
  state = { ...calloutState(), ...next }
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function calloutText(): CalloutText {
  return calloutState().text
}

export function calloutQr(): CalloutQr {
  return calloutState().qr
}

export function calloutPictureNow(): CalloutPicture | null {
  return calloutState().picture
}

export function setCalloutText(next: CalloutText) {
  const text = { name: next.name.slice(0, CALLOUT_LIMITS.name), description: next.description.slice(0, CALLOUT_LIMITS.description) }
  store(KEY, text)
  update({ text })
}

export function setCalloutQr(next: CalloutQr) {
  const qr = { on: next.on, link: next.link.slice(0, CALLOUT_LIMITS.link) }
  store(QR_KEY, qr)
  update({ qr })
}

/** For tests: forget what was typed and the picture. */
export function resetCalloutText() {
  state = null
  pictureLoad = null
  pictureTouched = false
  listeners.forEach((listener) => listener())
}

export function useCalloutText(): CalloutText {
  return useSyncExternalStore(subscribe, calloutText, calloutText)
}

export function useCalloutQr(): CalloutQr {
  return useSyncExternalStore(subscribe, calloutQr, calloutQr)
}

export function useCalloutPicture(): CalloutPicture | null {
  return useSyncExternalStore(subscribe, calloutPictureNow, calloutPictureNow)
}

/** Changes whenever what the screen would show does, so "On the screen" can tell. */
export function calloutVersion(
  text: CalloutText = calloutText(),
  qr: CalloutQr = calloutQr(),
  picture: CalloutPicture | null = calloutPictureNow(),
): string {
  const parts = [text.name, text.description]
  const code = qr.on ? calloutQrCode(qr.link) : null
  if (code?.ok) parts.push(`qr:${code.url}`)
  if (picture) parts.push(`picture:${picture.id}`)
  return parts.join('\n')
}

// ---- The QR code ----

/** White around the code, in modules: the size the QR standard asks for. */
export const QR_QUIET = 4
/** Screen pixels per module: below 3 a phone struggles to read it off this small screen. */
export const QR_MIN_SCALE = 3
const QR_MAX_SCALE = 4
/** The widest the white square may be, leaving a little of the card on either side. */
const QR_MAX_PANEL = 160

export const QR_ERRORS = {
  empty: 'Type a link for the QR code.',
  invalid: 'That doesn’t look like a link. Try something like https://example.com.',
  tooLong: 'That link is too long to scan from this small screen. Try a shorter one.',
} as const

export type QrResult = { ok: true; url: string; modules: boolean[][]; scale: number } | { ok: false; error: string }

/** Screen pixels per module for a code this many modules wide, quiet zone included in the fit. */
export function qrScale(modules: number): number {
  return Math.min(QR_MAX_SCALE, Math.floor(QR_MAX_PANEL / (modules + QR_QUIET * 2)))
}

/** The link as a phone will open it: http(s) only, with https:// added to a bare address. */
export function normaliseLink(link: string): string | null {
  const trimmed = link.trim()
  if (!trimmed || /\s/.test(trimmed)) return null
  const withScheme = /^[a-z][a-z\d+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`
  let url: URL
  try {
    url = new URL(withScheme)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  // A bare word ("hello") is not an address; "localhost" is no use to a phone either.
  if (!url.hostname.includes('.') || url.hostname.endsWith('.')) return null
  return withScheme
}

let lastQr: { link: string; result: QrResult } | null = null

/** The QR code for a link, or why there is none. */
export function calloutQrCode(link: string): QrResult {
  if (lastQr?.link === link) return lastQr.result
  const result = makeQr(link)
  lastQr = { link, result }
  return result
}

function makeQr(link: string): QrResult {
  if (!link.trim()) return { ok: false, error: QR_ERRORS.empty }
  const url = normaliseLink(link)
  if (!url) return { ok: false, error: QR_ERRORS.invalid }
  let modules: boolean[][]
  try {
    // Low error correction keeps the code small, so each module is bigger on the screen; a
    // screen doesn't get scratched like paper. It goes higher when that costs no extra size.
    modules = encode(url, { ecc: 'L', boostEcc: true, border: 0 }).data
  } catch {
    return { ok: false, error: QR_ERRORS.tooLong }
  }
  const scale = qrScale(modules.length)
  if (scale < QR_MIN_SCALE) return { ok: false, error: QR_ERRORS.tooLong }
  return { ok: true, url, modules, scale }
}

// ---- The picture ----

export const PICTURE_ERRORS = {
  gif: 'GIFs can’t go on the callout. Choose a still JPEG, PNG or WebP picture.',
  animated: 'That picture moves. The callout needs a still JPEG, PNG or WebP picture.',
  type: 'Choose a JPEG, PNG or WebP picture.',
  unreadable: 'This browser couldn’t open that picture. Try another one.',
} as const

const bytesAt = (bytes: Uint8Array, offset: number, text: string) =>
  [...text].every((char, index) => bytes[offset + index] === char.charCodeAt(0))

/** True for a GIF, an animated PNG or an animated WebP, whatever the file is called. */
export function isAnimatedImage(bytes: Uint8Array): boolean {
  if (bytesAt(bytes, 0, 'GIF8')) return true
  if (bytes[0] === 0x89 && bytesAt(bytes, 1, 'PNG')) {
    // An animated PNG has an acTL chunk before its first image data.
    let offset = 8
    while (offset + 8 <= bytes.length) {
      const length = ((bytes[offset]! << 24) | (bytes[offset + 1]! << 16) | (bytes[offset + 2]! << 8) | bytes[offset + 3]!) >>> 0
      if (bytesAt(bytes, offset + 4, 'acTL')) return true
      if (bytesAt(bytes, offset + 4, 'IDAT')) return false
      offset += 12 + length
    }
    return false
  }
  if (bytesAt(bytes, 0, 'RIFF') && bytesAt(bytes, 8, 'WEBP') && bytesAt(bytes, 12, 'VP8X')) {
    return ((bytes[20] ?? 0) & 0x02) !== 0
  }
  return false
}

/** Why a file can't be the callout's picture, or null when it can. */
export async function pictureProblem(file: File): Promise<string | null> {
  const kind = mediaKind(file)
  if (kind === 'animated') return PICTURE_ERRORS.gif
  if (kind === 'unsupported') return PICTURE_ERRORS.type
  const head = new Uint8Array(await file.slice(0, 64 * 1024).arrayBuffer())
  if (bytesAt(head, 0, 'GIF8')) return PICTURE_ERRORS.gif
  if (isAnimatedImage(head)) return PICTURE_ERRORS.animated
  return null
}

let pictureLoad: Promise<void> | null = null
/** Set once a picture is chosen or removed here, so a slow load can't undo it. */
let pictureTouched = false

function showPicture(picture: CalloutPicture | null) {
  const previous = calloutState().picture
  update({ picture })
  if (previous && previous !== picture) previous.image.close?.()
}

/** Brings back the picture kept from last time. Safe to call often: it loads once. */
export function loadCalloutPicture(): Promise<void> {
  pictureLoad ??= (async () => {
    try {
      const stored = await readCalloutPicture()
      if (!stored || pictureTouched) return
      const image = await createImageBitmap(stored.blob)
      if (pictureTouched) {
        image.close?.()
        return
      }
      showPicture({ id: stored.id, name: stored.name, image })
    } catch {
      // Storage off or the picture can't be read any more: the callout shows its letter.
    }
  })()
  return pictureLoad
}

/**
 * Makes a file the callout's picture and keeps it in this browser. Resolves with what is wrong
 * with it instead, when it is a GIF, moves, or can't be opened; the picture shown stays as it was.
 */
export async function chooseCalloutPicture(file: File): Promise<string | null> {
  const problem = await pictureProblem(file)
  if (problem) return problem
  let image: ImageBitmap
  try {
    image = await createImageBitmap(file)
  } catch {
    return PICTURE_ERRORS.unreadable
  }
  if (!image.width || !image.height) return PICTURE_ERRORS.unreadable
  pictureTouched = true
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  showPicture({ id, name: file.name, image })
  try {
    await writeCalloutPicture({ id, name: file.name, type: file.type, blob: file })
  } catch {
    // Not kept for next time (storage off or full), but it is on the callout for now.
  }
  return null
}

export async function removeCalloutPicture() {
  pictureTouched = true
  showPicture(null)
  try {
    await clearCalloutPicture()
  } catch {
    // Nothing kept to remove.
  }
}

// ---- Layout ----

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif'
const BACKGROUND = '#eff6ff'
const ACCENT = '#0f766e'
const NAME = '#111111'
const DESCRIPTION = '#4a4a4a'

/** Measures text in a CSS font, like a canvas's measureText. */
export type Measure = (text: string, font: string) => number

export type CalloutContent = { name: string; description: string; picture: boolean; qr: QrResult | null }

type TextStyle = { size: number; line: number; weight: 400 | 700 }
type TextOp = {
  kind: 'text'
  role: 'name' | 'description'
  lines: string[]
  font: string
  lineHeight: number
  x: number
  y: number
  width: number
  align: 'left' | 'center'
  /** Some words didn't fit and it ends in an ellipsis. */
  truncated: boolean
  /** A word was too long for a line and was split. */
  broken: boolean
}

export type CalloutOp =
  | { kind: 'avatar'; x: number; y: number; size: number }
  | { kind: 'bar'; x: number; y: number; width: number; height: number }
  | TextOp
  | { kind: 'qr'; x: number; y: number; size: number; scale: number; modules: boolean[][] }

const font = (style: TextStyle) => `${style.weight} ${style.size}px ${FONT}`

/**
 * Breaks text into lines no wider than `width`. Lines end between words, or after a hyphen; a
 * word too long for a line on its own is split (`broken`). Text that doesn't fit in `maxLines`
 * ends in an ellipsis (`truncated`).
 */
export function wrap(
  measure: (text: string) => number,
  text: string,
  width: number,
  maxLines: number,
): { lines: string[]; truncated: boolean; broken: boolean } {
  const all: string[] = []
  let broken = false
  let line = ''
  const pieces = text
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .flatMap((word) => word.split(/(?<=-)(?=.)/).map((piece, index) => ({ piece, space: index === 0 })))
  for (const { piece, space } of pieces) {
    const candidate = line ? `${line}${space ? ' ' : ''}${piece}` : piece
    if (measure(candidate) <= width) {
      line = candidate
      continue
    }
    if (line) all.push(line)
    line = ''
    let rest = piece
    while (measure(rest) > width && rest.length > 1) {
      broken = true
      let cut = rest.length - 1
      while (cut > 1 && measure(rest.slice(0, cut)) > width) cut--
      all.push(rest.slice(0, cut))
      rest = rest.slice(cut)
    }
    line = rest
  }
  if (line) all.push(line)
  if (all.length <= maxLines) return { lines: all, truncated: false, broken }
  const lines = all.slice(0, Math.max(0, maxLines))
  if (lines.length === 0) return { lines, truncated: true, broken }
  let last = lines[lines.length - 1]!
  while (last.length > 0 && measure(`${last}…`) > width) last = last.slice(0, -1)
  lines[lines.length - 1] = `${last.trimEnd()}…`
  return { lines, truncated: true, broken }
}

function textOp(
  measure: Measure,
  role: TextOp['role'],
  text: string,
  style: TextStyle,
  box: { x: number; width: number; maxLines: number; align: TextOp['align'] },
): TextOp {
  const f = font(style)
  const { lines, truncated, broken } = wrap((value) => measure(value, f), text, box.width, box.maxLines)
  return { kind: 'text', role, lines, font: f, lineHeight: style.line, x: box.x, y: 0, width: box.width, align: box.align, truncated, broken }
}

const textHeight = (op: TextOp) => op.lines.length * op.lineHeight

/** One way of laying the callout out, and how well the words fit in it. */
type Candidate = { ops: CalloutOp[]; name: TextOp; description: TextOp }

/**
 * The first (biggest) layout that shows every word with no word split, or else the one that
 * keeps the name best and shows the most of the description.
 */
function pick(candidates: Candidate[]): CalloutOp[] {
  // A whole name beats a shortened one, and either beats one with a word split in two.
  const nameScore = (candidate: Candidate) => (candidate.name.broken ? 0 : 1) + (candidate.name.truncated ? 0 : 2)
  const whole = candidates.find((candidate) => nameScore(candidate) === 3 && !candidate.description.truncated)
  if (whole) return whole.ops
  const shown = (candidate: Candidate) => candidate.description.lines.join('').length - (candidate.description.truncated ? 1 : 0)
  let best = candidates[0]!
  for (const candidate of candidates) {
    const better = nameScore(candidate) === nameScore(best) ? shown(candidate) > shown(best) : nameScore(candidate) > nameScore(best)
    if (better) best = candidate
  }
  return best.ops
}

/**
 * Where everything goes on the screen, `size` turned the way it stands (wider than tall when it's
 * on its side). With a QR code: the code along the bottom (beside the words on its side), as big
 * as scans well, and the picture, name and description in the rest. Without one: everything
 * centred, the picture big (beside the words on its side). Sizes step down until the words fit;
 * words that still don't fit end in an ellipsis rather than running off the screen.
 */
export function layoutCallout(measure: Measure, size: Size, content: CalloutContent): CalloutOp[] {
  const wide = size.width > size.height
  if (content.qr?.ok) return wide ? layoutWideWithQr(measure, size, content, content.qr) : layoutWithQr(measure, size, content, content.qr)
  return wide ? layoutWide(measure, size, content) : layoutCentred(measure, size, content)
}

type Step = { avatar: number; name: TextStyle; nameLines: number; description: TextStyle }
type Area = { left: number; top: number; width: number; height: number }

/** Picture, name, a short rule and the description, centred one under another in `area`. */
function stacked(measure: Measure, area: Area, content: CalloutContent, step: Step, gaps: { avatar: number; rule: number }): Candidate {
  const centre = area.left + area.width / 2
  const name = textOp(measure, 'name', content.name || ' ', step.name, { x: centre, width: area.width, maxLines: step.nameLines, align: 'center' })
  const ruled = gaps.rule > 0
  const above = step.avatar + gaps.avatar + textHeight(name) + (ruled ? gaps.rule + 4 + gaps.rule : gaps.avatar)
  const description = textOp(measure, 'description', content.description, step.description, {
    x: centre,
    width: area.width,
    maxLines: Math.max(0, Math.floor((area.height - above) / step.description.line)),
    align: 'center',
  })
  const total = above + textHeight(description)
  let top = area.top + Math.max(0, Math.round((area.height - total) / 2))
  const ops: CalloutOp[] = [{ kind: 'avatar', x: Math.round(centre - step.avatar / 2), y: top, size: step.avatar }]
  top += step.avatar + gaps.avatar
  ops.push({ ...name, y: top })
  top += textHeight(name)
  if (ruled) {
    ops.push({ kind: 'bar', x: centre - 20, y: top + gaps.rule, width: 40, height: 4 })
    top += gaps.rule + 4 + gaps.rule
  } else top += gaps.avatar
  if (description.lines.length) ops.push({ ...description, y: top })
  return { ops, name, description }
}

/** The picture beside the name, and the description under both, in the middle of `area`. */
function besideName(measure: Measure, area: Area, content: CalloutContent, step: Step, gap: number): Candidate {
  const nameX = area.left + step.avatar + 10
  const name = textOp(measure, 'name', content.name || ' ', step.name, { x: nameX, width: area.left + area.width - nameX, maxLines: step.nameLines, align: 'left' })
  const header = Math.max(step.avatar, textHeight(name))
  const description = textOp(measure, 'description', content.description, step.description, {
    x: area.left,
    width: area.width,
    maxLines: Math.max(0, Math.floor((area.height - header - gap) / step.description.line)),
    align: 'left',
  })
  const total = header + (description.lines.length ? gap + textHeight(description) : 0)
  const top = area.top + Math.max(0, Math.round((area.height - total) / 2))
  const ops: CalloutOp[] = [
    { kind: 'avatar', x: area.left, y: top + Math.round((header - step.avatar) / 2), size: step.avatar },
    { ...name, y: top + Math.round((header - textHeight(name)) / 2) },
  ]
  if (description.lines.length) ops.push({ ...description, y: top + header + gap })
  return { ops, name, description }
}

/** The picture on the left, and the name, a short rule and the description beside it. */
function besideWords(measure: Measure, area: Area, content: CalloutContent, step: Step): Candidate {
  const gap = 16
  const x = area.left + step.avatar + gap
  const width = area.left + area.width - x
  const name = textOp(measure, 'name', content.name || ' ', step.name, { x, width, maxLines: step.nameLines, align: 'left' })
  const above = textHeight(name) + 10 + 4 + 10
  const description = textOp(measure, 'description', content.description, step.description, {
    x,
    width,
    maxLines: Math.max(0, Math.floor((area.height - above) / step.description.line)),
    align: 'left',
  })
  const words = above + textHeight(description)
  let top = area.top + Math.max(0, Math.round((area.height - words) / 2))
  const ops: CalloutOp[] = [{ kind: 'avatar', x: area.left, y: area.top + Math.round((area.height - step.avatar) / 2), size: step.avatar }]
  ops.push({ ...name, y: top })
  top += textHeight(name)
  ops.push({ kind: 'bar', x, y: top + 10, width: 40, height: 4 })
  top += 24
  if (description.lines.length) ops.push({ ...description, y: top })
  return { ops, name, description }
}

function layoutCentred(measure: Measure, size: Size, content: CalloutContent): CalloutOp[] {
  const padding = 16
  const area = { left: padding, top: padding, width: size.width - padding * 2, height: size.height - padding * 2 }
  const steps: Step[] = [
    { avatar: content.picture ? 96 : 64, name: { size: 24, line: 30, weight: 700 }, nameLines: 3, description: { size: 16, line: 22, weight: 400 } },
    { avatar: content.picture ? 80 : 56, name: { size: 22, line: 27, weight: 700 }, nameLines: 3, description: { size: 15, line: 20, weight: 400 } },
    { avatar: content.picture ? 64 : 48, name: { size: 20, line: 24, weight: 700 }, nameLines: 3, description: { size: 14, line: 18, weight: 400 } },
  ]
  return pick(steps.map((step) => stacked(measure, area, content, step, { avatar: 14, rule: 10 })))
}

/** On its side, with no code: the picture on the left, the words beside it. */
function layoutWide(measure: Measure, size: Size, content: CalloutContent): CalloutOp[] {
  const padding = 16
  const area = { left: padding, top: padding, width: size.width - padding * 2, height: size.height - padding * 2 }
  const steps: Step[] = [
    { avatar: content.picture ? 104 : 72, name: { size: 24, line: 30, weight: 700 }, nameLines: 2, description: { size: 16, line: 22, weight: 400 } },
    { avatar: content.picture ? 88 : 64, name: { size: 22, line: 27, weight: 700 }, nameLines: 2, description: { size: 15, line: 20, weight: 400 } },
    { avatar: content.picture ? 72 : 56, name: { size: 20, line: 24, weight: 700 }, nameLines: 3, description: { size: 14, line: 18, weight: 400 } },
    { avatar: content.picture ? 64 : 48, name: { size: 18, line: 22, weight: 700 }, nameLines: 3, description: { size: 13, line: 16, weight: 400 } },
  ]
  return pick(steps.map((step) => besideWords(measure, area, content, step)))
}

// The picture beside the name saves height for the description; a long name goes under it.
const BESIDE: Step[] = [
  { avatar: 56, name: { size: 18, line: 22, weight: 700 }, nameLines: 2, description: { size: 14, line: 18, weight: 400 } },
  { avatar: 48, name: { size: 16, line: 20, weight: 700 }, nameLines: 3, description: { size: 13, line: 16, weight: 400 } },
  { avatar: 40, name: { size: 15, line: 19, weight: 700 }, nameLines: 3, description: { size: 13, line: 16, weight: 400 } },
]
const UNDER: Step = { avatar: 44, name: { size: 16, line: 20, weight: 700 }, nameLines: 2, description: { size: 13, line: 16, weight: 400 } }

/** The words in `area`, laid out to go with the code. */
function nextToCode(measure: Measure, area: Area, content: CalloutContent, code: CalloutOp): CalloutOp[] {
  const candidates = BESIDE.map((step) => besideName(measure, area, content, step, 8))
  candidates.push(stacked(measure, area, content, UNDER, { avatar: 6, rule: 0 }))
  return [...pick(candidates), code]
}

const qrOp = (qr: Extract<QrResult, { ok: true }>, x: number, y: number, panel: number): CalloutOp => ({
  kind: 'qr',
  x,
  y,
  size: panel,
  scale: qr.scale,
  modules: qr.modules,
})

function layoutWithQr(measure: Measure, size: Size, content: CalloutContent, qr: Extract<QrResult, { ok: true }>): CalloutOp[] {
  const margin = 8
  const gap = 8
  const panel = (qr.modules.length + QR_QUIET * 2) * qr.scale
  const code = qrOp(qr, Math.floor((size.width - panel) / 2), size.height - margin - panel, panel)
  const area = { left: margin, top: margin, width: size.width - margin * 2, height: code.y - gap - margin }
  return nextToCode(measure, area, content, code)
}

/** On its side: the code on the right, as tall as the screen allows, and the words to its left. */
function layoutWideWithQr(measure: Measure, size: Size, content: CalloutContent, qr: Extract<QrResult, { ok: true }>): CalloutOp[] {
  const margin = 8
  const gap = 10
  const panel = (qr.modules.length + QR_QUIET * 2) * qr.scale
  // The white square may come closer to the edge than the margin: its own quiet zone is margin enough.
  const code = qrOp(qr, size.width - Math.min(margin, Math.floor((size.height - panel) / 2)) - panel, Math.floor((size.height - panel) / 2), panel)
  const area = { left: margin, top: margin, width: code.x - gap - margin, height: size.height - margin * 2 }
  return nextToCode(measure, area, content, code)
}

// ---- Drawing ----

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

/** What the callout shows now: the words, the picture if there is one, the QR code if it's on. */
export function calloutContent(text: CalloutText, qr: CalloutQr, picture: CalloutPicture | null): CalloutContent {
  return { name: text.name, description: text.description, picture: picture !== null, qr: qr.on ? calloutQrCode(qr.link) : null }
}

function drawAvatar(context: Context, op: Extract<CalloutOp, { kind: 'avatar' }>, name: string, picture: CalloutPicture | null) {
  const radius = op.size / 2
  const cx = op.x + radius
  const cy = op.y + radius
  context.save()
  context.beginPath()
  context.arc(cx, cy, radius, 0, Math.PI * 2)
  context.fillStyle = ACCENT
  context.fill()
  if (picture) {
    // Cover the circle with the middle of the picture, ringed in the accent colour.
    const { width, height } = picture.image
    const side = Math.min(width, height)
    context.clip()
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    context.drawImage(picture.image, (width - side) / 2, (height - side) / 2, side, side, op.x, op.y, op.size, op.size)
    context.restore()
    context.beginPath()
    context.arc(cx, cy, radius - 1, 0, Math.PI * 2)
    context.lineWidth = 2
    context.strokeStyle = ACCENT
    context.stroke()
    return
  }
  // No picture: the name's first letter on the accent colour.
  context.fillStyle = '#ffffff'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.font = `700 ${Math.round(op.size * 0.47)}px ${FONT}`
  context.fillText((name.trim()[0] ?? '?').toUpperCase(), cx, cy + 1)
  context.restore()
}

function drawQr(context: Context, op: Extract<CalloutOp, { kind: 'qr' }>) {
  // Black on white, every module on whole screen pixels so the edges stay sharp.
  context.fillStyle = '#ffffff'
  context.fillRect(op.x, op.y, op.size, op.size)
  context.fillStyle = '#000000'
  const origin = QR_QUIET * op.scale
  op.modules.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) context.fillRect(op.x + origin + x * op.scale, op.y + origin + y * op.scale, op.scale, op.scale)
    }),
  )
}

/** Draws the callout at the screen's size. */
export function drawCallout(
  context: Context,
  size: Size,
  text: CalloutText,
  qr: CalloutQr = CALLOUT_QR_DEFAULT,
  picture: CalloutPicture | null = null,
) {
  context.fillStyle = BACKGROUND
  context.fillRect(0, 0, size.width, size.height)
  const measure: Measure = (value, f) => {
    context.font = f
    return context.measureText(value).width
  }
  for (const op of layoutCallout(measure, size, calloutContent(text, qr, picture))) {
    if (op.kind === 'avatar') drawAvatar(context, op, text.name, picture)
    else if (op.kind === 'qr') drawQr(context, op)
    else if (op.kind === 'bar') {
      context.fillStyle = ACCENT
      context.fillRect(op.x, op.y, op.width, op.height)
    } else {
      context.fillStyle = op.role === 'name' ? NAME : DESCRIPTION
      context.font = op.font
      context.textAlign = op.align
      context.textBaseline = 'middle'
      op.lines.forEach((line, index) => context.fillText(line, op.x, op.y + index * op.lineHeight + op.lineHeight / 2))
    }
  }
}

/**
 * The callout as a PNG at the screen's size (upright), to be sent like any other still. `turn` is
 * how the screen stands (exampleTurn.ts): it is laid out that way up, then turned onto the screen.
 */
export async function calloutPicture(size: Size, turn = 0): Promise<Blob> {
  await loadCalloutPicture()
  const sideways = (turn & 1) === 1
  const read = sideways ? { width: size.height, height: size.width } : size
  const drawn = new OffscreenCanvas(read.width, read.height)
  const context = drawn.getContext('2d')
  if (!context) throw new Error('No 2D canvas in this browser.')
  drawCallout(context, read, calloutText(), calloutQr(), calloutPictureNow())
  if ((turn & 3) === 0) return drawn.convertToBlob({ type: 'image/png' })
  const screen = new OffscreenCanvas(size.width, size.height)
  const onScreen = screen.getContext('2d')
  if (!onScreen) throw new Error('No 2D canvas in this browser.')
  // Turned left (pins on the right), the callout's top-left is the screen's top-right; and so on.
  const [x, y] = [[0, 0], [size.width, 0], [size.width, size.height], [0, size.height]][turn & 3]!
  onScreen.translate(x!, y!)
  onScreen.rotate(((turn & 3) * Math.PI) / 2)
  onScreen.drawImage(drawn, 0, 0)
  return screen.convertToBlob({ type: 'image/png' })
}

/** Words for screen readers: what the callout shows. */
export function calloutDescription(text: CalloutText, qr: CalloutQr, picture: CalloutPicture | null): string {
  const code = qr.on ? calloutQrCode(qr.link) : null
  return [`Callout: ${text.name}. ${text.description}`, picture ? ' With a picture.' : '', code?.ok ? ` QR code for ${code.url}.` : ''].join('')
}
