// When "Ajustar valor" and "Simular cascata" show and why they are disabled (E9-28 and E9-29). "Ajustar valor" opens the modal of
// `states/adjustment/` (F163); "Simular cascata" opens the dialog of `states/cascade/` (F164).
import { SIMULATIONS_RUN_PERMISSION, STATES_ADJUST_PERMISSION, hasValue, shortExecutionId, type State } from '../api';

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

/** Why "Ajustar valor" of the state (global) or of a key is disabled: the lock or no value yet; `undefined` when it is enabled. */
export function adjustReason(state: State): string | undefined {
  if (state.lock) return lockReason(state.lock);
  if (!hasValue(state)) return NO_VALUE_REASON;
  return undefined;
}

/**
 * Why **Ajustar valor** of a cascade simulation is disabled: the lock; a global state still without a value. A key with no value
 * is not a reason here: the cascade of a reprocessing proposes the first value of the key (the adjustment goes with version 0 and
 * the id of the simulation), even when the state has no key at all yet.
 */
export function cascadeAdjustReason(state: State): string | undefined {
  if (state.lock) return lockReason(state.lock);
  if (state.key.length === 0 && !hasValue(state)) return NO_VALUE_REASON;
  return undefined;
}

/**
 * Why "Simular cascata" is disabled: the state has no value yet, so no execution applied it to start from; `undefined` when it
 * is enabled. The lock does not stop it: the simulation writes nothing in the state.
 */
export function cascadeReason(state: State): string | undefined {
  return hasValue(state) ? undefined : NO_VALUE_REASON;
}
