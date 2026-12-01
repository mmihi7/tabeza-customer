// lib/chat.ts — a minimal support/sales chatbot engine.
//
// One file, used identically by tabeza-staff, tabeza-customer and tabeza-crew.
// It answers from a small knowledge base deterministically (no key required)
// and, when a Kimi (Moonshot)-compatible config is supplied (endpoint + key), upgrades
// to the model grounded on the same facts. The config is managed from the
// system-admin screen and passed in by the route — never baked into the app.

export type ChatApp = 'staff' | 'customer' | 'crew'

export interface ChatAction {
  type: 'signup' | 'human' | 'open'
  label: string
  url?: string
  href?: string
  path?: string
}

export interface ChatReply {
  reply: string
  action?: ChatAction
}

export interface ChatConfig {
  enabled?: boolean
  endpoint?: string | null
  key?: string | null
  model?: string | null
}

interface FaqEntry {
  keywords: string[]
  answer: string
  action?: ChatAction
}

const SIGNUP: ChatAction = { type: 'signup', label: 'Sign up', url: '/landing?src=chat' }
const HUMAN: ChatAction = { type: 'human', label: 'Talk to us', href: 'mailto:hello@tabeza.co.ke' }

const PRICING = 'Plans: Core KES 1,000/month (KES 500/month yearly). Growth KES 2,000/month (KES 1,000/month yearly). PAYG KES 5 per receipt, min 100.'

const KB: Record<ChatApp, FaqEntry[]> = {
  staff: [
    { keywords: ['price', 'pricing', 'cost', 'plan', 'subscribe', 'billing', 'pay', 'core', 'growth', 'payg', 'how much'], answer: `${PRICING} Manage your plan under Settings → Plan & billing.`, action: { type: 'open', label: 'Plan & billing', path: '/settings#billing-section' } },
    { keywords: ['receipt', 'pos', 'printer', 'docket', 'capture', 'itemise', 'till'], answer: 'Docket reads the receipt stream from the POS you already run and itemises every bill automatically. No POS cooperation, works offline.', action: { type: 'open', label: 'Get Docket', path: '/download' } },
    { keywords: ['shift', 'staff', 'crew', 'hire', 'marketplace', 'schedule', 'waiter'], answer: 'Post shifts and hire waitstaff from the crew marketplace. Staff apply, you accept, the shift is scheduled.', action: { type: 'open', label: 'Open marketplace', path: '/marketplace' } },
    { keywords: ['signup', 'sign up', 'register', 'trial', 'get started', 'early access'], answer: 'Sign up from the landing page. During early access the annual plans are discounted for the first 3 months.', action: SIGNUP },
    { keywords: ['contact', 'support', 'help', 'human', 'agent', 'email', 'call', 'whatsapp'], answer: 'Our team is happy to help — email hello@tabeza.co.ke.', action: HUMAN },
  ],
  customer: [
    { keywords: ['tab', 'open', 'order', 'pay', 'payment', 'balance', 'mpesa', 'bill'], answer: 'Open a tab at a venue, order and pay from your phone. Your running balance stays visible and you settle with M-Pesa or cash.' },
    { keywords: ['saved', 'favorite', 'favourite', 'bar', 'venue', 'find'], answer: 'Save your favourite venues so they are one tap away.', action: { type: 'open', label: 'Find venues', path: '/venues' } },
    { keywords: ['price', 'plan', 'cost', 'pay', 'subscribe', 'fee'], answer: 'The customer app is free — you only pay for what you order at a venue.' },
    { keywords: ['contact', 'support', 'help', 'human', 'agent', 'email', 'whatsapp'], answer: 'For help, email hello@tabeza.co.ke.', action: HUMAN },
  ],
  crew: [
    { keywords: ['shift', 'job', 'apply', 'work', 'gig', 'available'], answer: 'Browse shift postings and hire requests in Jobs, then apply. Accepted shifts appear on your calendar.', action: { type: 'open', label: 'Browse jobs', path: '/jobs' } },
    { keywords: ['pay', 'payout', 'earn', 'money', 'wage', 'tips'], answer: 'Earnings, tips and shift history are tracked in History. Payouts are handled by the venue.' },
    { keywords: ['profile', 'photo', 'availability', 'skills', 'cv'], answer: 'Keep your profile, photos, skills and availability up to date — venues see them when hiring.' },
    { keywords: ['price', 'plan', 'cost', 'fee', 'subscribe'], answer: 'The crew app is free — no fee to find and take shifts.' },
    { keywords: ['contact', 'support', 'help', 'human', 'agent', 'email', 'whatsapp'], answer: 'For help, email hello@tabeza.co.ke.', action: HUMAN },
  ],
}

