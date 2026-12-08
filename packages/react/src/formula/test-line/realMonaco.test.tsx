import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { TestLineEditor } from '..';
import { renderWithProviders } from '../formula.test-support';
import { loadMonaco, type Monaco } from '../loadMonaco';
import { TEST_LINE_LANGUAGE_ID, TEST_LINE_MARKER_OWNER } from './language';
import { LINE_LANGUAGE, NAMES, simulateLineAnalysis, tooManyDecimals, unknownInput, WORKFLOW_ID } from './test-line.test-support';

// The real Monaco (the `monaco` chunk of the package), in jsdom, as in the formula's realMonaco.test.tsx: the Monarch
// tokenizer of the line is only compiled (and its mistakes only show) in the real one.
const LOAD_TIMEOUT = 120_000;

let monaco: Monaco;
const originalMatchMedia = window.matchMedia;
const originalGetContext = HTMLCanvasElement.prototype.getContext;

beforeAll(async () => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;
  monaco = await loadMonaco();
}, LOAD_TIMEOUT);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

afterAll(() => {
  window.matchMedia = originalMatchMedia;
  HTMLCanvasElement.prototype.getContext = originalGetContext;
});

function Field({ initial }: { initial: string }) {
  const [value, setValue] = useState(initial);
  return <TestLineEditor workflowId={WORKFLOW_ID} revision={31} value={value} onChange={setValue} aria-label="Linha do teste" />;
}

/** The token classes of a one-line text, as `[text, class]`, without the spaces. */
function tokens(text: string): [string, string][] {
  const [line] = monaco.editor.tokenize(text, TEST_LINE_LANGUAGE_ID);
  return line!
    .map(
      (token, index) =>
        [text.slice(token.offset, line![index + 1]?.offset ?? text.length), token.type.replace(`.${TEST_LINE_LANGUAGE_ID}`, '')] as [string, string],
    )
    .filter(([piece]) => piece.trim() !== '');
}

