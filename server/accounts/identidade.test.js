// Nome de exibição e troca de nome de usuário pela interface pública do módulo
// de contas. Banco SQLite em memória, relógio controlado e conexões falsas:
// nada aqui depende do servidor HTTP/WebSocket.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import { criarContas } from "./index.js";
import {
  chaveDeExibicao,
  diasAte,
  limparExibicao,
  proximaTrocaDeUsuario,
} from "./identidade.js";

const SEGREDO = "teste-de-segredo-com-mais-de-32-caracteres";
const DIA = 86_400_000;

let pasta;
let modulo;
// Relógio do teste: o prazo da troca de login é contado em dias, e esperar de
// verdade não é opção.
let relogio = Date.UTC(2026, 0, 10, 12);
const sockets = [];

function socket(name, ip = "127.0.0.1") {
  const s = { id: name, ip, name: null, caixa: [], readyState: 1 };
  sockets.push(s);
  return s;
}

const ultima = (s, tipo) =>
  [...s.caixa].reverse().find((message) => message.type === tipo);
const erros = (s) => s.caixa.filter((message) => message.type === "conta:erro");

async function enviar(s, message) {
  const tratou = await modulo.aoMensagem(s, message);
  assert.equal(tratou, true, `mensagem não tratada: ${message.type}`);
  return s.caixa.at(-1);
}

async function registrar(name, ip) {
  const s = socket(name, ip);
  await enviar(s, {
    type: "register",
    username: name,
    password: "senha-boa-123",
  });
  return s;
}

before(async () => {
  pasta = await mkdtemp(join(tmpdir(), "vertice-identidade-"));
  modulo = await criarContas({
    conexoes: {
      enviar: (s, message) => s.caixa.push(message),
      todos: () => sockets.filter((s) => s.name),
      aoDeslogar: () => {},
      // Aviso de que o nome mudou: o servidor corrige sala e listas.
      aoTrocarNome: (s) => {
        s.trocado = (s.trocado ?? 0) + 1;
      },
    },
    dados: pasta,
    arquivoDoBanco: ":memory:",
    segredo: SEGREDO,
    senhaMinima: 8,
    agora: () => relogio,
  });
});

after(async () => {
  await modulo.encerrar();
  await rm(pasta, { recursive: true, force: true });
});

describe("regras do nome de exibição", () => {
  it("limpa espaços e controles, e recusa o que não é nome", () => {
    assert.equal(limparExibicao("  Marina    Costa "), "Marina Costa");
    assert.equal(limparExibicao("João_Dev.2"), "João_Dev.2");
    assert.equal(limparExibicao("m"), null, "curto demais");
    assert.equal(limparExibicao("Ana 🎧"), null, "emoji não combina com @");
    assert.equal(limparExibicao("<script>"), null);
    assert.equal(limparExibicao(null), null);
  });

  it("compara sem diferenciar maiúscula de minúscula", () => {
    assert.equal(chaveDeExibicao("Marina Costa"), "marina costa");
  });

  it("o prazo da troca de login vem da última troca", () => {
    const now = Date.UTC(2026, 0, 10);
    // Quem nunca trocou pode escolher de novo na primeira vez.
    assert.equal(
      proximaTrocaDeUsuario(
        { criada_em: now - 10 * DIA, usuario_trocado_em: null },
        { dias: 30, agora: now },
      ),
      null,
    );
    assert.equal(
      proximaTrocaDeUsuario(
        { usuario_trocado_em: now - 10 * DIA },
        { dias: 30, agora: now },
      ),
      now + 20 * DIA,
    );
    assert.equal(
      proximaTrocaDeUsuario({ usuario_trocado_em: now }, { dias: 0, agora: now }),
      null,
    );
    assert.equal(
      proximaTrocaDeUsuario(
        { usuario_trocado_em: now - 31 * DIA },
        { dias: 30, agora: now },
      ),
      null,
      "já passou do prazo",
    );
    assert.equal(diasAte(now + 20 * DIA, now), 20);
    assert.equal(diasAte(null, now), 0);
  });
});


describe("nome de exibição", () => {
  it("vira o nome que os outros veem, sem mexer no login", async () => {
    const marina = await registrar("marina", "10.0.0.1");
    const perfilInicial = ultima(marina, "auth").perfil;
    assert.equal(perfilInicial.exibicao, "marina", "sem nick, vale o login");

    await enviar(marina, { type: "conta:exibicao", exibicao: "Marina Costa" });

    const perfil = ultima(marina, "conta:perfil").perfil;
    assert.equal(perfil.exibicao, "Marina Costa");
    assert.equal(perfil.usuario, "marina", "o login continua o mesmo");
    assert.equal(marina.name, "Marina Costa", "o socket assina com o nick");
    assert.equal(marina.trocado, 1, "o servidor foi avisado para corrigir as listas");
  });

  it("nome inválido é recusado com o motivo", async () => {
    const bia = await registrar("bia", "10.0.0.2");
    await enviar(bia, { type: "conta:exibicao", exibicao: "b" });
    const error = erros(bia).at(-1);
    assert.equal(error.origem, "conta:exibicao");
    assert.match(error.message, /2 a 20 caracteres/);
    assert.equal(bia.name, "bia", "nada mudou");
  });

  it("não repete o nick nem o login de outra conta", async () => {
    const caio = await registrar("caio", "10.0.0.3");
    // "Marina Costa" já é o nick de marina; "bia" é o login de bia.
    await enviar(caio, { type: "conta:exibicao", exibicao: "marina costa" });
    assert.match(erros(caio).at(-1).message, /alguém com esse nome/i);

    await enviar(caio, { type: "conta:exibicao", exibicao: "Bia" });
    assert.match(erros(caio).at(-1).message, /login de outra conta/i);
  });

  it("o nick de uma conta reserva o nome para convidado", async () => {
    const visita = socket("visita", "10.0.0.4");
    await enviar(visita, { type: "guest", name: "marina costa" });
    const error = ultima(visita, "auth-error");
    assert.ok(error, "o convidado foi recusado");
    assert.match(error.message, /exibição de uma conta/i);
  });
});


