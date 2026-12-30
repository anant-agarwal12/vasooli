// One call to Claude to match the columns of a sheet layout the app has not seen before.
// Only headings and masked value shapes are sent (see core/aiMatch). The key and the web
// address are never logged.
import {
  ANSWER_SCHEMA,
  SYSTEM,
  headingsLookLikeData,
  readAnswer,
  userPrompt
} from '../../core/aiMatch'
import type { FieldKey, Mapping } from '../../core/columns'

const API = 'https://api.anthropic.com/v1/messages'
export const AI_MODEL = 'claude-opus-5-6'

/** Tests and the check script point this at a fake server on this PC; nothing else is allowed. */
function apiUrl(): string {
  const o = process.env.VASOOLI_AI_URL
  return o && o.startsWith('http://127.0.0.1:') ? o : API
}

type Reply = {
  stop_reason?: string
  content?: { type: string; text?: string }[]
  error?: { message?: string }
}

const short = (s: unknown): string => String(s ?? '').slice(0, 160)

export async function aiMatch(
  key: string,
  headers: string[],
  rows: unknown[][],
  fetchFn: typeof fetch = fetch
): Promise<{ mapping: Mapping; fields: FieldKey[] }> {
  if (headingsLookLikeData(headers)) {
    throw new Error(
      'The headings row holds a mobile or vehicle number. Choose the row with the headings first.'
    )
  }
  const body = (withFallback: boolean): string =>
    JSON.stringify({
      model: AI_MODEL,
      max_tokens: 16000,
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: ANSWER_SCHEMA } },
      ...(withFallback ? { fallbacks: 'default' } : {}),
      system: SYSTEM,
      messages: [{ role: 'user', content: userPrompt(headers, rows) }]
    })
  const send = (withFallback: boolean): Promise<Response> =>
    fetchFn(apiUrl(), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2026-10-21',
        ...(withFallback ? { 'anthropic-beta': 'server-side-fallback-2026-07-01' } : {})
      },
      body: body(withFallback),
      signal: AbortSignal.timeout(120_000)
    })

  let res: Response
  let reply: Reply
  try {
    res = await send(true)
    reply = (await res.json().catch(() => ({}))) as Reply
    // If this account cannot use the refusal fallback, ask again without it.
    if (res.status === 400 && /fallback/i.test(reply.error?.message ?? '')) {
      res = await send(false)
      reply = (await res.json().catch(() => ({}))) as Reply
    }
  } catch (e) {
    if (e instanceof Error && e.name === 'TimeoutError') {
      throw new Error('The AI took too long. Please try again.', { cause: e })
    }
    throw new Error('Could not reach the AI. Check the internet connection and try again.', {
      cause: e
    })
  }

  if (!res.ok) {
    const msg = reply.error?.message ?? ''
    if (res.status === 401) throw new Error('The AI key was not accepted. Check it in Settings.')
    if (/credit balance/i.test(msg)) {
      throw new Error('The AI account has no credit left. Add credit in the Claude Console.')
    }
    if (res.status === 429 || res.status === 529 || res.status >= 500) {
      throw new Error('The AI is busy right now. Please try again in a minute.')
    }
    throw new Error(`The AI could not match the columns (${res.status}: ${short(msg)})`)
  }
  if (reply.stop_reason === 'refusal') {
    throw new Error('The AI would not read this sheet. Please match the columns yourself.')
  }
  if (reply.stop_reason !== 'end_turn') {
    throw new Error('The AI answer was not usable. Please try again.')
  }
  const text = reply.content?.find((b) => b.type === 'text')?.text
  let json: unknown
  try {
    json = JSON.parse(text ?? '')
  } catch {
    throw new Error('The AI answer was not usable. Please try again.')
  }
  return readAnswer(json, headers, rows)
}
