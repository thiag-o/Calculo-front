// When "Ajustar valor" and "Simular cascata" show and why they are disabled (E9-28 and E9-29). The modal of the adjustment
// (F163, `states/adjustment/`) and the cascade dialog (F164, `states/cascade/`) are not wired yet: until then both buttons
// stay disabled with `NOT_WIRED_REASON`, after the reasons the plan already fixes.
import { SIMULATIONS_RUN_PERMISSION, STATES_ADJUST_PERMISSION, hasValue, shortExecutionId, type State } from '../api';

/** Until F163 and F164 wire the modal and the dialog. */
export const NOT_WIRED_REASON = 'Ainda não disponível.';
/** E9-28: the state has no value yet (global, or per key without any key). */
export const NO_VALUE_REASON = 'O estado ainda não tem valor: ele nasce na primeira execução.';

/** E9-28: "A execução 3f2a1c está aplicando este estado." */
export function lockReason(lock: NonNullable<State['lock']>): string {
  return `A execução ${shortExecutionId(lock.execution_id)} está aplicando este estado.`;
}

/** "Ajustar valor" shows only with `states.adjust` (E9-28). */
export function canAdjust(hasPermission: (code: string) => boolean): boolean {
  return hasPermission(STATES_ADJUST_PERMISSION);
}

/** "Simular cascata" takes `states.adjust` or `simulations.run`, the alternative requirements of the route (E9-29). */
export function canSimulateCascade(hasPermission: (code: string) => boolean): boolean {
  return hasPermission(STATES_ADJUST_PERMISSION) || hasPermission(SIMULATIONS_RUN_PERMISSION);
}

/** Why "Ajustar valor" of the state (global) or of a key is disabled: the lock, no value yet, or not wired yet. */
export function adjustReason(state: State): string {
  if (state.lock) return lockReason(state.lock);
  if (!hasValue(state)) return NO_VALUE_REASON;
  return NOT_WIRED_REASON;
}

/** Why "Simular cascata" is disabled: not wired yet (F164 decides its own rules in the dialog). */
export function cascadeReason(): string {
  return NOT_WIRED_REASON;
}
