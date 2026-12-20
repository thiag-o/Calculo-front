// Support for the tests of the "Depurar" screen (not a test and not shipped in the package): the record of the example that
// failed (Pontos overflowed), the frozen definition with its types, the analysis, the records of the error group and a canvas
// stand-in that draws one button per block (the real canvas is the editor's, wired by the module).
import { useState } from 'react';
import { vi, type Mock } from 'vitest';
import type { Schemas } from '../../api';
import { useSession } from '../../session';
import { WORKFLOW_ID, completed, json, renderScreen, simulateApi, type Screen, type SimulatedApi } from '../api/executions.test-support';
import type { RenderRecordAction } from '../records';
import { RecordDebug, type RecordCanvasRenderProps, type RecordDebugProps, type RenderRecordCanvas } from './RecordDebug';

export const RUN = completed({
  workflow_id: WORKFLOW_ID,
  workflow_version: 2,
  totals: { read: 1180, ok: 1177, ok_with_warnings: 0, error: 3, ignored: 0, filtered: 0, dismissed: 0, blocked: 0 },
  error_groups: [{ node_id: 'calc_pontos', node_name: 'Pontos', code: 'numeric_overflow', count: 3, paths: [] }],
});

/** The three records of the error group, in the reading order. */
export const KEYS = ['1'.repeat(64), '2'.repeat(64), '3'.repeat(64)] as const;

const SETTINGS: Schemas['WorkflowDefinition']['settings'] = {
  error_policy: 'error',
  rounding: { scale: 2, mode: 'half_up' },
  error_limit_percent: '5',
  trace_level: 'standard',
  pre_validation_alert_percent: '1',
};

const PLACE = { description: null, rounding_mode: null, error_policy: null } as const;

export const DEFINITION: Schemas['WorkflowDefinition'] = {
  schema_version: 3,
  kind: 'batch',
  settings: SETTINGS,
  parameters: [],
  root: {
    batch_source: null,
    inputs: [],
    nodes: [
      { id: 'calc_base', type: 'calculation', name: 'Base', position: { x: 0, y: 0 }, expression: 'valor_item * quantidade', output: { name: 'base', type: 'decimal', scale: 2 }, default_value: null, ...PLACE },
      {
        id: 'td_fator',
        type: 'decision_table',
        name: 'Fator',
        position: { x: 0, y: 200 },
        hit_policy: 'first',
        conditions: [{ expression: 'categoria' }],
        results: [{ name: 'fator', type: 'decimal', scale: 4, default_value: null }],
        rules: [
          { when: ['"B"'], then: ['0.1000'] },
          { when: ['"A"'], then: ['0.1500'] },
        ],
        ...PLACE,
      },
      { id: 'calc_pontos', type: 'calculation', name: 'Pontos', position: { x: 300, y: 0 }, expression: 'base * 1e30', output: { name: 'pontos', type: 'decimal', scale: 2 }, default_value: null, ...PLACE },
    ],
    output: { fields: [] },
  },
};

export const TYPES: Schemas['VariableTypes'] = {
  valor_item: { type: 'decimal', scale: 2 },
  quantidade: { type: 'integer', scale: null },
  data_emissao: { type: 'date', scale: null },
  categoria: { type: 'text', scale: null },
};

export const ANALYSIS: Schemas['Analysis'] = {
  problems: [],
  symbols: [],
  dependencies: [
    { node_id: 'calc_base', reads: ['quantidade', 'valor_item'] },
    { node_id: 'td_fator', reads: ['categoria'] },
    { node_id: 'calc_pontos', reads: ['base', 'data_emissao'] },
  ],
  order: ['calc_base', 'td_fator', 'calc_pontos'],
  components: [],
  workflow_dependencies: [],
  groups: [],
};

const MESSAGE = 'O resultado de base * 1e30 passou do limite.';

/** The record that failed in Pontos, as the execution kept it. */
export function failedRecord(key: string = KEYS[1], level: Schemas['TraceLevel'] = 'standard'): Schemas['ExecutionRecord'] {
  const recordKey = { nota_id: key.slice(0, 2), item_seq: '2' };
  const trace: Schemas['UnitRunTrace'] = {
    status: 'error',
    record_key: recordKey,
    inputs: [
      { variable: 'valor_item', value: '1500.00', origin: null },
      { variable: 'quantidade', value: '2', origin: null },
      { variable: 'data_emissao', value: '2026-02-10', origin: null },
      { variable: 'categoria', value: 'A', origin: null },
    ],
    nodes: [
      { type: 'calculation', node_id: 'calc_base', status: 'ok', values: { base: '3000.00' }, matched_rule: null, warnings: [], error: null },
      { type: 'decision_table', node_id: 'td_fator', status: 'ok', values: { fator: '0.1500' }, matched_rule: 2, warnings: [], error: null },
      { type: 'calculation', node_id: 'calc_pontos', status: 'error', values: {}, matched_rule: null, warnings: [], error: { code: 'numeric_overflow', message: MESSAGE } },
    ],
    outputs: {},
    input_hash: 'sha256:77b0db21bf50aa',
    output_hash: null,
    error: { node_id: 'calc_pontos', path: null, code: 'numeric_overflow', message: MESSAGE, values: { base: '3000.00', data_emissao: '2026-02-10' } },
    warnings: [],
  };
  return {
    blocked_by: null,
    execution_id: RUN.id,
    trace_level: level,
    record_key: recordKey,
    status: 'error',
    input_hash: trace.input_hash,
    output_hash: null,
    outputs: level === 'minimal' ? null : {},
    trace: level === 'minimal' ? null : trace,
  };
}

