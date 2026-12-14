// app/start/StepHome.tsx
// Requirements: 7.1–7.7, 11.1–11.10
'use client'

import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { getDeviceId } from '@/lib/device-identity'
import VisitFrequencyDots from '@/components/onboarding/VisitFrequencyDots'
import { Bookmark, AlertCircle } from 'lucide-react'
import { formatCurrency } from '@/lib/formatUtils'
import { usePlatformSettings } from '@/hooks/usePlatformSettings'

// ── Types ──────────────────────────────────────────────────────────────────

interface StepHomeProps {
  user: {
    id: string
    email?: string
    user_metadata?: { first_name?: string; full_name?: string }
  } | null
  onVenueSelected: (venue: { id: string; slug: string; name: string; category?: string; logo_url?: string | null }) => void
  onScan: () => void
  onCodeSubmit: (slug: string) => void
  onOverdueTab: (tab: any) => void
}

interface RecentVenue {
  id: string
  slug: string
  name: string
  category?: string
  logo_url?: string | null
  tabCount: number        // total tabs at this venue (for per-venue tier)
  weeklyVisits: number    // visits in past 7 days (for VisitFrequencyDots)
  isSaved?: boolean       // whether this venue is in saved places
}

// ── Helpers ────────────────────────────────────────────────────────────────

/** Derive initials from user metadata or email. Requirement 7.1 */
function deriveInitials(
  user: StepHomeProps['user']
): string {
  const firstName = user?.user_metadata?.first_name
  if (firstName?.trim()) return firstName.trim()[0].toUpperCase()

  const email = user?.email
  if (email?.trim()) return email.trim()[0].toUpperCase()

  return '?'
}

// ── Component ──────────────────────────────────────────────────────────────

