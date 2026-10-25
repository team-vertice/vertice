// Chat por sala. Ponto único de entrada: o servidor monta com `criarChat` e
// fala com ele só por estes ganchos — mensagens `chat:*`, rotas `/chat/` e o
// aviso de sala removida. Do servidor, o chat conhece só a porta `salas`:
//
//   salaDe(socket)          → código da sala em que o socket está, ou null
//   membros(codigo)         → sockets dessa sala
//   enviar(socket, msg)     → manda uma mensagem a um socket
//   socketPorToken(token)   → o socket dono do token de sessão, ou null
//   salasExistentes()       → códigos das salas que existem agora
//   salaProtegida(codigo)   → a sala tem senha? (salas com senha não se espia)
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { criarArmazenamentoEmDisco } from "./armazenamento.js";
import { criarArmazenamentoS3 } from "./armazenamento-s3.js";
import { criarAssinador } from "./assinatura.js";
import { abrirBanco } from "./banco.js";
import { criarRotasDeArquivo } from "./http.js";
import { criarRepositorio } from "./repositorio.js";
import { criarServicoDeChat } from "./servico.js";

const UMA_HORA = 60 * 60 * 1000;

/**
 * @param {object} opcoes
 * @param {object} opcoes.salas         a porta descrita acima
 * @param {string} opcoes.dados         pasta do SQLite e dos arquivos
 * @param {string} [opcoes.databaseUrl] Postgres; sem ela, SQLite
 * @param {string} [opcoes.arquivoDoBanco] caminho do SQLite (":memory:" nos testes)
 * @param {number|null} [opcoes.dias]   validade dos itens não fixados; null = permanente
 * @param {number} [opcoes.maxMb]       limite por arquivo
 * @param {object} [opcoes.s3]          { endpoint, bucket, usuario, senha }: arquivos
 *                                      num MinIO/S3 em vez da pasta `dados`
 * @param {Function|null} [opcoes.buscarPrevia] prévia de links (previa.js); null desliga
 */
export async function criarChat({
  salas,
  dados,
  databaseUrl,
  arquivoDoBanco = join(dados, "chat.sqlite"),
  dias = null,
  maxMb = 100,
  s3,
  buscarPrevia = null,
  podeModerar = () => false,
  podeFixar = () => true,
  podeAcessar = () => true,
  podeConversar = () => true,
  mencionar = null,
  agora = Date.now,
}) {
  // O SQLite não cria a pasta do próprio arquivo.
  await mkdir(dados, { recursive: true });
  const db = await abrirBanco({ url: databaseUrl, arquivo: arquivoDoBanco });
  const armazenamento = s3?.endpoint
    ? criarArmazenamentoS3(s3)
    : criarArmazenamentoEmDisco(dados);
  const assinador = criarAssinador({ agora });
  const servico = criarServicoDeChat({
    repositorio: criarRepositorio(db),
    armazenamento,
    assinador,
    salas,
    dias,
    buscarPrevia,
    podeModerar,
    podeFixar,
    podeAcessar,
    podeConversar,
    mencionar,
    agora,
  });
  const rotas = criarRotasDeArquivo({
    servico,
    armazenamento,
    assinador,
    salas,
    maxBytes: maxMb * 1024 * 1024,
  });

  const falhou = (erro) => console.error("[chat]", erro);
  await servico.limparOrfas();
  await servico.limpar();
  const faxina = dias ? setInterval(() => servico.limpar().catch(falhou), UMA_HORA) : null;
  faxina?.unref();

  return {
    /** Trata uma mensagem `chat:*` do WebSocket. */
    async aoMensagem(socket, mensagem) {
      try {
        if (mensagem.type === "chat:historico")
          await servico.historico(
            socket,
            mensagem.antesDe,
            typeof mensagem.sala === "string" ? mensagem.sala.toUpperCase().slice(0, 8) : undefined,
          );
        else if (mensagem.type === "chat:espiar") await servico.espiar(socket, mensagem.sala);
        else if (mensagem.type === "chat:parar-de-espiar") servico.pararDeEspiar(socket);
        else if (mensagem.type === "chat:enviar")
          await servico.enviarTexto(socket, mensagem.texto, mensagem.idLocal);
        else if (mensagem.type === "chat:fixar")
          await servico.fixar(socket, mensagem.id, Boolean(mensagem.fixar));
        else if (mensagem.type === "chat:apagar") await servico.excluir(socket, mensagem.id);
      } catch (erro) {
        falhou(erro);
        salas.enviar(socket, { type: "chat:erro", message: "O chat falhou; tente de novo." });
      }
    },

    /** Trata um pedido HTTP; devolve false se ele não é do chat. */
    async aoHttp(pedido, resposta) {
      try {
        return await rotas(pedido, resposta);
      } catch (erro) {
        falhou(erro);
        if (!resposta.headersSent) resposta.writeHead(500).end();
        else resposta.destroy();
        return true;
      }
    },

    /** Abre a leitura de uma sala de texto (a senha já foi conferida). */
    abrirLeitura: (socket, codigo) =>
      servico.espiar(socket, codigo, { senhaConferida: true }),

    /**
     * O socket entrou numa sala: a leitura de fora termina. Sem isso, a sala
     * aberta antes continuaria sendo o alvo de escrita depois da troca.
     */
    aoEntrar: (socket) => servico.pararDeEspiar(socket),

    /** O socket fechou: some da lista de quem lê de fora. */
    aoDesconectar: (socket) => servico.aoDesconectar(socket),

    aoSalaRemovida: (codigo) => servico.aoSalaRemovida(codigo).catch(falhou),

    limpar: () => servico.limpar(),
    limparOrfas: () => servico.limparOrfas(),

    async encerrar() {
      if (faxina) clearInterval(faxina);
      await db.destroy();
    },
  };
}
