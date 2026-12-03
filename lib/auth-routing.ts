// lib/auth-routing.ts
// Single source of truth for where to send a user right after they
// authenticate, given the roles detected by /api/auth/roles.
//
// A Tabeza auth user can hold any combination of:
//   - customer   (the base account — largest number of users)
//   - customer + venue         (business owners / staff on their days off)
//   - customer + venue + admin (Tabeza staff)
//
// The `customer` role is only present once a consent record exists, so a
// venue/admin user who has never completed customer onboarding must be offered
// "create a customer account" rather than being dropped into a role-picker
// that has no customer option.

export type PostAuthDestination = '/start' | '/select-role' | '/choose-app'

export function resolvePostAuthRoute(roles: { type: string; picker?: boolean }[]): PostAuthDestination {
  const hasCustomer = roles.some((r) => r.type === 'customer')
  const hasOther = roles.some((r) => r.type !== 'customer')

  // No customer profile yet, but the user already belongs to another Tabeza
  // app (venue, crew, HQ). Offer to create a customer account (or continue).
  if (!hasCustomer && hasOther) return '/choose-app'

  // Customer + at least one other *pickable* app → let them pick. "Venue
  // Manager" (staff) is hidden from the picker, so it doesn't count here.
  const visible = roles.filter((r) => r.picker !== false)
  if (visible.length > 1) return '/select-role'

  // Customer only (or a brand-new identity with no roles yet).
  return '/start'
}
