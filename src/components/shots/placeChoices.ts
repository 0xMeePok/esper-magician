import type { PlaceId } from '../../shots/shotsCore.ts'

/** What each placement is, and which tilt counts there (firmware/main/imu_core.h). */
export const PLACE_CHOICES: readonly { id: PlaceId; label: string; counts: string }[] = [
  { id: 'flat', label: 'Lying flat', counts: 'Tip it any way past 45°, like a glass.' },
  { id: 'standing', label: 'Standing up', counts: 'Tip it left or right past 45°. Leaning it forward or back doesn’t count.' },
  {
    id: 'head',
    label: 'On your head',
    counts: 'Tip your head back past 45°, as when knocking back a shot. Nods, turns and leaning sideways don’t count.',
  },
  { id: 'cup', label: 'On your cup', counts: 'Tip the cup past 60° to drink. Picking it up and putting it down doesn’t count.' },
]
