'use client'

import { useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { resolvePostAuthRoute, goAfterAuth } from '@/lib/auth-routing'

export default function AuthCallbackPage() {
  const router = useRouter()
  const searchParams = useSearchParams()

  useEffect(() => {
    async function handleCallback() {
      // ── 1. OAuth PKCE flow (Google etc.) ────────────────────────────
      // Supabase redirects with ?code=... in query params
      const code = searchParams.get('code')
      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code)
        if (error) {
          // Tolerant PKCE: AuthProvider's internal _initialize() may have ALREADY
          // exchanged the code (detectSessionInUrl defaults to true) and deleted the
          // code-verifier, so our manual exchange throws locally
          // (AuthPKCECodeVerifierMissingError). If a session still exists, the
          // sign-in actually succeeded — continue normally instead of failing.
          console.warn('[auth/callback] OAuth exchange error — checking for existing session:', error.name, '-', error.message)
          const { data: { session } } = await supabase.auth.getSession()
          if (!session?.user) {
            console.error('[auth/callback] No session after OAuth exchange:', error.name, '-', error.message)
            router.replace('/login?error=oauth_failed')
            return
          }
        }
        // One rule for every account combination: 0 accounts → customer
        // onboarding, exactly 1 → that account's home, 2+ → role picker.
        try {
          const { data: { session } } = await supabase.auth.getSession()
          if (session) {
            const rolesRes = await fetch('/api/auth/roles', {
              headers: { Authorization: `Bearer ${session.access_token}` },
            })
            if (rolesRes.ok) {
              const { roles } = await rolesRes.json()
              const hasCustomer = roles.some((r: { type: string }) => r.type === 'customer')

              if (!hasCustomer && roles.length === 0) {
                router.replace('/signup?step=consent')
                return
              }

              goAfterAuth(resolvePostAuthRoute(roles), router, 'replace')
              return
            }
          }
        } catch {
          // Non-fatal — fall through to start
        }
        router.replace('/start')
        return
      }

      // ── 2. Hash fragment flow (email confirmation links) ─────────────
      const hash = window.location.hash.substring(1)
      const params = new URLSearchParams(hash)

      const accessToken  = params.get('access_token')
      const refreshToken = params.get('refresh_token')
      const type         = params.get('type') // 'signup' | 'recovery' | 'invite'

      if (accessToken && refreshToken) {
        const { error } = await supabase.auth.setSession({
          access_token:  accessToken,
          refresh_token: refreshToken,
        })

        if (error) {
          console.error('[auth/callback] setSession error:', error.message)
          router.replace('/login?error=callback_failed')
          return
        }
      }

      if (type === 'signup') {
        router.replace('/signup?step=consent')
      } else if (type === 'recovery') {
        router.replace('/reset-password')
      } else {
        // Magic link login — route by detected roles
        try {
          const { data: { session } } = await supabase.auth.getSession()
          if (session) {
            const rolesRes = await fetch('/api/auth/roles', {
              headers: { Authorization: `Bearer ${session.access_token}` },
            })
            if (rolesRes.ok) {
              const { roles } = await rolesRes.json()
              goAfterAuth(resolvePostAuthRoute(roles), router, 'replace')
              return
            }
          }
        } catch {
          // Non-fatal
        }
        router.replace('/start')
      }
    }

    handleCallback()
  }, [router, searchParams])

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'var(--ink)',
        padding: '24px 16px',
      }}
    >
      <div style={{ textAlign: 'center' }}>
        <div
          style={{
            display: 'inline-block',
            width: 48,
            height: 48,
            borderTop: '3px solid var(--amber)',
            borderBottom: '3px solid var(--amber)',
            borderRadius: '50%',
            animation: 'spin 1s linear infinite',
            marginBottom: 16,
          }}
        />
        <p
          style={{
            color: 'var(--muted)',
            fontFamily: 'Montserrat, sans-serif',
            fontSize: '1rem',
            margin: 0,
          }}
        >
          Signing you in...
        </p>
      </div>

      <style jsx>{`
        @keyframes spin {
          0%   { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  )
}
