// Matriz de cobertura: toda rota HTTP e toda mensagem WebSocket tem uma
// política declarada aqui. O que não estiver na matriz é negado — e a suíte de
// testes percorre estas mesmas listas, então uma rota nova sem política falha.
//
// `permissao` só vale no modo servidor; no modo local o comportamento é o de
// sempre (autenticado por socket.name, sem cargos).
import { pode } from "./cargos.js";

export const ROTAS_HTTP = [
  { metodo: "GET", padrao: /^\/api\/downloads$/, acesso: "publico" },
  // Bots: o token do bot (`Authorization: Bot vtb_…`) vale como credencial. A
  // sessão curta é o que o SDK usa depois do primeiro par.
  { metodo: "GET", padrao: /^\/api\/bots\/gateway$/, acesso: "bot" },
  { metodo: "POST", padrao: /^\/api\/bots\/session$/, acesso: "bot" },
  { metodo: "GET", padrao: /^\/api\/bots\/me$/, acesso: "bot" },
  {
    metodo: "GET",
    padrao: /^\/api\/bots\/channels\/[A-Za-z0-9_-]{1,8}\/messages$/,
    acesso: "bot",
  },
  {
    metodo: "POST",
    padrao: /^\/api\/bots\/channels\/[A-Za-z0-9_-]{1,8}\/messages$/,
    acesso: "bot",
  },
  { metodo: "DELETE", padrao: /^\/api\/bots\/messages\/[\w-]+$/, acesso: "bot" },
  // Webhook: o segredo na URL é a credencial (não há header de bot aqui).
  {
    metodo: "POST",
    padrao: /^\/api\/bots\/webhook\/[A-Za-z0-9_-]{20,}$/,
    acesso: "publico",
  },
  { metodo: "POST", padrao: /^\/chat\/arquivos$/, acesso: "jwt" },
  { metodo: "GET", padrao: /^\/chat\/arquivos\/[^/]+$/, acesso: "assinatura" },
  { metodo: "POST", padrao: /^\/efeitos$/, acesso: "jwt" },
  { metodo: "GET", padrao: /^\/efeitos\/[^/]+$/, acesso: "publico" },
  { metodo: "GET", padrao: /^\/baixar\/[^/]+\/[^/]+$/, acesso: "publico" },
];

/**
 * Decide o que fazer com um pedido HTTP antes de qualquer módulo.
 * - `inexistente`: 404 JSON (nunca devolver o index do SPA em /api).
 * - `modulo`: o módulo daquele prefixo responde (e devolve 404 se não for dele).
 * - `publico`/`jwt`/`assinatura`: documentado na matriz.
 */
export function politicaHttp(metodo, pathname) {
  if (
    pathname === "/api" ||
    (pathname.startsWith("/api/") &&
      pathname !== "/api/downloads" &&
      !pathname.startsWith("/api/bots/"))
  )
    return { acesso: "inexistente" };
  for (const rota of ROTAS_HTTP)
    if (rota.metodo === metodo && rota.padrao.test(pathname)) return rota;
  // Prefixo nosso, caminho desconhecido: quem responde 404 é o módulo (ele
  // conhece as rotas de verdade).
  if (pathname.startsWith("/api/bots/")) return { acesso: "modulo" };
  if (pathname.startsWith("/chat/") || pathname.startsWith("/efeitos"))
    return { acesso: "modulo" };
  return { acesso: "publico" };
}

