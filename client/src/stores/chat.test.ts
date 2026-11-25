import { beforeEach, describe, expect, it, vi } from "vitest";
import { STORAGE } from "@/config";
import type { ChatMessage } from "@/types/chat";
import { useChat } from "./chat";

const item = (id: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  autor: "ana",
  tipo: "texto",
  texto: id,
  criadaEm: Number(id.replace(/\D/g, "")) || 1,
  fixadaEm: null,
  fixadaPor: null,
  arquivo: null,
  ...extra,
});

const historico = (messages: ChatMessage[], extra = {}) => ({
  type: "chat:historico" as const,
  sala: "PATIO",
  antesDe: null,
  mensagens: messages,
  fixados: messages.filter((m) => m.fixadaEm),
  temMais: false,
  ...extra,
});

const state = () => useChat.getState();

describe("store do chat", () => {
  beforeEach(() => state().entrarNaSala("PATIO"));

  it("entering a room starts from scratch", () => {
    state().aplicarHistorico(historico([item("m1")]));
    state().entrarNaSala("ESTUDIO");
    expect(state().mensagens).toEqual([]);
    expect(state().sala).toBe("ESTUDIO");
  });

  it("history from another room is ignored (delayed response)", () => {
    state().aplicarHistorico({ ...historico([item("m1")]), sala: "ESTUDIO" });
    expect(state().mensagens).toEqual([]);
  });

  it("old pages come in first, without duplication", () => {
    state().aplicarHistorico(historico([item("m3"), item("m4")], { temMais: true }));
    state().aplicarHistorico(historico([item("m1"), item("m2"), item("m3")], { antesDe: 3 }));
    expect(state().mensagens.map((m) => m.id)).toEqual(["m1", "m2", "m3", "m4"]);
    expect(state().temMais).toBe(false);
  });

  it("new message appears at the end and changes the 'sending' of the sender", () => {
    state().adicionarPendente("l1", "foto.png");
    state().receber(item("m9"), { idLocal: "l1", deOutraPessoa: false });
    expect(state().mensagens.at(-1)?.id).toBe("m9");
    expect(state().pendentes).toEqual([]);
  });

  it("account can't be read only when someone else's drawer is closed", () => {
    state().fechar();
    state().receber(item("m1"), { deOutraPessoa: true });
    state().receber(item("m2"), { deOutraPessoa: false });
    expect(state().naoLidas).toBe(1);
    state().abrir();
    expect(state().naoLidas).toBe(0);
    state().receber(item("m3"), { deOutraPessoa: true });
    expect(state().naoLidas).toBe(0);
  });

  it("pinning puts it in the pinned tab, most recent first; unpinning removes it", () => {
    state().aplicarHistorico(historico([item("m1"), item("m2")]));
    state().aplicarFixacao(item("m1", { fixadaEm: 10, fixadaPor: "bia" }));
    state().aplicarFixacao(item("m2", { fixadaEm: 20, fixadaPor: "bia" }));
    expect(state().fixados.map((m) => m.id)).toEqual(["m2", "m1"]);
    expect((state().mensagens[0] as ChatMessage | undefined)?.fixadaPor).toBe("bia");

    state().aplicarFixacao(item("m2"));
    expect(state().fixados.map((m) => m.id)).toEqual(["m1"]);
  });

  it("fixed old, off page loaded, still appears in tab", () => {
    state().aplicarHistorico({
      ...historico([item("m50")]),
      fixados: [item("m1", { fixadaEm: 5, fixadaPor: "ana" })],
    });
    expect(state().fixados.map((m) => m.id)).toEqual(["m1"]);
  });

  it("spy on a room: its chat appears in reading mode, without entering", () => {
    state().entrarNaSala("PATIO");
    state().aplicarHistorico(historico([item("m1")]));
    state().espiarSala("ESTUDIO");
    expect(state()).toMatchObject({ sala: "ESTUDIO", deFora: true, aberto: true, mensagens: [], carregando: true });
    // The history of the peeked room is accepted; the one in another room was left behind.
    state().aplicarHistorico(historico([item("m2")], { sala: "ESTUDIO" }));
    expect(state().mensagens.map((m) => m.id)).toEqual(["m2"]);
    state().aplicarHistorico(historico([item("m3")], { sala: "PATIO" }));
    expect(state().mensagens.map((m) => m.id)).toEqual(["m2"]);
  });

  it("entering a room (or leaving them all) ends reading mode", () => {
    state().espiarSala("ESTUDIO");
    state().entrarNaSala("ESTUDIO");
    expect(state().deFora).toBe(false);
    state().espiarSala("PATIO");
    state().entrarNaSala(null);
    expect(state().deFora).toBe(false);
  });

  it("deletion leaves a trace, but removes the file and pinned files", () => {
    state().aplicarHistorico(historico([item("m1", { texto: "deleteMessage", fixadaEm: 1, arquivo: { nome: "x.png", mime: "image/png", tamanho: 1, url: "/x" } })]));
    state().aplicarExclusao({ id: "m1", autor: "ana", criadaEm: 1, excluidaEm: 9 });
    expect(state().mensagens).toEqual([{ id: "m1", autor: "ana", criadaEm: 1, excluidaEm: 9 }]);
    expect(state().fixados).toEqual([]);
  });

  it("expired items disappear from both lists", () => {
    state().aplicarHistorico(historico([item("m1"), item("m2", { fixadaEm: 1 })]));
    state().remover(["m1", "m2"]);
    expect(state().mensagens).toEqual([]);
    expect(state().fixados).toEqual([]);
  });

  it("acompanha o progresso e a falha de um envio", () => {
    state().adicionarPendente("l1", "video.mp4");
    state().progredir("l1", 0.5);
    expect(state().pendentes[0]?.progresso).toBe(0.5);
    state().falhar("l1", "Arquivo grande demais.");
    expect(state().pendentes[0]?.erro).toBe("Arquivo grande demais.");
  });
});

