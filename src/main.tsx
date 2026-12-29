import { createRoot } from 'react-dom/client'
import './styles.css'
import { App } from './ui/App.tsx'

const root = createRoot(document.getElementById('root')!)
if (import.meta.env.DEV && new URLSearchParams(location.search).has('lab')) {
  import('./lab/Lab.tsx').then(({ default: Lab }) => root.render(<Lab />))
} else {
  root.render(<App />)
}
