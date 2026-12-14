/**
 * GET /api/bars/[id]/response-time?timeframe=24h
 *
 * Response-time statistics for a venue. Previously the customer menu page
 * computed this from a browser-side `tabs` query; it now runs here on the
 * service-role client so the anon key can be removed from the table.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase';
import { calculateResponseTimeFromTabs, type ResponseTimeOptions } from '@/lib/shared/lib/response-time';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: barId } = await params;
    if (!barId) {
      return NextResponse.json({ error: 'Invalid bar ID' }, { status: 400 });
    }

    const url = new URL(request.url);
    const timeframeParam = url.searchParams.get('timeframe');
    const timeframe: ResponseTimeOptions['timeframe'] =
      timeframeParam === '24h' || timeframeParam === '7d' || timeframeParam === '30d' || timeframeParam === 'all'
        ? timeframeParam
        : '24h';

    const options: ResponseTimeOptions = {
      timeframe,
      includeMessages: url.searchParams.get('includeMessages') !== '0',
      includeOrders: url.searchParams.get('includeOrders') !== '0',
    };

    const supabase = createServiceRoleClient() as any;
    const { data, error } = await supabase
      .from('tabs')
      .select(`
        id,
        orders:tab_orders(id, status, created_at, confirmed_at, initiated_by),
        messages:tab_telegram_messages(id, status, created_at, staff_acknowledged_at, initiated_by)
      `)
      .eq('bar_id', barId);

    if (error || !data) {
      return NextResponse.json({ error: error?.message || 'Failed to fetch data' }, { status: 500 });
    }

    const result = calculateResponseTimeFromTabs(data, options);
    return NextResponse.json(result);
  } catch (error) {
    console.error('[bars/response-time] error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