export const MENSAGENS = {
  // Handshake e medição: públicas de propósito.
  cliente: { acesso: "publico" },
  eco: { acesso: "publico" },
  pong: { acesso: "publico" },

  // Entrada. Rate limit fica no serviço, não aqui.
  register: { acesso: "publico" },
  login: { acesso: "publico" },
  guest: { acesso: "publico" },
  autenticar: { acesso: "publico" },
  renovar: { acesso: "publico" },
  "google:desafio": { acesso: "publico" },
  "login:google": { acesso: "publico" },
  retomar: { acesso: "publico" },
  logout: { acesso: "autenticado" },

  // Identidade da própria conta: o nick e o login. Só a própria pessoa mexe —
  // não há alvo na mensagem, o servidor usa a conta do socket.
  "conta:exibicao": { acesso: "autenticado" },
  "conta:usuario": { acesso: "autenticado" },
  "conta:idioma": { acesso: "autenticado" },

  // Salas e mídia.
  "create-room": { acesso: "autenticado" },
  "join-room": { acesso: "autenticado" },
  "leave-room": { acesso: "autenticado" },
  presence: { acesso: "autenticado" },
  // Clique num botão do card de um bot: a sala e o botão são checados no
  // servidor, que é quem conhece a sala e o estado do bot.
  "bot:acao": { acesso: "autenticado" },
  // Comandos dos bots do canal: só quem vê a sala pergunta (checado no server).
  "sala:comandos": { acesso: "autenticado" },
  signal: { acesso: "autenticado" },
  shake: { acesso: "autenticado" },

  // Permissões por sala. A matriz só exige identidade: quem pode mudar uma
  // sala depende da sala (Dono, Administrador, `gerenciar_salas` ou criador),
  // e essa checagem fica no servidor, que conhece o mapa de salas.
  "sala:permissoes": { acesso: "autenticado" },
  "sala:permissao": { acesso: "autenticado" },
  "sala:herdar": { acesso: "autenticado" },
  // Permissões de grupo: só Dono/Administrador, checado no servidor.
  "sala:grupo:permissoes": { acesso: "autenticado" },
  "sala:grupo:permissao": { acesso: "autenticado" },
  "sala:apagar": { acesso: "autenticado" },
  "sala:abrir": { acesso: "autenticado" },
  // Grupos da barra lateral: leitura para quem está logado; a escrita depende
  // do perfil (Dono/Administrador), checada no servidor.
  "sala:grupos": { acesso: "autenticado" },
  "sala:grupos:salvar": { acesso: "autenticado" },
  // Quem enxerga o canal: a checagem de acesso fica no servidor, que conhece as
  // exceções da sala.
  "sala:pessoas": { acesso: "autenticado" },

  // Chat.
  "chat:historico": { acesso: "autenticado" },
  "chat:espiar": { acesso: "autenticado" },
  "chat:parar-de-espiar": { acesso: "autenticado" },
  "chat:enviar": { acesso: "autenticado" },
  "chat:fixar": { acesso: "autenticado", permissoes: ["moderar_chat"] },
  "chat:apagar": { acesso: "autenticado" },

  // Efeitos.
  "efeito:listar": { acesso: "autenticado" },
  "efeito:tocar": { acesso: "autenticado" },
  "efeito:remover": {
    acesso: "autenticado",
    permissoes: ["gerenciar_efeitos"],
  },

  // Cargos e membros.
  "cargo:listar": { acesso: "autenticado" },
  "cargo:criar": { acesso: "autenticado", permissoes: ["gerenciar_cargos"] },
  "cargo:editar": { acesso: "autenticado", permissoes: ["gerenciar_cargos"] },
  "cargo:remover": { acesso: "autenticado", permissoes: ["gerenciar_cargos"] },
  "cargo:reordenar": {
    acesso: "autenticado",
    permissoes: ["gerenciar_cargos"],
  },
  "membro:listar": {
    acesso: "autenticado",
    permissoes: ["gerenciar_cargos", "gerenciar_membros"],
  },
  "membro:cargos": {
    acesso: "autenticado",
    permissoes: ["gerenciar_cargos", "gerenciar_membros"],
  },
  "membro:atribuir": {
    acesso: "autenticado",
    permissoes: ["gerenciar_membros"],
  },
  "membro:retirar": {
    acesso: "autenticado",
    permissoes: ["gerenciar_membros"],
  },
};

export const ROTAS_CONHECIDAS = ROTAS_HTTP;
export const MENSAGENS_CONHECIDAS = Object.keys(MENSAGENS);

/**
 * Guarda central do WebSocket. Devolve `{ negado, mensagem }`; quem chama só
 * envia o erro. Autenticação é por identidade do socket, já estabelecida no
 * login — não se revalida JWT a cada mensagem.
 */
export function autorizarMensagem(socket, mensagem, { contas = null } = {}) {
  const regra = MENSAGENS[String(mensagem?.type ?? "")];
  if (!regra)
    return { negado: true, mensagem: "Não entendi essa mensagem." };
  if (regra.acesso === "publico") return { negado: false };
  if (!socket?.name)
    return {
      negado: true,
      mensagem: "Entre com um nome antes de usar as salas.",
    };
  if (contas && regra.permissoes?.length) {
    const perfil = socket.conta;
    const permitido =
      perfil &&
      (perfil.dono ||
        perfil.permissoes?.includes("administrador") ||
        regra.permissoes.some((chave) => pode(perfil.permissoes, chave)));
    if (!permitido)
      return {
        negado: true,
        mensagem: "Você não tem permissão para isso.",
      };
  }
  return { negado: false };
}
