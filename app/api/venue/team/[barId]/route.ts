import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient } from '@/lib/supabase'

// GET /api/venue/team/[barId]
// Returns a venue's active crew roster ("the team taking care of you").
// Used by the customer crew modal to show manager, chef and other rostered
// crew as clickable bubbles. Independent of marketplace_visible — a
// full-time employee who is private on the marketplace still appears here
// for the customers of the venue they work at.
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ barId: string }> }
) {
  try {
    const { barId } = await params
    if (!barId) {
      return NextResponse.json({ error: 'Missing bar id' }, { status: 400 })
    }

    const supabase = createServiceRoleClient()

    const { data: bar, error: barError } = await (supabase as any)
      .from('bars')
      .select('id, name')
      .eq('id', barId)
      .maybeSingle()

    if (barError || !bar?.id) {
      return NextResponse.json({ error: 'Venue not found' }, { status: 404 })
    }

    // Key staff — members the venue has chosen to show to guests
    // (`user_bars.is_key_staff`, managed in tabeza-staff Settings → Users).
    // Name comes from the venue-local display_name (falling back to the email),
    // title from the member role, photo from the required profile photo.
    const { data: keyStaffRows, error: keyStaffError } = await (supabase as any)
      .from('user_bars')
      .select('id, user_id, role, display_name, profile_photo_url, created_at')
      .eq('bar_id', barId)
      .eq('is_key_staff', true)
      .order('created_at', { ascending: true })

    if (keyStaffError) {
      console.error('[venue/team] key staff error:', keyStaffError.message)
    }

    const keyStaff = await Promise.all(
      (keyStaffRows ?? []).map(async (s: any, index: number) => {
        let name = String(s.display_name ?? '').trim()
        if (!name) {
          // No venue-local name — seed one from the account's email so guests
          // never see a blank card.
          try {
            const { data } = await supabase.auth.admin.getUserById(s.user_id)
            const localPart = data?.user?.email?.split('@')[0] ?? ''
            name = localPart
              .replace(/[._-]+/g, ' ')
              .trim()
              .replace(/\b\w/g, (c: string) => c.toUpperCase())
          } catch {
            name = ''
          }
        }

        const role = String(s.role ?? '')
          .replace(/[_-]+/g, ' ')
          .trim()

        return {
          id: s.id,
          name: name || 'Team member',
          title: role ? role.charAt(0).toUpperCase() + role.slice(1) : '',
          photo_url: s.profile_photo_url || null,
          sort_order: index,
        }
      })
    )

    const { data: roster, error } = await (supabase as any)
      .from('bar_crew_members')
      .select(`
        id,
        role,
        employment_type,
        sort_order,
        crew:crew_members(
          id,
          display_name,
          bio,
          face_photo_url,
          face_thumbnail_url,
          total_likes,
          total_shifts_completed,
          performance_score
        )
      `)
      .eq('bar_id', barId)
      .eq('active', true)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true })

    if (error) {
      console.error('[venue/team] roster error:', error.message)
      // Fall back to an empty team instead of failing the whole page.
      return NextResponse.json({ team: [], keyStaff })
    }

    const team = (roster ?? [])
      .map((row: any) => ({
        id: row.crew?.id ?? row.id,
        role: row.role,
        employment_type: row.employment_type,
        display_name: row.crew?.display_name || '',
        bio: row.crew?.bio || null,
        face_photo_url: row.crew?.face_photo_url || null,
        face_thumbnail_url: row.crew?.face_thumbnail_url || null,
        total_likes: Number(row.crew?.total_likes) || 0,
        total_shifts_completed: Number(row.crew?.total_shifts_completed) || 0,
        performance_score: row.crew?.performance_score != null ? Number(row.crew.performance_score) : null,
      }))
      .filter((m: any) => m.id && m.display_name)

    return NextResponse.json({ team, keyStaff })
  } catch (err) {
    console.error('[venue/team] unexpected:', err)
    return NextResponse.json({ team: [], keyStaff: [] })
  }
}
