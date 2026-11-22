import type { VpnApp, VpnAppPort } from "@/lib/desktop/bridge";

/**
 * Global VPN firewall policy, in the canonical string the agent understands:
 *
 *   "all" | "games" | "block" | "custom:tcp:25565,udp:19132-19133,icmp"
 *
 * The editor keeps the rows structured; these two functions are the only
 * place that know the wire format (nuvia-core's FirewallProfile).
 */
export type FirewallMode = "all" | "games" | "block" | "custom";
export type FirewallProtocol = "both" | "tcp" | "udp";

export interface FirewallRuleRow {
  protocol: FirewallProtocol;
  start: string;
  end: string;
}

export interface ParsedFirewall {
  mode: FirewallMode;
  rules: FirewallRuleRow[];
  icmp: boolean;
}

const MODOS = new Set<FirewallMode>(["all", "games", "block", "custom"]);

export function parseFirewall(profile: string): ParsedFirewall {
  const texto = String(profile ?? "").trim().toLowerCase();
  if (MODOS.has(texto as FirewallMode) && texto !== "custom")
    return { mode: texto as FirewallMode, rules: [], icmp: false };

  const corpo = texto.startsWith("custom:")
    ? texto.slice("custom:".length)
    : texto;
  const rules: FirewallRuleRow[] = [];
  let icmp = false;
  for (const pedaco of corpo.split(",")) {
    const item = pedaco.trim();
    if (!item) continue;
    if (item === "icmp") {
      icmp = true;
      continue;
    }
    const partes = /^(tcp|udp):(\d+)(?:-(\d+))?$/.exec(item);
    if (!partes) continue;
    rules.push({
      protocol: partes[1] as "tcp" | "udp",
      start: partes[2] ?? "",
      end: partes[3] ?? "",
    });
  }
  return { mode: "custom", rules, icmp };
}

/** null when a row is incomplete or out of range. Empty rows are ignored. */
export function serializeFirewall(
  mode: FirewallMode,
  rules: FirewallRuleRow[],
  icmp: boolean,
): string | null {
  if (mode !== "custom") return mode;

  const partes: string[] = [];
  for (const row of rules) {
    const inicio = row.start.trim();
    const fim = row.end.trim();
    if (!inicio && !fim) continue;
    if (!inicio) return null;

    const porta = Number(inicio);
    const final = fim ? Number(fim) : porta;
    if (!Number.isInteger(porta) || porta < 1 || porta > 65535) return null;
    if (!Number.isInteger(final) || final < 1 || final > 65535) return null;
    if (porta > final) return null;

    const protocolos: ("tcp" | "udp")[] =
      row.protocol === "both" ? ["tcp", "udp"] : [row.protocol];
    for (const protocolo of protocolos)
      partes.push(
        `${protocolo}:${porta === final ? porta : `${porta}-${final}`}`,
      );
  }
  if (icmp) partes.push("icmp");
  return `custom:${partes.join(",")}`;
}

interface IntervaloDePortas {
  start: number;
  end: number;
}

function intervaloDaRegra(regra: FirewallRuleRow): IntervaloDePortas | null {
  const inicio = Number(regra.start.trim());
  const fimTexto = regra.end.trim();
  const fim = !fimTexto || fimTexto === "=" ? inicio : Number(fimTexto);
  if (!Number.isInteger(inicio) || inicio < 1 || inicio > 65535) return null;
  if (!Number.isInteger(fim) || fim < 1 || fim > 65535 || inicio > fim)
    return null;
  return { start: inicio, end: fim };
}

function regraCobrePorta(regra: FirewallRuleRow, porta: number): boolean {
  const intervalo = intervaloDaRegra(regra);
  return Boolean(
    intervalo && intervalo.start <= porta && porta <= intervalo.end,
  );
}

function protocoloCobreTcp(protocolo: FirewallRuleRow["protocol"]): boolean {
  return protocolo !== "udp";
}

function protocoloCobreUdp(protocolo: FirewallRuleRow["protocol"]): boolean {
  return protocolo !== "tcp";
}

function regraDeIntervalo(
  start: number,
  end: number,
  protocol: FirewallRuleRow["protocol"],
): FirewallRuleRow {
  return {
    protocol,
    start: String(start),
    end: start === end ? "" : String(end),
  };
}

/** Whether every TCP/UDP port the app listens on is already allowed. */
export function appCoberto(
  regras: FirewallRuleRow[],
  app: { ports: { port: number; tcp: boolean; udp: boolean }[] },
): boolean {
  return app.ports.every(
    (entrada) =>
      (!entrada.tcp || portaPermitida(regras, entrada.port, true)) &&
      (!entrada.udp || portaPermitida(regras, entrada.port, false)),
  );
}

function portaPermitida(
  regras: FirewallRuleRow[],
  porta: number,
  tcp: boolean,
): boolean {
  return regras.some(
    (regra) =>
      regraCobrePorta(regra, porta) &&
      (tcp ? protocoloCobreTcp(regra.protocol) : protocoloCobreUdp(regra.protocol)),
  );
}

