import { useEffect, useState } from 'react'
import './App.css'
import { supabase } from './lib/supabase'
import { parseStoreRoute } from './lib/storeRoutes'
import SellerDashboard from './components/SellerDashboard'
import Storefront from './components/Storefront'

function getAuthErrorMessage(error) {
  const message = error?.message ?? ''

  if (message.includes('Invalid login credentials')) {
    return 'El correo o la contraseña no son correctos.'
  }
  if (message.includes('User already registered')) {
    return 'Ya existe una cuenta con ese correo. Iniciá sesión.'
  }
  if (message.includes('Email not confirmed')) {
    return 'Confirmá tu correo desde el enlace que te enviamos antes de iniciar sesión.'
  }

  return message
    ? `No pudimos completar la operación: ${message}`
    : 'No pudimos completar la operación. Intentá nuevamente.'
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
      setMessage({ type: 'error', text: 'Ingresá tu nombre y apellido.' })
      return
    }
    if (authMode === 'register' && !form.storeName.trim()) {
      setMessage({ type: 'error', text: 'Ingresá el nombre de tu tienda.' })
      return
    }
    if (!email) {
      setMessage({ type: 'error', text: 'Ingresá tu correo electrónico.' })
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setMessage({ type: 'error', text: 'Ingresá un correo electrónico válido.' })
      return
    }
    if (!form.password) {
      setMessage({ type: 'error', text: 'Ingresá tu contraseña.' })
      return
    }
    if (authMode === 'register' && form.password.length < 8) {
      setMessage({ type: 'error', text: 'La contraseña debe tener al menos 8 caracteres.' })
      return
    }
    if (authMode === 'register' && !form.confirmPassword) {
      setMessage({ type: 'error', text: 'Confirmá tu contraseña.' })
      return
    }
    if (authMode === 'register' && form.password !== form.confirmPassword) {
      setMessage({ type: 'error', text: 'Las contraseñas no coinciden.' })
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
            text: '¡Tu cuenta está creada! Revisá tu correo y confirmá la dirección para poder iniciar sesión.',
          })
        } else {
          setAuthMode(null)
          setMessage({ type: 'success', text: '¡Tu tienda ya está en camino!' })
          window.location.assign(`${basePath}administracion`)
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password: form.password,
        })

        if (error) throw error

        setAuthMode(null)
        setMessage(null)
        window.location.assign(`${basePath}administracion`)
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
      setMessage({ type: 'success', text: 'Cerraste sesión correctamente.' })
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
  const isAdminRoute = storeRoute?.type === 'administration'

  if (user && isAdminRoute) {
    return (
      <SellerDashboard
        key={user.id}
        user={user}
        requiredAdminSlug={storeRoute.slug}
        onSignOut={handleSignOut}
        isSigningOut={isSigningOut}
        message={message}
      />
    )
  }

  return (
    <div className="app">
      <header className="navbar">
        <a className="logo" href="#inicio" aria-label="Tiendify, inicio">
          tiendify.
        </a>

        <nav aria-label="Navegación principal">
          <a href="#inicio">Inicio</a>
          <a href="#funciones">Funciones</a>
          <a href="#planes">Planes</a>
        </nav>

        <div className="nav-buttons">
          {user ? (
            <a className="register" href={`${basePath}administracion`}>
              Mi administración
            </a>
          ) : (
            <>
              <button
                className="login"
                type="button"
                onClick={() => openAuth('login')}
              >
                Iniciar sesión
              </button>
              <button
                className="register"
                type="button"
                onClick={() => openAuth('register')}
              >
                Crear mi tienda
              </button>
            </>
          )}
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
            <h1 id="admin-login-title">Administración de tienda</h1>
            <p>
              Iniciá sesión con la cuenta propietaria de esta tienda. Solo su
              dueño podrá ver el panel.
            </p>
            <button
              className="register"
              type="button"
              onClick={() => openAuth('login')}
            >
              Iniciar sesión para continuar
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
                Creá tu propia tienda online de manera sencilla. Mostrá tus
                productos, personalizá tu espacio y compartí tu tienda con el mundo.
              </p>

              {user ? (
                <a className="register hero-button" href={`${basePath}administracion`}>
                  Ir a mi administración →
                </a>
              ) : (
                <button
                  className="register hero-button"
                  type="button"
                  onClick={() => openAuth('register')}
                >
                  Crear mi tienda gratis →
                </button>
              )}

              <div className="hero-info">
                Sin conocimientos técnicos · Fácil de usar
              </div>
            </section>

            <section className="features" id="funciones">
              <h2>Todo lo que necesitás para vender online</h2>

              <div className="feature-grid">
                <article>
                  <span aria-hidden="true">🛍️</span>
                  <h3>Tu propia tienda</h3>
                  <p>Un espacio exclusivo para mostrar tus productos.</p>
                </article>

                <article>
                  <span aria-hidden="true">📸</span>
                  <h3>Publicá tus productos</h3>
                  <p>Subí fotos, precios, talles y toda la información.</p>
                </article>

                <article>
                  <span aria-hidden="true">🔗</span>
                  <h3>Compartí tu enlace</h3>
                  <p>Compartí tu tienda en Instagram y WhatsApp.</p>
                </article>
              </div>
            </section>
          </>
        )}
      </main>

      <footer>
        <p>tiendify. © 2026 · Tu negocio empieza acá.</p>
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
              ×
            </button>

            <span className="auth-mark">tiendify.</span>
            <span className="auth-kicker">
              {authMode === 'register' ? 'UN GRAN COMIENZO' : 'QUÉ BUENO VERTE'}
            </span>
            <h2 id="auth-title">
              {authMode === 'register'
                ? 'Creá tu tienda online'
                : 'Iniciá sesión'}
            </h2>
            <p className="auth-description">
              {authMode === 'register'
                ? 'Completá tus datos y empezá a darle forma a tu negocio.'
                : 'Ingresá a tu espacio y seguí haciendo crecer tu negocio.'}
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
                      placeholder="Ej. Sofía García"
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
                Correo electrónico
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
                Contraseña
                <input
                  name="password"
                  type="password"
                  autoComplete={
                    authMode === 'register' ? 'new-password' : 'current-password'
                  }
                  placeholder="Mínimo 8 caracteres"
                  value={form.password}
                  onChange={updateForm}
                  minLength={authMode === 'register' ? 8 : undefined}
                  required
                />
              </label>

              {authMode === 'register' && (
                <label>
                  Confirmá tu contraseña
                  <input
                    name="confirmPassword"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Volvé a escribir tu contraseña"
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
                    : 'Iniciar sesión'}
              </button>
            </form>

            <p className="auth-switch">
              {authMode === 'register'
                ? '¿Ya tenés una cuenta?'
                : '¿Todavía no tenés una tienda?'}{' '}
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
                {authMode === 'register' ? 'Iniciá sesión' : 'Crear mi tienda'}
              </button>
            </p>
          </section>
        </div>
      )}
    </div>
  )
}

export default App

