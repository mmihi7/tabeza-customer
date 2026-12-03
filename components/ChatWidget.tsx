'use client'

// components/ChatWidget.tsx — floating support/sales chat for Tabeza apps.
//
// Self-contained (inline styles, no CSS-var dependency) so the same component
// works in tabeza-staff, tabeza-customer and tabeza-crew. Pass the app id to
// select the persona: <ChatWidget app="staff" />.

import { useEffect, useRef, useState } from 'react'

type AppId = 'staff' | 'customer' | 'crew' | 'docket'

interface Msg {
  role: 'user' | 'assistant'
  content: string
  action?: { type: string; label: string; url?: string; href?: string; path?: string }
}

const GREETING: Record<AppId, string> = {
  staff: 'Hi! Ask me about plans, pricing, receipts (Docket), shifts or anything else.',
  customer: 'Hi! Ask me about opening a tab, paying, or finding venues.',
  crew: 'Hi! Ask me about shifts, jobs, or payouts.',
  docket: 'Hi! Ask me how Docket captures and itemises receipts, pricing, or setup.',
}

const COLORS = {
  bg: '#0f1115',
  border: '#262b36',
  text: '#f2f4f8',
  muted: '#9aa3b2',
  accent: '#fbbf24',
  accentInk: '#14100a',
  user: '#1d2430',
}

const buttonStyle: React.CSSProperties = {
  display: 'inline-block',
  marginTop: 8,
  padding: '7px 14px',
  borderRadius: 8,
  background: COLORS.accent,
  color: COLORS.accentInk,
  fontSize: 13,
  fontWeight: 600,
  textDecoration: 'none',
}

export default function ChatWidget({ app = 'staff' }: { app?: AppId }) {
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (open && messages.length === 0) {
      setMessages([{ role: 'assistant', content: GREETING[app] }])
    }
  }, [open, app, messages.length])

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, busy])

  async function send(text?: string) {
    const message = (text ?? input).trim()
    if (!message || busy) return
    setInput('')
    const history = messages.map((m) => ({ role: m.role, content: m.content }))
    setMessages((prev) => [...prev, { role: 'user', content: message }])
    setBusy(true)
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ app, message, history }),
      })
      const data = await res.json()
      const reply: Msg = { role: 'assistant', content: data.reply ?? "Sorry, I couldn't process that.", action: data.action }
      setMessages((prev) => [...prev, reply])
    } catch {
      setMessages((prev) => [...prev, { role: 'assistant', content: "I'm having trouble connecting. Please email hello@tabeza.co.ke." }])
    } finally {
      setBusy(false)
    }
  }

  function actionHref(a?: Msg['action']): string | undefined {
    if (!a) return undefined
    if (a.url) return a.url
    if (a.href) return a.href
    if (a.path) return a.path
    return undefined
  }

  return (
    <>
      {/* Launcher */}
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label="Chat with support"
        style={{
          position: 'fixed', right: 20, bottom: 20, zIndex: 9999,
          width: 56, height: 56, borderRadius: '50%',
          background: COLORS.accent, color: COLORS.accentInk,
          border: 'none', cursor: 'pointer', fontSize: 26, lineHeight: 1,
          boxShadow: '0 8px 24px rgba(0,0,0,0.35)', fontWeight: 700,
        }}
      >
        {open ? '✕' : '💬'}
      </button>

      {/* Panel */}
      {open && (
        <div
          style={{
            position: 'fixed', right: 20, bottom: 88, zIndex: 9999,
            width: 'min(360px, calc(100vw - 40px))', height: 480,
            display: 'flex', flexDirection: 'column',
            background: COLORS.bg, color: COLORS.text,
            border: `1px solid ${COLORS.border}`, borderRadius: 16,
            boxShadow: '0 24px 60px rgba(0,0,0,0.5)', overflow: 'hidden',
          }}
        >
          <div style={{ padding: '14px 16px', borderBottom: `1px solid ${COLORS.border}`, fontWeight: 700 }}>
            Tabeza Assistant
          </div>

          <div ref={bodyRef} style={{ flex: 1, overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {messages.map((m, i) => (
              <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: m.role === 'user' ? 'flex-end' : 'flex-start' }}>
                <div
                  style={{
                    maxWidth: '85%', padding: '10px 12px', borderRadius: 12,
                    background: m.role === 'user' ? COLORS.user : COLORS.border,
                    color: COLORS.text, fontSize: 14, lineHeight: 1.5, whiteSpace: 'pre-wrap',
                  }}
                >
                  {m.content}
                </div>
                {m.action && (
                  <a href={actionHref(m.action)} style={buttonStyle}>
                    {m.action.label}
                  </a>
                )}
              </div>
            ))}
            {busy && <div style={{ fontSize: 13, color: COLORS.muted }}>Typing…</div>}
          </div>

          <div style={{ display: 'flex', gap: 8, padding: 12, borderTop: `1px solid ${COLORS.border}` }}>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') send() }}
              placeholder="Type a message…"
              style={{
                flex: 1, padding: '10px 12px', borderRadius: 10,
                background: COLORS.user, color: COLORS.text,
                border: `1px solid ${COLORS.border}`, outline: 'none', fontSize: 14,
              }}
            />
            <button
              onClick={() => send()}
              disabled={busy}
              style={{
                padding: '0 16px', borderRadius: 10, border: 'none', cursor: busy ? 'wait' : 'pointer',
                background: COLORS.accent, color: COLORS.accentInk, fontWeight: 700, fontSize: 14,
              }}
            >
              ➤
            </button>
          </div>
        </div>
      )}
    </>
  )
}
