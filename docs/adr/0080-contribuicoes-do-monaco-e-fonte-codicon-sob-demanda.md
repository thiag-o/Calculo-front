# 0080. Carregar só as contribuições do Monaco que o campo de fórmula usa, com a fonte codicon no pedaço sob demanda

- **Status:** aceita, revisar no checkpoint
- **Data:** 2026-11-27
- **Quem decidiu:** orquestração (tarefa F154; D54 da frente, opção B para a fonte)
- **Relacionadas:** ADRs 0002, 0037 (que esta complementa), 0040, E4-21, E6-18, E8-21

## Contexto

A ADR 0037 manda importar o Monaco por `monaco-editor/editor/editor.api`, só o núcleo, com "as linguagens e recursos que o editor usar entram um a um". O carregador (`formula/loadMonaco.ts`) importava só o núcleo. No `monaco-editor` 0.57, o núcleo não traz nenhuma contribuição do editor. Os provedores da `language.ts` (autocomplete, correção rápida) ficavam registrados, mas nada os mostrava. A lista de sugestões nunca abria no navegador, nem para um nome simples (achado da F150, D52). Os testes de unidade não pegavam isso, porque usam um Monaco simulado.

As contribuições desenham os ícones com a fonte `codicon`, e o `codicon.css` declara um `@font-face`. No modo biblioteca, o Vite embute todo asset em base64. Com isso, a fonte (cerca de 204 kB) entrava no `styles.css`, que todo hospedeiro carrega logo no início, mesmo quem nunca abre o editor.

## Decisão

- O carregador importa, no mesmo `Promise.all` do núcleo e do worker, o módulo `formula/monacoContributions.ts`. Esse módulo importa só por efeito colateral as 4 contribuições que o campo usa:
  - `editor/contrib/suggest/browser/suggestController`: a lista de sugestões, o Ctrl+Espaço e o comando `editor.action.triggerSuggest`, que reabre a lista nas partes do período (E6-18);
  - `editor/contrib/snippet/browser/snippetController2`: as funções entram como snippet (`SOMA($0)`);
  - `editor/contrib/codeAction/browser/codeActionContributions`: a correção rápida "Trocar por X", pela lâmpada e pelo Ctrl+.;
  - `editor/contrib/hover/browser/hoverContribution`: a mensagem do problema marcado.
- Nunca usamos o `editor/editor.main` (todas as linguagens, os serviços de TypeScript, JSON, CSS e HTML e as cerca de 70 contribuições de um editor de código). Uma contribuição nova entra nessa lista, com o motivo comentado, só quando o campo passa a usar o recurso dela.
- A fonte `codicon` vai no pedaço `monaco`, sob demanda, e não no `styles.css`. O plugin `fc-codicon-font-on-demand` do `vite.config.ts` faz duas coisas:
  - tira o `@font-face` do `codicon.css` do `monaco-editor`;
  - serve o módulo virtual `virtual:fc-codicon-font`, que reexporta `codicon.ttf?url`. Como o arquivo fica dentro do `monaco-editor`, a URL (um data URL) cai no pedaço `monaco`.

  O `installCodiconFont()` do `monacoContributions.ts` registra a fonte uma vez, com `new FontFace('codicon', url, { display: 'block' })`, `document.fonts.add` e `load()`. O `loadMonaco` chama essa função antes de devolver o Monaco. Sem a API FontFace, o editor segue sem os ícones e sem erro.
- Um hospedeiro que também usa o Monaco tem a mesma fonte com o mesmo nome, e não há conflito. O `MonacoEnvironment` dele continua tendo prioridade (ADR 0040).

## Tamanho medido

Medido em 2026-11-27 com `pnpm build`, em `packages/react/dist` (bytes; gzip com `gzip -c`):

| Arquivo | Só `editor.api` (antes) | Contribuições com a fonte no CSS | **Decisão: fonte no pedaço `monaco`** |
|---|---|---|---|
| `index.js` | 1.259.642 (316.951) | 1.259.696 (316.972) | 1.259.725 (316.991) |
| `monaco-*.js` (sob demanda) | 3.286.515 (756.656) | 3.875.432 (890.472) | 4.079.913 (989.348) |
| `monacoContributions-*.js` | não existe | 31 | 463 |
| `assets/editor.worker-*.js` | 303.911 (92.828) | 303.911 | 303.911 |
| `styles.css` (carregado no início) | 250.522 (34.495) | 511.279 (144.605) | 306.876 (42.787) |

Para quem nunca abre o editor de fórmula, o custo é de +56 kB no `styles.css` (+8 kB em gzip): o CSS da lista, do hover, da lâmpada e do menu de ações. Quem abre o editor baixa +793 kB no pedaço `monaco` (+233 kB em gzip), com a fonte já incluída.

Verificações no `dist/`:
- o `styles.css` não tem o `@font-face` da codicon nem seletor global (`:root`, `html`, `body`);
- o pedaço `monaco` tem a fonte.

## Alternativas consideradas

- **`editor/editor.main`:** traz todas as linguagens e serviços que o produto não usa, e o pedaço sob demanda cresceria muito mais. Vai contra a 0037.
- **Fonte no `styles.css` (como o Vite faria sozinho):** a de menor esforço, mas +204 kB (+102 kB em gzip) no CSS que todo hospedeiro carrega no início. Isso contraria a 0037 ("o início do módulo não paga o custo do Monaco").
- **Sem a fonte** (ícones escondidos por CSS e lâmpada desligada): a de menor tamanho, mas muda a aparência da lista (o ícone de função, a seta "ver mais") e tira a lâmpada da correção rápida.

## Consequências

- **Bom:**
  - a lista de sugestões, a correção rápida, o hover e os snippets funcionam no navegador;
  - o início do módulo quase não paga nada (+8 kB em gzip);
  - fica uma lista explícita do que vem do Monaco;
  - o teste com o Monaco de verdade (`realMonaco.test.tsx`) e o e2e (`e2e/epic-8/where-problems.spec.ts`) quebram se a lista parar de abrir.
- **Ruim:**
  - o pedaço `monaco` cresce 24% (31% em gzip, +233 kB);
  - o `vite.config.ts` ganha mais um plugin que depende do caminho interno do `monaco-editor` (`esm/vs/base/browser/ui/codicons/codicon/`); uma atualização do Monaco precisa conferir esse caminho e a lista de contribuições;
  - a fonte entra na página pelo `document.fonts`, como faria um `@font-face`.
- **A fazer:**
  - ao atualizar o `monaco-editor`, conferir que o `styles.css` continua sem o `@font-face` da codicon e que a lista abre (o e2e cobre isso);
  - o Monaco nomeia os itens da lista com o papel `listitem` no Windows e `option` nos outros sistemas, então os testes acham os itens pelo `aria-label`.
