import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestLineEditor, type TestLineEditorProps } from '..';
import { renderWithProviders, type FakeMonaco } from '../formula.test-support';
import { loadMonaco } from '../loadMonaco';
import { TEST_LINE_LANGUAGE_ID, TEST_LINE_MARKER_OWNER } from './language';
import {
  createLineMonaco,
  labels,
  NAMES,
  simulateLineAnalysis,
  tooManyDecimals,
  unknownInput,
  WORKFLOW_ID,
} from './test-line.test-support';

// Monaco simulated (formula.test-support): the real one is loaded in the formula's realMonaco.test.tsx.
vi.mock('../loadMonaco', () => ({ loadMonaco: vi.fn() }));
const load = vi.mocked(loadMonaco);

let fake: FakeMonaco;

beforeEach(() => {
  fake = createLineMonaco();
  load.mockReset();
  load.mockResolvedValue(fake.monaco);
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.unstubAllGlobals();
});

/** The editor controlled by a state, as the test screen uses it. */
function Controlled(props: Partial<TestLineEditorProps> & { initial?: string }) {
  const { initial = '', ...rest } = props;
  const [value, setValue] = useState(initial);
  return (
    <>
      <TestLineEditor workflowId={WORKFLOW_ID} revision={31} aria-label="Linha do teste" {...rest} value={value} onChange={setValue} />
      <output aria-label="Valor da linha">{value}</output>
    </>
  );
}

async function editorReady() {
  await waitFor(() => expect(fake.state.editors).toHaveLength(1));
  return fake.editor();
}

/** Types `text` into the simulated Monaco (the whole text) and waits for the analysis of it to come back. */
async function typeAndAnalyze(text: string, bodies: { line: string }[]) {
  const editor = await editorReady();
  act(() => editor.model.type(text));
  await waitFor(() => expect(bodies.at(-1)?.line).toBe(text));
  return editor;
}

/** The autocomplete with the cursor at the end, once the names of the analysis arrived. */
async function completeWhenNamed() {
  let suggestions: Record<string, unknown>[] = [];
  await waitFor(() => {
    suggestions = fake.complete();
    expect(suggestions.length).toBeGreaterThan(0);
  });
  return suggestions;
}

