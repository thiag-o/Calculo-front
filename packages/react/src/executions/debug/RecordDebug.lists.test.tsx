import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import { json } from '../api/executions.test-support';
import { DEFINITION, TYPES, failedRecord, setUpDebug } from './debug.test-support';

// D285: in the levels "minimal" and "standard" a list comes null in the Input of a group and of an instance. The panel says why
// (the sentence the drawer of the record uses), not a dash; an empty list stays an empty list and a plain null stays a dash.

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const RESULT_KEY = '2'.repeat(64);
const FUNCTION_ID = '8b9c0d1e-2f3a-4b5c-9d6e-7f8a9b0c1d21';
const NOTE = 'Os itens só ficam guardados no nível de trace completo.';

type Node = Schemas['WorkflowDefinition']['root']['nodes'][number];
const PLACE = { description: null, position: { x: 0, y: 0 }, rounding_mode: null, error_policy: null } as const;

function multipleSource(id: string, listName: string): Node {
  return {
    id,
    type: 'source',
    mode: 'multiple',
    name: `Lista ${listName}`,
    description: null,
    position: { x: 0, y: 0 },
    dataset_id: '5b2e8d1c-1111-4222-8333-444455556666',
    list_name: listName,
    links: [],
    filters: [],
    order_by: [],
    no_items: 'empty_list',
    row_limit: 10000,
    current_record: 'exclude',
    outputs: [],
  };
}

const GROUP: Node = {
  ...PLACE,
  id: 'grp_pontos',
  type: 'group',
  name: 'Pontos do grupo',
  collapsed: false,
  nodes: [{ ...PLACE, id: 'calc_dentro', type: 'calculation', name: 'Dentro', expression: '1', output: { name: 'dentro', type: 'decimal', scale: 2 }, default_value: null }],
  outputs: ['dentro'],
};

const INSTANCE: Node = {
  ...PLACE,
  id: 'cmp_pontuacao',
  type: 'component',
  name: 'Pontuação',
  collapsed: false,
  ref: { workflow_id: FUNCTION_ID, version: 1 },
  inputs: [{ name: 'pontuacoes', variable: 'pontuacoes' }],
  outputs: [{ field: 'pontos', name: 'pontos' }],
};

const ROOT: Schemas['WorkflowDefinition'] = {
  ...DEFINITION,
  root: { ...DEFINITION.root, nodes: [multipleSource('src_pontuacoes', 'pontuacoes'), multipleSource('src_outras', 'outras'), GROUP, INSTANCE] },
};

const FUNCTION_DEFINITION: Schemas['WorkflowDefinition'] = {
  ...DEFINITION,
  kind: 'function',
  root: {
    batch_source: null,
    inputs: [{ name: 'pontuacoes', cardinality: 'multiple', fields: [{ name: 'valor', type: 'decimal', scale: 2 }] }],
    nodes: [],
    output: { fields: [] },
  },
};

const COMPONENTS = {
  cmp_pontuacao: { workflow_id: FUNCTION_ID, workflow_name: 'Pontuação da campanha', version: 1, definition: FUNCTION_DEFINITION, variable_types: {} },
};

const TRACE_NODES: Schemas['UnitRunTrace']['nodes'] = [
  {
    type: 'group',
    node_id: 'grp_pontos',
    status: 'ok',
    inputs: { pontuacoes: null, outras: [], saldo: null },
    inputs_truncated: {},
    outputs: { dentro: '1.00' },
    nodes: [{ type: 'calculation', node_id: 'calc_dentro', status: 'ok', values: { dentro: '1.00' }, matched_rule: null, warnings: [], error: null }],
  },
  {
    type: 'component',
    node_id: 'cmp_pontuacao',
    status: 'ok',
    component: { workflow_id: FUNCTION_ID, workflow_name: 'Pontuação da campanha', version: 1 },
    inputs: { pontuacoes: null, saldo: null },
    inputs_truncated: {},
    outputs: { pontos: '1.00' },
    nodes: [],
  },
];

function setUp() {
  const base = failedRecord(RESULT_KEY);
  const trace: Schemas['UnitRunTrace'] = { ...base.trace!, status: 'ok', nodes: TRACE_NODES, error: null, inputs: [], outputs: {}, warnings: [] };
  return setUpDebug({
    record: json({ ...base, status: 'ok', trace }),
    definition: json({ draft_revision: 5, workflow_version: 2, variable_types: TYPES, definition: ROOT, components: COMPONENTS }),
    resultKey: RESULT_KEY,
  });
}

function valueOf(section: HTMLElement, name: string): string {
  return within(section).getByText(name, { selector: 'dt' }).nextElementSibling?.textContent ?? '';
}

async function entrance(blockName: string) {
  const { user } = setUp();
  await user.click(await screen.findByRole('button', { name: `Bloco ${blockName}` }));
  return screen.findByRole('region', { name: 'Entradas' });
}

describe('Depurar: a lista nula na Entrada', () => {
  it('na Entrada de um grupo, a lista nula diz que os itens só ficam no nível completo; a vazia segue vazia e a variável nula segue com o traço', async () => {
    const inputs = await entrance('Pontos do grupo');

    expect(valueOf(inputs, 'pontuacoes')).toBe(NOTE);
    expect(valueOf(inputs, 'outras')).toBe('lista com 0 itens');
    expect(valueOf(inputs, 'saldo')).toBe('—');
  });

  it('na Entrada de uma instância de componente, a lista nula (pelo nome da função) diz o mesmo, e a variável nula segue com o traço', async () => {
    const inputs = await entrance('Pontuação');

    expect(valueOf(inputs, 'pontuacoes')).toBe(NOTE);
    expect(valueOf(inputs, 'saldo')).toBe('—');
  });
});
