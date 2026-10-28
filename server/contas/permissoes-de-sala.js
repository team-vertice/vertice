// Permissões por sala, no estilo do Discord: a sala nasce aberta, e cargos e
// contas podem ganhar exceções. Módulo puro — não conhece banco, socket nem
// HTTP, então é o que os testes de regra exercitam.
//
// Precedência, da mais fraca para a mais forte:
//
//   1. padrão da sala (aberta: pode)
//   2. exceção de @all
//   3. cargos da pessoa — o "permitir" de um cargo vence o "negar" de outro
//   4. exceção da própria conta, que vence o resto
//
// Dono e Administrador passam por cima de tudo: exceção de sala não tranca
// quem administra fora do próprio servidor.
//
// Convidado não tem conta nem cargos, então só a linha de @all o alcança — é
// exatamente a regra "convidado entra só onde @all deixa".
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

/** Ausente = herda. Não existe terceiro valor: evita estado impossível. */
export const VALORES_DE_PERMISSAO = ["permitir", "negar"];

export const alvoDeCargo = (id) => `cargo:${id}`;
export const alvoDeConta = (id) => `conta:${id}`;

/** "permitir" | "negar" | null (herda); qualquer outra coisa é "herda". */
export function lerValor(bruto) {
  return VALORES_DE_PERMISSAO.includes(bruto) ? bruto : null;
}

/** Alvo aceitável: @all, cargo:<id> ou conta:<id>. */
export function alvoValido(bruto) {
  const alvo = String(bruto ?? "");
  if (alvo === ALVO_TODOS) return true;
  return /^cargo:[A-Za-z0-9_-]{1,64}$/.test(alvo) || /^conta:[A-Za-z0-9_-]{1,64}$/.test(alvo);
}

/**
 * Deixa só o que faz sentido: alvos conhecidos, chaves do catálogo e valores
 * permitir/negar. Exceção sem nenhuma chave some em vez de virar `{}` no banco
 * de memória da sala.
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
 * Resolve uma permissão de sala para um perfil. `perfil` é o mesmo objeto que
 * o servidor guarda em `socket.conta`; sem perfil, ninguém entra.
 */
export function podeNaSala(perfil, permissions, key) {
  if (!perfil || !CHAVES_DE_SALA.includes(key)) return false;
  // Bot também não: quem decide o que ele alcança é o token dele (a lista de
  // canais do painel), e não a exceção da sala. É a mesma liberdade do Dono —
  // sem isso, toda sala com `@all: negar` precisaria de uma linha
  // `conta:<idDoBot>` só para o bot funcionar.
  if (perfil.bot) return true;
  // Dono e Administrador não são trancados por exceção de sala.
  if (perfil.dono) return true;
  if ((perfil.permissoes ?? []).includes("administrador")) return true;

  // Sala aberta por padrão: só uma exceção explícita fecha.
  let permitido = true;

  const deTodos = valorDoAlvo(permissions, ALVO_TODOS, key);
  if (deTodos) permitido = deTodos === "permitir";

  // Entre cargos, "permitir" vence "negar": dois cargos, um libera e outro
  // fecha, e a pessoa continua podendo — é o que deixa a sala liberada para
  // um cargo mesmo com @all fechado.
  let algumPermitiu = false;
  let algumNegou = false;
  for (const role of perfil.cargos ?? []) {
    const value = valorDoAlvo(permissions, alvoDeCargo(role.id), key);
    if (value === "permitir") algumPermitiu = true;
    else if (value === "negar") algumNegou = true;
  }
  if (algumPermitiu) permitido = true;
  else if (algumNegou) permitido = false;

  // A exceção da própria conta é a última palavra.
  if (perfil.id) {
    const daConta = valorDoAlvo(permissions, alvoDeConta(perfil.id), key);
    if (daConta) permitido = daConta === "permitir";
  }

  return permitido;
}

/** O que a interface precisa para desenhar a sala: cada chave já resolvida. */
export function permissoesResolvidas(perfil, permissions) {
  return Object.fromEntries(
    CHAVES_DE_SALA.map((key) => [key, podeNaSala(perfil, permissions, key)]),
  );
}
