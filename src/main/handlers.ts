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
import { autoMatch, FIELDS, type Mapping } from '../core/columns'
import { indiaDate } from '../core/dates'
import type { Handlers } from './ipc'
import type { SendMode } from '../shared/api'

export type Context = {
  db: Db
  /** The only clock the main process uses, so tests can fake it. */
  now: () => Date
  previousStart: string | null
  /** Called after anything that may change who gets a reminder today. */
  changed: () => void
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
      mode: (getSetting(db, 'mode') ?? 'simulate') as SendMode,
      previousStart: ctx.previousStart,
      today: today()
    }),
    'company.get': () => getCompany(db),
    'company.save': (c) => saveCompany(db, c),
    'assetTypes.get': () => getAssetTypes(db),
    'assetTypes.save': (list) => saveAssetTypes(db, list),

    'customers.list': ({ q }) => listCustomers(db, q),
    'customers.get': ({ id }) => {
      const customer = getCustomer(db, id)
      if (!customer) throw new Error('Customer not found')
      return { today: today(), customer, agreements: getCustomerAgreements(db, id, today()) }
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
