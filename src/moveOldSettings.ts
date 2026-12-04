// Imported first, before anything reads its settings: moves those saved under the site's old name.
import { moveOldSettings } from './oldName.ts'

moveOldSettings()
