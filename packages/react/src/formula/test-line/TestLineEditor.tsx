import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Button, Loading, Notice, Skeleton, useFluxoPortal } from '../../design-system';
import { AlertIcon } from '../icons';
import { loadMonaco, type Monaco } from '../loadMonaco';
import { codePointToUtf16, replaceCodePoints } from '../positions';
import { useFormulaLanguage } from '../queries';
import type { ComponentNames } from './completions';
import { lineFixText, lineFixTitle, lineMarkerRange } from './language';
import { useTestLineAnalysis, type TestLineProblem } from './queries';
import { TestLineMonacoField, type TestLineCodeEditor } from './TestLineMonacoField';
import { TestLinePlainField } from './TestLinePlainField';
import '../formula.css';
import './test-line.css';

export interface TestLineEditorProps {
  /** The workflow whose saved draft the line is checked against. */
  workflowId: string;
  /** The revision of the saved draft: the analysis is against it (`409 draft_conflict` when it is no longer the current one). */
  revision: number;
  /** The line, as typed: `<entradas> => <saídas>`, numbers with a decimal point. */
  value: string;
  onChange: (value: string) => void;
  /**
   * Without permission to edit the test: the text can be read and selected, not changed, and the line is not analyzed (the
   * analysis requires `test_cases.edit` or `client_test_cases.edit`).
   */
  readOnly?: boolean;
  /** Accessible name of the field. */
  'aria-label': string;
  /** Each analysis that comes back: the line it was computed on and its problems (an empty list: the line is valid). */
  onAnalysis?: (result: { line: string; problems: readonly TestLineProblem[] }) => void;
  /** The name of each component instance of the draft by id, for the detail of the qualified names (the id when it lacks one). */
  componentNames?: ComponentNames;
  /** The problems the caller explains in its own way: they are not listed, underlined or counted as invalid. */
  hideProblem?: (problem: TestLineProblem, line: string) => boolean;
  className?: string;
}

const NO_PROBLEMS: readonly TestLineProblem[] = [];

type MonacoStatus = { status: 'loading' } | { status: 'ready'; monaco: Monaco } | { status: 'failed' };

/**
 * The test line editor (E10-25): the formula editor in the "test line" mode. Monaco with the `fluxo-test-line` language,
 * loaded only when the field mounts (E4-21); the autocomplete offers the `names` of the line analysis
 * (`POST …/test-cases/line-analysis`, 400 ms after the last change, E4-23), and its problems are underlined at their
 * positions (code points converted to Monaco's). If Monaco or the language does not load, a plain text field with a notice.
 */
