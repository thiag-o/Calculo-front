# 0087. Importação de testes usa `client.upload` sem barra de progresso

- **Status:** aceita, revisar no checkpoint (complementada por [0093](0093-multipart-com-resposta-202-usa-client-post-com-body-serializer.md))
- **Data:** 2026-12-03
- **Quem decidiu:** orquestração (tarefa F171)
- **Relacionadas:** ADRs 0005, 0008, 0035, 0078; `packages/react/src/api/client/upload.ts`, `packages/react/src/test-cases/cases/`

## Contexto

A ADR 0035 criou `client.upload` (XMLHttpRequest) "só para envio com progresso"; todo o resto vai por `dataOrError(client.METHOD(...))`. A importação de testes envia um arquivo `.txt` de até 1 MB, pequeno demais para pedir barra de progresso. Só que o openapi-fetch tipa o campo `file` do multipart como `string`, e exigiria um cast. O `client.upload` é a única chamada multipart tipada pelo contrato, e já aceita `pathParams` (ADR 0078).

## Decisão

- A importação de testes usa `client.upload`, **sem** passar `onProgress`. A tela mostra só o estado de envio (diálogo travado, ADR 0064).
- Isto ajusta a regra da 0035: `client.upload` serve a todo envio multipart do contrato, com ou sem progresso. O motivo passa a ser **o tipo do corpo multipart**, não só o progresso. Nenhuma vertical monta multipart com `client.POST` e cast.

## Alternativas consideradas

- **`client.POST` com cast do `file`:** esconde erro de tipo e abre uma segunda forma de enviar arquivo.
- **Montar um XHR ou `fetch` na vertical:** repetiria CSRF, Bearer, erros e aviso de sessão (o que a 0035 evitou).
- **Mostrar progresso mesmo assim:** o arquivo é de até 1 MB; a barra piscaria sem ajudar.

## Consequências

- **Bom:** um só caminho tipado para multipart; autenticação, erros e sessão iguais aos demais.
- **Ruim:** o nome `upload` sugere progresso e quem lê pode esperar a barra. A 0035 mantém os dois caminhos de rede no cliente.
- **A fazer:** novo multipart usa `client.upload`, com `onProgress` só quando o arquivo for grande.
