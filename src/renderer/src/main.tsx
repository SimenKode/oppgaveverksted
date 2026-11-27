import { createRoot } from 'react-dom/client'
import { App } from './App'
import '@fontsource-variable/inter/wght.css'
import '@fontsource-variable/fraunces/full.css'
import './styles.css'

async function start() {
  // Outside Electron (development in a browser) use a stand-in bridge
  if (!('api' in window)) await import('./devApi')
  createRoot(document.getElementById('root')!).render(<App />)
}
void start()
