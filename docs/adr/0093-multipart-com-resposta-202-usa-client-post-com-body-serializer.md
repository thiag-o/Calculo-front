# 0093. Multipart com resposta 202 usa `client.POST` com `bodySerializer`

- **Status:** aceita, revisar no checkpoint
- **Data:** 2026-12-11
- **Quem decidiu:** orquestração (tarefa F192)
- **Relacionadas:** ADRs 0005, 0008, 0035, 0078, 0083, 0087; `packages/react/src/executions/failure-retry/queries.ts`, `packages/react/src/api/client/upload.ts`

## Contexto

A ADR 0087 disse que todo envio multipart do contrato vai por `client.upload` e que nenhuma vertical monta multipart com `client.POST`. O reprocessamento de falhas (`POST /v1/executions/{id}/failure-retries`) pode levar arquivos corrigidos em `multipart/form-data`, mas responde **202**, não 201. O `client.upload` devolve só o corpo do `201` e rejeita os outros status. Usá-lo aqui exigiria mudar `api/client`, que a tarefa não podia mexer. O mesmo endpoint também aceita corpo JSON vazio, quando não há arquivo.

## Decisão

- Quando o multipart responde com status diferente de 201, a vertical usa `client.POST` com `bodySerializer` que devolve o `FormData` pronto, dentro de `dataOrError(...)`. O `body` tipado vai como `{}`. Não há cast.
- O `bodySerializer` entrega o formulário inteiro, sem definir `Content-Type`: o navegador coloca o `boundary`.
- Isto é exceção à 0087 só para esse caso. `client.upload` continua sendo o caminho de todo multipart que responde 201.
- Sem arquivos, a mesma mutação envia o JSON vazio comum.

## Alternativas consideradas

- **Estender `client.upload` para aceitar 202:** é o certo a longo prazo, mas muda o cliente da API (ADR 0035) fora do escopo da tarefa. Fica como possível evolução.
- **XHR ou `fetch` na vertical:** repetiria CSRF, Bearer, erros e aviso de sessão (o que a 0035 evitou).
- **`client.POST` com cast do corpo:** esconde erro de tipo. Aqui o corpo tipado é `{}` e o formulário passa pelo serializador, então não precisa de cast.

## Consequências

- **Bom:** o reprocessamento usa o mesmo cliente, com autenticação, erros e sessão iguais aos demais, sem tocar em `api/client`.
- **Ruim:** passam a existir dois caminhos para multipart. O `FormData` do serializador não é checado pelo tipo do contrato, então os nomes dos campos (`files[<dataset_id>]`) dependem de teste.
- **A fazer:** se aparecer um segundo multipart com resposta diferente de 201, estender `client.upload` (nova ADR) em vez de repetir este padrão.
