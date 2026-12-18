function decodeSlug(value) {
  try {
    return decodeURIComponent(value)
  } catch {
    return ''
  }
}

export function parseStoreRoute(pathname) {
  if (pathname === '/administracion' || pathname === '/administracion/') {
    return {
      type: 'administration',
      slug: null,
    }
  }

  const administrationMatch = pathname.match(
    /^\/tienda\/([^/]+)-administracion\/?$/,
  )

  if (administrationMatch) {
    return {
      type: 'administration',
      slug: decodeSlug(administrationMatch[1]),
    }
  }

  const publicMatch = pathname.match(/^\/tienda(?:\/([^/]*))?\/?$/)
  if (publicMatch) {
    return {
      type: 'public',
      slug: publicMatch[1] ? decodeSlug(publicMatch[1]) : '',
    }
  }

  return pathname.startsWith('/tienda/')
    ? { type: 'unavailable', slug: '' }
    : null
}

export function getStoreAdministrationPath() {
  return `${import.meta.env.BASE_URL}administracion`
}

export function matchesRequiredStoreSlug(requiredSlug, store) {
  return requiredSlug === null || store?.slug === requiredSlug
}

