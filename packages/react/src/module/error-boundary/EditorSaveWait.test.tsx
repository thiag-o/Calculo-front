import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useNavigate } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Schemas } from '../../api';
import type { FormulaEditorProps } from '../../formula';
import { FluxoModule } from '../FluxoCalculo';
import { API, json, pendingResponse, problem, sessionWith, simulateApi, simulateWidth } from '../module.test-support';
import { RoutedWorkflows, WORKFLOW_EDITOR_PATH, type ScreenDefinition } from '../screens';

// The real editor, full screen: a change not saved yet, the screen falls while drawing, and **Tentar de novo** brings the editor back. The
// save the editor makes on the way out is still going: the editor reads the draft only after it (so it opens on the new revision), and
// if the save fails the screen comes back anyway. This is what D325 asks of the retry; the wait itself lives in the editor's read of the
// draft (`editor/draft/queries.ts`), and this test is what warns if it goes away.

// React Flow measures the nodes and reads the zoom of the viewport; jsdom has neither layout nor DOMMatrix.
class Matrix {
  m22 = 1;
}
(globalThis as { DOMMatrixReadOnly?: unknown }).DOMMatrixReadOnly ??= Matrix;
Object.defineProperties(HTMLElement.prototype, {
  offsetWidth: { configurable: true, get: () => 200 },
  offsetHeight: { configurable: true, get: () => 80 },
});
(SVGElement.prototype as SVGElement & { getBBox?: () => DOMRect }).getBBox ??= () => ({ x: 0, y: 0, width: 0, height: 0 }) as DOMRect;

const broken = vi.hoisted(() => ({ formula: false }));

// The Monaco editor has its own tests; here a plain field stands for it, and it fails to draw on command.
vi.mock('../../formula', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../formula')>()),
  FormulaEditor: ({ value, onChange, readOnly, 'aria-label': label }: FormulaEditorProps) => {
    if (broken.formula) throw new TypeError('Cannot read properties of undefined (reading "name")');
    return <textarea aria-label={label} value={value} readOnly={readOnly} onChange={(event) => onChange(event.target.value)} />;
  },
}));

const SLOW = { timeout: 4000 };
const WORKFLOW_ID = '3c9d1e2f-7a8b-4c5d-9e0f-1a2b3c4d5e6f';
const BRUNO = { id: '8a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', name: 'Bruno Lima' };
const DRAFT_ROUTE = `GET /v1/workflows/${WORKFLOW_ID}/draft`;
const SAVE_ROUTE = `PUT /v1/workflows/${WORKFLOW_ID}/draft`;

const WORKFLOW: Schemas['Workflow'] = {
  id: WORKFLOW_ID,
  name: 'Pontuação de exemplo',
  objective: null,
  kind: 'batch',
  updated_at: '2026-11-18T14:05:00Z',
  updated_by: BRUNO,
  draft: { revision: 3, updated_at: '2026-11-18T14:05:00Z', updated_by: BRUNO, node_count: 1, problem_count: 0 },
  created_at: '2026-11-18T13:40:00Z',
  created_by: BRUNO,
  published_version: { number: 1, message: 'Primeira versão', published_at: '2026-11-18T15:00:00Z', published_by: BRUNO },
  open_version: null,
  test_case_count: 0,
};

const DRAFT: Schemas['Draft'] = {
  workflow_id: WORKFLOW_ID,
  revision: 3,
  definition: {
    schema_version: 7,
    kind: 'batch',
    settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' }, error_limit_percent: '5', trace_level: 'standard', pre_validation_alert_percent: '1' },
    parameters: [],
    root: {
      batch_source: null,
      inputs: [{ name: 'valor_item', cardinality: 'linear', type: 'decimal', scale: 2 }],
      nodes: [
        {
          id: 'calc_pontos',
          type: 'calculation',
          name: 'Pontos',
          description: null,
          position: { x: 0, y: 0 },
          expression: 'valor_item * 2',
          output: { name: 'pontos', type: 'decimal', scale: 2 },
          rounding_mode: null,
          error_policy: null,
          default_value: null,
        },
      ],
      output: { fields: [{ name: 'pontos', variable: 'pontos' }] },
    },
  },
  problems: [],
  symbols: [
    { name: 'valor_item', type: 'decimal', scale: 2, cardinality: 'linear', list: null, origin: 'input', node_id: null, group_id: null, scope: null },
    { name: 'pontos', type: 'decimal', scale: 2, cardinality: 'linear', list: null, origin: 'calculation', node_id: 'calc_pontos', group_id: null, scope: null },
  ],
  dependencies: [{ node_id: 'calc_pontos', reads: ['valor_item'] }],
  order: ['calc_pontos'],
  components: [],
  workflow_dependencies: [],
  groups: [],
  updated_at: '2026-11-18T14:05:00Z',
  updated_by: BRUNO,
};

const ANALYSIS: Schemas['Analysis'] = {
  problems: [],
  symbols: DRAFT.symbols,
  dependencies: DRAFT.dependencies,
  order: DRAFT.order,
  groups: [],
  components: [],
  workflow_dependencies: [],
};

function GoToEditor() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => void navigate(`/workflows/${WORKFLOW_ID}/editor`)}>
      Ir ao editor
    </button>
  );
}

