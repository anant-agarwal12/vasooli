import { useState } from 'react'
import { call } from '../api'
import { ErrorText, Field } from '../ui'
import { phone, useForm } from '../util'
import type { Customer } from '../../../shared/types'

export function CustomerForm(props: {
  customer?: Customer
  onSaved: (id: number) => void
  onCancel: () => void
}): React.JSX.Element {
  const c = props.customer
  const [v, bind] = useForm({
    name: c?.name ?? '',
    mobile: c ? phone(c.mobile) : '',
    altMobile: c?.altMobile ? phone(c.altMobile) : '',
    address: c?.address ?? '',
    notes: c?.notes ?? ''
  })
  const [error, setError] = useState<string | null>(null)

  const save = (e: React.FormEvent): void => {
    e.preventDefault()
    call('customers.save', { ...v, id: c?.id })
      .then((r) => props.onSaved(r.id))
      .catch((err: Error) => setError(err.message))
  }

  return (
    <form className="card form" onSubmit={save}>
      <h2>{c ? 'Edit customer' : 'New customer'}</h2>
      <div className="grid">
        <Field label="Name">
          <input autoFocus value={v.name} onChange={bind('name')} />
        </Field>
        <Field label="Mobile">
          <input value={v.mobile} onChange={bind('mobile')} placeholder="98765 43210" />
        </Field>
        <Field label="Second mobile (optional)">
          <input value={v.altMobile} onChange={bind('altMobile')} />
        </Field>
        <Field label="Address (optional)">
          <input value={v.address} onChange={bind('address')} />
        </Field>
      </div>
      <Field label="Notes (optional)">
        <textarea rows={2} value={v.notes} onChange={bind('notes')} />
      </Field>
      <ErrorText text={error} />
      <div className="actions">
        <button className="primary" type="submit">
          Save
        </button>
        <button type="button" onClick={props.onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}
