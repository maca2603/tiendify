const configuredOrigin = import.meta.env.VITE_PUBLIC_SITE_ORIGIN?.trim() ?? ''

const invalidOriginMessage = 'El dominio configurado no es válido.'

export function resolveStorePublicUrl(slug) {
  if (!configuredOrigin) return { url: null, error: null }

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
    origin.hash
  ) {
    return { url: null, error: invalidOriginMessage }
  }

  const basePath = import.meta.env.BASE_URL || '/'
  const url = new URL(
    `${basePath}tienda/${encodeURIComponent(slug)}`,
    origin.origin,
  )

  return { url: url.toString(), error: null }
}