const DEFAULT_REPLY =
  "I can help with pricing, plans, receipts and how Tabeza works. What would you like to know? If you'd rather talk to a person, I can connect you to our team."

function score(entry: FaqEntry, message: string): number {
  let s = 0
  for (const k of entry.keywords) {
    if (new RegExp(`\\b${k}\\b`, 'i').test(message)) s += k.length
  }
  return s
}

/** Deterministic answer. No key required — always works. */
export function matchFaq(app: ChatApp, message: string): ChatReply {
  const entries = KB[app] ?? []
  let best: FaqEntry | null = null
  let bestScore = 0
  for (const e of entries) {
    const s = score(e, message)
    if (s > bestScore) {
      bestScore = s
      best = e
    }
  }
  if (best) return { reply: best.answer, action: best.action }
  return { reply: DEFAULT_REPLY, action: HUMAN }
}

function systemPrompt(app: ChatApp): string {
  const persona =
    app === 'staff' ? 'a Tabeza support assistant for a venue owner/manager'
      : app === 'customer' ? 'a Tabeza support assistant for a customer at a venue'
        : 'a Tabeza support assistant for hospitality crew'
  const facts = (KB[app] ?? []).map((e) => `- ${e.answer}`).join('\n')
  return (
    `You are ${persona}. Be concise and friendly. Answer only from the facts below. ` +
    `If it is not covered, offer to connect them to a person. Never invent prices, promise uptime, ` +
    `or ask for personal or payment details.\n\nFacts:\n${facts}\n\n` +
    `Reply as JSON only: {"reply":"...","action":{"type":"signup"|"open"|"human","label":"...","url"|"path"|"href":"..."}?}. ` +
    `Include "action" only when the user clearly wants to sign up, open a page, or talk to a human.`
  )
}

interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

/** Kimi (Moonshot)-compatible model call. Returns null when unconfigured or on error. */
async function llmAnswer(app: ChatApp, message: string, history: ChatMessage[], cfg: ChatConfig): Promise<ChatReply | null> {
  if (cfg.enabled === false || !cfg.endpoint || !cfg.key) return null

  const messages = [
    { role: 'system' as const, content: systemPrompt(app) },
    ...history.slice(-6),
    { role: 'user' as const, content: message },
  ]

  try {
    const res = await fetch(cfg.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.key}` },
      body: JSON.stringify({
        model: cfg.model || 'moonshot-v1-8k',
        messages,
        temperature: 0,
        response_format: { type: 'json_object' },
      }),
    })
    if (!res.ok) return null
    const data = await res.json()
    const content = data?.choices?.[0]?.message?.content
    if (!content) return null
    const parsed = parseReplyJson(content)
    if (!parsed) return null
    const reply = String(parsed.reply ?? '').trim()
    if (!reply) return null
    return { reply, action: parsed.action ?? undefined }
  } catch {
    return null
  }
}

/** Tolerate models that wrap their JSON in prose or markdown fences. */
function parseReplyJson(content: string): { reply?: string; action?: ChatAction } | null {
  try {
    return JSON.parse(content)
  } catch {
    const start = content.indexOf('{')
    const end = content.lastIndexOf('}')
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(content.slice(start, end + 1))
      } catch {
        return null
      }
    }
    return null
  }
}

/** Resolve config from explicit input, falling back to env (dev convenience). */
export function resolveConfig(config?: ChatConfig): ChatConfig {
  return {
    enabled: config?.enabled ?? true,
    endpoint: config?.endpoint || process.env.CHAT_LLM_ENDPOINT || 'https://api.moonshot.ai/v1/chat/completions',
    key: config?.key || process.env.CHAT_LLM_KEY || null,
    model: config?.model || process.env.CHAT_LLM_MODEL || 'moonshot-v1-8k',
  }
}

/** Full pipeline: model first, deterministic fallback. */
export async function answer(app: ChatApp, message: string, history: ChatMessage[] = [], config?: ChatConfig): Promise<ChatReply> {
  const llm = await llmAnswer(app, message, history, resolveConfig(config))
  if (llm) return llm
  return matchFaq(app, message)
}
