---
"@fluxo/react": patch
---

Manutenção do épico 13 (F273).

- **Tentar de novo** espera no máximo 10 s pelas leituras antes de desenhar a tela outra vez, e o botão não fica em carregamento ao mudar de tela.
- No teste com nome ou linha mudados, **Abrir componente** pede confirmação antes de descartar.
- Com um componente sem versão, só ficam escondidos os erros das saídas que dependem dele.
- **Salvar como teste** mostra o aviso "Publique {nome do componente} e escolha a versão para usar os testes.".
- A rodada automática de testes do editor olha os problemas da revisão que vai rodar.
