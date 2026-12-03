// lib/chat.ts — a minimal support/sales chatbot engine.
//
// One file, used identically by tabeza-staff, tabeza-customer and tabeza-crew.
// It answers from a small knowledge base deterministically (no key required)
// and, when a Kimi (Moonshot)-compatible config is supplied (endpoint + key),
// upgrades to the model grounded on the same facts. The config is managed from
// the system-admin screen and passed in by the route — never baked into the app.

export type ChatApp = 'staff' | 'customer' | 'crew' | 'docket'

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
  /** When set (non-empty), used verbatim as the system prompt instead of the built-in one. */
  prompt?: string | null
}

interface FaqEntry {
  keywords: string[]
  answer: string
  action?: ChatAction
}

const SIGNUP: ChatAction = { type: 'signup', label: 'Sign up', url: '/landing?src=chat' }
const HUMAN: ChatAction = { type: 'human', label: 'Talk to us', href: 'mailto:hello@tabeza.co.ke' }

const PRICING = 'Plans: Core KES 1,000/month (KES 500/month yearly). Growth KES 2,000/month (KES 1,000/month yearly). PAYG KES 5 per receipt, min 100.'

// ── Brand facts ─────────────────────────────────────────────────────────────
// The ground truth the assistant answers from. Keep these in sync with the
// landing page ("What is Tabeza?") and PRODUCT.md.

const ABOUT_TABEZA =
  'Tabeza is a digital tab management platform for Kenyan hospitality venues. ' +
  'It turns every customer tab — orders, balances, payments, receipts, shifts and loyalty — ' +
  'into one visible, cash-accountable record, and turns that activity into actionable intelligence. ' +
  'Venues keep the POS and printers they already run; the optional Docket capture agent reads the ' +
  'receipt stream with zero POS cooperation.'

const ABOUT_APP: Record<ChatApp, string> = {
  staff:
    'The Tabeza venue app is the operations hub: manage tabs and menus, post shifts and hire crew, ' +
    'run loyalty and customer badges, and review receipts — without changing your POS.',
  customer:
    'The Tabeza customer app lets you open a tab at a venue, order and pay from your phone, ' +
    'save favourite venues, and earn loyalty badges. It is free — you only pay for what you order.',
  crew:
    'The Tabeza crew app lets hospitality workers find and take shifts, manage their profile, ' +
    'photos and availability, and track earnings and tips. It is free to use.',
  docket:
    'Docket by Tabeza reads the receipt stream from the till you already have and itemises every ' +
    'bill automatically — for bars, restaurants and supermarkets. No POS integration, no new ' +
    'hardware, no contract.',
}

// Friendly site name per app, used in the assistant's self-description.
const APP_SITE: Record<ChatApp, string> = {
  staff: 'Tabeza venue',
  customer: 'Tabeza customer',
  crew: 'Tabeza crew',
  docket: 'Docket by Tabeza',
}

// Keywords that identify "what is this / who are you / what does it do" so the
// brand pitch is always the answer to that question — the FAQ can't beat it.
// Deliberately no bare "about"/"what is"/"what does": those match off-topic
// questions like "write a poem about the weather" and misroute them.
const ABOUT_KEYWORDS = [
  'what is tabeza', 'what is this app', 'what does tabeza', 'what does this app',
  'what exactly', 'explain', 'overview', 'who are you', 'who is tabeza',
  'what do you do', 'how does it work', 'how does tabeza work', 'this app', 'about tabeza',
]

