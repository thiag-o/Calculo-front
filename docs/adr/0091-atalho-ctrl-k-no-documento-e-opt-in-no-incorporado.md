# 0091. Escutar o Ctrl K / ⌘K no documento do módulo, com opt-in no incorporado

- **Status:** aceita, revisar no checkpoint
- **Data:** 2026-12-10
- **Quem decidiu:** orquestração (tarefa F197)
- **Relacionadas:** design.md E11-25, ADRs 0002, 0006, 0011, 0079

## Contexto

A busca do módulo (telas, workflows, estados e datasets) abre com Ctrl K (⌘K no Mac). No casca o módulo é a página inteira. No incorporado ele é só uma região da página do hospedeiro, que pode ter o próprio Ctrl K. Um atalho global do módulo roubaria o do hospedeiro sem aviso, e hospedeiros em iframe ou janela separada têm outro `document`.

## Decisão

- O atalho é escutado no `ownerDocument` do elemento do módulo (não em `window` nem em `document` global), e um evento com `defaultPrevented` é ignorado.
- No casca, o atalho vale sempre.
- No incorporado, só vale com a prop `commandPalette` do `EmbeddedLayout`. Sem a prop, não há atalho, botão de busca nem diálogo. A F198 liga essa prop ao `<FluxoCalculo>` e a exporta.
- Regra para as próximas tarefas: atalho de teclado global no módulo incorporado é sempre opt-in do hospedeiro, nunca ligado por padrão.

## Alternativas consideradas

- **Sempre ligado nos dois modos:** conflita com o atalho do hospedeiro, e o hospedeiro não teria como evitar.
- **Escutar só dentro da região do módulo:** o atalho não funcionaria com o foco fora dela, que é o caso comum numa página incorporada.
- **Escutar em `window`:** não acompanha o documento certo quando o módulo está em outra janela ou iframe.

## Consequências

- **Bom:** o hospedeiro não perde atalho que já usa, e o casca tem a busca pronta.
- **Ruim:** quem incorpora precisa saber da prop para ter a busca. Quando ela está ligada, o atalho vale na página inteira do hospedeiro.
- **A fazer:** F198 liga `commandPalette` no `<FluxoCalculo>` e documenta a prop.
