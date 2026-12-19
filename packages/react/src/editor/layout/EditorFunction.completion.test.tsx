import { act, cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
// The layout React Flow needs in jsdom (sets up the browser features as a side effect).
import '../canvas/canvas.test-support';
import { Editor } from '../Editor';
import { ANALYSIS_DELAY_MS, SAVE_DELAY_MS } from '../draft';
import {
  ANALYSIS_ROUTE,
  DRAFT,
  DRAFT_ROUTE,
  SAVE_ROUTE,
  WORKFLOW,
  WORKFLOW_ID,
  WORKFLOW_ROUTE,
  json,
  renderScreen,
  simulateApi,
  type SimulatedApi,
} from '../draft/editor.test-support';

// A function just created (or born from Componentizar) comes from the backend without `parameters`, without `root.batch_source` and
// with only two settings (ensaio do épico 12, item 1). The editor completes it where it reads it: the page opens, and the
// completion is not a change, so nothing is pending and nothing is saved.

const SLOW = { timeout: 4000 };
const PERMISSIONS = ['workflows.view', 'workflows.edit', 'simulations.run', 'executions.view', 'executions.trigger', 'versions.submit'];

/** The draft of a function as the backend writes it for a new one. */
const NEW_FUNCTION: Schemas['Draft'] = {
  ...DRAFT,
  definition: {
    schema_version: 7,
    kind: 'function',
    settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' } },
    root: { inputs: [], nodes: [], output: { fields: [] } },
  },
  problems: [{ code: 'function_without_output', message: 'A função precisa de uma saída.', path: 'root.output', node_id: null, start: null, end: null, suggestion: null }],
};

let api: SimulatedApi;

beforeEach(() => {
  api = simulateApi(PERMISSIONS);
  api.respond(DRAFT_ROUTE, json(NEW_FUNCTION));
  api.respond(WORKFLOW_ROUTE, json({ ...WORKFLOW, kind: 'function' }));
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.unstubAllGlobals();
});

const open = () => renderScreen(<Editor workflowId={WORKFLOW_ID} onBack={vi.fn()} onOpenExecution={vi.fn()} />);
const region = () => screen.findByRole('region', { name: 'Editor de Pontuação de exemplo' }, SLOW);

describe('editor de uma função nova, sem parameters', () => {
  it('abre a tela em vez de uma página em branco, sem a seção Parâmetros', async () => {
    open();
    const editor = await region();

    expect(within(editor).getByText('Função · roda como componente')).toBeInTheDocument();
    expect(within(editor).queryByRole('group', { name: 'Parâmetros' })).not.toBeInTheDocument();
  });

  it('completar não marca o rascunho como alterado nem grava: passado o tempo do salvamento automático, nenhum PUT saiu', async () => {
    open();
    const editor = await region();
    expect(within(editor).getByText(/^Salvo/)).toBeInTheDocument();

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    await act(() => vi.advanceTimersByTimeAsync(Math.max(SAVE_DELAY_MS, ANALYSIS_DELAY_MS) * 3));

    expect(api.calledTimes(SAVE_ROUTE)).toBe(0);
    expect(api.calledTimes(ANALYSIS_ROUTE)).toBe(0);
    expect(within(editor).getByText(/^Salvo/)).toBeInTheDocument();
    expect(within(editor).queryByText('Salvando…')).not.toBeInTheDocument();

    // Closing the editor saves what is pending: a completion taken for a change would save here.
    vi.useRealTimers();
    cleanup();
    await act(() => Promise.resolve());
    expect(api.calledTimes(SAVE_ROUTE)).toBe(0);
  });
});
