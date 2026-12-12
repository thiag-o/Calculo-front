import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FluxoRoot } from '../../../design-system';
import { BlockRunValues } from './RunValues';
import type { NodeRunView } from './views';

afterEach(cleanup);

describe('o texto só para leitor de tela de um bloco Estado', () => {
  it('termina a frase do estado com um separador, para não colar na palavra que vem depois', () => {
    const run: NodeRunView = {
      kind: 'state',
      status: 'ok',
      values: [{ name: 'saldo', text: '976,66' }],
      stateChange: '1.000,00 → 976,66',
      stateLabel: 'Estado de 1.000,00 para 976,66',
      error: null,
    };
    const { container } = render(
      <FluxoRoot theme="light">
        <BlockRunValues name="Saldo" run={run} />
      </FluxoRoot>,
    );

    const hidden = [...container.querySelectorAll('.fc-run-state .fc-visually-hidden')].map((part) => part.textContent).join('');
    expect(hidden).toBe('Estado de 1.000,00 para 976,66. ');
  });
});
