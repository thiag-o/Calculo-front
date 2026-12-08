import { Notice, Text } from '../../design-system';
import { formatValue } from './format';
import { FailedIcon, InvalidIcon, PassedIcon } from './icons';
import type { TestOutcome, TestResult } from './queries';
import { TraceDrawer, type RenderTestTrace } from './TraceDrawer';
import './runs.css';

const OUTCOME: Record<TestOutcome, { word: string; tone: 'passed' | 'failed'; icon: typeof PassedIcon }> = {
  passed: { word: 'passou', tone: 'passed', icon: PassedIcon },
  failed: { word: 'falhou', tone: 'failed', icon: FailedIcon },
  invalid: { word: 'inválido', tone: 'failed', icon: InvalidIcon },
};

/** The result of a test as icon + word (estilos.md §11: never only the color): "passou", "falhou" or "inválido". */
export function TestResultMark({ outcome }: { outcome: TestOutcome }) {
  const { word, tone, icon: Icon } = OUTCOME[outcome];
  return (
    <span className={`fc-test-run-mark fc-test-run-mark-${tone}`}>
      <Icon size={14} />
      <span>{word}</span>
    </span>
  );
}

/** Where a message came from: the node, or the batch source when the message has none. */
function Where({ nodeId }: { nodeId: string | null }) {
  return nodeId === null ? <>Fonte do lote</> : <>Nó <code className="fc-test-run-code">{nodeId}</code></>;
}

export interface TestResultDetailsProps {
  result: TestResult;
  /** Draws the trace in the drawer of **Ver trace**; without it (or without the trace of the run) there is no button. */
  renderTrace?: RenderTestTrace;
}

/**
 * What a test says beyond its mark (E10-28):
 * - `invalid`: the problems of the line, nothing ran;
 * - `failed`: the first different output ("pontos: Esperado 16,50 · Obtido 18,75") and the grid Campo · Esperado · Obtido with
 *   the different row marked by an icon and the word "diferente", numbers in the Brazilian pattern (E4-24); the error of the
 *   record with the node and the API message;
 * - the warnings of the record, also on a test that passed;
 * - **Ver trace**, when the run has the trace of the test.
 * A test that passed with no warnings says nothing more.
 */
export function TestResultDetails({ result, renderTrace }: TestResultDetailsProps) {
  const different = result.fields.filter((field) => !field.equal);
  const first = different[0];
  const trace = result.trace;
  const hasContent =
    result.outcome !== 'passed' || result.warnings.length > 0 || result.error !== null || (trace !== null && renderTrace !== undefined);
  if (!hasContent) return null;

  return (
    <div className="fc-test-run-details">
      {result.outcome === 'invalid' ? (
        <Notice type="error" className="fc-test-run-note" title="A linha deste teste tem problemas">
          <ul className="fc-test-run-list">
            {result.problems.map((problem, index) => (
              <li key={`${problem.code}-${problem.start}-${index}`}>{problem.message}</li>
            ))}
          </ul>
        </Notice>
      ) : null}

      {result.outcome === 'failed' && first ? (
        <Text as="p" variant="mono-13" className="fc-test-run-wrap fc-test-run-first-difference">
          {`${first.name}: Esperado ${formatValue(first.expected)} · Obtido ${formatValue(first.obtained)}`}
          {different.length > 1 ? ` (e mais ${different.length - 1})` : ''}
        </Text>
      ) : null}

      {result.outcome === 'failed' && result.fields.length > 0 ? (
        <table className="fc-test-run-grid">
          <caption className="fc-visually-hidden">{`Esperado e obtido do teste ${result.name}`}</caption>
          <thead>
            <tr>
              <th scope="col">Campo</th>
              <th scope="col">Esperado</th>
              <th scope="col">Obtido</th>
              <th scope="col">
                <span className="fc-visually-hidden">Conferência</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {result.fields.map((field) => (
              <tr key={field.name} className={field.equal ? undefined : 'fc-test-run-grid-different'}>
                <th scope="row" className="fc-test-run-grid-name">
                  {field.name}
                </th>
                <td className="fc-test-run-grid-value">{formatValue(field.expected)}</td>
                <td className="fc-test-run-grid-value">{formatValue(field.obtained)}</td>
                <td className="fc-test-run-grid-mark">
                  {field.equal ? null : (
                    <span className="fc-test-run-mark fc-test-run-mark-failed">
                      <FailedIcon size={14} />
                      <span>diferente</span>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      {result.error ? (
        <Notice type="error" className="fc-test-run-note" title="Erro no registro">
          <Where nodeId={result.error.node_id} />: {result.error.message}
        </Notice>
      ) : null}

      {result.warnings.length > 0 ? (
        <Notice type="warning" className="fc-test-run-note" title={result.warnings.length === 1 ? 'Aviso do registro' : 'Avisos do registro'}>
          <ul className="fc-test-run-list">
            {result.warnings.map((warning, index) => (
              <li key={`${warning.node_id ?? 'source'}-${warning.code}-${index}`}>
                <Where nodeId={warning.node_id} />: {warning.message}
              </li>
            ))}
          </ul>
        </Notice>
      ) : null}

      {trace && renderTrace ? <TraceDrawer result={result} trace={trace} renderTrace={renderTrace} /> : null}
    </div>
  );
}
