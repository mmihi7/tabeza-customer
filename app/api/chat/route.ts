// app/api/chat/route.ts
// POST — answer a support/sales chat message for this app.
// Body: { message, app: 'staff'|'customer'|'crew', history?: [{role, content}] }
//
// The Kimi config (endpoint / model / key) is read from platform_settings,
// managed from the system-admin screen. If unset, the deterministic
// knowledge-base answers still work.

import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient } from '@/lib/supabase'
import { answer, resolveConfig, type ChatApp, type ChatConfig } from '@/lib/chat'

const APPS: ChatApp[] = ['staff', 'customer', 'crew', 'docket']

async function loadConfig(app: ChatApp): Promise<ChatConfig> {
  try {
    const db = createServiceRoleClient() as any
    const { data } = await db
      .from('platform_settings')
      .select('chat_llm_enabled, chat_llm_endpoint, chat_llm_model, chat_llm_key, chat_llm_prompt_staff, chat_llm_prompt_customer, chat_llm_prompt_crew, chat_llm_prompt_docket')
      .eq('id', 1)
      .maybeSingle()
    if (data) {
      const promptByApp: Record<ChatApp, string | null> = {
        staff: data.chat_llm_prompt_staff ?? null,
        customer: data.chat_llm_prompt_customer ?? null,
        crew: data.chat_llm_prompt_crew ?? null,
        docket: data.chat_llm_prompt_docket ?? null,
      }
      return resolveConfig({
        enabled: !!data.chat_llm_enabled,
        endpoint: data.chat_llm_endpoint,
        model: data.chat_llm_model,
        key: data.chat_llm_key,
        prompt: promptByApp[app],
      })
    }
  } catch {
    // fall through to env-based config
  }
  return resolveConfig()
}

export async function POST(req: NextRequest) {
  let body: { message?: string; app?: string; history?: Array<{ role?: string; content?: string }> }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const message = (body?.message ?? '').trim()
  if (!message) return NextResponse.json({ error: 'message is required' }, { status: 400 })

  const app: ChatApp = APPS.includes(body?.app as ChatApp) ? (body!.app as ChatApp) : 'staff'
  const history = (Array.isArray(body?.history) ? body.history : [])
    .slice(-6)
    .map((h) => ({
      role: h?.role === 'assistant' ? 'assistant' as const : 'user' as const,
      content: String(h?.content ?? ''),
    }))
    .filter((h) => h.content)

  const config = await loadConfig(app)
  const result = await answer(app, message, history, config)
  return NextResponse.json(result)
}
