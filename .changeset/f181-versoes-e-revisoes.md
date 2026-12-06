---
"@fluxo/react": minor
---

Versões, aprovação, testes e descrição (F170 a F181, épico 10). O workflow só roda um lote ou um agendamento pela versão publicada, e o rascunho do editor chega lá por revisão.

- Menu do workflow: **Visão geral, Versões, Execuções, Testes, Descrição**. Rotas novas: `/workflows/:id/versions`, `/workflows/:id/versions/:number`, `/workflows/:id/description`, `/reviews`, `/audit` (Acessos) e `/audit/configuration`.
- Editor: "Rascunho" e "baseado na v1" na barra, **Rodar testes** e **Enviar para revisão** (desabilitado com o motivo enquanto há problema, teste falhando ou uma versão aberta), e a aba **Testes**.
- Versões: a lista, a tela da versão (testes, diff, **Aprovar**, **Devolver**, **Publicar versão**, **Simular**) e a **Descrição** gerada, com **Baixar Markdown**.
- Testes do workflow: linhas escritas no editor de fórmula, do configurador ou do cliente, com a justificativa quando a saída esperada muda, o histórico e a importação.
- Revisões (menu do tenant e aba do modo incorporado, com `workflows.view`), o "Precisa de você" do Início e o sino com os alertas de versão. **Auditoria › Configuração** lista os eventos de configuração.
- Interface pública: `<Reviews>` avulso, `screen="reviews"` no `<FluxoCalculo>` e o evento `onEvent({ type: 'version_published', workflowId, number })`, que o módulo emite quando alguém publica uma versão nele (`FluxoEvent` deixa de ser `never`).
- O Auditor vê tudo só para leitura.
