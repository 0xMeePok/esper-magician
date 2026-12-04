/**
 * Two more people for the home page's hero, drawn a pixel at a time like the hairclip girl
 * (wearArt.ts), each wearing the real screen on its side:
 *
 * - the host, chest up from the chin, the callout clipped to her blazer as a name tag;
 * - a blonde guy in profile with the shot counter on the side of his head, knocking back a shot every
 *   SHOT_PERIOD_MS. He is drawn in three layers: the backdrop, his head (which the page turns with
 *   the screen as he tips it back), and his shoulders, arm and glass in front, cropped like
 *   the girl's.
 */
export const ART = 88

type Rgb = readonly [number, number, number]
type Grid = string[][]

const C: Readonly<Record<string, Rgb>> = {
  k: [27, 24, 34], // outline
  h: [240, 204, 178], // skin
  H: [214, 172, 146], // skin, shaded
  m: [150, 70, 70], // mouth
  e: [24, 20, 26], // eye, brows
  y: [232, 196, 104], // blonde hair
  Y: [250, 230, 160], // its shine
  j: [188, 144, 64], // its shadow
  f: [170, 126, 60], // brows
  i: [70, 132, 198], // blue eyes
  v: [250, 248, 244], // the white of an eye
  l: [196, 116, 106], // lips
  w: [246, 244, 240], // white shirt
  W: [214, 210, 206], // its shade
  b: [44, 46, 60], // charcoal blazer
  B: [64, 68, 86], // its lapels
  n: [214, 168, 60], // gold buttons
  o: [242, 132, 58], // orange tee
  O: [206, 104, 40], // its shade
  g: [224, 236, 244], // shot glass
  G: [168, 190, 206], // its edge
  a: [236, 156, 40], // the shot
  d: [214, 236, 226], // mint disc (the host)
  D: [198, 226, 214],
  p: [250, 222, 200], // peach disc (the shots guy)
  P: [240, 206, 182],
}

const inEllipse = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) =>
  ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1

function grid(): Grid {
  return Array.from({ length: ART }, () => Array<string>(ART).fill('.'))
}

function setter(g: Grid) {
  return (x: number, y: number, v: string) => {
    x = Math.round(x)
    y = Math.round(y)
    if (x >= 0 && y >= 0 && x < ART && y < ART) g[y]![x] = v
  }
}

/** Outlines everything that isn't backdrop where it meets backdrop or nothing. */
function outline(g: Grid, backdrop: string): Grid {
  const out = g.map((row) => row.slice())
  const isBack = (v: string | undefined) => v === undefined || v === '.' || backdrop.includes(v)
  for (let y = 0; y < ART; y++) {
    for (let x = 0; x < ART; x++) {
      if (isBack(g[y]![x])) continue
      if (isBack(g[y - 1]?.[x]) || isBack(g[y + 1]?.[x]) || isBack(g[y]![x - 1]) || isBack(g[y]![x + 1])) out[y]![x] = 'k'
    }
  }
  return out
}

/** Paints the grid into RGBA, `drop` rows lower. */
function paint(g: Grid, out: Uint8ClampedArray, drop = 0): Uint8ClampedArray {
  for (let y = 0; y < ART; y++) {
    for (let x = 0; x < ART; x++) {
      const i = (y * ART + x) * 4
      const rgb = C[g[y - drop]?.[x] ?? '.']
      if (!rgb) {
        out[i + 3] = 0
        continue
      }
      out[i] = rgb[0]
      out[i + 1] = rgb[1]
      out[i + 2] = rgb[2]
      out[i + 3] = 255
    }
  }
  return out
}

/** A disc behind them, two-toned like the girl's: by default the same size and place as hers. */
function disc(g: Grid, light: string, dark: string, at: { x: number; y: number; r: number } = { x: 44, y: 46, r: 40 }) {
  const set = setter(g)
  for (let y = 0; y < ART; y++) for (let x = 0; x < ART; x++) if (inEllipse(x, y, at.x, at.y, at.r, at.r)) set(x, y, y > at.y + at.r * 0.3 ? dark : light)
}

// The host ---------------------------------------------------------------------------------------

/** Where the name tag's middle sits on her, and how it leans. */
export const TAG_CLIP = { x: 61, y: 52, angle: -3 } as const

