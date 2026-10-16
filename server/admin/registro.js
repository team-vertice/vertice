// Registro de tudo o que acontece no servidor: um anel em memória (o painel
// lê dele, ao vivo) com cópia no banco, para sobreviver a reinício. Os eventos
// do servidor entram por `info/aviso/erro`; o que sai por console.* entra por
// `capturarConsole`. O banco entra por `usarPersistencia`, quando já está
// aberto — até lá o registro vive só em memória.
import { format } from "node:util";

const NIVEIS = { info: 0, aviso: 1, erro: 2 };
const LOTE_A_CADA_MS = 500;

/** Dados que não viram JSON (ciclos, BigInt) não podem derrubar quem registra. */
function seguro(dados) {
  if (dados === undefined) return null;
  try {
    return JSON.parse(JSON.stringify(dados));
  } catch {
    return { indisponivel: String(dados) };
  }
}

/**
 * @param {object} [opcoes]
 * @param {number} [opcoes.capacidade] quantos eventos ficam em memória
 */
export function criarRegistro({ capacidade = 2000, agora = Date.now } = {}) {
  let eventos = [];
  let proximo = 1;
  const ouvintes = new Set();
  /** @type {{ carregar(n: number): Promise<object[]>, gravar(lote: object[]): Promise<void> } | null} */
  let persistencia = null;
  let fila = [];
  let relogio = null;
  let gravando = Promise.resolve();

  // Em lote: um insert por evento sobrecarregaria o banco em horário de pico.
  function descarregar() {
    relogio = null;
    if (!persistencia || !fila.length) return gravando;
    const lote = fila;
    fila = [];
    const destino = persistencia;
    gravando = gravando.then(() => destino.gravar(lote)).catch(() => {
      /* banco fora do ar: o anel em memória continua valendo */
    });
    return gravando;
  }

  function registrar(nivel, origem, mensagem, dados) {
    const evento = { id: proximo++, quando: agora(), nivel, origem, mensagem: String(mensagem), dados: seguro(dados) };
    eventos.push(evento);
    if (eventos.length > capacidade) eventos.shift();
    if (persistencia) {
      fila.push(evento);
      relogio ??= setTimeout(descarregar, LOTE_A_CADA_MS).unref();
    }
    for (const ouvinte of ouvintes) {
      try {
        ouvinte(evento);
      } catch {
        /* um ouvinte com defeito não pode calar o registro */
      }
    }
    return evento;
  }

  return {
    registrar,
    info: (origem, mensagem, dados) => registrar("info", origem, mensagem, dados),
    aviso: (origem, mensagem, dados) => registrar("aviso", origem, mensagem, dados),
    erro: (origem, mensagem, dados) => registrar("erro", origem, mensagem, dados),

    /** `nivel` é o mínimo; `busca` casa em qualquer campo, sem diferenciar maiúsculas. */
    recentes({ nivel, busca, depoisDe = 0, limite } = {}) {
      const minimo = NIVEIS[nivel] ?? 0;
      const termo = String(busca ?? "").trim().toLowerCase();
      const achados = eventos.filter(
        (e) =>
          e.id > depoisDe &&
          NIVEIS[e.nivel] >= minimo &&
          (!termo || `${e.origem} ${e.mensagem} ${JSON.stringify(e.dados)}`.toLowerCase().includes(termo)),
      );
      return limite ? achados.slice(-limite) : achados;
    },

    assinar(ouvinte) {
      ouvintes.add(ouvinte);
      return () => ouvintes.delete(ouvinte);
    },

    /** O console continua escrevendo; o registro apenas ouve. Devolve como desfazer. */
    capturarConsole(alvo = console) {
      const originais = {};
      for (const [metodo, nivel] of [["log", "info"], ["info", "info"], ["warn", "aviso"], ["error", "erro"]]) {
        if (typeof alvo[metodo] !== "function") continue;
        originais[metodo] = alvo[metodo];
        alvo[metodo] = (...argumentos) => {
          registrar(nivel, "console", format(...argumentos));
          originais[metodo].apply(alvo, argumentos);
        };
      }
      return () => Object.assign(alvo, originais);
    },

    /**
     * Liga o banco: traz o histórico e passa a gravar. O que já foi registrado
     * em memória antes disso (o início do processo) ganha número depois do
     * histórico e também é gravado.
     */
    async usarPersistencia(destino) {
      const antigos = await destino.carregar(capacidade);
      const antesDoBanco = eventos;
      eventos = antigos;
      proximo = (antigos.at(-1)?.id ?? 0) + 1;
      persistencia = destino;
      for (const e of antesDoBanco) {
        e.id = proximo++;
        eventos.push(e);
        fila.push(e);
      }
      if (eventos.length > capacidade) eventos = eventos.slice(-capacidade);
      return descarregar();
    },

    /** Espera o que está na fila chegar ao banco (testes e encerramento). */
    esvaziar() {
      if (relogio) clearTimeout(relogio);
      return descarregar();
    },

    async encerrar() {
      ouvintes.clear();
      await this.esvaziar();
    },
  };
}
