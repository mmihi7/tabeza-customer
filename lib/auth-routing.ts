// lib/auth-routing.ts
// Single source of truth for where to send a user right after they
// authenticate, given the roles detected by /api/auth/roles.
//
// One rule, independent of which app the user opened:
//   0 accounts  → customer onboarding (/start)
//   1 account   → that account's home (cross-app when it lives elsewhere)
//   2+ accounts → /select-role, with one card per account
//
// A Tabeza auth user can hold any combination of platform, venue, crew and
// customer accounts. Every one of them is pickable now — the earlier
// "venue is hidden because it is this app's home" special case is gone.

export function resolvePostAuthRoute(roles: { type: string; url?: string }[]): string {
  if (!Array.isArray(roles) || roles.length === 0) return '/start'
  if (roles.length > 1) return '/select-role'

  const only = roles[0]
  if (only.type === 'customer') return '/start'
  return only.url || '/start'
}

/**
 * Follow a post-auth destination. A role URL pointing at another Tabeza app
 * is a different origin, so it needs a full navigation rather than the Next
 * router (which would try to resolve it inside this app).
 */
export function goAfterAuth(
  dest: string,
  router: { push: (href: string) => void; replace: (href: string) => void },
  mode: 'push' | 'replace' = 'push',
): void {
  if (/^https?:\/\//i.test(dest)) {
    try {
      if (new URL(dest).origin !== window.location.origin) {
        window.location.replace(dest)
        return
      }
    } catch {
      // Malformed URL — fall through to the router.
    }
  }
  if (mode === 'replace') router.replace(dest)
  else router.push(dest)
}
