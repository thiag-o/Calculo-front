import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FluxoRoot } from '../../design-system';
import { ComponentizedToast, TOAST_MS } from './ComponentizedToast';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const info = { nodeId: 'grp_pontuacao', workflowId: 'f', name: 'Pontuação', testCasesRenamed: 2, example: 'grp_pontuacao.fator' };

describe('ComponentizedToast', () => {
  it('diz quantos testes mudaram de nomes, dentro da raiz do módulo, e sai sozinho depois de alguns segundos', () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();
    const { container } = render(
      <FluxoRoot>
        <ComponentizedToast info={info} onDismiss={onDismiss} />
      </FluxoRoot>,
    );
    const toast = screen.getByText('2 testes passaram a usar nomes como grp_pontuacao.fator.');
    expect(toast).toBeInTheDocument();
    expect(container.querySelector('[data-fc-portals]')).toContainElement(toast);
    act(() => void vi.advanceTimersByTime(TOAST_MS - 1));
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(1));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('sem um nome de exemplo, diz só que os nomes são qualificados', () => {
    render(
      <FluxoRoot>
        <ComponentizedToast info={{ ...info, testCasesRenamed: 1, example: null }} onDismiss={() => {}} />
      </FluxoRoot>,
    );
    expect(screen.getByText('1 teste passou a usar nomes qualificados pelo componente.')).toBeInTheDocument();
  });
});