/** The host from the chin down: a smile, a white shirt and a charcoal blazer with gold buttons. */
export function tagFrame(tMs: number, out: Uint8ClampedArray): Uint8ClampedArray {
  const g = grid()
  const set = setter(g)
  disc(g, 'd', 'D')
  // She breathes: the blazer rises a pixel.
  const lift = tMs % 3600 < 1800 ? 0 : 1
  for (let y = 0; y < ART; y++) {
    for (let x = 0; x < ART; x++) {
      // Chin and jaw at the top edge, and the neck.
      if (inEllipse(x, y, 44, -4, 16, 16)) set(x, y, 'h')
      if (x >= 37 && x <= 51 && y >= 8 && y <= 30) set(x, y, y < 14 ? 'H' : 'h')
      // Shoulders and body, in the blazer.
      const top = 22 - lift
      if (y >= top && inEllipse(x, y, 44, 110 - lift, 50, 88)) set(x, y, 'b')
    }
  }
  // The open neck of the shirt: a V of white with collar points over the lapels.
  for (let y = 22 - lift; y < 58; y++) {
    const half = Math.max(0, Math.round(12 - (y - 22) * 0.36))
    for (let x = 44 - half; x <= 44 + half; x++) set(x, y, Math.abs(x - 44) > half - 2 ? 'W' : 'w')
  }
  for (let y = 22; y <= 30; y++) {
    const x = 44 - 9 + Math.round((y - 22) * 0.4)
    set(x - 1, y - lift, 'w')
    set(88 - x - 1, y - lift, 'w')
  }
  for (let y = 24; y <= 34; y++) for (let x = 36; x <= 52; x++) if (inEllipse(x, y, 44, 22, 8, 8)) set(x, y - lift, 'h')
  // Lapels: lighter bands from the collar down to the first button.
  for (let y = 26; y <= 62; y++) {
    const off = 10 + Math.round((y - 26) * 0.18)
    for (let k = 0; k < 3; k++) {
      set(44 - off - 3 + k - Math.round((62 - y) * 0.12), y - lift, 'B')
      set(44 + off + 1 + k + Math.round((62 - y) * 0.12), y - lift, 'B')
    }
  }
  // Gold buttons down the middle.
  for (const y of [64, 76]) for (let x = 43; x <= 45; x++) for (let k = 0; k < 2; k++) set(x, y + k - lift, 'n')
  // A smile on the chin's edge.
  for (let x = 40; x <= 48; x++) set(x, x === 40 || x === 48 ? 1 : 2, 'm')
  return paint(outline(g, 'dD'), out)
}

// The shots guy ----------------------------------------------------------------------------------

/** His disc, drawn DROP rows higher: where the girl's and the host's are, once he's shown. */
const GUY_DISC = { x: 44, y: 34, r: 40 } as const

/** One shot: rest, raise the glass, tip his head back, put it down. */
export const SHOT_PERIOD_MS = 3000
/** His neck, which his head turns about (art pixels, as drawn). */
const PIVOT = { x: 45, y: 60 } as const
/** He's drawn this many rows higher than he's shown, so he sits in the frame as the girl does. */
const DROP = 12
/** His neck, as shown: where the page turns his head about. */
export const SHOT_PIVOT = { x: PIVOT.x, y: PIVOT.y + DROP } as const
/** Where the shot counter's middle sits on the side of his head, and how it leans. */
export const SHOT_CLIP = { x: 53, y: 31 + DROP, angle: -6 } as const

const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t))
const span = (t: number, from: number, to: number) => ease((t - from) / (to - from))

/** How far the glass is up (0..1) and his head back (degrees, clockwise) at `nowMs`. */
export function shotMotion(nowMs: number): { raise: number; tip: number } {
  const t = ((nowMs % SHOT_PERIOD_MS) + SHOT_PERIOD_MS) % SHOT_PERIOD_MS
  const raise = span(t, 900, 1300) - span(t, 2150, 2550)
  const tip = 32 * (span(t, 1300, 1500) - span(t, 1950, 2200))
  return { raise, tip }
}

/** True while the shot counter should feel itself tipped, so it counts this one. */
export function shotTipped(nowMs: number): boolean {
  return shotMotion(nowMs).tip > 16
}

function rotate(x: number, y: number, degrees: number) {
  const r = (degrees * Math.PI) / 180
  const dx = x - PIVOT.x
  const dy = y - PIVOT.y
  return { x: PIVOT.x + dx * Math.cos(r) - dy * Math.sin(r), y: PIVOT.y + dx * Math.sin(r) + dy * Math.cos(r) }
}

/** The peach disc behind him; it stays put while he moves. */
export function shotBackFrame(out: Uint8ClampedArray): Uint8ClampedArray {
  const g = grid()
  disc(g, 'p', 'P', GUY_DISC)
  return paint(g, out, DROP)
}

