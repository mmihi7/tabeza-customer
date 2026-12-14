'use client'

import { useEffect, useState } from 'react'
import { Star, X } from 'lucide-react'
import { supabase } from '@/lib/supabase'

interface VenueReviewModalProps {
  isOpen: boolean
  onClose: () => void
  barId: string
  /** Optional visit context. The API falls back to the customer's latest tab. */
  tabId?: string | null
  venueName: string
  /** Called after a successful save so the parent can refresh a list. */
  onSubmitted?: () => void
}

// Shared "rate this venue" sheet. Used everywhere a customer meets a venue:
// the About panel, the payment receipt, and saved places. One review per
// customer per venue — re-opening the sheet and submitting updates it.
export default function VenueReviewModal({
  isOpen,
  onClose,
  barId,
  tabId,
  venueName,
  onSubmitted,
}: VenueReviewModalProps) {
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [anonymous, setAnonymous] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [message, setMessage] = useState('')
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (isOpen) {
      setRating(0)
      setComment('')
      setAnonymous(false)
      setMessage('')
      setSaved(false)
      setSubmitting(false)
    }
  }, [isOpen])

  if (!isOpen) return null

  const submit = async () => {
    if (rating < 1) {
      setMessage('Pick a star rating first.')
      return
    }
    setSubmitting(true)
    setMessage('')
    try {
      const { data: sessionData } = await supabase.auth.getSession()
      const accessToken = sessionData.session?.access_token
      if (!accessToken) {
        setMessage('Please sign in to rate this venue.')
        setSubmitting(false)
        return
      }
      const res = await fetch('/api/venue/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({
          bar_id: barId,
          tab_id: tabId || undefined,
          rating,
          comment,
          anonymous,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data?.error || 'Could not save your review')
      setSaved(true)
      setMessage('Thanks — your review is live.')
      onSubmitted?.()
      setTimeout(() => onClose(), 900)
    } catch (err: any) {
      setMessage(err?.message || 'Could not save your review')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[10000] flex items-end justify-center sm:items-center"
      style={{ backgroundColor: 'rgba(0,0,0,0.6)' }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl sm:rounded-2xl"
        style={{ backgroundColor: 'var(--ink, #fff)', border: '1px solid rgba(0,0,0,0.12)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '1rem 1.25rem 0.5rem' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: 'var(--cream, #000)' }}>
              Rate {venueName}
            </h3>
            <p style={{ margin: '0.2rem 0 0', fontSize: '0.75rem', color: 'var(--muted)' }}>
              Tap a star to rate — a comment is optional.
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            style={{
              border: 'none', background: 'rgba(0,0,0,0.06)', borderRadius: '50%',
              width: 32, height: 32, display: 'flex', alignItems: 'center',
              justifyContent: 'center', cursor: 'pointer', color: 'var(--muted)',
            }}
          >
            <X size={17} />
          </button>
        </div>

        <div style={{ padding: '0.75rem 1.25rem 1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', justifyContent: 'center' }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                onClick={() => setRating(n)}
                aria-label={`${n} star${n === 1 ? '' : 's'}`}
                style={{ background: 'none', border: 'none', padding: '0.15rem', cursor: 'pointer' }}
              >
                <Star
                  size={34}
                  style={{
                    color: n <= rating ? '#FFB300' : 'rgba(0,0,0,0.2)',
                    fill: n <= rating ? '#FFB300' : 'transparent',
                  }}
                />
              </button>
            ))}
          </div>

          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            maxLength={1000}
            rows={4}
            placeholder="Add a comment (optional) — service, drinks, atmosphere…"
            style={{
              width: '100%', marginTop: '0.9rem', resize: 'vertical',
              borderRadius: '0.75rem', border: '1px solid rgba(0,0,0,0.16)',
              padding: '0.7rem', fontSize: '0.85rem', color: 'var(--cream, #000)',
              background: 'var(--ink2, #f7f7f7)', outline: 'none', boxSizing: 'border-box',
            }}
          />

          <label style={{
            display: 'flex', alignItems: 'center', gap: '0.5rem',
            marginTop: '0.7rem', fontSize: '0.8rem', color: 'var(--muted)',
            cursor: 'pointer', userSelect: 'none',
          }}>
            <input
              type="checkbox"
              checked={anonymous}
              onChange={(e) => setAnonymous(e.target.checked)}
              style={{ width: 16, height: 16, accentColor: 'var(--amber)' }}
            />
            Post anonymously — your name will not be shown
          </label>

          {message && (
            <p style={{
              margin: '0.6rem 0 0', fontSize: '0.78rem',
              color: saved ? '#16a34a' : '#b91c1c',
            }}>
              {message}
            </p>
          )}

          <button
            onClick={submit}
            disabled={submitting || saved}
            style={{
              width: '100%', marginTop: '0.85rem', padding: '0.8rem',
              borderRadius: '0.75rem', border: 'none',
              background: (submitting || saved) ? 'rgba(0,0,0,0.2)' : 'linear-gradient(135deg, var(--amber) 0%, #CC0000 100%)',
              color: '#fff', fontSize: '0.9rem', fontWeight: 700,
              cursor: (submitting || saved) ? 'default' : 'pointer',
            }}
          >
            {saved ? 'Saved' : submitting ? 'Saving…' : 'Submit rating'}
          </button>
        </div>
      </div>
    </div>
  )
}
