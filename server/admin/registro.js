// Record of everything that happens on the server: a ring in memory (the dashboard
// reads from him, live) with a copy in the database, to survive the restart. The events
// from the server enter as `info/aviso/erro`; what comes out through the console.* comes in through
// `capturarConsole`. The database enters for `usarPersistencia`, when it is already
// open — until then the record lives only in memory.
import { format } from "node:util";

const NIVEIS = { info: 0, aviso: 1, erro: 2 };
const LOTE_A_CADA_MS = 500;

/**
 * Data that has not seen JSON (cycles, BigInt) cannot overturn the recorder.
 */
function seguro(dados) {
  if (dados === undefined) return null;
  try {
    return JSON.parse(JSON.stringify(dados));
  } catch {
    return { indisponivel: String(dados) };
  }
}

/**
 * @param {object} [options]
 * @param {number} [opcoes.capacidade] how many events are in memory
 */
export function criarRegistro({ capacidade = 2000, agora = Date.now } = {}) {
  let eventos = [];
  let proximo = 1;
  const ouvintes = new Set();
  /**
 * @type {{ load(n: number): Promise<object[]>, write(batch: object[]): Promise<void> } | null}
 */
  let persistencia = null;
  let fila = [];
  let relogio = null;
  let gravando = Promise.resolve();

  // In batch: one insert per event would overload the database at peak times.
  function descarregar() {
    relogio = null;
    if (!persistencia || !fila.length) return gravando;
    const lote = fila;
    fila = [];
    const destino = persistencia;
    gravando = gravando.then(() => destino.gravar(lote)).catch(() => {
      /*
 * database down: the memorial ring is still valid
 */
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
        /*
 * a faulty listener cannot mute the record
 */
      }
    }
    return evento;
  }

  return {
    registrar,
    info: (origem, mensagem, dados) => registrar("info", origem, mensagem, dados),
    aviso: (origem, mensagem, dados) => registrar("aviso", origem, mensagem, dados),
    erro: (origem, mensagem, dados) => registrar("erro", origem, mensagem, dados),

    /**
 * `nivel` is the minimum; `busca` matches any field, case insensitive.
 */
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

    /**
 * The console continues writing; the registry just listens. Returns as undo.
 */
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
 * Turn on the database: bring up the history and start recording. What has already been recorded
 * in memory before that (the start of the process) gains number after the
 * history and is also recorded.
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

    /**
 * Wait for the person in the queue to arrive at the database (tests and closing).
 */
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
