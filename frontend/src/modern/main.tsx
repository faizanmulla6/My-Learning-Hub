import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { initAppearance } from '../theme/appearance.ts'
import { ErrorBoundary } from './components/ErrorBoundary'
import App from './App.tsx'

initAppearance()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
