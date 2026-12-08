import { describe, expect, it, vi } from 'vitest';
import { applyTheme } from '.';
import type { Monaco } from './loadMonaco';

function fakeMonaco() {
  const defineTheme = vi.fn();
  const setTheme = vi.fn();
  return { monaco: { editor: { defineTheme, setTheme } } as unknown as Monaco, defineTheme, setTheme };
}

describe('tema do Monaco das fórmulas', () => {
  it('define e aplica o tema uma vez, e de novo só quando a página passou para outro', () => {
    const { monaco, defineTheme, setTheme } = fakeMonaco();
    const host = document.createElement('div');
    document.body.append(host);

    const name = applyTheme(monaco, host);
    applyTheme(monaco, host);
    applyTheme(monaco, host);

    expect(defineTheme).toHaveBeenCalledTimes(1);
    expect(setTheme).toHaveBeenCalledTimes(1);
    expect(setTheme).toHaveBeenCalledWith(name);
    host.remove();
  });

  it('o campo da fórmula e a linha de teste dividem o mesmo registro: o segundo não define de novo', () => {
    const { monaco, defineTheme } = fakeMonaco();
    const first = document.createElement('div');
    const second = document.createElement('div');
    document.body.append(first, second);

    applyTheme(monaco, first);
    applyTheme(monaco, second);

    expect(defineTheme).toHaveBeenCalledTimes(1);
    first.remove();
    second.remove();
  });
});
