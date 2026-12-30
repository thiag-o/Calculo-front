import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditorScreen } from '.';
import { DRAFT, DraftProbe, WORKFLOW_ID, json, problem, renderScreen, simulateApi, type SimulatedApi } from '../draft/editor.test-support';
import type { Schemas } from '../../api';

const TRIGGER_ROUTE = `POST /v1/workflows/${WORKFLOW_ID}/executions`;
const EXECUTION_ID = '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d';
const ANA = { id: '5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b', name: 'Ana Souza' };

/** The execution the API creates for the batch (`pending`). */
const CREATED: Schemas['Execution'] = {
  parent_execution: null,
  propagated_from: null,
  dependencies: [],
  id: EXECUTION_ID,
  workflow_id: WORKFLOW_ID,
  workflow_name: 'Pontuação de exemplo',
  draft_revision: DRAFT.revision,
  workflow_version: null,
  component_overrides: null,
  status: 'pending',
  abort_reason: null,
  cancel_requested_at: null,
  next_retry_at: null,
  parameters: {},
  now: '2026-11-21T15:00:00Z',
  trace_level: 'standard',
  error_limit_percent: '5',
  triggered_by: ANA,
  created_at: '2026-11-21T15:00:00Z',
  started_at: null,
  data_read_at: null,
  finished_at: null,
  total_records: null,
  progress: { chunks_done: 0, records_done: 0 },
  totals: { read: 0, ok: 0, ok_with_warnings: 0, error: 0, ignored: 0, filtered: 0, dismissed: 0, blocked: 0 },
  error_groups: [],
  output: { available: false, expires_at: null, rows: null },
  mode: 'batch',
  schedule: null,
  pre_validation: null,
  source_counts: [],
  overlap_of: null,
  reference_file: null,
  comparison: null,
  state_application: null,
  origin_execution: null,
  confirmation: null,
  diff_summary: null,
  files_read: [],
  cancellation_reason: null,
  state_reprocessing: null,
};

let api: SimulatedApi;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function openEditor(permissions: string[], onOpenExecution?: (id: string) => void) {
  api = simulateApi(permissions);
  api.respond(TRIGGER_ROUTE, json(CREATED, 201));
  api.respond(`GET /v1/workflows/${WORKFLOW_ID}/versions/1/definition`, json({ draft_revision: DRAFT.revision, definition: DRAFT.definition }));
  return renderScreen(
    <EditorScreen workflowId={WORKFLOW_ID} onBack={() => {}} onOpenExecution={onOpenExecution} canvas={<DraftProbe />} />,
  );
}

const bar = () => screen.getByRole('banner');

describe('Editor: a barra em dois grupos (estilos §15)', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it('o nome e o estado ficam num grupo e as ações noutro, para as ações descerem juntas quando a barra não cabe numa linha', async () => {
    openEditor(['workflows.view', 'executions.view', 'executions.trigger', 'versions.submit'], vi.fn());

    const header = await screen.findByRole('banner');
    await screen.findByText('Rascunho');
    const groups = Array.from(header.children);
    expect(groups.map((group) => group.className)).toEqual(['fc-editor-bar-start', 'fc-editor-bar-actions']);
    const [start, actions] = groups as [HTMLElement, HTMLElement];
    expect(within(start).getByRole('navigation', { name: 'Você está em' })).toBeInTheDocument();
    expect(within(start).getByText('Rascunho')).toBeInTheDocument();
    expect(within(start).queryByRole('button', { name: 'Executar lote' })).not.toBeInTheDocument();
    expect(within(actions).getByRole('button', { name: 'Executar lote' })).toBeInTheDocument();
    expect(within(actions).getByRole('button', { name: 'Rodar testes' })).toBeInTheDocument();
  });
});

