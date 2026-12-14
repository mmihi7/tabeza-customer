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
          marginBottom: '0.6rem',
        }}
      >
        The people looking after you
      </p>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '1rem',
          alignItems: 'flex-start',
        }}
      >
        {staff.map((s) => {
          const initial = (s.name || '?').trim().charAt(0).toUpperCase()
          return (
            <div
              key={s.id}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                width: 84,
                textAlign: 'center',
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  width: 68,
                  height: 68,
                  borderRadius: '50%',
                  flexShrink: 0,
                  overflow: 'hidden',
                  background: 'radial-gradient(circle at 35% 30%, rgba(0,0,0,0.12), rgba(0,0,0,0.04))',
                  border: '3px solid rgba(0,0,0,0.18)',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.18)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--accent-text)',
                  fontSize: '1.25rem',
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
              <p
                style={{
                  fontFamily: "'Montserrat', sans-serif",
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  color: 'var(--cream)',
                  marginTop: '0.4rem',
                  maxWidth: '100%',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {s.name}
              </p>
              {s.title ? (
                <p
                  style={{
                    fontFamily: "'Montserrat', sans-serif",
                    fontSize: '0.6rem',
                    fontWeight: 700,
                    letterSpacing: '0.03em',
                    textTransform: 'uppercase',
                    color: 'var(--accent-text)',
                    marginTop: '0.1rem',
                    maxWidth: '100%',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {s.title}
                </p>
              ) : null}
            </div>
          )
        })}
      </div>
    </div>
  )
}
