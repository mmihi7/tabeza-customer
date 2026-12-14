/**
 * GET /api/tabs/identify
 *
 * Server-side replacement for the browser's direct `tabs` lookups. Accepts:
 *   ?deviceId=...   exact / embedded / cross-format owner_identifier match
 *   ?timestamp=...  partial owner_identifier match (legacy device ids)
 *   ?recent=1       most recent open tab (last-resort fallback)
 *
 * Returns only the fields the customer app needs to resolve its active tab.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase';

const TAB_FIELDS = 'id, bar_id, owner_identifier, tab_number, status, opened_at';

type TabRow = {
  id: string;
  bar_id: string | null;
  owner_identifier: string | null;
  tab_number: number | null;
  status: string;
  opened_at: string;
};

function toResult(tab: TabRow) {
  return {
    success: true,
    customerIdentifier: tab.owner_identifier ?? undefined,
    barId: tab.bar_id ?? undefined,
    tabNumber: tab.tab_number ?? undefined,
    tabId: tab.id,
  };
}

export async function GET(request: NextRequest) {
  try {
    const url = new URL(request.url);
    const deviceId = (url.searchParams.get('deviceId') || '').trim();
    const timestamp = (url.searchParams.get('timestamp') || '').trim();
    const recent = url.searchParams.get('recent') === '1';

    const supabase = createServiceRoleClient() as any;

    const findOne = async (apply: (q: any) => any): Promise<TabRow | null> => {
      const q = supabase
        .from('tabs')
        .select(TAB_FIELDS)
        .in('status', ['open', 'overdue'])
        .order('opened_at', { ascending: false })
        .limit(1);
      const { data, error } = await apply(q);
      if (error || !data || data.length === 0) return null;
      return data[0] as TabRow;
    };

    if (recent) {
      const tab = await findOne((q) => q);
      if (tab) return NextResponse.json(toResult(tab));
      return NextResponse.json({ success: false, error: 'No open tab found' }, { status: 404 });
    }

    if (timestamp) {
      const tab = await findOne((q) => q.like('owner_identifier', `%${timestamp}%`));
      if (tab) return NextResponse.json(toResult(tab));
      return NextResponse.json({ success: false, error: 'No open tab found' }, { status: 404 });
    }

    if (!deviceId) {
      return NextResponse.json({ success: false, error: 'deviceId, timestamp or recent is required' }, { status: 400 });
    }

    // 1. exact prefix
    let tab = await findOne((q) => q.like('owner_identifier', `${deviceId}_%`));
    // 2. embedded
    if (!tab) tab = await findOne((q) => q.like('owner_identifier', `%${deviceId}%`));

    // 3. cross-format variants
    if (!tab) {
      const parts = deviceId.split('_');
      if (parts.length >= 3) {
        const ts = parts[parts.length - 2];
        const rnd = parts[parts.length - 1];
        const variants = [
          `device_${ts}_${rnd}`,
          `pwa_${ts}_${rnd}`,
          `pwa_android_${ts}_${rnd}`,
        ].filter((v) => v !== deviceId);
        for (const v of variants) {
          tab = await findOne((q) => q.like('owner_identifier', `${v}_%`));
          if (tab) break;
        }
      }
      if (!tab && parts.length >= 2) {
        const ts = parts[1];
        tab = await findOne((q) => q.like('owner_identifier', `%${ts}%`));
      }
    }

    if (tab) return NextResponse.json(toResult(tab));
    return NextResponse.json({ success: false, error: 'No open tab found for this device' }, { status: 404 });
  } catch (error) {
    console.error('[tabs/identify] error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
