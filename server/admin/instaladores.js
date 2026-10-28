// Desktop app installers hosted by the server itself. The panel
// administrative sends and deletes; anyone downloads by / downloader/<id>/<name>.
//
// Two swappable pieces: the `armazenamento` (where the file lives: disk or
// MinIO — the same chat interface) and `catalogo` (the list of what exists:
// database or archive JSON). Only with `pasta`, use disk and JSON.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { Transform } from "node:stream";
import { ArquivoGrandeDemais, criarArmazenamentoEmDisco } from "../chat/armazenamento.js";

const SISTEMAS = ["windows", "linux", "macos"];
const ORDEM = new Map(SISTEMAS.map((s, i) => [s, i]));
const EXTENSAO = /\.(exe|msi|deb|rpm|appimage|dmg|pkg|zip|tar\.gz)$/i;
const VERSAO = /^\d+\.\d+\.\d+(?:[-+][\w.]+)?$/;

export class ErroDeInstalador extends Error {
  constructor(codigo, mensagem) {
    super(mensagem);
    this.codigo = codigo;
  }
}
const invalido = (mensagem) => new ErroDeInstalador("invalido", mensagem);

function partes(versao) {
  return /^(\d+)\.(\d+)\.(\d+)/.exec(versao)?.slice(1).map(Number) ?? [0, 0, 0];
}
const compararVersoes = (a, b) => {
  const x = partes(a);
  const y = partes(b);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
};

/**
 * Just the file name: the browser sends entire paths (C:\folder\x.exe).
 */
function limparNome(bruto) {
  const nome = basename(String(bruto ?? "").replace(/\\/g, "/")).trim();
  if (!nome || nome.startsWith(".") || !/^[\w .()+@-]+$/.test(nome) || !EXTENSAO.test(nome))
    throw invalido("Nome de arquivo inválido: use .exe, .msi, .deb, .rpm, .AppImage, .dmg, .pkg, .zip ou .tar.gz.");
  return nome;
}

/**
 * Catalog in a file JSON, written by exchange: it is never half done.
 */
function catalogoEmArquivo(arquivo) {
  const ler = () => {
    try {
      return JSON.parse(readFileSync(arquivo, "utf8"));
    } catch {
      return [];
    }
  };
  const gravar = (lista) => {
    writeFileSync(`${arquivo}.tmp`, JSON.stringify(lista, null, 2));
    renameSync(`${arquivo}.tmp`, arquivo);
  };
  return {
    listar: async () => ler(),
    inserir: async (e) => gravar([...ler(), e]),
    remover: async (ids) => gravar(ler().filter((e) => !ids.includes(e.id))),
  };
}

/**
 * @param {object} options
 * @param {string} [opcoes.pasta] disk + JSON, when the pieces below do not come
 * @param {object} [opcoes.armazenamento] save/open/delete, like chat
 * @param {object} [opcoes.catalogo] list/insert/remove
 * @param {number} [options.maxBytes] maximum size of an installer
 */
export function criarInstaladores({ pasta, armazenamento, catalogo, maxBytes = 1024 ** 3, agora = Date.now }) {
  if (pasta) {
    mkdirSync(pasta, { recursive: true });
    armazenamento ??= criarArmazenamentoEmDisco(pasta);
    catalogo ??= catalogoEmArquivo(join(pasta, "catalogo.json"));
  }
  if (!armazenamento || !catalogo) throw new Error("criarInstaladores precisa de `pasta` ou de armazenamento e catálogo.");
  // One writing at a time: two submissions together cannot run over each other when changing the same label.
  let fila = Promise.resolve();
  const serial = (tarefa) => {
    const resultado = fila.then(tarefa, tarefa);
    fila = resultado.catch(() => {});
    return resultado;
  };

  return {
    listar: () => catalogo.listar(),

    /**
 * What the app warning shows: links related to the server and the newest version.
 */
    async publicos() {
      const lista = (await catalogo.listar()).sort((a, b) => ORDEM.get(a.sistema) - ORDEM.get(b.sistema) || a.rotulo.localeCompare(b.rotulo));
      const versao = lista.map((i) => i.versao).sort(compararVersoes).at(-1) ?? null;
      return {
        versao,
        links: lista.map((i) => ({ id: i.id, sistema: i.sistema, rotulo: i.rotulo, url: `/baixar/${i.id}/${encodeURIComponent(i.nome)}` })),
      };
    },

    /**
 * `tamanhoDeclarado` (the Content-Length) lets MinIO send in small chunks.
 */
    async salvar(fluxo, { sistema, rotulo, versao, nome, tamanhoDeclarado }) {
      if (!SISTEMAS.includes(sistema)) throw invalido(`Sistema inválido (use ${SISTEMAS.join(", ")}).`);
      const rotuloLimpo = String(rotulo ?? "").trim().slice(0, 40);
      if (!rotuloLimpo) throw invalido("Informe o rótulo (ex.: Linux (.deb)).");
      if (!VERSAO.test(String(versao ?? ""))) throw invalido("Versão inválida (ex.: 1.4.3).");
      const nomeLimpo = limparNome(nome);

      return serial(async () => {
        // The hash passes through the stream as it heads to storage: the
        // file never stays in memory in its entirety.
        const hash = createHash("sha256");
        const medir = new Transform({
          transform(pedaco, _codificacao, seguir) {
            hash.update(pedaco);
            seguir(null, pedaco);
          },
        });
        fluxo.once?.("error", (erro) => medir.destroy(erro));
        let guardado;
        try {
          guardado = await armazenamento.salvar(fluxo.pipe(medir), maxBytes, tamanhoDeclarado);
        } catch (erro) {
          if (erro instanceof ArquivoGrandeDemais) throw new ErroDeInstalador("grande-demais", "Arquivo maior que o limite.");
          throw erro;
        }
        const entrada = { id: guardado.id, sistema, rotulo: rotuloLimpo, versao, nome: nomeLimpo, tamanho: guardado.tamanho, sha256: hash.digest("hex"), enviadoEm: agora() };
        // The same label is the same seat: the new replaces the old.
        const antigos = (await catalogo.listar()).filter((i) => i.sistema === sistema && i.rotulo === rotuloLimpo);
        await catalogo.inserir(entrada);
        await catalogo.remover(antigos.map((i) => i.id).filter((id) => id !== entrada.id));
        for (const antigo of antigos) if (antigo.id !== entrada.id) await armazenamento.apagar(antigo.id);
        return entrada;
      });
    },

    apagar(id) {
      return serial(async () => {
        if (!(await catalogo.listar()).some((i) => i.id === id)) return false;
        await catalogo.remover([id]);
        await armazenamento.apagar(id);
        return true;
      });
    },

    /**
 * The reading stream, or null if the id does not exist.
 */
    async abrir(id) {
      const entrada = (await catalogo.listar()).find((i) => i.id === id);
      if (!entrada) return null;
      try {
        const { fluxo } = await armazenamento.abrir(id);
        return { entrada, fluxo };
      } catch {
        return null;
      }
    },
  };
}
