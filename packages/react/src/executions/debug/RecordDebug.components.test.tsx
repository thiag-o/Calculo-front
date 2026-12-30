import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { json } from '../api/executions.test-support';
import { DEFINITION, TYPES, failedRecord, setUpDebug } from './debug.test-support';

// E12-30: the "Depurar" screen of a record that ran a component. The canvas draws the instance; the panel opens the blocks
// inside it, the component on the path of the failure open and the block that failed selected.

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const FUNCTION_ID = '8b9c0d1e-2f3a-4b5c-9d6e-7f8a9b0c1d21';
const INSTANCE_ID = 'grp_pontuacao';
const BONUS_ID = '8b9c0d1e-2f3a-4b5c-9d6e-7f8a9b0c1d22';
const OTHER_ID = '8b9c0d1e-2f3a-4b5c-9d6e-7f8a9b0c1d23';
const RESULT_KEY = '2'.repeat(64);
const FAILURE = 'O resultado de Pontos ficou nulo: teto_pontos_item está vazio.';

type Node = Schemas['WorkflowDefinition']['root']['nodes'][number];

const PLACE = { description: null, position: { x: 0, y: 0 }, rounding_mode: null, error_policy: null } as const;

function calculation(id: string, name: string, output: string): Node {
  return { ...PLACE, id, type: 'calculation', name, expression: '1', output: { name: output, type: 'decimal', scale: 2 }, default_value: null };
}

const FUNCTION_NODES: Node[] = [
  {
    ...PLACE,
    id: 'td_multiplicador',
    type: 'decision_table',
    name: 'Multiplicador',
    hit_policy: 'first',
    conditions: [{ expression: 'valor_item' }],
    results: [{ name: 'multiplicador', type: 'decimal', scale: 2, default_value: null }],
    rules: [{ when: ['> 100'], then: ['1.10'] }],
  },
  calculation('calc_pontos_base', 'Pontos base', 'pontos_base'),
  calculation('calc_pontos', 'Pontos', 'pontos'),
];
const BONUS_NODE = calculation('calc_bonus', 'Cálculo do bônus', 'bonus');
const OTHER_NODE = calculation('calc_outro', 'Cálculo de outro', 'pontos_base');

/** A function definition with `nodes` inside. */
function functionDefinition(nodes: Node[]): Schemas['WorkflowDefinition'] {
  return {
    ...DEFINITION,
    kind: 'function',
    root: { batch_source: null, inputs: [{ name: 'categoria', cardinality: 'linear', type: 'text', scale: null }], nodes, output: { fields: [{ name: 'pontos', variable: 'pontos' }] } },
  };
}

/** The instance of the function in the workflow that ran, pinned to version 1. */
const INSTANCE: Node = {
  ...PLACE,
  id: INSTANCE_ID,
  type: 'component',
  name: 'Pontuação',
  collapsed: false,
  ref: { workflow_id: FUNCTION_ID, version: 1 },
  inputs: [{ name: 'categoria', variable: 'categoria' }],
  outputs: [{ field: 'pontos', name: 'pontos' }],
};

const ROOT: Schemas['WorkflowDefinition'] = { ...DEFINITION, root: { ...DEFINITION.root, nodes: [INSTANCE] } };

function frozen(workflowId: string, name: string, version: number, nodes: Node[]) {
  return { workflow_id: workflowId, workflow_name: name, version, definition: functionDefinition(nodes), variable_types: { pontos_base: { type: 'decimal', scale: 2 }, multiplicador: { type: 'decimal', scale: 2 } } };
}

/** The components the execution froze: the function, and the ones it uses inside (two levels). */
const COMPONENTS = {
  [INSTANCE_ID]: frozen(FUNCTION_ID, 'Pontuação da campanha', 1, FUNCTION_NODES),
  [`${INSTANCE_ID}/bonus`]: frozen(BONUS_ID, 'Bônus', 2, [BONUS_NODE]),
  [`${INSTANCE_ID}/outro`]: frozen(OTHER_ID, 'Outro', 1, [OTHER_NODE]),
};

type Inner = Schemas['TraceComponentNode']['nodes'][number];

const OK_NODES: Inner[] = [
  { type: 'source', node_id: 'fator', status: 'ok', mode: 'linear', values: { fator: '0.05' }, rows_found: 1, items_count: null, items_hash: null, items_truncated: null, items: null, warnings: [], error: null },
  { type: 'decision_table', node_id: 'td_multiplicador', status: 'ok', values: { multiplicador: '1.10' }, matched_rule: 4, warnings: [], error: null },
  { type: 'calculation', node_id: 'calc_pontos_base', status: 'ok', values: { pontos_base: '15.00' }, matched_rule: null, warnings: [], error: null },
];