describe("troca de nome de usuário", () => {
  it("pede a senha atual e troca o login dentro do prazo", async () => {
    const ana = await registrar("ana", "10.0.1.1");
    const acesso = ultima(ana, "auth").acesso;

    await enviar(ana, { type: "conta:usuario", usuario: "ana-nova" });
    assert.match(erros(ana).at(-1).message, /informe sua senha/i);

    await enviar(ana, {
      type: "conta:usuario",
      usuario: "ana-nova",
      senha: "senha-errada",
    });
    assert.match(erros(ana).at(-1).message, /senha incorreta/i);

    await enviar(ana, {
      type: "conta:usuario",
      usuario: "ana-nova",
      senha: "senha-boa-123",
    });
    const perfil = ultima(ana, "conta:perfil").perfil;
    assert.equal(perfil.usuario, "ana-nova");
    assert.equal(perfil.exibicao, "ana-nova", "sem nick, o nome segue o login");
    assert.equal(ana.name, "ana-nova");

    // Renomear não derruba a sessão: o dono da sessão continua o mesmo.
    assert.equal(await modulo.socketPorAcesso(acesso), ana);
  });

  it("respeita o intervalo configurado e registra a data da troca", async () => {
    const dora = await registrar("dora", "10.0.1.2");
    await enviar(dora, {
      type: "conta:usuario",
      usuario: "dora-2",
      senha: "senha-boa-123",
    });
    assert.equal(ultima(dora, "conta:perfil").perfil.usuario, "dora-2");

    await enviar(dora, {
      type: "conta:usuario",
      usuario: "dora-3",
      senha: "senha-boa-123",
    });
    const error = erros(dora).at(-1);
    assert.equal(error.codigo, "espera");
    assert.match(error.message, /30 dias/);

    // O prazo aparece no perfil: a tela mostra quando a troca volta.
    const perfil = ultima(dora, "conta:perfil").perfil;
    assert.equal(perfil.troca.dias, 30);
    assert.ok(perfil.troca.proximaEm > relogio);
    assert.equal(perfil.troca.faltamDias, 30);

    relogio += 31 * DIA;
    await enviar(dora, {
      type: "conta:usuario",
      usuario: "dora-3",
      senha: "senha-boa-123",
    });
    assert.equal(ultima(dora, "conta:perfil").perfil.usuario, "dora-3");
  });

  it("recusa login repetido e nome de exibição de outra conta", async () => {
    // Um nick sem espaço cabe num login: é justamente aí que a ambiguidade
    // apareceria.
    const caio = sockets.find((s) => s.id === "caio");
    await enviar(caio, { type: "conta:exibicao", exibicao: "CaioSilva" });

    const edu = await registrar("edu", "10.0.1.3");
    await enviar(edu, {
      type: "conta:usuario",
      usuario: "marina",
      senha: "senha-boa-123",
    });
    assert.match(erros(edu).at(-1).message, /já existe nesta instância/i);

    await enviar(edu, {
      type: "conta:usuario",
      usuario: "caiosilva",
      senha: "senha-boa-123",
    });
    assert.match(erros(edu).at(-1).message, /como exibição/i);
  });

  it("sem intervalo configurado (0 dias), troca quando quiser", async () => {
    const outraPasta = await mkdtemp(join(tmpdir(), "vertice-identidade-livre-"));
    const livre = await criarContas({
      conexoes: {
        enviar: (s, message) => s.caixa.push(message),
        todos: () => [],
        aoDeslogar: () => {},
      },
      dados: outraPasta,
      arquivoDoBanco: ":memory:",
      segredo: SEGREDO,
      senhaMinima: 8,
      trocaDeUsuarioDias: 0,
      agora: () => relogio,
    });
    try {
      const fio = socket("fio", "10.0.1.9");
      await livre.aoMensagem(fio, {
        type: "register",
        username: "fio",
        password: "senha-boa-123",
      });
      assert.equal(ultima(fio, "auth").perfil.troca.proximaEm, null);
      await livre.aoMensagem(fio, {
        type: "conta:usuario",
        usuario: "fio-2",
        senha: "senha-boa-123",
      });
      await livre.aoMensagem(fio, {
        type: "conta:usuario",
        usuario: "fio-3",
        senha: "senha-boa-123",
      });
      assert.equal(ultima(fio, "conta:perfil").perfil.usuario, "fio-3");
    } finally {
      await livre.encerrar();
      await rm(outraPasta, { recursive: true, force: true });
    }
  });
});
