import { act, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FULL_TOOLBAR_FROM, isToolbarCompact, useCanvasWidth } from './useCanvasWidth';

let observers: ResizeObserverCallback[] = [];

function resize(width: number) {
  act(() => {
    for (const callback of observers) callback([{ contentRect: { width } } as ResizeObserverEntry], {} as ResizeObserver);
  });
}

function Frame() {
  const ref = useRef<HTMLDivElement>(null);
  const width = useCanvasWidth(ref);
  return (
    <div ref={ref}>
      <output>{isToolbarCompact(width) ? 'compacta' : 'completa'}</output>
    </div>
  );
}

describe('useCanvasWidth', () => {
  beforeEach(() => {
    observers = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: ResizeObserverCallback) {
          observers.push(callback);
        }
        observe() {}
        disconnect() {}
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('mede o canvas, e não a janela: a barra fica completa sem medida e compacta abaixo da largura da barra com nomes', () => {
    render(<Frame />);
    expect(screen.getByRole('status').textContent).toBe('completa');
    resize(FULL_TOOLBAR_FROM - 1);
    expect(screen.getByRole('status').textContent).toBe('compacta');
    resize(FULL_TOOLBAR_FROM);
    expect(screen.getByRole('status').textContent).toBe('completa');
  });
});
