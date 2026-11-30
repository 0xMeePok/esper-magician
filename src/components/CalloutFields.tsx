import { CALLOUT_LIMITS, setCalloutText, useCalloutText } from '../callout.ts'

/** The callout's name and description, typed here and shown on the screen preview as you go. */
export default function CalloutFields() {
  const text = useCalloutText()
  return (
    <div className="callout-fields">
      <label className="callout-fields__field">
        <span className="callout-fields__label">Name</span>
        <input
          value={text.name}
          maxLength={CALLOUT_LIMITS.name}
          onChange={(event) => setCalloutText({ ...text, name: event.target.value })}
        />
      </label>
      <label className="callout-fields__field">
        <span className="callout-fields__label">Description</span>
        <textarea
          value={text.description}
          maxLength={CALLOUT_LIMITS.description}
          rows={3}
          onChange={(event) => setCalloutText({ ...text, description: event.target.value })}
        />
      </label>
    </div>
  )
}
