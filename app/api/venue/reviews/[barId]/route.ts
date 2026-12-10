import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient } from '@/lib/supabase'

// GET /api/venue/reviews/[barId]
// Public read surface for the venue About sheet. Returns recent reviews
// (short display label, rating, comment, date) plus the aggregate the UI
// uses for the headline score. Raw customer ids are never returned.
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ barId: string }> },
) {
  try {
    const { barId } = await params
    if (!barId) {
      return NextResponse.json({ error: 'Missing venue id' }, { status: 400 })
    }

    const supabase = createServiceRoleClient()
    const db = supabase as any

    const { data: rows, error } = await db
      .from('customer_venue_reviews')
      .select('id, rating, comment, display_name, is_anonymous, created_at')
      .eq('bar_id', barId)
      .order('created_at', { ascending: false })
      .limit(20)

    if (error) {
      // A fresh environment may not have the migration yet. The About sheet
      // should still open; it just shows no reviews.
      console.error('[venue/reviews] read failed:', error.message)
      return NextResponse.json({
        reviews: [],
        summary: { average: 0, count: 0 },
        unavailable: true,
      })
    }

    const reviews = (rows ?? []).map((r: any) => ({
      id: r.id,
      rating: Number(r.rating) || 0,
      comment: r.comment || '',
      name: r.is_anonymous ? 'Anonymous' : (r.display_name || 'A customer'),
      created_at: r.created_at,
    }))

    const count = reviews.length
    const average = count > 0
      ? reviews.reduce((sum: number, r: any) => sum + r.rating, 0) / count
      : 0

    return NextResponse.json({
      reviews,
      summary: { average: Math.round(average * 10) / 10, count },
    })
  } catch (err) {
    console.error('[venue/reviews] unhandled:', err)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
