// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { ART_H, ART_PERIOD_MS, ART_W, artPhase, placementFrame, screenFace } from './placementArt.ts'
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
    // Lying flat, it tips one way, then the other.
    expect(differs(placementFrame('flat', 0, 1800), placementFrame('flat', 0, ART_PERIOD_MS + 1800))).toBe(true)
    // On the side of a head, the screen in the scene stands sideways when it does; left and right differ.
    expect(differs(placementFrame('left', 0, 0), placementFrame('left', 1, 0))).toBe(true)
    expect(differs(placementFrame('left', 0, 0), placementFrame('right', 0, 0))).toBe(true)
  })

  it('draws the worn screen with its pins where the turn puts them, and its beer the right way up', () => {
    expect(screenFace(0)).toEqual([
      'kkkkkkkk',
      'kbbbbbbk',
      'kbssssbk',
      'kbssssbk',
      'kbwwwwbk',
      'kbaaaabk',
      'kbaaaabk',
      'kbAAAAbk',
      'kbbbbbbk',
      'kdydydyk',
      'kkkkkkkk',
    ])
    expect(screenFace(1)).toEqual([
      'kkkkkkkkkkk',
      'kbbbbbbbbdk',
      'kbssssssbyk',
      'kbwwwwwwbdk',
      'kbaaaaaabyk',
      'kbAAAAAAbdk',
      'kbbbbbbbbyk',
      'kkkkkkkkkkk',
    ])
    // Pins on the left: the same picture, the pins down the other edge.
    expect(screenFace(3)).toEqual([
      'kkkkkkkkkkk',
      'kdbbbbbbbbk',
      'kybssssssbk',
      'kdbwwwwwwbk',
      'kybaaaaaabk',
      'kdbAAAAAAbk',
      'kybbbbbbbbk',
      'kkkkkkkkkkk',
    ])
  })
})
