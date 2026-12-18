import { useEffect, useState } from 'react'
import './App.css'
import { supabase } from './lib/supabase'
import { parseStoreRoute } from './lib/storeRoutes'
import SellerDashboard from './components/SellerDashboard'
import Storefront from './components/Storefront'

function getAuthErrorMessage(error) {
  const message = error?.message ?? ''

  if (message.includes('Invalid login credentials')) {
    return 'El correo o la contraseÃ±a no son correctos.'
  }
  if (message.includes('User already registered')) {
    return 'Ya existe una cuenta con ese correo. IniciÃ¡ sesiÃ³n.'
  }
  if (message.includes('Email not confirmed')) {
    return 'ConfirmÃ¡ tu correo desde el enlace que te enviamos antes de iniciar sesiÃ³n.'
  }

  return message
    ? `No pudimos completar la operaciÃ³n: ${message}`
    : 'No pudimos completar la operaciÃ³n. IntentÃ¡ nuevamente.'
}

function App() {
  const [session, setSession] = useState(null)
  const [sessionLoading, setSessionLoading] = useState(true)
  const [authMode, setAuthMode] = useState(null)
  const [form, setForm] = useState({
    fullName: '',
    storeName: '',
    email: '',
    password: '',
    confirmPassword: '',
  })
  const [message, setMessage] = useState(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isSigningOut, setIsSigningOut] = useState(false)
  const basePath = import.meta.env.BASE_URL
  const appPathname = window.location.pathname.startsWith(basePath)
    ? `/${window.location.pathname.slice(basePath.length)}`
    : window.location.pathname
  const storeRoute = parseStoreRoute(appPathname)

  useEffect(() => {
    let isMounted = true

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!isMounted) return
        if (error) setMessage({ type: 'error', text: getAuthErrorMessage(error) })
        setSession(data?.session ?? null)
        setSessionLoading(false)
      })
      .catch((error) => {
        if (!isMounted) return
        setMessage({ type: 'error', text: getAuthErrorMessage(error) })
        setSessionLoading(false)
      })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, currentSession) => {
      setSession(currentSession)
      setSessionLoading(false)
    })

    return () => {
      isMounted = false
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!authMode) return undefined

    function handleKeyDown(event) {
      if (event.key === 'Escape' && !isSubmitting) {
        setAuthMode(null)
        setMessage(null)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [authMode, isSubmitting])

  function openAuth(mode) {
    setAuthMode(mode)
    setMessage(null)
    setForm({
      fullName: '',
      storeName: '',
      email: '',
      password: '',
      confirmPassword: '',
    })
  }

  function closeAuth() {
    setAuthMode(null)
    setMessage(null)
  }

  function updateForm(event) {
    const { name, value } = event.target
    setForm((currentForm) => ({ ...currentForm, [name]: value }))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setMessage(null)

    const email = form.email.trim()
    if (authMode === 'register' && !form.fullName.trim()) {
      setMessage({ type: 'error', text: 'IngresÃ¡ tu nombre y apellido.' })
      return
    }
    if (authMode === 'register' && !form.storeName.trim()) {
      setMessage({ type: 'error', text: 'IngresÃ¡ el nombre de tu tienda.' })
      return
    }
    if (!email) {
      setMessage({ type: 'error', text: 'IngresÃ¡ tu correo electrÃ³nico.' })
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setMessage({ type: 'error', text: 'IngresÃ¡ un correo electrÃ³nico vÃ¡lido.' })
      return
    }
    if (!form.password) {
      setMessage({ type: 'error', text: 'IngresÃ¡ tu contraseÃ±a.' })
      return
    }
    if (authMode === 'register' && form.password.length < 8) {
      setMessage({ type: 'error', text: 'La contraseÃ±a debe tener al menos 8 caracteres.' })
      return
    }
    if (authMode === 'register' && !form.confirmPassword) {
      setMessage({ type: 'error', text: 'ConfirmÃ¡ tu contraseÃ±a.' })
      return
    }
    if (authMode === 'register' && form.password !== form.confirmPassword) {
      setMessage({ type: 'error', text: 'Las contraseÃ±as no coinciden.' })
      return
    }

    setIsSubmitting(true)

    try {
      if (authMode === 'register') {
        const { data, error } = await supabase.auth.signUp({
          email,
          password: form.password,
          options: {
            data: {
              full_name: form.fullName.trim(),
              store_name: form.storeName.trim(),
            },
          },
        })

        if (error) throw error

        if (!data.session) {
          setAuthMode('login')
          setForm((currentForm) => ({
            ...currentForm,
            password: '',
            confirmPassword: '',
          }))
          setMessage({
            type: 'success',
            text: 'Â¡Tu cuenta estÃ¡ creada! RevisÃ¡ tu correo y confirmÃ¡ la direcciÃ³n para poder iniciar sesiÃ³n.',
          })
        } else {
          setAuthMode(null)
          setMessage({ type: 'success', text: 'Â¡Tu tienda ya estÃ¡ en camino!' })
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password: form.password,
        })

        if (error) throw error

        setAuthMode(null)
        setMessage(null)
      }
    } catch (error) {
      setMessage({ type: 'error', text: getAuthErrorMessage(error) })
    } finally {
      setIsSubmitting(false)
    }
  }

  async function handleSignOut() {
    setIsSigningOut(true)
    setMessage(null)

    try {
      const { error } = await supabase.auth.signOut()
      if (error) throw error
      setMessage({ type: 'success', text: 'Cerraste sesiÃ³n correctamente.' })
    } catch (error) {
      setMessage({ type: 'error', text: getAuthErrorMessage(error) })
    } finally {
      setIsSigningOut(false)
    }
  }

  if (storeRoute?.type === 'public' || storeRoute?.type === 'unavailable') {
    return <Storefront slug={storeRoute.type === 'public' ? storeRoute.slug : ''} />
  }

  if (sessionLoading) {
    return (
      <div className="loading-screen" role="status" aria-live="polite">
        <span className="logo">tiendify.</span>
        <span>Preparando tu espacio...</span>
      </div>
    )
  }

  const user = session?.user

  if (user) {
    return (
      <SellerDashboard
        key={user.id}
        user={user}
        requiredAdminSlug={
          storeRoute?.type === 'administration' ? storeRoute.slug : null
        }
        onSignOut={handleSignOut}
        isSigningOut={isSigningOut}
        message={message}
      />
    )
  }

  const isAdminRoute = storeRoute?.type === 'administration'

  return (
    <div className="app">
      <header className="navbar">
        <a className="logo" href="#inicio" aria-label="Tiendify, inicio">
          tiendify.
        </a>

        <nav aria-label="NavegaciÃ³n principal">
          <a href="#inicio">Inicio</a>
          <a href="#funciones">Funciones</a>
          <a href="#planes">Planes</a>
        </nav>

        <div className="nav-buttons">
          <button
            className="login"
            type="button"
            onClick={() => openAuth('login')}
          >
            Iniciar sesiÃ³n
          </button>
          <button
            className="register"
            type="button"
            onClick={() => openAuth('register')}
          >
            Crear mi tienda
          </button>
        </div>
      </header>

      <main>
        {message && !authMode && (
          <div
            className={`global-message ${message.type}`}
            role={message.type === 'error' ? 'alert' : 'status'}
          >
            {message.text}
          </div>
        )}

        {isAdminRoute ? (
          <section className="admin-login-gate" aria-labelledby="admin-login-title">
            <span className="tag">ACCESO PRIVADO</span>
            <h1 id="admin-login-title">AdministraciÃ³n de tienda</h1>
            <p>
              IniciÃ¡ sesiÃ³n con la cuenta propietaria de esta tienda. Solo su
              dueÃ±o podrÃ¡ ver el panel.
            </p>
            <button
              className="register"
              type="button"
              onClick={() => openAuth('login')}
            >
              Iniciar sesiÃ³n para continuar
            </button>
          </section>
        ) : (
          <>
            <section className="hero" id="inicio">
              <span className="tag">TU NEGOCIO, TU ESPACIO</span>

              <h1>
                Tu tienda online.
                <br />
                <span>Tu manera de vender.</span>
              </h1>

              <p>
                CreÃ¡ tu propia tienda online de manera sencilla. MostrÃ¡ tus
                productos, personalizÃ¡ tu espacio y compartÃ­ tu tienda con el mundo.
              </p>

              <button
                className="register hero-button"
                type="button"
                onClick={() => openAuth('register')}
              >
                Crear mi tienda gratis â†’
              </button>

              <div className="hero-info">
                Sin conocimientos tÃ©cnicos Â· FÃ¡cil de usar
              </div>
            </section>

            <section className="features" id="funciones">
              <h2>Todo lo que necesitÃ¡s para vender online</h2>

              <div className="feature-grid">
                <article>
                  <span aria-hidden="true">ðŸ›ï¸</span>
                  <h3>Tu propia tienda</h3>
                  <p>Un espacio exclusivo para mostrar tus productos.</p>
                </article>

                <article>
                  <span aria-hidden="true">ðŸ“¸</span>
                  <h3>PublicÃ¡ tus productos</h3>
                  <p>SubÃ­ fotos, precios, talles y toda la informaciÃ³n.</p>
                </article>

                <article>
                  <span aria-hidden="true">ðŸ”—</span>
                  <h3>CompartÃ­ tu enlace</h3>
                  <p>CompartÃ­ tu tienda en Instagram y WhatsApp.</p>
                </article>
              </div>
            </section>
          </>
        )}
      </main>

      <footer>
        <p>tiendify. Â© 2026 Â· Tu negocio empieza acÃ¡.</p>
      </footer>

      {authMode && (
        <div
          className="auth-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isSubmitting) closeAuth()
          }}
        >
          <section
            className="auth-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="auth-title"
          >
            <button
              className="auth-close"
              type="button"
              aria-label="Cerrar"
              onClick={closeAuth}
              disabled={isSubmitting}
            >
              Ã—
            </button>

            <span className="auth-mark">tiendify.</span>
            <span className="auth-kicker">
              {authMode === 'register' ? 'UN GRAN COMIENZO' : 'QUÃ‰ BUENO VERTE'}
            </span>
            <h2 id="auth-title">
              {authMode === 'register'
                ? 'CreÃ¡ tu tienda online'
                : 'IniciÃ¡ sesiÃ³n'}
            </h2>
            <p className="auth-description">
              {authMode === 'register'
                ? 'CompletÃ¡ tus datos y empezÃ¡ a darle forma a tu negocio.'
                : 'IngresÃ¡ a tu espacio y seguÃ­ haciendo crecer tu negocio.'}
            </p>

            <form className="auth-form" onSubmit={handleSubmit} noValidate>
              {authMode === 'register' && (
                <>
                  <label>
                    Nombre y apellido
                    <input
                      name="fullName"
                      type="text"
                      autoComplete="name"
                      placeholder="Ej. SofÃ­a GarcÃ­a"
                      value={form.fullName}
                      onChange={updateForm}
                      required
                      maxLength={100}
                    />
                  </label>
                  <label>
                    Nombre de tu tienda
                    <input
                      name="storeName"
                      type="text"
                      autoComplete="organization"
                      placeholder="Ej. Casa Magnolia"
                      value={form.storeName}
                      onChange={updateForm}
                      required
                      maxLength={100}
                    />
                  </label>
                </>
              )}

              <label>
                Correo electrÃ³nico
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="tu@correo.com"
                  value={form.email}
                  onChange={updateForm}
                  required
                />
              </label>

              <label>
                ContraseÃ±a
                <input
                  name="password"
                  type="password"
                  autoComplete={
                    authMode === 'register' ? 'new-password' : 'current-password'
                  }
                  placeholder="MÃ­nimo 8 caracteres"
                  value={form.password}
                  onChange={updateForm}
                  minLength={authMode === 'register' ? 8 : undefined}
                  required
                />
              </label>

              {authMode === 'register' && (
                <label>
                  ConfirmÃ¡ tu contraseÃ±a
                  <input
                    name="confirmPassword"
                    type="password"
                    autoComplete="new-password"
                    placeholder="VolvÃ© a escribir tu contraseÃ±a"
                    value={form.confirmPassword}
                    onChange={updateForm}
                    minLength={8}
                    required
                  />
                </label>
              )}

              {message && (
                <p className={`auth-message ${message.type}`} role="alert">
                  {message.text}
                </p>
              )}

              <button
                className="register auth-submit"
                type="submit"
                disabled={isSubmitting}
              >
                {isSubmitting
                  ? 'Un momento...'
                  : authMode === 'register'
                    ? 'Crear mi cuenta'
                    : 'Iniciar sesiÃ³n'}
              </button>
            </form>

            <p className="auth-switch">
              {authMode === 'register'
                ? 'Â¿Ya tenÃ©s una cuenta?'
                : 'Â¿TodavÃ­a no tenÃ©s una tienda?'}{' '}
              <button
                type="button"
                onClick={() => {
                  setAuthMode(authMode === 'register' ? 'login' : 'register')
                  setMessage(null)
                  setForm({
                    fullName: '',
                    storeName: '',
                    email: form.email,
                    password: '',
                    confirmPassword: '',
                  })
                }}
              >
                {authMode === 'register' ? 'IniciÃ¡ sesiÃ³n' : 'Crear mi tienda'}
              </button>
            </p>
          </section>
        </div>
      )}
    </div>
  )
}

export default App

