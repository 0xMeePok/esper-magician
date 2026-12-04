import { DIGIT_FONT, LETTER_FONT } from '../clock/clockCore.ts'

/**
 * The proximity screen and how near is worked out, exactly as the screen does it: a copy of
 * firmware/main/near_core.c (whole-number maths, the same steps in the same order), so the preview
 * is the screen pixel for pixel. nearCore.test.ts runs the C and checks. Change both together.
 */

export const NEAR_W = 170
export const NEAR_H = 320
export const NEAR_MAX = 8
export const NEAR_PAYLOAD_BYTES = 8
/** dBm two boards hear each other at 1 m apart, until the pair is calibrated. */
export const NEAR_DEFAULT_REF = -50
export const NEAR_LIST_ROWS = 6

/** Nearest last, as on the board: far10 is 10-20 m, far20 20-30 m, far30 30-40 m, far40 40 m or more. */
export const ZONES = ['unseen', 'away', 'far40', 'far30', 'far20', 'far10', 'room', 'close', 'here'] as const
export type Zone = (typeof ZONES)[number]

export type NearItem = { name: string; zone: Zone; cm: number }
export type NearView = { own: string; pairing: boolean; items: NearItem[] }

/** C's integer division: towards zero. */
const div = (a: number, b: number) => Math.trunc(a / b)
const rgb = (r: number, g: number, b: number) => ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3)

const WHITE = rgb(255, 255, 255)
const DIM = rgb(150, 162, 188)
const FAINT = rgb(90, 100, 120)
const RING = rgb(40, 60, 90)
const ACCENT = rgb(45, 212, 191)

/** Each paired board's colour, on the radar and in the list (and on the page, as CSS). */
export const PALETTE_RGB = [
  [45, 212, 191],
  [251, 191, 36],
  [244, 114, 182],
  [96, 165, 250],
  [163, 230, 53],
  [248, 113, 113],
  [192, 132, 252],
  [253, 224, 71],
] as const
const PALETTE = PALETTE_RGB.map(([r, g, b]) => rgb(r, g, b))

// ---- Distance ----

/** 100 x 10^(d / 25) cm for d = -20 .. 50 dB weaker than at 1 m. */
const DISTANCE_CM = [
  16, 17, 19, 21, 23, 25, 28, 30, 33, 36, 40, 44, 48, 52, 58, 63, 69, 76, 83, 91, 100, 110, 120, 132, 145, 158, 174, 191, 209, 229,
  251, 275, 302, 331, 363, 398, 437, 479, 525, 575, 631, 692, 759, 832, 912, 1000, 1096, 1202, 1318, 1445, 1585, 1738, 1905, 2089,
  2291, 2512, 2754, 3020, 3311, 3631, 3981, 4365, 4786, 5248, 5754, 6310, 6918, 7586, 8318, 9120, 10000,
]

/**
 * What an uncalibrated pair counts as 1 m: NEAR_DEFAULT_REF for two DevKits, less each board's
 * antenna allowance (up to 40 dB each), since a weak antenna hears and is heard more faintly.
 */
export function nearDefaultRef(mineDb: number, theirsDb: number): number {
  const allowance = (db: number) => Math.max(0, Math.min(40, db))
  return NEAR_DEFAULT_REF - allowance(mineDb) - allowance(theirsDb)
}

export function nearDistanceCm(ref: number, rssi: number): number {
  const d = Math.max(-20, Math.min(50, ref - rssi))
  return DISTANCE_CM[d + 20]!
}

/** Where the zones meet, nearest first: 50 cm, 3 m, 10 m, 20 m, 30 m, 40 m. */
const EDGE = [50, 300, 1000, 2000, 3000, 4000]
const zoneIndex = (zone: Zone) => ZONES.indexOf(zone)
const HERE = zoneIndex('here')
/** This zone and nearer ones: heard just now. */
const HEARD = zoneIndex('far40')

/** Whether a board in this zone is heard just now (not away, not unseen). */
export const isHeard = (zone: Zone) => zoneIndex(zone) >= HEARD

function zoneOf(cm: number): Zone {
  for (let k = 0; k < EDGE.length; k++) if (cm < EDGE[k]!) return ZONES[HERE - k]!
  return 'far40'
}

/** The zone for `cm`, given the zone it was in: an edge has to be passed by 15% to change zone. */
export function nearZoneFor(cm: number, current: Zone): Zone {
  const raw = zoneOf(cm)
  const now = zoneIndex(current)
  const next = zoneIndex(raw)
  if (now < HEARD || raw === current) return raw
  if (next < now) return cm > div(EDGE[HERE - now]! * 115, 100) ? raw : current
  return cm < div(EDGE[HERE - now - 1]! * 85, 100) ? raw : current
}

export function nearSmooth(q: number, rssi: number): number {
  const s = rssi * 16
  if (q === 0) return s
  let step = div(s - q, 4)
  if (step === 0 && s !== q) step = s > q ? 1 : -1
  return q + step
}

