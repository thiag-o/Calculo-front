// The error group of an execution that ran a component (E12-30, D217): grouped by the instance and the code, labeled with the
// internal path when there is one, and with how many when there are several.
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { OPERATOR_PERMISSIONS, completed, json, renderScreen, simulateApi } from '../api/executions.test-support';
import { ExecutionPanel } from '.';

const ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c31';
const GET = `GET /v1/executions/${ID}`;
const RECORDS = `GET /v1/executions/${ID}/records`;
const TRACES = [...OPERATOR_PERMISSIONS, 'traces.view'];

const ONE_PATH = { node_id: 'grp_pontuacao', node_name: 'Pontuação', code: 'null_result' as const, count: 3, paths: [['grp_pontuacao', 'calc_pontos']] };
const TWO_PATHS = { ...ONE_PATH, paths: [['grp_pontuacao', 'calc_pontos'], ['grp_pontuacao', 'calc_pontos_base']] };
const NESTED = { ...ONE_PATH, paths: [['grp_pontuacao', 'bonus', 'calc_bonus']] };
const PLAIN = { node_id: 'calc_total', node_name: 'Total', code: 'numeric_overflow' as const, count: 1, paths: [] };

function run(groups: Schemas['ErrorGroup'][]) {
  return completed({
    id: ID,
    status: 'completed_with_errors',
    workflow_version: 2,
    totals: { read: 600, ok: 597, ok_with_warnings: 0, error: 3, ignored: 0, filtered: 0, dismissed: 0, blocked: 0 },
    error_groups: groups,
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setUp(groups: Schemas['ErrorGroup'][]) {
  const api = simulateApi(TRACES);
  api.respond(GET, json(run(groups)));
  api.respond(RECORDS, json({ items: [], next_cursor: null }));
  const screenApi = renderScreen(<ExecutionPanel executionId={ID} onDebugRecord={vi.fn()} />);
  return { ...screenApi, api };
}

describe('Painel: grupo de erro de um componente', () => {
  it('com um caminho só, o rótulo é "Pontuação › calc_pontos"', async () => {
    setUp([ONE_PATH]);

    const groups = await screen.findByRole('region', { name: 'Erros agrupados' });
    expect(await within(groups).findByText('Pontuação › calc_pontos')).toBeInTheDocument();
    expect(within(groups).getByText('null_result')).toBeInTheDocument();
    expect(within(groups).getByRole('button', { name: 'Pontuação › calc_pontos, null_result: 3 registros. Filtrar os registros' })).toBeInTheDocument();
  });

  it('com vários caminhos, o rótulo é "Pontuação · 2 caminhos"', async () => {
    setUp([TWO_PATHS]);

    const groups = await screen.findByRole('region', { name: 'Erros agrupados' });
    expect(await within(groups).findByText('Pontuação · 2 caminhos')).toBeInTheDocument();
    expect(within(groups).queryByText(/calc_pontos/)).not.toBeInTheDocument();
  });

  it('com componente dentro de componente, o rótulo leva o caminho todo', async () => {
    setUp([NESTED]);

    expect(await screen.findByText('Pontuação › bonus › calc_bonus')).toBeInTheDocument();
  });

  it('o grupo fora de componente segue pelo nome do bloco', async () => {
    setUp([PLAIN]);

    expect(await screen.findByText('Total')).toBeInTheDocument();
  });

  it('o grupo continua sendo por (nó, código) da instância: filtrar pede o id da instância, não o caminho', async () => {
    const { user, api } = setUp([ONE_PATH]);

    await user.click(await screen.findByRole('button', { name: 'Pontuação › calc_pontos, null_result: 3 registros. Filtrar os registros' }));

    await waitFor(() => {
      const query = new URL(api.callsTo(RECORDS).at(-1)!.url).searchParams;
      expect(query.get('node_id')).toBe('grp_pontuacao');
      expect(query.get('code')).toBe('null_result');
    });
  });
});
