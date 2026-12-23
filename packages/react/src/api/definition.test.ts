import { describe, expect, it } from 'vitest';
import type { AnsweredDefinition } from './definition';
import { DEFINITION_SCHEMA_VERSION, completeDefinition, toWrittenDefinition } from './definition';

/** What the real backend answers for a new function: no `parameters`, no `batch_source` and only two settings. */
const NEW_FUNCTION: AnsweredDefinition = {
  schema_version: 7,
  kind: 'function',
  settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' } },
  root: { inputs: [], nodes: [], output: { fields: [] } },
};

const COMPLETE: AnsweredDefinition = {
  schema_version: 8,
  kind: 'batch',
  settings: { error_policy: 'error', rounding: { scale: 2, mode: 'half_up' }, error_limit_percent: '8', trace_level: 'full', pre_validation_alert_percent: '3' },
  parameters: [],
  dependencies: [],
  root: { batch_source: null, inputs: [], nodes: [], output: { fields: [] } },
};

const CAMPAIGN = { alias: 'campanha', workflow_id: '0c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f', version: 1, parameters: [] };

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

describe('dependencies na definição (esquema 8, D343)', () => {
  it('põe dependencies vazio quando a definição lida não o traz, no mesmo lugar dos parâmetros', () => {
    const complete = completeDefinition(NEW_FUNCTION);

    expect(complete.dependencies).toEqual([]);
    expect(complete.parameters).toEqual([]);
  });

  it('uma definição da versão 7 sem dependencies continua na 7 depois de lida', () => {
    const version7: AnsweredDefinition = { ...COMPLETE };
    delete version7.dependencies;
    const complete = completeDefinition({ ...version7, schema_version: 7 });

    expect(complete.schema_version).toBe(7);
    expect(complete.dependencies).toEqual([]);
  });

  it('o que já veio fica o mesmo objeto, com as dependências declaradas', () => {
    const declared = [CAMPAIGN];
    const definition: AnsweredDefinition = { ...COMPLETE, dependencies: declared };

    expect(completeDefinition(definition)).toBe(definition);
    expect(completeDefinition(definition).dependencies).toBe(declared);
  });

  it('o dependency ausente na fonte do lote não é preenchido', () => {
    const source = { dataset_id: 'd', key: [], filters: [], order_by: [], outputs: [] } as unknown as NonNullable<AnsweredDefinition['root']['batch_source']>;
    const complete = completeDefinition({ ...NEW_FUNCTION, root: { ...NEW_FUNCTION.root, batch_source: source } });

    expect(complete.root.batch_source).toBe(source);
    expect(complete.root.batch_source).not.toHaveProperty('dependency');
  });

  it('o dependency ausente nos blocos Fonte não é preenchido, nos três modos e dentro de um grupo', () => {
    const source = (mode: 'linear' | 'multiple' | 'filter') => ({ id: mode, type: 'source', mode, dataset_id: 'd' });
    const nodes = [source('linear'), source('multiple'), { id: 'grp', type: 'group', nodes: [source('filter')] }] as unknown as AnsweredDefinition['root']['nodes'];
    const written = toWrittenDefinition({ ...NEW_FUNCTION, root: { ...NEW_FUNCTION.root, nodes } });

    expect(written.root.nodes).toBe(nodes);
    const [linear, multiple, group] = written.root.nodes;
    const inside = group?.type === 'group' ? group.nodes[0] : undefined;
    for (const block of [linear, multiple, inside]) expect(block).not.toHaveProperty('dependency');
  });

  it('o editor grava a versão 8, com dependencies vazio, e o resto igual', () => {
    const version7: AnsweredDefinition = { ...COMPLETE };
    delete version7.dependencies;
    const written = toWrittenDefinition({ ...version7, schema_version: 7 });

    expect(DEFINITION_SCHEMA_VERSION).toBe(8);
    expect(written.schema_version).toBe(8);
    expect(written.dependencies).toEqual([]);
    expect(written.root).toBe(COMPLETE.root);
    expect(written.settings).toBe(COMPLETE.settings);
  });

  it('uma definição da 8 com uma dependência, lida e gravada, fica igual', () => {
    const definition: AnsweredDefinition = { ...COMPLETE, dependencies: [CAMPAIGN] };

    expect(toWrittenDefinition(definition)).toEqual(definition);
  });
});
