import { describe, expect, it } from "vitest";
import { naoLidas, useNotifications } from "./notifications";

const base = {
  tipo: "mensagem" as const,
  titulo: "bia",
  texto: "oi",
  sala: { code: "PATIO", name: "Pátio" },
  autorNome: "bia",
};

describe("notification center", () => {
  it("adds newest first, counts unread and marks all as read", () => {
    useNotifications.setState({ itens: [] });
    const store = useNotifications.getState();
    store.adicionar(base);
    store.adicionar({ ...base, tipo: "atencao", texto: "chamou você" });

    let itens = useNotifications.getState().itens;
    expect(itens).toHaveLength(2);
    expect(itens[0]?.tipo).toBe("atencao");
    expect(naoLidas(itens)).toBe(2);

    useNotifications.getState().marcarTodasLidas();
    itens = useNotifications.getState().itens;
    expect(naoLidas(itens)).toBe(0);
  });

  it("marks one item and clears the center", () => {
    useNotifications.setState({ itens: [] });
    const item = useNotifications.getState().adicionar(base);
    useNotifications.getState().marcarLida(item.id);
    expect(useNotifications.getState().itens[0]?.lida).toBe(true);

    useNotifications.getState().limpar();
    expect(useNotifications.getState().itens).toEqual([]);
  });

  it("keeps the room and author identifiers", () => {
    useNotifications.setState({ itens: [] });
    useNotifications.getState().adicionar({
      ...base,
      tipo: "atencao",
      autorId: "peer-1",
      autorNome: "Bia",
    });
    const item = useNotifications.getState().itens[0]!;
    expect(item.sala).toEqual({ code: "PATIO", name: "Pátio" });
    expect(item.autorId).toBe("peer-1");
    expect(item.autorNome).toBe("Bia");
  });
});