const FAILED_CALC: Inner = {
  type: 'calculation',
  node_id: 'calc_pontos',
  status: 'error',
  values: {},
  matched_rule: null,
  warnings: [],
  error: { code: 'null_result', message: FAILURE },
};

function component(nodeId: string, name: string, version: number, workflowId: string, nodes: Inner[], status: Schemas['NodeRunStatus']): Inner {
  return { type: 'component', node_id: nodeId, status, component: { workflow_id: workflowId, workflow_name: name, version }, inputs: { categoria: 'A' }, inputs_truncated: {}, outputs: {}, nodes };
}

function record(nodes: Schemas['UnitRunTrace']['nodes'], error: Schemas['TraceMessage']): Response {
  const base = failedRecord(RESULT_KEY);
  return json({ ...base, trace: { ...base.trace!, nodes, error, inputs: [], outputs: {}, warnings: [] } });
}

const DEFINITION_ANSWER = json({ draft_revision: 5, workflow_version: 2, variable_types: TYPES, definition: ROOT, components: COMPONENTS });

function setUp(nodes: Schemas['UnitRunTrace']['nodes'], error: Schemas['TraceMessage']) {
  return setUpDebug({ record: record(nodes, error), definition: DEFINITION_ANSWER, resultKey: RESULT_KEY });
}

const ONE_LEVEL = [component(INSTANCE_ID, 'Pontuação da campanha', 1, FUNCTION_ID, [...OK_NODES, FAILED_CALC], 'error')];
const ONE_LEVEL_ERROR: Schemas['TraceMessage'] = {
  node_id: INSTANCE_ID,
  path: [INSTANCE_ID, 'calc_pontos'],
  code: 'null_result',
  message: FAILURE,
  values: { pontos_base: '15.00', multiplicador: '1.10', teto_pontos_item: null },
};

const BONUS_FAILED: Inner = {
  type: 'calculation',
  node_id: 'calc_bonus',
  status: 'error',
  values: {},
  matched_rule: null,
  warnings: [],
  error: { code: 'division_by_zero', message: 'Divisão por zero.' },
};

const TWO_LEVELS = [
  component(
    INSTANCE_ID,
    'Pontuação da campanha',
    1,
    FUNCTION_ID,
    [
      ...OK_NODES,
      component('bonus', 'Bônus', 2, BONUS_ID, [BONUS_FAILED], 'error'),
      component('outro', 'Outro', 1, OTHER_ID, [{ type: 'calculation', node_id: 'calc_outro', status: 'ok', values: { pontos_base: '1.00' }, matched_rule: null, warnings: [], error: null }], 'ok'),
    ],
    'error',
  ),
];
const TWO_LEVELS_ERROR: Schemas['TraceMessage'] = {
  node_id: INSTANCE_ID,
  path: [INSTANCE_ID, 'bonus', 'calc_bonus'],
  code: 'division_by_zero',
  message: 'Divisão por zero.',
  values: { pontos_base: '15.00' },
};

function panel() {
  return screen.getByRole('complementary', { name: 'Bloco selecionado' });
}

async function opened() {
  await screen.findByRole('button', { name: 'Bloco Pontuação' });
  return panel();
}

function valueOf(section: HTMLElement, name: string): string {
  return within(section).getByText(name, { selector: 'dt' }).nextElementSibling?.textContent ?? '';
}

