// The `fluxo-test-line` language in Monaco (E10-25): the highlight of a test line, the autocomplete by the `names` of the
// line analysis and the quick fix of its problems. The literals (functions and reserved words) come from
// `GET /v1/formula-language`, the names and problems from `POST …/test-cases/line-analysis`. No rule of the engine here.
import type * as MonacoApi from 'monaco-editor/editor/editor.api';
import type { Monaco } from '../loadMonaco';
import { NAME_CHAR_CLASS, NAME_SOURCE, PARAMETER_PATTERN } from '../parameters';
import { codePointToUtf16 } from '../positions';
import type { FormulaLanguage } from '../queries';
import { languageKeywords } from '../where';
import { lineCompletions, type ComponentNames, type LineCategory } from './completions';
import type { TestLineNames, TestLineProblem } from './queries';
import { lineSlotAt } from './slots';

export const TEST_LINE_LANGUAGE_ID = 'fluxo-test-line';

/** Owner of the problem markers on the models of the test line. */
export const TEST_LINE_MARKER_OWNER = 'fluxo-test-line';

const NAME = new RegExp(NAME_SOURCE);

/** A name or number glued to an `@` (`a@b`): not a reference, as in the formula. */
const GLUED_AT = new RegExp(`${NAME_CHAR_CLASS}+@${NAME_SOURCE}`);

/**
 * Monarch tokenizer. The classes are those of the formula theme (theme.ts), shared by every editor of the page: the names in
 * the text colour (`variable`), the values as in the formula (numbers `cat-calc`, `verdadeiro`/`falso`/`nulo` `cat-decision`,
 * `DATA(…)` `cat-source`, texts in the text colour), `@nome` in the text colour with weight 500 (`parameter`, D35) and the
 * `=>` that separates the entries from the expected outputs with the same weight (`parameter.arrow`, no category colour).
 */
