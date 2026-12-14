import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient } from '@/lib/supabase'

// GET /api/venue/team/[barId]
// Returns the venue's guest-facing key staff only (name + title + photo).
// Independent of marketplace_visible — a full-time employee who is private
// on the marketplace can still be flagged as key staff for this venue.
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

    // Guests only see people the venue has flagged, and only with a photo —
    // an initials-only card is never shown to a customer.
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

    // Guests only see the venue's key staff (plus the waiter assigned to their
    // own tab, which the client already knows from the tab). The venue's full
    // crew roster is not exposed here.
    return NextResponse.json({ keyStaff })

  } catch (err) {
    console.error('[venue/team] unexpected:', err)
    return NextResponse.json({ keyStaff: [] })
  }
}
