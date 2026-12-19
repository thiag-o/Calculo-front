# 0109. `useDraftEditor()` expõe `components`, o uso de componentes derivado da análise (complementa a 0053 e a 0042)

- **Status:** aceita, revisar no checkpoint
- **Data:** 2026-12-18
- **Quem decidiu:** orquestração (tarefa F216)
- **Relacionadas:** ADRs 0042, 0044, 0053, 0105 (complementa 0053); plano E12-28; `editor/draft/` (`DraftEditor.tsx`, `queries.ts`, `index.ts`), `editor/component-instance/version-notice/newerVersion.ts`

## Contexto

O aviso de versão nova (faixa, badge do nó e ponto das Camadas) depende do fato "há versão mais nova que a fixada". A análise do rascunho traz isso em `components` (`ComponentUsage[]`, com `node_id`, `version` e `latest_version`). O `DraftEditorProvider` descartava o campo, como fazia antes com `groups` (0053), `dependencies` e `order` (D17).

A primeira versão da F216 derivou o aviso da lista de versões do componente (`['components', id, 'versions']`). Isso obrigava o canvas e as Camadas a fazerem um pedido por instância, e o aviso dependia de outra fonte que não a análise. A decisão D87/D264 foi ler da análise.

## Decisão

- O `DraftEditorProvider` guarda `components` da análise, do salvamento, da carga e do Recarregar (inclusive depois da componentização).
- O `useDraftEditor()` expõe `components: ComponentUsage[]`, e `editor/draft/index.ts` exporta o tipo `ComponentUsage`.
- O aviso de versão nova é `latest_version` da análise maior que a versão atual da instância **na definição** (não a `version` da análise). Assim o aviso some na hora do **Atualizar** e volta no desfazer, sem esperar nova análise.
- Badge e ponto só leem `components`, e não fazem pedido. A lista de versões é lida só pela faixa, para data, autor e mensagem, e a faixa não depende dela para aparecer nem para os botões.
- Vale o resto da 0042 e da 0053: sem análise ainda, `components` fica vazio e nenhum aviso aparece.
- Regra para o futuro: dado de componente que a tela precisa e a análise já traz entra aqui, e não por consulta paralela.

## Alternativas consideradas

- **Derivar da lista de versões (a primeira versão da F216):** um pedido por instância no canvas e nas Camadas, e uma segunda fonte para o mesmo fato.
- **Consulta própria da análise em `component-instance`:** contraria a 0042 (um acesso só ao rascunho) e duplicaria cache.
- **Usar a `version` da análise como a atual:** fica atrasada em relação à edição até a próxima análise.

## Consequências

- **Bom:** um fato, uma fonte; sem pedidos extras no canvas; o aviso acompanha edição e desfazer.
- **Ruim:** mais um campo no contexto que todas as sub-verticais enxergam; o aviso some só se a análise for a fonte (sem análise, sem aviso).
- **A fazer:** novos campos do contrato seguem entrando aqui por ADR complementar, como a 0053.