export function testLineMonarch(language: FormulaLanguage): MonacoApi.languages.IMonarchLanguage {
  const functions = [...new Set(language.functions.flatMap((fn) => [fn.name, ...fn.aliases]))];
  return {
    ignoreCase: true,
    defaultToken: '',
    functions,
    keywords: languageKeywords(language),
    tokenizer: {
      root: [
        [/\s+/, 'white'],
        [/=>/, 'parameter.arrow'],
        [GLUED_AT, 'variable'],
        [PARAMETER_PATTERN, 'parameter'],
        [/\d+(\.\d+)?/, 'number'],
        [/"/, { token: 'string.quote', next: '@string' }],
        [new RegExp(`${NAME.source}(?=\\s*\\()`), { cases: { '@functions': 'function', '@keywords': 'keyword', '@default': 'variable' } }],
        [NAME, { cases: { '@keywords': 'keyword', '@default': 'variable' } }],
        [/[[\]{}()]/, '@brackets'],
        [/[-=:]/, 'operator'],
        [/[;,]/, 'delimiter'],
      ],
      string: [
        [/[^"]+/, 'string'],
        [/""/, 'string.escape'],
        [/"/, { token: 'string.quote', next: '@pop' }],
      ],
    },
  };
}

/** What each model of a test line offers to the providers. */
export interface LineModelState {
  /** The names of the last analysis; `null` before the first one (nothing is offered). */
  names: TestLineNames | null;
  /** The problems computed on `text`. */
  problems: readonly TestLineProblem[];
  readOnly: boolean;
  /** The text the problems were marked on: no quick fix once the model has another text. */
  text: string;
  /** The name of each component instance, for the detail of the qualified names. */
  componentNames?: ComponentNames;
}

const models = new Map<string, LineModelState>();

/** Gives the providers the state of a field's model; `null` when the field unmounts. */
export function setLineModelState(uri: string, state: LineModelState | null): void {
  if (state) models.set(uri, state);
  else models.delete(uri);
}

/**
 * Completion kind per category. Monaco draws each kind with a `codicon-symbol-*` class; formula.css turns Variable, Field and
 * Struct into the square of the category, test-line.css turns Property into the `cat-output` square, and Value (a parameter)
 * stays blank (estilos.md §2.4).
 */
export function lineCompletionKind(monaco: Monaco, category: LineCategory): MonacoApi.languages.CompletionItemKind {
  const kinds = monaco.languages.CompletionItemKind;
  return { source: kinds.Variable, multi: kinds.Field, state: kinds.Struct, output: kinds.Property, parameter: kinds.Value }[category];
}

/** The autocomplete at `position`: the items of the slot there, from the names of the analysis, replacing the name being typed. */
export function lineCompletionItems(
  monaco: Monaco,
  model: MonacoApi.editor.ITextModel,
  position: MonacoApi.IPosition,
  state: LineModelState,
): MonacoApi.languages.CompletionItem[] {
  if (state.readOnly || !state.names) return [];
  const before = model.getValue().slice(0, model.getOffsetAt(position));
  const slot = lineSlotAt(before);
  if (!slot) return [];
  const start = model.getPositionAt(slot.from);
  const range = { startLineNumber: start.lineNumber, startColumn: start.column, endLineNumber: position.lineNumber, endColumn: position.column };
  return lineCompletions(slot, state.names, state.componentNames).map((item, index) => ({
    label: { label: item.label, detail: ` ${item.typeLabel}`, description: item.originLabel },
    kind: lineCompletionKind(monaco, item.category),
    detail: `${item.typeLabel} · ${item.originLabel}`,
    filterText: item.label,
    insertText: item.insertText,
    range,
    // The order of the analysis: Monaco sorts by `sortText` among the items that match equally.
    sortText: String(index).padStart(4, '0'),
  }));
}

/** The Monaco range of a problem, from code points (API) to UTF-16 (Monaco). */
export function lineMarkerRange(model: MonacoApi.editor.ITextModel, problem: TestLineProblem): MonacoApi.IRange {
  const text = model.getValue();
  const start = model.getPositionAt(codePointToUtf16(text, problem.start));
  const end = model.getPositionAt(codePointToUtf16(text, Math.max(problem.start, problem.end)));
  return { startLineNumber: start.lineNumber, startColumn: start.column, endLineNumber: end.lineNumber, endColumn: end.column };
}

/** The markers of the problems, in red (`editorError.foreground`, `red-700`), with the message on hover. */
export function lineProblemMarkers(
  monaco: Monaco,
  model: MonacoApi.editor.ITextModel,
  problems: readonly TestLineProblem[],
): MonacoApi.editor.IMarkerData[] {
  return problems.map((problem) => ({ ...lineMarkerRange(model, problem), severity: monaco.MarkerSeverity.Error, message: problem.message, code: problem.code }));
}

/** The text "Trocar por X" writes in place of the marked one: a parameter keeps its `@` when the suggestion comes without it. */
export function lineFixText(marked: string, suggestion: string): string {
  return marked.startsWith('@') && !suggestion.startsWith('@') ? `@${suggestion}` : suggestion;
}

/**
 * The label of the fix of a problem: "Usar grp_pontuacao.fator" for a qualified name (an input read inside a component),
 * "Trocar por X" for the rest.
 */
export function lineFixTitle(text: string): string {
  return text.includes('.') && !text.startsWith('@') ? `Usar ${text}` : `Trocar por ${text}`;
}

function sameRange(a: MonacoApi.IRange, b: MonacoApi.IRange): boolean {
  return a.startLineNumber === b.startLineNumber && a.startColumn === b.startColumn && a.endLineNumber === b.endLineNumber && a.endColumn === b.endColumn;
}

function textIn(model: MonacoApi.editor.ITextModel, range: MonacoApi.IRange): string {
  const start = model.getOffsetAt({ lineNumber: range.startLineNumber, column: range.startColumn });
  const end = model.getOffsetAt({ lineNumber: range.endLineNumber, column: range.endColumn });
  return model.getValue().slice(start, end);
}

/** The quick fixes of the markers: "Trocar por X" for each problem with a `suggestion` (an unknown input or output). */
export function lineQuickFixes(
  monaco: Monaco,
  model: MonacoApi.editor.ITextModel,
  state: LineModelState,
  markers: readonly MonacoApi.editor.IMarkerData[],
): MonacoApi.languages.CodeAction[] {
  if (state.readOnly || model.getValue() !== state.text) return [];
  const actions: MonacoApi.languages.CodeAction[] = [];
  for (const marker of markers) {
    const problem = state.problems.find(
      (candidate) => candidate.suggestion !== null && candidate.code === marker.code && sameRange(lineMarkerRange(model, candidate), marker),
    );
    if (!problem?.suggestion) continue;
    const range = new monaco.Range(marker.startLineNumber, marker.startColumn, marker.endLineNumber, marker.endColumn);
    const text = lineFixText(textIn(model, range), problem.suggestion);
    actions.push({
      title: lineFixTitle(text),
      kind: 'quickfix',
      diagnostics: [marker],
      isPreferred: true,
      edit: { edits: [{ resource: model.uri, versionId: model.getVersionId(), textEdit: { range, text } }] },
    });
  }
  return actions;
}

const installed = new WeakSet<object>();
const tokenizers = new WeakMap<object, { language: FormulaLanguage; registration: MonacoApi.IDisposable }>();

/**
 * Registers the language in this Monaco (once) and its tokenizer for `language` (again only when the language changes).
 * The providers read the state of each model, so two lines of different workflows share them.
 */
export function installTestLineLanguage(monaco: Monaco, language: FormulaLanguage): void {
  if (!installed.has(monaco.languages)) {
    installed.add(monaco.languages);
    monaco.languages.register({ id: TEST_LINE_LANGUAGE_ID });
    monaco.languages.setLanguageConfiguration(TEST_LINE_LANGUAGE_ID, {
      wordPattern: new RegExp(NAME.source, 'g'),
      brackets: [
        ['(', ')'],
        ['[', ']'],
        ['{', '}'],
      ],
      autoClosingPairs: [
        { open: '(', close: ')' },
        { open: '[', close: ']' },
        { open: '{', close: '}' },
        { open: '"', close: '"', notIn: ['string'] },
      ],
      surroundingPairs: [
        { open: '(', close: ')' },
        { open: '[', close: ']' },
        { open: '{', close: '}' },
        { open: '"', close: '"' },
      ],
    });
    monaco.languages.registerCompletionItemProvider(TEST_LINE_LANGUAGE_ID, {
      // `@` opens the parameters of the entries; a space (after `=>`, `;` or `,`) and `{` (the fields of a list item) open
      // the names of the next slot. Where only a value fits (after `=`), the list is empty and Monaco shows nothing.
      triggerCharacters: ['@', ' ', '{'],
      provideCompletionItems(model, position) {
        const state = models.get(model.uri.toString());
        return { suggestions: state ? lineCompletionItems(monaco, model, position, state) : [] };
      },
    });
    monaco.languages.registerCodeActionProvider(
      TEST_LINE_LANGUAGE_ID,
      {
        provideCodeActions(model, _range, context) {
          const state = models.get(model.uri.toString());
          return { actions: state ? lineQuickFixes(monaco, model, state, context.markers) : [], dispose() {} };
        },
      },
      { providedCodeActionKinds: ['quickfix'] },
    );
  }
  const tokenizer = tokenizers.get(monaco.languages);
  if (tokenizer?.language !== language) {
    tokenizer?.registration.dispose();
    tokenizers.set(monaco.languages, {
      language,
      registration: monaco.languages.setMonarchTokensProvider(TEST_LINE_LANGUAGE_ID, testLineMonarch(language)),
    });
  }
}
