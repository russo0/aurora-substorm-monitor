import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import appStyles from './index.css?inline'
import App from './App.jsx'

const styleId = 'aurora-monitor-styles'
if (!document.getElementById(styleId)) {
  const style = document.createElement('style')
  style.id = styleId
  style.textContent = appStyles
  document.head.appendChild(style)
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
