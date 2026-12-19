import { act, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FULL_TOOLBAR_FROM, chooseToolbarPlacement, isToolbarCompact, useCanvasWidth } from './useCanvasWidth';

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

describe('chooseToolbarPlacement', () => {
  it('a barra com nomes (740px) a partir de 840px de canvas: no centro quando cabe sem encostar na marca, senão à esquerda', () => {
    expect(FULL_TOOLBAR_FROM).toBe(840);
    expect(chooseToolbarPlacement({ canvasWidth: 1400, toolbarWidth: 740, markLeft: 1333 })).toBe('center');
    expect(chooseToolbarPlacement({ canvasWidth: 840, toolbarWidth: 740, markLeft: 771 })).toBe('start');
  });

  it('sobe acima da marca quando nem ao lado dela a barra cabe, e fica no centro sem medida da marca', () => {
    expect(chooseToolbarPlacement({ canvasWidth: 280, toolbarWidth: 237, markLeft: 211 })).toBe('lifted');
    expect(chooseToolbarPlacement({ canvasWidth: 180, toolbarWidth: 237, markLeft: 113 })).toBe('lifted');
    expect(chooseToolbarPlacement({ canvasWidth: 280, toolbarWidth: 237, markLeft: null })).toBe('center');
    expect(chooseToolbarPlacement({ canvasWidth: 0, toolbarWidth: 0, markLeft: null })).toBe('center');
  });
});
