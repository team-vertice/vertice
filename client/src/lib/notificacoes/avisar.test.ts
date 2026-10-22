import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAudio } from "@/stores/audio";
import { useChamada } from "@/stores/chamada";
import { useChat } from "@/stores/chat";
import type { MensagemDoChat } from "@/types/chat";
import { avisarSeNecessario, pedirPermissaoDeNotificacao } from "./avisar";

const tocarAviso = vi.hoisted(() => vi.fn());
vi.mock("@/lib/audio/avisos", () => ({ tocarAviso }));

const msg = (autor: string, texto: string): MensagemDoChat => ({
  id: "m1", autor, tipo: "texto", texto, criadaEm: 1, fixadaEm: null, fixadaPor: null, arquivo: null,
});

describe("avisar", () => {
  let notificar: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    notificar = vi.fn();
    tocarAviso.mockClear();
    useAudio.setState({ notificacoes: true, somDasNotificacoes: true, avisosSonoros: true, surdo: false } as never);
    (window as { vertice?: unknown }).vertice = { desktop: true, platform: "linux", notificar };
    useChamada.setState({ nome: "ana", sala: { code: "PATIO", name: "Pátio", description: "", icon: "x" } } as never);
    useChamada.setState({ participantes: [{ id: "2", nome: "bia" }] } as never);
    useChat.setState({ aberto: false, sala: "PATIO" } as never);
  });
  afterEach(() => {
    delete (window as { vertice?: unknown }).vertice;
    vi.unstubAllGlobals();
  });

  it("no app instalado, manda para a notificação própria, com sala e autor", () => {
    avisarSeNecessario(msg("bia", "oi"));
    expect(notificar).toHaveBeenCalledWith({ titulo: "bia", corpo: "oi", sala: "Pátio", codigoDaSala: "PATIO" });
  });

  it("quem não está na chamada não dispara aviso", () => {
    avisarSeNecessario(msg("caio", "@ana oi"));
    expect(notificar).not.toHaveBeenCalled();
  });

  it("menção aparece no corpo como menção", () => {
    useChat.setState({ aberto: true } as never);
    avisarSeNecessario(msg("bia", "@ana olha isso"));
    expect(notificar).toHaveBeenCalledWith(expect.objectContaining({ titulo: "bia mencionou você", corpo: "@ana olha isso" }));
  });

  it("no navegador, usa a notificação do sistema quando a permissão foi dada", () => {
    delete (window as { vertice?: unknown }).vertice;
    const criadas: unknown[] = [];
    class Notificacao {
      static permission = "granted";
      constructor(public titulo: string, public opcoes: unknown) { criadas.push(this); }
    }
    vi.stubGlobal("Notification", Notificacao);
    avisarSeNecessario(msg("bia", "oi"));
    expect(criadas).toHaveLength(1);
    expect((criadas[0] as Notificacao).titulo).toBe("bia");
  });

  it("no navegador sem permissão, não faz nada", () => {
    delete (window as { vertice?: unknown }).vertice;
    class Notificacao {
      static permission = "denied";
      constructor() { throw new Error("não devia criar"); }
    }
    vi.stubGlobal("Notification", Notificacao);
    expect(() => avisarSeNecessario(msg("bia", "oi"))).not.toThrow();
  });

  it("pedir permissão só quando ainda não foi decidida", async () => {
    delete (window as { vertice?: unknown }).vertice;
    const pedir = vi.fn(async () => "granted");
    class Notificacao {
      static permission = "default";
      static requestPermission = pedir;
    }
    vi.stubGlobal("Notification", Notificacao);
    await pedirPermissaoDeNotificacao();
    expect(pedir).toHaveBeenCalledTimes(1);
  });

  describe("som", () => {
    it("toca o aviso quando a notificação é mostrada", () => {
      avisarSeNecessario(msg("bia", "oi"));
      expect(tocarAviso).toHaveBeenCalledWith("notificacao", true);
    });

    it("não toca quando a regra barra o aviso", () => {
      avisarSeNecessario(msg("caio", "@ana oi"));
      expect(tocarAviso).not.toHaveBeenCalled();
    });

    it("surdo, o som cala junto com as vozes, mas o cartão continua", () => {
      useAudio.setState({ surdo: true } as never);
      avisarSeNecessario(msg("bia", "oi"));
      expect(tocarAviso).not.toHaveBeenCalled();
      expect(notificar).toHaveBeenCalledTimes(1);
    });

    it("com o som das notificações desligado, o cartão aparece e não toca", () => {
      useAudio.setState({ somDasNotificacoes: false } as never);
      avisarSeNecessario(msg("bia", "oi"));
      expect(notificar).toHaveBeenCalledTimes(1);
      expect(tocarAviso).toHaveBeenCalledWith("notificacao", false);
    });

    it("os avisos sonoros de sala não controlam o som das notificações", () => {
      useAudio.setState({ avisosSonoros: false } as never);
      avisarSeNecessario(msg("bia", "oi"));
      expect(tocarAviso).toHaveBeenCalledWith("notificacao", true);
    });

    it("no navegador, a notificação do sistema vai muda: o som é o do app", () => {
      delete (window as { vertice?: unknown }).vertice;
      const criadas: { opcoes: { silent?: boolean } }[] = [];
      class Notificacao {
        static permission = "granted";
        constructor(public titulo: string, public opcoes: { silent?: boolean }) { criadas.push(this); }
      }
      vi.stubGlobal("Notification", Notificacao);
      avisarSeNecessario(msg("bia", "oi"));
      expect(criadas[0]?.opcoes.silent).toBe(true);
      expect(tocarAviso).toHaveBeenCalledWith("notificacao", true);
    });
  });

  describe("notificações desligadas", () => {
    beforeEach(() => useAudio.setState({ notificacoes: false } as never));

    it("no app instalado, nem cartão nem som", () => {
      avisarSeNecessario(msg("bia", "@ana oi"));
      expect(notificar).not.toHaveBeenCalled();
      expect(tocarAviso).not.toHaveBeenCalled();
    });

    it("no navegador, nem notificação do sistema nem som", () => {
      delete (window as { vertice?: unknown }).vertice;
      class Notificacao {
        static permission = "granted";
        constructor() { throw new Error("não devia criar"); }
      }
      vi.stubGlobal("Notification", Notificacao);
      expect(() => avisarSeNecessario(msg("bia", "oi"))).not.toThrow();
      expect(tocarAviso).not.toHaveBeenCalled();
    });
  });
});