const screens: readonly ScreenDefinition[] = [
  { id: 'start', label: 'Começo', path: 'start', icon: null, content: <GoToEditor /> },
  { id: 'workflows', label: 'Workflows', path: 'workflows', icon: null, nested: true, fullScreenPath: WORKFLOW_EDITOR_PATH, content: <RoutedWorkflows /> },
];

/** The server of the test: the draft it holds, and a save that only answers when the test says so. */
function simulateServer(saveAnswer: () => Response) {
  let current = DRAFT;
  const save = pendingResponse();
  const api = simulateApi({
    'GET /v1/session': json(sessionWith(['workflows.view', 'workflows.edit'])),
    [`GET /v1/workflows/${WORKFLOW_ID}`]: json(WORKFLOW),
    [DRAFT_ROUTE]: () => json(current),
    [`POST /v1/workflows/${WORKFLOW_ID}/draft/analysis`]: json(ANALYSIS),
    [SAVE_ROUTE]: async (request) => {
      const body = (await request.clone().json()) as { definition: Schemas['WorkflowDefinition'] };
      const answer = await save.promise;
      if (answer.ok) current = { ...DRAFT, revision: DRAFT.revision + 1, definition: body.definition };
      return answer.ok ? json(current) : answer;
    },
  });
  return { api, answerSave: () => save.deliver(saveAnswer()), draftReads: () => api.calls().filter((call) => call === DRAFT_ROUTE).length };
}

beforeEach(() => {
  broken.formula = false;
  simulateWidth(1440);
  window.history.replaceState(null, '', '/sistema-do-cliente');
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Opens the editor, renames the block (a change not saved yet) and makes the editor fail to draw: the screen falls, the editor leaves
 * and the save it makes on the way out goes out and stays on the way. */
async function fallWithPendingChange(server: ReturnType<typeof simulateServer>) {
  const user = userEvent.setup({ delay: null });
  render(<FluxoModule apiUrl={API} token="token-de-incorporacao" navigation="memory" screens={screens} screen="start" />);
  await user.click(await screen.findByRole('button', { name: 'Ir ao editor' }));
  const editor = await screen.findByRole('region', { name: 'Editor de Pontuação de exemplo' }, SLOW);
  fireEvent.click(await within(editor).findByRole('group', { name: /^Pontos, Cálculo/ }, SLOW));
  fireEvent.change(await within(editor).findByRole('textbox', { name: /^Nome do bloco/ }, SLOW), { target: { value: 'Pontos do item' } });
  await within(editor).findByRole('group', { name: /^Pontos do item, Cálculo/ }, SLOW);

  broken.formula = true;
  fireEvent.change(within(editor).getByRole('textbox', { name: /^Fórmula/ }), { target: { value: 'valor_item * 3' } });

  expect(await screen.findByRole('alert', undefined, SLOW)).toHaveTextContent('Não foi possível mostrar esta tela.');
  await waitFor(() => expect(server.api.calls()).toContain(SAVE_ROUTE), SLOW);
  broken.formula = false;
  return user;
}

describe('Tentar de novo e o salvamento do editor que ainda está saindo', () => {
  it('a busca do rascunho espera o PUT responder, e o editor abre na revisão nova, com a mudança', async () => {
    const server = simulateServer(() => json({}));
    const user = await fallWithPendingChange(server);
    const readsBeforeRetry = server.draftReads();
    // The one read the editor made when it opened.
    expect(readsBeforeRetry).toBe(1);

    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    // The editor is drawn again, with the draft dropped from the cache, and starts reading it.
    await screen.findByText('Carregando o editor', undefined, SLOW);
    await act(async () => {});
    // The save is still on the way: no read of the draft goes out.
    expect(server.draftReads()).toBe(readsBeforeRetry);

    await act(async () => server.answerSave());

    const editor = await screen.findByRole('region', { name: 'Editor de Pontuação de exemplo' }, SLOW);
    expect(server.draftReads()).toBe(readsBeforeRetry + 1);
    // What the editor opened on is the draft the save wrote (revision 4, with the new name), not the one before it.
    expect(await within(editor).findByRole('group', { name: /^Pontos do item, Cálculo/ }, SLOW)).toBeInTheDocument();
  });

  it('se o PUT falha, a tela volta mesmo assim: o botão não fica preso', async () => {
    const server = simulateServer(() => problem(500, 'internal_error'));
    const user = await fallWithPendingChange(server);
    const readsBeforeRetry = server.draftReads();

    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    await screen.findByText('Carregando o editor', undefined, SLOW);
    await act(async () => {});
    expect(server.draftReads()).toBe(readsBeforeRetry);

    await act(async () => server.answerSave());

    const editor = await screen.findByRole('region', { name: 'Editor de Pontuação de exemplo' }, SLOW);
    expect(server.draftReads()).toBe(readsBeforeRetry + 1);
    // The save failed: the server still has the old draft, and the editor brings back the change it kept in memory, as it does when closed.
    expect(await within(editor).findByRole('group', { name: /^Pontos do item, Cálculo/ }, SLOW)).toBeInTheDocument();
    // (the editor may offer its own "Tentar de novo" for the save that failed: what is gone is the message of the screen that fell)
    expect(screen.queryByText('Não foi possível mostrar esta tela.')).not.toBeInTheDocument();
  });
});
