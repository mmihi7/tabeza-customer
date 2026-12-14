import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient } from '@/lib/supabase'
import { getUserFromRequest } from '@/lib/auth-server'

// GET /api/venue/reviews/mine?barId=...
// Returns the signed-in customer's own rating/review for a venue (or null).
export async function GET(req: NextRequest) {
  try {
    const user = await getUserFromRequest(req)
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const barId = new URL(req.url).searchParams.get('barId') || ''
    if (!barId) {
      return NextResponse.json({ error: 'Missing barId' }, { status: 400 })
    }

    const supabase = createServiceRoleClient()
    const db = supabase as any

    const { data: customer, error: customerError } = await supabase
      .from('customers')
      .select('id')
      .eq('user_id', user.id)
      .single()

    if (customerError || !customer) {
      return NextResponse.json({ review: null })
    }

    const { data: review } = await db
      .from('customer_venue_reviews')
      .select('id, rating, comment, is_anonymous, created_at')
      .eq('bar_id', barId)
      .eq('customer_id', (customer as any).id)
      .maybeSingle()

    return NextResponse.json({
      review: review
        ? {
            id: review.id,
            rating: Number(review.rating) || 0,
            comment: review.comment || '',
            is_anonymous: Boolean(review.is_anonymous),
            created_at: review.created_at,
          }
        : null,
    })
  } catch (err) {
    console.error('[venue/reviews/mine] unhandled:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
