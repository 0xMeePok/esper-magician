import { useId, type CSSProperties, type ReactNode } from 'react'
import { dimmed } from '../brightness.ts'
import Viewport from './Viewport.tsx'
import { viewportAnnouncement, type ViewportState } from './viewportState.ts'

/** The screen's pixels as shown, which may be turned from how it is built (an example on its side). */
type ShownScreen = { width: number; height: number; bezelCaption: string }

type BoardScreenProps = {
  screen: ShownScreen
  state?: ViewportState
  libraryHasItems?: boolean
  /** What the empty screen suggests, in place of uploading (the Screens page). */
  emptyHelper?: string
  /** Rendered under the caption, outside the screen's pixels (the Crop control). */
  cropControl?: ReactNode
  /** The backlight it will be sent with, in percent: the preview dims to match. */
  brightness?: number
}

type ScreenStyle = CSSProperties & {
  '--screen-width': string
  '--screen-height': string
}

function screenStyle(screen: ShownScreen): ScreenStyle {
  return {
    '--screen-width': `${screen.width}px`,
    '--screen-height': `${screen.height}px`,
  }
}

export default function BoardScreen({
  screen,
  state = { status: 'empty' },
  libraryHasItems = false,
  emptyHelper,
  cropControl,
  brightness = 100,
}: BoardScreenProps) {
  const statusId = useId()
  const announcement =
    state.status === 'empty' && emptyHelper ? { kind: 'helper' as const, text: emptyHelper } : viewportAnnouncement(state, libraryHasItems)

  return (
    <figure className="board-screen" style={screenStyle(screen)}>
      <div className="bezel-slot">
        <div className="bezel">
          <div className="bezel-opening" style={dimmed(brightness)}>
            <Viewport state={state} statusId={statusId} width={screen.width} height={screen.height} />
          </div>
        </div>
      </div>
      <figcaption className="board-caption">{screen.bezelCaption}</figcaption>
      <div className="crop-slot">{cropControl}</div>
      <div id={statusId} className="board-status" aria-live="polite" aria-atomic="true">
        {announcement.kind === 'helper' ? <p className="helper">{announcement.text}</p> : null}
        {announcement.kind === 'error' ? <p className="board-error">{announcement.text}</p> : null}
        {announcement.kind === 'progress' ? (
          <p className="visually-hidden">{announcement.text}</p>
        ) : null}
      </div>
    </figure>
  )
}
