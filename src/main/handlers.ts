import type { Db } from './db/connection'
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
import { getMode, heldCount, pausedReason, type SchedulerDeps } from './services/scheduler'
import { setSetting, audit } from './db/settings'
import { indiaMinutes } from '../core/dates'
import type { MessageRow, TestNumber } from '../shared/types'
import { autoMatch, FIELDS, type Mapping } from '../core/columns'
import { indiaDate } from '../core/dates'
import type { Handlers } from './ipc'

export type Context = {
  db: Db
  /** The only clock the main process uses, so tests can fake it. */
  now: () => Date
  previousStart: string | null
  /** Called after anything that may change who gets a reminder today. */
  changed: () => void
  scheduler: SchedulerDeps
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
  let lastPreview: ReturnType<typeof previewImport> | null = null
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
      held: heldCount(ctx.scheduler),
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
    'company.save': (c) => saveCompany(db, c),
    'assetTypes.get': () => getAssetTypes(db),
    'assetTypes.save': (list) => saveAssetTypes(db, list),

    'customers.list': ({ q }) => listCustomers(db, q),
    'customers.get': ({ id }) => {
      const customer = getCustomer(db, id)
      if (!customer) throw new Error('Customer not found')
      const messages = db
        .prepare(
          `SELECT m.id, a.customer_id AS customerId, m.recipient_name AS name, m.mobile, m.kind, m.channel,
                  m.sender_id AS senderId, m.body, m.status, m.error, m.for_date AS forDate,
                  m.created_at AS createdAt, m.sent_at AS sentAt, m.attempts
           FROM messages m JOIN agreements a ON a.id = m.agreement_id
           WHERE a.customer_id = ? ORDER BY m.id DESC LIMIT 50`
        )
        .all(id) as MessageRow[]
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
      const file = await ctx.openFile()
      if (!file) return null
      sheet = readSheet(file.data, file.name)
      lastPreview = null
      const remembered = rememberedMapping(db, sheet.headers)
      return {
        fileName: sheet.fileName,
        headers: sheet.headers,
        sample: sheet.sample,
        mapping: remembered ?? autoMatch(sheet.headers),
        remembered: !!remembered,
        rowCount: sheet.rows.filter((r) => r.length).length
      }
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
      templates: getTemplates(db).map(({ kind, channel, body }) => ({ kind, channel, body })),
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
    'messages.list': ({ date, status, q }) => {
      const term = q.trim()
      return db
        .prepare(
          `SELECT m.id, a.customer_id AS customerId, m.recipient_name AS name, m.mobile, m.kind, m.channel,
                  m.sender_id AS senderId, m.body, m.status, m.error, m.for_date AS forDate,
                  m.created_at AS createdAt, m.sent_at AS sentAt, m.attempts
           FROM messages m LEFT JOIN agreements a ON a.id = m.agreement_id
           WHERE (? = '' OR m.for_date = ?) AND (? = '' OR m.status = ?)
             AND (? = '' OR m.recipient_name LIKE '%' || ? || '%' OR m.mobile LIKE '%' || ? || '%')
           ORDER BY m.id DESC LIMIT 1000`
        )
        .all(
          date,
          date,
          status,
          status,
          term,
          term,
          term.replace(/\D/g, '') || term
        ) as MessageRow[]
    },
    'messages.retry': ({ id }) => {
      const m = db
        .prepare('SELECT status, for_date AS forDate FROM messages WHERE id = ?')
        .get(id) as { status: string; forDate: string } | undefined
      if (!m || !['failed', 'check_needed'].includes(m.status)) {
        throw new Error('Only failed messages or ones that need checking can be sent again')
      }
      if (m.forDate !== today() || indiaMinutes(ctx.now()) >= 19 * 60) {
        throw new Error("Only today's messages can be sent again, before 7 pm")
      }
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

    'templates.save': ({ kind, channel, body }) => {
      if (kind === 'overdue' && channel === 'whatsapp') {
        throw new Error('Overdue reminders never go by WhatsApp')
      }
      const unknown = variableNames(body).filter((v) => !KNOWN_VARIABLES.has(v))
      if (unknown.length) throw new Error(`Unknown word in braces: {${unknown[0]}}`)
      saveTemplateBody(db, kind, channel, body, variableNames(body).join(','))
      ctx.changed()
    }
  }
}
