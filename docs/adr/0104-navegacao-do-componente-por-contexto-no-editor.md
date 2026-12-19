# 0104. O editor recebe a navegação para o componente por contexto (`ComponentNavigationProvider`), não por prop

- **Status:** aceita, revisar no checkpoint (complementada por [0108](0108-simulacao-do-componente-por-contexto-so-com-a-navegacao.md))
- **Data:** 2026-12-18
- **Quem decidiu:** orquestração (tarefa F213)
- **Relacionadas:** ADRs 0003, 0006, 0050 (segue a 0050); `packages/react/src/editor/component-instance/node/navigation.tsx`, `editor/index.ts`

## Contexto

O item **Abrir componente** do nó de componente precisa levar a pessoa à versão (`/workflows/:id/versions/:number`) ou ao editor da função (`/workflows/:id/editor`). Quem conhece as rotas é o `module/`, e o editor não pode importá-lo (0003, 0050). O caminho comum até agora era prop ou render prop descendo do `EditorScreen`. O `Editor.tsx` e o `module/` não estavam na posse da F213, e a mesma navegação serve a outras tarefas: propriedades (F214), Componentizar (F215) e aviso de versão (F216).

## Decisão

- O `editor/component-instance/` exporta `ComponentNavigationProvider` e o gancho de leitura, e o `editor/index.ts` reexporta o provider.
- O provider entrega duas funções: `openVersion(workflowId, version)` e `openEditor(workflowId)`.
- O `module/` (F220) envolve o `<Editor>` com o provider e liga as duas às rotas.
- Sem provider, o item **Abrir componente** não aparece (nada quebra, o editor avulso e os testes seguem funcionando).
- Regra para o futuro: navegação do editor para uma rota que só o `module/` conhece, usada em vários pontos fundos da árvore, entra por contexto exportado pelo `editor/index.ts`. Navegação de um ponto só continua por prop ou render prop (0050).

## Alternativas consideradas

- **Prop passada pelo `EditorScreen` até o nó:** atravessa canvas, nós e propriedades só para chegar ao menu, e obriga cada tarefa seguinte a mexer em `Editor.tsx`.
- **Callback no `module/screens.tsx` como em `onOpenState` (0097):** serve para uma tela inteira, mas aqui o ponto de uso está dentro do canvas e se repete em várias peças.
- **O nó chamar o roteador direto:** o editor passaria a conhecer as rotas do módulo e o roteador isolado (0016).

## Consequências

- **Bom:** um ponto de ligação para F214, F215 e F216; `Editor.tsx` não cresce; o editor segue sem conhecer rotas.
- **Ruim:** dependência implícita (esquecer o provider esconde o item em vez de dar erro); dois jeitos de ligar o editor ao módulo (props e contexto).
- **A fazer:** a F220 envolve o `<Editor>` com o provider. No checkpoint, avaliar se outras ligações (callbacks de `module/`) também devem usar contexto.
