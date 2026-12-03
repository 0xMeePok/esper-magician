import { useEffect, useId, useRef } from 'react'
import { ART_H, ART_W, placementFrame } from '../../shots/placementArt.ts'
import { PLACES, type Place, type PlaceId, type Turn } from '../../shots/shotsCore.ts'
import { PLACE_CHOICES } from './placeChoices.ts'

function stillPreferred(): boolean {
  try {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  } catch {
    return false
  }
}

/** One placement's scene, acting out the tilt that counts there. */
function PlacementArt({ place, turn }: { place: PlaceId; turn: Turn }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx || typeof ImageData === 'undefined') return
    const image = new ImageData(ART_W, ART_H)
    const still = stillPreferred()
    const show = (t: number) => {
      placementFrame(place, turn, t, still, image.data)
      ctx.putImageData(image, 0, 0)
    }
    show(0)
    if (still) return
    const start = performance.now()
    let frame = requestAnimationFrame(function draw(now) {
      frame = requestAnimationFrame(draw)
      show(now - start)
    })
    return () => cancelAnimationFrame(frame)
  }, [place, turn])
  return <canvas ref={canvasRef} className="placement-option__art" width={ART_W} height={ART_H} aria-hidden="true" />
}

/** Where the screen (with its ESP32 and gyro board) goes, so only the tilt that's a shot there counts. */
export default function PlacementPicker({ value, turn, onChange }: { value: Place; turn: Turn; onChange: (place: Place) => void }) {
  const name = useId()
  return (
    <fieldset className="placement-choice">
      <legend className="field__label">Where the screen goes</legend>
      <div className="placement-choice__options">
        {PLACE_CHOICES.map((choice) => {
          const index = PLACES.indexOf(choice.id) as Place
          return (
            <label key={choice.id} className="placement-option">
              <input type="radio" name={name} value={choice.id} checked={value === index} onChange={() => onChange(index)} />
              <PlacementArt place={choice.id} turn={turn} />
              <span className="placement-option__label">{choice.label}</span>
              <span className="placement-option__counts helper">{choice.counts}</span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}
