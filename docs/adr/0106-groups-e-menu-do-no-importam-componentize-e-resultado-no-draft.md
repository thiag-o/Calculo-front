# 0106. `groups` e o menu do nó importam `component-instance/componentize`, e o resultado da componentização fica no `DraftEditorProvider`

- **Status:** aceita, revisar no checkpoint
- **Data:** 2026-12-18
- **Quem decidiu:** orquestração (tarefa F215)
- **Relacionadas:** ADRs 0003, 0042, 0053, 0104, 0105 (complementa 0105 e 0042); plano E12-32 e E12-33; `editor/component-instance/componentize/`, `editor/groups/GroupProperties.tsx`, `editor/canvas/NodeMenu.tsx`, `editor/draft/DraftEditor.tsx`

## Contexto

Na F215 o botão **Componentizar** aparece nas propriedades do grupo e no menu do nó. O diálogo e a ação moram em `editor/component-instance/componentize/`. Três pontos não tinham ADR:

- A 0105 deixa o canvas importar `component-instance` só pelo `index.ts`. Mas `node/` (dentro de `component-instance`) já importa `groups`. Se `groups` importasse o `index.ts` de `component-instance`, haveria ciclo.
- Ao componentizar, o grupo vira instância de componente e some. O diálogo, que mora no grupo e no menu do nó, desmonta junto. O resultado (toast, rascunho recarregado) precisa de um ponto que sobreviva.
- `groups/actions.ts` e `groups/messages.ts` são o lugar natural das ações do grupo, mas pôr a ação ali faria `groups` depender do interior de `component-instance`.

## Decisão

- **`groups` (`GroupProperties.tsx`) e `canvas/NodeMenu.tsx` importam `editor/component-instance/componentize` direto**, pela sub-pasta e não pelo `index.ts` da sub-vertical. É o único ponto em que algo de fora entra no interior de `component-instance`.
- **`componentize/` não importa `groups` nem o `index.ts` de `component-instance`.** Importa só `definition`, `draft`, `problems`, `catalog`, `api`, `workflows` (pelo `index.ts`, 0105) e `session`. O sentido é um só: `groups` e `canvas` → `componentize`.
- **`groups/actions.ts` e `groups/messages.ts` não mudam.** Ação e textos da componentização ficam em `componentize/`.
- **O resultado fica no `DraftEditorProvider`.** O `useDraftEditor()` ganha `adoptComponentization(info)` (recarrega o rascunho na revisão nova, mantendo a seleção no nó de mesmo id), `componentized` e `dismissComponentized`. O `ComponentizedToast` (portal da raiz do módulo, 8 s ou **Fechar**) é montado ali.
- Qualquer outra tela que precise do mesmo caminho importa `componentize/` por esta mesma regra, sem criar novo sentido.

## Alternativas consideradas

- **Importar o `index.ts` de `component-instance` a partir de `groups`:** cria ciclo com `node/`, que importa `groups`.
- **Pôr a ação em `groups/actions.ts`:** `groups` passaria a importar o interior de `component-instance` de qualquer jeito, e os textos ficariam longe do diálogo.
- **Receber o botão por render prop (como na 0059):** funcionaria, mas exigiria mexer no `WorkflowCanvas.tsx` e no painel, fora da posse da tarefa, e só moveria o import.
- **Guardar o resultado no próprio diálogo:** o diálogo desmonta quando o grupo some, e o toast se perderia.
- **Guardar o resultado numa memória à parte (como a 0045):** o resultado não precisa durar além da tela, e o provider do rascunho já é dono da revisão recarregada.

## Consequências

- **Bom:** sem ciclo; a regra cabe no eslint de fronteiras; o toast sobrevive ao grupo que sumiu.
- **Ruim:** `groups` e `canvas` enxergam o interior de `componentize/`, uma exceção ao "só pelo `index.ts`" da 0105; o contrato de `useDraftEditor()` cresce com assunto de componente (a 0042 e a 0053 já o ampliaram assim).
- **A fazer:** conferir no checkpoint se as fronteiras do eslint dizem isso de forma explícita; a F214 pode reexportar `componentize/` pelo `component-instance/index.ts`, o que tornaria a exceção desnecessária para o canvas.
