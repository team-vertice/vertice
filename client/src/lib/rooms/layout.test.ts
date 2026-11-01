import { beforeEach, describe, expect, it } from "vitest";
import { STORAGE } from "@/config";
import {
  NO_GROUP,
  groupRooms,
  createGroup,
  fitNewRooms,
  defaultLayout,
  readLayout,
  moveFromGroup,
  moveGroup,
  moveGroupInList,
  moveInList,
  moveRoom,
  removeGroup,
  renameGroup,
  saveLayout,
  type RoomLayout,
} from "./layout";

const rooms = [
  { code: "PATIO", tipo: "voz" as const },
  { code: "ESTUDIO", tipo: "voz" as const },
  { code: "MURAL", tipo: "texto" as const },
];

const LAYOUT: RoomLayout = {
  grupos: [
    { id: "g1", nome: "Voz", salas: ["PATIO", "ESTUDIO"] },
    { id: "g2", nome: "Texto", salas: ["MURAL"] },
  ],
  soltas: [],
};

describe("room layout", () => {
  beforeEach(() => localStorage.clear());

  it("without anything saved, there is no layout — the first list of rooms is put together", () => {
    expect(readLayout()).toBeNull();
    localStorage.setItem(STORAGE.gruposDasSalas, "{não é json");
    expect(readLayout()).toBeNull();
    localStorage.setItem(STORAGE.gruposDasSalas, JSON.stringify({ grupos: "x" }));
    expect(readLayout()).toBeNull();
  });

  it("writes and rereads the local cache, cleaning what is not useful", () => {
    saveLayout({ grupos: LAYOUT.grupos, soltas: ["MURAL"] });
    expect(readLayout()).toEqual({
      grupos: [
        { id: "g1", nome: "Voz", salas: ["PATIO", "ESTUDIO"] },
        { id: "g2", nome: "Texto", salas: ["MURAL"] },
      ],
      soltas: ["MURAL"],
    });

    localStorage.setItem(
      STORAGE.gruposDasSalas,
      JSON.stringify({
        grupos: [
          { id: "g1", nome: "  Voz  ", salas: ["PATIO", 3, "ESTUDIO"], recolhido: 1 },
          { id: "g1", nome: "repetido", salas: [] },
          { id: NO_GROUP, nome: "Sem grupo", salas: ["X"] },
        ],
        soltas: "nada",
      }),
    );
    const lido = readLayout();
    expect(lido?.grupos).toHaveLength(2);
    expect(lido?.grupos[0]).toMatchObject({
      id: "g1",
      nome: "Voz",
      salas: ["PATIO", "ESTUDIO"],
    });
    expect(lido?.grupos[1]?.id).not.toBe(NO_GROUP);
    expect(lido?.soltas).toEqual([]);
  });

  it("primeira abertura cria os dois grupos, respeitando a ordem antiga", () => {
    localStorage.setItem(
      STORAGE.ordemDasSalas,
      JSON.stringify({ voz: ["ESTUDIO"], texto: ["MURAL"] }),
    );
    const padrao = defaultLayout(rooms);
    expect(padrao.grupos.map((group) => group.nome)).toEqual([
      "Salas de voz",
      "Canais de texto",
    ]);
    expect(padrao.grupos[0]?.salas).toEqual(["ESTUDIO", "PATIO"]);
    expect(padrao.grupos[1]?.salas).toEqual(["MURAL"]);
    expect(padrao.soltas).toEqual([]);
  });

  it("new room joins No group; nothing new, the layout is the same object", () => {
    const comNova = fitNewRooms(LAYOUT, [...rooms, { code: "NOVA" }]);
    expect(comNova.soltas).toEqual(["NOVA"]);
    expect(fitNewRooms(comNova, [...rooms, { code: "NOVA" }])).toBe(comNova);
  });

  it("groups in saved order and ignores code that no longer exists", () => {
    const { grupos, soltas } = groupRooms(
      { ...LAYOUT, soltas: ["MURAL", "SUMIU"] },
      rooms,
    );
    expect(grupos[0]?.itens.map((item) => item.code)).toEqual(["PATIO", "ESTUDIO"]);
    // MURAL is already in a group: it does not appear twice.
    expect(grupos[1]?.itens.map((item) => item.code)).toEqual(["MURAL"]);
    expect(soltas).toEqual([]);
  });

  it("moveRoom changes group, enters before the other and does not repeat work", () => {
    const misturado = moveRoom(LAYOUT, "MURAL", "g1", "PATIO");
    expect(misturado.grupos[0]?.salas).toEqual(["MURAL", "PATIO", "ESTUDIO"]);
    expect(misturado.grupos[1]?.salas).toEqual([]);
    expect(moveRoom(misturado, "MURAL", "g1", "PATIO")).toBe(misturado);

    const fim = moveRoom(LAYOUT, "PATIO", "g2");
    expect(fim.grupos[1]?.salas).toEqual(["MURAL", "PATIO"]);

    const solta = moveRoom(LAYOUT, "MURAL", NO_GROUP);
    expect(solta.soltas).toEqual(["MURAL"]);
    expect(solta.grupos[1]?.salas).toEqual([]);
  });

  it("moveInList sobe e desce dentro do grupo, respeitando as pontas", () => {
    expect(moveInList(LAYOUT, "ESTUDIO", -1).grupos[0]?.salas).toEqual([
      "ESTUDIO",
      "PATIO",
    ]);
    expect(moveInList(LAYOUT, "PATIO", -1)).toBe(LAYOUT);
    expect(moveInList(LAYOUT, "ESTUDIO", 1)).toBe(LAYOUT);
  });

  it("moveDeGrupo takes you to the neighboring group and to No group", () => {
    expect(moveFromGroup(LAYOUT, "PATIO", 1).grupos[1]?.salas).toEqual(["MURAL", "PATIO"]);
    expect(moveFromGroup(LAYOUT, "MURAL", -1).grupos[0]?.salas).toEqual([
      "PATIO",
      "ESTUDIO",
      "MURAL",
    ]);
    const paraSoltas = moveFromGroup(LAYOUT, "MURAL", 1);
    expect(paraSoltas.soltas).toEqual(["MURAL"]);
  });

  it("create, rename and remove groups without losing rooms", () => {
    const criado = createGroup(LAYOUT, "Música");
    const newItem = criado.grupos[2];
    expect(newItem?.nome).toBe("Música");
    expect(newItem?.salas).toEqual([]);

    const renomeado = renameGroup(criado, newItem!.id, "  Shows  ");
    expect(renomeado.grupos[2]?.nome).toBe("Shows");
    expect(renameGroup(renomeado, newItem!.id, "   ").grupos[2]?.nome).toBe("Shows");

    const removido = removeGroup(LAYOUT, "g1");
    expect(removido.grupos.map((group) => group.id)).toEqual(["g2"]);
    expect(removido.soltas).toEqual(["PATIO", "ESTUDIO"]);
    expect(removeGroup(LAYOUT, "nao-existe")).toBe(LAYOUT);
  });

  it("moveGroup changes the order of categories without moving rooms", () => {
    const comTres = createGroup(LAYOUT, "Música");
    const [g1, g2, g3] = comTres.grupos;

    // To the end (no reference).
    expect(moveGroup(comTres, g1!.id).grupos.map((group) => group.id)).toEqual([
      g2!.id,
      g3!.id,
      g1!.id,
    ]);
    // Before another group.
    expect(moveGroup(comTres, g3!.id, g1!.id).grupos.map((group) => group.id)).toEqual([
      g3!.id,
      g1!.id,
      g2!.id,
    ]);
    // The rooms follow within each group.
    const movido = moveGroup(comTres, g2!.id, g1!.id);
    expect(movido.grupos[0]?.salas).toEqual(comTres.grupos[1]?.salas);
    expect(moveGroup(comTres, "nao-existe", g1!.id)).toBe(comTres);
  });

  it("moveGrupoNaLista moves up and down one role, stopping at the ends", () => {
    const comTres = createGroup(LAYOUT, "Música");
    const [g1, g2, g3] = comTres.grupos;

    expect(moveGroupInList(comTres, g2!.id, -1).grupos.map((group) => group.id)).toEqual([
      g2!.id,
      g1!.id,
      g3!.id,
    ]);
    expect(moveGroupInList(comTres, g2!.id, 1).grupos.map((group) => group.id)).toEqual([
      g1!.id,
      g3!.id,
      g2!.id,
    ]);
    // It's already at the tip: nothing changes (and the same object comes back, without re-rendering).
    expect(moveGroupInList(comTres, g1!.id, -1)).toBe(comTres);
    expect(moveGroupInList(comTres, g3!.id, 1)).toBe(comTres);
  });
});
