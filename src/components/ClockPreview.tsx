import { useEffect, useRef } from 'react'
import { usesTwelveHourClock } from '../clock.ts'
import { clockHeight, clockImage, clockWidth, localClock } from '../clock/clockCore.ts'
import { useExampleTurn } from '../exampleTurn.ts'

type Props = { width: number; height: number }

/** The digital clock as the screen draws it, at this computer's time, ticking, the way up it reads. */
export default function ClockPreview({ width, height }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const turn = useExampleTurn()

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!ctx || typeof ImageData === 'undefined') return
    const twelve = usesTwelveHourClock()
    let image: ImageData | undefined
    const draw = () => {
      const now = new Date()
      image = clockImage(localClock(now, twelve).face, now.getMilliseconds() < 500, turn, image)
      ctx.putImageData(image, 0, 0)
    }
    draw()
    // The separator blinks every half second, as on the screen.
    const id = window.setInterval(draw, 250)
    return () => window.clearInterval(id)
  }, [turn])

  return (
    <canvas
      ref={canvasRef}
      className="example-canvas"
      width={clockWidth(turn)}
      height={clockHeight(turn)}
      style={{ width, height }}
      role="img"
      aria-label="Digital clock"
    />
  )
}
