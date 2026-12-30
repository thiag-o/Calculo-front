import '@testing-library/jest-dom/vitest';
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiProvider, type Schemas } from '../../api';
import { FluxoRoot } from '../../design-system';
import { FUNCTION_ID, INSTANCE_ID, functionDefinition, functionNodes, instance } from '../component-instance/node/node.test-support';
import type { FrozenComponents } from './componentTrace';
import { API, DRAFT, json, simulateApi, testQueryClient } from './unit-run.test-support';
import { UnitRunResult } from './UnitRunResult';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const DEFINITION: Schemas['WorkflowDefinition'] = { ...DRAFT.definition, root: { ...DRAFT.definition.root, nodes: [instance({ collapsed: false })] } };

const COMPONENT = { workflow_id: FUNCTION_ID, workflow_name: 'Pontuação da campanha', version: 1 };
const KEY = { nota_id: '10', item_seq: '2' };
const ORIGIN = { connection: null, dataset: 'Campanha: fatores', column: 'fator', row_key: { categoria: 'A' } };

type ComponentNode = Schemas['TraceComponentNode'];

/** The record (10, 2) of the contract example: the component read `fator` inside and gave `elegivel` and `pontos`. */
const OK_COMPONENT: ComponentNode = {
  type: 'component',
  node_id: INSTANCE_ID,
  status: 'ok',
  component: COMPONENT,
  inputs: { categoria: 'A', valor_item: '300.00', quantidade: '2', uf: 'PE', teto_pontos_item: '150.00' },
  inputs_truncated: {},
  outputs: { elegivel: true, pontos: '16.50' },
  nodes: [
    {
      type: 'source',
      node_id: 'fator',
      status: 'ok',
      mode: 'linear',
      values: { fator: '0.05' },
      rows_found: 1,
      items_count: null,
      items_hash: null,
      items_truncated: null,
      items: null,
      warnings: [],
      error: null,
    },
    { type: 'decision_table', node_id: 'td_multiplicador', status: 'ok', values: { multiplicador: '1.10' }, matched_rule: 4, warnings: [], error: null },
    { type: 'calculation', node_id: 'calc_pontos_base', status: 'ok', values: { pontos_base: '15.00' }, matched_rule: null, warnings: [], error: null },
    { type: 'calculation', node_id: 'calc_pontos', status: 'ok', values: { pontos: '16.50' }, matched_rule: null, warnings: [], error: null },
  ],
};

const RUN: Schemas['UnitRunTrace'] = {
  status: 'ok',
  record_key: KEY,
  inputs: [
    { variable: 'categoria', value: 'A', origin: { connection: 'Campanha de referência (SQL Server)', dataset: 'Campanha: produtos', column: 'categoria', row_key: { cod_produto: 'P03' } } },
    { variable: 'grp_pontuacao.fator', value: '0.05', origin: ORIGIN },
  ],
  nodes: [OK_COMPONENT],
  outputs: { pontos: '16.50', elegivel: true },
  input_hash: 'sha256:3b7e1d9a5c2f8e4b6a0d1c3e5f7a9b2d4c6e8f0a1b3c5d7e9f2a4b6c8d0e1f3a',
  output_hash: 'sha256:8d2f4a6c8e0b1d3f5a7c9e1b3d5f7a9c1e3b5d7f9a1c3e5b7d9f1a3c5e7b9d1f',
  error: null,
  warnings: [],
};

/** The record (10, 2) with the failure inside the component: `calc_pontos` gave a null result. */
const FAILED_RUN: Schemas['UnitRunTrace'] = {
  ...RUN,
  status: 'error',
  nodes: [
    {
      ...OK_COMPONENT,
      status: 'error',
      outputs: {},
      nodes: [
        ...OK_COMPONENT.nodes.slice(0, 3),
        {
          type: 'calculation',
          node_id: 'calc_pontos',
          status: 'error',
          values: {},
          matched_rule: null,
          warnings: [],
          error: { code: 'null_result', message: 'O resultado de Pontos ficou nulo: teto_pontos_item está vazio.' },
        },
      ],
    },
  ],
  outputs: {},
  output_hash: null,
  error: {
    node_id: INSTANCE_ID,
    path: [INSTANCE_ID, 'calc_pontos'],
    code: 'null_result',
    message: 'O resultado de Pontos ficou nulo: teto_pontos_item está vazio.',
    values: {},
  },
};