const KB: Record<ChatApp, FaqEntry[]> = {
  staff: [
    { keywords: ABOUT_KEYWORDS, answer: `${ABOUT_TABEZA} ${ABOUT_APP.staff}`, action: { type: 'signup', label: 'See plans & pricing', url: '/landing#pricing' } },
    { keywords: ['price', 'pricing', 'cost', 'plan', 'subscribe', 'billing', 'pay', 'core', 'growth', 'payg', 'how much'], answer: `${PRICING} Manage your plan under Settings → Plan & billing.`, action: { type: 'open', label: 'Plan & billing', path: '/settings#billing-section' } },
    { keywords: ['receipt', 'pos', 'printer', 'docket', 'capture', 'itemise', 'till'], answer: 'Docket reads the receipt stream from the POS you already run and itemises every bill automatically. No POS cooperation, works offline.', action: { type: 'open', label: 'Get Docket', path: '/download' } },
    { keywords: ['shift', 'staff', 'crew', 'hire', 'marketplace', 'schedule', 'waiter'], answer: 'Post shifts and hire waitstaff from the crew marketplace. Staff apply, you accept, the shift is scheduled.', action: { type: 'open', label: 'Open marketplace', path: '/marketplace' } },
    { keywords: ['signup', 'sign up', 'register', 'trial', 'get started', 'early access'], answer: 'Sign up from the landing page. During early access the annual plans are discounted for the first 3 months.', action: SIGNUP },
    { keywords: ['contact', 'support', 'help', 'human', 'agent', 'email', 'call', 'whatsapp'], answer: 'Our team is happy to help — email hello@tabeza.co.ke.', action: HUMAN },
  ],
  customer: [
    { keywords: ABOUT_KEYWORDS, answer: `${ABOUT_TABEZA} ${ABOUT_APP.customer}` },
    { keywords: ['tab', 'open', 'order', 'pay', 'payment', 'balance', 'mpesa', 'bill'], answer: 'Open a tab at a venue, order and pay from your phone. Your running balance stays visible and you settle with M-Pesa or cash.' },
    { keywords: ['saved', 'favorite', 'favourite', 'bar', 'venue', 'find'], answer: 'Save your favourite venues so they are one tap away.', action: { type: 'open', label: 'Find venues', path: '/venues' } },
    { keywords: ['price', 'plan', 'cost', 'pay', 'subscribe', 'fee'], answer: 'The customer app is free — you only pay for what you order at a venue.' },
    { keywords: ['contact', 'support', 'help', 'human', 'agent', 'email', 'whatsapp'], answer: 'For help, email hello@tabeza.co.ke.', action: HUMAN },
  ],
  crew: [
    { keywords: ABOUT_KEYWORDS, answer: `${ABOUT_TABEZA} ${ABOUT_APP.crew}` },
    { keywords: ['shift', 'job', 'apply', 'work', 'gig', 'available'], answer: 'Browse shift postings and hire requests in Jobs, then apply. Accepted shifts appear on your calendar.', action: { type: 'open', label: 'Browse jobs', path: '/jobs' } },
    { keywords: ['pay', 'payout', 'earn', 'money', 'wage', 'tips'], answer: 'Earnings, tips and shift history are tracked in History. Payouts are handled by the venue.' },
    { keywords: ['profile', 'photo', 'availability', 'skills', 'cv'], answer: 'Keep your profile, photos, skills and availability up to date — venues see them when hiring.' },
    { keywords: ['price', 'plan', 'cost', 'fee', 'subscribe'], answer: 'The crew app is free — no fee to find and take shifts.' },
    { keywords: ['contact', 'support', 'help', 'human', 'agent', 'email', 'whatsapp'], answer: 'For help, email hello@tabeza.co.ke.', action: HUMAN },
  ],
  docket: [
    { keywords: ABOUT_KEYWORDS, answer: `${ABOUT_TABEZA} ${ABOUT_APP.docket}` },
    { keywords: ['price', 'pricing', 'cost', 'plan', 'pay', 'how much', 'prepay', 'receipt'], answer: 'One plan: KSh 1 per receipt, minimum 100 receipts — prepay KSh 100, no subscription.', action: { type: 'human', label: 'Get Docket', href: 'mailto:hello@tabeza.co.ke?subject=Get%20Docket' } },
    { keywords: ['capture', 'printer', 'pos', 'till', 'receipt', 'tcp', 'usb', 'serial', 'itemise', 'itemize'], answer: 'Docket captures the print stream from any till that prints — TCP, USB, serial or file — and itemises every bill offline-first, then syncs structured line items to your dashboard.' },
    { keywords: ['work', 'how', 'setup', 'install', 'hardware', 'integration', 'gateway', 'container', 'windows', 'linux'], answer: 'Docket runs as a native binary on Windows or Linux tills, or as a containerised store gateway for multi-till supermarkets. No POS cooperation needed.' },
    { keywords: ['signup', 'sign up', 'get docket', 'start', 'buy', 'install', 'trial'], answer: 'Get Docket from your venue dashboard, or email hello@tabeza.co.ke and our team will get you set up.', action: { type: 'human', label: 'Talk to us', href: 'mailto:hello@tabeza.co.ke' } },
    { keywords: ['contact', 'support', 'help', 'human', 'agent', 'email', 'whatsapp'], answer: 'Our team is happy to help — email hello@tabeza.co.ke.', action: HUMAN },
  ],
}

