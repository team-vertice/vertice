// Auto-update for the Linux .deb installation.
//
// electron-updater only replaces AppImages. For .deb we do the simplest safe
// flow: read /updates/latest-linux.yml, download the newest .deb, verify SHA-512, and ask
// the system (pkexec/polkit) to install it. The app never sees the password.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { chmod, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

const INTERVALO_PADRAO = 4 * 60 * 60 * 1000;
const ESPERA_INICIAL = 2500;

export function compararVersoes(a, b) {
  const parts = (value) =>
    /^(\d+)\.(\d+)\.(\d+)/.exec(String(value ?? ""))?.slice(1).map(Number) ??
    [0, 0, 0];
  const x = parts(a);
  const y = parts(b);
  for (let index = 0; index < 3; index += 1)
    if (x[index] !== y[index]) return x[index] - y[index];
  return 0;
}

/**
 * The feed is the same YAML electron-updater reads. We only need the version
 * and the first .deb entry (url + sha512), so a small parser avoids another
 * dependency.
 */
function pacoteDoFeed(texto) {
  const versao = /^version:\s*"([^"]+)"/m.exec(String(texto ?? ""))?.[1];
  const deb = /-\s*url:\s*"([^"]+\.deb)"\s*\n\s*sha512:\s*"([^"]+)"/i.exec(
    String(texto ?? ""),
  );
  if (!versao || !deb) return null;
  return { versao, url: deb[1], sha512: deb[2] };
}

/**
 * @param {object} options
 * @param {import("electron").App} options.app
 * @param {string} [options.tempDir]
 * @param {Function} [options.fetch]
 * @param {Function} [options.spawn]
 * @param {Function} [options.aoMudar]
 */
export function criarAtualizadorDeb({
  app,
  aoMudar = () => {},
  fetch: buscar = globalThis.fetch,
  spawn: executar = spawn,
  tempDir = app.getPath("temp"),
  intervalo = INTERVALO_PADRAO,
  esperaInicial = ESPERA_INICIAL,
}) {
  let estado = {
    estado: "indisponivel",
    motivo: "sem-feed",
    versaoAtual: app.getVersion(),
  };
  let base = null;
  let relogio = null;
  let inicial = null;
  let ocupado = false;
  let arquivo = null;

  const publicar = (mudanca) => {
    estado = { ...estado, ...mudanca };
    aoMudar(estado);
    return estado;
  };

  const parar = () => {
    if (relogio) clearInterval(relogio);
    if (inicial) clearTimeout(inicial);
    relogio = null;
    inicial = null;
  };

  const verificar = async () => {
    if (!base || ocupado) return estado;
    if (
      estado.estado === "baixando" ||
      estado.estado === "instalando" ||
      estado.estado === "pronta"
    )
      return estado;
    ocupado = true;
    publicar({ estado: "verificando", erro: undefined });
    try {
      const resposta = await buscar(
        new URL("/updates/latest-linux.yml", base).href,
        { cache: "no-store" },
      );
      if (resposta.status === 404)
        return publicar({
          estado: "indisponivel",
          motivo: "sem-feed",
          erro: undefined,
        });
      if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
      const pacote = pacoteDoFeed(await resposta.text());
      if (!pacote)
        return publicar({
          estado: "indisponivel",
          motivo: "sem-feed",
          erro: undefined,
        });
      if (compararVersoes(pacote.versao, app.getVersion()) <= 0)
        return publicar({
          estado: "atualizada",
          versao: pacote.versao,
          erro: undefined,
        });

      publicar({
        estado: "disponivel",
        versao: pacote.versao,
        percentual: 0,
        motivo: "deb",
        erro: undefined,
      });
      const url = new URL(pacote.url, base).href;
      const download = await buscar(url, { cache: "no-store" });
      if (!download.ok) throw new Error(`HTTP ${download.status}`);
      publicar({ estado: "baixando", percentual: 0 });
      const bytes = Buffer.from(await download.arrayBuffer());
      if (!pacote.sha512)
        throw new Error("O servidor não publicou o hash SHA-512 do pacote.");
      const hash = createHash("sha512").update(bytes).digest("base64");
      if (hash !== pacote.sha512)
        throw new Error("A imagem baixada não confere com o hash publicado.");
      await mkdir(tempDir, { recursive: true });
      arquivo = join(
        tempDir,
        `vertice-${pacote.versao}-${Date.now()}.deb`,
      );
      await writeFile(arquivo, bytes);
      publicar({
        estado: "pronta",
        versao: pacote.versao,
        percentual: 100,
        motivo: "deb",
        erro: undefined,
      });
    } catch (error) {
      publicar({ estado: "erro", erro: String(error?.message || error) });
    } finally {
      ocupado = false;
    }
    return estado;
  };

  const executarProcesso = (comando, argumentos, opcoes = {}) =>
    new Promise((resolve) => {
      let detalhe = "";
      let terminou = false;
      const finalizar = (resultado) => {
        if (terminou) return;
        terminou = true;
        resolve(resultado);
      };
      let filho;
      try {
        filho = executar(comando, argumentos, {
          stdio: ["ignore", "ignore", "pipe"],
          ...opcoes,
        });
      } catch (error) {
        finalizar({ erro: String(error.message) });
        return;
      }
      filho.stderr?.on("data", (chunk) => {
        detalhe += String(chunk);
        if (detalhe.length > 4000) detalhe = detalhe.slice(-4000);
      });
      filho.on("error", (error) => {
        finalizar({
          erro:
            error?.code === "ENOENT"
              ? `${comando} não encontrado.`
              : String(error.message),
        });
      });
      filho.on("exit", (codigo) => {
        finalizar({ codigo, detalhe: detalhe.trim() });
      });
    });

  /**
   * pkexec needs the setuid bit; some installations lose it after an update.
   * sudo with a graphical askpass is the fallback: the password goes straight
   * to sudo, never through the app.
   */
  const criarPedidoDeSenha = async () => {
    const script = join(tempDir, `vertice-askpass-${Date.now()}.sh`);
    await writeFile(
      script,
      `#!/bin/sh
if command -v zenity >/dev/null 2>&1; then
  exec zenity --password --title="Vértice"
fi
if command -v kdialog >/dev/null 2>&1; then
  exec kdialog --password "Senha do administrador para atualizar o Vértice"
fi
exit 1
`,
      { mode: 0o700 },
    );
    await chmod(script, 0o700);
    return script;
  };

  const instalarComSenha = async () => {
    let script;
    try {
      script = await criarPedidoDeSenha();
    } catch (error) {
      return { erro: String(error?.message || error) };
    }
    try {
      return await executarProcesso(
        "sudo",
        ["-A", "apt-get", "install", "-y", arquivo],
        {
          env: {
            ...process.env,
            SUDO_ASKPASS: script,
            SUDO_ASKPASS_REQUIRE: "force",
          },
        },
      );
    } finally {
      await rm(script, { force: true }).catch(() => undefined);
    }
  };

  const concluir = () => {
    publicar({ estado: "pronta", percentual: 100 });
    app.relaunch();
    app.exit(0);
    return { ok: true };
  };

  const instalar = async () => {
    if (estado.estado !== "pronta" || !arquivo)
      return { error: "Nenhuma atualização pronta para instalar." };
    publicar({ estado: "instalando", erro: undefined });

    const resultado = await executarProcesso("pkexec", [
      "apt-get",
      "install",
      "-y",
      arquivo,
    ]);
    if (resultado.codigo === 0) return concluir();

    const detalhe = resultado.detalhe ?? "";
    const erro = resultado.erro ?? "";
    const semSetuid = /must be setuid root/i.test(`${detalhe}\n${erro}`);
    const semPkexec = /pkexec não encontrado/i.test(erro);

    if (semSetuid || semPkexec) {
      const alternativa = await instalarComSenha();
      if (alternativa.codigo === 0) return concluir();
      if (/cancel|not authorized|authentication/i.test(alternativa.detalhe ?? "")) {
        publicar({ estado: "erro", erro: "Autorização cancelada." });
        return { error: "Autorização cancelada." };
      }
      const motivo = semPkexec
        ? "pkexec não encontrado"
        : "pkexec não está configurado como setuid root";
      const mensagem = `${motivo}. Instale manualmente: sudo apt-get install -y "${arquivo}"`;
      publicar({ estado: "erro", erro: mensagem });
      return { error: mensagem };
    }

    if (erro) {
      publicar({ estado: "erro", erro });
      return { error: erro };
    }

    const mensagem = /cancel|not authorized|authentication/i.test(detalhe)
      ? "Autorização cancelada."
      : detalhe || `Não consegui instalar (código ${resultado.codigo}).`;
    publicar({ estado: "erro", erro: mensagem });
    return { error: mensagem };
  };

  const iniciar = (origem) => {
    base = origem;
    if (relogio) return estado;
    inicial = setTimeout(() => {
      inicial = null;
      void verificar();
    }, esperaInicial);
    relogio = setInterval(() => void verificar(), intervalo);
    return estado;
  };

  return { status: () => estado, iniciar, verificar, instalar, parar };
}