export default function StepHome({ user, onVenueSelected, onScan, onCodeSubmit, onOverdueTab }: StepHomeProps) {
  const { flags } = usePlatformSettings()
  const loyaltyHidden = flags.loyalty_shadow_mode
  const [recentVenues, setRecentVenues] = useState<RecentVenue[]>([])
  const [savedVenues, setSavedVenues] = useState<RecentVenue[]>([])
  const [overdueTab, setOverdueTab] = useState<any>(null)
  const [venuesLoaded, setVenuesLoaded] = useState(false)
  const [codeInput, setCodeInput] = useState('')
  const [savingVenueId, setSavingVenueId] = useState<string | null>(null)

  useEffect(() => {
    // Load venues for both authenticated and anonymous users.
    // Authenticated users: resolve customer_id, fetch recent + saved bars.
    // Anonymous users: use device_id to fetch recent tabs (no saved bars).
    loadVenueData()
  }, [user?.id])

  /** Resolve customer_id from user.id via the customers table */
  const resolveCustomerId = async (userId: string): Promise<string | null> => {
    try {
      const { data } = await supabase
        .from('customers')
        .select('id')
        .eq('user_id', userId)
        .maybeSingle()
      return data?.id ?? null
    } catch {
      return null
    }
  }

  const loadVenueData = async () => {
    const baseUrl = typeof window !== 'undefined' ? window.location.origin : ''

    // Determine lookup keys: customer_id (authenticated) AND/OR device_id
    // (anonymous). Querying with both makes recent venues appear even when a
    // customer's tabs were opened on a device before they had a customer row.
    let customerId: string | null = null
    let deviceIdentifier: string | null = null

    if (user?.id) {
      customerId = await resolveCustomerId(user.id)
    }
    try {
      deviceIdentifier = await getDeviceId()
    } catch {
      deviceIdentifier = null
    }

    if (!customerId && !deviceIdentifier) {
      setVenuesLoaded(true)
      return
    }

    const params = new URLSearchParams()
    if (customerId) params.set('customerId', customerId)
    if (deviceIdentifier) params.set('deviceIdentifier', deviceIdentifier)
    const lookupParam = params.toString()

    try {
      // Fetch recent venues
      const recentPromise = fetch(`/api/tabs/recent-venues?${lookupParam}`)

      // Saved bars only available for authenticated users with a customer record
      const savedPromise = customerId
        ? fetch(`${baseUrl}/api/customer/saved-bars?customerId=${customerId}`)
        : Promise.resolve(null)

      // Overdue tab reminder (status=overdue) — works for both identities
      const overduePromise = fetch(`/api/tabs/overdue?${lookupParam}`)

      const [recentRes, savedRes, overdueRes] = await Promise.all([
        recentPromise,
        savedPromise,
        overduePromise,
      ])

      // Parse saved bars for fast lookup
      const savedBarIds = new Set<string>()
      const savedVenuesList: RecentVenue[] = []

      if (savedRes && savedRes.ok) {
        const { savedBars } = await savedRes.json()
        if (savedBars && Array.isArray(savedBars)) {
          for (const s of savedBars) {
            if (s.bar?.id) {
              savedBarIds.add(s.bar.id)
              savedVenuesList.push({
                id: s.bar.id,
                slug: s.bar.slug,
                name: s.bar.name,
                category: s.bar.city || undefined,
                logo_url: s.bar.logoUrl ?? s.bar.logo_url ?? null,
                tabCount: 0,
                weeklyVisits: 0,
                isSaved: true,
              })
            }
          }
        }
      }

      // Parse recent venues from tabs — build counts for every bar in the
      // returned set so saved places can also show their own visit totals.
      const venueMap = new Map<string, RecentVenue>()
      if (recentRes.ok) {
        const { tabs } = await recentRes.json()
        if (tabs && Array.isArray(tabs) && tabs.length > 0) {
          const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)

          for (const row of tabs) {
            const bar = row.bars
            if (!bar?.id) continue

            if (!venueMap.has(bar.id)) {
              venueMap.set(bar.id, {
                id: bar.id,
                slug: bar.slug,
                name: bar.name,
                category: bar.category,
                logo_url: bar.logo_url ?? null,
                tabCount: 0,
                weeklyVisits: 0,
                isSaved: savedBarIds.has(bar.id),
              })
            }

            const venue = venueMap.get(bar.id)!
            venue.tabCount += 1

            const openedAt = new Date(row.opened_at)
            if (openedAt >= sevenDaysAgo) {
              venue.weeklyVisits += 1
            }
          }
        }
      }

      // Recent venues: the 3 most recently seen bars
      const recentVenuesList = Array.from(venueMap.values()).slice(0, 3)

      // Enrich saved places with their visit counts from the same tab set
      for (const saved of savedVenuesList) {
        const counts = venueMap.get(saved.id)
        if (counts) {
          saved.tabCount = counts.tabCount
          saved.weeklyVisits = counts.weeklyVisits
        }
      }

      // Overdue tab reminder
      if (overdueRes.ok) {
        const { tab } = await overdueRes.json()
        if (tab) setOverdueTab(tab)
      }

      setRecentVenues(recentVenuesList)
      setSavedVenues(savedVenuesList)
      setVenuesLoaded(true)
    } catch (err) {
      console.error('[StepHome] Unexpected error loading venues:', err)
      setVenuesLoaded(true)
    }
  }

  // Toggle save/favorite for a venue
  const toggleSaveVenue = async (e: React.MouseEvent, venue: RecentVenue) => {
    e.stopPropagation() // don't trigger venue selection
    if (!user?.id) return

    setSavingVenueId(venue.id)
    const baseUrl = typeof window !== 'undefined' ? window.location.origin : ''
    const customerId = await resolveCustomerId(user.id)
    if (!customerId) {
      setSavingVenueId(null)
      return
    }

    try {
      if (venue.isSaved) {
        await fetch(`${baseUrl}/api/customer/saved-bars?customerId=${customerId}&barId=${venue.id}`, { method: 'DELETE' })
        // Update state
        setRecentVenues(prev => prev.map(v => v.id === venue.id ? { ...v, isSaved: false } : v))
        setSavedVenues(prev => prev.filter(v => v.id !== venue.id))
      } else {
        await fetch(`${baseUrl}/api/customer/saved-bars`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ customerId, barId: venue.id }),
        })
        setRecentVenues(prev => prev.map(v => v.id === venue.id ? { ...v, isSaved: true } : v))
        if (!savedVenues.find(v => v.id === venue.id)) {
          setSavedVenues(prev => [...prev, { ...venue, isSaved: true }])
        }
      }
    } catch { /* silent */ }
    setSavingVenueId(null)
  }

  const initials = deriveInitials(user)

  return (
    <div
      className="animate-fade-in"
      style={{
        minHeight: '100vh',
        background: 'var(--ink)',
        color: 'var(--cream)',
        display: 'flex',
        flexDirection: 'column',
        padding: '2rem 1.25rem 2.5rem',
      }}
    >
      {/* ── Header: Avatar + Overall Tier ─────────────────────────────── */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.875rem', marginBottom: '1.75rem' }}>
        {/* Avatar — Requirement 7.1 */}
        <div
          style={{
            width: 48,
            height: 48,
            borderRadius: '50%',
            background: 'var(--amber)',
            color: 'var(--ink)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontFamily: "'Montserrat', Georgia, serif",
            fontSize: '1.375rem',
            fontWeight: 700,
            flexShrink: 0,
          }}
          aria-label="User avatar"
        >
          {initials}
        </div>

        <div>
          <p
            style={{
              fontFamily: "'Montserrat', Georgia, serif",
              fontSize: '1.25rem',
              fontWeight: 600,
              color: 'var(--cream)',
              lineHeight: 1.2,
            }}
          >
            {user?.user_metadata?.first_name
              ? (venuesLoaded && (recentVenues.length > 0 || savedVenues.length > 0)
                  ? `Welcome back, ${user.user_metadata.first_name}`
                  : `Hey, ${user.user_metadata.first_name}`)
              : (venuesLoaded && (recentVenues.length > 0 || savedVenues.length > 0)
                  ? 'Welcome back'
                  : 'Hey there')}
          </p>
        </div>
      </div>

      {/* ── Motivational message — Requirement 7.5 ────────────────────── */}
      {!loyaltyHidden && (
        <p
          style={{
            fontFamily: "'Montserrat', sans-serif",
            fontStyle: 'italic',
            fontSize: '0.875rem',
            color: 'var(--muted)',
            marginBottom: '1.75rem',
            lineHeight: 1.5,
          }}
        >
          Visit and spend more to pay less and get freebies.
        </p>
      )}

      {/* ── Overdue tab reminder — Requirement 2.2 ───────────────────── */}
      {venuesLoaded && overdueTab && (
        <button
          onClick={() => onOverdueTab(overdueTab)}
          style={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            background: 'rgba(178, 34, 34, 0.12)',
            border: '1px solid rgba(220, 38, 38, 0.5)',
            borderRadius: '0.5rem',
            padding: '0.875rem 1rem',
            marginBottom: '1.75rem',
            cursor: 'pointer',
            textAlign: 'left',
          }}
          aria-label="View overdue tab"
        >
          <AlertCircle size={20} color="#f87171" style={{ flexShrink: 0 }} />
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.125rem' }}>
            <span style={{ fontFamily: "'Montserrat', sans-serif", fontWeight: 700, fontSize: '0.9375rem', color: '#fca5a5' }}>
              Overdue tab
            </span>
            <span style={{ fontFamily: "'Montserrat', sans-serif", fontSize: '0.75rem', color: 'var(--muted)' }}>
              {overdueTab?.bars?.name || 'Your venue'} · {formatCurrency(overdueTab?.balance ?? 0)} due
            </span>
          </div>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" color="#a0a0a0"><path d="m9 18 6-6-6-6"/></svg>
        </button>
      )}

      {/* ── Recent Venues — Requirement 7.3, 7.4 ─────────────────────── */}
      {venuesLoaded && recentVenues.length > 0 && (
        <div style={{ marginBottom: '1.75rem' }}>
          <p className="section-label" style={{ marginBottom: '0.75rem' }}>
            Recent venues
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
            {recentVenues.map((venue) => (
              <div key={venue.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <button
                  onClick={() =>
                    onVenueSelected({
                      id: venue.id,
                      slug: venue.slug,
                      name: venue.name,
                      category: venue.category,
                      logo_url: venue.logo_url ?? null,
                    })
                  }
                  style={{
                    flex: 1,
                    background: 'var(--ink)',
                    border: '1px solid var(--amber-border)',
                    borderRadius: '0.5rem',
                    padding: '0.875rem 1rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    cursor: 'pointer',
                    textAlign: 'left',
                    transition: 'border-color 0.15s',
                  }}
                  onMouseEnter={(e) =>
                    ((e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--amber)')
                  }
                  onMouseLeave={(e) =>
                    ((e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--amber-border)')
                  }
                  aria-label={`Connect to ${venue.name}`}
                >
                  {/* Left: venue logo, name + saved indicator */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
                    {venue.logo_url ? (
                      <img
                        src={venue.logo_url}
                        alt=""
                        style={{ width: 36, height: 36, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }}
                      />
                    ) : null}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', minWidth: 0 }}>
                    <span
                      style={{
                        fontFamily: "'Montserrat', sans-serif",
                        fontWeight: 700,
                        fontSize: '0.9375rem',
                        color: 'var(--cream)',
                      }}
                    >
                      {venue.name}
                    </span>
                    <span style={{ fontFamily: "'Montserrat', sans-serif", fontSize: '0.75rem', color: 'var(--muted)' }}>
                      {venue.isSaved && 'Saved'}
                    </span>
                    </div>
                  </div>

                  {/* Right: save toggle only (no visit dots here) */}
                  <button
                    onClick={(e) => toggleSaveVenue(e, venue)}
                    disabled={savingVenueId === venue.id}
                    style={{
                      flexShrink: 0,
                      padding: '0.25rem',
                      background: 'transparent',
                      border: 'none',
                      cursor: 'pointer',
                      borderRadius: '50%',
                    }}
                    title={venue.isSaved ? 'Remove from saved' : 'Save this place'}
                  >
                    <Bookmark
                      size={16}
                      fill={venue.isSaved ? '#FFD700' : 'transparent'}
                      stroke={venue.isSaved ? '#FFD700' : '#a0a0a0'}
                      strokeWidth={2}
                    />
                  </button>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Saved Places — Requirement 7.3, 7.4 ─────────────────────── */}
      {venuesLoaded && savedVenues.length > 0 && (
        <div style={{ marginBottom: '1.75rem' }}>
          <p className="section-label" style={{ marginBottom: '0.75rem' }}>
            Saved places
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
            {savedVenues.map((venue) => (
              <div key={venue.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <button
                  onClick={() =>
                    onVenueSelected({
                      id: venue.id,
                      slug: venue.slug,
                      name: venue.name,
                      category: venue.category,
                      logo_url: venue.logo_url ?? null,
                    })
                  }
                  style={{
                    flex: 1,
                    background: 'var(--ink)',
                    border: '1px solid var(--amber-border)',
                    borderRadius: '0.5rem',
                    padding: '0.875rem 1rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    cursor: 'pointer',
                    textAlign: 'left',
                    transition: 'border-color 0.15s',
                  }}
                  onMouseEnter={(e) =>
                    ((e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--amber)')
                  }
                  onMouseLeave={(e) =>
                    ((e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--amber-border)')
                  }
                  aria-label={`Connect to ${venue.name}`}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
                    {venue.logo_url ? (
                      <img
                        src={venue.logo_url}
                        alt=""
                        style={{ width: 36, height: 36, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }}
                      />
                    ) : null}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', minWidth: 0 }}>
                    <span
                      style={{
                        fontFamily: "'Montserrat', sans-serif",
                        fontWeight: 700,
                        fontSize: '0.9375rem',
                        color: 'var(--cream)',
                      }}
                    >
                      {venue.name}
                    </span>
                    <span style={{ fontFamily: "'Montserrat', sans-serif", fontSize: '0.75rem', color: 'var(--muted)' }}>
                      {venue.tabCount > 0
                        ? `${venue.tabCount} visit${venue.tabCount !== 1 ? 's' : ''}`
                        : venue.category}
                    </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {!loyaltyHidden && <VisitFrequencyDots visits={venue.weeklyVisits} max={7} />}
                  </div>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Spacer pushes CTA to bottom when venues list is short */}
      <div style={{ flex: 1 }} />

      {/* ── CTA: Scan QR or enter code — column layout ────────────────── */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>

        {/* Scan QR button */}
        <button
          onClick={onScan}
          style={{
            background: 'var(--amber)',
            color: 'var(--ink)',
            fontFamily: "'Montserrat', sans-serif",
            fontWeight: 700,
            fontSize: '1rem',
            border: 'none',
            borderRadius: '0.5rem',
            padding: '1rem',
            width: '100%',
            cursor: 'pointer',
            letterSpacing: '0.01em',
          }}
        >
          Scan QR code
        </button>
        <p style={{ fontFamily: "'Montserrat', sans-serif", fontSize: '0.75rem', color: 'var(--muted)', textAlign: 'center', marginTop: '-0.25rem' }}>
          Point camera at the table code
        </p>

        {/* Divider */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
          <span style={{
            fontFamily: "'Montserrat', sans-serif",
            fontSize: '0.75rem',
            color: 'var(--muted)',
            letterSpacing: '0.05em',
            textTransform: 'uppercase',
          }}>
            or enter code
          </span>
          <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
        </div>

        {/* Slug input row */}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const slug = codeInput.trim().toLowerCase()
            if (!slug) return
            setCodeInput('')
            onCodeSubmit(slug)
          }}
          style={{ display: 'flex', gap: '0.5rem' }}
        >
          <input
            type="text"
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value)}
            placeholder="e.g. sunset-lounge"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            style={{
              flex: 1,
              padding: '0.875rem 1rem',
              background: 'var(--ink2)',
              border: '1.5px solid var(--amber-border)',
              borderRadius: '0.5rem',
              color: 'var(--cream)',
              fontFamily: "'Montserrat', sans-serif",
              fontSize: '0.9375rem',
              outline: 'none',
              caretColor: 'var(--amber)',
            }}
            onFocus={(e) => { e.currentTarget.style.borderColor = 'var(--amber)' }}
            onBlur={(e) => { e.currentTarget.style.borderColor = 'var(--amber-border)' }}
          />
          <button
            type="submit"
            disabled={!codeInput.trim()}
            style={{
              padding: '0.875rem 1.25rem',
              background: codeInput.trim() ? 'var(--amber)' : 'var(--ink3)',
              color: codeInput.trim() ? 'var(--ink)' : 'var(--muted)',
              border: 'none',
              borderRadius: '0.5rem',
              fontFamily: "'Montserrat', sans-serif",
              fontWeight: 700,
              fontSize: '0.9375rem',
              cursor: codeInput.trim() ? 'pointer' : 'not-allowed',
              transition: 'background 0.15s, color 0.15s',
              flexShrink: 0,
            }}
          >
            Go
          </button>
        </form>
        <p style={{ fontFamily: "'Montserrat', sans-serif", fontSize: '0.75rem', color: 'var(--muted)', textAlign: 'center', marginTop: '-0.25rem' }}>
          Short code on your table card
        </p>

      </div>
    </div>
  )
}