describe('TestLineEditor com o Monaco simulado', () => {
  it('cria o editor com a linguagem da linha do teste e analisa a linha ao abrir, contra a revisão', async () => {
    const { bodies } = simulateLineAnalysis();
    renderWithProviders(<Controlled initial="valor_item = 300.00 => pontos = 16.50" />);
    const editor = await editorReady();
    expect(fake.state.models[0]!.getValue()).toBe('valor_item = 300.00 => pontos = 16.50');
    expect(fake.raw.editor.createModel).toHaveBeenCalledWith('valor_item = 300.00 => pontos = 16.50', TEST_LINE_LANGUAGE_ID);
    expect(editor.options.ariaLabel).toBe('Linha do teste');
    expect(editor.options.tabFocusMode).toBe(true);
    await waitFor(() => expect(bodies).toEqual([{ revision: 31, line: 'valor_item = 300.00 => pontos = 16.50' }]));
  });

  describe('cores', () => {
    it('nomes, valores, "=>" e "@" com as classes do tema da fórmula', async () => {
      simulateLineAnalysis();
      renderWithProviders(<Controlled />);
      await editorReady();
      const monarch = fake.state.monarch.get(TEST_LINE_LANGUAGE_ID) as { tokenizer: { root: [RegExp, unknown][] } };
      const classOf = (text: string) => {
        const rule = monarch.tokenizer.root.find(([pattern]) => new RegExp(`^(?:${pattern.source})$`, 'i').test(text));
        const action = rule?.[1];
        return typeof action === 'string' ? action : (action as { cases?: Record<string, string> })?.cases;
      };
      expect(classOf('=>')).toBe('parameter.arrow');
      expect(classOf('@periodo')).toBe('parameter');
      expect(classOf('16.50')).toBe('number');
      expect(classOf('valor_item')).toEqual({ '@keywords': 'keyword', '@default': 'variable' });
      expect((monarch as unknown as { keywords: string[] }).keywords).toEqual(expect.arrayContaining(['verdadeiro', 'falso', 'nulo']));
    });
  });

  describe('autocomplete pelos nomes da análise', () => {
    it('antes do "=>": oferece valor_item com "decimal", não oferece pontos', async () => {
      const { bodies } = simulateLineAnalysis();
      renderWithProviders(<Controlled />);
      await typeAndAnalyze('valor', bodies);
      const suggestions = await completeWhenNamed();
      expect(labels(suggestions)).toContain('valor_item');
      expect(labels(suggestions)).not.toContain('pontos');
      expect(labels(suggestions)).not.toContain('elegivel');
      const item = suggestions.find((suggestion) => labels([suggestion])[0] === 'valor_item')!;
      expect(item.label).toEqual({ label: 'valor_item', detail: ' decimal(2)', description: 'Entrada' });
      expect(item.detail).toBe('decimal(2) · Entrada');
      // The 8px square of a linear input (`cat-source`): the Variable kind.
      expect(item.kind).toBe(fake.raw.languages.CompletionItemKind.Variable);
      expect(item.range).toEqual({ startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 6 });
    });

    it('antes do "=>": os blocos de Estado pelo id e os parâmetros com "@"', async () => {
      const { bodies } = simulateLineAnalysis();
      renderWithProviders(<Controlled />);
      await typeAndAnalyze('valor_item = 1; ', bodies);
      const suggestions = await completeWhenNamed();
      expect(labels(suggestions)).toEqual(['valor_item', 'quantidade', 'uf', 'pontuacoes', 'orcamento', '@periodo']);
      const state = suggestions.find((suggestion) => labels([suggestion])[0] === 'orcamento')!;
      expect(state.kind).toBe(fake.raw.languages.CompletionItemKind.Struct);
      expect(state.detail).toBe('decimal(2) · Estado');
      const list = suggestions.find((suggestion) => labels([suggestion])[0] === 'pontuacoes')!;
      expect(list.kind).toBe(fake.raw.languages.CompletionItemKind.Field);
    });

    it('depois do "=>": oferece pontos e elegivel, não valor_item', async () => {
      const { bodies } = simulateLineAnalysis();
      renderWithProviders(<Controlled />);
      await typeAndAnalyze('valor_item = 300.00 => ', bodies);
      const suggestions = await completeWhenNamed();
      expect(labels(suggestions)).toEqual(['pontos', 'elegivel']);
      expect(suggestions[0]!.detail).toBe('decimal(2) · Saída');
      expect(suggestions[1]!.detail).toBe('booleano · Saída');
      expect(suggestions[0]!.kind).toBe(9);
    });

    it('dentro de "pontuacoes = [{": oferece valor_compra e taxa', async () => {
      const { bodies } = simulateLineAnalysis();
      renderWithProviders(<Controlled />);
      await typeAndAnalyze('valor_item = 1; pontuacoes = [{', bodies);
      const suggestions = await completeWhenNamed();
      expect(labels(suggestions)).toEqual(['valor_compra', 'taxa']);
      expect(suggestions[1]!.detail).toBe('decimal(4) · Campo de pontuacoes');
      expect(suggestions[0]!.kind).toBe(fake.raw.languages.CompletionItemKind.Field);
    });

    it('depois de "@": oferece periodo, substituindo desde o "@"', async () => {
      const { bodies } = simulateLineAnalysis();
      renderWithProviders(<Controlled />);
      await typeAndAnalyze('valor_item = 1; @', bodies);
      let suggestions: Record<string, unknown>[] = [];
      await waitFor(() => {
        suggestions = fake.complete('@');
        expect(suggestions).toHaveLength(1);
      });
      expect(labels(suggestions)).toEqual(['@periodo']);
      expect(suggestions[0]!.detail).toBe('período · Parâmetro');
      expect(suggestions[0]!.kind).toBe(fake.raw.languages.CompletionItemKind.Value);
      expect(suggestions[0]!.range).toEqual({ startLineNumber: 1, startColumn: 17, endLineNumber: 1, endColumn: 18 });
      expect(fake.state.completionProviders[0]!.triggerCharacters).toEqual(['@', ' ', '{']);
    });

    it('num valor, nada é oferecido', async () => {
      const { bodies } = simulateLineAnalysis();
      renderWithProviders(<Controlled />);
      await typeAndAnalyze('valor_item = ', bodies);
      await completeWhenNamedOrEmpty();
      expect(fake.complete()).toEqual([]);
    });

    it('os nomes vêm só da API: sem a análise, nada é oferecido', async () => {
      simulateLineAnalysis(() => 'never');
      renderWithProviders(<Controlled initial="valor_item = 300.00 => " />);
      await editorReady();
      expect(fake.complete()).toEqual([]);
      act(() => fake.editor().model.type(''));
      expect(fake.complete()).toEqual([]);
    });

    it('os nomes da análise mudam com a resposta da API', async () => {
      const outputs = [{ name: 'premio', type: 'decimal' as const, scale: 2 }];
      const { bodies } = simulateLineAnalysis(() => ({ problems: [], names: { ...NAMES, outputs } }));
      renderWithProviders(<Controlled />);
      await typeAndAnalyze('valor_item = 1 => ', bodies);
      expect(labels(await completeWhenNamed())).toEqual(['premio']);
    });
  });

  describe('análise 400 ms depois da última tecla', () => {
    it('não pede a cada tecla: uma análise só, com o texto final', async () => {
      const { bodies } = simulateLineAnalysis();
      renderWithProviders(<Controlled />);
      const editor = await editorReady();
      await waitFor(() => expect(bodies).toHaveLength(1));
      // From here on, the 400 ms are counted by the fake clock (no real wait).
      vi.useFakeTimers();
      act(() => editor.model.type('v'));
      await act(() => vi.advanceTimersByTimeAsync(300));
      act(() => editor.model.type('va'));
      await act(() => vi.advanceTimersByTimeAsync(300));
      act(() => editor.model.type('val'));
      // 399 ms after the last key, nothing was asked yet.
      await act(() => vi.advanceTimersByTimeAsync(399));
      expect(bodies).toHaveLength(1);
      await act(() => vi.advanceTimersByTimeAsync(1));
      await act(() => vi.advanceTimersByTimeAsync(50));
      expect(bodies).toEqual([
        { revision: 31, line: '' },
        { revision: 31, line: 'val' },
      ]);
      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(bodies).toHaveLength(2);
    });

    it('a linha só de leitura não é analisada', async () => {
      const { fetch } = simulateLineAnalysis();
      renderWithProviders(<Controlled initial="valor_item = 1 => pontos = 1" readOnly />);
      const editor = await editorReady();
      expect(editor.options.readOnly).toBe(true);
      vi.useFakeTimers();
      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(fetch).not.toHaveBeenCalled();
      expect(fake.complete()).toEqual([]);
    });

    it('avisa a cada análise que volta, com a linha e os problemas', async () => {
      const problem = unknownInput('valor_iten', 0);
      const onAnalysis = vi.fn();
      simulateLineAnalysis((line) => ({ problems: line.startsWith('valor_iten ') ? [problem] : [], names: NAMES }));
      renderWithProviders(<Controlled initial="valor_iten = 1 => pontos = 1" onAnalysis={onAnalysis} />);
      await waitFor(() => expect(onAnalysis).toHaveBeenCalledWith({ line: 'valor_iten = 1 => pontos = 1', problems: [problem] }));
    });
  });

  describe('sublinhado dos problemas', () => {
    it('test_unknown_input com a sugestão: marca o trecho, mostra a nota e "Trocar por valor_item" corrige', async () => {
      // An emoji (2 UTF-16 units, 1 code point) before the name: the API positions are converted for Monaco.
      const line = 'uf = "😀"; valor_iten = 300.00 => pontos = 16.50';
      const problem = unknownInput('valor_iten', 10);
      const { bodies } = simulateLineAnalysis((sent) => ({ problems: sent === line ? [problem] : [], names: NAMES }));
      const user = userEvent.setup({ delay: null });
      renderWithProviders(<Controlled initial={line} />);
      const editor = await editorReady();
      await waitFor(() => expect(fake.markers()).toHaveLength(1));
      expect(fake.state.markers.get(editor.model)!.owner).toBe(TEST_LINE_MARKER_OWNER);
      expect(fake.markers()[0]).toMatchObject({ startLineNumber: 1, startColumn: 12, endLineNumber: 1, endColumn: 22, code: 'test_unknown_input' });
      expect(fake.markers()[0]).toMatchObject({ message: 'valor_iten não é uma entrada deste workflow. Você quis dizer valor_item?' });
      // The note is in a live region that was already on the screen, so the problem is announced while typing.
      expect(screen.getByRole('status', { name: 'Problemas da linha do teste' })).toHaveTextContent(
        'valor_iten não é uma entrada deste workflow. Você quis dizer valor_item?',
      );
      expect(editor.input).toHaveAttribute('aria-invalid', 'true');

      // The quick fix of the marker, in Monaco.
      const actions = fake.state.codeActionProviders[0]!.provideCodeActions(editor.model, fake.markers()[0]!, { markers: fake.markers() }).actions;
      expect(actions.map((action) => action.title)).toEqual(['Trocar por valor_item']);

      await user.click(screen.getByRole('button', { name: 'Trocar por valor_item' }));
      expect(screen.getByRole('status', { name: 'Valor da linha' })).toHaveTextContent('uf = "😀"; valor_item = 300.00 => pontos = 16.50');
      await waitFor(() => expect(bodies.at(-1)?.line).toBe('uf = "😀"; valor_item = 300.00 => pontos = 16.50'));
      await waitFor(() => expect(fake.markers()).toHaveLength(0));
      expect(screen.queryByText(/não é uma entrada/)).not.toBeInTheDocument();
    });

    it('test_too_many_decimals: marca o valor, sem correção', async () => {
      const line = 'valor_item = 300.00 => pontos = 16.505';
      const { bodies } = simulateLineAnalysis(() => ({ problems: [tooManyDecimals(32, 38)], names: NAMES }));
      renderWithProviders(<Controlled initial={line} />);
      await waitFor(() => expect(bodies).toHaveLength(1));
      await waitFor(() => expect(fake.markers()).toHaveLength(1));
      expect(fake.markers()[0]).toMatchObject({ startColumn: 33, endColumn: 39, code: 'test_too_many_decimals' });
      expect(screen.getByText('pontos tem 2 casas; o valor tem 3.')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Trocar por/ })).not.toBeInTheDocument();
    });

    it('enquanto a análise do texto novo não volta, os problemas não são marcados', async () => {
      const line = 'valor_item = 300.00 => pontos = 16.505';
      simulateLineAnalysis((sent) => (sent === line ? { problems: [tooManyDecimals(32, 38)], names: NAMES } : 'never'));
      renderWithProviders(<Controlled initial={line} />);
      const editor = await editorReady();
      await waitFor(() => expect(fake.markers()).toHaveLength(1));
      act(() => editor.model.type(`${line}0`));
      expect(fake.markers()).toHaveLength(0);
      // The note stays, without the fix, until the new analysis comes back.
      expect(screen.getByText('pontos tem 2 casas; o valor tem 3.')).toBeInTheDocument();
    });

    it('a linha vazia não mostra problemas', async () => {
      const { bodies } = simulateLineAnalysis(() => ({
        problems: [{ code: 'test_no_expected', message: 'Escreva as saídas esperadas depois de =>.', start: 0, end: 0, suggestion: null }],
        names: NAMES,
      }));
      renderWithProviders(<Controlled />);
      await waitFor(() => expect(bodies).toHaveLength(1));
      await completeWhenNamed();
      expect(screen.queryByText('Escreva as saídas esperadas depois de =>.')).not.toBeInTheDocument();
      expect(fake.markers()).toHaveLength(0);
    });
  });

  describe('erro da análise', () => {
    it('mostra o texto da API com "Tentar de novo", e tentar de novo pede outra vez', async () => {
      let fail = true;
      const { bodies } = simulateLineAnalysis(() =>
        fail
          ? {
              status: 409,
              body: { type: 'about:blank', title: 'Conflito', status: 409, detail: 'Este rascunho mudou em outra aba ou por outra pessoa.', code: 'draft_conflict' },
            }
          : { problems: [], names: NAMES },
      );
      const user = userEvent.setup({ delay: null });
      renderWithProviders(<Controlled initial="valor_item = 1 => " />);
      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('Não foi possível conferir a linha do teste. Este rascunho mudou em outra aba ou por outra pessoa.');
      expect(fake.complete()).toEqual([]);
      fail = false;
      await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
      await waitFor(() => expect(bodies).toHaveLength(2));
      await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
      expect(labels(await completeWhenNamed())).toEqual(['pontos', 'elegivel']);
    });
  });
});

