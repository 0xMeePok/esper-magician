import { describe, expect, it } from 'vitest'
import { ART, shotBackFrame, shotFrontFrame, shotHeadFrame, shotMotion, shotTipped, SHOT_PERIOD_MS, tagFrame } from './sceneArt.ts'

const blank = () => new Uint8ClampedArray(ART * ART * 4)
const opaque = (px: Uint8ClampedArray) => px.filter((_, i) => i % 4 === 3 && px[i] === 255).length

describe('hero scenes', () => {
  it('knocks back one shot a period: glass up, head back, counted once, then down', () => {
    expect(shotMotion(500)).toEqual({ raise: 0, tip: 0 })
    expect(shotMotion(1700)).toEqual({ raise: 1, tip: 32 })
    expect(shotMotion(2800).tip).toBe(0)
    let counted = 0
    let was = false
    for (let t = 0; t < SHOT_PERIOD_MS * 3; t += 20) {
      const now = shotTipped(t)
      if (now && !was) counted++
      was = now
    }
    expect(counted).toBe(3)
  })

  it('draws the host and the shots guy, see-through round them', () => {
    for (const px of [tagFrame(0, blank()), shotBackFrame(blank()), shotHeadFrame(0, blank()), shotFrontFrame(1700, blank())]) {
      expect(opaque(px)).toBeGreaterThan(200)
      expect(opaque(px)).toBeLessThan(ART * ART)
    }
    // His arm comes up with the glass.
    expect(shotFrontFrame(1700, blank())).not.toEqual(shotFrontFrame(500, blank()))
  })
})
