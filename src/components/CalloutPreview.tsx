import { useEffect, useRef } from 'react'
import { calloutDescription, drawCallout, loadCalloutPicture, useCalloutPicture, useCalloutQr, useCalloutText } from '../callout.ts'

type Props = { width: number; height: number }

/** The callout as it goes on the screen: drawn by the same code that makes the picture sent. */
export default function CalloutPreview({ width, height }: Props) {
  const text = useCalloutText()
  const qr = useCalloutQr()
  const picture = useCalloutPicture()
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    void loadCalloutPicture()
  }, [])

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    if (ctx) drawCallout(ctx, { width, height }, text, qr, picture)
  }, [text, qr, picture, width, height])

  return (
    <canvas
      ref={canvasRef}
      className="example-canvas"
      width={width}
      height={height}
      role="img"
      aria-label={calloutDescription(text, qr, picture)}
    />
  )
}
