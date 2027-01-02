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

// Gemini, the default: a free key from Google AI Studio works. Same prompt, same answer check.
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta/models'
/** Per model. Overloaded models can hang; the next one is tried instead. */
export const GEMINI_WAIT_MS = 30_000
export const GEMINI_MODELS = ['gemini-3.8-flash', 'gemini-flash-latest', 'gemini-3.5-flash-lite']

function geminiUrl(model: string): string {
  const o = process.env.VASOOLI_GEMINI_URL
  const base = o && o.startsWith('http://127.0.0.1:') ? o : GEMINI
  return `${base}/${model}:generateContent`
}

type GeminiReply = {
  candidates?: {
    finishReason?: string
    content?: { parts?: { text?: string; thought?: boolean }[] }
  }[]
  promptFeedback?: { blockReason?: string }
  error?: { message?: string; status?: string }
}

export async function geminiMatch(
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
  const text = `${SYSTEM}\n\n${userPrompt(headers, rows)}\nAnswer only with JSON like {"matches":[{"field":"name","column":0}]}.`
  let models = GEMINI_MODELS
  let schema = true
  let res: Response
  let reply: GeminiReply
  for (;;) {
    try {
      res = await fetchFn(geminiUrl(models[0]), {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            ...(schema ? { responseJsonSchema: ANSWER_SCHEMA } : {})
          }
        }),
        signal: AbortSignal.timeout(GEMINI_WAIT_MS)
      })
      reply = (await res.json().catch(() => ({}))) as GeminiReply
    } catch (e) {
      if (e instanceof Error && e.name === 'TimeoutError') {
        // A model that hangs is often just overloaded: try the next one before giving up.
        console.warn(`[ai] ${models[0]}: no answer in time`)
        if (models.length > 1) {
          models = models.slice(1)
          schema = true
          continue
        }
        throw new Error('The AI took too long. Please try again.', { cause: e })
      }
      throw new Error('Could not reach the AI. Check the internet connection and try again.', {
        cause: e
      })
    }
    const msg = reply.error?.message ?? ''
    // Status only: the key and the web address are never logged.
    if (!res.ok) console.warn(`[ai] ${models[0]}${schema ? '' : ' (no schema)'}: ${res.status}`)
    // Older API without the JSON Schema field: ask again without it, the answer is still checked.
    const schemaTrouble = /schema|unknown name|invalid json payload/i.test(msg)
    if (schema && res.status === 400 && schemaTrouble) {
      schema = false
      continue
    }
    // Model renamed, retired, overloaded or out of free quota: try the next one, with the schema.
    if ((res.status === 404 || res.status === 429 || res.status >= 500) && models.length > 1) {
      models = models.slice(1)
      schema = true
      continue
    }
    break
  }

  if (!res.ok) {
    const msg = reply.error?.message ?? ''
    if (/api key/i.test(msg) || res.status === 401 || res.status === 403) {
      throw new Error('The AI key was not accepted. Check it in Settings.')
    }
    if (res.status === 429) {
      throw new Error('The free AI limit is used up for now. Please try again in a minute.')
    }
    if (res.status >= 500) {
      throw new Error(`The AI is busy right now (${res.status}). Please try again in a minute.`)
    }
    throw new Error(`The AI could not match the columns (${res.status}: ${short(msg)})`)
  }
  const cand = reply.candidates?.[0]
  if (reply.promptFeedback?.blockReason || cand?.finishReason === 'SAFETY') {
    throw new Error('The AI would not read this sheet. Please match the columns yourself.')
  }
  const out = (cand?.content?.parts ?? [])
    .filter((p) => !p.thought)
    .map((p) => p.text ?? '')
    .join('')
    .trim()
    .replace(/^```(?:json)?\s*|\s*```$/g, '')
  let json: unknown
  try {
    json = JSON.parse(out)
  } catch {
    throw new Error('The AI answer was not usable. Please try again.')
  }
  return readAnswer(json, headers, rows)
}
