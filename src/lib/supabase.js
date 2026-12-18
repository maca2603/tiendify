
import { createClient } from '@supabase/supabase-js'

export function getSupabaseConfigError(url, key) {
  if (!url?.trim()) {
    return 'Falta configurar VITE_SUPABASE_URL para iniciar Tiendify.'
  }

  try {
    const parsedUrl = new URL(url)
    if (!['http:', 'https:'].includes(parsedUrl.protocol) || !parsedUrl.hostname) {
      return 'VITE_SUPABASE_URL debe ser una URL HTTP o HTTPS válida.'
    }
  } catch {
    return 'VITE_SUPABASE_URL debe ser una URL HTTP o HTTPS válida.'
  }

  if (!key?.trim()) {
    return 'Falta configurar VITE_SUPABASE_PUBLISHABLE_KEY para iniciar Tiendify.'
  }

  return ''
}

const supabaseUrl = import.meta.env?.VITE_SUPABASE_URL?.trim() ?? ''
const supabaseKey = import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? ''

export const supabaseConfigError = getSupabaseConfigError(supabaseUrl, supabaseKey)
export const supabase = supabaseConfigError
  ? null
  : createClient(supabaseUrl, supabaseKey)