describe("chat button role", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
  });
  const reabrir = async () => (await import("./chat")).useChat.getState();

  it("with nothing saved, it's on the right, near the end of the screen", async () => {
    expect(await reabrir()).toMatchObject({ lado: "direita", posicao: 0.82 });
  });

  it("guard side and role between openings, stuck inside the edge", async () => {
    (await reabrir()).posicionar("topo", 1.7);
    expect(await reabrir()).toMatchObject({ lado: "topo", posicao: 1 });
  });

  it("aceita os quatro lados", async () => {
    for (const lado of ["esquerda", "direita", "topo", "baixo"] as const) {
      (await reabrir()).posicionar(lado, 0.5);
      expect((await reabrir()).lado).toBe(lado);
    }
  });

  it("reads the role saved in the old format (height)", async () => {
    localStorage.setItem(STORAGE.chatPosition, JSON.stringify({ lado: "esquerda", altura: 0.3 }));
    expect(await reabrir()).toMatchObject({ lado: "esquerda", posicao: 0.3 });
  });

  it("corrupted saved value returns to default", async () => {
    localStorage.setItem(STORAGE.chatPosition, "{lixo");
    expect(await reabrir()).toMatchObject({ lado: "direita", posicao: 0.82 });
  });
});

describe("chat highlighted in its own window", () => {
  beforeEach(() => {
    useChat.getState().entrarNaSala("PATIO");
    useChat.getState().recolher();
    useChat.getState().fechar();
  });

  it("highlighting opens the chat outside and stops counting unread", () => {
    useChat.getState().destacar();
    expect(useChat.getState()).toMatchObject({ destacado: true, aberto: true });
    useChat.getState().receber(
      { id: "m1", autor: "bia", tipo: "texto", texto: "oi", criadaEm: 1, fixadaEm: null, fixadaPor: null, arquivo: null },
      { deOutraPessoa: true },
    );
    expect(useChat.getState().naoLidas).toBe(0);
  });

  it("collapse back inside, open", () => {
    useChat.getState().destacar();
    useChat.getState().recolher();
    expect(useChat.getState()).toMatchObject({ destacado: false, aberto: true });
  });

  it("leaving the room collects", () => {
    useChat.getState().destacar();
    useChat.getState().entrarNaSala(null);
    expect(useChat.getState().destacado).toBe(false);
  });
});
