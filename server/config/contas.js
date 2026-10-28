// When this server is "published". The presence of DATABASE_URL (Postgres) is the
// automatic signal: this is what the docker-compose stack uses in production. The desktop
// and tests pass explicit `auth` so they never depend on the environment.
//
// VERTICE_AUTH makes override: "local" turns off persistent accounts even with
// Postgres; "server" even connects in SQLite (useful for approval).
const MODOS = new Set(["local", "servidor"]);

export function modoDeContas(env = process.env, opcao) {
  if (MODOS.has(opcao)) return opcao;
  if (MODOS.has(env.VERTICE_AUTH)) return env.VERTICE_AUTH;
  return env.DATABASE_URL ? "servidor" : "local";
}

const numero = (bruto, padrao) => {
  const value = Number(bruto);
  return Number.isFinite(value) && value > 0 ? value : padrao;
};

/**
 * Days between username changes. Zero is a truth value here — either
 * say "you can always change" —, then it doesn't go through `numero`, which discards the
 * zero. Anything that is not a number returns to the default.
 */
const dias = (bruto, padrao) => {
  if (bruto === undefined || bruto === null || bruto === "") return padrao;
  const value = Number(bruto);
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : padrao;
};

/**
 * Everything the accounts module needs to know, resolved once at startup.
 */
export function configuracaoDeContas(env = process.env, opcao) {
  return {
    modo: modoDeContas(env, opcao),
    segredo: env.VERTICE_JWT_SEGREDO || null,
    googleClientId: env.GOOGLE_CLIENT_ID || null,
    convidados: env.VERTICE_CONVIDADOS !== "0",
    senhaMinima: numero(env.VERTICE_SENHA_MINIMA, 8),
    minutosDeAcesso: numero(env.VERTICE_ACESSO_MIN, 15),
    diasDeRefresh: numero(env.VERTICE_REFRESH_DIAS, 30),
    horasDeConvidado: numero(env.VERTICE_CONVIDADO_HORAS, 12),
    // `0` releases the exchange at any time; without the variable, every 30 days.
    trocaDeUsuarioDias: dias(env.VERTICE_TROCAR_USUARIO_DIAS, 30),
    donoInicial: (env.VERTICE_DONO || "").trim().toLowerCase() || null,
  };
}
