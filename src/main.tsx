import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/jost/wght.css'
import '@fontsource/b612/latin-400.css'
import '@fontsource/b612/latin-700.css'
import './ui/tokens.css'
import './ui/base.css'
import './ui/kit/kit.css'
import './ui/shell/shell.css'
import App from './App'

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
