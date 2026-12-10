# 0092. "Precisa de você" do Início com duas fontes, escolhidas pela permissão

- **Status:** aceita, revisar no checkpoint
- **Data:** 2026-12-10
- **Quem decidiu:** orquestração (tarefa F197)
- **Relacionadas:** design.md E11-25, E10-33, plano D65, ADRs 0003, 0067, 0070, 0076, 0089

## Contexto

O "Precisa de você" do Início mostra o que espera uma ação da pessoa. O contrato exige `executions.view` para `GET /v1/notifications` (e para `needs_action=true`). Um papel personalizado pode ter `workflows.view` e `versions.approve` sem `executions.view`. Essa pessoa nunca receberia o alerta `version_submitted` e perderia as revisões, que é o caso que o plano D65 proíbe.

## Decisão

- Com `executions.view`: a lista vem dos alertas `needs_action` (`useNeedsActionNotifications`, relida a cada 30 s e parando no erro, ADR 0067). A versão em revisão chega como alerta `version_submitted`, e a lista de versões não é pedida (sem item repetido).
- Sem `executions.view`, com `versions.approve`: a lista vem de `GET /v1/versions?status=in_review` (a consulta do E10-33), com o item "Em revisão" e a ação **Revisar versão**. Com `versions.publish`, a mesma consulta pede também `approved` (uma chamada só).
- O bloco aparece para todos, com o vazio quando não há nada. Cada fonte tem estado de carregando e de erro próprios, com **Tentar de novo**.
- A vertical `home` passa a importar `notifications/index.ts` (tipos, rótulos, destino e consultas dos alertas) e continua importando `workflows/index.ts`. Não há volta.
- As simulações de e2e que respondem o sino usam um filtro só do `needs_action` (`e2e/support/needs-action.ts`).

## Alternativas consideradas

- **Só os alertas:** quem aprova sem `executions.view` perde as revisões.
- **Sempre as duas fontes:** mostraria a mesma versão duas vezes para quem tem `executions.view`, e faria `GET /v1/notifications` falhar para quem não tem.
- **Pedir ao backend que sirva `version_submitted` sem `executions.view`:** é o desenho certo no longo prazo, mas depende de outra frente.

## Consequências

- **Bom:** quem aprova nunca perde as revisões, qualquer que seja o papel.
- **Ruim:** duas fontes e duas formas de item para manter, e o Início passa a conhecer a permissão de cada fonte.
- **A fazer:** se o backend passar a servir o `version_submitted` sem `executions.view`, tirar a via da lista de versões e esta ADR sai de vigor.