/** a / b to the nearest whole number (b > 0), halves away from zero, as the C does. */
const nearest = (a: number, b: number) => (a >= 0 ? div(a + div(b, 2), b) : -div(-a + div(b, 2), b))

export function nearDbm(q: number): number {
  return nearest(q, 16)
}

export function nearShared(q: number, theirs: number): number {
  if (q && theirs) return nearest(q + theirs * 16, 32)
  if (q) return nearDbm(q)
  return theirs
}

// ---- The payload ----

export function packNear(): Uint8Array {
  const out = new Uint8Array(NEAR_PAYLOAD_BYTES)
  out.set(new TextEncoder().encode('NEAR'))
  out[4] = 1
  return out
}

export function parseNear(payload: Uint8Array): boolean {
  return (
    payload.length >= NEAR_PAYLOAD_BYTES &&
    new TextDecoder().decode(payload.subarray(0, 4)) === 'NEAR' &&
    (payload[4]! | (payload[5]! << 8)) === 1
  )
}

// ---- Letters ----

const DASH = [0x00, 0x00, 0x00, 0x1f, 0x00, 0x00, 0x00]
const DOT = [0x00, 0x00, 0x00, 0x00, 0x00, 0x0c, 0x0c]
const PLUS = [0x00, 0x04, 0x04, 0x1f, 0x04, 0x04, 0x00]
const TILDE = [0x00, 0x00, 0x08, 0x15, 0x02, 0x00, 0x00]

function glyph(c: string): number[] | null {
  if (c >= '0' && c <= '9') return DIGIT_FONT[c.charCodeAt(0) - 48]!
  if (c >= 'A' && c <= 'Z') return LETTER_FONT[c.charCodeAt(0) - 65]!
  return c === '-' ? DASH : c === '.' ? DOT : c === '+' ? PLUS : c === '~' ? TILDE : null
}

/** Up to `max` characters the font can draw, in capitals; anything else is left out. */
function fit(text: string, max: number): string {
  let out = ''
  for (const ch of text) {
    if (out.length >= max) break
    const c = ch >= 'a' && ch <= 'z' ? ch.toUpperCase() : ch
    if (glyph(c) || c === ' ') out += c
  }
  return out
}

/** About how many whole metres, as the screen says it: 1 to 10. */
export function nearMetres(cm: number): number {
  return Math.max(1, Math.min(10, div(cm + 50, 100)))
}

/**
 * What a board's row says on the right, five letters at most: "HERE", "~2M", "10-20", "20-30",
 * "30-40", "40M+", "AWAY" or "----".
 */
export function nearLabel(item: Pick<NearItem, 'zone' | 'cm'>): string {
  switch (item.zone) {
    case 'unseen':
      return '----'
    case 'away':
      return 'AWAY'
    case 'far40':
      return '40M+'
    case 'far30':
      return '30-40'
    case 'far20':
      return '20-30'
    case 'far10':
      return '10-20'
    case 'here':
      return 'HERE'
    default:
      return `~${nearMetres(item.cm)}M`
  }
}

// ---- Layout ----

const SCALE = 2
const STEP = 12
const TEXT_H = 7 * SCALE
const TITLE_TOP = 10
const PAIRING_TOP = 30
const CX = 85
const CY = 134
const CENTRE_R = 4
const DOT_R = 5
const LIST_TOP = 228
const ROW_H = 15
const NAME_X = 15
const NAME_CHARS = 7 // and the label after it is never more than 5
const LABEL_RIGHT = 168 // a clear gap after a 7-letter name
/** Where each zone ends on the radar: 50 cm, 3 m, 10 m, 20 m, 30 m and 40 m. */
const RINGS = [16, 36, 54, 64, 72, 80]
const FAR_R = 85 // past the last ring: 40 m or more
const NEAREST_R = 10 // clear of this board's own dot
const COS = [0, 707, 1000, 707, 0, -707, -1000, -707]
const SIN = [-1000, -707, 0, 707, 1000, 707, 0, -707]

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)

/** Between its zone's rings, as far across as its distance is across the zone. */
function radiusFor(item: NearItem): number {
  if (zoneIndex(item.zone) <= zoneIndex('far40')) return FAR_R
  const k = HERE - zoneIndex(item.zone)
  const innerCm = k ? EDGE[k - 1]! : 0
  const outerCm = EDGE[k]!
  const innerR = k ? RINGS[k - 1]! : NEAREST_R
  const outerR = RINGS[k]!
  return clamp(innerR + div((outerR - innerR) * (item.cm - innerCm), outerCm - innerCm), innerR, outerR)
}

function labelColour(zone: Zone): number {
  const z = zoneIndex(zone)
  return z >= zoneIndex('room') ? WHITE : z >= HEARD ? DIM : FAINT
}

