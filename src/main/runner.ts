import { gateOpen, processQueue, replan, runTick, type SchedulerDeps } from './services/scheduler'

/**
 * Runs the timer and the queue without overlap: a slow send never runs into the next minute's
 * tick. Re-planning is synchronous, so it can run at any time; it only adds what is new.
 */
export function makeRunner(
  deps: SchedulerDeps,
  after: () => void
): { tick: () => void; changed: () => void } {
  let busy = false
  let again = false
  const run = (work: () => Promise<void>): void => {
    if (busy) {
      again = true
      return
    }
    busy = true
    work()
      .catch((e: Error) => deps.log?.(`[timer] ${e.message}`))
      .finally(() => {
        busy = false
        after()
        if (again) {
          again = false
          run(() => processQueue(deps))
        }
      })
  }
  return {
    tick: () => run(() => runTick(deps)),
    changed: () => {
      try {
        replan(deps)
      } catch (e) {
        deps.log?.(`[plan] ${(e as Error).message}`)
      }
      after() // refresh the window now, even while a long send run is going
      if (gateOpen(deps.db, deps.now())) run(() => processQueue(deps))
    }
  }
}