describe('TestLineEditor com o Monaco de verdade', () => {
  it('realça nomes, valores, "=>" e "@" com as classes do tema da fórmula', async () => {
    simulateLineAnalysis();
    renderWithProviders(<Field initial="" />, { language: LINE_LANGUAGE });
    await screen.findByRole('textbox', { name: 'Linha do teste' }, { timeout: 30_000 });
    expect(tokens('valor_item = 300.00; uf = "PE"; @periodo = {inicio: DATA(2026, 2, 1)} => elegivel = VERDADEIRO')).toEqual([
      ['valor_item', 'variable'],
      ['=', 'operator'],
      ['300.00', 'number'],
      [';', 'delimiter'],
      ['uf', 'variable'],
      ['=', 'operator'],
      ['"', 'string.quote'],
      ['PE', 'string'],
      ['"', 'string.quote'],
      [';', 'delimiter'],
      ['@periodo', 'parameter'],
      ['=', 'operator'],
      ['{', 'delimiter.curly'],
      ['inicio', 'variable'],
      [':', 'operator'],
      ['DATA', 'function'],
      ['(', 'delimiter.parenthesis'],
      ['2026', 'number'],
      [',', 'delimiter'],
      ['2', 'number'],
      [',', 'delimiter'],
      ['1', 'number'],
      [')', 'delimiter.parenthesis'],
      ['}', 'delimiter.curly'],
      ['=>', 'parameter.arrow'],
      ['elegivel', 'variable'],
      ['=', 'operator'],
      ['VERDADEIRO', 'keyword'],
    ]);
    expect(tokens('pontuacoes = [{taxa: 0.1}]')).toEqual(
      expect.arrayContaining([
        ['[', 'delimiter.square'],
        ['taxa', 'variable'],
      ]),
    );
  }, LOAD_TIMEOUT);

  it('marca o problema na posição certa com acento antes do trecho', async () => {
    const text = 'uf = "ção"; valor_iten = 1 => pontos = 1';
    const problem = unknownInput('valor_iten', [...'uf = "ção"; '].length);
    simulateLineAnalysis(() => ({ problems: [problem], names: NAMES }));
    renderWithProviders(<Field initial={text} />);
    await screen.findByRole('textbox', { name: 'Linha do teste' }, { timeout: 30_000 });
    const model = monaco.editor.getModels().find((candidate) => candidate.getValue() === text)!;
    await waitFor(() => expect(monaco.editor.getModelMarkers({ owner: TEST_LINE_MARKER_OWNER, resource: model.uri })).toHaveLength(1));
    const [marker] = monaco.editor.getModelMarkers({ owner: TEST_LINE_MARKER_OWNER, resource: model.uri });
    expect(model.getValueInRange(marker!)).toBe('valor_iten');
  }, LOAD_TIMEOUT);

  it('abre a lista de sugestões com as saídas depois do "=>"', async () => {
    // The analysis also marks the `1`: its marker shows that the analysis (and its names) reached the editor.
    simulateLineAnalysis(() => ({ problems: [tooManyDecimals(13, 14)], names: NAMES }));
    renderWithProviders(<Field initial="valor_item = 1 => " />);
    await screen.findByRole('textbox', { name: 'Linha do teste' }, { timeout: 30_000 });
    const editor = monaco.editor.getEditors().find((candidate) => candidate.getModel()?.getLanguageId() === TEST_LINE_LANGUAGE_ID)!;
    const model = editor.getModel()!;
    await waitFor(() => expect(monaco.editor.getModelMarkers({ owner: TEST_LINE_MARKER_OWNER, resource: model.uri })).toHaveLength(1));
    act(() => {
      editor.focus();
      editor.setPosition({ lineNumber: 1, column: 19 });
      editor.trigger('teste', 'editor.action.triggerSuggest', {});
    });
    const list = await screen.findByRole('listbox', {}, { timeout: 10_000 });
    expect(await within(list).findByLabelText(/^pontos /)).toBeInTheDocument();
    expect(within(list).getByLabelText(/^elegivel /)).toBeInTheDocument();
    expect(within(list).queryByLabelText(/^valor_item /)).not.toBeInTheDocument();
  }, LOAD_TIMEOUT);

  it('digitando o espaço depois do "=>", a lista de saídas abre sozinha (o gatilho do espaço)', async () => {
    simulateLineAnalysis(() => ({ problems: [tooManyDecimals(13, 14)], names: NAMES }));
    renderWithProviders(<Field initial="valor_item = 1 =>" />);
    await screen.findByRole('textbox', { name: 'Linha do teste' }, { timeout: 30_000 });
    const editor = monaco.editor.getEditors().find((candidate) => candidate.getModel()?.getLanguageId() === TEST_LINE_LANGUAGE_ID)!;
    const model = editor.getModel()!;
    await waitFor(() => expect(monaco.editor.getModelMarkers({ owner: TEST_LINE_MARKER_OWNER, resource: model.uri })).toHaveLength(1));
    act(() => {
      editor.focus();
      editor.setPosition({ lineNumber: 1, column: 18 });
      // The path of a typed key: the command Monaco runs for what the keyboard writes, which asks for the trigger characters.
      editor.trigger('keyboard', 'type', { text: ' ' });
    });

    expect(model.getValue()).toBe('valor_item = 1 => ');
    const list = await screen.findByRole('listbox', {}, { timeout: 10_000 });
    expect(await within(list).findByLabelText(/^pontos /)).toBeInTheDocument();
    expect(within(list).getByLabelText(/^elegivel /)).toBeInTheDocument();
  }, LOAD_TIMEOUT);

  it('digitando o "{" depois do "[", a lista dos campos do item abre sozinha (o gatilho da chave)', async () => {
    simulateLineAnalysis(() => ({ problems: [tooManyDecimals(0, 1)], names: NAMES }));
    renderWithProviders(<Field initial="pontuacoes = [" />);
    await screen.findByRole('textbox', { name: 'Linha do teste' }, { timeout: 30_000 });
    const editor = monaco.editor.getEditors().find((candidate) => candidate.getModel()?.getLanguageId() === TEST_LINE_LANGUAGE_ID)!;
    const model = editor.getModel()!;
    await waitFor(() => expect(monaco.editor.getModelMarkers({ owner: TEST_LINE_MARKER_OWNER, resource: model.uri })).toHaveLength(1));
    act(() => {
      editor.focus();
      editor.setPosition({ lineNumber: 1, column: 15 });
      editor.trigger('keyboard', 'type', { text: '{' });
    });

    expect(model.getValue().startsWith('pontuacoes = [{')).toBe(true);
    const list = await screen.findByRole('listbox', {}, { timeout: 10_000 });
    expect(await within(list).findByLabelText(/^valor_compra /)).toBeInTheDocument();
    expect(within(list).getByLabelText(/^taxa /)).toBeInTheDocument();
  }, LOAD_TIMEOUT);
});
