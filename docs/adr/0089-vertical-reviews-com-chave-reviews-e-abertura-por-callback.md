# 0089. Vertical `reviews`: a tela Revisões do tenant, com a chave `['reviews', filtro]` e a abertura da versão por callback

- **Status:** aceita, revisar no checkpoint
- **Data:** 2026-12-04
- **Quem decidiu:** orquestração (tarefa F178), pela E10-25 e E10-33 do plano
- **Relacionadas:** plano E10-25, E10-33, E10-35; ADRs 0003, 0033, 0062, 0081, 0088; F175, F179, F181

## Contexto

A tela **Revisões** (menu do tenant, `/reviews`) lista as versões de todos os workflows esperando decisão (`GET /v1/versions`). A E10-25 já a põe numa vertical própria (a vertical nasce da tela, ADR 0003), mas não diz de quem ela depende, onde ficam as chaves de cache nem como a linha chega à tela da versão, que é de `workflows/versions` e tem rota `/workflows/:id/versions/:number`.

## Decisão

- **Vertical `reviews/`**, plana (sem sub-verticais): `Reviews.tsx`, `queries.ts`, `messages.ts`, `routes.ts`, `icons.tsx`, `reviews.css` e os testes. O `index.ts` exporta `<Reviews onOpenVersion>`, `REVIEWS_PATH`, `REVIEWS_KEY`, `reviewsKey` e `useReviews`.
- **Dependência:** `reviews -> workflows`, só pelo `index.ts` (`VersionStatusBadge`, `versionLabel`, `relativeTime` e as permissões `VERSIONS_APPROVE` e `VERSIONS_PUBLISH`). `workflows` não importa `reviews`: sem ciclo. `reviews` não importa `editor`, `executions` nem `test-cases`.
- **Abertura da versão por callback:** `onOpenVersion(workflowId, number)`. O `module/` liga o callback à rota da versão (ADR 0062), e `reviews` não conhece rotas de `workflows`.
- **Chaves de cache:** `['reviews', { status }]`, uma consulta por seção (`in_review`; `approved`; `published` + `returned`), cada uma paginada por cursor (20 por página; o status repetido vai como `?status=a&status=b`). A tela relê ao montar (`staleTime` padrão 0): as decisões da tela da versão invalidam `['workflows', …]`, não `['reviews', …]`, e a Revisões é sempre remontada ao abrir.
- **Decididas recentemente** mostra as 20 últimas publicadas ou devolvidas (a primeira página da API, que ordena pelo envio) e não tem **Carregar mais**. As substituídas ficam de fora: o texto do plano diz "publicadas ou devolvidas".
- **Ações por permissão:** **Revisar versão** (`versions.approve`) na seção **Em revisão** e **Publicar versão** (`versions.publish`) na seção **Aprovadas sem publicar**; sem a permissão a linha continua abrindo a versão, só sem o botão. A linha inteira e o botão abrem a mesma tela.

## Alternativas consideradas

- **Uma consulta só com os três estados:** a tela dividiria no cliente, e a seção das decididas não poderia ter limite próprio; três consultas pequenas deixam cada seção com seu erro e seu carregamento.
- **Pôr a tela em `workflows/`:** a Revisões é do tenant e não de um workflow; a E10-25 já a separou.
- **Invalidar `['reviews']` na decisão da versão (F175):** `workflows` teria de importar `reviews` (ciclo). Ler ao montar basta.

## Consequências

- **Bom:** a tela nasce sem ciclo e sem mexer em `workflows`; o `module/` (F181) só liga a rota e o callback.
- **Ruim:** a tela aberta ao lado de outra (incorporado, com abas montadas) pode mostrar uma lista velha até remontar.
- **A fazer:** a F181 liga `<Reviews>` em `module/` (rota `/reviews`, item do menu, `screen="reviews"`); a F179 usa `useReviews` ou a mesma rota para o "Precisa de você".
