import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { hexToHsv, hsvToHex, parseHex } from '../../text/color.ts'

/** A row of choices, one picked: a labelled group of radio buttons drawn as buttons. */
export function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string
  value: T
  options: readonly { value: T; label: ReactNode; title?: string }[]
  onChange: (value: T) => void
  disabled?: boolean
}) {
  const name = useId()
  return (
    <fieldset className="choice" disabled={disabled}>
      <legend className="field__label">{label}</legend>
      <div className="choice__options">
        {options.map((option) => (
          <label key={option.value} className="choice__option" title={option.title}>
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

/** A slider with its number beside it, both editable. */
export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  onChange,
  disabled,
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  unit?: string
  onChange: (value: number) => void
  disabled?: boolean
}) {
  const id = useId()
  const set = (raw: string) => {
    const next = Number(raw)
    if (Number.isFinite(next)) onChange(Math.min(max, Math.max(min, next)))
  }
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <div className="slider">
        <input id={id} type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(event) => set(event.target.value)} />
        <span className="slider__value">
          <input
            type="number"
            aria-label={`${label}${unit ? ` (${unit})` : ''}`}
            min={min}
            max={max}
            step={step}
            value={value}
            disabled={disabled}
            onChange={(event) => set(event.target.value)}
          />
          {unit ? <span className="slider__unit">{unit}</span> : null}
        </span>
      </div>
    </div>
  )
}

/** A whole number, for positions and sizes. */
export function NumberField({
  label,
  value,
  onChange,
  min,
}: {
  label: string
  value: number
  onChange: (value: number) => void
  min?: number
}) {
  const id = useId()
  return (
    <div className="field field--number">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        type="number"
        value={value}
        min={min}
        onChange={(event) => {
          const next = Math.round(Number(event.target.value))
          if (Number.isFinite(next)) onChange(min === undefined ? next : Math.max(min, next))
        }}
      />
    </div>
  )
}

/** Quick picks: black, white, and the bright colours signs use. */
const SWATCHES = ['#000000', '#ffffff', '#ff3b6b', '#ff9f1a', '#ffe14d', '#3dff8a', '#2ee6ff', '#3d7bff', '#b14dff', '#ff4dd2']

/**
 * A colour: a swatch that opens a picker drawn on the page, and its hex code to type. The picker
 * changes the colour as it is dragged, so the preview follows; the browser's own picker on a Mac
 * only says what was picked once it's let go.
 */
export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const id = useId()
  const pickerId = useId()
  const [open, setOpen] = useState(false)
  // What's typed into the hex box, until it's left.
  const [draft, setDraft] = useState<string | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const swatch = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const away = (event: globalThis.PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [open])

  return (
    <div
      ref={root}
      className="field field--color"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return
        event.stopPropagation()
        setOpen(false)
        swatch.current?.focus()
      }}
    >
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <span className="color-field">
        <button
          ref={swatch}
          type="button"
          className="color-field__swatch"
          style={{ background: value }}
          aria-label={`Choose ${label.toLowerCase()}`}
          aria-expanded={open}
          aria-controls={open ? pickerId : undefined}
          onClick={() => setOpen((now) => !now)}
        />
        <input
          id={id}
          className="color-field__hex"
          value={draft ?? value.toUpperCase()}
          maxLength={7}
          spellCheck={false}
          autoComplete="off"
          onChange={(event) => {
            setDraft(event.target.value)
            // Six digits is a whole colour: show it straight away. Three wait until the box is left.
            if (/^#?[0-9a-f]{6}$/i.test(event.target.value.trim())) onChange(parseHex(event.target.value)!)
          }}
          onBlur={() => {
            const hex = draft === null ? null : parseHex(draft)
            if (hex && hex !== value) onChange(hex)
            setDraft(null)
          }}
        />
      </span>
      {open ? <ColorPicker id={pickerId} label={label} value={value} onChange={onChange} /> : null}
    </div>
  )
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

function ColorPicker({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (value: string) => void }) {
  const hsv = hexToHsv(value)
  // Black, white and greys have no hue of their own: keep the one picked last.
  const [hue, setHue] = useState(hsv.h)
  const h = hsv.s > 0 && hsv.v > 0 ? hsv.h : hue
  const dragging = useRef(false)

  function set(next: { h?: number; s?: number; v?: number }) {
    const nextHue = next.h ?? h
    setHue(nextHue)
    onChange(hsvToHex({ h: nextHue, s: next.s ?? hsv.s, v: next.v ?? hsv.v }))
  }

  function pick(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    set({ s: clamp01((event.clientX - rect.left) / rect.width), v: 1 - clamp01((event.clientY - rect.top) / rect.height) })
  }

  function nudge(event: KeyboardEvent<HTMLDivElement>) {
    const by = event.shiftKey ? 0.1 : 0.02
    const moves: Record<string, { s?: number; v?: number }> = {
      ArrowLeft: { s: clamp01(hsv.s - by) },
      ArrowRight: { s: clamp01(hsv.s + by) },
      ArrowUp: { v: clamp01(hsv.v + by) },
      ArrowDown: { v: clamp01(hsv.v - by) },
    }
    const move = moves[event.key]
    if (!move) return
    event.preventDefault()
    set(move)
  }

  return (
    <div id={id} className="color-picker" role="group" aria-label={`${label} colour`}>
      <div
        className="color-picker__area"
        style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${h} 100% 50%))` }}
        role="slider"
        tabIndex={0}
        aria-label="Strength and brightness"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(hsv.v * 100)}
        aria-valuetext={`strength ${Math.round(hsv.s * 100)}%, brightness ${Math.round(hsv.v * 100)}%`}
        onPointerDown={(event) => {
          dragging.current = true
          // Keeps the drag going past the edge of the square.
          event.currentTarget.setPointerCapture?.(event.pointerId)
          pick(event)
        }}
        onPointerMove={(event) => {
          if (dragging.current) pick(event)
        }}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
        onKeyDown={nudge}
      >
        <span className="color-picker__marker" style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: value }} />
      </div>
      <input
        type="range"
        className="color-picker__hue"
        aria-label="Hue"
        min={0}
        max={359}
        value={Math.round(h) % 360}
        onChange={(event) =>
          // Picking a hue means wanting a colour: black, white and greys get one at full strength.
          set({ h: Number(event.target.value), s: hsv.s || 1, v: hsv.v || 1 })
        }
      />
      <div className="color-picker__swatches">
        {SWATCHES.map((color) => (
          <button
            key={color}
            type="button"
            className="color-picker__swatch"
            style={{ background: color }}
            aria-label={color.toUpperCase()}
            aria-pressed={color === value}
            title={color.toUpperCase()}
            onClick={() => {
              const picked = hexToHsv(color)
              if (picked.s > 0) setHue(picked.h)
              onChange(color)
            }}
          />
        ))}
      </div>
    </div>
  )
}

export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (value: T) => void
}) {
  const id = useId()
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value as T)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  )
}