const FROZEN: FrozenComponents = {
  [INSTANCE_ID]: {
    ...COMPONENT,
    definition: functionDefinition(functionNodes()),
    variable_types: { fator: { type: 'decimal', scale: 2 }, valor_item: { type: 'decimal', scale: 2 }, categoria: { type: 'text', scale: null } },
  },
};

function renderResult(run: Schemas['UnitRunTrace'], components?: FrozenComponents) {
  return render(
    <FluxoRoot>
      <ApiProvider apiUrl={API}>
        <QueryClientProvider client={testQueryClient()}>
          <UnitRunResult run={run} definition={DEFINITION} components={components} />
        </QueryClientProvider>
      </ApiProvider>
    </FluxoRoot>,
  );
}

function componentSection(): HTMLElement {
  const blocks = screen.getByRole('region', { name: 'Blocos' });
  return within(blocks).getAllByRole('listitem')[0]!;
}

const NODES = 'Blocos de Pontuação';

describe('Resultado do Calcular: componente (E12-30)', () => {
  it('mostra a seção "Pontuação da campanha · v1" com as entradas, as saídas e os blocos de dentro, com a regra 4', () => {
    renderResult(RUN, FROZEN);

    const head = componentSection();
    expect(within(head).getByText('Pontuação da campanha · v1')).toBeInTheDocument();
    const inputs = within(head).getByLabelText('Entradas de Pontuação');
    expect(within(inputs).getByText('valor_item').nextElementSibling).toHaveTextContent('300,00');
    expect(within(inputs).getByText('uf').nextElementSibling).toHaveTextContent('PE');
    const outputs = within(head).getByLabelText('Saídas de Pontuação');
    // The outputs go by the names of the function and by the type of the variable each field comes from.
    expect(within(outputs).getByText('pontos').nextElementSibling).toHaveTextContent('16,50');
    expect(within(outputs).getByText('elegivel').nextElementSibling).toHaveTextContent('verdadeiro');
    const nodes = within(head).getByRole('list', { name: NODES });
    // The blocks inside go by the names of the version the instance ran.
    expect(within(nodes).getByText('Fator da categoria')).toBeInTheDocument();
    expect(within(nodes).getByText('Multiplicador')).toBeInTheDocument();
    expect(within(nodes).getByText('Regra 4')).toBeInTheDocument();
    expect(within(nodes).getByText('Pontos base')).toBeInTheDocument();
    expect(within(nodes).getByText('Pontos')).toBeInTheDocument();
    expect(within(nodes).getByText('1 linha encontrada')).toBeInTheDocument();
    // Inside the function, nothing is selected in the canvas: the names are plain text.
    expect(within(nodes).queryByRole('button')).not.toBeInTheDocument();
  });

  it('o nome qualificado do que foi lido dentro entra nas entradas do registro, em mono, com o valor pelo tipo congelado', () => {
    renderResult(RUN, FROZEN);

    const inputs = screen.getByRole('region', { name: 'Entradas' });
    const name = within(inputs).getByText('grp_pontuacao.fator');
    expect(name).toHaveClass('fc-unit-run-name');
    expect(name.closest('li')).toHaveTextContent('0,05');
    expect(name.closest('li')).toHaveTextContent('Campanha: fatores › fator');
  });

  it('sem a definição congelada, o valor lido dentro vai como a API o escreveu', () => {
    simulateApi();
    renderResult(RUN);

    const name = within(screen.getByRole('region', { name: 'Entradas' })).getByText('grp_pontuacao.fator');
    expect(name.closest('li')).toHaveTextContent('0.05');
  });

  it('sem a definição congelada, lê a versão que a instância fixa para nomear os blocos de dentro', async () => {
    const api = simulateApi();
    api.respond(`GET /v1/workflows/${FUNCTION_ID}/versions/1/definition`, json({ number: 1, definition: functionDefinition(functionNodes()) }));
    renderResult(RUN);

    const nodes = await within(componentSection()).findByRole('list', { name: NODES });
    expect(await within(nodes).findByText('Multiplicador')).toBeInTheDocument();
    expect(api.routes()).toContain(`GET /v1/workflows/${FUNCTION_ID}/versions/1/definition`);
  });

  it('se a versão não puder ser lida, os blocos de dentro aparecem pelo id', async () => {
    const api = simulateApi();
    api.respond(`GET /v1/workflows/${FUNCTION_ID}/versions/1/definition`, json({ type: 'about:blank', title: 'Proibido', status: 403, detail: 'Sem permissão.', code: 'no_permission' }, 403));
    renderResult(RUN);

    const nodes = within(componentSection()).getByRole('list', { name: NODES });
    expect(within(nodes).getByText('td_multiplicador')).toBeInTheDocument();
    expect(within(nodes).getByText('Regra 4')).toBeInTheDocument();
  });

  it('Recolher esconde o que há dentro e Expandir mostra de novo', async () => {
    const user = userEvent.setup({ delay: null });
    renderResult(RUN, FROZEN);

    const toggle = screen.getByRole('button', { name: 'Recolher Pontuação' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await user.click(toggle);
    expect(screen.getByRole('button', { name: 'Expandir Pontuação' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('list', { name: NODES })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Saídas de Pontuação')).not.toBeInTheDocument();
    // The title stays: it is what says what ran.
    expect(screen.getByText('Pontuação da campanha · v1')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Expandir Pontuação' }));
    expect(screen.getByRole('list', { name: NODES })).toBeInTheDocument();
  });

  it('um erro com caminho mostra "Pontuação › calc_pontos" e o bloco de dentro que falhou', () => {
    renderResult(FAILED_RUN, FROZEN);

    const error = screen.getByText(/^Pontuação › calc_pontos: O resultado de Pontos ficou nulo/);
    expect(error.closest('p')).toHaveClass('fc-unit-run-error');
    const nodes = within(componentSection()).getByRole('list', { name: NODES });
    const failed = within(nodes).getByText('Pontos').closest('li')!;
    expect(within(failed).getByText('erro')).toBeInTheDocument();
    expect(within(failed).getByText('null_result')).toBeInTheDocument();
  });

  it('um erro de um bloco fora de componente continua pelo nome do bloco, sem caminho', () => {
    const run: Schemas['UnitRunTrace'] = {
      ...RUN,
      status: 'error',
      nodes: [],
      error: { node_id: null, path: null, code: 'no_match', message: 'Registro não achado.', values: {} },
    };
    renderResult(run);

    expect(screen.getByText('Fonte do lote: Registro não achado.')).toBeInTheDocument();
  });

  it('dois níveis: o componente de dentro abre à parte, com o caminho todo no erro', () => {
    const inner: ComponentNode = {
      type: 'component',
      node_id: 'bonus',
      status: 'error',
      component: { workflow_id: '8b9c0d1e-2f3a-4b5c-9d6e-7f8a9b0c1d22', workflow_name: 'Bônus', version: 2 },
      inputs: { pontos: '16.50' },
      inputs_truncated: {},
      outputs: {},
      nodes: [{ type: 'calculation', node_id: 'calc_bonus', status: 'error', values: {}, matched_rule: null, warnings: [], error: { code: 'division_by_zero', message: 'Divisão por zero.' } }],
    };
    const run: Schemas['UnitRunTrace'] = {
      ...FAILED_RUN,
      nodes: [{ ...OK_COMPONENT, status: 'error', outputs: {}, nodes: [inner] }],
      error: { node_id: INSTANCE_ID, path: [INSTANCE_ID, 'bonus', 'calc_bonus'], code: 'division_by_zero', message: 'Divisão por zero.', values: {} },
    };
    const frozen: FrozenComponents = {
      ...FROZEN,
      [`${INSTANCE_ID}/bonus`]: {
        workflow_id: '8b9c0d1e-2f3a-4b5c-9d6e-7f8a9b0c1d22',
        workflow_name: 'Bônus',
        version: 2,
        definition: functionDefinition([{ ...functionNodes()[3]!, id: 'calc_bonus', name: 'Cálculo do bônus' }]),
        variable_types: {},
      },
    };
    renderResult(run, frozen);

    expect(screen.getByText(/^Pontuação › bonus › calc_bonus: Divisão por zero\./)).toBeInTheDocument();
    const outer = within(componentSection()).getByRole('list', { name: NODES });
    expect(within(outer).getByText('bonus')).toBeInTheDocument();
    expect(within(outer).getByText('Bônus · v2')).toBeInTheDocument();
    // The nested section is named by the id of the instance in the function (the name lives in the function).
    const nested = within(outer).getByRole('list', { name: 'Blocos de bonus' });
    expect(within(nested).getByText('Cálculo do bônus')).toBeInTheDocument();
  });
});
