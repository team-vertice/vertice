// Quando este servidor é "publicado". A presença de DATABASE_URL (Postgres) é o
// sinal automático: é o que a pilha do docker-compose usa em produção. O desktop
// e os testes passam `auth` explícito para nunca dependerem do ambiente.
//
// VERTICE_AUTH faz override: "local" desliga contas persistentes mesmo com
// Postgres; "servidor" liga mesmo em SQLite (útil para homologação).
const MODOS = new Set(["local", "servidor"]);

export function modoDeContas(env = process.env, opcao) {
  if (MODOS.has(opcao)) return opcao;
  if (MODOS.has(env.VERTICE_AUTH)) return env.VERTICE_AUTH;
  return env.DATABASE_URL ? "servidor" : "local";
}

const numero = (bruto, padrao) => {
  const valor = Number(bruto);
  return Number.isFinite(valor) && valor > 0 ? valor : padrao;
};

/** Tudo o que o módulo de contas precisa saber, resolvido uma vez na partida. */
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
    donoInicial: (env.VERTICE_DONO || "").trim().toLowerCase() || null,
  };
}
