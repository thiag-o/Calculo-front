// "Prévia" with a workflow that uses the result of another (E13-47, E13-48).
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import {
  MISSING_MESSAGE,
  ORIGIN_DEFINITION_ROUTE,
  ORIGIN_PLAN_ROUTE,
  ORIGIN_SIMULATE_ROUTE,
  missingResultResponse,
  originDefinition,
} from '../dependencies/missing-result/missing-result.test-support';
import { DRAFT, PREVIEW, PREVIEW_ROUTE, json, problem, renderTab, session, simulateApi, testQueryClient, type SimulatedApi } from './preview.test-support';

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

  it('Simular abre a versão da origem com o período preenchido; cancelar devolve o foco ao botão', async () => {
    api.respond(ORIGIN_DEFINITION_ROUTE, json(originDefinition(DRAFT.definition)));
    api.respond(ORIGIN_PLAN_ROUTE, json({ items: [] }));
    const user = await runAs(['simulations.run', 'executions.view']);

    await user.click(await screen.findByRole('button', { name: 'Simular' }));
    const dialog = await screen.findByRole('dialog', { name: 'Simular' });
    await within(dialog).findByText('Versão 1', {}, { timeout: 3000 });
    expect([...dialog.querySelectorAll<HTMLInputElement>('input[type="date"]')].map((input) => input.value)).toEqual(['2026-02-01', '2026-02-28']);
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Simular' })).toHaveFocus());
  });

  it('a região de status já está na tela, vazia, e recebe o aviso da simulação criada', async () => {
    api.respond(ORIGIN_DEFINITION_ROUTE, json(originDefinition(DRAFT.definition)));
    api.respond(ORIGIN_PLAN_ROUTE, json({ items: [] }));
    api.respond(ORIGIN_SIMULATE_ROUTE, json({ id: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8d09', status: 'pending', mode: 'simulation' }, 202));
    const user = await runAs(['simulations.run', 'executions.view']);
    const simulate = await screen.findByRole('button', { name: 'Simular' });
    const region = simulate.closest('.fc-missing-result')!.querySelector('[role="status"]')!;
    expect(region).toBeEmptyDOMElement();

    await user.click(simulate);
    const dialog = await screen.findByRole('dialog', { name: 'Simular' });
    await within(dialog).findByText('Versão 1', {}, { timeout: 3000 });
    await user.click(within(dialog).getByRole('button', { name: 'Simular' }));

    await waitFor(() => expect(region).toHaveTextContent('Simulação criada. Calcule de novo quando ela terminar.'), { timeout: 3000 });
    expect(region).toBeInTheDocument();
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
