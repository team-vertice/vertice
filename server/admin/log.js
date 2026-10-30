// Record of everything that happens on the server: a ring in memory (the dashboard
// reads from it, live) with a copy in the database, to survive the restart. Server
// events enter as `info/aviso/erro`; what comes out through console.* comes in through
// `capturarConsole`. The database enters through `usarPersistencia`, when it is already
// open — until then the record lives only in memory.
import { format } from "node:util";

const LEVELS = { info: 0, aviso: 1, erro: 2 };
const BATCH_EVERY_MS = 500;

/**
 * Data that has not seen JSON (cycles, BigInt) cannot overturn the recorder.
 */
function safe(data) {
  if (data === undefined) return null;
  try {
    return JSON.parse(JSON.stringify(data));
  } catch {
    return { indisponivel: String(data) };
  }
}

/**
 * @param {object} [options]
 * @param {number} [opcoes.capacidade] how many events are in memory
 */
export function createLog({ capacity = 2000, now = Date.now } = {}) {
  let events = [];
  let next = 1;
  const listeners = new Set();
  /**
 * @type {{ load(n: number): Promise<object[]>, write(batch: object[]): Promise<void> } | null}
 */
  let persistence = null;
  let queue = [];
  let clock = null;
  let writing = Promise.resolve();

  // In batch: one insert per event would overload the database at peak times.
  function flush() {
    clock = null;
    if (!persistence || !queue.length) return writing;
    const batch = queue;
    queue = [];
    const destination = persistence;
    writing = writing.then(() => destination.write(batch)).catch(() => {
      /*
 * database down: the memorial ring is still valid
 */
    });
    return writing;
  }

  function record(level, source, message, data) {
    const event = { id: next++, quando: now(), nivel: level, origem: source, mensagem: String(message), dados: safe(data) };
    events.push(event);
    if (events.length > capacity) events.shift();
    if (persistence) {
      queue.push(event);
      clock ??= setTimeout(flush, BATCH_EVERY_MS).unref();
    }
    for (const listener of listeners) {
      try {
        listener(event);
      } catch {
        /*
 * a faulty listener cannot mute the record
 */
      }
    }
    return event;
  }

  return {
    registrar: record,
    info: (source, message, data) => record("info", source, message, data),
    warning: (source, message, data) => record("aviso", source, message, data),
    error: (source, message, data) => record("erro", source, message, data),

    /**
 * `nivel` is the minimum; `busca` matches any field, case insensitive.
 */
    recent({ nivel: level, busca: query, depoisDe: after = 0, limite: limit } = {}) {
      const minimum = LEVELS[level] ?? 0;
      const term = String(query ?? "").trim().toLowerCase();
      const found = events.filter(
        (e) =>
          e.id > after &&
          LEVELS[e.nivel] >= minimum &&
          (!term || `${e.origem} ${e.mensagem} ${JSON.stringify(e.dados)}`.toLowerCase().includes(term)),
      );
      return limit ? found.slice(-limit) : found;
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /**
 * The console continues writing; the registry just listens. Returns as undo.
 */
    captureConsole(target = console) {
      const originals = {};
      for (const [method, level] of [["log", "info"], ["info", "info"], ["warn", "aviso"], ["error", "erro"]]) {
        if (typeof target[method] !== "function") continue;
        originals[method] = target[method];
        target[method] = (...args) => {
          record(level, "console", format(...args));
          originals[method].apply(target, args);
        };
      }
      return () => Object.assign(target, originals);
    },

    /**
 * Turn on the database: bring up the history and start recording. What has already been recorded
 * in memory before that (the start of the process) gains number after the
 * history and is also recorded.
 */
    async usePersistence(destination) {
      const antigos = await destination.load(capacity);
      const beforeDatabase = events;
      events = antigos;
      next = (antigos.at(-1)?.id ?? 0) + 1;
      persistence = destination;
      for (const e of beforeDatabase) {
        e.id = next++;
        events.push(e);
        queue.push(e);
      }
      if (events.length > capacity) events = events.slice(-capacity);
      return flush();
    },

    /**
 * Wait for the person in the queue to arrive at the database (tests and closing).
 */
    flush() {
      if (clock) clearTimeout(clock);
      return flush();
    },

    async close() {
      listeners.clear();
      await this.flush();
    },
  };
}
