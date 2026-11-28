import { createClient } from '@supabase/supabase-js'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config.js'

// A password-reset email link opens the app with "#access_token=…&type=recovery" (or "#error=…" when the
// link has expired). Read it before the auth library clears it, so the app can show the right screen.
const linkParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.hash.replace(/^#\/?/, '')) : new URLSearchParams()
export const fromRecoveryLink = linkParams.get('type') === 'recovery'
export const authLinkError = linkParams.get('error') ? (linkParams.get('error_description') || 'That link is invalid or has expired.') : null
if (authLinkError) window.history.replaceState(null, '', window.location.pathname + window.location.search)

export const configured = SUPABASE_URL.startsWith('http')
export const supabase = configured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true } })
  : null
