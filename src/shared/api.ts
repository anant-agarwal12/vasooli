import { z } from 'zod'
import {
  agreementSchema,
  assetTypesSchema,
  companySchema,
  customerSchema,
  type AssetType,
  type Company
} from './schemas'
import type { AgreementView, CustomerDetail, CustomerRow, SchedulePreview } from './types'

const id = z.object({ id: z.number().int().positive() })

/**
 * Every call the window can make to the main process.
 * `inputs` holds the Zod check for each call's input; `ApiOutputs` holds what it returns.
 * The main process checks every input against `inputs` before running the call.
 */
export const inputs = {
  'app.info': z.void(),
  'company.get': z.void(),
  'company.save': companySchema,
  'assetTypes.get': z.void(),
  'assetTypes.save': assetTypesSchema,
  'customers.list': z.object({ q: z.string().max(100) }),
  'customers.get': id,
  'customers.save': customerSchema,
  'customers.pause': z.object({ id: z.number().int().positive(), paused: z.boolean() }),
  'agreements.preview': agreementSchema,
  'agreements.create': agreementSchema,
  'agreements.update': agreementSchema.extend({ id: z.number().int().positive() })
}

export type SendMode = 'simulate' | 'test' | 'live'
export type AppInfo = { mode: SendMode; previousStart: string | null; today: string }

export type ApiOutputs = {
  'app.info': AppInfo
  'company.get': Company
  'company.save': void
  'assetTypes.get': AssetType[]
  'assetTypes.save': void
  'customers.list': CustomerRow[]
  'customers.get': CustomerDetail
  'customers.save': { id: number }
  'customers.pause': void
  'agreements.preview': SchedulePreview
  'agreements.create': { id: number }
  'agreements.update': void
}

export type Method = keyof typeof inputs
export type ApiIn<M extends Method> = z.input<(typeof inputs)[M]>
export type ApiParsed<M extends Method> = z.output<(typeof inputs)[M]>
export type ApiOut<M extends Method> = ApiOutputs[M]
export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string }

/** What the preload script puts on `window.api`. */
export type Bridge = {
  call(method: string, input: unknown): Promise<ApiResult<unknown>>
  onChanged(listener: () => void): () => void
}

export type { AgreementView }
