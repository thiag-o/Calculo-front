// The Monaco editor contributions the formula field uses (ADR 0080, complements ADR 0037). `editor/editor.api` is only the editor
// core: without these modules the providers of language.ts are registered but nothing in the editor ever shows them.
// Only the ones the field uses, never `editor/editor.main` (every language, the TypeScript, JSON, CSS and HTML services and the
// ~70 contributions of a code editor). Reached only through the `import()` of loadMonaco.ts, so they stay in the `monaco` chunk.

// Autocomplete: the suggest widget, Ctrl+Space and the `editor.action.triggerSuggest` command (the parts of a period, E6-18).
import 'monaco-editor/editor/contrib/suggest/browser/suggestController';
// The functions are inserted as snippets (`SOMA($0)`, InsertAsSnippet): the cursor lands between the parentheses.
import 'monaco-editor/editor/contrib/snippet/browser/snippetController2';
// Quick fix: "Trocar por X" (the code action provider) from the light bulb and Ctrl+. on a marked problem.
import 'monaco-editor/editor/contrib/codeAction/browser/codeActionContributions';
// Hover: the message of a marked problem (problemMarkers), with its quick fix.
import 'monaco-editor/editor/contrib/hover/browser/hoverContribution';
// The codicon font of the widgets (the function icon, the "more" arrow, the light bulb): the build takes its `@font-face` out of
// styles.css and gives its URL here, inside the `monaco` chunk (ADR 0080, vite.config.ts).
import codiconFontUrl from 'virtual:fc-codicon-font';

let codiconInstalled = false;

/**
 * Registers the codicon font on the page, once. A page without the FontFace API (old browser, jsdom) keeps going: the widgets
 * work, only their icons are missing. A host that uses Monaco too has the same font under the same name: no conflict.
 */
export function installCodiconFont(): void {
  if (codiconInstalled || typeof FontFace !== 'function' || typeof document === 'undefined' || !document.fonts) return;
  codiconInstalled = true;
  const font = new FontFace('codicon', `url(${JSON.stringify(codiconFontUrl)}) format('truetype')`, { display: 'block' });
  document.fonts.add(font);
  // Loaded now, so the icons are there when the first list opens; a failure only leaves the icons out.
  font.load().catch(() => {});
}
