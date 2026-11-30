import { useEffect, useRef } from 'react'
import { usesTwelveHourClock } from '../clock.ts'
import { CLOCK_H, CLOCK_W, clockImage, localClock } from '../clock/clockCore.ts'

type Props = { width: number; height: number }

/** The digital clock as the screen draws it, at this computer's time, ticking. */
export default function ClockPreview({ width, height }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!ctx || typeof ImageData === 'undefined') return
    const twelve = usesTwelveHourClock()
    let image: ImageData | undefined
    const draw = () => {
      const now = new Date()
      image = clockImage(localClock(now, twelve).face, now.getMilliseconds() < 500, image)
      ctx.putImageData(image, 0, 0)
    }
    draw()
    // The separator blinks every half second, as on the screen.
    const id = window.setInterval(draw, 250)
    return () => window.clearInterval(id)
  }, [])

  return (
    <canvas
      ref={canvasRef}
      className="example-canvas"
      width={CLOCK_W}
      height={CLOCK_H}
      style={{ width, height }}
      role="img"
      aria-label="Digital clock"
    />
  )
}
