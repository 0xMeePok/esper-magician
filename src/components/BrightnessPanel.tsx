import { BRIGHTNESS } from '../brightness.ts'
import { Slider } from './text/controls.tsx'
import './brightness-panel.css'

/** The screen's backlight for what this page sends, like a text design's own. */
export default function BrightnessPanel({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <section className="panel brightness-panel" aria-label="Brightness">
      <Slider label="Brightness" value={value} min={BRIGHTNESS.min} max={BRIGHTNESS.max} step={BRIGHTNESS.step} unit="%" onChange={onChange} />
      <p className="helper">The screen’s backlight while this shows. It goes with the next send.</p>
    </section>
  )
}
