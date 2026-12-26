import { useCallback, useEffect, useRef, useState } from 'react'

/** A short "Saved" note next to a button that fades after a few seconds. */
export function useFlash(): [string | null, (text: string) => void] {
  const [text, setText] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const flash = useCallback((t: string) => {
    setText(t)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setText(null), 2600)
  }, [])
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return [text, flash]
}

/**
 * Asks before something that cannot be taken back, in the page instead of the browser's
 * own box. Cancel has the focus, so Enter never confirms by accident.
 */
export function confirmDialog(o: {
  title: string
  text: string
  confirm: string
  danger?: boolean
}): Promise<boolean> {
  return new Promise((resolve) => {
    const d = document.createElement('dialog')
    d.className = 'confirm'
    const form = document.createElement('form')
    form.method = 'dialog'
    const h = document.createElement('h2')
    h.textContent = o.title
    const p = document.createElement('p')
    p.textContent = o.text
    const actions = document.createElement('div')
    actions.className = 'actions'
    const yes = document.createElement('button')
    yes.value = 'yes'
    yes.className = o.danger ? 'danger' : 'primary'
    yes.textContent = o.confirm
    const no = document.createElement('button')
    no.value = 'no'
    no.textContent = 'Cancel'
    no.autofocus = true
    actions.append(yes, no)
    form.append(h, p, actions)
    d.append(form)
    d.addEventListener('close', () => {
      resolve(d.returnValue === 'yes')
      d.remove()
    })
    document.body.append(d)
    d.showModal()
  })
}
