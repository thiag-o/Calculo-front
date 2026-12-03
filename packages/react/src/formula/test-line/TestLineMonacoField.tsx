import { useEffect, useRef, type MutableRefObject } from 'react';
import type * as MonacoApi from 'monaco-editor/editor/editor.api';
import type { Monaco } from '../loadMonaco';
import type { FormulaLanguage } from '../queries';
import { readColors, themeData, themeName } from '../theme';
import { installTestLineLanguage, lineProblemMarkers, setLineModelState, TEST_LINE_LANGUAGE_ID, TEST_LINE_MARKER_OWNER } from './language';
import type { TestLineNames, TestLineProblem } from './queries';

export type TestLineCodeEditor = MonacoApi.editor.IStandaloneCodeEditor;

interface TestLineMonacoFieldProps {
  monaco: Monaco;
  language: FormulaLanguage;
  value: string;
  onChange: (value: string) => void;
  /** The names of the last analysis, for the autocomplete; `null` before the first one. */
  names: TestLineNames | null;
  /** The problems to mark: only those computed on the current `value`. */
  problems: readonly TestLineProblem[];
  /** Whether the line has problems (`aria-invalid`), even when their positions are outdated. */
  invalid: boolean;
  readOnly: boolean;
  ariaLabel: string;
  describedBy: string | undefined;
  /** Where Monaco's floating widgets go: inside the module root (ADR 0002 and 0037). */
  widgetsContainer: HTMLElement;
  /** The created editor, for the fix of the problem note. */
  editorRef: MutableRefObject<TestLineCodeEditor | null>;
}

/** mono-13 (estilos.md §3): 13px on 20px lines; the field grows from 2 to 8 lines, then scrolls. */
const FONT_SIZE = 13;
const LINE_HEIGHT = 20;
const MIN_HEIGHT = 2 * LINE_HEIGHT;
const MAX_HEIGHT = 8 * LINE_HEIGHT;
const FALLBACK_MONO = "'Geist Mono Variable', 'Geist Mono', ui-monospace, monospace";

/**
 * Applies the formula theme made from the tokens of the root around `host` (theme.ts: one theme per set of colours, shared with
 * the formula fields, whose token classes the line uses). Monaco has one theme per page, so it is applied again on focus.
 */
function applyTheme(monaco: Monaco, host: HTMLElement): string {
  const colors = readColors(host);
  const name = themeName(colors);
  monaco.editor.defineTheme(name, themeData(colors));
  monaco.editor.setTheme(name);
  return name;
}

