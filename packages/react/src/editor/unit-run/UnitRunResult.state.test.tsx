import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Schemas } from '../../api';
import { FluxoRoot } from '../../design-system';
import { DRAFT, RUN_OK } from './unit-run.test-support';
import { UnitRunResult } from './UnitRunResult';

afterEach(cleanup);

type StateNode = Extract<Schemas['UnitRunTrace']['nodes'][number], { type: 'state' }>;
type TraceState = NonNullable<StateNode['state']>;

const SYMBOLS: Schemas['Symbol'][] = [
  { name: 'estado', type: 'decimal', scale: 2, cardinality: 'linear', list: null, origin: 'state_value', node_id: 'orcamento', group_id: null, scope: 'update' },
  { name: 'pontos_concedidos', type: 'decimal', scale: 2, cardinality: 'linear', list: null, origin: 'state', node_id: 'orcamento', group_id: null, scope: null },
  { name: 'orcamento_restante', type: 'decimal', scale: 2, cardinality: 'linear', list: null, origin: 'state', node_id: 'orcamento', group_id: null, scope: null },
];

const BUDGET_STATE: TraceState = {
  state_id: '8e9f0a1b-2c3d-4e5f-8a6b-7c8d9e0f1a01',
  state_name: 'Orçamento da campanha',
  key: null,
  before: '1000.00',
  after: '976.66',
  version: null,
  initial: true,
  applied: false,
};

/** The Estado node of the contract example `UnitRunBudgetCampaign`, record (1, 1): 1,000.00 before, 976.66 after. */
const BUDGET: StateNode = {
  type: 'state',
  node_id: 'orcamento',
  status: 'ok',
  state: BUDGET_STATE,
  values: { pontos_concedidos: '23.34', orcamento_restante: '976.66' },
  warnings: [],
  error: null,
};

function renderNode(node: StateNode) {
  const run: Schemas['UnitRunTrace'] = { ...RUN_OK, nodes: [node] };
  return render(
    <FluxoRoot>
      <UnitRunResult run={run} definition={DRAFT.definition} symbols={SYMBOLS} />
    </FluxoRoot>,
  );
}

const blocks = () => within(screen.getByRole('region', { name: 'Blocos' }));

describe('Resultado do Calcular: bloco de Estado', () => {
  it('mostra antes e depois, o badge "valor inicial", as saídas e a nota', () => {
    renderNode(BUDGET);
    expect(blocks().queryByText('Orçamento da campanha')).not.toBeInTheDocument();
    expect(blocks().getByText('Antes 1.000,00 · depois 976,66')).toBeInTheDocument();
    expect(blocks().getByText('valor inicial')).toBeInTheDocument();
    expect(blocks().getByText('O Calcular não altera o estado.')).toBeInTheDocument();
    expect(blocks().getByText('pontos_concedidos').nextElementSibling).toHaveTextContent('23,34');
    expect(blocks().getByText('orcamento_restante').nextElementSibling).toHaveTextContent('976,66');
  });

  it('sem o badge quando o estado já tinha valor', () => {
    renderNode({ ...BUDGET, state: { ...BUDGET_STATE, before: '500.00', after: '476.66', initial: false } });
    expect(blocks().getByText('Antes 500,00 · depois 476,66')).toBeInTheDocument();
    expect(blocks().queryByText('valor inicial')).not.toBeInTheDocument();
  });

  it('no estado por chave mostra a chave do registro', () => {
    renderNode({ ...BUDGET, state: { ...BUDGET_STATE, key: { cliente_id: '7' }, initial: false } });
    expect(blocks().getByText('cliente_id 7')).toBeInTheDocument();
  });

  it('state_no_initial_value no nó: o erro com a mensagem da API, antes e depois vazios', () => {
    renderNode({
      ...BUDGET,
      status: 'error',
      state: { ...BUDGET_STATE, key: { cliente_id: '7' }, before: null, after: null, initial: false },
      values: {},
      error: { code: 'state_no_initial_value', message: 'A chave cliente_id 7 do estado Teto não tem valor inicial.' },
    });
    expect(blocks().getByText('state_no_initial_value')).toBeInTheDocument();
    expect(blocks().getByText('A chave cliente_id 7 do estado Teto não tem valor inicial.')).toBeInTheDocument();
    expect(blocks().getByText('Antes — · depois —')).toBeInTheDocument();
    expect(blocks().queryByText('O Calcular não altera o estado.')).not.toBeInTheDocument();
    expect(blocks().queryByText('valor inicial')).not.toBeInTheDocument();
  });

  it('null_state_key no nó: o erro com a mensagem da API', () => {
    renderNode({
      ...BUDGET,
      status: 'error',
      state: { ...BUDGET_STATE, before: null, after: null, initial: false },
      values: {},
      error: { code: 'null_state_key', message: 'A chave do estado Teto ficou vazia neste registro (cliente_id).' },
    });
    expect(blocks().getByText('null_state_key')).toBeInTheDocument();
    expect(blocks().getByText('A chave do estado Teto ficou vazia neste registro (cliente_id).')).toBeInTheDocument();
  });

  it('um nó que não rodou não mostra estado nem nota', () => {
    renderNode({ ...BUDGET, status: 'not_run', state: null, values: {} });
    expect(blocks().getByText('não rodado')).toBeInTheDocument();
    expect(screen.queryByText('O Calcular não altera o estado.')).not.toBeInTheDocument();
  });
});

describe('Resultado de um trace guardado: bloco de Estado', () => {
  it('com hideState, a linha do Estado e a nota do Calcular ficam de fora; as saídas do bloco ficam', () => {
    const run: Schemas['UnitRunTrace'] = { ...RUN_OK, nodes: [BUDGET] };
    render(
      <FluxoRoot>
        <UnitRunResult run={run} definition={DRAFT.definition} symbols={SYMBOLS} hideState />
      </FluxoRoot>,
    );
    expect(blocks().queryByText(/Antes 1\.000,00/)).not.toBeInTheDocument();
    expect(blocks().queryByText('O Calcular não altera o estado.')).not.toBeInTheDocument();
    expect(blocks().getByText('pontos_concedidos')).toBeInTheDocument();
  });
});
