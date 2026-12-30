import { describe, expect, it } from 'vitest';
import type { Schemas } from '../../../api';
import { FUNCTION_ID, INSTANCE_ID, componentDraft, functionDefinition, functionNodes } from '../../component-instance/node/node.test-support';
import type { FrozenComponents, LastUnitRun } from '../../unit-run';
import { runViews } from './views';

// E12-30: the values inside a component instance, by the version the execution froze.

type Inner = Schemas['TraceComponentNode']['nodes'][number];

const DRAFT = componentDraft();

function lastRun(trace: LastUnitRun['trace']): LastUnitRun {
  return { revision: DRAFT.revision, definition: DRAFT.definition, symbols: DRAFT.symbols, trace };
}

const INNER: Inner[] = [
  { type: 'decision_table', node_id: 'td_multiplicador', status: 'ok', values: { multiplicador: '1.10' }, matched_rule: 4, warnings: [], error: null },
  { type: 'calculation', node_id: 'calc_pontos', status: 'error', values: {}, matched_rule: null, warnings: [], error: { code: 'null_result', message: 'Resultado nulo.' } },
];

const TRACE: LastUnitRun['trace'] = {
  status: 'error',
  record_key: null,
  inputs: [],
  nodes: [
    {
      type: 'component',
      node_id: INSTANCE_ID,
      status: 'error',
      component: { workflow_id: FUNCTION_ID, workflow_name: 'Pontuação da campanha', version: 1 },
      inputs: { categoria: 'A' },
      inputs_truncated: {},
      outputs: { pontos: '16.50' },
      nodes: [
        ...INNER,
        {
          type: 'component',
          node_id: 'bonus',
          status: 'ok',
          component: { workflow_id: FUNCTION_ID, workflow_name: 'Bônus', version: 2 },
          inputs: {},
          inputs_truncated: {},
          outputs: { pontos: '2.00' },
          nodes: [{ type: 'calculation', node_id: 'calc_pontos', status: 'ok', values: { pontos: '2.00' }, matched_rule: null, warnings: [], error: null }],
        },
      ],
    },
  ],
  outputs: {},
  input_hash: 'sha256:00',
  output_hash: null,
  error: null,
  warnings: [],
};

const FROZEN: FrozenComponents = {
  [INSTANCE_ID]: {
    workflow_id: FUNCTION_ID,
    workflow_name: 'Pontuação da campanha',
    version: 1,
    definition: functionDefinition(functionNodes()),
    variable_types: { multiplicador: { type: 'decimal', scale: 2 } },
  },
  [`${INSTANCE_ID}/bonus`]: {
    workflow_id: FUNCTION_ID,
    workflow_name: 'Bônus',
    version: 2,
    definition: functionDefinition(functionNodes().slice(3)),
    variable_types: {},
  },
};

describe('valores por nó dentro de um componente', () => {
  it('guarda a instância com as saídas e o status, e o que rodou dentro à parte, pelo caminho da instância', () => {
    const views = runViews(lastRun(TRACE), FROZEN);

    expect(views.nodes.get(INSTANCE_ID)).toEqual({ kind: 'component', status: 'error', values: [{ name: 'pontos', text: '16,50' }], error: null });
    // The ids inside belong to the function: they never enter the workflow's own map.
    expect(views.nodes.has('td_multiplicador')).toBe(false);
    const inside = views.inner.get(INSTANCE_ID)!;
    expect(inside.get('td_multiplicador')).toEqual({ kind: 'decision_table', status: 'ok', values: [{ name: 'multiplicador', text: '1,10' }], matchedRule: 4, error: null });
    expect(inside.get('calc_pontos')).toEqual({ kind: 'calculation', status: 'error', values: [], error: 'Resultado nulo.' });
  });

  it('dois níveis: o componente de dentro tem o seu mapa, e o mesmo id em dois componentes não se mistura', () => {
    const views = runViews(lastRun(TRACE), FROZEN);

    expect(views.inner.get(`${INSTANCE_ID}/bonus`)!.get('calc_pontos')).toEqual({ kind: 'calculation', status: 'ok', values: [{ name: 'pontos', text: '2,00' }], error: null });
    expect(views.inner.get(INSTANCE_ID)!.get('calc_pontos')!.status).toBe('error');
    expect(views.inner.get(INSTANCE_ID)!.get('bonus')).toMatchObject({ kind: 'component', status: 'ok' });
  });

  it('sem a definição congelada, os valores de dentro vão como a API os escreveu', () => {
    const views = runViews(lastRun(TRACE));

    expect(views.nodes.get(INSTANCE_ID)!.values).toEqual([{ name: 'pontos', text: '16.50' }]);
    expect(views.inner.get(INSTANCE_ID)!.get('td_multiplicador')!.values).toEqual([{ name: 'multiplicador', text: '1.10' }]);
  });

  it('sem componente no trace, não há mapa de dentro', () => {
    const views = runViews(lastRun({ ...TRACE, nodes: [] }));

    expect(views.inner.size).toBe(0);
  });
});
