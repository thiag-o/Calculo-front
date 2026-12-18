// Support for the test line editor tests (not a test and not shipped in the package): the names of a draft with a list, a
// parameter and a State block, the problems of the contract, the simulated route of the line analysis and the simulated
// Monaco of the formula with the completion kind of the outputs.
import { vi } from 'vitest';
import { createFakeMonaco, json, LANGUAGE, type FakeMonaco } from '../formula.test-support';
import type { FormulaLanguage } from '../queries';
import type { TestLineAnalysis, TestLineNames, TestLineProblem } from './queries';

/** The language of the formula tests with `DATA`, the function of the date values of a line (contract example). */
export const LINE_LANGUAGE: FormulaLanguage = {
  ...LANGUAGE,
  functions: [
    ...LANGUAGE.functions,
    {
      name: 'DATA',
      aliases: [],
      internal_name: 'date',
      signature: 'DATA(ano, mês, dia)',
      description: 'Uma data, a partir de três números inteiros.',
      kind: 'scalar',
      contexts: ['calculation', 'decision_condition', 'decision_result'],
    },
  ],
};

export const WORKFLOW_ID = '7d1c2b3a-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

/**
 * The names of the "Campanha de referência" with the Múltiplo `pontuacoes` (épico 8), the period `periodo` and the State
 * block `orcamento` (épico 9): the inputs, the outputs `pontos` and `elegivel`.
 */
export const NAMES: TestLineNames = {
  inputs: [
    { name: 'valor_item', type: 'decimal', scale: 2, cardinality: 'linear', fields: [], component_path: null },
    { name: 'quantidade', type: 'integer', scale: null, cardinality: 'linear', fields: [], component_path: null },
    { name: 'uf', type: 'text', scale: null, cardinality: 'linear', fields: [], component_path: null },
    {
      name: 'pontuacoes',
      type: null,
      scale: null,
      cardinality: 'multiple',
      fields: [
        { name: 'valor_compra', type: 'decimal', scale: 2 },
        { name: 'taxa', type: 'decimal', scale: 4 },
      ],
      component_path: null,
    },
  ],
  parameters: [{ name: 'periodo', type: 'period', scale: null, list: false }],
  states: [{ node_id: 'orcamento', name: 'orcamento', type: 'decimal', scale: 2 }],
  outputs: [
    { name: 'pontos', type: 'decimal', scale: 2 },
    { name: 'elegivel', type: 'boolean', scale: null },
  ],
};

/** A `test_unknown_input` on `[start, end)` (code points), with the suggestion, as in the contract example. */
export function unknownInput(name: string, start: number, suggestion = 'valor_item'): TestLineProblem {
  return {
    code: 'test_unknown_input',
    message: `${name} não é uma entrada deste workflow. Você quis dizer ${suggestion}?`,
    start,
    end: start + [...name].length,
    suggestion,
  };
}

/** A `test_too_many_decimals` on `[start, end)` (code points). */
export function tooManyDecimals(start: number, end: number): TestLineProblem {
  return { code: 'test_too_many_decimals', message: 'pontos tem 2 casas; o valor tem 3.', start, end, suggestion: null };
}

/** What the simulated analysis answers for a line: problems and names, a status, or never (a pending request). */
export type AnalysisAnswer = TestLineAnalysis | { status: number; body: unknown } | 'never';

/**
 * fetch answering `POST /v1/workflows/{id}/test-cases/line-analysis` with `answer(line)` (by default, the names and no
 * problem); the other routes answer 599. The bodies sent are in `bodies`.
 */
export function simulateLineAnalysis(answer: (line: string) => AnalysisAnswer = () => ({ problems: [], names: NAMES })) {
  const bodies: { revision: number; line: string }[] = [];
  const simulated = vi.fn(async (request: Request) => {
    const url = new URL(request.url);
    if (request.method !== 'POST' || url.pathname !== `/v1/workflows/${WORKFLOW_ID}/test-cases/line-analysis`) {
      return new Response('rota não simulada', { status: 599 });
    }
    const body = (await request.json()) as { revision: number; line: string };
    bodies.push(body);
    const result = answer(body.line);
    if (result === 'never') return new Promise<Response>(() => {});
    if ('status' in result) return json(result.body, result.status);
    return json(result);
  });
  vi.stubGlobal('fetch', simulated);
  return { fetch: simulated, bodies };
}

/** The simulated Monaco of the formula, with the `Property` kind (Monaco's number) the outputs use. */
export function createLineMonaco(): FakeMonaco {
  const fake = createFakeMonaco();
  fake.raw.languages.CompletionItemKind = { ...fake.raw.languages.CompletionItemKind, Property: 9 } as typeof fake.raw.languages.CompletionItemKind;
  return fake;
}

/** The labels of the autocomplete items, as Monaco shows them. */
export function labels(suggestions: Record<string, unknown>[]): string[] {
  return suggestions.map((item) => (item.label as { label: string }).label);
}