/**
 * Ports of a listening app become individual rules at the top of the table.
 * Protocols already covered by an existing row (or by another port of the same
 * app) are skipped, exactly like the Nuuvia GUI's app picker.
 */
export function adicionarPortasDoApp(
  regras: FirewallRuleRow[],
  app: { ports: { port: number; tcp: boolean; udp: boolean }[] },
): FirewallRuleRow[] {
  const lote: FirewallRuleRow[] = [];
  for (const entrada of app.ports) {
    let precisaTcp = entrada.tcp;
    let precisaUdp = entrada.udp;
    for (const regra of [...regras, ...lote]) {
      if (!regraCobrePorta(regra, entrada.port)) continue;
      if (regra.protocol === "both") {
        precisaTcp = false;
        precisaUdp = false;
      } else if (regra.protocol === "tcp") precisaTcp = false;
      else precisaUdp = false;
    }
    if (!precisaTcp && !precisaUdp) continue;
    lote.push({
      protocol: precisaTcp && precisaUdp ? "both" : precisaTcp ? "tcp" : "udp",
      start: String(entrada.port),
      end: "",
    });
  }
  lote.sort((a, b) => Number(a.start) - Number(b.start));
  return [...lote, ...regras];
}

/** Removes the app's ports, splitting ranges so the remaining ports keep theirs. */
export function removerPortasDoApp(
  regras: FirewallRuleRow[],
  app: { ports: { port: number; tcp: boolean; udp: boolean }[] },
): FirewallRuleRow[] {
  let atuais = regras;
  for (const entrada of app.ports)
    atuais = removerPorta(atuais, entrada.port, entrada.tcp, entrada.udp);
  return atuais;
}

function removerPorta(
  regras: FirewallRuleRow[],
  porta: number,
  tcp: boolean,
  udp: boolean,
): FirewallRuleRow[] {
  const resultado: FirewallRuleRow[] = [];
  for (const regra of regras) {
    const intervalo = intervaloDaRegra(regra);
    if (!intervalo) {
      resultado.push(regra);
      continue;
    }
    if (porta < intervalo.start || porta > intervalo.end) {
      resultado.push(regra);
      continue;
    }

    let manterTcp = protocoloCobreTcp(regra.protocol);
    let manterUdp = protocoloCobreUdp(regra.protocol);
    if (tcp) manterTcp = false;
    if (udp) manterUdp = false;

    if (intervalo.start < porta)
      resultado.push(
        regraDeIntervalo(intervalo.start, porta - 1, regra.protocol),
      );
    if (manterTcp || manterUdp)
      resultado.push(
        regraDeIntervalo(
          porta,
          porta,
          manterTcp && manterUdp ? "both" : manterTcp ? "tcp" : "udp",
        ),
      );
    if (porta < intervalo.end)
      resultado.push(
        regraDeIntervalo(porta + 1, intervalo.end, regra.protocol),
      );
  }
  return resultado;
}


export interface GrupoDeApps {
  process: string;
  pids: number[];
  ports: VpnAppPort[];
}

/**
 * One row per process name, not per PID: several VS Code/Electron processes
 * listening on different ports are the same app for the person choosing what
 * to allow. Ports are merged and sorted.
 */
export function agruparApps(apps: VpnApp[]): GrupoDeApps[] {
  const mapa = new Map<
    string,
    { process: string; pids: Set<number>; ports: Map<number, VpnAppPort> }
  >();

  for (const app of apps) {
    const nome = app.process.trim() || `PID ${app.pid}`;
    const chave = nome.toLowerCase();
    let grupo = mapa.get(chave);
    if (!grupo) {
      grupo = { process: nome, pids: new Set(), ports: new Map() };
      mapa.set(chave, grupo);
    }
    grupo.pids.add(app.pid);
    for (const porta of app.ports) {
      const atual = grupo.ports.get(porta.port);
      if (!atual) grupo.ports.set(porta.port, { ...porta });
      else {
        atual.tcp = atual.tcp || porta.tcp;
        atual.udp = atual.udp || porta.udp;
      }
    }
  }

  return [...mapa.values()]
    .map((grupo) => ({
      process: grupo.process,
      pids: [...grupo.pids].sort((a, b) => a - b),
      ports: [...grupo.ports.values()].sort((a, b) => a.port - b.port),
    }))
    .sort((a, b) => a.process.localeCompare(b.process));
}

/** Ports of one protocol as compact ranges: ["19132", "25565-25567"]. */
export function faixasDePortas(
  ports: VpnAppPort[],
  protocolo: "tcp" | "udp",
): string[] {
  const lista = [
    ...new Set(ports.filter((porta) => porta[protocolo]).map((p) => p.port)),
  ].sort((a, b) => a - b);
  const faixas: string[] = [];
  let indice = 0;
  while (indice < lista.length) {
    const inicio = lista[indice]!;
    let fim = inicio;
    while (indice + 1 < lista.length && lista[indice + 1] === fim + 1) {
      indice += 1;
      fim = lista[indice]!;
    }
    faixas.push(inicio === fim ? String(inicio) : `${inicio}-${fim}`);
    indice += 1;
  }
  return faixas;
}