/** One button per block (pressed: the selected one) and "Abrir bloco" (Enter on the canvas), over the props it got. */
export function canvasStandIn() {
  const calls: RecordCanvasRenderProps[] = [];
  const render: RenderRecordCanvas = (props) => {
    calls.push(props);
    return (
      <div>
        {props.definition.root.nodes.map((node) => (
          <button key={node.id} type="button" aria-pressed={props.selectedNodeId === node.id} onClick={() => props.onSelectNode(node.id)}>
            {`Bloco ${node.name}`}
          </button>
        ))}
        <button type="button" onClick={() => props.onSelectNode(null)}>
          Tirar a seleção
        </button>
        <button type="button" onClick={props.onOpenNode}>
          Abrir bloco
        </button>
      </div>
    );
  };
  return { render, calls, last: () => calls[calls.length - 1]! };
}

/** **Salvar como teste** as the module wires it: only with `test_cases.edit`. */
export const saveAsTest: RenderRecordAction = () => <SaveAsTestStandIn />;

function SaveAsTestStandIn() {
  const session = useSession();
  return session.hasPermission('test_cases.edit') ? <button type="button">Salvar como teste</button> : null;
}

export interface SetUpOptions {
  permissions?: readonly string[];
  record?: Response;
  analysis?: Response;
  /** The frozen definition of the execution (`GET …/definition`); the default has no component. */
  definition?: Response;
  resultKey?: string;
  renderRecordAction?: RenderRecordAction;
  /** The answers of the other records (by `result_key`), for the navigation that goes to them. */
  others?: Partial<Record<string, Response | Promise<Response>>>;
  /** **Anterior** and **Próximo** change the record on screen, as the route of the module does. */
  routed?: boolean;
}

/** The screen with the record in a state, as the route of the module keeps it. */
function Routed({ first, onOpenRecord, ...props }: Omit<RecordDebugProps, 'resultKey'> & { first: string }) {
  const [resultKey, setResultKey] = useState(first);
  return (
    <RecordDebug
      {...props}
      resultKey={resultKey}
      onOpenRecord={(key) => {
        onOpenRecord(key);
        setResultKey(key);
      }}
    />
  );
}

export const TRACES = ['workflows.view', 'executions.view', 'traces.view'];

export interface DebugScreen extends Screen {
  api: SimulatedApi;
  canvas: ReturnType<typeof canvasStandIn>;
  onBack: Mock<() => void>;
  onOpenRecord: Mock<(resultKey: string) => void>;
}

/** The screen of the record `resultKey` (the middle one of the group by default), with the API simulated. */
export function setUpDebug(options: SetUpOptions = {}): DebugScreen {
  const resultKey = options.resultKey ?? KEYS[1];
  const api = simulateApi(options.permissions ?? TRACES);
  api.respond(`GET /v1/executions/${RUN.id}`, json(RUN));
  api.respond(`GET /v1/executions/${RUN.id}/records/${resultKey}`, options.record ?? json(failedRecord(resultKey)));
  api.respond(`GET /v1/executions/${RUN.id}/definition`, options.definition ?? json({ draft_revision: 5, workflow_version: 2, variable_types: TYPES, definition: DEFINITION, components: {} }));
  api.respond(`POST /v1/workflows/${WORKFLOW_ID}/draft/analysis`, options.analysis ?? json(ANALYSIS));
  for (const [key, answer] of Object.entries(options.others ?? {})) if (answer) api.respond(`GET /v1/executions/${RUN.id}/records/${key}`, answer);
  api.respond(
    `GET /v1/executions/${RUN.id}/records`,
    json({
      items: KEYS.map((key) => ({ result_key: key, record_key: failedRecord(key).record_key, status: 'error', error_node_id: 'calc_pontos', error_code: 'numeric_overflow' })),
      next_cursor: null,
    }),
  );
  const canvas = canvasStandIn();
  const onBack = vi.fn<() => void>();
  const onOpenRecord = vi.fn<(resultKey: string) => void>();
  const props = { executionId: RUN.id, renderRecordCanvas: canvas.render, renderRecordAction: options.renderRecordAction, onBack, onOpenRecord };
  const screen = renderScreen(options.routed ? <Routed {...props} first={resultKey} /> : <RecordDebug {...props} resultKey={resultKey} />);
  return { ...screen, api, canvas, onBack, onOpenRecord };
}
