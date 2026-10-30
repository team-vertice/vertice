import { beforeEach, describe, expect, it } from "vitest";
import { ARMAZENAMENTO } from "@/config";
import {
  SEM_GRUPO,
  agrupar,
  criarGrupo,
  encaixarNovas,
  layoutPadrao,
  lerLayout,
  moverDeGrupo,
  moverGrupo,
  moverGrupoNaLista,
  moverNaLista,
  moverSala,
  removerGrupo,
  renomearGrupo,
  salvarLayout,
  type RoomLayout,
} from "./layout";

const salas = [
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
    expect(lerLayout()).toBeNull();
    localStorage.setItem(ARMAZENAMENTO.gruposDasSalas, "{não é json");
    expect(lerLayout()).toBeNull();
    localStorage.setItem(ARMAZENAMENTO.gruposDasSalas, JSON.stringify({ grupos: "x" }));
    expect(lerLayout()).toBeNull();
  });

  it("writes and rereads the local cache, cleaning what is not useful", () => {
    salvarLayout({ grupos: LAYOUT.grupos, soltas: ["MURAL"] });
    expect(lerLayout()).toEqual({
      grupos: [
        { id: "g1", nome: "Voz", salas: ["PATIO", "ESTUDIO"] },
        { id: "g2", nome: "Texto", salas: ["MURAL"] },
      ],
      soltas: ["MURAL"],
    });

    localStorage.setItem(
      ARMAZENAMENTO.gruposDasSalas,
      JSON.stringify({
        grupos: [
          { id: "g1", nome: "  Voz  ", salas: ["PATIO", 3, "ESTUDIO"], recolhido: 1 },
          { id: "g1", nome: "repetido", salas: [] },
          { id: SEM_GRUPO, nome: "Sem grupo", salas: ["X"] },
        ],
        soltas: "nada",
      }),
    );
    const lido = lerLayout();
    expect(lido?.grupos).toHaveLength(2);
    expect(lido?.grupos[0]).toMatchObject({
      id: "g1",
      nome: "Voz",
      salas: ["PATIO", "ESTUDIO"],
    });
    expect(lido?.grupos[1]?.id).not.toBe(SEM_GRUPO);
    expect(lido?.soltas).toEqual([]);
  });

  it("primeira abertura cria os dois grupos, respeitando a ordem antiga", () => {
    localStorage.setItem(
      ARMAZENAMENTO.ordemDasSalas,
      JSON.stringify({ voz: ["ESTUDIO"], texto: ["MURAL"] }),
    );
    const padrao = layoutPadrao(salas);
    expect(padrao.grupos.map((group) => group.nome)).toEqual([
      "Salas de voz",
      "Canais de texto",
    ]);
    expect(padrao.grupos[0]?.salas).toEqual(["ESTUDIO", "PATIO"]);
    expect(padrao.grupos[1]?.salas).toEqual(["MURAL"]);
    expect(padrao.soltas).toEqual([]);
  });

  it("new room joins No group; nothing new, the layout is the same object", () => {
    const comNova = encaixarNovas(LAYOUT, [...salas, { code: "NOVA" }]);
    expect(comNova.soltas).toEqual(["NOVA"]);
    expect(encaixarNovas(comNova, [...salas, { code: "NOVA" }])).toBe(comNova);
  });

  it("groups in saved order and ignores code that no longer exists", () => {
    const { grupos, soltas } = agrupar(
      { ...LAYOUT, soltas: ["MURAL", "SUMIU"] },
      salas,
    );
    expect(grupos[0]?.itens.map((item) => item.code)).toEqual(["PATIO", "ESTUDIO"]);
    // MURAL is already in a group: it does not appear twice.
    expect(grupos[1]?.itens.map((item) => item.code)).toEqual(["MURAL"]);
    expect(soltas).toEqual([]);
  });

  it("moveRoom changes group, enters before the other and does not repeat work", () => {
    const misturado = moverSala(LAYOUT, "MURAL", "g1", "PATIO");
    expect(misturado.grupos[0]?.salas).toEqual(["MURAL", "PATIO", "ESTUDIO"]);
    expect(misturado.grupos[1]?.salas).toEqual([]);
    expect(moverSala(misturado, "MURAL", "g1", "PATIO")).toBe(misturado);

    const fim = moverSala(LAYOUT, "PATIO", "g2");
    expect(fim.grupos[1]?.salas).toEqual(["MURAL", "PATIO"]);

    const solta = moverSala(LAYOUT, "MURAL", SEM_GRUPO);
    expect(solta.soltas).toEqual(["MURAL"]);
    expect(solta.grupos[1]?.salas).toEqual([]);
  });

  it("moverNaLista sobe e desce dentro do grupo, respeitando as pontas", () => {
    expect(moverNaLista(LAYOUT, "ESTUDIO", -1).grupos[0]?.salas).toEqual([
      "ESTUDIO",
      "PATIO",
    ]);
    expect(moverNaLista(LAYOUT, "PATIO", -1)).toBe(LAYOUT);
    expect(moverNaLista(LAYOUT, "ESTUDIO", 1)).toBe(LAYOUT);
  });

  it("moveDeGrupo takes you to the neighboring group and to No group", () => {
    expect(moverDeGrupo(LAYOUT, "PATIO", 1).grupos[1]?.salas).toEqual(["MURAL", "PATIO"]);
    expect(moverDeGrupo(LAYOUT, "MURAL", -1).grupos[0]?.salas).toEqual([
      "PATIO",
      "ESTUDIO",
      "MURAL",
    ]);
    const paraSoltas = moverDeGrupo(LAYOUT, "MURAL", 1);
    expect(paraSoltas.soltas).toEqual(["MURAL"]);
  });

  it("create, rename and remove groups without losing rooms", () => {
    const criado = criarGrupo(LAYOUT, "Música");
    const newItem = criado.grupos[2];
    expect(newItem?.nome).toBe("Música");
    expect(newItem?.salas).toEqual([]);

    const renomeado = renomearGrupo(criado, newItem!.id, "  Shows  ");
    expect(renomeado.grupos[2]?.nome).toBe("Shows");
    expect(renomearGrupo(renomeado, newItem!.id, "   ").grupos[2]?.nome).toBe("Shows");

    const removido = removerGrupo(LAYOUT, "g1");
    expect(removido.grupos.map((group) => group.id)).toEqual(["g2"]);
    expect(removido.soltas).toEqual(["PATIO", "ESTUDIO"]);
    expect(removerGrupo(LAYOUT, "nao-existe")).toBe(LAYOUT);
  });

  it("moveGroup changes the order of categories without moving rooms", () => {
    const comTres = criarGrupo(LAYOUT, "Música");
    const [g1, g2, g3] = comTres.grupos;

    // To the end (no reference).
    expect(moverGrupo(comTres, g1!.id).grupos.map((group) => group.id)).toEqual([
      g2!.id,
      g3!.id,
      g1!.id,
    ]);
    // Before another group.
    expect(moverGrupo(comTres, g3!.id, g1!.id).grupos.map((group) => group.id)).toEqual([
      g3!.id,
      g1!.id,
      g2!.id,
    ]);
    // The rooms follow within each group.
    const movido = moverGrupo(comTres, g2!.id, g1!.id);
    expect(movido.grupos[0]?.salas).toEqual(comTres.grupos[1]?.salas);
    expect(moverGrupo(comTres, "nao-existe", g1!.id)).toBe(comTres);
  });

  it("moveGrupoNaLista moves up and down one role, stopping at the ends", () => {
    const comTres = criarGrupo(LAYOUT, "Música");
    const [g1, g2, g3] = comTres.grupos;

    expect(moverGrupoNaLista(comTres, g2!.id, -1).grupos.map((group) => group.id)).toEqual([
      g2!.id,
      g1!.id,
      g3!.id,
    ]);
    expect(moverGrupoNaLista(comTres, g2!.id, 1).grupos.map((group) => group.id)).toEqual([
      g1!.id,
      g3!.id,
      g2!.id,
    ]);
    // It's already at the tip: nothing changes (and the same object comes back, without re-rendering).
    expect(moverGrupoNaLista(comTres, g1!.id, -1)).toBe(comTres);
    expect(moverGrupoNaLista(comTres, g3!.id, 1)).toBe(comTres);
  });
});
