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
}

export function makeHandlers(ctx: Context): Handlers {
  const { db } = ctx
  const today = (): string => indiaDate(ctx.now())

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
    }
  }
}
