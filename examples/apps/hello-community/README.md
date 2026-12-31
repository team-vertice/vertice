# Olá Comunidade — app de exemplo

Pacote de exemplo para testar a Central de Aplicativos na fase 2.

- `vertice-app.json`: manifesto do pacote (id `ola-comunidade`, versão `1.0.0`).
- `index.html`, `style.css` e `app.js`: arquivos estáticos servidos pelo Vértice.
- O JS usa o bridge `MessageChannel` (`vertice-app:ready` / `vertice-app:init`) e mantém o placar no anfitrião, com snapshot para quem entra depois.

Para gerar o ZIP para envio (os arquivos precisam ficar na raiz do ZIP):

```bash
cd examples/apps/hello-community
zip -r /tmp/ola-comunidade.zip vertice-app.json index.html style.css app.js
```

Ou use o ZIP pronto em `/tmp/opencode/ola-comunidade.zip` depois de executar o script de geração do repositório.

Fluxo de teste em modo deploy (com `VERTICE_DEVELOPER_PORT` configurado):

1. A primeira conta registrada vira Owner.
2. Entre no painel `developer` com a conta do desenvolvedor (usuário/senha ou **Entrar com Vértice**), envie Nome completo, e-mail e o endereço completo por país e aguarde a aprovação.
3. Na conta Owner, abra o painel `developer` → **Desenvolvedores** e aprove o desenvolvedor.
4. No painel `developer`, envie este ZIP em **Meus apps**. A solicitação fica pendente. Seus dados pessoais podem ser atualizados depois na aba **Meus dados**.
5. Na conta Owner, abra **Solicitações**, baixe/teste em sandbox e aprove.
6. O app aparece em **Aplicativos → Comunidade** e pode ser iniciado na sala.
7. Quem usar o app pode avaliar com estrelas e comentário ou denunciar; no painel `developer`, a aba **Aplicativos** mostra score, comentários e denúncias e permite suspender com solicitação de alteração ou permanentemente.

No modo local (desktop/sem contas), o upload continua na própria Central de Aplicativos, na primeira aba, e o ZIP pode ser enviado diretamente por ela. A segunda aba **Oficial** mostra os catálogos do servidor oficial e da comunidade oficial.
