// The Monaco texts a person sees in the formula field, in pt-BR (D324). Monaco's own `pt-br` table leaves them empty, and its
// global table (`_VSCODE_NLS_MESSAGES`) would also change a Monaco of the host app (ADR 0002). So the build writes them into
// our copy: each `localize(<n>, "English")` of monaco-editor keeps its key, with the pt-BR text as the fallback it shows.
// Only the texts of the contributions of the field (monacoContributions.ts): suggest widget, hover, quick fix and its menu.
export const MONACO_MESSAGES: Readonly<Record<string, string>> = {
  // Suggest widget.
  'Loading...': 'Carregando…',
  'No suggestions.': 'Nenhuma sugestão.',
  Suggest: 'Sugestões',
  'Show More': 'Mostrar mais',
  'Show Less': 'Mostrar menos',
  'Read More': 'Ler mais',
  Close: 'Fechar',
  '{0}, docs: {1}': '{0}, documentação: {1}',
  // Hover of a marked problem.
  Copy: 'Copiar',
  'Copied to clipboard': 'Copiado',
  'View Problem': 'Ver problema',
  'Quick Fix...': 'Correção rápida…',
  'No quick fixes available': 'Nenhuma correção rápida disponível',
  'Checking for quick fixes...': 'Procurando correções rápidas…',
  // Light bulb and the menu of the quick fixes.
  'Quick Fix': 'Correção rápida',
  'More Actions...': 'Mais ações…',
  'Show Code Actions': 'Mostrar ações',
  'Show Code Actions ({0})': 'Mostrar ações ({0})',
  'Show Code Actions. Preferred Quick Fix Available ({0})': 'Mostrar ações. Há uma correção rápida ({0})',
  'Run: {0}': 'Executar: {0}',
  'No code actions available': 'Nenhuma ação disponível',
  'Action Widget': 'Ações',
  '{0} to Apply': '{0} para aplicar',
  '{0} to Apply, {1} to Preview': '{0} para aplicar, {1} para visualizar',
  '{0}, Disabled Reason: {1}': '{0}, indisponível: {1}',
};

const LOCALIZE = /(\blocalize\(\d+, )(["'])((?:\\.|(?!\2)[^\\\n])*)\2/g;

/** The code of a monaco-editor module with the texts above in pt-BR; `null` when it has none of them. */
export function translateMonacoMessages(code: string): string | null {
  let changed = false;
  const translated = code.replace(LOCALIZE, (match, call: string, _quote: string, english: string) => {
    if (!Object.hasOwn(MONACO_MESSAGES, english)) return match;
    changed = true;
    return `${call}${JSON.stringify(MONACO_MESSAGES[english])}`;
  });
  return changed ? translated : null;
}
