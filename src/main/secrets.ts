import { safeStorage } from 'electron'
import type { Db } from './db/connection'
import { getSetting, setSetting } from './db/settings'

// Provider keys, encrypted by Windows for this user (C2). The plain key never reaches the
// database, the logs or the window.

export type KeyName = 'fast2sms' | 'meta' | 'anthropic' | 'gemini'

export function saveKey(db: Db, name: KeyName, value: string): void {
  if (!value) return setSetting(db, `key_${name}`, '')
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('Windows cannot keep the key safe on this PC')
  }
  setSetting(db, `key_${name}`, safeStorage.encryptString(value).toString('base64'))
}

export function readKey(db: Db, name: KeyName): string | null {
  const v = getSetting(db, `key_${name}`)
  if (!v) return null
  try {
    return safeStorage.decryptString(Buffer.from(v, 'base64'))
  } catch {
    return null
  }
}
