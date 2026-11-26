import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fromEnglish, toEnglish } from "./protocol-english.js";

const catalog = [
  { chave: "acessar", rotulo: "Ver", descricao: "Ver a sala", categoria: "geral" },
];

describe("English room wire", () => {
  it("keeps the room context-specific names", () => {
    const wire = toEnglish({
      type: "rooms",
      rooms: [
        {
          code: "PATIO",
          name: "Pátio",
          tipo: "voz",
          protegida: true,
          podeApagar: true,
          podeFixar: true,
          podeGerenciarRede: true,
          participantes: [
            { id: "p1", name: "Ana", usuario: "ana", contaId: "a1", dono: false },
          ],
        },
      ],
    });
    const room = wire.rooms[0];
    assert.equal(room.roomName, "Pátio");
    assert.equal(room.kind, "voice");
    assert.equal(room.protected, true);
    assert.equal(room.canDeleteMessages, true);
    assert.equal(room.canPin, true);
    assert.equal(room.canManageNetwork, true);
    assert.equal(room.participants[0].userName, "ana");
    assert.equal(room.participants[0].displayName, "Ana");
    assert.equal(room.participants[0].accountId, "a1");
  });

  it("translates group layout and exception tables", () => {
    const wire = toEnglish({
      type: "sala:grupos",
      podeEditar: true,
      layout: {
        grupos: [
          {
            id: "g1",
            nome: "Salas",
            salas: ["PATIO"],
            permissoes: { "@all": { acessar: "permitir" } },
          },
        ],
        soltas: ["MURAL"],
      },
    });
    assert.equal(wire.type, "room:groups");
    assert.equal(wire.canEdit, true);
    assert.equal(wire.podeEditar, undefined);
    assert.deepEqual(wire.layout, {
      groups: [
        {
          id: "g1",
          groupName: "Salas",
          rooms: ["PATIO"],
          permissions: { "@all": { acessar: "permitir" } },
        },
      ],
      loose: ["MURAL"],
    });
  });

  it("translates the permissions screen payload", () => {
    const wire = toEnglish({
      type: "sala:permissoes",
      code: "PATIO",
      permanente: false,
      herdaGrupo: true,
      grupo: {
        id: "g1",
        nome: "Salas",
        permissoes: { "@all": { conversar: "negar" } },
      },
      permissoes: { "cargo:dj": { acessar: "permitir" } },
      catalogo: catalog,
      cargos: [{ id: "dj", nome: "DJ", cor: "#fff", posicao: 1, permissoes: [], sistema: false }],
      membros: [{ accountId: "a1", userName: "ana", owner: false }],
    });
    assert.equal(wire.type, "room:permissions");
    assert.equal(wire.permanent, false);
    assert.equal(wire.inheritsGroup, true);
    assert.deepEqual(wire.permissions, { "cargo:dj": { acessar: "permitir" } });
    assert.deepEqual(wire.group.permissions, { "@all": { conversar: "negar" } });
    assert.deepEqual(wire.catalog, [
      { key: "acessar", label: "Ver", description: "Ver a sala", category: "geral" },
    ]);
    assert.equal(wire.roles[0].name, "DJ");
    assert.equal(wire.members[0].userName, "ana");
  });

  it("accepts the opaque permission updates", () => {
    const internal = fromEnglish({
      type: "room:permission",
      code: "PATIO",
      target: "cargo:dj",
      key: "acessar",
      value: "permitir",
    });
    assert.equal(internal.type, "sala:permissao");
    assert.equal(internal.alvo, "cargo:dj");
    assert.equal(internal.chave, "acessar");
    assert.equal(internal.valor, "permitir");

    const groups = fromEnglish({
      type: "room:group:permissions",
      groupId: "g1",
    });
    assert.equal(groups.type, "sala:grupo:permissoes");
    assert.equal(groups.grupoId, "g1");
  });
});

describe("English moderation wire", () => {
  it("accepts the English actions and targets", () => {
    const internal = fromEnglish({
      type: "moderation:user",
      action: "mute",
      target: { id: "p1", accountId: "a1", name: "Ana", tag: "ana" },
      value: false,
      reason: "spam",
    });
    assert.equal(internal.type, "moderacao:usuario");
    assert.equal(internal.acao, "mutar");
    assert.deepEqual(internal.alvo, { id: "p1", contaId: "a1", tag: "ana", nome: "Ana" });
    assert.equal(internal.valor, false);
    assert.equal(internal.motivo, "spam");
  });

  it("announces the state and the result in English", () => {
    assert.deepEqual(toEnglish({ type: "moderacao:estado", mudo: true, surdo: false }), {
      type: "moderation:state",
      muted: true,
      deafened: false,
    });
    assert.deepEqual(
      toEnglish({
        type: "moderacao:resultado",
        acao: "banir",
        ok: true,
        alvo: "Ana",
        alvoTipo: "tag",
        valor: true,
        removidas: 2,
        efeitos: 1,
      }),
      {
        type: "moderation:result",
        action: "ban",
        ok: true,
        target: "Ana",
        targetType: "tag",
        value: true,
        removed: 2,
        effects: 1,
      },
    );
  });
});

describe("English effects and roles", () => {
  it("uses text/createdAt and the canonical role name", () => {
    const list = toEnglish({
      type: "efeito:lista",
      efeitos: [
        {
          id: "e1",
          texto: "oi",
          icone: "🎉",
          autor: "ana",
          mime: "audio/ogg",
          criadoEm: 10,
        },
      ],
    });
    assert.deepEqual(list.effects[0], {
      id: "e1",
      icon: "🎉",
      author: "ana",
      mime: "audio/ogg",
      text: "oi",
      createdAt: 10,
    });
    assert.equal(list.efeitos, undefined);

    const roles = toEnglish({
      type: "cargo:lista",
      cargos: [{ id: "dj", nome: "DJ", cor: "#fff", posicao: 1, permissoes: [], sistema: false }],
      meuCargoMaximo: 1,
    });
    assert.equal(roles.roles[0].name, "DJ");
    assert.equal(roles.roles[0].roleName, undefined);
  });

  it("announces new and played effects in English", () => {
    assert.deepEqual(
      toEnglish({
        type: "efeito:novo",
        efeito: { id: "e1", texto: "oi", icone: "🎉", autor: "ana", mime: "x", criadoEm: 1 },
      }),
      {
        type: "effect:new",
        effect: {
          id: "e1",
          icon: "🎉",
          author: "ana",
          mime: "x",
          text: "oi",
          createdAt: 1,
        },
      },
    );
    assert.deepEqual(
      toEnglish({ type: "efeito:tocou", from: "p1", id: "e1", icone: "🎉", texto: "oi" }),
      { type: "effect:played", from: "p1", id: "e1", icon: "🎉", text: "oi" },
    );
  });
});