/** His face from the front, facing left: the leftmost column of skin on each row, forehead to chin. */
const PROFILE: Readonly<Record<number, number>> = {
  18: 31, 19: 30, 20: 29, 21: 28, 22: 28, 23: 27, 24: 27, 25: 26, 26: 26, 27: 26, 28: 25, 29: 25,
  30: 26, 31: 26, 32: 25, 33: 24, 34: 23, 35: 22, 36: 21, 37: 20, 38: 19, 39: 19, 40: 20, 41: 22,
  42: 23, 43: 22, 44: 22, 45: 23, 46: 22, 47: 23, 48: 24, 49: 23, 50: 23, 51: 24, 52: 25,
}

/** The underside of his jaw at column `x`: a clean, square line from the chin back up to the ear. */
const jawline = (x: number) => (x <= 41 ? 53 - (x - 25) * 0.25 : 49 - (x - 41) * 1.4)

/** His head in profile, facing left: a swept-back blonde quiff, and a square jaw. */
export function shotHeadFrame(tMs: number, out: Uint8ClampedArray): Uint8ClampedArray {
  const g = grid()
  const set = setter(g)
  const blink = tMs % 3900 > 3760
  for (let y = 0; y < ART; y++) {
    for (let x = 0; x < ART; x++) {
      // The neck, a touch forward at the throat, in shadow under his jaw and down the back.
      const front = 35 - (y > 55 && y < 60 ? 1 : 0)
      if (x >= front && x <= 51 && y >= 44 && y <= 64) set(x, y, x > 47 || y < jawline(x) + 4 ? 'H' : 'h')
      // The back of his skull.
      if (inEllipse(x, y, 45, 31, 18, 20)) set(x, y, 'h')
      // His face, from the profile line back, down to the jaw.
      const edge = PROFILE[y]
      if (edge !== undefined && x >= edge && x <= 48 && y <= jawline(x)) set(x, y, 'h')
    }
  }
  // A little shadow in the eye socket.
  for (let x = 25; x <= 27; x++) set(x, 31, 'H')
  // Lips: a slight smile.
  set(23, 44, 'l')
  set(24, 44, 'l')
  for (let x = 23; x <= 25; x++) set(x, 45, 'l')
  set(26, 44, 'H')
  set(23, 46, 'l')
  set(24, 46, 'l')
  // Under the nose, and the crease of the chin.
  set(21, 41, 'H')
  set(25, 48, 'H')
  // The eye: a white, a blue iris under a clean lid line, and lashes.
  if (blink) {
    for (let x = 25; x <= 29; x++) set(x, 33, 'e')
  } else {
    for (let x = 25; x <= 29; x++) set(x, 32, 'e')
    set(25, 33, 'v')
    set(26, 33, 'i')
    set(27, 33, 'i')
    set(28, 33, 'e')
    set(26, 34, 'H')
    set(27, 34, 'H')
    set(24, 32, 'e')
  }
  // A strong, tidy brow.
  for (let x = 24; x <= 31; x++) set(x, 29 + (x > 28 ? 1 : 0), 'f')
  for (let x = 25; x <= 29; x++) set(x, 30 - (x > 28 ? 1 : 0), 'f')
  // Ear, under where the counter clips on.
  for (let y = 33; y <= 42; y++) for (let x = 47; x <= 52; x++) if (inEllipse(x, y, 49.5, 37.5, 3, 5)) set(x, y, y > 35 && x === 49 ? 'H' : 'h')
  // Hair: a blonde quiff swept up off his forehead and back over the crown, short and neat at the
  // sides and the back.
  const hair = (x: number, y: number): 'top' | 'short' | null => {
    // The quiff rises at the front, highest over his brow, and runs back to the crown.
    const lift = x < 46 ? Math.max(0, 6 - Math.abs(x - 33) * 0.4) : 0
    if (x >= 26 && inEllipse(x, y, 45, 18, 20, 11 + lift) && y <= 21 - (x < 32 ? (32 - x) * 0.5 : 0)) return 'top'
    // Back and crown, down to a clean neckline.
    if (x >= 55 && inEllipse(x, y, 45, 31, 19, 21) && y <= 43 - (x - 55) * 0.2) return y > 24 ? 'short' : 'top'
    // The sides, cut short above the ear, and a neat sideburn.
    if (x >= 45 && x <= 58 && y >= 18 && y <= 32 - Math.max(0, 50 - x)) return 'short'
    if (x >= 44 && x <= 46 && y >= 26 && y <= 35) return 'short'
    return null
  }
  for (let y = 0; y < ART; y++) {
    for (let x = 0; x < ART; x++) {
      const kind = hair(x, y)
      if (!kind) continue
      if (kind === 'short') {
        set(x, y, 'j')
        continue
      }
      // Shine along the top of the sweep, and a few long strands running up and back.
      const shine = !hair(x, y - 2) || (!hair(x, y - 4) && x < 52)
      const strand = (x + y) % 9 === 0 && hair(x, y - 3) === 'top'
      set(x, y, shine ? 'Y' : strand ? 'j' : 'y')
    }
  }
  return paint(outline(g, ''), out, DROP)
}

