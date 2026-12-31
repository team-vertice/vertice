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

Fluxo de teste em modo deploy:

1. A primeira conta registrada vira Owner.
2. Em outra janela/aba anônima, registre uma conta comum e envie o ZIP em **Aplicativos → Enviar app (.zip)**.
3. Na conta Owner, abra **Aplicativos → Aguardando aprovação** e aprove.
4. Inicie **Olá Comunidade** na sala; cada pessoa pode dizer oi e o placar aparece para todos.
