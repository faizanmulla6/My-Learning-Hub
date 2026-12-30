import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { initUiTheme } from './uiTheme'
import { ErrorBoundary } from './components/ErrorBoundary'
import App from './App.tsx'

initUiTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
