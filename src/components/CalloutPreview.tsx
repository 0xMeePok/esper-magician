import { useEffect, useRef } from 'react'
import { drawCallout, useCalloutText } from '../callout.ts'

type Props = { width: number; height: number }

/** The callout as it goes on the screen: drawn by the same code that makes the picture sent. */
export default function CalloutPreview({ width, height }: Props) {
  const text = useCalloutText()
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (ctx) drawCallout(ctx, { width, height }, text)
  }, [text, width, height])

  return (
    <canvas
      ref={canvasRef}
      className="example-canvas"
      width={width}
      height={height}
      role="img"
      aria-label={`Callout: ${text.name}. ${text.description}`}
    />
  )
}
