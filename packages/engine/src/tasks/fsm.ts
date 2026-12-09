import { FokerError } from '@foker/core';
import type { NextAction, TaskState } from '@foker/schemas';
export const TRANSITIONS: Record<TaskState, readonly TaskState[]> = {
  PENDING: ['PLANNED', 'CANCELLED'],
  PLANNED: ['RUNNING', 'CANCELLED'],
  RUNNING: ['VALIDATING', 'CANCELLED'],
  // RUNNING: evidencia invalidada (el contenido cambió durante la validación) o validación interrumpida (FTIE-2).
  // VALIDATED: tareas con commit obligatorio (FTIE-4); el commit verificado es lo único que completa.
  VALIDATING: ['COMPLETED', 'VALIDATED', 'REJECTED', 'AWAITING_APPROVAL', 'BLOCKED', 'RUNNING'],
  REJECTED: ['RUNNING', 'FAILED', 'CANCELLED'],
  // RUNNING: aprobación invalidada porque el contenido, HEAD o la configuración cambiaron (FTIE-4).
  AWAITING_APPROVAL: ['COMPLETED', 'APPROVED', 'REJECTED', 'CANCELLED', 'RUNNING'],
  // FTIE-4: VALIDATED/APPROVED → COMPLETED solo con commit; RUNNING si el contenido, HEAD o la configuración
  // cambian antes del commit (la validación o la aprobación dejan de valer).
  VALIDATED: ['COMPLETED', 'RUNNING', 'CANCELLED'],
  APPROVED: ['COMPLETED', 'RUNNING', 'CANCELLED'],
  BLOCKED: ['RUNNING', 'CANCELLED'],
  COMPLETED: [],
  FAILED: [],
  CANCELLED: [],
};
export function assertTransition(from: TaskState, to: TaskState): void {
  if (!TRANSITIONS[from].includes(to)) throw new FokerError('FKR-TSK-002', `${from} → ${to} no permitido`);
}
export function nextAction(state: TaskState, attempt: number): NextAction {
  switch (state) {
    case 'COMPLETED':
      return 'done';
    case 'FAILED':
      return 'failed';
    case 'CANCELLED':
      return 'cancelled';
    case 'AWAITING_APPROVAL':
      return 'await_human_approval';
    case 'VALIDATED':
    case 'APPROVED':
      return 'commit';
    case 'BLOCKED':
      return 'blocked_contact_human';
    case 'REJECTED':
      return 'fix_and_resubmit';
    default:
      return attempt > 1 ? 'fix_and_resubmit' : 'work_and_submit';
  }
}
