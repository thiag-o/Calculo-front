import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CAP_ID, cap, json, page, renderScreen, simulateApi } from '../api/states.test-support';
import { StateDetail } from '.';

const SLOW = { timeout: 4000 };
const LENGTH = 10_000;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('filtro do extrato pela chave', () => {
  it('manda a chave de 3 partes de 10.000 caracteres inteira, sem cortar em 1.000 (D156)', async () => {
    const state = cap({
      key: [
        { name: 'cliente', type: 'text', scale: null },
        { name: 'produto', type: 'text', scale: null },
        { name: 'loja', type: 'text', scale: null },
      ],
    });
    const api = simulateApi();
    api.respond(`GET /v1/states/${CAP_ID}`, json(state));
    api.respond(`GET /v1/states/${CAP_ID}/statement`, page([]));
    api.respond(`GET /v1/states/${CAP_ID}/values`, page([]));
    const { user } = renderScreen(<StateDetail stateId={CAP_ID} />);

    const group = await screen.findByRole('group', { name: 'Filtrar o extrato pela chave' }, SLOW);
    const parts = { cliente: 'a'.repeat(LENGTH), produto: 'b'.repeat(LENGTH), loja: 'c'.repeat(LENGTH) };
    for (const [name, text] of Object.entries(parts)) {
      await user.click(within(group).getByRole('searchbox', { name }));
      await user.paste(text);
    }

    await waitFor(() => {
      const filtered = api.callsTo(`GET /v1/states/${CAP_ID}/statement`).map((call) => new URL(call.url).search).filter((search) => search.includes('aaaa'));
      expect(filtered.length).toBeGreaterThan(0);
      // The key goes as one parameter, a JSON with the three parts.
      const key = new URL(`https://x/?${filtered.at(-1)!.slice(1)}`).searchParams.get('key') ?? '';
      expect(JSON.parse(key)).toEqual(parts);
    }, SLOW);
  });
});
