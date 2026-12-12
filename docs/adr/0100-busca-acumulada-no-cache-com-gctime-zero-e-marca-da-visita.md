# 0100. Resultado de busca acumulada no cache com `gcTime: 0`, escrita protegida pela marca da sessão e pela marca da visita

- **Status:** aceita, revisar no checkpoint
- **Data:** 2026-12-12
- **Quem decidiu:** orquestração (tarefa F229)
- **Relacionadas:** ADRs 0015, 0021, 0045, 0049, 0090, 0092; `packages/react/src/notifications/queries.ts` (`useOlderNeedsAction`, `NEEDS_ACTION_OLDER_KEY`), `packages/react/src/home/NeedsYou.tsx`

## Contexto

O "Precisa de você" do Início lê um trecho dos alertas. Quando o trecho não tem nada pendente e ainda há cursor, a pessoa pode pedir "Procurar nos mais antigos": cada clique lê até 5 páginas a partir do cursor e soma ao que já foi achado. Esse resultado não é um dado do servidor que se possa reler pela mesma consulta: é o acúmulo de buscas feitas à mão. Ele precisa (a) sobreviver à atualização de 30 s da primeira leitura, (b) sumir ao sair do Início e ao trocar de sessão ou tenant, e (c) não receber resposta atrasada de uma visita anterior. A 0049 só protege contra troca de sessão; como o cache é compartilhado entre visitas, a resposta da visita 1 ainda podia entrar na visita 2 se alguém observasse a chave.

## Decisão

- O acúmulo fica **no `QueryClient`**, numa chave própria (`['notifications', 'needs-action-older']`), **fora** da chave da primeira leitura, para a atualização dela não apagar o achado. A consulta é `useQuery` com `queryFn: skipToken` e **`gcTime: 0`**: sem observador, o dado é descartado (sair do Início zera). Não se usa `WeakMap` (0045), porque aqui o dado precisa seguir a vida do cache e o reset da sessão.
- Toda escrita nessa chave (`setQueryData`, na chave exata, como na 0090) confere **duas marcas** antes de gravar:
  - a **marca da sessão** (`sessionDataMark` / `isSameSessionData`, ADRs 0015 e 0049);
  - a **marca da visita**: um objeto por montagem do gancho (`ownVisit`), ligado ao montar e desligado ao sair. A resposta de uma visita anterior é descartada mesmo que outra tela já observe a chave.
- Quem grava pula ids já guardados (sem linha duplicada) e não dispara outra busca com uma em andamento.
- Ação que muda o dado de origem (marcar como lido) tira do acúmulo, no `onSuccess` e só com a marca da sessão conferida, o que deixou de esperar a pessoa: hoje, só o `pre_validation_alert`; os outros tipos continuam pendentes depois de lidos.
- **Regra para as próximas telas:** resultado acumulado por ação da pessoa, que deve zerar ao sair da tela, usa chave própria + `gcTime: 0` + as duas marcas. Não se cria estado fora do cache nem se persiste.

## Alternativas consideradas

- **`useState` na tela:** zera ao sair, mas não zera sozinho na troca de sessão ou tenant sem código extra e perde o achado se a tela remontar durante a visita. Outros pontos (marcar como lido) não alcançam esse estado.
- **Somar ao dado da primeira leitura (`NEEDS_ACTION_KEY`):** a atualização de 30 s apaga o achado e repete a varredura.
- **`WeakMap` por `QueryClient` (0045):** não zera na troca de sessão, nem ao sair da tela.
- **Só a marca da sessão (0049):** deixa passar a resposta tardia de uma visita anterior.

## Consequências

- **Bom:** o achado some sozinho ao sair da tela, trocar sessão ou tenant; resposta tardia não suja a visita seguinte; a regra serve de modelo para outras buscas por demanda.
- **Ruim:** duas marcas para lembrar em toda escrita; o `gcTime: 0` apaga o achado até numa remontagem rápida da tela.
- **A fazer:** nenhuma. Se uma segunda tela repetir o padrão, avaliar extrair o gancho de marca da visita para um lugar comum.
