/**
 * The digital clock, drawn exactly as the screen draws it: a copy of firmware/main/clock_core.c
 * (whole-number maths, the same steps in the same order), so the preview is the screen pixel for
 * pixel. clockCore.test.ts runs the C and checks. Change both together.
 */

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

type Line = { top: number; scale: number; step: number }
const HOURS: Line = { top: 24, scale: 10, step: 60 }
const MINUTES: Line = { top: 124, scale: 10, step: 60 }
const DETAIL: Line = { top: 214, scale: 5, step: 30 }
const DATE_1: Line = { top: 264, scale: 3, step: 18 }
const DATE_2: Line = { top: 292, scale: 3, step: 18 }
const DOTS_TOP = 104
const DOTS_SIZE = 10

// ---- The payload ----

/** `sent` is seconds since 1970; `offsetMin` is minutes ahead of UTC. */
export function packClock(twelve: boolean, offsetMin: number, sent: number): Uint8Array {
  const out = new Uint8Array(CLOCK_PAYLOAD_BYTES)
  const view = new DataView(out.buffer)
  out.set([0x43, 0x4c, 0x4f, 0x4b])
  view.setUint16(4, 1, true)
  out[6] = twelve ? 1 : 0
  view.setInt16(8, offsetMin, true)
  view.setUint32(12, sent >>> 0, true)
  return out
}

export function parseClock(p: Uint8Array): { twelve: boolean; offsetMin: number } | null {
  if (p.length < CLOCK_PAYLOAD_BYTES || String.fromCharCode(...p.subarray(0, 4)) !== 'CLOK' || (p[4]! | (p[5]! << 8)) !== 1) {
    return null
  }
  return { twelve: p[6] !== 0, offsetMin: new DataView(p.buffer, p.byteOffset).getInt16(8, true) }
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

function drawText(text: string, line: Line, colour: number, y: number, row: Uint16Array) {
  let r = y - line.top
  if (r < 0 || r >= 7 * line.scale) return
  r = Math.floor(r / line.scale)
  const n = text.length
  const width = n * line.step - (line.step - 5 * line.scale)
  const x0 = Math.floor((CLOCK_W - width) / 2)
  for (let k = 0; k < n; k++) {
    const g = glyph(text[k]!)
    if (!g) continue
    for (let c = 0; c < 5; c++) {
      if (!(g[r]! & (0x10 >> c))) continue
      const from = x0 + k * line.step + c * line.scale
      for (let x = from; x < from + line.scale; x++) if (x >= 0 && x < CLOCK_W) row[x] = colour
    }
  }
}

const twoDigits = (v: number, leadingZero: boolean) => (v < 10 && !leadingZero ? String(v) : String(v).padStart(2, '0'))

/** Rows y0..y0+rows-1 as RGB565, row after row. `dots` is the blinking separator. */
export function renderClock(f: ClockFace, dots: boolean, y0: number, rows: number, out: Uint16Array) {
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
  for (let r = 0; r < rows; r++) {
    const y = y0 + r
    const row = out.subarray(r * CLOCK_W, (r + 1) * CLOCK_W)
    const n = CLOCK_H - 1
    row.fill(rgb(Math.floor((10 * (n - y) + 18 * y) / n), Math.floor((14 * (n - y) + 24 * y) / n), Math.floor((28 * (n - y) + 44 * y) / n)))
    drawText(hours, HOURS, DIGITS, y, row)
    drawText(minutes, MINUTES, DIGITS, y, row)
    drawText(detail, DETAIL, ACCENT, y, row)
    drawText(date1, DATE_1, DATE, y, row)
    drawText(date2, DATE_2, DATE, y, row)
    if (dots && f.known && y >= DOTS_TOP && y < DOTS_TOP + DOTS_SIZE) {
      row.fill(ACCENT, 70, 80)
      row.fill(ACCENT, 90, 100)
    }
  }
}

/** The whole clock as RGBA for a 170 x 320 canvas. */
export function clockImage(f: ClockFace, dots: boolean, into?: ImageData): ImageData {
  const frame = new Uint16Array(CLOCK_W * CLOCK_H)
  renderClock(f, dots, 0, CLOCK_H, frame)
  const image = into ?? new ImageData(CLOCK_W, CLOCK_H)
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
