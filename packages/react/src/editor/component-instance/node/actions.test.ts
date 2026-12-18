import { describe, expect, it } from 'vitest';
import { findNode } from '../../groups';
import { setComponentCollapsed } from './actions';
import { INSTANCE_ID, componentDraft } from './node.test-support';

describe('setComponentCollapsed', () => {
  it('grava o collapsed da instância e deixa os outros nós como estavam', () => {
    const { definition } = componentDraft();
    const bonus = findNode(definition, 'calc_bonus');
    const next = setComponentCollapsed(definition, INSTANCE_ID, false);
    expect(findNode(next, INSTANCE_ID)).toMatchObject({ type: 'component', collapsed: false });
    expect(findNode(next, 'calc_bonus')).toBe(bonus);
    expect(findNode(definition, INSTANCE_ID)).toMatchObject({ collapsed: true });
  });

  it('devolve a mesma definição quando nada muda, e ignora o que não é componente', () => {
    const { definition } = componentDraft();
    expect(setComponentCollapsed(definition, INSTANCE_ID, true)).toBe(definition);
    expect(setComponentCollapsed(definition, 'calc_bonus', false)).toBe(definition);
    expect(setComponentCollapsed(definition, 'nao_existe', false)).toBe(definition);
  });
});
