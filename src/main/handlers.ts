import { tx, type Db } from './db/connection'
import { getSetting, getAssetTypes, saveAssetTypes } from './db/settings'
import { getCompany, saveCompany } from './db/company'
import {
  getCustomer,
  insertCustomer,
  listCustomers,
  setPaused,
  updateCustomer
} from './db/customers'
import { getCustomerAgreements } from './db/agreements'
import { createAgreement, previewSchedule, updateAgreement } from './services/agreements'
import {
  blankSheet,
  confirmImport,
  previewImport,
  readSheet,
  rejectedSheet,
  rememberedMapping,
  isSavedLayout,
  listLayouts,
  forgetLayout,
  type Sheet
} from './services/import'
import { listOldDues, markBehind } from './services/oldDues'
import { tickReceived, undoPayment } from './services/payments'
import { previewWeek } from './services/reminders'
import { thisMonth } from './services/thisMonth'
import {
  getReminderSettings,
  getTemplates,
  saveReminderSettings,
  saveTemplateBody
} from './db/reminders'
import { variableNames } from '../core/templates'
import { getMode, pausedReason, sendNow, waiting, type SchedulerDeps } from './services/scheduler'
import {
  customerMessages,
  exportName,
  listMessages,
  messagesSheet,
  monthSheet
} from './services/messages'
import { getSendingSetup, saveSendingSetup } from './db/sendingSetup'
import { defaultTemplates, languageOf, render, variablesFor } from '../core/templates'
import { setSetting, audit } from './db/settings'
import { indiaMinutes } from '../core/dates'
import type { SheetInfo, TestNumber } from '../shared/types'
import { matchSheet, FIELDS, type Mapping } from '../core/columns'
import { indiaDate } from '../core/dates'
import type { Handlers } from './ipc'
import type { KeyName } from './secrets'

export type Context = {
  db: Db
  /** The only clock the main process uses, so tests can fake it. */
  now: () => Date
  previousStart: string | null
  /** Called after anything that may change who gets a reminder today. */
  changed: () => void
  scheduler: SchedulerDeps
  /** Keys are encrypted by Windows; the window can only save them or see that one is saved. */
  saveKey: (name: KeyName, value: string) => void
  hasKey: (name: KeyName) => boolean
  /** One AI call that matches a new layout's columns. Reads the saved key itself. */
  aiMatch: (headers: string[], rows: unknown[][]) => Promise<{ mapping: Mapping; fields: string[] }>
  backups: {
    list: () => { name: string; size: number; modified: string }[]
    now: () => void
    restore: (name: string) => Promise<void>
  }
  openFile: () => Promise<{ name: string; data: Uint8Array } | null>
  saveFile: (defaultName: string, data: Uint8Array) => Promise<boolean>
}

const KNOWN = new Set<string>(FIELDS.map((f) => f.key))
const KNOWN_VARIABLES = new Set([
  'customer_name',
  'emi_amount',
  'overdue_amount',
  'asset',
  'due_date',
  'company_name',
  'company_phone',
  'grievance_contact'
])
const toMapping = (m: Record<string, number | null>): Mapping =>
  Object.fromEntries(Object.entries(m).filter(([k]) => KNOWN.has(k))) as Mapping

