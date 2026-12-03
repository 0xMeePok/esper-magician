// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { ART_H, ART_PERIOD_MS, ART_W, artPhase, placementFrame } from './placementArt.ts'
import { PLACES } from './shotsCore.ts'

const differs = (a: Uint8ClampedArray, b: Uint8ClampedArray) => a.some((v, i) => v !== b[i])
const yellow = (px: Uint8ClampedArray) => {
  for (let i = 0; i < px.length; i += 4) if (px[i] === 255 && px[i + 1] === 210 && px[i + 2] === 63) return true
  return false
}

describe('the placement scenes', () => {
  it('rest, tip over, hold with a +1, and come back, once a go', () => {
    expect(artPhase(0)).toMatchObject({ amount: 0, counted: false })
    expect(artPhase(1150).amount).toBeGreaterThan(0)
    expect(artPhase(1800)).toMatchObject({ amount: 1, counted: true })
    expect(artPhase(3000)).toMatchObject({ amount: 0, counted: false })
    expect(artPhase(ART_PERIOD_MS + 1800).go).toBe(1)
  })

  it('act out each placement’s tilt, the same every time', () => {
    for (const place of PLACES) {
      const rest = placementFrame(place, 0, 0)
      const tipped = placementFrame(place, 0, 1800)
      expect(rest).toHaveLength(ART_W * ART_H * 4)
      expect(differs(rest, tipped)).toBe(true)
      expect(yellow(tipped.subarray(0, ART_W * 10 * 4))).toBe(true) // the +1, up top
      expect(differs(tipped, placementFrame(place, 0, 1800))).toBe(false)
      // Held still, it shows the tipped moment.
      expect(differs(placementFrame(place, 0, 0, true), tipped)).toBe(false)
    }
    // Lying flat or standing, it tips one way, then the other.
    expect(differs(placementFrame('standing', 0, 1800), placementFrame('standing', 0, ART_PERIOD_MS + 1800))).toBe(true)
    // Standing sideways, the screen in the scene stands sideways too.
    expect(differs(placementFrame('standing', 0, 0), placementFrame('standing', 1, 0))).toBe(true)
  })
})
