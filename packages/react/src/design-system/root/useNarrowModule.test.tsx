import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FluxoRoot, useNarrowModule } from '.';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function Probe({ below }: { below: number }) {
  const box = useRef<HTMLDivElement>(null);
  const narrow = useNarrowModule(box, below);
  return <div ref={box}>{narrow ? 'estreito' : 'largo'}</div>;
}

/** The module root is `width` px wide; returns the function that resizes it and tells the observers. */
function moduleWidth(width: number) {
  const callbacks: ResizeObserverCallback[] = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: ResizeObserverCallback) {
        callbacks.push(callback);
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return { width: this.classList.contains('fc-root') ? width : 0 } as DOMRect;
  });
  return (next: number) =>
    act(() => {
      for (const callback of callbacks) callback([{ contentRect: { width: next } } as ResizeObserverEntry], {} as ResizeObserver);
    });
}

describe('useNarrowModule', () => {
  it('mede a raiz do módulo e marca estreito abaixo do corte recebido', () => {
    moduleWidth(1000);
    render(
      <FluxoRoot>
        <Probe below={1180} />
      </FluxoRoot>,
    );
    expect(screen.getByText('estreito')).toBeInTheDocument();
  });

  it('cada tela passa o seu corte: 1000 px é largo para o corte de 900 e estreito para o de 1180', () => {
    moduleWidth(1000);
    render(
      <FluxoRoot>
        <Probe below={900} />
        <Probe below={1180} />
      </FluxoRoot>,
    );
    expect(screen.getAllByText('largo')).toHaveLength(1);
    expect(screen.getAllByText('estreito')).toHaveLength(1);
  });

  it('o corte é exclusivo: com a largura igual ao corte, o módulo é largo', () => {
    moduleWidth(1180);
    render(
      <FluxoRoot>
        <Probe below={1180} />
      </FluxoRoot>,
    );
    expect(screen.getByText('largo')).toBeInTheDocument();
  });

  it('largura 0 (sem layout ainda) conta como largo', () => {
    moduleWidth(0);
    render(
      <FluxoRoot>
        <Probe below={1180} />
      </FluxoRoot>,
    );
    expect(screen.getByText('largo')).toBeInTheDocument();
  });

  it('acompanha o redimensionamento do módulo, nos dois sentidos', () => {
    const resize = moduleWidth(1440);
    render(
      <FluxoRoot>
        <Probe below={1180} />
      </FluxoRoot>,
    );
    expect(screen.getByText('largo')).toBeInTheDocument();
    resize(900);
    expect(screen.getByText('estreito')).toBeInTheDocument();
    resize(1300);
    expect(screen.getByText('largo')).toBeInTheDocument();
  });
});
