// When this server is "published". The presence of DATABASE_URL (Postgres) is the
// automatic signal: this is what the docker-compose stack uses in production. The desktop
// and tests pass explicit `auth` so they never depend on the environment.
//
// VERTICE_AUTH makes override: "local" turns off persistent accounts even with
// Postgres; "server" even connects in SQLite (useful for approval).
const MODES = new Set(["local", "servidor", "server"]);
const normalizeMode = (mode) => (mode === "server" ? "servidor" : mode);

export function accountMode(env = process.env, option) {
  if (MODES.has(option)) return normalizeMode(option);
  if (MODES.has(env.VERTICE_AUTH)) return normalizeMode(env.VERTICE_AUTH);
  return env.DATABASE_URL ? "servidor" : "local";
}

const numberValue = (raw, defaultValue) => {
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : defaultValue;
};

/**
 * Days between username changes. Zero is a truth value here — either
 * say "you can always change" —, then it doesn't go through `numero`, which discards the
 * zero. Anything that is not a number returns to the default.
 */
const daysValue = (raw, defaultValue) => {
  if (raw === undefined || raw === null || raw === "") return defaultValue;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : defaultValue;
};

/**
 * Everything the accounts module needs to know, resolved once at startup.
 */
export function accountsConfig(env = process.env, option) {
  return {
    mode: accountMode(env, option),
    secret: env.VERTICE_JWT_SEGREDO || null,
    googleClientId: env.GOOGLE_CLIENT_ID || null,
    guests: env.VERTICE_CONVIDADOS !== "0",
    minPassword: numberValue(env.VERTICE_SENHA_MINIMA, 8),
    accessMinutes: numberValue(env.VERTICE_ACESSO_MIN, 15),
    refreshDays: numberValue(env.VERTICE_REFRESH_DIAS, 30),
    guestHours: numberValue(env.VERTICE_CONVIDADO_HORAS, 12),
    // `0` releases the exchange at any time; without the variable, every 30 days.
    usernameChangeDays: daysValue(env.VERTICE_TROCAR_USUARIO_DIAS, 30),
    initialOwner: (env.VERTICE_DONO || "").trim().toLowerCase() || null,
  };
}
