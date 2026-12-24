export type PaymentSource = 'staff' | 'import' | 'assumed'
export type EmiStatus = 'upcoming' | 'due_today' | 'overdue' | 'received' | 'assumed'

/** S5: worked out from the date and the tick, never typed in. */
export function emiStatus(dueDate: string, paid: PaymentSource | null, today: string): EmiStatus {
  if (paid === 'assumed') return 'assumed'
  if (paid) return 'received'
  if (dueDate === today) return 'due_today'
  return dueDate < today ? 'overdue' : 'upcoming'
}

export const STATUS_LABEL: Record<EmiStatus, string> = {
  upcoming: 'Upcoming',
  due_today: 'Due today',
  overdue: 'Overdue',
  received: 'Received',
  assumed: 'Assumed paid'
}
