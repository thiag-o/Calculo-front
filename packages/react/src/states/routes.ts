// The routes of the Estados screen (E9-30), for the module: `/states` (the list), `/states/:id` (the screen of a state) and
// `/states/:id/cascades/:cascadeId` (a cascade simulation, F164).

/** Path of the Estados screen in the module, without the leading slash. */
export const STATES_PATH = 'states';
const CASCADES_SEGMENT = 'cascades';

/** Where the Estados screen is: the list, a state, or a cascade simulation of a state. */
export type StatesLocation =
  | { view: 'list' }
  | { view: 'detail'; id: string }
  | { view: 'cascade'; id: string; cascadeId: string };

/** `decodeURIComponent` that does not throw on a malformed address (`%zz`): the id stays as typed and the API answers "not found". */
function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Reads the location from the module address (`/states`, `/states/:id`, `/states/:id/cascades/:cascadeId`). */
export function statesLocation(pathname: string): StatesLocation {
  const [, , id, segment, cascadeId] = pathname.split('/');
  if (!id) return { view: 'list' };
  if (segment === CASCADES_SEGMENT && cascadeId) return { view: 'cascade', id: safeDecode(id), cascadeId: safeDecode(cascadeId) };
  return { view: 'detail', id: safeDecode(id) };
}

/** The module address of a location. */
export function statesPath(location: StatesLocation): string {
  if (location.view === 'list') return `/${STATES_PATH}`;
  const base = `/${STATES_PATH}/${encodeURIComponent(location.id)}`;
  if (location.view === 'cascade') return `${base}/${CASCADES_SEGMENT}/${encodeURIComponent(location.cascadeId)}`;
  return base;
}
