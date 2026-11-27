import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FormulaEditor, type FormulaEditorProps } from '.';
import {
  createFakeMonaco,
  json,
  LANGUAGE,
  PARAMETERS,
  renderWithProviders,
  simulateLanguageRoute,
  WHERE_SYMBOLS,
  type FakeMonaco,
} from './formula.test-support';
import { LANGUAGE_ID, MARKER_OWNER } from './language';
import { loadMonaco } from './loadMonaco';
import type { WorkflowProblem } from './queries';

// The `onde` of the aggregations (E8-21) in the formula editor: highlight, autocomplete and problems, with Monaco simulated
// (formula.test-support) and in the plain field of reserve. The real Monaco tokenizes `onde` in realMonaco.test.tsx.
vi.mock('./loadMonaco', () => ({ loadMonaco: vi.fn() }));
const load = vi.mocked(loadMonaco);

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
      <FormulaEditor
        context="calculation"
        aria-label="Fórmula do Cálculo"
        symbols={WHERE_SYMBOLS}
        parameters={PARAMETERS}
        {...rest}
        value={value}
        onChange={setValue}
      />
      <span data-testid="valor">{value}</span>
    </>
  );
}

async function editorReady() {
  await waitFor(() => expect(fake.state.editors).toHaveLength(1));
  return fake.editor();
}

const labelOf = (item: Record<string, unknown>) => (item.label as { label: string }).label;

const AGGREGATION = 'SOMA(valor_compra[] * taxa[] onde )';
/** The cursor right after `onde ` in AGGREGATION. */
const AFTER_WHERE = AGGREGATION.length - 1;

/** `where_outside_aggregation` on `[start, end)` (code points), as the API marks the `onde`. */
function whereOutside(start: number): WorkflowProblem {
  return {
    code: 'where_outside_aggregation',
    message: 'onde só vale dentro de uma agregação, como SOMA(valor_compra[] onde campanha_id = 1).',
    path: 'root.nodes[0].expression',
    node_id: 'calc_pontos',
    start,
    end: start + 4,
    suggestion: null,
  };
}

describe('onde nas agregações, no Monaco', () => {
  it('realça onde e e como palavras-chave, lidas do bloco where da linguagem', async () => {
    // Reserved words that do not repeat the `onde` nor the `e`: both come from the `where` block.
    const language = { ...LANGUAGE, keywords: ['verdadeiro', 'falso', 'nulo'] };
    renderWithProviders(<Controlled />, { language });
    await editorReady();
    const monarch = fake.state.monarch.get(LANGUAGE_ID) as { keywords: string[] };
    expect(monarch.keywords).toEqual(['verdadeiro', 'falso', 'nulo', 'onde', 'e']);
  });

  it('depois de onde, oferece os campos da lista sem [], antes das variáveis lineares e dos parâmetros', async () => {
    renderWithProviders(<Controlled initial={AGGREGATION} />);
    await editorReady();
    const items = fake.completeAt(AFTER_WHERE);
    expect(items.map(labelOf)).toEqual([
      'campanha_id',
      'valor_compra',
      'taxa',
      'valor_item',
      'pontos_historico',
      '@periodo',
      '@meta_minima',
      '@categorias',
      '@lojas',
    ]);
    expect(items[0]).toMatchObject({
      label: { label: 'campanha_id', detail: ' inteiro', description: 'Campo de compras' },
      kind: fake.raw.languages.CompletionItemKind.Field,
      insertText: 'campanha_id',
      range: { startLineNumber: 1, startColumn: AFTER_WHERE + 1, endLineNumber: 1, endColumn: AFTER_WHERE + 1 },
    });
    expect(items.find((item) => labelOf(item) === 'valor_compra')).toMatchObject({ insertText: 'valor_compra' });
    // Another list's fields and the lists themselves are not offered.
    expect(items.map(labelOf)).not.toEqual(expect.arrayContaining(['pontos']));
    expect(items.map(labelOf)).not.toEqual(expect.arrayContaining(['compras']));
  });

  it('o nome começado depois de onde é trocado inteiro pela escolha', async () => {
    renderWithProviders(<Controlled initial="SOMA(valor_compra[] onde cam)" />);
    await editorReady();
    const items = fake.completeAt('SOMA(valor_compra[] onde cam'.length);
    expect(items.find((item) => labelOf(item) === 'campanha_id')).toMatchObject({
      range: { startColumn: 'SOMA(valor_compra[] onde '.length + 1, endColumn: 'SOMA(valor_compra[] onde cam'.length + 1 },
    });
  });

  it('depois do campo, oferece os operadores do onde lidos da API, na ordem dela', async () => {
    renderWithProviders(<Controlled initial="SOMA(valor_compra[] onde campanha_id " />);
    await editorReady();
    const items = fake.complete();
    expect(items.map(labelOf)).toEqual(['=', '<>', '>', '>=', '<', '<=', 'entre', 'em']);
    expect(items[0]).toMatchObject({ kind: fake.raw.languages.CompletionItemKind.Keyword, insertText: '=', detail: 'Operador' });
  });

  it('um operador a menos na resposta da API some da lista', async () => {
    const language = { ...LANGUAGE, where: { ...LANGUAGE.where, operators: ['=', '<>', '>', '>=', '<', '<=', 'em'] } };
    const fetch = simulateLanguageRoute(() => json(language));
    renderWithProviders(<Controlled initial="SOMA(valor_compra[] onde campanha_id " />, { language: null });
    await editorReady();
    expect(fetch).toHaveBeenCalledTimes(1);
    const operators = fake.complete().map(labelOf);
    expect(operators).toEqual(['=', '<>', '>', '>=', '<', '<=', 'em']);
    expect(operators).not.toContain('entre');
  });

  it('depois do operador, oferece as variáveis lineares e os parâmetros; depois do valor, o conector', async () => {
    renderWithProviders(<Controlled initial="SOMA(valor_compra[] onde campanha_id = " />);
    await editorReady();
    expect(fake.complete().map(labelOf)).toEqual(['valor_item', 'pontos_historico', '@periodo', '@meta_minima', '@categorias', '@lojas']);

    fake.editor().model.type('SOMA(valor_compra[] onde campanha_id = 1 ');
    expect(fake.complete().map(labelOf)).toEqual(['e']);

    fake.editor().model.type('SOMA(valor_compra[] onde campanha_id = 1 e ');
    expect(fake.complete().map(labelOf).slice(0, 3)).toEqual(['campanha_id', 'valor_compra', 'taxa']);
  });

  it('fora de um onde, o autocomplete continua o de sempre', async () => {
    renderWithProviders(<Controlled initial="SOMA(valor_compra[]) + " />);
    await editorReady();
    const labels = fake.complete().map(labelOf);
    expect(labels).toContain('valor_compra');
    expect(labels).toContain('SOMA');
    expect(fake.complete().find((item) => labelOf(item) === 'valor_compra')).toMatchObject({ insertText: 'valor_compra[]' });
  });

  it('sublinha o onde fora de uma agregação, com a mensagem da API', async () => {
    const text = 'valor_item onde campanha_id = 1';
    const problem = whereOutside('valor_item '.length);
    renderWithProviders(<Controlled initial={text} problems={[problem]} />);
    await editorReady();
    await waitFor(() => expect(fake.markers()).toHaveLength(1));
    expect(fake.state.markers.get(fake.editor().model)?.owner).toBe(MARKER_OWNER);
    expect(fake.markers()[0]).toMatchObject({ startLineNumber: 1, startColumn: 12, endLineNumber: 1, endColumn: 16, code: 'where_outside_aggregation' });
    expect(screen.getByText(problem.message)).toBeInTheDocument();
  });
});

