import { tx, type Db } from '../db/connection'
import {
  countInstallments,
  getAgreement,
  insertAgreement,
  insertInstallments,
  insertPayment,
  updateAgreementRow,
  type ScheduleFields
} from '../db/agreements'
import { getCustomer } from '../db/customers'
import { getAssetTypes } from '../db/settings'
import { buildSchedule, countDueBefore, type Schedule } from '../../core/schedule'
import type { AgreementData } from '../../shared/schemas'
import type { SchedulePreview } from '../../shared/types'

export function scheduleFor(a: AgreementData): Schedule {
  return buildSchedule({
    startDate: a.startDate,
    endDate: a.endDate,
    tenureMonths: a.tenureMonths,
    dueDay: a.dueDay
  })
}

function fields(s: Schedule): ScheduleFields {
  return s.needsCheck
    ? {
        tenureMonths: s.tenureMonths,
        endDate: s.endDate,
        dueDay: s.dueDay,
        firstDueDate: null,
        needsCheck: true,
        checkReason: s.reason
      }
    : {
        tenureMonths: s.tenureMonths,
        endDate: s.endDate,
        dueDay: s.dueDay,
        firstDueDate: s.firstDueDate,
        needsCheck: false,
        checkReason: null
      }
}

export function previewSchedule(a: AgreementData, today: string): SchedulePreview {
  const s = scheduleFor(a)
  if (s.needsCheck) {
    return {
      needsCheck: true,
      reason: s.reason,
      count: 0,
      firstDueDate: null,
      lastDueDate: null,
      totalPaise: 0,
      dueBeforeToday: 0
    }
  }
  return {
    needsCheck: false,
    reason: null,
    count: s.dueDates.length,
    firstDueDate: s.firstDueDate,
    lastDueDate: s.dueDates[s.dueDates.length - 1],
    totalPaise: s.dueDates.length * a.emiPaise,
    dueBeforeToday: countDueBefore(s.dueDates, today)
  }
}

function checkVehicle(db: Db, a: AgreementData): void {
  const type = getAssetTypes(db).find((t) => t.name === a.assetType)
  if (type?.vehicle && !a.vehicleNo) throw new Error('Vehicle number: please fill this in')
}

/**
 * Creates the EMIs for an agreement. EMIs that fell due before today are "Assumed paid",
 * unless `paidCount` says fewer were paid. Only ever called when an agreement is first set up (I7).
 */
function setUpInstallments(
  db: Db,
  agreementId: number,
  a: AgreementData,
  dueDates: string[],
  today: string
): void {
  const ids = insertInstallments(db, agreementId, dueDates, a.emiPaise)
  const dueBefore = countDueBefore(dueDates, today)
  const paid = Math.min(a.paidCount ?? dueBefore, dueBefore)
  for (let i = 0; i < paid; i++) insertPayment(db, ids[i], a.emiPaise, null, 'assumed')
}

export function createAgreement(
  db: Db,
  a: AgreementData,
  today: string,
  source: 'manual' | 'import' = 'manual'
): number {
  if (!getCustomer(db, a.customerId)) throw new Error('Customer not found')
  checkVehicle(db, a)
  const s = scheduleFor(a)
  return tx(db, () => {
    const id = insertAgreement(db, a, fields(s), source)
    if (!s.needsCheck) setUpInstallments(db, id, a, s.dueDates, today)
    return id
  })
}

/**
 * Dates and amounts can change only while the agreement "needs checking" and has no EMIs yet.
 * After that, only the details that do not move the schedule can change.
 */
export function updateAgreement(db: Db, id: number, a: AgreementData, today: string): void {
  const old = getAgreement(db, id)
  if (!old) throw new Error('Agreement not found')
  checkVehicle(db, a)
  const hasEmis = countInstallments(db, id) > 0
  tx(db, () => {
    if (hasEmis) {
      const s = scheduleFor(a)
      const same =
        a.emiPaise === old.emiPaise &&
        a.startDate === old.startDate &&
        !s.needsCheck &&
        s.firstDueDate === old.firstDueDate &&
        s.tenureMonths === old.tenureMonths
      if (!same) {
        throw new Error(
          'The EMI dates and amount cannot be changed once EMIs are set up. Only the other details can change.'
        )
      }
      updateAgreementRow(db, id, a, fields(s))
      return
    }
    const s = scheduleFor(a)
    updateAgreementRow(db, id, a, fields(s))
    if (!s.needsCheck) setUpInstallments(db, id, a, s.dueDates, today)
  })
}
