# 0121. Os textos do Monaco ficam em pt-BR por um plugin do build

- **Status:** aceita, revisar no checkpoint
- **Data:** 2026-12-26
- **Quem decidiu:** orquestração (tarefa F253, D324)
- **Relacionadas:** ADRs 0002, 0037, 0080; `packages/react/src/formula/monacoMessages.ts`, `packages/react/vite.config.ts`

## Contexto

O campo de fórmula mostra textos do Monaco em inglês ("No suggestions.", "Quick Fix..."). A tabela `pt-br` do Monaco 0.57 vem vazia para eles. A outra via, a tabela global `_VSCODE_NLS_MESSAGES`, também mudaria um Monaco da aplicação hospedeira (ADR 0002).

## Decisão

- O plugin `fc-monaco-pt-br` do Vite reescreve, na cópia do Monaco que vai no nosso pacote, o texto em inglês de cada chamada `localize(<n>, "...")` presente na tabela de `formula/monacoMessages.ts`.
- A tabela cobre só as contribuições que o campo carrega (`monacoContributions.ts`): sugestões, ajuda flutuante, correção rápida e o menu dela.

## Alternativas consideradas

- **Tabela global do Monaco:** muda o Monaco do hospedeiro.
- **Trocar o texto no DOM:** depende da marcação interna e age depois de o texto aparecer.

## Consequências

- **Bom:** nada global; o custo fica no build.
- **Ruim:** uma atualização do Monaco que mude um texto em inglês ou a forma do `localize` deixa o texto em inglês sem quebrar o build. `monacoMessages.test.ts` confere a tabela contra os módulos instalados.
