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
      .select('id, name, venue_plan')
      .eq('id', barId)
      .maybeSingle()

    if (barError || !bar?.id) {
      return NextResponse.json({ error: 'Venue not found' }, { status: 404 })
    }

    // The plan decides how many people a venue may show to guests (Core 1,
    // Growth 3, PAYG 3, Max 99). Read it from `venue_plans` rather than
    // duplicating plan numbers in this app, so a plan change or downgrade is
    // honoured immediately: guests only ever see the first N flagged members.
    // Default to 3 if the venue has no resolvable plan — modest, not unlimited.
    let guestCap = 3
    if (bar.venue_plan) {
      const { data: plan } = await (supabase as any)
        .from('venue_plans')
        .select('max_guest_staff')
        .eq('id', bar.venue_plan)
        .maybeSingle()
      if (plan?.max_guest_staff != null) guestCap = Number(plan.max_guest_staff)
    }

    // Key staff — members the venue has chosen to show to guests
    // (`user_bars.is_key_staff`, managed in tabeza-staff Settings → Users).
    // Name comes from the venue-local display_name (falling back to the email),
    // title from the member role, photo from the required profile photo.
    const { data: keyStaffRows, error: keyStaffError } = await (supabase as any)
      .from('user_bars')
      .select('id, user_id, role, display_name, profile_photo_url, job_title, created_at')
      .eq('bar_id', barId)
      .eq('is_key_staff', true)
      .order('created_at', { ascending: true })
      .limit(guestCap)

    if (keyStaffError) {
      console.error('[venue/team] key staff error:', keyStaffError.message)
    }

    // Guests only ever see people with a photo. The database enforces this on
    // write; filtering here means a legacy row can never slip through either.
    const visibleKeyStaff = (keyStaffRows ?? []).filter((s: any) =>
      String(s.profile_photo_url ?? '').trim()
    )

    const keyStaff = await Promise.all(
      visibleKeyStaff.map(async (s: any, index: number) => {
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

        // "Other" members carry the title the venue typed; everyone else is
        // shown by their role (Manager, Supervisor, Chef, Bartender, …).
        const customTitle = String(s.job_title ?? '').trim()
        const title = customTitle || role

        return {
          id: s.id,
          name: name || 'Team member',
          title: title ? title.charAt(0).toUpperCase() + title.slice(1) : '',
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
