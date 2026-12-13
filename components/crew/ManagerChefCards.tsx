'use client'

// KeyStaffCards — the venue's key staff (name + title + photo) shown on the
// "Connecting to <venue>" confirm step before the tab opens. Managed in
// tabeza-staff Settings → Users ("Shown to guests" switch), plan-limited by
// venue_plans.max_guest_staff (Core = 1, Growth = 3, PAYG = 3, Max = 99) — a
// guest-visible limit of its own, separate from the plan's staff seats.
//
// Renders whatever the venue has configured (dynamic count), with an
// initial-letter avatar as the fallback when no photo is uploaded.

import { useEffect, useState } from 'react'

interface KeyStaff {
  id: string
  name: string
  title: string
  photo_url: string | null
  sort_order: number
}

interface KeyStaffCardsProps {
  barId: string | null | undefined
}

export default function ManagerChefCards({ barId }: KeyStaffCardsProps) {
  const [staff, setStaff] = useState<KeyStaff[]>([])

  useEffect(() => {
    if (!barId) {
      setStaff([])
      return
    }
    let cancelled = false
    fetch(`/api/venue/team/${encodeURIComponent(barId)}`)
      .then((res) => (res.ok ? res.json() : { keyStaff: [] }))
      .then((data) => {
        if (cancelled) return
        setStaff((data.keyStaff ?? []) as KeyStaff[])
      })
      .catch(() => {
        if (!cancelled) setStaff([])
      })
    return () => {
      cancelled = true
    }
  }, [barId])

  if (staff.length === 0) return null

  return (
    <div style={{ marginBottom: '0.75rem' }}>
      <p
        style={{
          fontFamily: "'Montserrat', sans-serif",
          fontSize: '0.6875rem',
          fontWeight: 700,
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          color: 'var(--muted)',
          marginBottom: '0.4rem',
        }}
      >
        The people looking after you
      </p>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.625rem',
        }}
      >
      {staff.map((s) => {
        const initial = (s.name || '?').trim().charAt(0).toUpperCase()
        return (
          <div
            key={s.id}
            style={{
              flex: '1 1 92px',
              minWidth: 84,
              maxWidth: 140,
              border: '1px solid var(--border)',
              background: 'var(--amber-pale)',
              borderRadius: '0.5rem',
              padding: '0.75rem 0.5rem',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.45rem',
            }}
          >
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: '50%',
                flexShrink: 0,
                overflow: 'hidden',
                background: 'var(--fill-2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--accent-text)',
                fontSize: '1.1rem',
                fontWeight: 700,
              }}
            >
              {s.photo_url ? (
                <img
                  src={s.photo_url}
                  alt={s.name}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : (
                <span aria-hidden="true">{initial}</span>
              )}
            </div>

            <div style={{ width: '100%', minWidth: 0, textAlign: 'center' }}>
              <p
                style={{
                  fontFamily: "'Montserrat', sans-serif",
                  fontSize: '0.8125rem',
                  fontWeight: 700,
                  color: 'var(--cream)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  marginBottom: '0.1rem',
                }}
              >
                {s.name}
              </p>
              {s.title ? (
                <p
                  style={{
                    fontFamily: "'Montserrat', sans-serif",
                    fontSize: '0.625rem',
                    fontWeight: 600,
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                    color: 'var(--accent-text)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {s.title}
                </p>
              ) : null}
            </div>
          </div>
        )
      })}
      </div>
    </div>
  )
}
