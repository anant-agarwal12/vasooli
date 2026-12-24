import type { Db } from './connection'
import type { AssetType } from '../../shared/schemas'

export function getSetting(db: Db, key: string): string | null {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as
    { value: string } | undefined
  return row ? row.value : null
}

export function setSetting(db: Db, key: string, value: string): void {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, value)
}

const DEFAULT_ASSET_TYPES: AssetType[] = [
  { name: 'Vehicle', vehicle: true },
  { name: 'Car', vehicle: true },
  { name: 'Two-wheeler', vehicle: true },
  { name: 'Truck', vehicle: true },
  { name: 'Tractor', vehicle: true },
  { name: 'Other', vehicle: false }
]

export function getAssetTypes(db: Db): AssetType[] {
  const raw = getSetting(db, 'asset_types')
  return raw ? (JSON.parse(raw) as AssetType[]) : DEFAULT_ASSET_TYPES
}

export function saveAssetTypes(db: Db, list: AssetType[]): void {
  setSetting(db, 'asset_types', JSON.stringify(list))
}

/** Records an important action. Never put full mobile numbers or keys in `details`. */
export function audit(db: Db, action: string, details = ''): void {
  db.prepare('INSERT INTO audit_log (action, details) VALUES (?, ?)').run(action, details)
}
