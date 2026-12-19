import { describe, expect, it } from 'vitest';
import type { AnsweredDefinition } from './definition';
import { completeDefinition } from './definition';

/** What the real backend answers for a new function: no `parameters`, no `batch_source` and only two settings. */
const NEW_FUNCTION: AnsweredDefinition = {
  schema_version: 7,
  kind: 'function',
  settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' } },
  root: { inputs: [], nodes: [], output: { fields: [] } },
};

const COMPLETE: AnsweredDefinition = {
  schema_version: 7,
  kind: 'batch',
  settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' }, error_limit_percent: '8', trace_level: 'full', pre_validation_alert_percent: '3' },
  parameters: [],
  root: { batch_source: null, inputs: [], nodes: [], output: { fields: [] } },
};

describe('completeDefinition', () => {
  it('põe parameters vazio, batch_source nulo e os três settings no padrão do contrato', () => {
    const complete = completeDefinition(NEW_FUNCTION);

    expect(complete.parameters).toEqual([]);
    expect(complete.root.batch_source).toBeNull();
    expect(complete.settings).toEqual({
      error_policy: 'error',
      rounding: { scale: 2, mode: 'half_up' },
      error_limit_percent: '5',
      trace_level: 'standard',
      pre_validation_alert_percent: '1',
    });
  });

  it('não muda o schema_version nem o resto da definição', () => {
    const complete = completeDefinition({ ...NEW_FUNCTION, schema_version: 5 });

    expect(complete.schema_version).toBe(5);
    expect(complete.kind).toBe('function');
    expect(complete.root.inputs).toBe(NEW_FUNCTION.root.inputs);
    expect(complete.root.nodes).toBe(NEW_FUNCTION.root.nodes);
  });

  it('completa cada campo que falta sem tocar nos que vieram', () => {
    const complete = completeDefinition({ ...NEW_FUNCTION, settings: { ...NEW_FUNCTION.settings, trace_level: 'full' } });

    expect(complete.settings).toMatchObject({ error_limit_percent: '5', trace_level: 'full', pre_validation_alert_percent: '1' });
  });

  it('uma definição já completa volta a mesma, com o mesmo conteúdo', () => {
    const complete = completeDefinition(COMPLETE);

    expect(complete).toBe(COMPLETE);
    expect(complete).toEqual(COMPLETE);
  });

  it('completar duas vezes dá o mesmo conteúdo da primeira', () => {
    const once = completeDefinition(NEW_FUNCTION);

    expect(completeDefinition(once)).toBe(once);
  });
});
