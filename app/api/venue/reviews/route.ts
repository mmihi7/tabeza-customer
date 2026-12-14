import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient } from '@/lib/supabase'
import { getUserFromRequest } from '@/lib/auth-server'

function shortName(value: unknown): string | null {
  const raw = typeof value === 'string' ? value.trim() : ''
  if (!raw) return null
  // Store only a first-name-ish label; never a full identity.
  const first = raw.split(/\s+/)[0]
  return first.slice(0, 40)
}

// POST /api/venue/reviews
// { bar_id, tab_id?, rating, comment? }
// One review per customer per venue. Re-submitting from any entry point
// (About sheet, receipt, saved places) updates the same review.
export async function POST(req: NextRequest) {
  const supabase = createServiceRoleClient()
  const db = supabase as any

  const user = await getUserFromRequest(req)
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let body: any
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const barId = typeof body?.bar_id === 'string' ? body.bar_id : ''
  const requestedTabId = typeof body?.tab_id === 'string' ? body.tab_id : ''
  const rating = Number(body?.rating)
  const hasComment = typeof body?.comment === 'string'
  const comment = hasComment ? body.comment.trim().slice(0, 1000) : null
  const hasAnonymous = typeof body?.anonymous === 'boolean'
  const anonymous = body?.anonymous === true

  if (!barId) {
    return NextResponse.json({ error: 'Missing bar_id' }, { status: 400 })
  }
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return NextResponse.json({ error: 'Rating must be an integer between 1 and 5' }, { status: 400 })
  }

  const { data: customer, error: customerError } = await supabase
    .from('customers')
    .select('id')
    .eq('user_id', user.id)
    .single()

  if (customerError || !customer) {
    return NextResponse.json({ error: 'Customer not found' }, { status: 404 })
  }

  // A tab is optional context: reviews written from saved places or the
  // receipt do not need the original deep link. When one is supplied it must
  // belong to this customer at this venue.
  let tab: any = null
  if (requestedTabId) {
    const { data, error } = await supabase
      .from('tabs')
      .select('id, bar_id, customer_id, customer_name, display_name, opened_at')
      .eq('id', requestedTabId)
      .eq('customer_id', customer.id)
      .single()
    if (error || !data) {
      return NextResponse.json({ error: 'Tab not found' }, { status: 404 })
    }
    if ((data as any).bar_id !== barId) {
      return NextResponse.json({ error: 'Venue does not match this tab' }, { status: 400 })
    }
    tab = data
  } else {
    const { data } = await supabase
      .from('tabs')
      .select('id, bar_id, customer_id, customer_name, display_name, opened_at')
      .eq('customer_id', customer.id)
      .eq('bar_id', barId)
      .order('opened_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    tab = data || null
  }

  const metadataName =
    (user.user_metadata as any)?.full_name ||
    (user.user_metadata as any)?.name ||
    null
  const displayName = anonymous
    ? null
    : (shortName(tab?.customer_name) ||
       shortName(tab?.display_name) ||
       shortName(metadataName) ||
       'A customer')

  const now = new Date().toISOString()

  const { data: existing } = await db
    .from('customer_venue_reviews')
    .select('id, comment, is_anonymous')
    .eq('bar_id', barId)
    .eq('customer_id', customer.id)
    .maybeSingle()

  let review: any
  let writeError: any

  if (existing?.id) {
    const result = await db
      .from('customer_venue_reviews')
      .update({
        rating,
        // A quick rating/like omits `comment` entirely — keep any existing
        // comment instead of wiping it.
        comment: hasComment ? (comment || null) : (existing.comment ?? null),
        display_name: displayName,
        is_anonymous: hasAnonymous ? anonymous : Boolean(existing.is_anonymous),
        tab_id: tab?.id || null,
        updated_at: now,
      })
      .eq('id', existing.id)
      .select('id, rating, comment, display_name, created_at')
      .single()
    review = result.data
    writeError = result.error
  } else {
    const result = await db
      .from('customer_venue_reviews')
      .insert({
        bar_id: barId,
        customer_id: customer.id,
        tab_id: tab?.id || null,
        rating,
        comment: hasComment ? (comment || null) : null,
        display_name: displayName,
        is_anonymous: anonymous,
      })
      .select('id, rating, comment, display_name, created_at')
      .single()
    review = result.data
    writeError = result.error
  }

  if (writeError) {
    console.error('[venue/reviews] write failed:', writeError.message)
    return NextResponse.json(
      { error: 'Reviews are not available yet. Please try again later.' },
      { status: 503 },
    )
  }

  return NextResponse.json({ success: true, review })
}
