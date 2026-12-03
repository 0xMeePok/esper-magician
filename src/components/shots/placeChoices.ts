import type { PlaceId } from '../../shots/shotsCore.ts'

const HEAD_BACK = 'Tip your head back past 45°, as when knocking back a shot. Nods, turns and leaning sideways don’t count.'

/** What each placement is, and which tilt counts there (firmware/main/imu_core.h). */
export const PLACE_CHOICES: readonly { id: PlaceId; label: string; counts: string }[] = [
  { id: 'flat', label: 'Lying flat', counts: 'Tip it any way past 45°, like a glass.' },
  { id: 'forehead', label: 'On your forehead', counts: `Screen facing forward. ${HEAD_BACK}` },
  { id: 'left', label: 'On the left side of your head', counts: `Screen facing out. ${HEAD_BACK}` },
  { id: 'right', label: 'On the right side of your head', counts: `Screen facing out. ${HEAD_BACK}` },
]
