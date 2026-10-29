// Permissions per room, Discord style: the room starts open, and roles and accounts may gain
// exceptions. Pure module — does not know database, socket or HTTP, so that's what the rule
// tests exercise.
//
// Precedence, from weakest to strongest:
//
// 1. room standard (open: can)
// 2. exception of @all
//   3. cargos da pessoa — o "permitir" de um cargo vence o "negar" de outro
// 4. exception of the account itself, which is due for the rest
//
// Owner and Administrator ignore everything: exception of room not locking who manages it
// outside the server itself.
//
// Guest has no account or roles, so only the @all line reaches him — that's exactly the rule
// "guests only enter where @all leaves".
export const ALVO_TODOS = "@all";

export const PERMISSOES_DE_SALA = [
  {
    chave: "acessar",
    rotulo: "Acessar a sala",
    descricao: "Ver a sala na lista, entrar na chamada e ler o chat.",
  },
  {
    chave: "conversar",
    rotulo: "Enviar mensagens",
    descricao: "Escrever e mandar arquivos no chat desta sala.",
  },
];

export const CHAVES_DE_SALA = PERMISSOES_DE_SALA.map((item) => item.chave);

/**
 * Absent = inherits. There is no third value: it avoids an impossible state.
 */
export const VALORES_DE_PERMISSAO = ["permitir", "negar"];

export const alvoDeCargo = (id) => `cargo:${id}`;
export const alvoDeConta = (id) => `conta:${id}`;

/**
 * "allow" | "deny" | null (inherit); anything else is "inherited".
 */
export function lerValor(bruto) {
  return VALORES_DE_PERMISSAO.includes(bruto) ? bruto : null;
}

/**
 * Acceptable target: @all, role:<id> or account:<id>.
 */
export function alvoValido(bruto) {
  const alvo = String(bruto ?? "");
  if (alvo === ALVO_TODOS) return true;
  return /^cargo:[A-Za-z0-9_-]{1,64}$/.test(alvo) || /^conta:[A-Za-z0-9_-]{1,64}$/.test(alvo);
}

/**
 * Leave only what makes sense: known targets, catalog keys and values
 * allow/deny. Exception without any key disappears instead of turning `{}` in the database
 * room memory.
 */
export function limparPermissoesDeSala(bruto) {
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) return {};
  const clean = {};
  for (const [alvo, valores] of Object.entries(bruto)) {
    if (!alvoValido(alvo)) continue;
    if (!valores || typeof valores !== "object" || Array.isArray(valores)) continue;
    const excecoes = {};
    for (const key of CHAVES_DE_SALA) {
      const value = lerValor(valores[key]);
      if (value) excecoes[key] = value;
    }
    if (Object.keys(excecoes).length > 0) clean[alvo] = excecoes;
  }
  return clean;
}

export function valorDoAlvo(permissions, alvo, key) {
  return lerValor(permissions?.[alvo]?.[key]);
}

/**
 * Resolves a room permission for a profile. `perfil` is the same object as
 * the server stores it at `socket.conta`; without a profile, no one enters.
 */
export function podeNaSala(perfil, permissions, key) {
  if (!perfil || !CHAVES_DE_SALA.includes(key)) return false;
  // Neither does the bot: whoever decides what it achieves is its token (the list of panel
  // channels), not the room exception. It’s the same freedom as the Owner — without this,
  // every room with `@all: negar` would need a line `conta:<idDoBot>` just for the bot to
  // work.
  if (perfil.bot) return true;
  // Owner and Administrator are not locked due to room exception.
  if (perfil.dono) return true;
  if ((perfil.permissoes ?? []).includes("administrador")) return true;

  // Room open by default: only an explicit exception closes it.
  let permitido = true;

  const deTodos = valorDoAlvo(permissions, ALVO_TODOS, key);
  if (deTodos) permitido = deTodos === "permitir";

  // Among roles, "allow" beats "deny": two roles, one releases and the other closes, and the
  // person continues to be able to — this is what leaves the room free for a role even with
  // @all closed.
  let algumPermitiu = false;
  let algumNegou = false;
  for (const role of perfil.cargos ?? []) {
    const value = valorDoAlvo(permissions, alvoDeCargo(role.id), key);
    if (value === "permitir") algumPermitiu = true;
    else if (value === "negar") algumNegou = true;
  }
  if (algumPermitiu) permitido = true;
  else if (algumNegou) permitido = false;

  // The exception of the account itself is the last word.
  if (perfil.id) {
    const daConta = valorDoAlvo(permissions, alvoDeConta(perfil.id), key);
    if (daConta) permitido = daConta === "permitir";
  }

  return permitido;
}

/**
 * What the interface needs to design the room: each key already resolved.
 */
export function permissoesResolvidas(perfil, permissions) {
  return Object.fromEntries(
    CHAVES_DE_SALA.map((key) => [key, podeNaSala(perfil, permissions, key)]),
  );
}
