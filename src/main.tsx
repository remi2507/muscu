import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { openStore } from './store'
import './styles.css'

const root = createRoot(document.getElementById('root')!)

openStore().then(
  () => root.render(<StrictMode><App /></StrictMode>),
  () => root.render(<main><h1>Stockage indisponible</h1><p>L’application ne peut pas enregistrer tes séances ici. Vérifie que tu n’es pas en navigation privée.</p></main>),
)
