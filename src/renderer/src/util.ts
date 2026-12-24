import { useCallback, useEffect, useState } from 'react'
import { formatDate } from '../../core/dates'
import { formatRupees } from '../../core/money'
import { showMobile } from '../../core/mobile'

export const rs = (paise: number): string => `₹${formatRupees(paise)}`
export const day = (date: string | null): string => (date ? formatDate(date) : '')
export const phone = (stored: string | null): string => (stored ? showMobile(stored) : '')

/**
 * Loads data from the main process. Reloads when `deps` change, when `reload` is called,
 * and when the main process says data changed.
 */
export function useLoad<T>(
  load: () => Promise<T>,
  deps: unknown[]
): [T | null, () => void, string | null] {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const reload = useCallback(() => setTick((t) => t + 1), [])
  const key = JSON.stringify(deps)
  useEffect(() => {
    let live = true
    load()
      .then((d) => {
        if (!live) return
        setData(d)
        setError(null)
      })
      .catch((e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for the caller's deps
  }, [key, tick])
  useEffect(() => window.api.onChanged(reload), [reload])
  return [data, reload, error]
}

/** Form state as plain strings, which is what inputs hold. */
export function useForm<T extends Record<string, string>>(
  initial: T
): [T, (k: keyof T) => (e: { target: { value: string } }) => void, (v: T) => void] {
  const [values, setValues] = useState(initial)
  const bind = (k: keyof T) => (e: { target: { value: string } }) =>
    setValues((v) => ({ ...v, [k]: e.target.value }))
  return [values, bind, setValues]
}