export function TestLineEditor({
  workflowId,
  revision,
  value,
  onChange,
  readOnly = false,
  'aria-label': ariaLabel,
  onAnalysis,
  componentNames,
  hideProblem,
  className,
}: TestLineEditorProps) {
  const language = useFormulaLanguage();
  const [monaco, setMonaco] = useState<MonacoStatus>({ status: 'loading' });
  const portal = useFluxoPortal();
  const { analyzed, error, retry } = useTestLineAnalysis(workflowId, revision, value, !readOnly);
  const editorRef = useRef<TestLineCodeEditor | null>(null);
  const plainRef = useRef<HTMLTextAreaElement>(null);
  const noteId = `fc-test-line-note-${useId()}`;

  // A blank line is a test being started, not a test with problems: the note waits for the first character.
  const reported = analyzed && value.trim() !== '' ? analyzed.analysis.problems : NO_PROBLEMS;
  // The same array while nothing is hidden: the fields redo their marks when it changes.
  const problems = useMemo(() => {
    if (!hideProblem || !analyzed) return reported;
    const kept = reported.filter((problem) => !hideProblem(problem, analyzed.line));
    return kept.length === reported.length ? reported : kept;
  }, [reported, hideProblem, analyzed]);
  // Positions are only valid on the text that was analysed.
  const current = analyzed?.line === value;
  const marked = current ? problems : NO_PROBLEMS;
  const names = analyzed?.analysis.names ?? null;
  const describedBy = problems.length > 0 ? noteId : undefined;

  const onAnalysisRef = useRef(onAnalysis);
  useEffect(() => {
    onAnalysisRef.current = onAnalysis;
  }, [onAnalysis]);
  useEffect(() => {
    if (analyzed) onAnalysisRef.current?.({ line: analyzed.line, problems: analyzed.analysis.problems });
  }, [analyzed]);

  useEffect(() => {
    let active = true;
    loadMonaco().then(
      (loaded) => {
        if (active) setMonaco({ status: 'ready', monaco: loaded });
      },
      () => {
        if (active) setMonaco({ status: 'failed' });
      },
    );
    return () => {
      active = false;
    };
  }, []);

  /** "Trocar por X": in Monaco, an edit (it keeps Monaco's undo); in the plain field, the new text. */
  const fix = (problem: TestLineProblem) => {
    if (!current || problem.suggestion === null) return;
    const editor = editorRef.current;
    const model = editor?.getModel();
    if (editor && model && model.getValue() === value) {
      const range = lineMarkerRange(model, problem);
      const start = model.getOffsetAt({ lineNumber: range.startLineNumber, column: range.startColumn });
      const end = model.getOffsetAt({ lineNumber: range.endLineNumber, column: range.endColumn });
      editor.executeEdits('fc-test-line-fix', [{ range, text: lineFixText(value.slice(start, end), problem.suggestion) }]);
      editor.focus();
      return;
    }
    const marked = value.slice(codePointToUtf16(value, problem.start), codePointToUtf16(value, problem.end));
    onChange(replaceCodePoints(value, problem.start, problem.end, lineFixText(marked, problem.suggestion)));
    plainRef.current?.focus();
  };

  const fixLabel = (problem: TestLineProblem) => {
    const marked = value.slice(codePointToUtf16(value, problem.start), codePointToUtf16(value, problem.end));
    return lineFixText(marked, problem.suggestion!);
  };

  let field;
  // Only a language that never arrived turns the field plain: a failed refetch keeps the cached one (and the editor in use).
  if (monaco.status === 'failed' || (language.isError && !language.data)) {
    field = (
      <div className="fc-formula-plain-block">
        <Notice type="warning">O editor de fórmula não carregou. Escreva a linha do teste neste campo de texto; os problemas aparecem embaixo.</Notice>
        <TestLinePlainField
          fieldRef={plainRef}
          value={value}
          onChange={onChange}
          language={language.data}
          names={names}
          componentNames={componentNames}
          problems={marked}
          readOnly={readOnly}
          ariaLabel={ariaLabel}
          describedBy={describedBy}
          invalid={problems.length > 0}
        />
      </div>
    );
  } else if (monaco.status === 'loading' || !language.data || !portal) {
    field = (
      <Loading label="Carregando o editor da linha do teste" className="fc-formula-loading">
        <div className="fc-formula-skeleton fc-test-line-skeleton">
          <Skeleton width="70%" />
        </div>
      </Loading>
    );
  } else {
    field = (
      <TestLineMonacoField
        monaco={monaco.monaco}
        language={language.data}
        value={value}
        onChange={onChange}
        names={names}
        componentNames={componentNames}
        problems={marked}
        invalid={problems.length > 0}
        readOnly={readOnly}
        ariaLabel={ariaLabel}
        describedBy={describedBy}
        widgetsContainer={portal}
        editorRef={editorRef}
      />
    );
  }

  return (
    <div className={['fc-formula', 'fc-test-line', problems.length > 0 ? 'fc-formula-invalid' : null, className].filter(Boolean).join(' ')}>
      {field}
      {/* Always mounted, so screen readers announce the problems that appear while typing (a live region added together
          with its content is not read). */}
      <div role="status" aria-label="Problemas da linha do teste" className="fc-test-line-status">
        {problems.length > 0 ? (
          <div id={noteId} className="fc-formula-note">
            <AlertIcon />
            <ul className="fc-formula-note-list">
              {problems.map((problem, index) => (
                <li key={`${problem.code}-${problem.start}-${index}`} className="fc-formula-note-item">
                  <span>{problem.message}</span>
                  {current && problem.suggestion !== null && !readOnly ? (
                    <Button size="small" onClick={() => fix(problem)}>
                      {lineFixTitle(fixLabel(problem))}
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
      {error ? (
        <Notice type="error" actions={<Button size="small" onClick={retry}>Tentar de novo</Button>}>
          Não foi possível conferir a linha do teste. {error.message}
        </Notice>
      ) : null}
    </div>
  );
}
