/**
 * The CEO page's unlock token, for this browser tab only.
 *
 * Kept in sessionStorage so closing the tab locks the page again. The token
 * itself proves nothing in the browser: the database checks it on every
 * request (see supabase/migrations/*_ceo_tab.sql), so clearing or forging it
 * here can only ever lock someone out, never let them in.
 */
const KEY = 'abujacar.ceo-token'

let memory: string | null = null

export function getCeoToken(): string | null {
  try {
    return sessionStorage.getItem(KEY) ?? memory
  } catch {
    // Private mode or blocked storage: fall back to this page load only.
    return memory
  }
}

export function setCeoToken(token: string) {
  memory = token
  try {
    sessionStorage.setItem(KEY, token)
  } catch {
    // The in-memory copy still works until the page reloads.
  }
}

export function clearCeoToken() {
  memory = null
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    // Nothing stored to clear.
  }
}

/**
 * Adds the token to database requests, and only those: PostgREST hands
 * request headers to SQL, where the row-level security reads it.
 */
export function withCeoToken(fetcher: typeof fetch): typeof fetch {
  return (input, init) => {
    const token = getCeoToken()
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (!token || !url.includes('/rest/v1/')) return fetcher(input, init)
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
    headers.set('x-ceo-token', token)
    return fetcher(input, { ...init, headers })
  }
}