describe('Editor: Executar lote na barra', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it('com executions.trigger, o botão fica na barra e o lote disparado abre o painel da execução nova', async () => {
    const onOpenExecution = vi.fn();
    const { user } = openEditor(['workflows.view', 'executions.view', 'executions.trigger'], onOpenExecution);

    await user.click(await within(await screen.findByRole('banner')).findByRole('button', { name: 'Executar lote' }));
    const dialog = await screen.findByRole('dialog', { name: 'Executar lote' });
    expect(within(dialog).getByText('Versão 1')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Executar lote' }));

    await waitFor(() => expect(onOpenExecution).toHaveBeenCalledWith(EXECUTION_ID));
    expect(api.callCount(TRIGGER_ROUTE)).toBe(1);
  });

  it('sem executions.view, o lote é criado, a barra fica onde está e avisa, sem abrir o painel', async () => {
    const onOpenExecution = vi.fn();
    const { user } = openEditor(['workflows.view', 'executions.trigger'], onOpenExecution);

    await user.click(await within(await screen.findByRole('banner')).findByRole('button', { name: 'Executar lote' }));
    const dialog = await screen.findByRole('dialog', { name: 'Executar lote' });
    await user.click(within(dialog).getByRole('button', { name: 'Executar lote' }));

    expect(await within(bar()).findByText('Lote criado. Você não tem permissão para acompanhar as execuções.')).toBeInTheDocument();
    expect(api.callCount(TRIGGER_ROUTE)).toBe(1);
    expect(onOpenExecution).not.toHaveBeenCalled();
  });

  it('sem executions.trigger (o Aprovador e o Auditor), a barra não tem o botão', async () => {
    openEditor(['workflows.view', 'executions.view', 'traces.view'], vi.fn());

    await screen.findByRole('banner');
    await screen.findByText('Rascunho');
    expect(within(bar()).queryByRole('button', { name: 'Executar lote' })).not.toBeInTheDocument();
  });

  it('sem onOpenExecution (o editor fora do módulo completo), a barra não tem o botão', async () => {
    openEditor(['workflows.view', 'executions.trigger']);

    await screen.findByRole('banner');
    await screen.findByText('Rascunho');
    expect(within(bar()).queryByRole('button', { name: 'Executar lote' })).not.toBeInTheDocument();
  });
});

describe('Editor: nota de sobreposição do Executar lote', () => {
  const OVERLAP = {
    id: '6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c01',
    status: 'completed',
    created_at: '2026-11-01T05:00:00Z',
    finished_at: '2026-11-01T05:09:30Z',
    triggered_by: ANA,
    schedule: null,
  };

  async function triggerOverlap(permissions: string[], onOpenExecution: (id: string) => void) {
    const { user } = openEditor(permissions, onOpenExecution);
    api.respond(TRIGGER_ROUTE, json({ type: 'about:blank', title: 'Erro', status: 409, detail: 'x', code: 'scope_already_delivered', overlapping: [OVERLAP] }, 409));
    await user.click(await within(await screen.findByRole('banner')).findByRole('button', { name: 'Executar lote' }));
    const dialog = await screen.findByRole('dialog', { name: 'Executar lote' });
    await within(dialog).findByText('Versão 1');
    await user.click(within(dialog).getByRole('button', { name: 'Executar lote' }));
    return { user, dialog };
  }

  it('a execução da nota vira um link que abre o painel dela, com executions.view', async () => {
    const onOpenExecution = vi.fn();
    const { user, dialog } = await triggerOverlap(['workflows.view', 'executions.view', 'executions.trigger'], onOpenExecution);

    await user.click(await within(dialog).findByRole('button', { name: /Abrir a execução de/ }));

    expect(onOpenExecution).toHaveBeenCalledWith(OVERLAP.id);
  });

  it('sem executions.view, a nota lista as execuções sem link', async () => {
    const { dialog } = await triggerOverlap(['workflows.view', 'executions.trigger'], vi.fn());

    expect(await within(dialog).findByText('Este escopo já foi entregue')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /Abrir a execução de/ })).not.toBeInTheDocument();
  });
});

