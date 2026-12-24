// The `GET /v1/executions/{id}/records` parameters of the blocked records (E13-48).
import { describe, expect, it } from 'vitest';
import { buildRecordsQuery, executionRecordsKey } from './records';

describe('registros bloqueados na API', () => {
  it('o filtro "bloqueado" vai como ?status=blocked', () => {
    expect(buildRecordsQuery({ statuses: ['blocked'] }, null)).toEqual({ status: ['blocked'] });
  });

  it('o grupo dependency_blocked filtra pelo nó e pelo código', () => {
    expect(buildRecordsQuery({ nodeId: 'itens', code: 'dependency_blocked' }, null)).toEqual({ node_id: 'itens', code: 'dependency_blocked' });
  });

  it('a mesma escolha dá a mesma chave de cache', () => {
    expect(executionRecordsKey('e1', { statuses: ['blocked', 'blocked'] })).toEqual(executionRecordsKey('e1', { statuses: ['blocked'] }));
  });
});
