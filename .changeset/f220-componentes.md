---
"@fluxo/react": minor
---

Workflow função e componentes (F211 a F220, épico 12). Um grupo do editor vira um workflow função, e a função vira bloco de outros workflows.

- **Componentizar** (menu e propriedades do grupo): o grupo vira um workflow função novo e, no lugar dele, fica a instância sem versão. **Inserir componente** (barra do canvas) cria uma instância a partir da lista de componentes do tenant.
- A instância fixa uma versão publicada da função, liga as entradas e escolhe as saídas; o Calcular e o trace mostram o componente com o que rodou dentro, e o painel da execução usa as versões congeladas. As entradas lidas dentro do componente vêm com o nome qualificado (`grp_pontuacao.fator`).
- Com uma versão nova da função, a instância avisa: **Simular com a v2** (só numa simulação, sem salvar o rascunho; com `executions.view`) e **Atualizar para a v2**. **Abrir componente** leva à versão fixada. A Visão geral da função mostra a **Interface** e o **Usado em**.
- Novo evento do módulo: `onEvent({ type: 'group_componentized', workflowId, functionWorkflowId })`, quando alguém componentiza um grupo. O tipo `FluxoEvent` ganha essa variante.
- O módulo liga o editor às rotas do componente (`/workflows/:id/versions/:number` e `/executions/:id`). O `<Editor>` avulso as recebe por `ComponentNavigationProvider` e `ComponentSimulationProvider`; sem eles, os botões ficam de fora.
- Papéis: o Auditor lê o componente, a interface e o Usado em, sem as ações de escrita.
