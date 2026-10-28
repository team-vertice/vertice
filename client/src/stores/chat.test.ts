import { beforeEach, describe, expect, it, vi } from "vitest";
import { ARMAZENAMENTO } from "@/config";
import type { MensagemDoChat } from "@/types/chat";
import { useChat } from "./chat";

const item = (id: string, extra: Partial<MensagemDoChat> = {}): MensagemDoChat => ({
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

const historico = (messages: MensagemDoChat[], extra = {}) => ({
  type: "chat:historico" as const,
  sala: "PATIO",
  antesDe: null,
  mensagens: messages,
  fixados: messages.filter((m) => m.fixadaEm),
  temMais: false,
  ...extra,
});

const estado = () => useChat.getState();

describe("store do chat", () => {
  beforeEach(() => estado().entrarNaSala("PATIO"));

  it("entrar numa sala começa do zero", () => {
    estado().aplicarHistorico(historico([item("m1")]));
    estado().entrarNaSala("ESTUDIO");
    expect(estado().mensagens).toEqual([]);
    expect(estado().sala).toBe("ESTUDIO");
  });

  it("histórico de outra sala é ignorado (resposta atrasada)", () => {
    estado().aplicarHistorico({ ...historico([item("m1")]), sala: "ESTUDIO" });
    expect(estado().mensagens).toEqual([]);
  });

  it("páginas antigas entram antes, sem duplicar", () => {
    estado().aplicarHistorico(historico([item("m3"), item("m4")], { temMais: true }));
    estado().aplicarHistorico(historico([item("m1"), item("m2"), item("m3")], { antesDe: 3 }));
    expect(estado().mensagens.map((m) => m.id)).toEqual(["m1", "m2", "m3", "m4"]);
    expect(estado().temMais).toBe(false);
  });

  it("mensagem nova entra no fim e troca o 'enviando' de quem mandou", () => {
    estado().adicionarPendente("l1", "foto.png");
    estado().receber(item("m9"), { idLocal: "l1", deOutraPessoa: false });
    expect(estado().mensagens.at(-1)?.id).toBe("m9");
    expect(estado().pendentes).toEqual([]);
  });

  it("conta não lidas só com a gaveta fechada e de outra pessoa", () => {
    estado().fechar();
    estado().receber(item("m1"), { deOutraPessoa: true });
    estado().receber(item("m2"), { deOutraPessoa: false });
    expect(estado().naoLidas).toBe(1);
    estado().abrir();
    expect(estado().naoLidas).toBe(0);
    estado().receber(item("m3"), { deOutraPessoa: true });
    expect(estado().naoLidas).toBe(0);
  });

  it("fixar põe na aba de fixados, mais recente primeiro; desafixar tira", () => {
    estado().aplicarHistorico(historico([item("m1"), item("m2")]));
    estado().aplicarFixacao(item("m1", { fixadaEm: 10, fixadaPor: "bia" }));
    estado().aplicarFixacao(item("m2", { fixadaEm: 20, fixadaPor: "bia" }));
    expect(estado().fixados.map((m) => m.id)).toEqual(["m2", "m1"]);
    expect((estado().mensagens[0] as MensagemDoChat | undefined)?.fixadaPor).toBe("bia");

    estado().aplicarFixacao(item("m2"));
    expect(estado().fixados.map((m) => m.id)).toEqual(["m1"]);
  });

  it("fixado antigo, fora da página carregada, ainda aparece na aba", () => {
    estado().aplicarHistorico({
      ...historico([item("m50")]),
      fixados: [item("m1", { fixadaEm: 5, fixadaPor: "ana" })],
    });
    expect(estado().fixados.map((m) => m.id)).toEqual(["m1"]);
  });

  it("espiar uma sala: o chat dela aparece em modo leitura, sem entrar", () => {
    estado().entrarNaSala("PATIO");
    estado().aplicarHistorico(historico([item("m1")]));
    estado().espiarSala("ESTUDIO");
    expect(estado()).toMatchObject({ sala: "ESTUDIO", deFora: true, aberto: true, mensagens: [], carregando: true });
    // The history of the peeked room is accepted; the one in another room was left behind.
    estado().aplicarHistorico(historico([item("m2")], { sala: "ESTUDIO" }));
    expect(estado().mensagens.map((m) => m.id)).toEqual(["m2"]);
    estado().aplicarHistorico(historico([item("m3")], { sala: "PATIO" }));
    expect(estado().mensagens.map((m) => m.id)).toEqual(["m2"]);
  });

  it("entrar numa sala (ou sair de todas) acaba o modo leitura", () => {
    estado().espiarSala("ESTUDIO");
    estado().entrarNaSala("ESTUDIO");
    expect(estado().deFora).toBe(false);
    estado().espiarSala("PATIO");
    estado().entrarNaSala(null);
    expect(estado().deFora).toBe(false);
  });

  it("exclusão deixa o rastro, mas tira o arquivo e os fixados", () => {
    estado().aplicarHistorico(historico([item("m1", { texto: "apagar", fixadaEm: 1, arquivo: { nome: "x.png", mime: "image/png", tamanho: 1, url: "/x" } })]));
    estado().aplicarExclusao({ id: "m1", autor: "ana", criadaEm: 1, excluidaEm: 9 });
    expect(estado().mensagens).toEqual([{ id: "m1", autor: "ana", criadaEm: 1, excluidaEm: 9 }]);
    expect(estado().fixados).toEqual([]);
  });

  it("itens vencidos somem das duas listas", () => {
    estado().aplicarHistorico(historico([item("m1"), item("m2", { fixadaEm: 1 })]));
    estado().remover(["m1", "m2"]);
    expect(estado().mensagens).toEqual([]);
    expect(estado().fixados).toEqual([]);
  });

  it("acompanha o progresso e a falha de um envio", () => {
    estado().adicionarPendente("l1", "video.mp4");
    estado().progredir("l1", 0.5);
    expect(estado().pendentes[0]?.progresso).toBe(0.5);
    estado().falhar("l1", "Arquivo grande demais.");
    expect(estado().pendentes[0]?.erro).toBe("Arquivo grande demais.");
  });
});

describe("posição do botão do chat", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
  });
  const reabrir = async () => (await import("./chat")).useChat.getState();

  it("sem nada guardado, fica à direita, perto do fim da tela", async () => {
    expect(await reabrir()).toMatchObject({ lado: "direita", posicao: 0.82 });
  });

  it("guarda lado e posição entre aberturas, presa dentro da borda", async () => {
    (await reabrir()).posicionar("topo", 1.7);
    expect(await reabrir()).toMatchObject({ lado: "topo", posicao: 1 });
  });

  it("aceita os quatro lados", async () => {
    for (const lado of ["esquerda", "direita", "topo", "baixo"] as const) {
      (await reabrir()).posicionar(lado, 0.5);
      expect((await reabrir()).lado).toBe(lado);
    }
  });

  it("lê a posição guardada no formato antigo (altura)", async () => {
    localStorage.setItem(ARMAZENAMENTO.chatPosicao, JSON.stringify({ lado: "esquerda", altura: 0.3 }));
    expect(await reabrir()).toMatchObject({ lado: "esquerda", posicao: 0.3 });
  });

  it("valor guardado estragado volta ao padrão", async () => {
    localStorage.setItem(ARMAZENAMENTO.chatPosicao, "{lixo");
    expect(await reabrir()).toMatchObject({ lado: "direita", posicao: 0.82 });
  });
});

describe("chat destacado em janela própria", () => {
  beforeEach(() => {
    useChat.getState().entrarNaSala("PATIO");
    useChat.getState().recolher();
    useChat.getState().fechar();
  });

  it("destacar abre o chat fora e para de contar não lidas", () => {
    useChat.getState().destacar();
    expect(useChat.getState()).toMatchObject({ destacado: true, aberto: true });
    useChat.getState().receber(
      { id: "m1", autor: "bia", tipo: "texto", texto: "oi", criadaEm: 1, fixadaEm: null, fixadaPor: null, arquivo: null },
      { deOutraPessoa: true },
    );
    expect(useChat.getState().naoLidas).toBe(0);
  });

  it("recolher volta para dentro, aberto", () => {
    useChat.getState().destacar();
    useChat.getState().recolher();
    expect(useChat.getState()).toMatchObject({ destacado: false, aberto: true });
  });

  it("sair da sala recolhe", () => {
    useChat.getState().destacar();
    useChat.getState().entrarNaSala(null);
    expect(useChat.getState().destacado).toBe(false);
  });
});
