import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { supabaseConfigError } from './lib/supabase.js'

const rootElement = document.getElementById('root')

if (!rootElement) {
  throw new Error('No se encontró el elemento raíz de Tiendify.')
}

createRoot(rootElement).render(
  <StrictMode>
    {supabaseConfigError ? (
      <main className="startup-error" role="alert">
        <a className="startup-error-brand" href={import.meta.env.BASE_URL}>
          tiendify.
        </a>
        <span className="startup-error-eyebrow">CONFIGURACIÓN PENDIENTE</span>
        <h1>Tiendify no pudo conectarse con Supabase</h1>
        <p>{supabaseConfigError}</p>
        <p>
          Revisá las variables de entorno del alojamiento y volvé a publicar la
          aplicación. No se muestran ni se guardan claves en esta pantalla.
        </p>
      </main>
    ) : (
      <App />
    )}
  </StrictMode>,
)
