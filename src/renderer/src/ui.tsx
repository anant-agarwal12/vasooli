import { useId, type ReactNode } from 'react'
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

/**
 * One setting: its name and a plain explanation on the left, the control on the right.
 * Pass a function to get an id for the input, so the name becomes its label.
 */
export function SettingRow(props: {
  label: string
  hint?: ReactNode
  children: ReactNode | ((id: string) => ReactNode)
}): React.JSX.Element {
  const id = useId()
  const labelled = typeof props.children === 'function'
  return (
    <div
      className="setrow"
      role={labelled ? undefined : 'group'}
      aria-labelledby={labelled ? undefined : `${id}-l`}
    >
      <div className="setrow-text">
        {labelled ? (
          <label id={`${id}-l`} htmlFor={id} className="setrow-label">
            {props.label}
          </label>
        ) : (
          <span id={`${id}-l`} className="setrow-label">
            {props.label}
          </span>
        )}
        {props.hint && <p className="setrow-hint">{props.hint}</p>}
      </div>
      <div className="setrow-control">
        {typeof props.children === 'function' ? props.children(id) : props.children}
      </div>
    </div>
  )
}

/** A settings card: a title and one line on what it is for, then its rows. */
export function SettingCard(props: {
  title: string
  lead?: ReactNode
  children: ReactNode
  foot?: ReactNode
  as?: 'section' | 'form'
  onSubmit?: (e: React.FormEvent) => void
}): React.JSX.Element {
  const Tag = props.as ?? 'section'
  return (
    <Tag className="card setcard" onSubmit={props.onSubmit}>
      <div className="setcard-head">
        <h2>{props.title}</h2>
        {props.lead && <p className="muted">{props.lead}</p>}
      </div>
      <div className="setrows">{props.children}</div>
      {props.foot && <div className="setcard-foot">{props.foot}</div>}
    </Tag>
  )
}

export function Status({ status }: { status: EmiStatus }): React.JSX.Element {
  return <span className={`pill ${status}`}>{STATUS_LABEL[status]}</span>
}

export function ErrorText({ text }: { text: string | null }): React.JSX.Element | null {
  return text ? <p className="error">{text}</p> : null
}

// One drawn icon set: 24px grid, round 1.75 strokes, colour from the text around it.
const PATHS = {
  month:
    'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  customers:
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
  import: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
  messages: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  settings: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
  check: 'M20 6 9 17l-5-5',
  back: 'M19 12H5M12 19l-7-7 7-7',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  alert:
    'M12 9v4M12 17h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z',
  plus: 'M12 5v14M5 12h14',
  spark: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 17v4M17 19h4',
  send: 'M22 2L11 13M22 2l-7 20-4-9-9-4z'
}
export type IconName = keyof typeof PATHS

export function Icon({ name }: { name: IconName }): React.JSX.Element {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  )
}

export function Flash({ text }: { text: string | null }): React.JSX.Element {
  return (
    <span className="flash" role="status">
      {text && (
        <>
          <Icon name="check" />
          {text}
        </>
      )}
    </span>
  )
}
