import type { ReactNode } from 'react'
import { STATUS_LABEL, type EmiStatus } from '../../core/status'

export function Field(props: {
  label: string
  hint?: string
  children: ReactNode
}): React.JSX.Element {
  return (
    <label className="field">
      <span>{props.label}</span>
      {props.children}
      {props.hint && <small className="muted">{props.hint}</small>}
    </label>
  )
}

export function Status({ status }: { status: EmiStatus }): React.JSX.Element {
  return <span className={`pill ${status}`}>{STATUS_LABEL[status]}</span>
}

export function ErrorText({ text }: { text: string | null }): React.JSX.Element | null {
  return text ? <p className="error">{text}</p> : null
}
