/**
 * POST /api/tabs/create
 *
 * Server-side replacement for the browser's anonymous `create_tab_if_not_exists`
 * RPC call. The caller must be signed in; the customer record is resolved from
 * the verified user, never from the request body.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleClient, getUserFromRequest } from '@/lib/supabase';

export async function POST(request: NextRequest) {
  try {
    const user = await getUserFromRequest(request);
    if (!user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const barId = typeof body?.barId === 'string' ? body.barId : '';
    const deviceId = typeof body?.deviceId === 'string' ? body.deviceId : '';
    const displayName = typeof body?.displayName === 'string' ? body.displayName : null;
    const notes = body?.notes && typeof body.notes === 'object' ? body.notes : null;

    if (!barId || !deviceId) {
      return NextResponse.json({ success: false, error: 'barId and deviceId are required' }, { status: 400 });
    }

    const db = createServiceRoleClient();

    // Resolve the customer row for the authenticated user (mirrors getCustomerId).
    let customerId: string | null = null;
    const { data: existing } = await db
      .from('customers')
      .select('id')
      .eq('user_id', user.id)
      .maybeSingle();
    customerId = existing?.id ?? null;

    if (!customerId) {
      const { data: created, error: createErr } = await (db as any)
        .from('customers')
        .insert({ id: user.id, user_id: user.id })
        .select('id')
        .single();
      if (createErr && createErr.code !== '23505') {
        console.error('[tabs/create] customer upsert failed:', createErr.message);
        return NextResponse.json({ success: false, error: 'Could not resolve customer' }, { status: 500 });
      }
      customerId = created?.id ?? user.id;
    }

    const { data, error } = await (db as any).rpc('create_tab_if_not_exists', {
      p_bar_id: barId,
      p_device_id: deviceId,
      p_customer_id: customerId,
      p_display_name: displayName,
      p_notes: notes,
    });

    if (error) {
      console.error('[tabs/create] RPC error:', error.message);
      return NextResponse.json({ success: false, error: error.message || 'Tab creation failed' }, { status: 500 });
    }

    return NextResponse.json({ result: data });
  } catch (error) {
    console.error('[tabs/create] error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