function drawText(text: string, x0: number, top: number, colour: number, y: number, row: Uint16Array, offset: number) {
  let r = y - top
  if (r < 0 || r >= TEXT_H) return
  r = div(r, SCALE)
  for (let k = 0; k < text.length; k++) {
    const g = glyph(text[k]!)
    if (!g) continue
    for (let c = 0; c < 5; c++) {
      if (!(g[r]! & (0x10 >> c))) continue
      const from = x0 + k * STEP + c * SCALE
      for (let x = from; x < from + SCALE; x++) if (x >= 0 && x < NEAR_W) row[offset + x] = colour
    }
  }
}

const textWidth = (text: string) => (text.length ? text.length * STEP - (STEP - 5 * SCALE) : 0)

function drawCentred(text: string, top: number, colour: number, y: number, row: Uint16Array, offset: number) {
  drawText(text, div(NEAR_W - textWidth(text), 2), top, colour, y, row, offset)
}

/** Draws rows y0..y0+rows-1 of the screen into `out` (RGB565, NEAR_W per row). */
export function renderNear(view: NearView, y0: number, rows: number, out: Uint16Array) {
  const items = view.items.slice(0, NEAR_MAX)
  const count = items.length
  const own = fit(view.own, 13)
  const dots = items.map((item, i) => {
    const r = radiusFor(item)
    return { x: CX + div(r * COS[i]!, 1000), y: CY + div(r * SIN[i]!, 1000), shown: isHeard(item.zone) }
  })
  const listed = count > NEAR_LIST_ROWS ? NEAR_LIST_ROWS - 1 : count
  const names = items.slice(0, listed).map((item) => fit(item.name, NAME_CHARS))
  const labels = items.slice(0, listed).map(nearLabel)
  const more = count > listed ? `+${count - listed} MORE` : ''

  for (let r = 0; r < rows; r++) {
    const y = y0 + r
    const offset = r * NEAR_W
    const bg = rgb(
      div(8 * (NEAR_H - 1 - y) + 16 * y, NEAR_H - 1),
      div(12 * (NEAR_H - 1 - y) + 22 * y, NEAR_H - 1),
      div(26 * (NEAR_H - 1 - y) + 44 * y, NEAR_H - 1),
    )
    out.fill(bg, offset, offset + NEAR_W)
    drawCentred(own, TITLE_TOP, DIM, y, out, offset)
    if (view.pairing) drawCentred('PAIRING', PAIRING_TOP, ACCENT, y, out, offset)

    const ry = y - CY
    if (ry >= -(FAR_R + DOT_R) && ry <= FAR_R + DOT_R) {
      for (let x = 0; x < NEAR_W; x++) {
        const rx = x - CX
        const d2 = rx * rx + ry * ry
        for (const ring of RINGS) if (d2 >= (ring - 1) * (ring - 1) && d2 < ring * ring) out[offset + x] = RING
        for (let i = 0; i < count; i++) {
          const ex = x - dots[i]!.x
          const ey = y - dots[i]!.y
          if (dots[i]!.shown && ex * ex + ey * ey <= DOT_R * DOT_R) out[offset + x] = PALETTE[i]!
        }
        if (d2 <= CENTRE_R * CENTRE_R) out[offset + x] = WHITE
      }
    }

    if (count === 0) {
      drawCentred('NOT PAIRED', LIST_TOP + ROW_H, DIM, y, out, offset)
      drawCentred('PAIR ON THE', LIST_TOP + 2 * ROW_H, FAINT, y, out, offset)
      drawCentred('WEBSITE', LIST_TOP + 3 * ROW_H, FAINT, y, out, offset)
      continue
    }
    for (let i = 0; i < listed; i++) {
      const top = LIST_TOP + i * ROW_H
      if (y < top || y >= top + TEXT_H) continue
      if (y >= top + 3 && y < top + 11) out.fill(PALETTE[i]!, offset + 3, offset + 10)
      const zone = items[i]!.zone
      drawText(names[i]!, NAME_X, top, isHeard(zone) ? WHITE : FAINT, y, out, offset)
      drawText(labels[i]!, LABEL_RIGHT - textWidth(labels[i]!), top, labelColour(zone), y, out, offset)
    }
    if (more) drawText(more, NAME_X, LIST_TOP + listed * ROW_H, DIM, y, out, offset)
  }
}

/** RGB565 to RGBA, for a canvas. */
export function nearImageData(view: NearView, image?: ImageData): ImageData {
  const frame = new Uint16Array(NEAR_W * NEAR_H)
  renderNear(view, 0, NEAR_H, frame)
  const target = image ?? new ImageData(NEAR_W, NEAR_H)
  for (let i = 0; i < frame.length; i++) {
    const p = frame[i]!
    target.data[i * 4] = ((p >> 11) & 0x1f) * 255 / 31
    target.data[i * 4 + 1] = ((p >> 5) & 0x3f) * 255 / 63
    target.data[i * 4 + 2] = (p & 0x1f) * 255 / 31
    target.data[i * 4 + 3] = 255
  }
  return target
}
