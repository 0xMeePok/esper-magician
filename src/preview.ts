import { exampleById, type Example } from './examples.ts'
import { openPreview, type OpenedMedia } from './upload.ts'
import type { ViewportState } from './components/viewportState.ts'

export type PreviewPublish = (selectedId: string | null, state: ViewportState) => void

function revokeObjectUrl(url: string | null) {
  if (url) URL.revokeObjectURL(url)
}

function paintExample(example: Example): ViewportState {
  return { status: 'layout', layout: example.kind }
}

export function keepsCurrentExample(
  selectedId: string | null,
  state: ViewportState,
  id: string,
): boolean {
  return (
    selectedId === id &&
    (state.status === 'content' || state.status === 'layout' || state.status === 'loading')
  )
}

export async function showExample(
  id: string,
  previousUrl: string | null,
  publish: PreviewPublish,
): Promise<void> {
  const example = exampleById(id)
  if (!example) return

  revokeObjectUrl(previousUrl)
  publish(id, paintExample(example))
}

export function showUpload(
  file: File,
  previousUrl: string | null,
  publish: PreviewPublish,
  onOpened?: (media: OpenedMedia) => void,
): Promise<string | null> {
  return openPreview(
    file,
    previousUrl,
    (state) => {
      publish(null, state)
    },
    onOpened,
  )
}