/** Where his neck, drawn in front, takes over from his head. */
const NECK_TOP = 58
/** His lips, where the glass's rim goes (art pixels, before his head tips). */
const LIPS = { x: 21, y: 45 } as const

/**
 * His shoulders in an orange long-sleeved tee, and the arm that brings the shot up to his lips. The
 * glass's rim stays on his lips as he tips his head back, `tip` degrees (how far the page has
 * actually turned his head; by default, as far as shotMotion says), and upends the shot into him.
 */
export function shotFrontFrame(nowMs: number, out: Uint8ClampedArray, tip = shotMotion(nowMs).tip): Uint8ClampedArray {
  const g = grid()
  const set = setter(g)
  const { raise, tip: drinking } = shotMotion(nowMs)
  // His shoulders in the tee, cropped like hers (wearArt.ts), with a short neck above. The base of
  // his neck stays put while his head tips back on it.
  for (let y = NECK_TOP; y < ART; y++) {
    for (let x = 34; x <= 51; x++) {
      if (x < 35 && (y < 56 || y > 60)) continue
      set(x, y, x > 47 ? 'H' : 'h')
    }
  }
  for (let y = 0; y < ART; y++) for (let x = 0; x < ART; x++) if (y >= 62 && inEllipse(x, y, 48, 80, 34, 18)) set(x, y, x > 66 ? 'O' : 'o')
  // The collar of the tee around his neck.
  for (let x = 36; x <= 52; x++) set(x, 62 + (Math.abs(x - 44) < 5 ? 1 : 0), 'O')
  // The glass, by its rim: held in front of his chest, or on his lips (which turn with his head),
  // tilting from upright to upended as his head goes back.
  const lips = rotate(LIPS.x, LIPS.y, tip)
  const rest = { x: 21, y: 61 }
  const rim = { x: rest.x + (lips.x - 1 - rest.x) * raise, y: rest.y + (lips.y - rest.y) * raise }
  const lean = ((raise * (24 + (tip / 32) * 96)) * Math.PI) / 180
  const cos = Math.cos(lean)
  const sin = Math.sin(lean)
  // His hand holds the glass halfway down; his arm comes from his shoulder, the elbow out in front
  // of him as he lifts it.
  const hand = { x: rim.x - 5 * sin, y: rim.y + 5 * cos }
  const shoulder = { x: 40, y: 70 }
  const elbow = { x: 30 - 14 * raise, y: 80 - 20 * raise }
  const limb = (from: { x: number; y: number }, to: { x: number; y: number }, w0: number, w1: number, skinFrom = 2) => {
    for (let i = 0; i <= 20; i++) {
      const f = i / 20
      const x = from.x + (to.x - from.x) * f
      const y = from.y + (to.y - from.y) * f
      const w = w0 + (w1 - w0) * f
      for (let dx = -w; dx <= w; dx++) for (let dy = -w; dy <= w; dy++) if (dx * dx + dy * dy <= w * w) set(x + dx, y + dy, f >= skinFrom ? 'h' : 'O')
    }
  }
  limb(shoulder, elbow, 5, 4)
  limb(elbow, { x: hand.x + 2 * cos, y: hand.y + 2 * sin }, 4, 3.5, 0.82)
  // The shot glass, wider at the rim: full until his head is back, then empty. Each pixel is looked
  // up on the glass, so it stays solid at any angle.
  const half = (down: number) => (down < 3 ? 4 : down > 7 ? 2 : 3)
  for (let y = Math.floor(rim.y - 14); y <= rim.y + 14; y++) {
    for (let x = Math.floor(rim.x - 14); x <= rim.x + 14; x++) {
      const dx = x - rim.x
      const dy = y - rim.y
      const across = Math.round(dx * cos + dy * sin)
      const down = Math.round(-dx * sin + dy * cos)
      if (down < 0 || down > 9) continue
      const h = half(down)
      // Fingers round the glass, on our side of it.
      if (across === h + 1 && down >= 3 && down <= 6) set(x, y, 'h')
      if (Math.abs(across) > h) continue
      const full = drinking <= 16 && down >= 3
      set(x, y, Math.abs(across) === h || down === 9 ? 'G' : full ? 'a' : 'g')
    }
  }
  // Outlined, but not across the top of his neck, where it joins the head behind.
  const lined = outline(g, '')
  for (let x = 35; x <= 51; x++) if (g[NECK_TOP]![x] === 'h' || g[NECK_TOP]![x] === 'H') lined[NECK_TOP]![x] = g[NECK_TOP]![x]!
  return paint(lined, out, DROP)
}
