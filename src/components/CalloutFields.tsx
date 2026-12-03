import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react'
import {
  CALLOUT_LIMITS,
  calloutQrCode,
  chooseCalloutPicture,
  loadCalloutPicture,
  removeCalloutPicture,
  setCalloutQr,
  setCalloutText,
  useCalloutPicture,
  useCalloutQr,
  useCalloutText,
} from '../callout.ts'

/** The callout's name, description, picture and QR code, set here and shown on the screen preview as you go. */
export default function CalloutFields() {
  const text = useCalloutText()
  const qr = useCalloutQr()
  const picture = useCalloutPicture()
  const [pictureError, setPictureError] = useState<string | null>(null)
  const [opening, setOpening] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const ids = useId()
  const code = qr.on ? calloutQrCode(qr.link) : null
  const linkError = code && !code.ok ? code.error : null

  useEffect(() => {
    void loadCalloutPicture()
  }, [])

  async function onPicture(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setOpening(true)
    setPictureError(await chooseCalloutPicture(file))
    setOpening(false)
  }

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

      <div className="callout-fields__field">
        <span className="callout-fields__label" id={`${ids}-picture`}>
          Picture
        </span>
        <div className="callout-fields__picture" aria-labelledby={`${ids}-picture`} role="group">
          <button type="button" className="button button-file callout-fields__button" disabled={opening} onClick={() => fileRef.current?.click()}>
            {picture ? 'Change picture' : 'Choose picture'}
          </button>
          {picture ? (
            <button
              type="button"
              className="link-button"
              onClick={() => {
                setPictureError(null)
                void removeCalloutPicture()
              }}
            >
              Remove
            </button>
          ) : null}
        </div>
        <span className="helper callout-fields__hint">
          {picture ? `Showing ${picture.name}, cropped to a circle.` : 'A still JPEG, PNG or WebP. Without one, the first letter of the name shows.'}
        </span>
        {pictureError ? (
          <p className="upload-error callout-fields__error" role="alert">
            {pictureError}
          </p>
        ) : null}
        <input
          ref={fileRef}
          className="visually-hidden"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          tabIndex={-1}
          aria-hidden="true"
          data-testid="callout-picture-input"
          onChange={(event) => void onPicture(event)}
        />
      </div>

      <label className="callout-fields__toggle">
        <input type="checkbox" checked={qr.on} onChange={(event) => setCalloutQr({ ...qr, on: event.target.checked })} />
        <span className="callout-fields__label">Add a QR code</span>
      </label>
      {qr.on ? (
        <label className="callout-fields__field">
          <span className="callout-fields__label">Link</span>
          <input
            type="url"
            inputMode="url"
            placeholder="https://example.com"
            value={qr.link}
            maxLength={CALLOUT_LIMITS.link}
            aria-invalid={linkError ? true : undefined}
            aria-describedby={linkError ? `${ids}-link-error` : `${ids}-link-hint`}
            onChange={(event) => setCalloutQr({ ...qr, link: event.target.value })}
          />
          {linkError ? (
            <span className="upload-error callout-fields__error" id={`${ids}-link-error`} role="alert">
              {linkError}
            </span>
          ) : (
            <span className="helper callout-fields__hint" id={`${ids}-link-hint`}>
              {code?.ok ? `Phones that scan it open ${code.url}` : 'Phones that scan the code open this link.'}
            </span>
          )}
        </label>
      ) : null}
    </div>
  )
}