export function makeHandlers(ctx: Context): Handlers {
  const { db } = ctx
  const today = (): string => indiaDate(ctx.now())
  // The sheet being imported stays in the main process; the window only sees a summary.
  let sheet: Sheet | null = null
  let file: { name: string; data: Uint8Array } | null = null
  let lastPreview: ReturnType<typeof previewImport> | null = null
  const openSheet = (choice?: { sheet: string; headerRow: number }): SheetInfo => {
    if (!file) throw new Error('Choose the file again')
    sheet = readSheet(file.data, file.name, choice, (h) => isSavedLayout(db, h))
    lastPreview = null
    const remembered = rememberedMapping(db, sheet.headers)
    const anySaved = !!db.prepare('SELECT 1 FROM import_mappings LIMIT 1').get()
    const match = matchSheet(sheet.headers, sheet.rows)
    return {
      fileName: sheet.fileName,
      sheetNames: sheet.sheetNames,
      sheetName: sheet.sheetName,
      headerRow: sheet.headerRow,
      headers: sheet.headers,
      sample: sheet.sample,
      mapping: remembered ?? match.mapping,
      guessed: remembered ? [] : match.guessed,
      remembered: !!remembered,
      layout: remembered ? 'saved' : anySaved ? 'changed' : 'new',
      aiKey: ctx.hasKey('gemini') || ctx.hasKey('anthropic'),
      rowCount: sheet.rows.filter((r) => r.length).length
    }
  }
  const needSheet = (): Sheet => {
    if (!sheet) throw new Error('Choose a file first')
    return sheet
  }

  return {
    'app.info': () => ({
      mode: getMode(db),
      previousStart: ctx.previousStart,
      today: today(),
      paused: pausedReason(db),
      lastRunAt: getSetting(db, 'last_run_date') === today() ? getSetting(db, 'last_run_at') : null,
      sendTime: getReminderSettings(db).sendTime,
      waiting: waiting(ctx.scheduler),
      needsSetup: !getCompany(db).name,
      companyName: getCompany(db).name,
      today_counts: Object.fromEntries(
        (
          db
            .prepare(
              'SELECT status, count(*) AS n FROM messages WHERE for_date = ? GROUP BY status'
            )
            .all(today()) as { status: string; n: number }[]
        ).map((r) => [r.status, r.n])
      )
    }),
    'company.get': () => getCompany(db),
    'company.save': (c) => {
      saveCompany(db, c)
      ctx.changed()
    },
    'assetTypes.get': () => getAssetTypes(db),
    'assetTypes.save': (list) => {
      saveAssetTypes(db, list)
      ctx.changed()
    },

    'customers.list': ({ q }) => listCustomers(db, q),
    'customers.get': ({ id }) => {
      const customer = getCustomer(db, id)
      if (!customer) throw new Error('Customer not found')
      const messages = customerMessages(db, id)
      return {
        today: today(),
        customer,
        agreements: getCustomerAgreements(db, id, today()),
        messages
      }
    },
    'customers.save': ({ id, ...c }) => {
      if (id) {
        if (!getCustomer(db, id)) throw new Error('Customer not found')
        updateCustomer(db, id, c)
        ctx.changed()
        return { id }
      }
      const newId = insertCustomer(db, c)
      ctx.changed()
      return { id: newId }
    },
    'customers.pause': ({ id, paused }) => {
      setPaused(db, id, paused)
      ctx.changed()
    },

    'agreements.preview': (a) => previewSchedule(a, today()),
    'agreements.create': (a) => {
      const id = createAgreement(db, a, today())
      ctx.changed()
      return { id }
    },
    'agreements.update': ({ id, ...a }) => {
      updateAgreement(db, id, a, today())
      ctx.changed()
    },

    'import.choose': async () => {
      const chosen = await ctx.openFile()
      if (!chosen) return null
      file = chosen
      return openSheet()
    },
    'import.reread': (choice) => {
      if (!file) throw new Error('Choose the file again')
      return openSheet(choice)
    },
    'import.aiMatch': async () => {
      const s = needSheet()
      const result = await ctx.aiMatch(s.headers, s.rows)
      // Staff may have chosen another file while the AI was thinking.
      if (sheet !== s) throw new Error('The file changed. Press Match with AI again.')
      audit(db, 'ai_match', `${result.fields.length} of ${s.headers.length} columns`)
      return result
    },
    'layouts.list': () => ({
      layouts: listLayouts(db),
      gemini: ctx.hasKey('gemini'),
      claude: ctx.hasKey('anthropic')
    }),
    'layouts.forget': ({ id }) => {
      forgetLayout(db, id)
      ctx.changed()
    },
    'import.preview': ({ mapping }) => {
      lastPreview = previewImport(db, needSheet(), toMapping(mapping), today())
      return lastPreview
    },
    'import.confirm': ({ mapping }) => {
      const result = confirmImport(db, needSheet(), toMapping(mapping), today())
      lastPreview = result
      ctx.changed()
      return result
    },
    'import.saveRejected': () => {
      if (!lastPreview) throw new Error('Preview the file first')
      return ctx.saveFile('rejected-rows.xlsx', rejectedSheet(needSheet(), lastPreview))
    },
    'import.blankSheet': () => ctx.saveFile('customers-blank.xlsx', blankSheet()),
    'oldDues.list': () => listOldDues(db),
    'oldDues.mark': ({ agreementId, behind }) => {
      markBehind(db, agreementId, behind, ctx.now())
      ctx.changed()
    },

    'month.list': () => ({ today: today(), rows: thisMonth(db, today()) }),
    'payments.tick': ({ installmentId, receivedOn }) => {
      tickReceived(db, installmentId, receivedOn ?? today())
      ctx.changed()
    },
    'payments.undo': ({ paymentId, reason }) => {
      undoPayment(db, paymentId, reason, ctx.now())
      ctx.changed()
    },

    'reminders.get': () => ({
      settings: getReminderSettings(db),
      language: getSetting(db, 'message_language') === 'hi' ? ('hi' as const) : ('en' as const),
      templates: getTemplates(db).map(({ kind, channel, body, providerTemplateId }) => ({
        kind,
        channel,
        body,
        providerTemplateId
      })),
      activeCustomers: (
        db
          .prepare(
            `SELECT count(DISTINCT c.id) AS n FROM customers c JOIN agreements a ON a.customer_id = c.id
             WHERE c.paused = 0 AND a.status = 'active' AND a.needs_check = 0`
          )
          .get() as { n: number }
      ).n
    }),
    'reminders.save': (s) => {
      saveReminderSettings(db, s)
      ctx.changed()
    },
    'reminders.preview': (s) => previewWeek(db, s, today()),
    'messages.list': (f) => listMessages(db, f),
    'messages.export': (f) =>
      ctx.saveFile(exportName('messages', today()), messagesSheet(listMessages(db, f))),
    'month.export': () =>
      ctx.saveFile(exportName('this-month', today()), monthSheet(thisMonth(db, today()))),
    'messages.retry': ({ id }) => {
      const m = db
        .prepare(
          `SELECT status, for_date AS forDate, channel, kind, mobile, agreement_id AS agreementId,
                  installment_ids AS installmentIds FROM messages WHERE id = ?`
        )
        .get(id) as
        | {
            status: string
            forDate: string
            channel: string
            kind: string
            mobile: string
            agreementId: number | null
            installmentIds: string
          }
        | undefined
      if (!m || !['failed', 'check_needed'].includes(m.status)) {
        throw new Error('Only failed messages or ones that need checking can be sent again')
      }
      if (m.forDate !== today() || indiaMinutes(ctx.now()) >= 19 * 60) {
        throw new Error("Only today's messages can be sent again, before 7 pm")
      }
      const backup =
        m.channel === 'whatsapp' &&
        db
          .prepare(
            `SELECT 1 FROM messages WHERE channel = 'sms' AND kind = ? AND for_date = ? AND mobile = ?
             AND agreement_id IS ? AND installment_ids = ? AND status <> 'cancelled'`
          )
          .get(m.kind, m.forDate, m.mobile, m.agreementId, m.installmentIds)
      if (backup) throw new Error('This reminder already went by SMS instead')
      db.prepare("UPDATE messages SET status = 'queued', error = NULL WHERE id = ?").run(id)
      audit(db, 'retry', String(id))
      ctx.changed()
    },
    'messages.markSent': ({ id }) => {
      const r = db
        .prepare(
          "UPDATE messages SET status = 'sent', error = 'Marked as sent by staff' WHERE id = ? AND status = 'check_needed'"
        )
        .run(id)
      if (r.changes !== 1) throw new Error('Only messages that need checking can be marked as sent')
      audit(db, 'mark_sent', String(id))
      ctx.changed()
    },
    'sending.now': async () => {
      const sent = await sendNow(ctx.scheduler)
      audit(db, 'send_now', `${sent} message(s)`)
      ctx.changed()
      return { sent, mode: getMode(db) }
    },
    'sending.pause': ({ paused }) => {
      setSetting(db, 'sending_paused', paused ? 'Paused by staff.' : '')
      audit(db, paused ? 'sending_paused' : 'sending_resumed', 'window')
      ctx.changed()
    },
    'mode.liveCount': () => {
      // Customers who get a real message today: already created, or still to be planned. Simulated ones are not real.
      const done = db
        .prepare(
          `SELECT DISTINCT a.customer_id AS id FROM messages m JOIN agreements a ON a.id = m.agreement_id
           WHERE m.for_date = ? AND m.status NOT IN ('cancelled', 'simulated')`
        )
        .all(today()) as { id: number }[]
      const people = new Set(done.map((r) => r.id))
      for (const item of previewWeek(db, getReminderSettings(db), today())[0].items)
        people.add(item.customerId)
      return { people: people.size }
    },
    'mode.set': ({ mode, confirm }) => {
      // The typed confirmation is checked here, not only in the window (M12).
      if (mode === 'live' && confirm.trim().toUpperCase() !== 'LIVE') {
        throw new Error('Type LIVE to switch to live sending')
      }
      setSetting(db, 'mode', mode)
      audit(db, 'mode', mode)
      ctx.changed()
    },
    'testNumbers.list': () =>
      db.prepare('SELECT id, name, mobile FROM test_numbers ORDER BY name').all() as TestNumber[],
    'testNumbers.add': ({ name, mobile }) => {
      db.prepare('INSERT OR IGNORE INTO test_numbers (name, mobile) VALUES (?, ?)').run(
        name,
        mobile
      )
      ctx.changed()
    },
    'testNumbers.remove': ({ id }) => {
      db.prepare('DELETE FROM test_numbers WHERE id = ?').run(id)
      ctx.changed()
    },

    'sending.getSetup': () => ({
      setup: getSendingSetup(db),
      keys: { fast2sms: ctx.hasKey('fast2sms'), meta: ctx.hasKey('meta') }
    }),
    'sending.saveSetup': (setup) => {
      saveSendingSetup(db, setup)
      audit(db, 'sending_setup', `${setup.whatsappProvider} sms:${setup.smsSenderId || '-'}`)
      ctx.changed()
    },
    'sending.saveKey': ({ name, value }) => {
      ctx.saveKey(name, value)
      audit(db, 'key_saved', name) // never the key itself
      ctx.changed()
    },
    'sending.test': ({ channel, testNumberId }) => {
      const t = db
        .prepare('SELECT name, mobile FROM test_numbers WHERE id = ?')
        .get(testNumberId) as { name: string; mobile: string } | undefined
      if (!t) throw new Error('Choose a test number first')
      const template = getTemplates(db).find((x) => x.kind === 'upcoming' && x.channel === channel)
      if (!template) throw new Error('The wording for this channel is missing')
      const vars = variablesFor(
        'upcoming',
        {
          customerName: t.name,
          vehicleNo: 'TEST',
          assetType: 'Test',
          dueDate: today(),
          amountPaise: 100
        },
        getCompany(db),
        languageOf(template.body)
      )
      db.prepare(
        `INSERT INTO messages (agreement_id, kind, channel, recipient_name, mobile, body, variables, status, for_date)
         VALUES (NULL, 'test', ?, ?, ?, ?, ?, 'queued', ?)`
      ).run(channel, t.name, t.mobile, render(template.body, vars), JSON.stringify(vars), today())
      audit(db, 'test_message', channel)
      ctx.changed()
    },
    'backup.list': () => ctx.backups.list(),
    'backup.now': () => {
      ctx.backups.now()
      ctx.changed()
    },
    'backup.restore': ({ name }) => ctx.backups.restore(name),

    'templates.save': ({ kind, channel, body, providerTemplateId }) => {
      if (kind === 'overdue' && channel === 'whatsapp') {
        throw new Error('Overdue reminders never go by WhatsApp')
      }
      const unknown = variableNames(body).filter((v) => !KNOWN_VARIABLES.has(v))
      if (unknown.length) throw new Error(`Unknown word in braces: {${unknown[0]}}`)
      saveTemplateBody(db, kind, channel, body, variableNames(body).join(','), providerTemplateId)
      ctx.changed()
    },
    'templates.setLanguage': ({ language }) => {
      // The approved template IDs belong to the old wording, so they are cleared with it.
      const words = defaultTemplates(language)
      tx(db, () => {
        for (const t of getTemplates(db)) {
          const body = words[t.kind]
          saveTemplateBody(db, t.kind, t.channel, body, variableNames(body).join(','), '')
        }
        setSetting(db, 'message_language', language)
      })
      audit(db, 'message_language', language)
      ctx.changed()
    }
  }
}
