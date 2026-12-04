import './moveOldSettings.ts'
import '@fontsource/dm-mono/400.css'
import '@fontsource/dm-mono/500.css'
import '@fontsource/dm-sans/400.css'
import '@fontsource/dm-sans/500.css'
import '@fontsource/dm-sans/700.css'
import '@fontsource/instrument-serif/400.css'
import '@fontsource/instrument-serif/400-italic.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { wifiEnabled } from './features.ts'
import { adoptScreenFromAddress } from './flash/deviceStore.ts'

// Arriving from the screen's setup page: send to that screen over Wi-Fi from now on.
if (wifiEnabled()) adoptScreenFromAddress()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
