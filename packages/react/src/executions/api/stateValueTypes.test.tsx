import { screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { json, renderScreen, simulateApi } from './executions.test-support';
import { useStateValueTypes, type StateValueType } from './state';

const STATE_ID = '8e9f0a1b-2c3d-4e5f-8a6b-7c8d9e0f1a01';
const seen: ReadonlyMap<string, StateValueType>[] = [];

afterEach(() => {
  seen.length = 0;
  vi.unstubAllGlobals();
});

/** Asks for the type of the state with a new array on every render, as the callers do (`nodes.map(...)`). */
function Probe() {
  const [renders, setRenders] = useState(0);
  const types = useStateValueTypes([STATE_ID].map((id) => id));
  seen.push(types);
  return (
    <button type="button" onClick={() => setRenders(renders + 1)}>
      {`Tipo ${types.get(STATE_ID)?.type ?? 'desconhecido'}`}
    </button>
  );
}

describe('Tipos dos estados de uma execução', () => {
  it('devolve o mesmo mapa enquanto nada mudou, para o useMemo de quem usa não refazer a conta a cada render', async () => {
    const api = simulateApi();
    api.respond(`GET /v1/states/${STATE_ID}`, json({ id: STATE_ID, value_type: 'decimal', scale: 2 }));
    const { user } = renderScreen(<Probe />);

    const button = await screen.findByRole('button', { name: 'Tipo decimal' }, { timeout: 4000 });
    const before = seen.length;
    await user.click(button);
    await user.click(button);
    await waitFor(() => expect(seen.length).toBeGreaterThanOrEqual(before + 2));
    expect(new Set(seen.slice(-3)).size).toBe(1);
    expect(seen.at(-1)?.get(STATE_ID)).toEqual({ type: 'decimal', scale: 2 });
  });
});
