const configuredOrigin = import.meta.env.VITE_PUBLIC_SITE_ORIGIN?.trim() ?? ''
const localHosts = new Set(['localhost', '127.0.0.1', '::1', '[::1]'])
const invalidOriginMessage =
  'El dominio público configurado no es válido. Usá un dominio HTTPS real, sin rutas ni credenciales.'

export function resolveStorePublicUrl(slug) {
  if (!configuredOrigin) {
    return { url: null, error: null }
  }

  let origin
  try {
    origin = new URL(configuredOrigin)
  } catch {
    return { url: null, error: invalidOriginMessage }
  }

  if (
    origin.protocol !== 'https:' ||
    origin.username ||
    origin.password ||
    origin.pathname !== '/' ||
    origin.search ||
    origin.hash ||
    localHosts.has(origin.hostname.toLowerCase()) ||
    origin.hostname.toLowerCase().endsWith('.localhost')
  ) {
    return { url: null, error: invalidOriginMessage }
  }

  return {
    url: new URL(`/tienda/${encodeURIComponent(slug)}`, origin.origin).toString(),
    error: null,
  }
}
