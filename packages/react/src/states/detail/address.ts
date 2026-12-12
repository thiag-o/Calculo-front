// What the address of the screen of a state says (E11-24): `/states/:id?cascade=<id>` opens the cascade simulation the
// reprocessing of an execution started, on the screen of the state (the module keeps `/states/:id/cascades/:cascadeId` for the
// simulations started on this screen). Read from the search of the module address, with `react-router`.
import { useLocation, useSearchParams } from 'react-router';

/** The name of the parameter that carries the cascade simulation to open. */
export const CASCADE_PARAM = 'cascade';

/** The name of the parameter that carries the key of a per-key state, as JSON (`?key={"cliente_id":"11"}`). */
export const KEY_PARAM = 'key';

/** What the address asks the screen to open. */
export interface StateAddress {
  cascadeId?: string;
  /** The key to simulate the cascade of; only a JSON object of texts, otherwise it is ignored. */
  key?: Record<string, string>;
}

/** The key of the address: a non-empty JSON object whose values are all texts; anything else is no key. */
function readKey(text: string | null): Record<string, string> | undefined {
  if (!text) return undefined;
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
    const entries = Object.entries(value);
    if (entries.length === 0 || !entries.every((entry): entry is [string, string] => typeof entry[1] === 'string')) return undefined;
    return Object.fromEntries(entries);
  } catch {
    return undefined;
  }
}

/** The key of the address when every part is one the state declares; a foreign part makes the whole key be ignored. */
export function keyOfState(key: Record<string, string> | undefined, parts: readonly { name: string }[]): Record<string, string> | undefined {
  if (!key || Object.keys(key).some((name) => !parts.some((part) => part.name === name))) return undefined;
  return key;
}

/** Reads the address from a search string (`?cascade=<id>`); an empty value is the same as none. */
export function readStateAddress(search: string): StateAddress {
  const params = new URLSearchParams(search);
  const cascadeId = params.get(CASCADE_PARAM);
  const key = readKey(params.get(KEY_PARAM));
  return { ...(cascadeId ? { cascadeId } : {}), ...(key ? { key } : {}) };
}

/** The search of the address that opens the screen of a state on a cascade simulation: `?cascade=<id>`. */
export function stateSearch(target: { cascadeId?: string; key?: Record<string, string> }): string {
  const params = new URLSearchParams();
  if (target.cascadeId) params.set(CASCADE_PARAM, target.cascadeId);
  if (target.key) params.set(KEY_PARAM, JSON.stringify(target.key));
  const text = params.toString();
  return text === '' ? '' : `?${text}`;
}

/** The address of the screen and the way to take the simulation out of it (the parameter, keeping the others). */
export interface StateAddressBinding {
  address: StateAddress;
  /** Whether the address has a `key` parameter at all (even one that is no valid key): it is taken out once it was read. */
  keyInAddress: boolean;
  /** Takes a parameter (`cascade` or `key`) out of the address, keeping the others. */
  clearParam: (name: string) => void;
}

/** The binding to the search of the module address. Inside a router only: `useSearchParams` throws without one. */
export function useRouterAddress(): StateAddressBinding {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  return {
    address: readStateAddress(params.toString()),
    keyInAddress: params.has(KEY_PARAM),
    clearParam: (name) =>
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          next.delete(name);
          return next;
        },
        // Keeps the `state` of the entry (where the person came from: "Voltar para a execução").
        { replace: true, state },
      ),
  };
}
