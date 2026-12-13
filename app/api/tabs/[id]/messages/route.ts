/**
 * GET /api/tabs/[id]/messages
 *
 * Fetches all telegram messages for a tab using the service role client to bypass RLS.
 * The browser-side publishable key is blocked by RLS on `tab_telegram_messages`,
 * causing staff-sent messages to be invisible until the customer refreshes.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase';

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

    const { data: messages, error } = await supabase
      .from('tab_telegram_messages')
      .select(`
        *,
        tab:tabs(
          bar_id,
          bars(id, name)
        )
      `)
      .eq('tab_id', tabId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) {
      console.error('❌ Error fetching tab messages:', error);
      return NextResponse.json({ error: 'Failed to fetch messages' }, { status: 500 });
    }

    return NextResponse.json({ messages });
  } catch (error) {
    console.error('❌ Unhandled error in tab messages fetch:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * POST /api/tabs/[id]/messages
 *
 * Customer → venue message.
 *
 * This used to be a direct browser INSERT with the publishable key, which every
 * visitor receives. `anon` could therefore post messages into any tab (by id)
 * and ring the staff bell for a venue it was not in. The insert now runs
 * server-side so the tab is checked to exist and `initiated_by` cannot be
 * forged by the caller.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: tabId } = await params;

    if (!tabId || typeof tabId !== 'string') {
      return NextResponse.json({ error: 'Invalid tab ID' }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    const text = typeof body?.message === 'string' ? body.message.trim() : '';

    if (!text) {
      return NextResponse.json({ error: 'message is required' }, { status: 400 });
    }
    if (text.length > 2000) {
      return NextResponse.json({ error: 'message is too long' }, { status: 400 });
    }

    const customerName =
      typeof body?.customer_name === 'string' ? body.customer_name.slice(0, 80) : null;

    const supabase = createServiceRoleClient();

    const { data: tab } = await supabase
      .from('tabs')
      .select('id, status')
      .eq('id', tabId)
      .maybeSingle();

    if (!tab) {
      return NextResponse.json({ error: 'Tab not found' }, { status: 404 });
    }
    if (tab.status === 'closed') {
      return NextResponse.json({ error: 'Tab is closed' }, { status: 409 });
    }

    const { data, error } = await supabase
      .from('tab_telegram_messages')
      .insert({
        tab_id: tabId,
        message: text,
        order_type: 'telegram',
        status: 'pending',
        message_metadata: {
          type: 'general',
          urgency: 'normal',
          character_count: text.length,
          platform: 'customer-web',
        },
        customer_notified: true,
        customer_notified_at: new Date().toISOString(),
        initiated_by: 'customer',
        customer_name: customerName,
      } as any)
      .select()
      .single();

    if (error) {
      console.error('❌ Error creating tab message:', error);
      return NextResponse.json({ error: 'Failed to send message' }, { status: 500 });
    }

    return NextResponse.json({ message: data }, { status: 201 });
  } catch (error) {
    console.error('❌ Unhandled error creating tab message:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