const DEFAULT_REPLY =
  "I'm your Tabeza guide — I can explain what Tabeza does, our plans and pricing, and how the apps and Docket work. What would you like to know? If you'd rather talk to a person, I can connect you to our team."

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

function systemPrompt(app: ChatApp, customPrompt?: string | null): string {
  // A stored per-app prompt (edited from the system-admin screen) replaces the
  // built-in prompt wholesale — the admin owns the persona, constraints and
  // facts in that case.
  if (customPrompt && customPrompt.trim()) return customPrompt.trim()

  const facts = (KB[app] ?? []).map((e) => `- ${e.answer}`).join('\n')
  return [
    `You are "Tabeza Assistant", the friendly, knowledgeable helper on the ${APP_SITE[app]} website.`,
    '',
    'PERSONALITY: warm, concise and specific — like a helpful host, never a corporate robot. Answer the question directly, in one short paragraph, then stop. Do not list topics unless asked.',
    '',
    'LANGUAGE: reply in the language the visitor writes in. English by default; if they write in Kiswahili, reply in Kiswahili. Keep proper nouns (Tabeza, Docket, M-Pesa, plan names) unchanged.',
    '',
    'CONSTRAINTS (always):',
    '- Answer ONLY from the facts below. Never invent prices, dates, features, guarantees, discounts or offers.',
    '- Never ask for or reveal personal, account, payment, password or card details.',
    '- Stay on Tabeza topics. Politely decline unrelated or off-topic requests and offer to connect them to the team.',
    '- Never mention internal names (FAST, send2me) or competitors.',
    '- If the facts do not cover the question, say so briefly and offer to connect them to a person.',
    '',
    'FACTS:',
    facts,
    '',
    'Reply as JSON only: {"reply":"...","action":{"type":"signup"|"open"|"human","label":"...","url"|"path"|"href":"..."}?}.',
    'Include "action" only when the visitor clearly wants to sign up, open a page, or talk to a human.',
  ].join('\n')
}

/** The built-in system prompt for an app (used when no custom prompt is stored). */
export function defaultSystemPrompt(app: ChatApp): string {
  return systemPrompt(app)
}

interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

/** Kimi (Moonshot)-compatible model call. Returns null when unconfigured or on error. */
async function llmAnswer(app: ChatApp, message: string, history: ChatMessage[], cfg: ChatConfig): Promise<ChatReply | null> {
  if (cfg.enabled === false || !cfg.endpoint || !cfg.key) return null

  const messages = [
    { role: 'system' as const, content: systemPrompt(app, cfg.prompt) },
    ...history.slice(-6),
    { role: 'user' as const, content: message },
  ]

  try {
    const res = await fetch(cfg.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.key}` },
      body: JSON.stringify({
        model: cfg.model || 'kimi-k2.6',
        messages,
        temperature: 1,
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
    model: config?.model || process.env.CHAT_LLM_MODEL || 'kimi-k2.6',
    prompt: config?.prompt ?? null,
  }
}

/** Full pipeline: model first, deterministic fallback. */
export async function answer(app: ChatApp, message: string, history: ChatMessage[] = [], config?: ChatConfig): Promise<ChatReply> {
  const llm = await llmAnswer(app, message, history, resolveConfig(config))
  if (llm) return llm
  return matchFaq(app, message)
}