/** Waits for the names of the analysis to reach the editor (an item somewhere), so an empty list means "nothing here". */
async function completeWhenNamedOrEmpty() {
  const model = fake.editor().model;
  await waitFor(() => {
    const provider = fake.state.completionProviders[0]!;
    expect(provider.provideCompletionItems(model, { lineNumber: 1, column: 1 }).suggestions.length).toBeGreaterThan(0);
  });
}

describe('TestLineEditor no campo simples (o Monaco não carregou)', () => {
  beforeEach(() => {
    load.mockRejectedValue(new Error('chunk não carregou'));
  });

  it('vira um campo de texto com o aviso, e o texto digitado chega ao onChange', async () => {
    simulateLineAnalysis();
    const user = userEvent.setup({ delay: null });
    renderWithProviders(<Controlled initial="valor_item = 1" />);
    const field = await screen.findByRole('textbox', { name: 'Linha do teste' });
    expect(field).toHaveValue('valor_item = 1');
    expect(
      screen.getByText('O editor de fórmula não carregou. Escreva a linha do teste neste campo de texto; os problemas aparecem embaixo.'),
    ).toBeInTheDocument();
    await user.clear(field);
    await user.paste('valor_item = 2');
    expect(screen.getByRole('status', { name: 'Valor da linha' })).toHaveTextContent('valor_item = 2');
    expect(fake.state.editors).toHaveLength(0);
  });

  it('oferece os nomes da análise no lugar do cursor, e Enter escolhe', async () => {
    const { bodies } = simulateLineAnalysis();
    const user = userEvent.setup({ delay: null });
    renderWithProviders(<Controlled />);
    const field = await screen.findByRole('textbox', { name: 'Linha do teste' });
    await waitFor(() => expect(bodies).toHaveLength(1));
    await user.type(field, 'valor_item = 300.00 => p');
    const list = await screen.findByRole('listbox', { name: 'Saídas' });
    expect(within(list).getAllByRole('option').map((option) => option.textContent)).toEqual(['pontosdecimal(2) · Saída']);
    await user.keyboard('{Enter}');
    expect(field).toHaveValue('valor_item = 300.00 => pontos');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('antes do "=>" e dentro da lista, os nomes certos', async () => {
    const { bodies } = simulateLineAnalysis();
    const user = userEvent.setup({ delay: null });
    renderWithProviders(<Controlled />);
    const field = await screen.findByRole('textbox', { name: 'Linha do teste' });
    await waitFor(() => expect(bodies).toHaveLength(1));
    await user.type(field, 'val');
    const inputs = await screen.findByRole('listbox', { name: 'Entradas, estados e parâmetros' });
    expect(within(inputs).getAllByRole('option').map((option) => option.textContent)).toEqual(['valor_itemdecimal(2) · Entrada']);
    await user.clear(field);
    await user.paste('pontuacoes = [{');
    const fields = await screen.findByRole('listbox', { name: 'Campos do item' });
    expect(within(fields).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'valor_compradecimal(2) · Campo de pontuacoes',
      'taxadecimal(4) · Campo de pontuacoes',
    ]);
  });

  it('sem a análise, nada é oferecido', async () => {
    simulateLineAnalysis(() => 'never');
    const user = userEvent.setup({ delay: null });
    renderWithProviders(<Controlled />);
    const field = await screen.findByRole('textbox', { name: 'Linha do teste' });
    await user.type(field, 'val');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('sublinha o problema e corrige pela nota', async () => {
    const line = 'valor_iten = 300.00 => pontos = 16.50';
    simulateLineAnalysis((sent) => ({ problems: sent === line ? [unknownInput('valor_iten', 0)] : [], names: NAMES }));
    const user = userEvent.setup({ delay: null });
    renderWithProviders(<Controlled initial={line} />);
    const field = await screen.findByRole('textbox', { name: 'Linha do teste' });
    await waitFor(() => expect(field).toHaveAttribute('aria-invalid', 'true'));
    expect(field).toHaveAccessibleDescription('valor_iten não é uma entrada deste workflow. Você quis dizer valor_item? Trocar por valor_item');
    await user.click(screen.getByRole('button', { name: 'Trocar por valor_item' }));
    expect(field).toHaveValue('valor_item = 300.00 => pontos = 16.50');
    expect(field).toHaveFocus();
  });
});