describe('onde nas agregações, no campo simples de reserva', () => {
  beforeEach(() => {
    load.mockRejectedValue(new Error('chunk não carregou'));
  });

  const options = () => screen.getAllByRole('option').map((option) => option.textContent);

  it('realça onde, e e as outras palavras reservadas, fora dos textos', async () => {
    renderWithProviders(<Controlled initial={'SOMA(valor_compra[] onde campanha_id = 1 e nome = "onde")'} />);
    const field = await screen.findByRole('textbox', { name: 'Fórmula do Cálculo' });
    const highlight = field.parentElement!.querySelector('.fc-formula-plain-highlight')!;
    expect([...highlight.querySelectorAll('.fc-formula-keyword')].map((piece) => piece.textContent)).toEqual(['onde', 'e']);
  });

  it('sublinha o trecho do problema e para de sublinhar quando o texto muda', async () => {
    const user = userEvent.setup({ delay: null });
    const problem = whereOutside('valor_item '.length);
    renderWithProviders(<Controlled initial="valor_item onde campanha_id = 1" problems={[problem]} />);
    const field = await screen.findByRole('textbox', { name: 'Fórmula do Cálculo' });
    const highlight = field.parentElement!.querySelector('.fc-formula-plain-highlight')!;
    expect([...highlight.querySelectorAll('.fc-formula-problem')].map((piece) => piece.textContent)).toEqual(['onde']);
    expect(screen.getByText(problem.message)).toBeInTheDocument();

    await user.click(field);
    await user.keyboard('{End} ');
    expect(highlight.querySelectorAll('.fc-formula-problem')).toHaveLength(0);
  });

  it('depois de onde, a lista traz os campos sem [], as variáveis lineares e os parâmetros; Enter escolhe', async () => {
    const user = userEvent.setup({ delay: null });
    renderWithProviders(<Controlled initial="SOMA(valor_compra[] * taxa[] onde" />);
    const field = await screen.findByRole('textbox', { name: 'Fórmula do Cálculo' });
    await user.click(field);
    await user.keyboard('{End} ');
    expect(screen.getByRole('listbox', { name: 'Campos, variáveis e parâmetros' })).toBeInTheDocument();
    expect(options()).toEqual([
      'campanha_idinteiro · Campo de compras',
      'valor_compradecimal(2) · Campo de compras',
      'taxadecimal(4) · Campo de compras',
      'valor_itemdecimal(2) · Entrada',
      'pontos_historicodecimal(2) · Cálculo',
      '@periodoperíodo · Parâmetro',
      '@meta_minimadecimal(2) · Parâmetro',
      '@categoriaslista de texto · Parâmetro',
      '@lojaslista de inteiro · Parâmetro',
    ]);

    await user.keyboard('ca{Enter}');
    expect(screen.getByTestId('valor')).toHaveTextContent(/^SOMA\(valor_compra\[\] \* taxa\[\] onde campanha_id$/);

    await user.keyboard(' ');
    expect(screen.getByRole('listbox', { name: 'Operadores' })).toBeInTheDocument();
    expect(options()).toEqual(['=Operador', '<>Operador', '>Operador', '>=Operador', '<Operador', '<=Operador', 'entreOperador', 'emOperador']);
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{Enter}');
    expect(screen.getByTestId('valor')).toHaveTextContent(/onde campanha_id >=$/);
  });

  it('sem a linguagem, o campo simples não oferece nada depois de onde', async () => {
    const user = userEvent.setup({ delay: null });
    simulateLanguageRoute(() => new Response('falhou', { status: 500 }));
    renderWithProviders(<Controlled initial="SOMA(valor_compra[] onde" />, { language: null });
    const field = await screen.findByRole('textbox', { name: 'Fórmula do Cálculo' });
    await user.click(field);
    await user.keyboard('{End} ');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });
});
