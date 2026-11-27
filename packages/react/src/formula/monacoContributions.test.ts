import { afterEach, describe, expect, it, vi } from 'vitest';

// Only the font: the contributions themselves are proved with the real Monaco (realMonaco.test.tsx).
vi.mock('monaco-editor/editor/contrib/suggest/browser/suggestController', () => ({}));
vi.mock('monaco-editor/editor/contrib/snippet/browser/snippetController2', () => ({}));
vi.mock('monaco-editor/editor/contrib/codeAction/browser/codeActionContributions', () => ({}));
vi.mock('monaco-editor/editor/contrib/hover/browser/hoverContribution', () => ({}));

const added: { family: string; source: string; display: string | undefined; loaded: boolean }[] = [];

class FakeFontFace {
  loaded = false;
  constructor(
    readonly family: string,
    readonly source: string,
    readonly descriptors?: { display?: string },
  ) {}
  load() {
    this.loaded = true;
    return Promise.resolve(this);
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  added.length = 0;
});

function stubFonts() {
  vi.stubGlobal('FontFace', FakeFontFace);
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: { add: (font: FakeFontFace) => added.push({ family: font.family, source: font.source, display: font.descriptors?.display, loaded: font.loaded }) },
  });
}

describe('fonte dos ícones do Monaco', () => {
  it('registra a codicon na página uma vez só, com o endereço que vem no pedaço do Monaco', async () => {
    stubFonts();
    vi.resetModules();
    const { installCodiconFont } = await import('./monacoContributions');
    installCodiconFont();
    installCodiconFont();
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({ family: 'codicon', display: 'block' });
    expect(added[0]!.source).toMatch(/^url\(".*codicon\.ttf.*"\) format\('truetype'\)$/);
  });

  it('sem a API FontFace, segue sem a fonte e sem erro', async () => {
    vi.stubGlobal('FontFace', undefined);
    vi.resetModules();
    const { installCodiconFont } = await import('./monacoContributions');
    expect(() => installCodiconFont()).not.toThrow();
    expect(added).toHaveLength(0);
  });
});
