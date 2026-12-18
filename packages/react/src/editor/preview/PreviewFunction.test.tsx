import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { DRAFT_WITHOUT_BATCH_SOURCE, PREVIEW_ROUTE, renderTab, simulateApi, type SimulatedApi } from './preview.test-support';

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const REASON = 'Um workflow função não tem fonte de registros. Use Calcular com as entradas.';

function functionDraft(): Schemas['Draft'] {
  const draft = structuredClone(DRAFT_WITHOUT_BATCH_SOURCE);
  draft.definition.kind = 'function';
  return draft;
}

describe('aba Prévia de um workflow função', () => {
  it('Rodar prévia vem desabilitada com o motivo, e nada é enviado', async () => {
    const { user } = renderTab({ draft: functionDraft() });

    const run = screen.getByRole('button', { name: 'Rodar prévia' });
    expect(run).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText(REASON)).toBeInTheDocument();
    await user.click(run);
    expect(api.bodiesTo(PREVIEW_ROUTE)).toEqual([]);
    expect(screen.getByText('Nenhuma prévia ainda')).toBeInTheDocument();
  });

  it('o motivo da função vale também com problemas no rascunho', () => {
    const draft = functionDraft();
    draft.problems = [{ code: 'function_without_output', message: 'A função precisa de uma saída.', path: 'root.output', node_id: null, start: null, end: null, suggestion: null }];
    renderTab({ draft });

    expect(screen.getByRole('button', { name: 'Rodar prévia' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText(REASON)).toBeInTheDocument();
  });

  it('o workflow de lote segue habilitado', () => {
    renderTab();
    expect(screen.getByRole('button', { name: 'Rodar prévia' })).not.toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByText(REASON)).not.toBeInTheDocument();
  });
});
