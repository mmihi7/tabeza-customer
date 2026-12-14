'use client'

import { useEffect, useState, useCallback } from 'react'
import { X, User, Star, Users, Heart } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import CrewTipButton from './CrewTipButton'
import VenueReviewModal from '@/components/venue/VenueReviewModal'
import type { CrewMember } from './CrewAvatar'

export interface VenueKeyStaff {
  id: string
  name: string
  title: string
  photo_url: string | null
  sort_order: number
}

export interface VenueTeamMember {
  id: string
  role: string
  employment_type?: string
  display_name: string
  bio?: string | null
  face_photo_url?: string | null
  face_thumbnail_url?: string | null
  total_likes?: number
  total_shifts_completed?: number
  performance_score?: number | null
}

interface VenueCrewModalProps {
  isOpen: boolean
  onClose: () => void
  /** Current venue. Used to fetch the venue's key staff. */
  barId?: string | null
  /** Venue display name for the sheet header. */
  venueName?: string
  /** Active tab, used to attach a customer review to this visit. */
  tabId?: string | null
  /** The crew member currently assigned to this customer's tab. */
  assignedCrew?: CrewMember | null
  /** Tip a key staff member or the assigned waiter — provided by the menu page. */
  onTip?: (
    crew: { id: string; display_name: string; kind: 'crew' | 'key_staff' },
    amount: number,
  ) => Promise<void>
}

interface TipTarget {
  key: string
  id: string
  kind: 'crew' | 'key_staff'
  display_name: string
  role_label: string
  photo_url: string | null
  accent: string
}

