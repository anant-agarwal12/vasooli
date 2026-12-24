import type { Db } from './connection'
import { getSetting, setSetting } from './settings'
import { DEFAULT_SETUP, sendingSetupSchema, type SendingSetup } from '../../shared/schemas'

export function getSendingSetup(db: Db): SendingSetup {
  const raw = getSetting(db, 'sending_setup')
  if (!raw) return DEFAULT_SETUP
  const parsed = sendingSetupSchema.safeParse({ ...DEFAULT_SETUP, ...JSON.parse(raw) })
  return parsed.success ? parsed.data : DEFAULT_SETUP
}

export function saveSendingSetup(db: Db, s: SendingSetup): void {
  setSetting(db, 'sending_setup', JSON.stringify(s))
}
