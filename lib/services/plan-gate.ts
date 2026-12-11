/**
 * Plan serve gate (customer app).
 *
 * A venue account exists independently of its plan. Venues with no plan
 * (plan_status 'none'), an unpaid invoice ('pending_payment') or a lapsed
 * subscription ('past_due') are configure-only: they can sign in and build
 * their menu, but cannot start or revive service for customers. Existing
 * open/overdue tabs are never refused here — the caller must run its
 * existing-tab lookup first (same rule as the business-hours gate in
 * `tab-hours.ts`), so a customer already holding a tab can still browse,
 * order on it and settle up.
 *
 * Serve-enabled statuses are `active` and `trial`. Everything else is
 * configure-only. Payment routes are never gated.
 *
 * The message is customer-safe on purpose: guests cannot fix venue billing,
 * so no plan/subscription vocabulary leaks to them. Mirrors the staff-side
 * `tabeza-staff/lib/billing/gate.ts` (402 PAYMENT_REQUIRED), which staff UI
 * matches on to open the PaywallModal.
 */

import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';

export interface PlanGateResult {
  ok: boolean;
  planStatus: string | null;
  barId: string;
  response?: NextResponse;
}

/** Statuses that allow serving customers. */
export const SERVE_PLAN_STATUSES = ['active', 'trial'] as const;

export function isServeEnabled(planStatus: string | null | undefined): boolean {
  return planStatus === 'active' || planStatus === 'trial';
}

function venueUnavailable(barId: string): NextResponse {
  return NextResponse.json(
    {
      error: 'Venue temporarily unavailable',
      code: 'PAYMENT_REQUIRED',
      bar_id: barId,
      message:
        'This venue is temporarily unavailable. Please ask a member of staff for help.',
    },
    { status: 402 },
  );
}

/**
 * Returns `{ ok: true }` when serving writes are allowed, or `{ ok: false }`
 * with a ready-to-return 402 when the venue is configure-only.
 *
 * Usage:
 *   const gate = await assertServeEnabled(supabase, barId)
 *   if (!gate.ok) return gate.response!
 */
export async function assertServeEnabled(
  db: SupabaseClient,
  barId: string,
): Promise<PlanGateResult> {
  const { data: bar, error } = await db
    .from('bars')
    .select('plan_status')
    .eq('id', barId)
    .maybeSingle();

  if (error) {
    // A failed status query must not lock guests out of a healthy venue —
    // same reasoning as the hours check staying a 503 rather than "closed".
    console.error('❌ Plan-status check failed:', error);
    return { ok: true, planStatus: null, barId };
  }

  const planStatus: string | null = (bar as any)?.plan_status ?? null;
  if (!isServeEnabled(planStatus)) {
    return { ok: false, planStatus, barId, response: venueUnavailable(barId) };
  }
  return { ok: true, planStatus, barId };
}

/** Backwards-compatible alias for existing call sites. */
export const assertPlanWritable = assertServeEnabled;
