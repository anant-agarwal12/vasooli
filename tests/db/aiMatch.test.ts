import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { openDb } from '../../src/main/db/connection'
import {
  confirmImport,
  isSavedLayout,
  listLayouts,
  previewImport,
  readSheet,
  rememberedMapping,
  type Sheet
} from '../../src/main/services/import'
import { aiMatch, geminiMatch } from '../../src/main/services/aiMatch'
import { maskValue, readAnswer, userPrompt } from '../../src/core/aiMatch'
import { DEFAULT_TEMPLATES_HI, languageOf, render, variablesFor } from '../../src/core/templates'
import { missingRequired, type Mapping } from '../../src/core/columns'
import { saveCompany } from '../../src/main/db/company'
import { replan, runTick, sendNow } from '../../src/main/services/scheduler'
import { setSetting } from '../../src/main/db/settings'
import { simulateSender } from '../../src/main/senders/simulate'

// Fixtures from `node scripts/make-demo.mjs --fixtures`, dated for this day.
const TODAY = '2027-02-01'
const file = (name: string): Uint8Array => readFileSync(`tests/fixtures/${name}`)
const load = (name: string, known?: (h: string[]) => boolean): Sheet =>
  readSheet(file(name), name, {}, known)

// What a good AI answer for each demo layout looks like.
const ANSWER_A = {
  matches: [
    { field: 'name', column: 1 },
    { field: 'mobile', column: 2 },
    { field: 'vehicleNo', column: 3 },
    { field: 'assetType', column: 4 },
    { field: 'emi', column: 5 },
    { field: 'tenure', column: 6 },
    { field: 'firstEmiDate', column: 7 },
    { field: 'emisPaid', column: 8 },
    { field: 'agreementNo', column: 9 },
    { field: 'principal', column: 10 }
  ]
}
const ANSWER_B = {
  matches: [
    { field: 'agreementNo', column: 0 },
    { field: 'name', column: 1 },
    { field: 'mobile', column: 2 },
    { field: 'vehicleNo', column: 3 },
    { field: 'assetType', column: 4 },
    { field: 'emi', column: 5 },
    { field: 'tenure', column: 6 },
    { field: 'firstEmiDate', column: 7 },
    { field: 'emisPaid', column: 8 }
  ]
}

/** A stand-in for the Claude API that records what it was sent. */
function fakeApi(
  answer: unknown,
  status = 200,
  stop = 'end_turn'
): { fetchFn: typeof fetch; sent: { headers: Record<string, string>; body: string }[] } {
  const sent: { headers: Record<string, string>; body: string }[] = []
  const fetchFn = (async (_url: string, init: RequestInit) => {
    sent.push({ headers: init.headers as Record<string, string>, body: String(init.body) })
    const reply =
      status === 200
        ? {
            stop_reason: stop,
            content: [
              { type: 'thinking', thinking: '' },
              { type: 'text', text: JSON.stringify(answer) }
            ]
          }
        : { error: { message: String(answer) } }
    return new Response(JSON.stringify(reply), { status })
  }) as unknown as typeof fetch
  return { fetchFn, sent }
}

