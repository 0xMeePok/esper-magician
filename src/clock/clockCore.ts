/**
 * The digital clock, drawn exactly as the screen draws it: a copy of firmware/main/clock_core.c
 * (whole-number maths, the same steps in the same order), so the preview is the screen pixel for
 * pixel. clockCore.test.ts runs the C and checks. Change both together.
 */

/** The screen, upright. Sideways, the clock is drawn 320 wide and 170 tall and turned onto it. */
export const CLOCK_W = 170
export const CLOCK_H = 320
export const CLOCK_PAYLOAD_BYTES = 16

export type ClockFace = {
  known: boolean
  twelve: boolean
  hour: number
  minute: number
  second: number
  /** 0 Sunday .. 6 Saturday */
  weekday: number
  day: number
  /** 0 January .. 11 December */
  month: number
}

const rgb = (r: number, g: number, b: number) => ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3)
const DIGITS = rgb(255, 255, 255)
const ACCENT = rgb(45, 212, 191)
const DATE = rgb(150, 162, 188)

export const DIGIT_FONT = [
  [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e],
  [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  [0x0e, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1f],
  [0x1f, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0e],
  [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02],
  [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e],
  [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e],
  [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
]

export const LETTER_FONT = [
  [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11], [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e],
  [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e], [0x1e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1e],
  [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f], [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
  [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0f], [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e], [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0c],
  [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11], [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f],
  [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11], [0x11, 0x11, 0x19, 0x15, 0x13, 0x11, 0x11],
  [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e], [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10],
  [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d], [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11],
  [0x0f, 0x10, 0x10, 0x0e, 0x01, 0x01, 0x1e], [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e], [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
  [0x11, 0x11, 0x11, 0x15, 0x15, 0x15, 0x0a], [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11],
  [0x11, 0x11, 0x11, 0x0a, 0x04, 0x04, 0x04], [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f],
]

const DASH = [0x00, 0x00, 0x00, 0x1f, 0x00, 0x00, 0x00]

function glyph(c: string): number[] | null {
  const code = c.charCodeAt(0)
  if (code >= 48 && code <= 57) return DIGIT_FONT[code - 48]!
  if (code >= 65 && code <= 90) return LETTER_FONT[code - 65]!
  return c === '-' ? DASH : null
}

const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

/** How the screen stands: 0 upright, 1 sideways with its pins on the right, 2 upside down, 3 pins on the left. */
export type ClockTurn = 0 | 1 | 2 | 3

/** Letters are 5 x 7 dots of `scale` pixels, `step` apart, centred on x `middle`. */
type Line = { top: number; scale: number; step: number; middle: number }
const DOTS_SIZE = 10

type Layout = {
  w: number
  h: number
  hours: Line
  minutes: Line
  detail: Line
  date1: Line
  date2: Line
  /** The day and the date on one line, in date1. */
  oneDateLine: boolean
  dots: [number, number][]
}

/** Upright: hours over minutes, the separator's dots side by side between them. */
const TALL: Layout = {
  w: CLOCK_W,
  h: CLOCK_H,
  hours: { top: 24, scale: 10, step: 60, middle: 85 },
  minutes: { top: 124, scale: 10, step: 60, middle: 85 },
  detail: { top: 214, scale: 5, step: 30, middle: 85 },
  date1: { top: 264, scale: 3, step: 18, middle: 85 },
  date2: { top: 292, scale: 3, step: 18, middle: 85 },
  oneDateLine: false,
  dots: [[70, 104], [90, 104]],
}

/** Sideways: hours and minutes side by side, the dots one over the other between them, then the seconds and the date. */
const WIDE: Layout = {
  w: CLOCK_H,
  h: CLOCK_W,
  hours: { top: 16, scale: 10, step: 60, middle: 80 },
  minutes: { top: 16, scale: 10, step: 60, middle: 240 },
  detail: { top: 100, scale: 4, step: 24, middle: 160 },
  date1: { top: 138, scale: 3, step: 18, middle: 160 },
  date2: { top: 138, scale: 3, step: 18, middle: 160 },
  oneDateLine: true,
  dots: [[155, 30], [155, 62]],
}

const layout = (turn: number) => (turn & 1 ? WIDE : TALL)
/** The clock as the person reads it: 170 x 320 upright or upside down, 320 x 170 sideways. */
export const clockWidth = (turn: number) => layout(turn).w
export const clockHeight = (turn: number) => layout(turn).h

// ---- The payload ----

/** `sent` is seconds since 1970; `offsetMin` is minutes ahead of UTC. */
export function packClock(twelve: boolean, offsetMin: number, sent: number, turn: ClockTurn = 0): Uint8Array {
  const out = new Uint8Array(CLOCK_PAYLOAD_BYTES)
  const view = new DataView(out.buffer)
  out.set([0x43, 0x4c, 0x4f, 0x4b])
  view.setUint16(4, 1, true)
  out[6] = twelve ? 1 : 0
  out[7] = turn & 3
  view.setInt16(8, offsetMin, true)
  view.setUint32(12, sent >>> 0, true)
  return out
}

export function parseClock(p: Uint8Array): { twelve: boolean; offsetMin: number; turn: ClockTurn } | null {
  if (p.length < CLOCK_PAYLOAD_BYTES || String.fromCharCode(...p.subarray(0, 4)) !== 'CLOK' || (p[4]! | (p[5]! << 8)) !== 1) {
    return null
  }
  return { twelve: p[6] !== 0, offsetMin: new DataView(p.buffer, p.byteOffset).getInt16(8, true), turn: (p[7]! & 3) as ClockTurn }
}

// ---- Time ----

/** The face at `localS`: seconds since 1970 in local time (UTC plus the offset). */
export function clockFaceAt(localS: number, twelve: boolean): ClockFace {
  const s = Math.max(0, Math.floor(localS))
  const days = Math.floor(s / 86400)
  const secs = s % 86400
  const z = days + 719468
  const era = Math.floor(z / 146097)
  const doe = z - era * 146097
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365)
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100))
  const mp = Math.floor((5 * doy + 2) / 153)
  return {
    known: true,
    twelve,
    hour: Math.floor(secs / 3600),
    minute: Math.floor(secs / 60) % 60,
    second: secs % 60,
    weekday: (days + 4) % 7,
    day: doy - Math.floor((153 * mp + 2) / 5) + 1,
    month: mp < 10 ? mp + 2 : mp - 10,
  }
}

/** Before the screen has been told the time. */
export const UNKNOWN_FACE: ClockFace = { known: false, twelve: false, hour: 0, minute: 0, second: 0, weekday: 0, day: 1, month: 0 }

// ---- Drawing ----

function drawText(text: string, line: Line, colour: number, y: number, w: number, out: Uint16Array, at: number, xStep: number) {
  let r = y - line.top
  if (r < 0 || r >= 7 * line.scale) return
  r = Math.floor(r / line.scale)
  const n = text.length
  const width = n * line.step - (line.step - 5 * line.scale)
  const x0 = Math.trunc((2 * line.middle - width) / 2)
  for (let k = 0; k < n; k++) {
    const g = glyph(text[k]!)
    if (!g) continue
    for (let c = 0; c < 5; c++) {
      if (!(g[r]! & (0x10 >> c))) continue
      const from = x0 + k * line.step + c * line.scale
      for (let x = from; x < from + line.scale; x++) if (x >= 0 && x < w) out[at + x * xStep] = colour
    }
  }
}

const twoDigits = (v: number, leadingZero: boolean) => (v < 10 && !leadingZero ? String(v) : String(v).padStart(2, '0'))

/**
 * The clock's rows y0..y0+rows-1 as RGB565, turned `turn` (clockWidth(turn) pixels a row). Pixel
 * (x, r) goes to out[start + r * rowStep + x * xStep]; the defaults lay the rows out one after another.
 */
export function renderClock(
  f: ClockFace,
  dots: boolean,
  turn: number,
  y0: number,
  rows: number,
  out: Uint16Array,
  start = 0,
  rowStep = clockWidth(turn),
  xStep = 1,
) {
  const l = layout(turn)
  let hours = '--'
  let minutes = '--'
  let detail = ''
  let date1 = 'SET TIME'
  let date2 = 'OVER USB'
  if (f.known) {
    const h = f.twelve ? (f.hour % 12 === 0 ? 12 : f.hour % 12) : f.hour
    hours = twoDigits(h, !f.twelve)
    minutes = twoDigits(f.minute, true)
    detail = f.twelve ? (f.hour < 12 ? 'AM' : 'PM') : twoDigits(f.second, true)
    date1 = WEEKDAYS[f.weekday]!
    date2 = `${twoDigits(f.day, false)} ${MONTHS[f.month]!}`
  }
  if (l.oneDateLine) date1 = `${date1} ${date2}`
  const n = l.h - 1
  for (let r = 0; r < rows; r++) {
    const y = y0 + r
    const at = start + r * rowStep
    const bg = rgb(Math.floor((10 * (n - y) + 18 * y) / n), Math.floor((14 * (n - y) + 24 * y) / n), Math.floor((28 * (n - y) + 44 * y) / n))
    for (let x = 0; x < l.w; x++) out[at + x * xStep] = bg
    drawText(hours, l.hours, DIGITS, y, l.w, out, at, xStep)
    drawText(minutes, l.minutes, DIGITS, y, l.w, out, at, xStep)
    drawText(detail, l.detail, ACCENT, y, l.w, out, at, xStep)
    drawText(date1, l.date1, DATE, y, l.w, out, at, xStep)
    if (!l.oneDateLine) drawText(date2, l.date2, DATE, y, l.w, out, at, xStep)
    if (!dots || !f.known) continue
    for (const [dx, dy] of l.dots) {
      if (y < dy || y >= dy + DOTS_SIZE) continue
      for (let x = dx; x < dx + DOTS_SIZE; x++) out[at + x * xStep] = ACCENT
    }
  }
}

/** The whole clock as RGBA, as the person reads it: clockWidth(turn) x clockHeight(turn). */
export function clockImage(f: ClockFace, dots: boolean, turn: number, into?: ImageData): ImageData {
  const w = clockWidth(turn)
  const h = clockHeight(turn)
  const frame = new Uint16Array(w * h)
  renderClock(f, dots, turn, 0, h, frame)
  const image = into && into.width === w && into.height === h ? into : new ImageData(w, h)
  for (let i = 0; i < frame.length; i++) {
    const v = frame[i]!
    const r = (v >> 11) & 31
    const g = (v >> 5) & 63
    const b = v & 31
    image.data[i * 4] = (r << 3) | (r >> 2)
    image.data[i * 4 + 1] = (g << 2) | (g >> 4)
    image.data[i * 4 + 2] = (b << 3) | (b >> 2)
    image.data[i * 4 + 3] = 255
  }
  return image
}

/** The time on this computer, as the face the screen would show, and its minutes ahead of UTC. */
export function localClock(now: Date, twelve: boolean): { face: ClockFace; offsetMin: number } {
  const offsetMin = -now.getTimezoneOffset()
  return { face: clockFaceAt(Math.floor(now.getTime() / 1000) + offsetMin * 60, twelve), offsetMin }
}
