import { describe, expect, it } from 'vitest'
import { CAST_BOARDS, CAST_H, CAST_PERIOD_MS, CAST_W, castFrame, castPicture } from './castArt.ts'
import { NEAR_ART_FRIENDS, NEAR_ART_H, NEAR_ART_W, nearArtFrame, nearArtX } from '../near/nearArt.ts'

describe('Boards card: one board sending to the others', () => {
  it('shows the new picture on the plugged-in board first, then on each board as the wave reaches it', () => {
    // Just after the second picture starts: only the plugged-in board has it.
    const start = CAST_PERIOD_MS + 50
    expect(CAST_BOARDS.map((_, k) => castPicture(k, start))).toEqual([1, 0, 0, 0])
    // Partway: the nearest board has it, the furthest not yet.
    const partway = CAST_BOARDS.map((_, k) => castPicture(k, CAST_PERIOD_MS + 700))
    expect(partway[0]).toBe(1)
    expect(partway[1]).toBe(1)
    expect(partway[3]).toBe(0)
    // Before the next picture: everyone has it.
    expect(CAST_BOARDS.map((_, k) => castPicture(k, 2 * CAST_PERIOD_MS - 50))).toEqual([1, 1, 1, 1])
  })

  it('draws every pixel of the scene, and draws the wave going out', () => {
    const quiet = castFrame(100)
    expect(quiet).toHaveLength(CAST_W * CAST_H * 4)
    expect([...quiet].filter((_, i) => i % 4 === 3).every((a) => a === 255)).toBe(true)
    expect(castFrame(800)).not.toEqual(quiet)
  })
})

describe('Proximity card: linked boards nearer and further', () => {
  it('fills a wide frame and keeps each board in its lane, inside the frame', () => {
    expect(NEAR_ART_W).toBeGreaterThan(2 * NEAR_ART_H)
    expect(nearArtFrame(0)).toHaveLength(NEAR_ART_W * NEAR_ART_H * 4)
    for (let t = 0; t < 12000; t += 250) {
      NEAR_ART_FRIENDS.forEach((_, k) => {
        const x = nearArtX(k, t)
        expect(x).toBeGreaterThanOrEqual(22)
        expect(x).toBeLessThan(NEAR_ART_W - 4)
      })
    }
    expect(nearArtFrame(3000)).not.toEqual(nearArtFrame(0))
  })
})