describe('Editor: Simular na barra', () => {
  const SIMULATE_ROUTE = `POST /v1/workflows/${WORKFLOW_ID}/simulations`;
  const SIMULATOR = ['workflows.view', 'workflows.edit', 'simulations.run', 'executions.view'];

  function openSimulator(permissions: string[], onOpenExecution?: (id: string) => void) {
    const view = openEditor(permissions, onOpenExecution);
    api.respond(SIMULATE_ROUTE, json({ ...CREATED, mode: 'simulation' }, 202));
    return view;
  }

  const simulateButton = async () => within(await screen.findByRole('banner')).findByRole('button', { name: 'Simular' });

  it('com simulations.run, o botão fica entre Rodar testes e Enviar para revisão, sem Enviar habilitado antes dele', async () => {
    openSimulator([...SIMULATOR, 'versions.submit'], vi.fn());

    await simulateButton();
    const names = within(bar())
      .getAllByRole('button')
      .map((button) => button.textContent);
    expect(names.indexOf('Rodar testes')).toBeLessThan(names.indexOf('Simular'));
    expect(names.indexOf('Simular')).toBeLessThan(names.indexOf('Enviar para revisão'));
  });

  it('sem simulations.run, o botão não aparece', async () => {
    openSimulator(['workflows.view', 'workflows.edit', 'executions.view'], vi.fn());

    await screen.findByText('Rascunho');
    expect(within(bar()).queryByRole('button', { name: 'Simular' })).not.toBeInTheDocument();
  });

  it('sem onOpenExecution (o editor fora do módulo completo), o botão não aparece', async () => {
    openSimulator(SIMULATOR);

    await screen.findByText('Rascunho');
    expect(within(bar()).queryByRole('button', { name: 'Simular' })).not.toBeInTheDocument();
  });

  it('abre o diálogo do rascunho salvo, envia {revision, parameters} e abre o painel da simulação', async () => {
    const onOpenExecution = vi.fn();
    const { user } = openSimulator(SIMULATOR, onOpenExecution);

    const button = await simulateButton();
    await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'));
    await user.click(button);
    const dialog = await screen.findByRole('dialog', { name: 'Simular' });
    expect(await within(dialog).findByText(`Rascunho · revisão ${DRAFT.revision}`)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Simular' }));

    await waitFor(() => expect(onOpenExecution).toHaveBeenCalledWith(EXECUTION_ID));
    expect(api.bodiesTo(SIMULATE_ROUTE)).toEqual([{ revision: DRAFT.revision, parameters: {} }]);
  });

  it('sem executions.view, a simulação é criada e a barra avisa, sem abrir o painel', async () => {
    const onOpenExecution = vi.fn();
    const { user } = openSimulator(['workflows.view', 'workflows.edit', 'simulations.run'], onOpenExecution);

    const button = await simulateButton();
    await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'));
    await user.click(button);
    const dialog = await screen.findByRole('dialog', { name: 'Simular' });
    await within(dialog).findByText(`Rascunho · revisão ${DRAFT.revision}`);
    await user.click(within(dialog).getByRole('button', { name: 'Simular' }));

    expect(await within(bar()).findByText('Simulação criada. Você não tem permissão para acompanhar as execuções.')).toBeInTheDocument();
    expect(onOpenExecution).not.toHaveBeenCalled();
  });

  it('o 409 draft_conflict mostra o texto da API no diálogo e não abre o painel', async () => {
    const onOpenExecution = vi.fn();
    const { user } = openSimulator(SIMULATOR, onOpenExecution);
    api.respond(SIMULATE_ROUTE, problem(409, 'draft_conflict', { current_revision: DRAFT.revision + 1 }));

    const button = await simulateButton();
    await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'));
    await user.click(button);
    const dialog = await screen.findByRole('dialog', { name: 'Simular' });
    await within(dialog).findByText(`Rascunho · revisão ${DRAFT.revision}`);
    await user.click(within(dialog).getByRole('button', { name: 'Simular' }));

    expect(await within(dialog).findByText('Texto do servidor para draft_conflict.')).toBeInTheDocument();
    expect(onOpenExecution).not.toHaveBeenCalled();
  });

  it('pelo teclado: Enter no botão abre o diálogo e Esc fecha devolvendo o foco ao botão', async () => {
    const { user } = openSimulator(SIMULATOR, vi.fn());

    const button = await simulateButton();
    await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'));
    button.focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('dialog', { name: 'Simular' });
    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(button).toHaveFocus();
  });
});
