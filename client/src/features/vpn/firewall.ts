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

const MODES = new Set<FirewallMode>(["all", "games", "block", "custom"]);

export function parseFirewall(profile: string): ParsedFirewall {
  const text = String(profile ?? "").trim().toLowerCase();
  if (MODES.has(text as FirewallMode) && text !== "custom")
    return { mode: text as FirewallMode, rules: [], icmp: false };

  const body = text.startsWith("custom:")
    ? text.slice("custom:".length)
    : text;
  const rules: FirewallRuleRow[] = [];
  let icmp = false;
  for (const piece of body.split(",")) {
    const item = piece.trim();
    if (!item) continue;
    if (item === "icmp") {
      icmp = true;
      continue;
    }
    const parts = /^(tcp|udp):(\d+)(?:-(\d+))?$/.exec(item);
    if (!parts) continue;
    rules.push({
      protocol: parts[1] as "tcp" | "udp",
      start: parts[2] ?? "",
      end: parts[3] ?? "",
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

  const parts: string[] = [];
  for (const row of rules) {
    const start = row.start.trim();
    const end = row.end.trim();
    if (!start && !end) continue;
    if (!start) return null;

    const port = Number(start);
    const last = end ? Number(end) : port;
    if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
    if (!Number.isInteger(last) || last < 1 || last > 65535) return null;
    if (port > last) return null;

    const protocols: ("tcp" | "udp")[] =
      row.protocol === "both" ? ["tcp", "udp"] : [row.protocol];
    for (const protocol of protocols)
      parts.push(
        `${protocol}:${port === last ? port : `${port}-${last}`}`,
      );
  }
  if (icmp) parts.push("icmp");
  return `custom:${parts.join(",")}`;
}

interface PortRange {
  start: number;
  end: number;
}

function rangeOfRule(rule: FirewallRuleRow): PortRange | null {
  const start = Number(rule.start.trim());
  const endText = rule.end.trim();
  const end = !endText || endText === "=" ? start : Number(endText);
  if (!Number.isInteger(start) || start < 1 || start > 65535) return null;
  if (!Number.isInteger(end) || end < 1 || end > 65535 || start > end)
    return null;
  return { start: start, end: end };
}

function ruleCoversPort(rule: FirewallRuleRow, port: number): boolean {
  const range = rangeOfRule(rule);
  return Boolean(
    range && range.start <= port && port <= range.end,
  );
}

function protocolCoversTcp(protocol: FirewallRuleRow["protocol"]): boolean {
  return protocol !== "udp";
}

function protocolCoversUdp(protocol: FirewallRuleRow["protocol"]): boolean {
  return protocol !== "tcp";
}

function ruleForRange(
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
export function appCovered(
  rules: FirewallRuleRow[],
  app: { ports: { port: number; tcp: boolean; udp: boolean }[] },
): boolean {
  return app.ports.every(
    (entrada) =>
      (!entrada.tcp || portAllowed(rules, entrada.port, true)) &&
      (!entrada.udp || portAllowed(rules, entrada.port, false)),
  );
}

function portAllowed(
  rules: FirewallRuleRow[],
  port: number,
  tcp: boolean,
): boolean {
  return rules.some(
    (rule) =>
      ruleCoversPort(rule, port) &&
      (tcp ? protocolCoversTcp(rule.protocol) : protocolCoversUdp(rule.protocol)),
  );
}

/**
 * Ports of a listening app become individual rules at the top of the table.
 * Protocols already covered by an existing row (or by another port of the same
 * app) are skipped, exactly like the Nuuvia GUI's app picker.
 */
export function addAppPorts(
  rules: FirewallRuleRow[],
  app: { ports: { port: number; tcp: boolean; udp: boolean }[] },
): FirewallRuleRow[] {
  const batch: FirewallRuleRow[] = [];
  for (const entrada of app.ports) {
    let needsTcp = entrada.tcp;
    let needsUdp = entrada.udp;
    for (const rule of [...rules, ...batch]) {
      if (!ruleCoversPort(rule, entrada.port)) continue;
      if (rule.protocol === "both") {
        needsTcp = false;
        needsUdp = false;
      } else if (rule.protocol === "tcp") needsTcp = false;
      else needsUdp = false;
    }
    if (!needsTcp && !needsUdp) continue;
    batch.push({
      protocol: needsTcp && needsUdp ? "both" : needsTcp ? "tcp" : "udp",
      start: String(entrada.port),
      end: "",
    });
  }
  batch.sort((a, b) => Number(a.start) - Number(b.start));
  return [...batch, ...rules];
}

/** Removes the app's ports, splitting ranges so the remaining ports keep theirs. */
export function removeAppPorts(
  rules: FirewallRuleRow[],
  app: { ports: { port: number; tcp: boolean; udp: boolean }[] },
): FirewallRuleRow[] {
  let atuais = rules;
  for (const entrada of app.ports)
    atuais = removePort(atuais, entrada.port, entrada.tcp, entrada.udp);
  return atuais;
}

function removePort(
  rules: FirewallRuleRow[],
  port: number,
  tcp: boolean,
  udp: boolean,
): FirewallRuleRow[] {
  const result: FirewallRuleRow[] = [];
  for (const rule of rules) {
    const range = rangeOfRule(rule);
    if (!range) {
      result.push(rule);
      continue;
    }
    if (port < range.start || port > range.end) {
      result.push(rule);
      continue;
    }

    let keepTcp = protocolCoversTcp(rule.protocol);
    let keepUdp = protocolCoversUdp(rule.protocol);
    if (tcp) keepTcp = false;
    if (udp) keepUdp = false;

    if (range.start < port)
      result.push(
        ruleForRange(range.start, port - 1, rule.protocol),
      );
    if (keepTcp || keepUdp)
      result.push(
        ruleForRange(
          port,
          port,
          keepTcp && keepUdp ? "both" : keepTcp ? "tcp" : "udp",
        ),
      );
    if (port < range.end)
      result.push(
        ruleForRange(port + 1, range.end, rule.protocol),
      );
  }
  return result;
}


export interface AppGroup {
  process: string;
  pids: number[];
  ports: VpnAppPort[];
}

/**
 * One row per process name, not per PID: several VS Code/Electron processes
 * listening on different ports are the same app for the person choosing what
 * to allow. Ports are merged and sorted.
 */
export function groupApps(apps: VpnApp[]): AppGroup[] {
  const map = new Map<
    string,
    { process: string; pids: Set<number>; ports: Map<number, VpnAppPort> }
  >();

  for (const app of apps) {
    const name = app.process.trim() || `PID ${app.pid}`;
    const key = name.toLowerCase();
    let group = map.get(key);
    if (!group) {
      group = { process: name, pids: new Set(), ports: new Map() };
      map.set(key, group);
    }
    group.pids.add(app.pid);
    for (const port of app.ports) {
      const current = group.ports.get(port.port);
      if (!current) group.ports.set(port.port, { ...port });
      else {
        current.tcp = current.tcp || port.tcp;
        current.udp = current.udp || port.udp;
      }
    }
  }

  return [...map.values()]
    .map((group) => ({
      process: group.process,
      pids: [...group.pids].sort((a, b) => a - b),
      ports: [...group.ports.values()].sort((a, b) => a.port - b.port),
    }))
    .sort((a, b) => a.process.localeCompare(b.process));
}

/** Ports of one protocol as compact ranges: ["19132", "25565-25567"]. */
export function portRanges(
  ports: VpnAppPort[],
  protocol: "tcp" | "udp",
): string[] {
  const list = [
    ...new Set(ports.filter((port) => port[protocol]).map((p) => p.port)),
  ].sort((a, b) => a - b);
  const ranges: string[] = [];
  let index = 0;
  while (index < list.length) {
    const start = list[index]!;
    let end = start;
    while (index + 1 < list.length && list[index + 1] === end + 1) {
      index += 1;
      end = list[index]!;
    }
    ranges.push(start === end ? String(start) : `${start}-${end}`);
    index += 1;
  }
  return ranges;
}
