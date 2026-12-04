/**
 * The home page's hairclip scene: her head in profile, facing left, drawn a pixel at a time in the
 * Shots page's style (a black wolf cut, pale skin, winged liner, plum lips and a choker). The real
 * screen lies on its side, clipped high on the side of her head at WEAR_CLIP. She blinks, and the
 * ends of her hair sway.
 */
export const WEAR_W = 88
export const WEAR_H = 88
/** Where the screen's middle sits on her, in the art's pixels, and how it leans (degrees). */
export const WEAR_CLIP = { x: 54, y: 34, angle: -8 } as const

type Rgb = readonly [number, number, number]

const C: Readonly<Record<string, Rgb>> = {
  k: [27, 24, 34], // outline
  r: [22, 18, 26], // black hair
  R: [74, 62, 94], // its sheen
  h: [244, 226, 222], // pale skin
  H: [214, 190, 192], // skin, shaded
  p: [236, 190, 196], // blush
  e: [10, 8, 14], // liner
  l: [104, 26, 56], // plum lips
  L: [150, 48, 88], // their highlight
  c: [12, 10, 16], // choker
  z: [200, 204, 214], // silver
  S: [30, 26, 36], // black top
  P: [96, 60, 118], // its purple neckline
  d: [226, 220, 244], // the disc behind her
  D: [212, 204, 236], // its lower half
}

const inEllipse = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) =>
  ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1

/** Her shape, a letter a pixel; '.' is nothing. `sway` moves the ends of her hair (pixels). */
function person(blink: boolean, sway: number): string[][] {
  const g = Array.from({ length: WEAR_H }, () => Array<string>(WEAR_W).fill('.'))
  const set = (x: number, y: number, v: string) => {
    if (x >= 0 && y >= 0 && x < WEAR_W && y < WEAR_H) g[y]![x] = v
  }
  for (let y = 0; y < WEAR_H; y++) {
    for (let x = 0; x < WEAR_W; x++) {
      // The disc behind her.
      if (inEllipse(x, y, 44, 46, 40, 40)) set(x, y, y > 58 ? 'D' : 'd')
      // Shoulders in a black top, with a purple neckline.
      if (y >= 74 && inEllipse(x, y, 48, 92, 34, 18)) set(x, y, 'S')
      // The neck, shaded where her jaw and hair keep the light off.
      if (x >= 36 && x <= 52 && y >= 56 && y <= 80) set(x, y, x > 47 || y < 61 ? 'H' : 'h')
      // Her face and skull.
      if (inEllipse(x, y, 40, 38, 20, 23)) set(x, y, 'h')
      // Jaw and chin, forward of the skull.
      if (inEllipse(x, y, 31, 50, 10, 10)) set(x, y, 'h')
    }
  }
  // The neckline's purple band, following the shoulders.
  for (let x = 30; x <= 58; x++) for (let y = 74; y <= 80; y++) if (g[y]![x] === 'S' && g[y - 2]?.[x] !== 'S') set(x, y, 'P')
  // Choker.
  for (let x = 36; x <= 52; x++) for (let y = 65; y <= 67; y++) set(x, y, 'c')
  // Nose: out past the brow line, then back in to the lip.
  const nose: [number, number][] = [
    [21, 37], [20, 38], [19, 39], [18, 40], [18, 41], [17, 42], [17, 43], [18, 44], [19, 44], [20, 45],
  ]
  for (const [x, y] of nose) for (let k = x; k <= 22; k++) set(k, y, 'h')
  // Upper lip, lips, a shaded jaw line.
  for (let x = 20; x <= 23; x++) set(x, 47, 'h')
  for (let x = 21; x <= 25; x++) set(x, 49, 'l')
  for (let x = 21; x <= 24; x++) set(x, 50, 'L')
  for (let x = 22; x <= 25; x++) set(x, 51, 'l')
  for (let x = 33; x <= 41; x++) if (g[59]![x] === 'h' || g[59]![x] === 'H') set(x, 59, 'H')
  // Blush, high on the cheekbone.
  for (let x = 27; x <= 30; x++) set(x, 44, 'p')
  for (let x = 28; x <= 31; x++) set(x, 45, 'p')
  // The eye: thick liner with a wing back towards her ear.
  if (blink) {
    for (let x = 24; x <= 30; x++) set(x, 38, 'e')
  } else {
    for (let x = 24; x <= 29; x++) set(x, 36, 'e')
    set(25, 37, 'e')
    set(26, 37, 'e')
    set(27, 37, 'r')
    set(28, 37, 'h')
    for (let x = 25; x <= 28; x++) set(x, 38, 'e')
  }
  set(30, 35, 'e')
  set(31, 34, 'e')
  // Hair: a black wolf cut over the top and back of her head, with a choppy fringe and shaggy layers
  // past the jaw.
  for (let y = 0; y < WEAR_H; y++) {
    for (let x = 0; x < WEAR_W; x++) {
      // Over the face it stops at her brow, in choppy points; behind the ear it carries on down.
      const brow = 31 + (x % 4 === 1 ? 2 : x % 4 === 2 ? 1 : 0)
      const crown = inEllipse(x, y, 46, 29, 25, 23) && (x >= 41 || y <= brow)
      const fringe = x >= 21 && x < 41 && y <= brow && inEllipse(x, y, 42, 33, 23, 28)
      // Behind the ear, layers fall past the jaw; their ends sway.
      const end = 66 + Math.round(sway * ((x - 40) / 30)) + (x % 5 === 0 ? 3 : x % 5 === 3 ? -2 : 0)
      const back = x >= 42 && x <= 70 - Math.max(0, y - 36) / 4 + (y % 5 === 0 ? 1 : 0) && y >= 24 && y <= end
      // A strand curling forward over the cheek, in front of the ear.
      const strand = x >= 38 && x <= 42 && y >= 30 && y <= 58 + (x % 2) * 2
      if (crown || fringe || back || strand) {
        const sheen = inEllipse(x, y, 46, 15, 16, 5) && !inEllipse(x, y, 46, 17, 13, 4)
        const streak = x >= 56 && x <= 66 && (x - y + 400) % 9 === 0 && y > 30 && y < end - 2
        set(x, y, sheen || streak ? 'R' : 'r')
      }
    }
  }
  // A silver stud, low on the ear lobe that peeks out under the hair.
  set(43, 52, 'z')
  // Outline: anything of her next to the disc or nothing.
  const out = g.map((row) => row.slice())
  const isBack = (v: string | undefined) => v === undefined || v === '.' || v === 'd' || v === 'D'
  for (let y = 0; y < WEAR_H; y++) {
    for (let x = 0; x < WEAR_W; x++) {
      const v = g[y]![x]!
      if (isBack(v)) continue
      if (isBack(g[y - 1]?.[x]) || isBack(g[y + 1]?.[x]) || isBack(g[y]![x - 1]) || isBack(g[y]![x + 1])) out[y]![x] = 'k'
    }
  }
  return out
}

/** Draws her at `tMs` into `out` (WEAR_W × WEAR_H RGBA). Where there's nothing, it's see-through. */
export function wearFrame(tMs: number, out: Uint8ClampedArray): Uint8ClampedArray {
  const blink = tMs % 4200 > 4050
  const sway = Math.sin((tMs / 2600) * Math.PI * 2) * 2
  const g = person(blink, sway)
  for (let y = 0; y < WEAR_H; y++) {
    for (let x = 0; x < WEAR_W; x++) {
      const i = (y * WEAR_W + x) * 4
      const rgb = C[g[y]![x]!]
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
