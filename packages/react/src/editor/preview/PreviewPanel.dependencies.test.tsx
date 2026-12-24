// "Prévia" with a workflow that uses the result of another (E13-47, E13-48).
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { MISSING_MESSAGE, missingResultResponse } from '../dependencies/missing-result/missing-result.test-support';
import { PREVIEW, PREVIEW_ROUTE, json, problem, renderTab, session, simulateApi, testQueryClient, type SimulatedApi } from './preview.test-support';

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function runAs(extra: readonly string[] = []) {
  const value = { ...session(), permissions: ['workflows.view', 'workflows.edit', ...extra] };
  api.respond('GET /v1/session', json(value));
  const queryClient = testQueryClient();
  queryClient.setQueryData(['session'], value);
  const { user } = renderTab({ queryClient });
  await user.click(screen.getByRole('button', { name: 'Rodar prévia' }));
  return user;
}

describe('aba Prévia sem o resultado da origem', () => {
  beforeEach(() => api.respond(PREVIEW_ROUTE, missingResultResponse()));

  it('mostra a mensagem da API, a origem, a versão e o período, com Simular', async () => {
    await runAs(['simulations.run']);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Não foi possível rodar a prévia');
    expect(alert).toHaveTextContent(MISSING_MESSAGE);
    expect(alert).toHaveTextContent('Campanha de referência — origem · v1');
    expect(alert).toHaveTextContent('periodo01/02/2026 a 28/02/2026');
    expect(screen.getByRole('button', { name: 'Simular' })).toBeInTheDocument();
  });

  it('sem simulations.run, não tem Simular e completa a mensagem', async () => {
    await runAs();

    expect(await screen.findByRole('alert')).toHaveTextContent(`${MISSING_MESSAGE} Peça a alguém com permissão para simular.`);
    expect(screen.queryByRole('button', { name: 'Simular' })).not.toBeInTheDocument();
  });

  it('outro erro continua como antes', async () => {
    api.respond(PREVIEW_ROUTE, problem(409, 'state_initial_value'));
    await runAs(['simulations.run']);

    expect(await screen.findByRole('alert')).toHaveTextContent('O valor inicial do estado não está disponível');
    expect(screen.queryByRole('button', { name: 'Simular' })).not.toBeInTheDocument();
  });
});

describe('aba Prévia: registros bloqueados', () => {
  it('das 20 notas, 18 saem certas e as 2 bloqueadas mostram a palavra na linha', async () => {
    const records: Schemas['PreviewRecord'][] = Array.from({ length: 20 }, (_, index) => {
      const note = index + 1;
      const blocked = note === 5 || note === 14;
      const outputs: Schemas['PreviewRecord']['outputs'] = {};
      if (!blocked) outputs.pontos = '94.28';
      return {
        record_key: { nota_id: String(note) },
        status: blocked ? 'blocked' : 'ok',
        inputs: { nota_id: String(note) },
        outputs,
      };
    });
    api.respond(PREVIEW_ROUTE, json({ ...PREVIEW, counted_records: 20, groups: [{ node_id: null, records }] }));
    await runAs();

    const table = await screen.findByRole('table', { name: 'Registros de exemplo de Workflow' });
    const rows = within(table).getAllByRole('row').slice(2);
    expect(rows.filter((row) => within(row).queryByText('ok'))).toHaveLength(18);
    expect(rows.filter((row) => within(row).queryByText('bloqueado'))).toHaveLength(2);
    expect(screen.getByText('2 bloqueados')).toBeInTheDocument();
  });

  it('um só bloqueado fica no singular', async () => {
    const records: Schemas['PreviewRecord'][] = [{ record_key: { nota_id: '5' }, status: 'blocked', inputs: { nota_id: '5' }, outputs: {} }];
    api.respond(PREVIEW_ROUTE, json({ ...PREVIEW, counted_records: 1, groups: [{ node_id: null, records }] }));
    await runAs();

    expect(await screen.findByText('1 bloqueado')).toBeInTheDocument();
  });

  it('sem bloqueados, não há contagem', async () => {
    api.respond(PREVIEW_ROUTE, json(PREVIEW));
    await runAs();

    await screen.findByRole('table', { name: 'Registros de exemplo de Workflow' });
    expect(screen.queryByText(/bloqueado/)).not.toBeInTheDocument();
  });
});
