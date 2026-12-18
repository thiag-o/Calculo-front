import { describe, expect, it } from 'vitest';
import { componentInterfaceKey, componentsKey, workflowUsagesKey } from './queries';

describe('chaves de cache das funções', () => {
  it('seguem o contrato: components com o filtro, e interface e usages sob o workflow', () => {
    expect(componentsKey({ name: ' pont ' })).toEqual(['components', { name: 'pont' }]);
    expect(componentsKey({ name: '  ' })).toEqual(['components', {}]);
    expect(componentInterfaceKey('w1', 2)).toEqual(['workflows', 'w1', 'versions', 2, 'interface']);
    expect(workflowUsagesKey('w1')).toEqual(['workflows', 'w1', 'usages']);
  });
});
