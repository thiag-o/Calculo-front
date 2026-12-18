import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
// The layout React Flow needs in jsdom (sets up the browser features as a side effect).
import '../canvas/canvas.test-support';
import { Editor } from '../Editor';
import {
  DRAFT,
  DRAFT_ROUTE,
  WORKFLOW,
  WORKFLOW_ID,
  WORKFLOW_ROUTE,
  json,
  renderScreen,
  simulateApi,
  type SimulatedApi,
} from '../draft/editor.test-support';

// The editor of a workflow função (E12-24), mounted as the module mounts it, against the editor of a lote.

const SLOW = { timeout: 4000 };
const PERMISSIONS = ['workflows.view', 'workflows.edit', 'simulations.run', 'executions.view', 'executions.trigger', 'versions.submit'];
const RUN_ROUTE = `POST /v1/workflows/${WORKFLOW_ID}/draft/unit-runs`;
const FUNCTION_REASON = 'Um workflow função não tem fonte de registros. Use Calcular com as entradas.';

/** The trace of a function run: the Calculation block and the outputs. */
const TRACE: Schemas['UnitRunTrace'] = {
  status: 'ok',
  record_key: null,
  inputs: [],
  nodes: [
    { type: 'decision_table', node_id: 'td_elegibilidade', status: 'ok', values: { fator: '0.1500' }, matched_rule: 0, warnings: [], error: null },
    { type: 'calculation', node_id: 'calc_pontos', status: 'ok', values: { pontos: '225.00' }, matched_rule: null, warnings: [], error: null },
  ],
  outputs: { pontos: '225.00' },
  input_hash: 'sha256:75165c8bcd4ca4b534982d17cc7dd60932f8b98416eda295284fc4c82bc6e14f',
  output_hash: 'sha256:83590128dbe351da686faeeaf3010823a271e47971ff01329fa1f8b37fcc098f',
  error: null,
  warnings: [],
};

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi(PERMISSIONS);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function openEditor(kind: 'batch' | 'function') {
  api = simulateApi(PERMISSIONS);
  const draft: Schemas['Draft'] = { ...DRAFT, definition: { ...DRAFT.definition, kind } };
  api.respond(DRAFT_ROUTE, json(draft));
  api.respond(WORKFLOW_ROUTE, json({ ...WORKFLOW, kind }));
  api.respond(RUN_ROUTE, json(TRACE));
  return renderScreen(<Editor workflowId={WORKFLOW_ID} onBack={vi.fn()} onOpenExecution={vi.fn()} />);
}

const region = () => screen.findByRole('region', { name: 'Editor de Pontuação de exemplo' }, SLOW);

describe('editor de uma função: barra', () => {
  it('não tem Executar lote nem Simular, tem o texto "Função · roda como componente" e Rodar testes', async () => {
    openEditor('function');
    const editor = await region();
    const bar = editor.querySelector<HTMLElement>('.fc-editor-bar')!;

    expect(within(bar).getByText('Função · roda como componente')).toBeInTheDocument();
    expect(within(bar).queryByRole('button', { name: 'Executar lote' })).not.toBeInTheDocument();
    expect(within(bar).queryByRole('button', { name: 'Simular' })).not.toBeInTheDocument();
    expect(within(bar).getByRole('button', { name: 'Rodar testes' })).toBeInTheDocument();
    expect(within(bar).getByRole('button', { name: /Enviar para revisão/ })).toBeInTheDocument();
  });

  it('o editor de um lote fica como era: Executar lote e Simular, sem o texto da função', async () => {
    openEditor('batch');
    const editor = await region();
    const bar = editor.querySelector<HTMLElement>('.fc-editor-bar')!;

    expect(within(bar).getByRole('button', { name: 'Executar lote' })).toBeInTheDocument();
    expect(within(bar).getByRole('button', { name: /Simular/ })).toBeInTheDocument();
    expect(within(bar).queryByText('Função · roda como componente')).not.toBeInTheDocument();
  });
});

describe('editor de uma função: painéis', () => {
  it('o painel do workflow não tem Parâmetros; o do lote tem', async () => {
    openEditor('function');
    const functionEditor = await region();
    expect(within(functionEditor).getByText('Política de erro')).toBeInTheDocument();
    expect(within(functionEditor).queryByText('Parâmetros')).not.toBeInTheDocument();
    expect(within(functionEditor).queryByRole('button', { name: 'Adicionar parâmetro' })).not.toBeInTheDocument();
    cleanup();

    openEditor('batch');
    const batchEditor = await region();
    expect(await within(batchEditor).findByRole('button', { name: 'Adicionar parâmetro' })).toBeInTheDocument();
  });

  it('a Prévia fica desabilitada com o motivo', async () => {
    const { user } = openEditor('function');
    const editor = await region();

    await user.click(within(editor).getByRole('tab', { name: 'Prévia' }));
    const run = await within(editor).findByRole('button', { name: 'Rodar prévia' });
    expect(run).toHaveAttribute('aria-disabled', 'true');
    expect(within(editor).getByText(FUNCTION_REASON)).toBeInTheDocument();
  });

  it('a barra de blocos não tem o Estado, e a de um lote tem', async () => {
    openEditor('function');
    const functionEditor = await region();
    const functionTools = await within(functionEditor).findByRole('toolbar', { name: 'Incluir bloco' }, SLOW);
    expect(within(functionTools).getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Cálculo',
      'Tabela de Decisão',
      'Fonte',
      'Fonte Múltiplo',
    ]);
    cleanup();

    openEditor('batch');
    const batchEditor = await region();
    const batchTools = await within(batchEditor).findByRole('toolbar', { name: 'Incluir bloco' }, SLOW);
    expect(within(batchTools).getByRole('button', { name: 'Estado' })).toBeInTheDocument();
  });

  it('as entradas e as saídas têm os títulos do componente', async () => {
    const { user } = openEditor('function');
    const editor = await region();

    await user.click(within(editor).getByRole('treeitem', { name: /Entradas/ }));
    expect(await within(editor).findByRole('heading', { name: 'Entradas do componente' })).toBeInTheDocument();
    await user.click(within(editor).getByRole('treeitem', { name: /Saída/ }));
    expect(await within(editor).findByRole('heading', { name: 'Saídas do componente' })).toBeInTheDocument();
    expect(within(editor).getByText('Só saída linear.')).toBeInTheDocument();
  });
});

describe('editor de uma função: Calcular', () => {
  it('envia a revisão e as entradas digitadas e mostra o trace', async () => {
    const { user } = openEditor('function');
    const editor = await region();

    await user.click(within(editor).getByRole('tab', { name: 'Calcular' }));
    await user.click(await within(editor).findByRole('textbox', { name: 'valor_item' }, SLOW));
    await user.paste('1.500,00');
    await user.click(within(editor).getByRole('textbox', { name: 'categoria' }));
    await user.paste('A');
    await user.click(within(editor).getByRole('button', { name: 'Calcular' }));

    expect(await within(editor).findByRole('heading', { name: 'Resultado' }, SLOW)).toBeInTheDocument();
    const [body] = api.bodiesTo(RUN_ROUTE) as { revision: number; inputs: Record<string, unknown> }[];
    expect(body).toMatchObject({ revision: 3, inputs: { valor_item: '1500.00', categoria: 'A' } });
    expect(body).not.toHaveProperty('record_key');
    await waitFor(() => expect(within(editor).getAllByText('225,00').length).toBeGreaterThan(0));
  });
});