describe('AI column matching', () => {
  it('hides real values: only headings and shapes are sent', () => {
    expect(maskValue('Ramesh Kumar')).toBe('Aaaaaa Aaaaa')
    expect(maskValue('98765 43210')).toBe('99999 99999')
    expect(maskValue('रमेश')).toBe('xxxx')
    const sheet = load('1-first-layout.xlsx')
    const prompt = userPrompt(sheet.headers, sheet.rows)
    for (const secret of ['Asha', 'Demo', '9000000001', 'MH12AB1001', 'SGF-0201', '7500', '150000'])
      expect(prompt).not.toContain(secret)
    expect(prompt).toContain('Hafta (Rs)')
  })

  it('finds the heading row of a layout it has no words for', () => {
    const sheet = load('1-first-layout.xlsx')
    expect(sheet.headerRow).toBe(3)
    expect(sheet.headers[1]).toBe('Grahak')
    expect(missingRequired(readAnswer(ANSWER_A, sheet.headers, sheet.rows).mapping)).toEqual([])
  })

  it('drops AI matches that do not fit, instead of trusting them', () => {
    const sheet = load('1-first-layout.xlsx')
    const { mapping } = readAnswer(
      {
        matches: [
          { field: 'mobile', column: 1 }, // names are not mobiles
          { field: 'name', column: 1 },
          { field: 'emi', column: 1 }, // column used twice
          { field: 'tenure', column: 99 }, // no such column
          { field: 'nonsense', column: 2 },
          { field: 'emi', column: 5 }
        ]
      },
      sheet.headers,
      sheet.rows
    )
    expect(mapping).toEqual({ name: 1, emi: 5 })
    expect(() => readAnswer({ wrong: true }, sheet.headers, sheet.rows)).toThrow(/not usable/)
  })

  it('calls Claude once with the key, the model and a JSON answer shape', async () => {
    const sheet = load('1-first-layout.xlsx')
    const api = fakeApi(ANSWER_A)
    const r = await aiMatch('sk-test', sheet.headers, sheet.rows, api.fetchFn)
    expect(r.mapping.emisPaid).toBe(8)
    expect(api.sent).toHaveLength(1)
    expect(api.sent[0].headers['x-api-key']).toBe('sk-test')
    const body = JSON.parse(api.sent[0].body)
    expect(body.model).toBe('claude-opus-5-6')
    expect(body.output_config.format.type).toBe('json_schema')
    expect(api.sent[0].body).not.toContain('Asha')
  })

  it('says plainly what went wrong', async () => {
    const sheet = load('1-first-layout.xlsx')
    const run = (a: ReturnType<typeof fakeApi>): Promise<unknown> =>
      aiMatch('k', sheet.headers, sheet.rows, a.fetchFn)
    await expect(run(fakeApi('invalid x-api-key', 401))).rejects.toThrow(/key was not accepted/)
    await expect(run(fakeApi('Your credit balance is too low', 400))).rejects.toThrow(/no credit/)
    await expect(run(fakeApi('Overloaded', 529))).rejects.toThrow(/busy/)
    await expect(run(fakeApi(ANSWER_A, 200, 'refusal'))).rejects.toThrow(/yourself/)
    await expect(run(fakeApi(ANSWER_A, 200, 'schema_enforcement_failed'))).rejects.toThrow(
      /not usable/
    )
    const offline = (async () => {
      throw new TypeError('fetch failed')
    }) as unknown as typeof fetch
    await expect(aiMatch('k', sheet.headers, sheet.rows, offline)).rejects.toThrow(/internet/)
    // A data row picked as the headings is never sent.
    await expect(aiMatch('k', ['Asha', '9876543210', 'x'], [], offline)).rejects.toThrow(/headings/)
  })

  it('asks again without the refusal fallback when the account cannot use it', async () => {
    const sheet = load('1-first-layout.xlsx')
    let n = 0
    const fetchFn = (async () => {
      n++
      return n === 1
        ? new Response(JSON.stringify({ error: { message: 'fallbacks: not allowed' } }), {
            status: 400
          })
        : new Response(
            JSON.stringify({
              stop_reason: 'end_turn',
              content: [{ type: 'text', text: JSON.stringify(ANSWER_A) }]
            })
          )
    }) as unknown as typeof fetch
    const r = await aiMatch('k', sheet.headers, sheet.rows, fetchFn)
    expect(n).toBe(2)
    expect(r.fields).toContain('name')
  })

  it('calls Gemini with the key, tries the next model name and drops the schema when refused', async () => {
    const sheet = load('1-first-layout.xlsx')
    const sent: { url: string; headers: Record<string, string>; body: string }[] = []
    const replies = [
      new Response(JSON.stringify({ error: { message: 'model not found' } }), { status: 404 }),
      new Response(JSON.stringify({ error: { message: 'Unknown name "responseJsonSchema"' } }), {
        status: 400
      }),
      new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: 'STOP',
              content: {
                parts: [
                  { text: 'thinking', thought: true },
                  { text: '```json\n' + JSON.stringify(ANSWER_A) + '\n```' }
                ]
              }
            }
          ]
        })
      )
    ]
    const fetchFn = (async (url: string, init: RequestInit) => {
      sent.push({ url, headers: init.headers as Record<string, string>, body: String(init.body) })
      return replies.shift()
    }) as unknown as typeof fetch
    const r = await geminiMatch('AIza-test', sheet.headers, sheet.rows, fetchFn)
    expect(r.mapping.emisPaid).toBe(8)
    expect(sent).toHaveLength(3)
    expect(sent[0].url).toContain('gemini-3.8-flash:generateContent')
    expect(sent[1].url).toContain('gemini-flash-latest:generateContent')
    expect(sent[0].headers['x-goog-api-key']).toBe('AIza-test')
    expect(JSON.parse(sent[1].body).generationConfig.responseJsonSchema).toBeDefined()
    expect(JSON.parse(sent[2].body).generationConfig.responseJsonSchema).toBeUndefined()
    for (const s of sent) expect(s.body).not.toContain('Asha')
    const fail = (status: number, message: string): typeof fetch =>
      (async () =>
        new Response(JSON.stringify({ error: { message } }), { status })) as unknown as typeof fetch
    const run = (f: typeof fetch): Promise<unknown> =>
      geminiMatch('k', sheet.headers, sheet.rows, f)
    await expect(run(fail(400, 'API key not valid. Please pass a valid API key.'))).rejects.toThrow(
      /key was not accepted/
    )
    await expect(run(fail(429, 'Resource exhausted'))).rejects.toThrow(/free AI limit/)
    let n = 0
    const busy = (async () => {
      n++
      return new Response(JSON.stringify({ error: { message: 'overloaded' } }), { status: 503 })
    }) as unknown as typeof fetch
    await expect(run(busy)).rejects.toThrow(/busy right now \(503\)/)
    expect(n).toBe(3) // each model once
    // A model that hangs: the next one answers.
    let m = 0
    const hangThenAnswer = (async (url: string) => {
      m++
      if (url.includes('gemini-3.8-flash')) {
        const e = new Error('timed out')
        e.name = 'TimeoutError'
        throw e
      }
      return new Response(
        JSON.stringify({
          candidates: [
            { finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(ANSWER_A) }] } }
          ]
        })
      )
    }) as unknown as typeof fetch
    expect((await run(hangThenAnswer)) as { fields: string[] }).toHaveProperty('fields')
    expect(m).toBe(2)
    const blocked = (async () =>
      new Response(
        JSON.stringify({ promptFeedback: { blockReason: 'OTHER' } })
      )) as unknown as typeof fetch
    await expect(run(blocked)).rejects.toThrow(/yourself/)
  })

  it('Hindi wording is filled in with Hindi labels', () => {
    const body = DEFAULT_TEMPLATES_HI.overdue
    expect(languageOf(body)).toBe('hi')
    expect(languageOf('Dear {customer_name}')).toBe('en')
    const text = render(
      body,
      variablesFor(
        'overdue',
        {
          customerName: 'Asha',
          vehicleNo: 'MH12AB1001',
          assetType: 'Car',
          dueDate: '2027-02-01',
          amountPaise: 750000
        },
        {
          name: 'Demo Finance',
          phone: '98765 00000',
          grievanceName: 'R Rao',
          grievancePhone: '',
          grievanceEmail: '',
          grievanceAddress: ''
        },
        'hi'
      )
    )
    expect(text).toContain('प्रिय Asha')
    expect(text).toContain('शिकायत अधिकारी: R Rao')
    expect(text).not.toMatch(/\{[a-z_]+\}/)
  })

  it('Send now: Simulate goes at any hour, real messages only between 8 am and 7 pm', async () => {
    const db = openDb(':memory:')
    saveCompany(db, {
      name: 'Demo Finance',
      phone: '98765 00000',
      address: '',
      grievanceName: '',
      grievancePhone: '',
      grievanceEmail: '',
      grievanceAddress: ''
    })
    let now = new Date('2027-02-01T21:30:00+05:30') // after 7 pm
    const deps = {
      db,
      now: () => now,
      getSender: (mode: string, ch: 'whatsapp' | 'sms') =>
        mode === 'simulate' ? simulateSender(ch) : null
    }
    const a = load('1-first-layout.xlsx')
    confirmImport(db, a, readAnswer(ANSWER_A, a.headers, a.rows).mapping, TODAY)
    await runTick(deps) // after 7 pm the timer sends nothing
    expect(db.prepare('SELECT count(*) AS n FROM messages').get()).toEqual({ n: 0 })
    expect(await sendNow(deps)).toBe(3)
    expect(await sendNow(deps)).toBe(0) // nothing twice
    setSetting(db, 'mode', 'test')
    await expect(sendNow(deps)).rejects.toThrow(/8 am and 7 pm/)
    now = new Date('2027-02-01T09:00:00+05:30') // before the 10:00 send time
    setSetting(db, 'sending_paused', 'Paused by staff.')
    await expect(sendNow(deps)).rejects.toThrow(/paused/)
  })

  it('an imported demo sheet brings up its reminders that same afternoon (Simulate)', async () => {
    const db = openDb(':memory:')
    saveCompany(db, {
      name: 'Demo Finance',
      phone: '98765 00000',
      address: '',
      grievanceName: '',
      grievancePhone: '',
      grievanceEmail: '',
      grievanceAddress: ''
    })
    const deps = {
      db,
      now: () => new Date('2027-02-01T15:00:00+05:30'),
      getSender: (mode: string, ch: 'whatsapp' | 'sms') =>
        mode === 'simulate' ? simulateSender(ch) : null
    }
    await runTick(deps) // the 10:00 run is over, with nobody to remind
    const a = load('1-first-layout.xlsx')
    confirmImport(db, a, readAnswer(ANSWER_A, a.headers, a.rows).mapping, TODAY)
    replan(deps)
    await runTick(deps)
    const sent = db
      .prepare('SELECT kind, channel, status, recipient_name AS name FROM messages ORDER BY kind')
      .all()
    expect(sent).toEqual([
      { kind: 'due_today', channel: 'whatsapp', status: 'simulated', name: 'Bharat Demo' },
      { kind: 'overdue', channel: 'sms', status: 'simulated', name: 'Chetan Demo' },
      { kind: 'upcoming', channel: 'whatsapp', status: 'simulated', name: 'Asha Demo' }
    ])
  })

  it('saves the layout on import, reuses it next month, and needs the AI again for a new format', () => {
    const db = openDb(':memory:')
    const known = (h: string[]): boolean => isSavedLayout(db, h)

    // First import: the AI matched the columns.
    const a = load('1-first-layout.xlsx', known)
    expect(rememberedMapping(db, a.headers)).toBeNull()
    const mapA = readAnswer(ANSWER_A, a.headers, a.rows).mapping
    const first = confirmImport(db, a, mapA, TODAY)
    expect(first.counts).toEqual({ new: 4, updated: 0, unchanged: 0, rejected: 0 })
    const today = Object.fromEntries(first.rows.map((r) => [r.name, r.remindersToday]))
    expect(today['Bharat Demo']).toBeGreaterThan(0) // due today
    expect(today['Chetan Demo']).toBeGreaterThan(0) // two EMIs behind: overdue SMS
    expect(today['Divya Demo']).toBe(0) // all paid
    expect(first.rows.find((r) => r.name === 'Chetan Demo')?.overdueNow).toBe(2)
    expect(listLayouts(db)).toHaveLength(1)

    // Next month, same layout: found by itself, no AI.
    const again = load('2-same-layout.xlsx', known)
    const saved = rememberedMapping(db, again.headers) as Mapping
    expect(saved).toEqual(mapA)
    const second = previewImport(db, again, saved, TODAY)
    expect(second.counts).toMatchObject({ new: 0, updated: 1, rejected: 0 }) // vehicle corrected

    // A changed format is not a saved layout. Matched again, the same customers are found.
    const b = load('3-changed-layout.xlsx', known)
    expect(isSavedLayout(db, b.headers)).toBe(false)
    const third = previewImport(db, b, readAnswer(ANSWER_B, b.headers, b.rows).mapping, TODAY)
    expect(third.counts).toMatchObject({ new: 0, updated: 1, rejected: 0 })
    const mapB = readAnswer(ANSWER_B, b.headers, b.rows).mapping
    confirmImport(db, b, mapB, TODAY)
    // Imported again with nothing to change, the layout is still kept.
    db.prepare('DELETE FROM import_mappings WHERE signature <> ?').run('x')
    expect(confirmImport(db, b, mapB, TODAY).counts).toMatchObject({ new: 0, updated: 0 })
    expect(isSavedLayout(db, b.headers)).toBe(true)
    confirmImport(db, load('1-first-layout.xlsx'), mapA, TODAY)
    expect(listLayouts(db)).toHaveLength(2)
  })
})
