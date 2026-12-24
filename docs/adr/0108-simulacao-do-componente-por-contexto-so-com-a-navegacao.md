# 0108. A faixa de versão nova monta o diálogo Simular, e o módulo entrega só a navegação ao painel, por contexto (`ComponentSimulationProvider`)

- **Status:** aceita, revisar no checkpoint (complementada por [0115](0115-falta-de-resultado-em-dependencies-missing-result.md): a nota de falta de resultado também usa o contexto; e por [0118](0118-provedor-da-simulacao-envolve-a-tela-de-workflows.md): o provider envolve toda a tela de Workflows)
- **Data:** 2026-12-18
- **Quem decidiu:** orquestração (tarefa F216)
- **Relacionadas:** ADRs 0003, 0050, 0062, 0104 (complementa 0104); plano E12-28; `editor/component-instance/version-notice/simulation.tsx`, `editor/index.ts`, `executions/simulation/`

## Contexto

A faixa "Versão nova do componente" (nas propriedades da instância) tem o botão **Simular com a v2**. Ele abre o diálogo Simular do rascunho, com a troca de versão só naquela simulação, e depois leva a pessoa ao painel da execução. Quem conhece a rota do painel é o `module/`, e o editor não pode importá-lo (0003, 0050).

A 0104 manda por contexto a navegação "usada em vários pontos fundos da árvore", e deixa por prop ou render prop a de um ponto só. Aqui o ponto é um só (a faixa), mas fundo: `Editor.tsx` e `WorkflowCanvas.tsx` não eram da tarefa, e uma prop teria de atravessar o editor, o painel e as propriedades. O diálogo em si já é de `executions` (`SimulationDialog`, importado pelo editor como na barra, 0062).

## Decisão

- **O `editor/component-instance/version-notice/` exporta `ComponentSimulationProvider` e `useComponentSimulation`**, e o `editor/index.ts` reexporta o provider e os tipos, como a 0104 fez com a navegação.
- **O provider entrega `openExecution(executionId)` e `canOpenExecution`.** O diálogo Simular é montado pela própria faixa, com o alvo `{ kind: 'draft', componentSwaps }`. O módulo não monta nada.
- **O `module/` (F220)** envolve o `<Editor>` com o provider, junto do `ComponentNavigationProvider`, e liga `openExecution` à mesma navegação do `onOpenExecution` do `EditorScreen`.
- **Sem provider** (editor avulso), o botão **Simular com a v2** não aparece, e **Atualizar para a v2** continua. Sem `simulations.run`, também não aparece.
- **Complemento (F232, D277): sem `executions.view`, o botão aparece.** O botão segue `simulations.run`, como o **Simular** da barra do editor. O `module/` entrega o provider sempre que o editor tem a rota das execuções, com `canOpenExecution: false` quando a pessoa não tem `executions.view`. Nesse caso a simulação é criada, o painel não abre e a faixa mostra o mesmo aviso da barra: "Simulação criada. Você não tem permissão para acompanhar as execuções." Antes, o módulo não entregava o provider sem `executions.view` e o botão sumia, de modo que a mesma pessoa simulava pela barra e não pela faixa.
- **Regra que complementa a 0104:** navegação do editor a uma rota do `module/`, quando o ponto de uso é fundo e as peças do caminho não são da tarefa, também entra por contexto, mesmo sendo um ponto só. O contexto traz só a navegação, e a interface (diálogo, botão) fica no editor.
- **Troca de versão só na simulação:** o tipo `ComponentSwap` sai por `executions/index.ts`, e o corpo leva `component_versions`. Só vale para o rascunho (`kind: 'draft'`).

## Alternativas consideradas

- **Reaproveitar o `ComponentNavigationProvider` com um terceiro método:** misturaria navegação à definição do componente com navegação ao painel da execução, e quem só quer um dos dois teria de dar os dois.
- **O módulo montar o diálogo e passar um render prop:** o `module/` passaria a conhecer o alvo, a troca e o estado do rascunho, que são do editor.
- **Prop desde o `EditorScreen`:** atravessa `Editor.tsx`, canvas e propriedades, fora da posse da tarefa, e só move o problema (mesmo motivo da 0104).
- **O editor chamar o roteador:** quebra a 0003 e o isolamento do roteador (0016).

## Consequências

- **Bom:** a mesma forma da 0104; `Editor.tsx` não muda; o editor segue sem conhecer rotas.
- **Ruim:** dependência implícita (sem o provider o botão some, sem erro); segundo contexto de ligação, ao lado do de navegação.
- **A fazer:** a F220 liga o provider no `module/`. No checkpoint, avaliar juntar os dois contextos num só "ligação do editor com o módulo", junto da pergunta já aberta na 0104.