/** The Monaco editor of a test line, already loaded. Controlled by `value` and `onChange`. */
export function TestLineMonacoField({
  monaco,
  language,
  value,
  onChange,
  names,
  problems,
  invalid,
  readOnly,
  ariaLabel,
  describedBy,
  widgetsContainer,
  editorRef,
}: TestLineMonacoFieldProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const modelRef = useRef<MonacoApi.editor.ITextModel | null>(null);
  const onChangeRef = useRef(onChange);
  const applyingValue = useRef(false);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  // Creates the editor once per Monaco; the props below are applied by their own effects.
  useEffect(() => {
    const host = hostRef.current!;
    installTestLineLanguage(monaco, language);
    const model = monaco.editor.createModel(value, TEST_LINE_LANGUAGE_ID);
    modelRef.current = model;

    const widgets = document.createElement('div');
    // `fc-formula-widgets` gives the list the squares of the formula; `fc-test-line-widgets` adds the output square.
    widgets.className = 'monaco-editor fc-formula-widgets fc-test-line-widgets';
    widgetsContainer.appendChild(widgets);

    const theme = applyTheme(monaco, host);
    const fontFamily = getComputedStyle(host).getPropertyValue('--fc-font-mono').trim() || FALLBACK_MONO;
    const editor = monaco.editor.create(host, {
      model,
      theme,
      ariaLabel,
      readOnly,
      domReadOnly: readOnly,
      // Tab leaves the editor (estilos.md §11).
      tabFocusMode: true,
      editContext: false,
      fontFamily,
      fontSize: FONT_SIZE,
      lineHeight: LINE_HEIGHT,
      fontLigatures: false,
      // One test per line: no line numbers.
      lineNumbers: 'off',
      lineDecorationsWidth: 12,
      glyphMargin: false,
      folding: false,
      minimap: { enabled: false },
      overviewRulerLanes: 0,
      overviewRulerBorder: false,
      hideCursorInOverviewRuler: true,
      renderLineHighlight: 'none',
      scrollBeyondLastLine: false,
      wordWrap: 'on',
      scrollbar: { horizontal: 'hidden', alwaysConsumeMouseWheel: false },
      padding: { top: 6, bottom: 6 },
      contextmenu: false,
      wordBasedSuggestions: 'off',
      quickSuggestions: { other: true, comments: false, strings: false },
      suggest: { showWords: false, showIcons: true },
      renderValidationDecorations: 'on',
      fixedOverflowWidgets: true,
      overflowWidgetsDomNode: widgets,
      automaticLayout: true,
    });
    editorRef.current = editor;

    const resize = () => {
      const height = Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, editor.getContentHeight()));
      host.style.height = `${height}px`;
      editor.layout();
    };
    resize();

    const subscriptions = [
      editor.onDidContentSizeChange(resize),
      model.onDidChangeContent(() => {
        if (!applyingValue.current) onChangeRef.current(model.getValue());
      }),
      editor.onDidFocusEditorText(() => applyTheme(monaco, host)),
    ];

    const root = host.closest('.fc-root');
    const observer = new MutationObserver(() => applyTheme(monaco, host));
    if (root) observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    const scheme = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
    const onScheme = () => applyTheme(monaco, host);
    scheme?.addEventListener('change', onScheme);
    let disposed = false;
    void document.fonts?.ready.then(() => {
      if (!disposed) monaco.editor.remeasureFonts();
    });

    return () => {
      disposed = true;
      observer.disconnect();
      scheme?.removeEventListener('change', onScheme);
      for (const subscription of subscriptions) subscription.dispose();
      setLineModelState(model.uri.toString(), null);
      editor.dispose();
      model.dispose();
      widgets.remove();
      editorRef.current = null;
      modelRef.current = null;
    };
    // Created once per Monaco: value, options and problems follow through the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monaco]);

  // A `value` from outside (a reloaded test, a proposed line) replaces the text, keeping Monaco's own undo.
  useEffect(() => {
    const model = modelRef.current;
    if (!model || model.getValue() === value) return;
    applyingValue.current = true;
    try {
      model.pushEditOperations([], [{ range: model.getFullModelRange(), text: value }], () => null);
    } finally {
      applyingValue.current = false;
    }
  }, [value]);

  useEffect(() => {
    installTestLineLanguage(monaco, language);
    const model = modelRef.current;
    if (!model) return;
    setLineModelState(model.uri.toString(), { names, problems, readOnly, text: value });
  }, [monaco, language, names, problems, readOnly, value]);

  useEffect(() => {
    const model = modelRef.current;
    if (!model) return;
    monaco.editor.setModelMarkers(model, TEST_LINE_MARKER_OWNER, lineProblemMarkers(monaco, model, problems));
  }, [monaco, problems, value]);

  useEffect(() => {
    editorRef.current?.updateOptions({ ariaLabel, readOnly, domReadOnly: readOnly });
  }, [ariaLabel, readOnly, editorRef]);

  useEffect(() => {
    const input = editorRef.current?.getDomNode()?.querySelector('textarea');
    if (!input) return;
    if (describedBy) input.setAttribute('aria-describedby', describedBy);
    else input.removeAttribute('aria-describedby');
    if (invalid) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }, [describedBy, invalid, ariaLabel, readOnly, editorRef]);

  return <div ref={hostRef} className="fc-formula-monaco" style={{ height: MIN_HEIGHT }} />;
}