describe('Depurar: o componente que falhou', () => {
  it('seleciona a instância no canvas, nomeia o erro com o caminho e abre o bloco de dentro que falhou, selecionado', async () => {
    const { canvas } = setUp(ONE_LEVEL, ONE_LEVEL_ERROR);

    const side = await opened();

    expect(screen.getByRole('button', { name: 'Bloco Pontuação' })).toHaveAttribute('aria-pressed', 'true');
    expect(canvas.last().selectedNodeId).toBe(INSTANCE_ID);
    expect(within(side).getByRole('heading', { name: 'Pontuação' })).toBeInTheDocument();
    expect(within(side).getByText('Componente')).toBeInTheDocument();
    expect(within(side).getByText('Pontuação da campanha · v1')).toBeInTheDocument();
    expect(within(side).getByText('Pontuação › calc_pontos · null_result')).toBeInTheDocument();
    const blocks = within(side).getByRole('list', { name: 'Blocos de Pontuação da campanha' });
    const failed = within(blocks).getByRole('button', { name: 'Pontos' });
    expect(failed).toHaveAttribute('aria-pressed', 'true');
    expect(within(blocks).getByRole('button', { name: 'Multiplicador' })).toHaveAttribute('aria-pressed', 'false');
    const item = failed.closest('li')!;
    expect(within(item).getByText('null_result')).toBeInTheDocument();
    expect(within(item).getByText(FAILURE)).toBeInTheDocument();
    // What it read at the failure, by the types of the function: the empty one is a dash.
    const read = within(item).getByLabelText('Entradas');
    expect(valueOf(read, 'pontos_base')).toBe('15,00');
    expect(valueOf(read, 'multiplicador')).toBe('1,10');
    expect(valueOf(read, 'teto_pontos_item')).toBe('—');
  });

  it('mostra as entradas da interface e a regra do bloco de dentro que se escolhe', async () => {
    const { user } = setUp(ONE_LEVEL, ONE_LEVEL_ERROR);
    const side = await opened();

    expect(valueOf(within(side).getByRole('region', { name: 'Entradas' }), 'categoria')).toBe('A');
    await user.click(within(side).getByRole('button', { name: 'Multiplicador' }));

    expect(within(side).getByRole('button', { name: 'Multiplicador' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(side).getByRole('button', { name: 'Pontos' })).toHaveAttribute('aria-pressed', 'false');
    expect(within(side).getByText('Regra 4 casou')).toBeInTheDocument();
  });

  it('com dois níveis, abre o componente de dentro no caminho do erro, com o caminho todo, e deixa o outro recolhido', async () => {
    setUp(TWO_LEVELS, TWO_LEVELS_ERROR);
    const side = await opened();

    expect(within(side).getByText('Pontuação › bonus › calc_bonus · division_by_zero')).toBeInTheDocument();
    const outer = within(side).getByRole('list', { name: 'Blocos de Pontuação da campanha' });
    const nested = within(outer).getByRole('list', { name: 'Blocos de bonus' });
    const failed = within(nested).getByRole('button', { name: 'Cálculo do bônus' });
    expect(failed).toHaveAttribute('aria-pressed', 'true');
    expect(within(failed.closest('li')!).getByText('Divisão por zero.')).toBeInTheDocument();
    // The component that is not on the path stays closed, with its status.
    const other = within(outer).getByRole('button', { name: 'Expandir outro' });
    expect(other).toHaveAttribute('aria-expanded', 'false');
    expect(within(other.closest('li')!).getByText('ok')).toBeInTheDocument();
    expect(within(outer).queryByRole('button', { name: 'Cálculo de outro' })).not.toBeInTheDocument();
  });

  it('Recolher fecha o componente de dentro e Expandir abre o que estava fechado', async () => {
    const { user } = setUp(TWO_LEVELS, TWO_LEVELS_ERROR);
    const side = await opened();
    const outer = within(side).getByRole('list', { name: 'Blocos de Pontuação da campanha' });

    await user.click(within(outer).getByRole('button', { name: 'Recolher bonus' }));
    expect(within(outer).queryByRole('list', { name: 'Blocos de bonus' })).not.toBeInTheDocument();

    await user.click(within(outer).getByRole('button', { name: 'Expandir outro' }));
    expect(within(outer).getByRole('list', { name: 'Blocos de outro' })).toBeInTheDocument();
    expect(within(outer).getByRole('button', { name: 'Cálculo de outro' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('um registro que não falhou no componente abre a instância sem bloco selecionado', async () => {
    const ok = [component(INSTANCE_ID, 'Pontuação da campanha', 1, FUNCTION_ID, [...OK_NODES], 'ok')];
    const none: Schemas['TraceMessage'] = { node_id: 'calc_total', path: null, code: 'numeric_overflow', message: 'Estourou.', values: {} };
    const { user } = setUp(ok, none);
    await screen.findByRole('button', { name: 'Bloco Pontuação' });

    await user.click(screen.getByRole('button', { name: 'Bloco Pontuação' }));

    const side = panel();
    expect(within(side).getByText('Pontuação da campanha · v1')).toBeInTheDocument();
    const blocks = within(side).getByRole('list', { name: 'Blocos de Pontuação da campanha' });
    expect(within(blocks).queryByRole('button', { pressed: true })).not.toBeInTheDocument();
  });
});