export default function VenueCrewModal({
  isOpen,
  onClose,
  barId,
  venueName,
  tabId,
  assignedCrew,
  onTip,
}: VenueCrewModalProps) {
  const [isVisible, setIsVisible] = useState(false)
  const [keyStaff, setKeyStaff] = useState<VenueKeyStaff[]>([])
  const [loading, setLoading] = useState(false)
  const [selectedKey, setSelectedKey] = useState<string | null>(null)

  // Customer reviews of the venue (About sheet).
  const [reviews, setReviews] = useState<Array<{ id: string; rating: number; comment: string; name: string; created_at: string }>>([])
  const [reviewSummary, setReviewSummary] = useState({ average: 0, count: 0, likes: 0, reviews: 0 })
  const [reviewsLoading, setReviewsLoading] = useState(false)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [myRating, setMyRating] = useState(0)
  const [quickBusy, setQuickBusy] = useState(false)
  const [quickMessage, setQuickMessage] = useState('')

  useEffect(() => {
    if (isOpen) {
      const raf = requestAnimationFrame(() => setIsVisible(true))
      document.body.style.overflow = 'hidden'
      return () => {
        cancelAnimationFrame(raf)
        document.body.style.overflow = 'unset'
      }
    }
    setIsVisible(false)
  }, [isOpen])

  const loadTeam = useCallback(async () => {
    if (!barId) {
      setKeyStaff([])
      return
    }
    setLoading(true)
    try {
      // Guests only see the venue's key staff. The waiter assigned to this
      // tab comes from the tab itself (assignedCrew), never the whole roster.
      const res = await fetch(`/api/venue/team/${encodeURIComponent(barId)}`)
      const data = await res.json().catch(() => ({ keyStaff: [] }))
      setKeyStaff((data.keyStaff ?? []) as VenueKeyStaff[])
    } catch {
      setKeyStaff([])
    } finally {
      setLoading(false)
    }
  }, [barId])

  useEffect(() => {
    if (isOpen) loadTeam()
  }, [isOpen, loadTeam])

  const loadReviews = useCallback(async () => {
    if (!barId) {
      setReviews([])
      setReviewSummary({ average: 0, count: 0, likes: 0, reviews: 0 })
      return
    }
    setReviewsLoading(true)
    try {
      const res = await fetch(`/api/venue/reviews/${encodeURIComponent(barId)}`)
      const data = await res.json().catch(() => ({}))
      setReviews(Array.isArray(data?.reviews) ? data.reviews : [])
      const summaryCount = Number(data?.summary?.count) || 0
      setReviewSummary({
        average: Number(data?.summary?.average) || 0,
        count: summaryCount,
        likes: Number(data?.summary?.likes) || summaryCount,
        reviews: Number(data?.summary?.reviews) || 0,
      })
    } catch {
      setReviews([])
      setReviewSummary({ average: 0, count: 0, likes: 0, reviews: 0 })
    } finally {
      setReviewsLoading(false)
    }

    // Signed-in customer's own rating (drives the Like / stars quick-rate UI).
    try {
      const { data: sessionData } = await supabase.auth.getSession()
      const token = sessionData.session?.access_token
      if (!token) {
        setMyRating(0)
        return
      }
      const mineRes = await fetch(`/api/venue/reviews/mine?barId=${encodeURIComponent(barId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (mineRes.ok) {
        const mine = await mineRes.json().catch(() => null)
        setMyRating(Number(mine?.review?.rating) || 0)
      }
    } catch {
      /* quick-rate state is best-effort */
    }
  }, [barId])

  // One-tap Like (5 stars) or star rating — no comment required.
  const quickRate = useCallback(async (value: number) => {
    if (!barId) return
    setQuickBusy(true)
    setQuickMessage('')
    try {
      const { data: sessionData } = await supabase.auth.getSession()
      const token = sessionData.session?.access_token
      if (!token) {
        setQuickMessage('Please sign in to rate this venue.')
        return
      }
      const res = await fetch('/api/venue/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ bar_id: barId, tab_id: tabId || undefined, rating: value }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data?.error || 'Could not save rating')
      setMyRating(value)
      setQuickMessage(value >= 4 ? 'Liked — thanks for your rating!' : 'Thanks for your rating!')
      await loadReviews()
    } catch (err: any) {
      setQuickMessage(err?.message || 'Could not save rating')
    } finally {
      setQuickBusy(false)
    }
  }, [barId, tabId, loadReviews])

  useEffect(() => {
    if (isOpen) loadReviews()
  }, [isOpen, loadReviews])

  useEffect(() => {
    if (!isOpen) {
      setSelectedKey(null)
      setReviewOpen(false)
      setQuickMessage('')
    }
  }, [isOpen])

  if (!isOpen) return null

  // Key staff first, then the waiter assigned to this customer's tab (if any).
  const targets: TipTarget[] = [
    ...keyStaff.map((s) => ({
      key: `key-${s.id}`,
      id: s.id,
      kind: 'key_staff' as const,
      display_name: s.name,
      role_label: s.title,
      photo_url: s.photo_url,
      accent: '#FFB300',
    })),
    ...(assignedCrew
      ? [{
          key: `crew-${assignedCrew.id}`,
          id: assignedCrew.id,
          kind: 'crew' as const,
          display_name: assignedCrew.display_name,
          role_label: 'Your waiter',
          photo_url: assignedCrew.face_thumbnail_url || assignedCrew.face_photo_url || null,
          accent: '#22c55e',
        }]
      : []),
  ]

  const selected = selectedKey ? targets.find((t) => t.key === selectedKey) ?? null : null
  const hasAnyone = targets.length > 0

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 80,
        display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
      }}
    >
      {/* Backdrop */}
      <div
        className={`absolute inset-0 bg-black/60 transition-opacity duration-300 ${isVisible ? 'opacity-100' : 'opacity-0'}`}
        onClick={onClose}
      />

      {/* Panel */}
      <div
        className={`relative w-full max-w-lg bg-white rounded-t-3xl shadow-2xl transform transition-transform duration-300 ease-out ${isVisible ? 'translate-y-0' : 'translate-y-full'}`}
        style={{ maxHeight: '85dvh', overflowY: 'auto', background: 'var(--ink, #0c0c16)' }}
      >
        {/* Handle */}
        <div className="flex justify-center pt-3 pb-1">
          <div className="w-12 h-1 rounded-full" style={{ background: 'rgba(0,0,0,0.2)' }} />
        </div>

        {/* Close */}
        <button
          onClick={onClose}
          aria-label="Close"
          style={{
            position: 'absolute', top: '0.9rem', right: '1rem', zIndex: 2,
            width: 30, height: 30, borderRadius: '50%',
            background: 'rgba(0,0,0,0.08)', border: 'none',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            cursor: 'pointer', color: 'var(--cream, #fff)',
          }}
        >
          <X size={18} />
        </button>

        <div style={{ padding: '0.25rem 1.25rem 1.75rem' }}>
          {/* Title — venue name only */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
            <Users size={18} style={{ color: 'var(--amber, #f59e0b)' }} />
            <h3 style={{ fontSize: '1.125rem', fontWeight: 700, color: 'var(--cream, #fff)', margin: 0 }}>
              {venueName || 'this venue'}
            </h3>
          </div>

          {loading && !hasAnyone ? (
            <p style={{ textAlign: 'center', color: 'rgba(0,0,0,0.5)', padding: '2rem 0', fontSize: '0.85rem' }}>
              Loading…
            </p>
          ) : !hasAnyone ? (
            <div style={{ textAlign: 'center', padding: '1.5rem 0.5rem' }}>
              <div style={{
                width: 64, height: 64, borderRadius: '50%', margin: '0 auto 0.875rem',
                background: 'rgba(0,0,0,0.06)', display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <Users size={28} style={{ color: 'rgba(0,0,0,0.35)' }} />
              </div>
              <p style={{ fontSize: '0.85rem', color: 'rgba(0,0,0,0.5)', lineHeight: 1.5 }}>
                No key staff to show yet.
              </p>
            </div>
          ) : (
            <>
              <p style={{ fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'rgba(0,0,0,0.45)', margin: '0 0 0.75rem' }}>
                Key staff
              </p>

              {/* Bubbles — same style for everyone: round avatar, centred
                  name below, role below. Tap a person to tip them. */}
              <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'flex-start', padding: '0.25rem 0 0.5rem' }}>
                {targets.map((t) => {
                  const isSel = selected?.key === t.key
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setSelectedKey(isSel ? null : t.key)}
                      style={{
                        display: 'flex', flexDirection: 'column', alignItems: 'center',
                        width: 84, background: 'none', border: 'none', cursor: 'pointer', padding: 0,
                        textAlign: 'center', flexShrink: 0,
                      }}
                    >
                      <div style={{
                        width: 68, height: 68, borderRadius: '50%', overflow: 'hidden',
                        background: 'radial-gradient(circle at 35% 30%, rgba(0,0,0,0.12), rgba(0,0,0,0.04))',
                        border: `3px solid ${isSel ? t.accent : 'rgba(0,0,0,0.18)'}`,
                        boxShadow: isSel ? `0 4px 16px ${t.accent}55` : '0 2px 8px rgba(0,0,0,0.3)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }}>
                        {t.photo_url ? (
                          <img src={t.photo_url} alt={t.display_name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          <User size={26} style={{ color: 'rgba(0,0,0,0.4)' }} />
                        )}
                      </div>
                      <span style={{
                        marginTop: '0.4rem', fontSize: '0.72rem', fontWeight: 600, color: '#000000',
                        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%',
                      }}>
                        {t.display_name}
                      </span>
                      {t.role_label && (
                        <span style={{
                          fontSize: '0.6rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.03em',
                          color: t.accent, marginTop: '0.1rem',
                          whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%',
                        }}>
                          {t.role_label}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>

              {/* Tip panel for the tapped person */}
              {selected && (
                <div style={{
                  marginTop: '0.75rem',
                  background: 'rgba(0,0,0,0.04)',
                  border: '1px solid rgba(0,0,0,0.10)',
                  borderRadius: '1rem',
                  padding: '1rem',
                }}>
                  <div style={{ marginBottom: '0.75rem' }}>
                    <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#000000' }}>{selected.display_name}</div>
                    {selected.role_label && (
                      <div style={{ fontSize: '0.72rem', color: 'rgba(0,0,0,0.55)', textTransform: 'capitalize' }}>
                        {selected.role_label}
                      </div>
                    )}
                  </div>
                  {onTip ? (
                    <CrewTipButton
                      crewName={selected.display_name}
                      onTip={(amount) => onTip({ id: selected.id, display_name: selected.display_name, kind: selected.kind }, amount)}
                    />
                  ) : (
                    <p style={{ fontSize: '0.75rem', color: 'rgba(0,0,0,0.5)', margin: 0 }}>
                      Tipping is available once your tab is open.
                    </p>
                  )}
                </div>
              )}
            </>
          )}

          {/* Customer reviews of the venue */}
          <div style={{ marginTop: '1.5rem', borderTop: '1px solid rgba(0,0,0,0.10)', paddingTop: '1.1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
              <div style={{ minWidth: 0 }}>
                <p style={{ fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'rgba(0,0,0,0.45)', margin: 0 }}>
                  What customers say
                </p>
                {reviewSummary.count > 0 ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.3rem' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '0.1rem' }}>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star
                          key={n}
                          size={13}
                          style={{
                            color: n <= Math.round(reviewSummary.average) ? '#FFB300' : 'rgba(0,0,0,0.18)',
                            fill: n <= Math.round(reviewSummary.average) ? '#FFB300' : 'transparent',
                          }}
                        />
                      ))}
                    </span>
                    <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#000000' }}>
                      {reviewSummary.average.toFixed(1)}
                    </span>
                    <span style={{ fontSize: '0.72rem', color: 'rgba(0,0,0,0.5)' }}>
                      {reviewSummary.likes} like{reviewSummary.likes === 1 ? '' : 's'} · {reviewSummary.reviews} review{reviewSummary.reviews === 1 ? '' : 's'}
                    </span>
                  </div>
                ) : (
                  <p style={{ fontSize: '0.78rem', color: 'rgba(0,0,0,0.5)', margin: '0.3rem 0 0' }}>
                    No reviews yet — be the first.
                  </p>
                )}
              </div>
              <button
                onClick={() => setReviewOpen(true)}
                style={{
                  flexShrink: 0, padding: '0.45rem 0.8rem', borderRadius: '0.6rem',
                  background: 'var(--amber, #f59e0b)', border: 'none',
                  color: '#000000', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer',
                }}
              >
                Write a review
              </button>
            </div>

            {/* One-tap Like / star rating — no comment needed */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', marginTop: '0.85rem' }}>
              <button
                type="button"
                onClick={() => quickRate(5)}
                disabled={quickBusy}
                aria-label={myRating >= 4 ? 'Liked' : 'Like this venue'}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: '0.3rem',
                  padding: '0.4rem 0.75rem', borderRadius: '999px',
                  border: '1px solid rgba(0,0,0,0.12)',
                  background: myRating >= 4 ? 'rgba(239,68,68,0.12)' : 'rgba(0,0,0,0.04)',
                  color: myRating >= 4 ? '#dc2626' : '#000000',
                  fontSize: '0.75rem', fontWeight: 700, cursor: quickBusy ? 'default' : 'pointer',
                  opacity: quickBusy ? 0.6 : 1,
                }}
              >
                <Heart size={14} style={{ color: myRating >= 4 ? '#dc2626' : '#000000', fill: myRating >= 4 ? '#dc2626' : 'transparent' }} />
                {myRating >= 4 ? 'Liked' : 'Like'}
              </button>
              <span style={{ fontSize: '0.7rem', color: 'rgba(0,0,0,0.45)' }}>or rate</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.05rem' }}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => quickRate(n)}
                    disabled={quickBusy}
                    aria-label={`${n} star${n === 1 ? '' : 's'}`}
                    style={{ background: 'none', border: 'none', padding: '0.1rem', cursor: quickBusy ? 'default' : 'pointer' }}
                  >
                    <Star
                      size={20}
                      style={{
                        color: n <= myRating ? '#FFB300' : 'rgba(0,0,0,0.22)',
                        fill: n <= myRating ? '#FFB300' : 'transparent',
                      }}
                    />
                  </button>
                ))}
              </span>
            </div>
            {quickMessage && (
              <p style={{ fontSize: '0.72rem', color: 'rgba(0,0,0,0.6)', margin: '0.35rem 0 0' }}>{quickMessage}</p>
            )}

            {reviewsLoading && reviews.length === 0 && (
              <p style={{ fontSize: '0.78rem', color: 'rgba(0,0,0,0.5)', marginTop: '0.75rem' }}>Loading reviews…</p>
            )}

            {reviews.length > 0 && (
              <div style={{ display: 'grid', gap: '0.6rem', marginTop: '0.85rem' }}>
                {reviews.map((r) => (
                  <div key={r.id} style={{
                    background: 'rgba(0,0,0,0.04)', border: '1px solid rgba(0,0,0,0.08)',
                    borderRadius: '0.75rem', padding: '0.7rem 0.8rem',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                      <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#000000' }}>{r.name}</span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.1rem' }}>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Star
                            key={n}
                            size={11}
                            style={{
                              color: n <= r.rating ? '#FFB300' : 'rgba(0,0,0,0.18)',
                              fill: n <= r.rating ? '#FFB300' : 'transparent',
                            }}
                          />
                        ))}
                      </span>
                    </div>
                    {r.comment && (
                      <p style={{ margin: '0.35rem 0 0', fontSize: '0.78rem', lineHeight: 1.45, color: 'rgba(0,0,0,0.65)' }}>
                        {r.comment}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {barId && (
        <VenueReviewModal
          isOpen={reviewOpen}
          onClose={() => setReviewOpen(false)}
          barId={barId}
          tabId={tabId}
          venueName={venueName || 'this venue'}
          onSubmitted={loadReviews}
        />
      )}
    </div>
  )
}
