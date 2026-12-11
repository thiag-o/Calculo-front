// Vertical "states" (ADR 0003).
// States: current value, statement, adjustment with reason and cascade simulation.
// This file is the vertical's public interface; the rest of the folder is private.

// The whole screen (E9-27, E9-30): the list and the screen of each state, bound to the module routes, and the routes.
export { States } from './States';
export type { StatesProps } from './States';
export { STATES_PATH, statesLocation, statesPath } from './routes';
export type { StatesLocation } from './routes';

// The search of the address that opens the screen of a state on a cascade simulation (`?cascade=<id>`) or on a key
// (`?key=<JSON>`), and its reading (E11-24, ADR 0097): the module builds it, the screen reads it.
export { readStateAddress, stateSearch } from './detail';

// Each part, standalone.
export { StateList } from './list';
export type { StateListProps } from './list';
export { StateDetail } from './detail';
export type { StateDetailProps } from './detail';

// The permissions and the cache keys (`['states', 'list', filter]`, `['states', id]` and, under it, `values`, `statement`
// and `applications`), with the queries.
export {
  SIMULATIONS_RUN_PERMISSION,
  STATES_ADJUST_PERMISSION,
  STATES_KEY,
  STATES_VIEW_PERMISSION,
  STATE_LISTS_KEY,
  stateApplicationsKey,
  stateKey,
  stateListKey,
  stateValuesKey,
  statementKey,
  useStateApplications,
  useStateDetail,
  useStateList,
  useStateValues,
  useStatement,
} from './api';
export type { State, StateApplication, StateListFilter, StateValue, StatementFilter, StatementLine } from './api';
