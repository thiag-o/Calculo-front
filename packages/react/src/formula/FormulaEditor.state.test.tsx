/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FormulaEditor, type FormulaEditorProps, type FormulaSymbol, type WorkflowProblem } from '.';
import { createFakeMonaco, renderWithProviders, STATE_SYMBOLS, type FakeMonaco } from './formula.test-support';
import { MARKER_OWNER } from './language';
import { loadMonaco } from './loadMonaco';

// The names of the state value (E9-23) in the formula editor: `estado` only in the update rule of its State block,
// `estado_antes` and `estado_depois` only in the formulas of its outputs, read from the `symbols` of the analysis. Monaco is
// simulated (formula.test-support); the plain field of reserve offers them in the `onde` of an aggregation.
vi.mock('./loadMonaco', () => ({ loadMonaco: vi.fn() }));
const load = vi.mocked(loadMonaco);

/** formula.css as text: the square of each category is a rule on Monaco's icon class. */
const formulaCss = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'formula.css'), 'utf8');

let fake: FakeMonaco;

beforeEach(() => {
  fake = createFakeMonaco();
  load.mockReset();
  load.mockResolvedValue(fake.monaco);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Controlled(props: Partial<FormulaEditorProps> & { initial?: string }) {
  const { initial = '', ...rest } = props;
  const [value, setValue] = useState(initial);
  return (
    <>
      <FormulaEditor context="calculation" aria-label="Regra de atualização de Orçamento" symbols={STATE_SYMBOLS} {...rest} value={value} onChange={setValue} />
      <span data-testid="valor">{value}</span>
    </>
  );
}

async function editorReady() {
  await waitFor(() => expect(fake.state.editors).toHaveLength(1));
  return fake.editor();
}

const labelOf = (item: Record<string, unknown>) => (item.label as { label: string }).label;
const STATE_NAMES = ['estado', 'estado_antes', 'estado_depois'];
/** The autocomplete items named like the state value, as `name · detail`. */
const stateItems = (items: Record<string, unknown>[]) =>
  items.filter((item) => STATE_NAMES.includes(labelOf(item))).map((item) => `${labelOf(item)} · ${String(item.detail)}`);

/** A problem of a State block on `[start, end)` (code points), as in the contract example `AnalysisStateProblems`. */
function stateProblem(code: WorkflowProblem['code'], message: string, path: string, start: number, end: number): WorkflowProblem {
  return { code, message, path, node_id: 'orcamento', start, end, suggestion: null };
}

const NOT_ALLOWED_MESSAGE = 'Na regra de atualização, use estado. Nas saídas, use estado_antes e estado_depois.';

describe('nomes do Estado no autocomplete do Monaco', () => {
  it('na regra de atualização, oferece estado do bloco, decimal e com o quadrado cat-state, e não estado_antes nem estado_depois', async () => {
    renderWithProviders(<Controlled stateField={{ nodeId: 'orcamento', scope: 'update' }} />);
    await editorReady();
    const items = fake.complete();
    expect(stateItems(items)).toEqual(['estado · decimal(2) · Estado']);
    expect(items.find((item) => labelOf(item) === 'estado')).toMatchObject({
      label: { label: 'estado', detail: ' decimal(2)', description: 'Estado' },
      kind: fake.raw.languages.CompletionItemKind.Struct,
      insertText: 'estado',
    });
    // The kind of the State category is drawn as the 8px square in `--fc-cat-state` (estilos.md §2.4).
    expect(formulaCss).toMatch(/\.codicon-symbol-struct::before \{\s*background-color: var\(--fc-cat-state\);/);
  });

  it('numa saída, oferece estado_antes e estado_depois do bloco, e não estado', async () => {
    renderWithProviders(<Controlled stateField={{ nodeId: 'orcamento', scope: 'outputs' }} aria-label="Fórmula de pontos_concedidos" />);
    await editorReady();
    const items = fake.complete();
    expect(stateItems(items)).toEqual(['estado_antes · decimal(2) · Estado', 'estado_depois · decimal(2) · Estado']);
    for (const name of ['estado_antes', 'estado_depois']) {
      expect(items.find((item) => labelOf(item) === name)).toMatchObject({ kind: fake.raw.languages.CompletionItemKind.Struct });
    }
  });

  it('num Cálculo comum, não oferece nenhum dos três; as saídas do bloco de Estado seguem, com o quadrado cat-state', async () => {
    renderWithProviders(<Controlled aria-label="Fórmula de Pontos" />);
    await editorReady();
    const items = fake.complete();
    expect(stateItems(items)).toEqual([]);
    expect(items.map(labelOf)).toEqual(expect.arrayContaining(['valor_item', 'pontos', 'pontos_concedidos', 'reserva_restante']));
    expect(items.find((item) => labelOf(item) === 'pontos_concedidos')).toMatchObject({
      kind: fake.raw.languages.CompletionItemKind.Struct,
      detail: 'decimal(2) · Estado',
    });
  });

  it('noutro bloco de Estado, oferece só os nomes dele, e não os do primeiro', async () => {
    renderWithProviders(<Controlled stateField={{ nodeId: 'reserva', scope: 'update' }} aria-label="Regra de atualização de Reserva" />);
    await editorReady();
    expect(stateItems(fake.complete())).toEqual(['estado · inteiro · Estado']);
  });

  it('nas saídas de outro bloco de Estado, oferece só os nomes dele', async () => {
    renderWithProviders(<Controlled stateField={{ nodeId: 'reserva', scope: 'outputs' }} aria-label="Fórmula de reserva_restante" />);
    await editorReady();
    expect(stateItems(fake.complete())).toEqual(['estado_antes · inteiro · Estado', 'estado_depois · inteiro · Estado']);
  });

  it('com a análise sem o símbolo, nada é oferecido: os nomes nunca são fixos no front', async () => {
    const withoutState: FormulaSymbol[] = STATE_SYMBOLS.filter((symbol) => symbol.origin !== 'state_value');
    renderWithProviders(<Controlled symbols={withoutState} stateField={{ nodeId: 'orcamento', scope: 'update' }} />);
    await editorReady();
    expect(stateItems(fake.complete())).toEqual([]);
  });

  it('ao trocar de campo, passa a oferecer os nomes do campo novo', async () => {
    function Switching() {
      const [field, setField] = useState<'update' | 'outputs'>('update');
      return (
        <>
          <FormulaEditor value="" onChange={() => {}} context="calculation" aria-label="Fórmula" symbols={STATE_SYMBOLS} stateField={{ nodeId: 'orcamento', scope: field }} />
          <button type="button" onClick={() => setField('outputs')}>
            Ir para a saída
          </button>
        </>
      );
    }
    const user = userEvent.setup({ delay: null });
    renderWithProviders(<Switching />);
    await editorReady();
    expect(stateItems(fake.complete())).toEqual(['estado · decimal(2) · Estado']);
    await user.click(screen.getByRole('button', { name: 'Ir para a saída' }));
    expect(stateItems(fake.complete())).toEqual(['estado_antes · decimal(2) · Estado', 'estado_depois · decimal(2) · Estado']);
  });
});

describe('problemas dos nomes do Estado', () => {
  it('sublinha o trecho de state_symbol_not_allowed e mostra a mensagem da API', async () => {
    const text = 'estado - pontos';
    const problem = stateProblem('state_symbol_not_allowed', NOT_ALLOWED_MESSAGE, 'root.nodes[6].outputs[1].expression', 0, 6);
    renderWithProviders(<Controlled initial={text} problems={[problem]} stateField={{ nodeId: 'orcamento', scope: 'outputs' }} aria-label="Fórmula de pontos_concedidos" />);
    await editorReady();
    expect(fake.raw.editor.setModelMarkers).toHaveBeenLastCalledWith(fake.editor().model, MARKER_OWNER, [
      {
        startLineNumber: 1,
        startColumn: 1,
        endLineNumber: 1,
        endColumn: 7,
        severity: fake.raw.MarkerSeverity.Error,
        message: NOT_ALLOWED_MESSAGE,
        code: 'state_symbol_not_allowed',
      },
    ]);
    expect(screen.getByRole('textbox', { name: 'Fórmula de pontos_concedidos' })).toHaveAccessibleDescription(NOT_ALLOWED_MESSAGE);
    // Without a suggestion from the API, no quick fix.
    expect(screen.queryByRole('button', { name: /Trocar por/ })).not.toBeInTheDocument();
  });

  it('sublinha o trecho de state_symbol_shadows_variable', async () => {
    const text = 'valor_item + estado';
    const message = 'estado é um nome do bloco de Estado Orçamento e esconde a variável estado. Renomeie a variável.';
    const problem = stateProblem('state_symbol_shadows_variable', message, 'root.nodes[6].update', 13, 19);
    renderWithProviders(<Controlled initial={text} problems={[problem]} stateField={{ nodeId: 'orcamento', scope: 'update' }} />);
    await editorReady();
    expect(fake.markers()).toEqual([
      expect.objectContaining({ startLineNumber: 1, startColumn: 14, endLineNumber: 1, endColumn: 20, code: 'state_symbol_shadows_variable', message }),
    ]);
    expect(text.slice(13, 19)).toBe('estado');
  });
});

describe('nomes do Estado no campo simples de reserva', () => {
  beforeEach(() => {
    load.mockRejectedValue(new Error('chunk não carregou'));
  });

  const options = () => screen.getAllByRole('option').map((option) => option.textContent);

  /** Opens the `onde` list of `SOMA(pontos_item[] onde |)` in the plain field and returns its options. */
  async function whereOptions(label: string) {
    const user = userEvent.setup({ delay: null });
    const field = await screen.findByRole('textbox', { name: label });
    await user.click(field);
    await user.keyboard('{End} ');
    expect(screen.getByRole('listbox', { name: 'Campos, variáveis e parâmetros' })).toBeInTheDocument();
    return options();
  }

  it('na regra de atualização, o onde oferece estado do bloco, com o tipo e a origem', async () => {
    renderWithProviders(<Controlled initial="SOMA(pontos_item[] onde" stateField={{ nodeId: 'orcamento', scope: 'update' }} />);
    const offered = await whereOptions('Regra de atualização de Orçamento');
    expect(offered).toContain('estadodecimal(2) · Estado');
    expect(offered).not.toContain('estado_antesdecimal(2) · Estado');
    expect(offered).not.toContain('estadointeiro · Estado');
  });

  it('numa saída, o onde oferece estado_antes e estado_depois, e não estado', async () => {
    renderWithProviders(<Controlled initial="SOMA(pontos_item[] onde" stateField={{ nodeId: 'orcamento', scope: 'outputs' }} aria-label="Fórmula de pontos_concedidos" />);
    const offered = await whereOptions('Fórmula de pontos_concedidos');
    expect(offered).toEqual(expect.arrayContaining(['estado_antesdecimal(2) · Estado', 'estado_depoisdecimal(2) · Estado']));
    expect(offered).not.toContain('estadodecimal(2) · Estado');
  });

  it('num Cálculo comum, o onde não oferece nenhum dos três', async () => {
    renderWithProviders(<Controlled initial="SOMA(pontos_item[] onde" aria-label="Fórmula de Pontos" />);
    const offered = await whereOptions('Fórmula de Pontos');
    expect(offered.filter((option) => /^estado/.test(option ?? ''))).toEqual([]);
    expect(offered).toContain('valor_itemdecimal(2) · Entrada');
  });

  it('sublinha o trecho de state_symbol_not_allowed no campo simples', async () => {
    const problem = stateProblem('state_symbol_not_allowed', NOT_ALLOWED_MESSAGE, 'root.nodes[6].outputs[1].expression', 0, 6);
    renderWithProviders(
      <Controlled initial="estado - pontos" problems={[problem]} stateField={{ nodeId: 'orcamento', scope: 'outputs' }} aria-label="Fórmula de pontos_concedidos" />,
    );
    const field = await screen.findByRole('textbox', { name: 'Fórmula de pontos_concedidos' });
    expect(screen.getByText('estado')).toHaveClass('fc-formula-problem');
    expect(field).toHaveAccessibleDescription(NOT_ALLOWED_MESSAGE);
  });

  it('sublinha o trecho de state_symbol_shadows_variable no campo simples', async () => {
    const message = 'estado é um nome do bloco de Estado Orçamento e esconde a variável estado. Renomeie a variável.';
    const problem = stateProblem('state_symbol_shadows_variable', message, 'root.nodes[6].update', 13, 19);
    renderWithProviders(<Controlled initial="valor_item + estado" problems={[problem]} stateField={{ nodeId: 'orcamento', scope: 'update' }} />);
    const field = await screen.findByRole('textbox', { name: 'Regra de atualização de Orçamento' });
    expect(screen.getByText('estado')).toHaveClass('fc-formula-problem');
    expect(field).toHaveAccessibleDescription(message);
  });
});
