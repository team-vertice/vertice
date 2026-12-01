// Auto-update for the Linux .deb installation.
//
// electron-updater only replaces AppImages. For .deb we do the simplest safe
// flow: read the official latest-linux.yml, download the newest .deb, verify
// SHA-512, and ask the system (pkexec/polkit) to install it. The app never sees
// the password. Like the AppImage/Windows updater, this feed is the official
// release channel, not the server the person is connected to.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { chmod, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { officialUpdateUrl, OFFICIAL_UPDATE_URL } from "./update-source.js";

const DEFAULT_INTERVAL = 4 * 60 * 60 * 1000;
const INITIAL_WAIT = 2500;

export function compareVersions(a, b) {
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
function packageFromFeed(text) {
  const body = String(text ?? "");
  // electron-builder writes unquoted scalars; older feeds and tests may quote
  // them. Both are valid YAML, so the parser accepts either.
  const version = /^version:\s*["']?([^"'\s]+)["']?\s*$/m.exec(body)?.[1];
  const deb = /-\s*url:\s*["']?([^"'\r\n]+\.deb)["']?\s*\r?\n\s*sha512:\s*["']?([^"'\r\n]+)["']?/i.exec(
    body,
  );
  if (!version || !deb) return null;
  return { version, url: deb[1], sha512: deb[2] };
}

/**
 * @param {object} options
 * @param {import("electron").App} options.app
 * @param {string} [options.tempDir]
 * @param {Function} [options.fetch]
 * @param {Function} [options.spawn]
 * @param {Function} [options.onChange]
 */
export function createDebUpdater({
  app,
  onChange = () => {},
  fetch: fetchFeed = globalThis.fetch,
  spawn: run = spawn,
  tempDir = app.getPath("temp"),
  interval = DEFAULT_INTERVAL,
  initialWait = INITIAL_WAIT,
  arch = process.arch,
  openTerminal = true,
}) {
  let state = {
    estado: "indisponivel",
    motivo: "sem-feed",
    versaoAtual: app.getVersion(),
  };
  const channel =
    arch === "arm64" ? "latest-linux-arm64.yml" : "latest-linux.yml";
  let timer = null;
  let inicial = null;
  let busy = false;
  let file = null;

  const publish = (mudanca) => {
    state = { ...state, ...mudanca };
    onChange(state);
    return state;
  };

  const stop = () => {
    if (timer) clearInterval(timer);
    if (inicial) clearTimeout(inicial);
    timer = null;
    inicial = null;
  };

  const check = async () => {
    if (busy) return state;
    if (
      state.estado === "baixando" ||
      state.estado === "instalando" ||
      state.estado === "pronta"
    )
      return state;
    busy = true;
    publish({ estado: "verificando", erro: undefined });
    try {
      const response = await fetchFeed(officialUpdateUrl(channel), {
        cache: "no-store",
      });
      if (response.status === 404)
        return publish({
          estado: "indisponivel",
          motivo: "sem-feed",
          erro: undefined,
        });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const pkg = packageFromFeed(await response.text());
      if (!pkg)
        return publish({
          estado: "indisponivel",
          motivo: "sem-feed",
          erro: undefined,
        });
      if (compareVersions(pkg.version, app.getVersion()) <= 0)
        return publish({
          estado: "atualizada",
          versao: pkg.version,
          erro: undefined,
        });

      publish({
        estado: "disponivel",
        versao: pkg.version,
        percentual: 0,
        motivo: "deb",
        erro: undefined,
      });
      const url = /^https?:\/\//i.test(pkg.url)
        ? pkg.url
        : new URL(pkg.url, `${OFFICIAL_UPDATE_URL}/`).href;
      const download = await fetchFeed(url, { cache: "no-store" });
      if (!download.ok) throw new Error(`HTTP ${download.status}`);
      publish({ estado: "baixando", percentual: 0 });
      const bytes = Buffer.from(await download.arrayBuffer());
      if (!pkg.sha512)
        throw new Error("The server did not publish the package SHA-512 hash.");
      const hash = createHash("sha512").update(bytes).digest("base64");
      if (hash !== pkg.sha512)
        throw new Error("The downloaded image does not match the published hash.");
      await mkdir(tempDir, { recursive: true });
      file = join(
        tempDir,
        `vertice-${pkg.version}-${Date.now()}.deb`,
      );
      await writeFile(file, bytes);
      publish({
        estado: "pronta",
        versao: pkg.version,
        percentual: 100,
        motivo: "deb",
        erro: undefined,
      });
    } catch (error) {
      publish({ estado: "erro", erro: String(error?.message || error) });
    } finally {
      busy = false;
    }
    return state;
  };

  const runProcess = (command, args, options = {}) =>
    new Promise((resolve) => {
      let detail = "";
      let finished = false;
      const finalize = (result) => {
        if (finished) return;
        finished = true;
        resolve(result);
      };
      let child;
      try {
        child = run(command, args, {
          stdio: ["ignore", "ignore", "pipe"],
          ...options,
        });
      } catch (error) {
        finalize({ error: String(error.message) });
        return;
      }
      child.stderr?.on("data", (chunk) => {
        detail += String(chunk);
        if (detail.length > 4000) detail = detail.slice(-4000);
      });
      child.on("error", (error) => {
        finalize({
          error:
            error?.code === "ENOENT"
              ? `${command} not found.`
              : String(error.message),
        });
      });
      child.on("exit", (code) => {
        finalize({ code, detail: detail.trim() });
      });
    });

  /**
   * pkexec needs the setuid bit; some installations lose it after an update.
   * sudo with a graphical askpass is the fallback: the password goes straight
   * to sudo, never through the app.
   */
  const createPasswordPrompt = async () => {
    const script = join(tempDir, `vertice-askpass-${Date.now()}.sh`);
    await writeFile(
      script,
      `#!/bin/sh
if command -v zenity >/dev/null 2>&1; then
  exec zenity --password --title="Vértice"
fi
if command -v yad >/dev/null 2>&1; then
  exec yad --title="Vértice" --entry --hide-text --text="Senha do administrador para atualizar o Vértice"
fi
if command -v kdialog >/dev/null 2>&1; then
  exec kdialog --password "Senha do administrador para atualizar o Vértice"
fi
if command -v qarma >/dev/null 2>&1; then
  exec qarma --password "Senha do administrador para atualizar o Vértice"
fi
if command -v Xdialog >/dev/null 2>&1; then
  exec Xdialog --stdout --password "Senha do administrador para atualizar o Vértice"
fi
if command -v ssh-askpass >/dev/null 2>&1; then
  exec ssh-askpass "Senha do administrador para atualizar o Vértice"
fi
if command -v lxqt-openssh-askpass >/dev/null 2>&1; then
  exec lxqt-openssh-askpass "Senha do administrador para atualizar o Vértice"
fi
if command -v ksshaskpass >/dev/null 2>&1; then
  exec ksshaskpass "Senha do administrador para atualizar o Vértice"
fi
if command -v mate-ssh-askpass >/dev/null 2>&1; then
  exec mate-ssh-askpass "Senha do administrador para atualizar o Vértice"
fi
if command -v systemd-ask-password >/dev/null 2>&1; then
  exec systemd-ask-password --no-tty "Senha do administrador para atualizar o Vértice"
fi
exit 1
`,
      { mode: 0o700 },
    );
    await chmod(script, 0o700);
    return script;
  };

  const installWithPassword = async () => {
    let script;
    try {
      script = await createPasswordPrompt();
    } catch (error) {
      return { error: String(error?.message || error) };
    }
    try {
      return await runProcess(
        "sudo",
        ["-A", "apt-get", "install", "-y", file],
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

  const shellQuote = (value) =>
    `'${String(value).replace(/'/g, `'"'"'`)}'`;

  const spawnDetached = (command, args) =>
    new Promise((resolve) => {
      let child;
      try {
        child = run(command, args, { detached: true, stdio: "ignore" });
      } catch {
        resolve(false);
        return;
      }
      child.once("error", () => resolve(false));
      child.once("spawn", () => {
        child.unref?.();
        resolve(true);
      });
    });

  /**
   * Last resort: open a terminal where sudo can ask for the password on the
   * tty. It keeps the password out of the app and works on systems where
   * pkexec is not setuid and no graphical askpass is installed.
   */
  const installInTerminal = async () => {
    const command = `sudo apt-get install -y ${shellQuote(file)}`;
    const candidates = [
      ["x-terminal-emulator", ["-e", "sudo", "apt-get", "install", "-y", file]],
      ["gnome-terminal", ["--", "sudo", "apt-get", "install", "-y", file]],
      ["konsole", ["-e", "sudo", "apt-get", "install", "-y", file]],
      ["xfce4-terminal", ["-e", command]],
      ["mate-terminal", ["--", "sudo", "apt-get", "install", "-y", file]],
      ["lxterminal", ["-e", command]],
      ["kitty", ["sudo", "apt-get", "install", "-y", file]],
      ["alacritty", ["-e", "sudo", "apt-get", "install", "-y", file]],
      ["foot", ["sudo", "apt-get", "install", "-y", file]],
      ["xterm", ["-e", "sudo", "apt-get", "install", "-y", file]],
    ];
    for (const [terminal, args] of candidates) {
      if (await spawnDetached(terminal, args)) return true;
    }
    return false;
  };

  const installedVersion = () =>
    new Promise((resolve) => {
      let child;
      try {
        child = run(
          "dpkg-query",
          ["-W", "-f=${Version}", "vertice-voice"],
          { stdio: ["ignore", "pipe", "ignore"] },
        );
      } catch {
        resolve(null);
        return;
      }
      let output = "";
      child.stdout?.on("data", (chunk) => {
        output += String(chunk);
      });
      child.once("error", () => resolve(null));
      child.once("exit", (code) =>
        resolve(code === 0 ? output.trim() : null),
      );
    });

  const waitForInstalledVersion = async (target) => {
    const deadline = Date.now() + 5 * 60_000;
    while (Date.now() < deadline) {
      if ((await installedVersion()) === target) return true;
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    return false;
  };

  const finish = () => {
    publish({ estado: "pronta", percentual: 100 });
    app.relaunch();
    app.exit(0);
    return { ok: true };
  };

  const install = async () => {
    if (state.estado !== "pronta" || !file)
      return { error: "No update ready to install." };
    publish({ estado: "instalando", erro: undefined });

    // 1. No prompt: a cached sudo ticket or a passwordless sudo rule makes
    // this succeed silently. This is the preferred path.
    const silent = await runProcess("sudo", [
      "-n",
      "apt-get",
      "install",
      "-y",
      file,
    ]);
    if (silent.code === 0) return finish();

    // 2. pkexec asks through the desktop's polkit agent.
    const elevated = await runProcess("pkexec", [
      "apt-get",
      "install",
      "-y",
      file,
    ]);
    if (elevated.code === 0) return finish();

    const detail = elevated.detail ?? "";
    const error = elevated.error ?? "";
    const missingSetuid = /must be setuid root/i.test(`${detail}\n${error}`);
    const missingPkexec = /pkexec not found/i.test(error);

    if (missingSetuid || missingPkexec) {
      // 3. sudo with a graphical askpass (zenity, kdialog, yad, etc.).
      const alternative = await installWithPassword();
      if (alternative.code === 0) return finish();
      if (/cancel|not authorized|authentication/i.test(alternative.detail ?? "")) {
        publish({ estado: "erro", erro: "Authorization cancelled." });
        return { error: "Authorization cancelled." };
      }

      // 4. Last resort: a terminal where sudo can ask on the tty, then wait
      // for dpkg to finish before restarting the app.
      if (openTerminal && (await installInTerminal())) {
        if (await waitForInstalledVersion(state.versao)) return finish();
        const message =
          "The installer was opened in a terminal, but the installation did not finish in time.";
        publish({ estado: "erro", erro: message });
        return { error: message };
      }

      const reason = missingPkexec
        ? "pkexec not found"
        : "pkexec is not configured as setuid root";
      const message = `${reason}. Install manually: sudo apt-get install -y "${file}"`;
      publish({ estado: "erro", erro: message });
      return { error: message };
    }

    if (error) {
      publish({ estado: "erro", erro: error });
      return { error: error };
    }

    const message = /cancel|not authorized|authentication/i.test(detail)
      ? "Authorization cancelled."
      : detail || `Could not install (code ${elevated.code}).`;
    publish({ estado: "erro", erro: message });
    return { error: message };
  };

  const start = () => {
    if (timer) return state;
    inicial = setTimeout(() => {
      inicial = null;
      void check();
    }, initialWait);
    timer = setInterval(() => void check(), interval);
    return state;
  };

  return { status: () => state, start, check, install, stop };
}
