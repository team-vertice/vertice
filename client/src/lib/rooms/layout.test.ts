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
  { code: "PATIO", kind: "voice" as const },
  { code: "ESTUDIO", kind: "voice" as const },
  { code: "MURAL", kind: "text" as const },
];

const LAYOUT: RoomLayout = {
  groups: [
    { id: "g1", groupName: "Voz", rooms: ["PATIO", "ESTUDIO"] },
    { id: "g2", groupName: "Texto", rooms: ["MURAL"] },
  ],
  loose: [],
};

describe("room layout", () => {
  beforeEach(() => localStorage.clear());

  it("without anything saved, there is no layout — the first list of rooms is put together", () => {
    expect(readLayout()).toBeNull();
    localStorage.setItem(STORAGE.roomGroups, "{não é json");
    expect(readLayout()).toBeNull();
    localStorage.setItem(STORAGE.roomGroups, JSON.stringify({ groups: "x" }));
    expect(readLayout()).toBeNull();
  });

  it("writes and rereads the local cache, cleaning what is not useful", () => {
    saveLayout({ groups: LAYOUT.groups, loose: ["MURAL"] });
    expect(readLayout()).toEqual({
      groups: [
        { id: "g1", groupName: "Voz", rooms: ["PATIO", "ESTUDIO"] },
        { id: "g2", groupName: "Texto", rooms: ["MURAL"] },
      ],
      loose: ["MURAL"],
    });

    localStorage.setItem(
      STORAGE.roomGroups,
      JSON.stringify({
        groups: [
          { id: "g1", groupName: "  Voz  ", rooms: ["PATIO", 3, "ESTUDIO"], recolhido: 1 },
          { id: "g1", groupName: "repetido", rooms: [] },
          { id: NO_GROUP, groupName: "Sem grupo", rooms: ["X"] },
        ],
        loose: "nada",
      }),
    );
    const lido = readLayout();
    expect(lido?.groups).toHaveLength(2);
    expect(lido?.groups[0]).toMatchObject({
      id: "g1",
      groupName: "Voz",
      rooms: ["PATIO", "ESTUDIO"],
    });
    expect(lido?.groups[1]?.id).not.toBe(NO_GROUP);
    expect(lido?.loose).toEqual([]);
  });

  it("first open creates both groups, respecting the old order", () => {
    localStorage.setItem(
      STORAGE.roomOrder,
      JSON.stringify({ voz: ["ESTUDIO"], texto: ["MURAL"] }),
    );
    const padrao = defaultLayout(rooms);
    expect(padrao.groups.map((group) => group.groupName)).toEqual([
      "Salas de voz",
      "Canais de texto",
    ]);
    expect(padrao.groups[0]?.rooms).toEqual(["ESTUDIO", "PATIO"]);
    expect(padrao.groups[1]?.rooms).toEqual(["MURAL"]);
    expect(padrao.loose).toEqual([]);
  });

  it("new room joins No group; nothing new, the layout is the same object", () => {
    const withNew = fitNewRooms(LAYOUT, [...rooms, { code: "NOVA" }]);
    expect(withNew.loose).toEqual(["NOVA"]);
    expect(fitNewRooms(withNew, [...rooms, { code: "NOVA" }])).toBe(withNew);
  });

  it("groups in saved order and ignores code that no longer exists", () => {
    const { groups, loose } = groupRooms(
      { ...LAYOUT, loose: ["MURAL", "SUMIU"] },
      rooms,
    );
    expect(groups[0]?.items.map((item) => item.code)).toEqual(["PATIO", "ESTUDIO"]);
    // MURAL is already in a group: it does not appear twice.
    expect(groups[1]?.items.map((item) => item.code)).toEqual(["MURAL"]);
    expect(loose).toEqual([]);
  });

  it("moveRoom changes group, enters before the other and does not repeat work", () => {
    const misturado = moveRoom(LAYOUT, "MURAL", "g1", "PATIO");
    expect(misturado.groups[0]?.rooms).toEqual(["MURAL", "PATIO", "ESTUDIO"]);
    expect(misturado.groups[1]?.rooms).toEqual([]);
    expect(moveRoom(misturado, "MURAL", "g1", "PATIO")).toBe(misturado);

    const fim = moveRoom(LAYOUT, "PATIO", "g2");
    expect(fim.groups[1]?.rooms).toEqual(["MURAL", "PATIO"]);

    const solta = moveRoom(LAYOUT, "MURAL", NO_GROUP);
    expect(solta.loose).toEqual(["MURAL"]);
    expect(solta.groups[1]?.rooms).toEqual([]);
  });

  it("moveInList moves up and down within the group, stopping at the ends", () => {
    expect(moveInList(LAYOUT, "ESTUDIO", -1).groups[0]?.rooms).toEqual([
      "ESTUDIO",
      "PATIO",
    ]);
    expect(moveInList(LAYOUT, "PATIO", -1)).toBe(LAYOUT);
    expect(moveInList(LAYOUT, "ESTUDIO", 1)).toBe(LAYOUT);
  });

  it("moveGroup takes you to the neighboring group and to No group", () => {
    expect(moveFromGroup(LAYOUT, "PATIO", 1).groups[1]?.rooms).toEqual(["MURAL", "PATIO"]);
    expect(moveFromGroup(LAYOUT, "MURAL", -1).groups[0]?.rooms).toEqual([
      "PATIO",
      "ESTUDIO",
      "MURAL",
    ]);
    const paraSoltas = moveFromGroup(LAYOUT, "MURAL", 1);
    expect(paraSoltas.loose).toEqual(["MURAL"]);
  });

  it("create, rename and remove groups without losing rooms", () => {
    const created = createGroup(LAYOUT, "Música");
    const newItem = created.groups[2];
    expect(newItem?.groupName).toBe("Música");
    expect(newItem?.rooms).toEqual([]);

    const renamed = renameGroup(created, newItem!.id, "  Shows  ");
    expect(renamed.groups[2]?.groupName).toBe("Shows");
    expect(renameGroup(renamed, newItem!.id, "   ").groups[2]?.groupName).toBe("Shows");

    const removed = removeGroup(LAYOUT, "g1");
    expect(removed.groups.map((group) => group.id)).toEqual(["g2"]);
    expect(removed.loose).toEqual(["PATIO", "ESTUDIO"]);
    expect(removeGroup(LAYOUT, "nao-existe")).toBe(LAYOUT);
  });

  it("moveGroup changes the order of categories without moving rooms", () => {
    const comTres = createGroup(LAYOUT, "Música");
    const [g1, g2, g3] = comTres.groups;

    // To the end (no reference).
    expect(moveGroup(comTres, g1!.id).groups.map((group) => group.id)).toEqual([
      g2!.id,
      g3!.id,
      g1!.id,
    ]);
    // Before another group.
    expect(moveGroup(comTres, g3!.id, g1!.id).groups.map((group) => group.id)).toEqual([
      g3!.id,
      g1!.id,
      g2!.id,
    ]);
    // The rooms follow within each group.
    const moved = moveGroup(comTres, g2!.id, g1!.id);
    expect(moved.groups[0]?.rooms).toEqual(comTres.groups[1]?.rooms);
    expect(moveGroup(comTres, "nao-existe", g1!.id)).toBe(comTres);
  });

  it("moveGroupInList moves up and down one role, stopping at the ends", () => {
    const comTres = createGroup(LAYOUT, "Música");
    const [g1, g2, g3] = comTres.groups;

    expect(moveGroupInList(comTres, g2!.id, -1).groups.map((group) => group.id)).toEqual([
      g2!.id,
      g1!.id,
      g3!.id,
    ]);
    expect(moveGroupInList(comTres, g2!.id, 1).groups.map((group) => group.id)).toEqual([
      g1!.id,
      g3!.id,
      g2!.id,
    ]);
    // It's already at the tip: nothing changes (and the same object comes back, without re-rendering).
    expect(moveGroupInList(comTres, g1!.id, -1)).toBe(comTres);
    expect(moveGroupInList(comTres, g3!.id, 1)).toBe(comTres);
  });
});
