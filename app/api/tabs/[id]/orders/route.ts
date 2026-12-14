/**
 * GET /api/tabs/[id]/orders
 *
 * Fetches all orders for a tab using the service role client to bypass RLS.
 * This route exists because the browser-side publishable key is blocked by
 * Row Level Security on `tab_orders`, causing staff-initiated orders to be
 * invisible on the customer menu page.
 *
 * Mirrors the pattern in /api/tabs/[id]/route.ts exactly.
 *
 * Bug_Condition: isBugCondition({ client: supabase, table: 'tab_orders', key: NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY })
 * Expected_Behavior: GET /api/tabs/{tabId}/orders returns complete order list including initiated_by: 'staff' rows
 */

import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleClient, getUserFromRequest } from '@/lib/supabase';
import { publishEvent } from '@/lib/pubsub';
import { orderPlacementLimiter, applyRateLimit } from '@/lib/ratelimit';
import { assertPlanWritable } from '@/lib/services/plan-gate';
import type { Database } from '@/types/supabase';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: tabId } = await params;

    if (!tabId || typeof tabId !== 'string') {
      return NextResponse.json({ error: 'Invalid tab ID' }, { status: 400 });
    }

    const supabase = createServiceRoleClient();

    const { data: orders, error } = await supabase
      .from('tab_orders')
      .select('*')
      .eq('tab_id', tabId)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('❌ Error fetching tab orders:', error);
      return NextResponse.json({ error: 'Failed to fetch orders' }, { status: 500 });
    }

    return NextResponse.json({ orders });
  } catch (error) {
    console.error('❌ Unhandled error in tab orders fetch:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * POST /api/tabs/[id]/orders
 * Body: { items: OrderItem[], total: number, initiated_by?: string }
 *
 * Creates a new order for a tab using the service-role client to bypass RLS.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: tabId } = await params;
    const body = await request.json();
    const { items, total, initiated_by = 'customer' } = body;

    if (!tabId || !items || total === undefined) {
      return NextResponse.json({ error: 'tabId, items and total are required' }, { status: 400 });
    }

    // Rate limit: 10 orders per 30s per tab
    const rateLimitResponse = await applyRateLimit(orderPlacementLimiter, `tab:${tabId}`);
    if (rateLimitResponse) return rateLimitResponse;

    const supabase = createServiceRoleClient();

    /* Fetch the tab once, unconditionally — the plan gate applies to every
       initiator (a past-due venue is read-only), and the venue-ordering flag
       check below needs bar_id too. Previously this lookup only happened for
       non-staff initiators, which would have skipped both gates. */
    const { data: tab } = await supabase
      .from('tabs')
      .select('bar_id, status')
      .eq('id', tabId)
      .single();

    // Plan soft-lock: a past-due venue takes no new orders from anyone.
    if (tab) {
      const gate = await assertPlanWritable(supabase, tab.bar_id);
      if (!gate.ok) return gate.response!;
    }

    // `initiated_by` decides whether the venue's customer-ordering switch applies,
    // so it cannot be taken from the request body: a caller could send
    // initiated_by:'staff' to place orders at a venue that has turned customer
    // ordering off. Only a verified member of THIS venue may act as staff.
    const claimedStaff = initiated_by === 'staff';
    const caller = claimedStaff ? await getUserFromRequest(request) : null;
    let initiator: 'customer' | 'staff' = 'customer';
    if (caller && tab) {
      const { data: membership } = await supabase
        .from('user_bars')
        .select('id')
        .eq('user_id', caller.id)
        .eq('bar_id', tab.bar_id)
        .maybeSingle();
      if (membership) initiator = 'staff';
    }

    // Customer ordering is venue-controlled (issue 5):
    // if the venue disabled customer ordering, only staff-initiated orders are allowed.
    if (initiator !== 'staff' && tab) {
      // new venue columns not yet in generated types — cast for now
      const { data: bar } = await (supabase
        .from('bars')
        .select('customer_ordering_enabled, show_customer_ordering')
        .eq('id', tab.bar_id)
        .single() as any);

      const orderingEnabled = bar?.customer_ordering_enabled !== false
        && bar?.show_customer_ordering !== false;

      if (!orderingEnabled) {
        return NextResponse.json({
          error: 'This venue has disabled customer ordering. Please ask staff to place your order.',
        }, { status: 403 });
      }
    }

    const { data: order, error } = await supabase
      .from('tab_orders')
      .insert({
        tab_id: tabId,
        items,
        total,
        status: 'pending',
        initiated_by: initiator,
      })
      .select()
      .single();

    if (error) {
      console.error('❌ Error creating order:', error);
      return NextResponse.json({ error: 'Failed to create order' }, { status: 500 });
    }

    // Publish cross-app event: order placed by customer
    await publishEvent('orders', 'placed', {
      tabId,
      orderId: order.id,
      total,
      itemCount: items?.length ?? 0,
      initiatedBy: initiator,
    });

    return NextResponse.json({ order }, { status: 201 });
  } catch (error) {
    console.error('❌ Unhandled error in order create:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * PATCH /api/tabs/[id]/orders
 * Body: { orderId: string, status: 'confirmed' | 'cancelled', rejectionReason?: string }
 *
 * Updates a single order's status using the service-role client to bypass RLS.
 * Used by the customer to approve or reject staff-initiated orders.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: tabId } = await params;
    const body = await request.json();
    const { orderId, status, rejectionReason } = body;

    if (!orderId || !status) {
      return NextResponse.json({ error: 'orderId and status are required' }, { status: 400 });
    }

    if (!['confirmed', 'cancelled'].includes(status)) {
      return NextResponse.json({ error: 'status must be confirmed or cancelled' }, { status: 400 });
    }

    const supabase = createServiceRoleClient();

    const updates: Database['public']['Tables']['tab_orders']['Update'] = { status };
    if (status === 'confirmed') {
      updates.confirmed_at = new Date().toISOString();
    }
    if (status === 'cancelled' && rejectionReason) {
      updates.rejection_reason = rejectionReason;
    }

    const { data: updatedOrder, error } = await supabase
      .from('tab_orders')
      .update(updates)
      .eq('id', orderId)
      .eq('tab_id', tabId)
      .select()
      .single();

    if (error) {
      console.error('❌ Error updating order:', error);
      return NextResponse.json({ error: 'Failed to update order' }, { status: 500 });
    }

    // Keep the linked POS receipt and print job in step with the customer's
    // decision: accept -> receipt leaves the venue list (processed);
    // decline -> receipt goes back to the venue's unmatched list.
    try {
      const { data: posReceipt } = await (supabase as any)
        .from('pos_receipts')
        .select('id, print_job_id')
        .eq('order_id', orderId)
        .eq('claimed_by_tab_id', tabId)
        .maybeSingle();

      if (posReceipt) {
        await (supabase as any)
          .from('pos_receipts')
          .update({ status })
          .eq('id', posReceipt.id);

        if (posReceipt.print_job_id) {
          if (status === 'confirmed') {
            await supabase
              .from('print_jobs')
              .update({ status: 'processed', processed_at: new Date().toISOString() })
              .eq('id', posReceipt.print_job_id);
          } else {
            await supabase
              .from('print_jobs')
              .update({ status: 'no_match', matched_tab_id: null, processed_at: null })
              .eq('id', posReceipt.print_job_id);
          }
        }
      }
    } catch (syncErr) {
      console.error('[orders PATCH] receipt sync failed (non-fatal):', syncErr);
    }

    // Publish cross-app event: order confirmed or cancelled
    await publishEvent('orders', status === 'confirmed' ? 'confirmed' : 'cancelled', {
      tabId,
      orderId,
      rejectionReason: rejectionReason ?? null,
    });

    return NextResponse.json({ order: updatedOrder });
  } catch (error) {
    console.error('❌ Unhandled error in order update:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
