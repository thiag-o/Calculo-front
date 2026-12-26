// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MONACO_MESSAGES, translateMonacoMessages } from './monacoMessages';

describe('textos do Monaco em pt-BR', () => {
  it('troca só o texto da chamada, sem mexer na chave', () => {
    expect(translateMonacoMessages('a = localize(1556, "No suggestions.");')).toBe('a = localize(1556, "Nenhuma sugestão.");');
    expect(translateMonacoMessages("a = localize(917, 'More Actions...');")).toBe('a = localize(917, "Mais ações…");');
    expect(translateMonacoMessages('a = localize(1, "Trigger Suggest");')).toBeNull();
  });

  // A new version of monaco-editor that rewords a text would bring it back in English without this.
  it('cada texto da tabela existe nos módulos que o campo de fórmula usa', () => {
    const code = [
      'editor/contrib/suggest/browser/suggestController.js',
      'editor/contrib/suggest/browser/suggestWidget.js',
      'editor/contrib/hover/browser/hoverCopyButton.js',
      'editor/contrib/suggest/browser/suggestWidgetDetails.js',
      'editor/contrib/suggest/browser/suggestWidgetRenderer.js',
      'editor/contrib/hover/browser/markerHoverParticipant.js',
      'editor/contrib/codeAction/browser/codeActionMenu.js',
      'editor/contrib/codeAction/browser/codeActionCommands.js',
      'editor/contrib/codeAction/browser/codeActionController.js',
      'editor/contrib/codeAction/browser/lightBulbWidget.js',
      'platform/actionWidget/browser/actionList.js',
      'platform/actionWidget/browser/actionWidget.js',
      'platform/hover/browser/hoverWidget.js',
      'base/browser/ui/hover/hoverWidget.js',
    ];
    const found = new Set<string>();
    for (const file of code) {
      const source = readMonaco(file);
      for (const english of Object.keys(MONACO_MESSAGES)) {
        if (source.includes(`"${english}"`) || source.includes(`'${english}'`)) found.add(english);
      }
    }
    expect(Object.keys(MONACO_MESSAGES).filter((english) => !found.has(english))).toEqual([]);
  });
});

function readMonaco(file: string): string {
  return readFileSync(new URL(file, new URL('.', import.meta.resolve('monaco-editor'))), 'utf8');
}
