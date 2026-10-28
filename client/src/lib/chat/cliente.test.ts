import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useChamada } from "@/stores/chamada";
import { useChat } from "@/stores/chat";
import type { MensagemDoChat } from "@/types/chat";
import type { MensagemDoCliente, MensagemDoServidor } from "@/types/signaling";
import {
  abrirSalaDeTexto,
  enviarArquivo,
  enviarTexto,
  espiarChat,
  fecharSalaDeTexto,
  fixar,
  ligarChat,
  urlDoArquivo,
} from "./cliente";

const avisar = vi.hoisted(() => ({
  avisarMencao: vi.fn(),
  avisarSeNecessario: vi.fn(),
}));
vi.mock("@/lib/notificacoes/avisar", () => avisar);

const item = (id: string, autor = "bia"): MensagemDoChat => ({
  id,
  autor,
  tipo: "texto",
  texto: id,
  criadaEm: 1,
  fixadaEm: null,
  fixadaPor: null,
  arquivo: null,
});

/**
 * Fake channel: saves what the chat sent and lets the test "receive".
 */
function canalFalso() {
  let ouvinte: ((m: MensagemDoServidor) => void) | null = null;
  const enviadas: MensagemDoCliente[] = [];
  return {
    enviadas,
    token: "tok" as string | null,
    aoReceber: (f: (m: MensagemDoServidor) => void) => {
      ouvinte = f;
      return () => (ouvinte = null);
    },
    enviar: (m: MensagemDoCliente) => enviadas.push(m),
    chegar: (m: MensagemDoServidor) => ouvinte?.(m),
  };
}

const sala = { code: "PATIO", name: "Pátio", description: "", icon: "", tipo: "voz" as const };
const canalDeTexto = {
  code: "MURAL",
  name: "Mural",
  description: "sala de texto",
  icon: "✎",
  tipo: "texto" as const,
  count: 0,
  podeConversar: true,
};

describe("cliente do chat", () => {
  let canal: ReturnType<typeof canalFalso>;
  let desligar: () => void;

  beforeEach(() => {
    canal = canalFalso();
    desligar = ligarChat({ canal, meuNome: () => "ana", servidor: () => "http://srv:1" });
    useChat.getState().entrarNaSala(null);
    useChamada.setState({ sala: null, salaDeTexto: null });
  });
  afterEach(() => desligar());

  it("entrar numa sala pede o histórico dela", () => {
    canal.chegar({ type: "room-joined", room: sala, peers: [] });
    expect(useChat.getState().sala).toBe("PATIO");
    expect(canal.enviadas).toContainEqual({ type: "chat:historico" });
  });

  it("voltar de uma queda pede o histórico de novo", () => {
    canal.chegar({ type: "retomado" } as MensagemDoServidor);
    expect(canal.enviadas).toContainEqual({ type: "chat:historico" });
  });

  it("mensagem própria não conta como não lida", () => {
    canal.chegar({ type: "room-joined", room: sala, peers: [] });
    canal.chegar({ type: "chat:mensagem", mensagem: item("m1", "ana") });
    canal.chegar({ type: "chat:mensagem", mensagem: item("m2", "bia") });
    expect(useChat.getState().naoLidas).toBe(1);
  });

  // The mention arrives via its own message, coming from the server, precisely to
  // warn anyone who is outside the room: it does not go through the chat list.
  it("menção vira aviso sem precisar da mensagem na lista", () => {
    const mencao = {
      type: "chat:mencao" as const,
      id: "m9",
      de: "bia",
      sala: { code: "MURAL", name: "Mural" },
      texto: "oi @ana",
    };
    const antes = useChat.getState().mensagens.length;
    canal.chegar(mencao);
    expect(avisar.avisarMencao).toHaveBeenCalledWith(mencao);
    expect(useChat.getState().mensagens).toHaveLength(antes);
  });

  it("envia texto aparado e ignora vazio", () => {
    enviarTexto("   ");
    enviarTexto("  oi  ");
    expect(canal.enviadas).toHaveLength(1);
    expect(canal.enviadas[0]).toMatchObject({ type: "chat:enviar", texto: "oi" });
  });

  it("abrir sala de texto escolhe o canal e pede para abrir no servidor", () => {
    useChamada.setState({ sala: null, salaDeTexto: null, salas: [canalDeTexto] });
    abrirSalaDeTexto("MURAL", "1234");
    expect(useChat.getState().sala).toBe("MURAL");
    expect(useChat.getState().deFora).toBe(true);
    expect(useChat.getState().aberto).toBe(false);
    expect(canal.enviadas).toContainEqual({
      type: "sala:abrir",
      code: "MURAL",
      password: "1234",
    });
  });

  it("fechar sala de texto sem chamada limpa a leitura e não deixa a gaveta", () => {
    useChamada.setState({ sala: null, salaDeTexto: canalDeTexto });
    useChat.getState().espiarSala("MURAL");
    fecharSalaDeTexto();
    expect(useChamada.getState().salaDeTexto).toBeNull();
    expect(useChat.getState().sala).toBeNull();
    expect(useChat.getState().deFora).toBe(false);
    expect(canal.enviadas).toContainEqual({ type: "chat:parar-de-espiar" });
  });

  it("fechar sala de texto com chamada devolve o chat para a sala de voz", () => {
    useChamada.setState({ sala, salaDeTexto: canalDeTexto });
    useChat.getState().espiarSala("MURAL");
    fecharSalaDeTexto();
    expect(useChat.getState().sala).toBe("PATIO");
    expect(useChat.getState().deFora).toBe(false);
    expect(canal.enviadas).toContainEqual({ type: "chat:historico" });
  });

  it("senha pedida por uma sala de texto desfaz a seleção local", () => {
    useChat.getState().espiarSala("MURAL");
    canal.chegar({ type: "senha-necessaria", code: "MURAL", tentativaErrada: false, texto: true });
    expect(useChat.getState().sala).toBeNull();
    expect(useChat.getState().deFora).toBe(false);
  });

  it("ler o chat de outra sala fecha o canal de texto que estava aberto", () => {
    const MURAL = {
      code: "MURAL",
      name: "Mural",
      description: "",
      icon: "✎",
      tipo: "texto" as const,
    };
    useChamada.setState({ sala: null, salaDeTexto: MURAL });
    useChat.getState().espiarSala("MURAL");

    espiarChat("PATIO");

    expect(useChamada.getState().salaDeTexto).toBeNull();
    expect(useChat.getState().sala).toBe("PATIO");
    expect(useChat.getState().deFora).toBe(true);
    expect(canal.enviadas).toContainEqual({ type: "chat:espiar", sala: "PATIO" });
  });

  it("ler o chat da própria sala fecha o canal de texto e volta para ela", () => {
    const MURAL = {
      code: "MURAL",
      name: "Mural",
      description: "",
      icon: "✎",
      tipo: "texto" as const,
    };
    useChamada.setState({ sala, salaDeTexto: MURAL });
    useChat.getState().espiarSala("MURAL");

    espiarChat("PATIO");

    expect(useChamada.getState().salaDeTexto).toBeNull();
    expect(useChat.getState().sala).toBe("PATIO");
    expect(useChat.getState().deFora).toBe(false);
    expect(useChat.getState().aberto).toBe(true);
    expect(canal.enviadas).toContainEqual({ type: "chat:parar-de-espiar" });
  });

  it("fixa pelo canal", () => {
    fixar("m1", true);
    expect(canal.enviadas).toContainEqual({ type: "chat:fixar", id: "m1", fixar: true });
  });

  it("monta a URL do arquivo a partir do servidor", () => {
    expect(urlDoArquivo("/chat/arquivos/x?sig=1")).toBe("http://srv:1/chat/arquivos/x?sig=1");
  });

  describe("upload", () => {
    let pedidos: XhrFalso[];
    class XhrFalso {
      cabecalhos: Record<string, string> = {};
      metodo = "";
      url = "";
      corpo: unknown;
      status = 0;
      responseText = "";
      upload: { onprogress: ((e: ProgressEvent) => void) | null } = { onprogress: null };
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor() {
        pedidos.push(this);
      }
      open(metodo: string, url: string) {
        this.metodo = metodo;
        this.url = url;
      }
      setRequestHeader(nome: string, valor: string) {
        this.cabecalhos[nome] = valor;
      }
      send(corpo: unknown) {
        this.corpo = corpo;
      }
    }
    beforeEach(() => {
      pedidos = [];
      vi.stubGlobal("XMLHttpRequest", XhrFalso);
    });
    afterEach(() => vi.unstubAllGlobals());

    it("sobe com o token da sessão e mostra o progresso", () => {
      const arquivo = new Blob(["abc"], { type: "image/png" });
      void enviarArquivo(arquivo, "foto 1.png");
      const [pedido] = pedidos;
      expect(pedido?.url).toBe("http://srv:1/chat/arquivos");
      expect(pedido?.cabecalhos).toMatchObject({
        Authorization: "Bearer tok",
        "Content-Type": "image/png",
        "X-Vertice-Nome": "foto%201.png",
        "X-Vertice-Tipo": "arquivo",
      });
      pedido?.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 4 } as ProgressEvent);
      expect(useChat.getState().pendentes[0]).toMatchObject({ rotulo: "foto 1.png", progresso: 0.25 });
    });

    it("recusa do servidor vira erro legível no pendente", async () => {
      const envio = enviarArquivo(new Blob(["x"]), "grande.bin");
      const [pedido] = pedidos;
      pedido!.status = 413;
      pedido!.responseText = JSON.stringify({ erro: "Arquivo grande demais." });
      pedido!.onload?.();
      await envio;
      expect(useChat.getState().pendentes[0]?.erro).toBe("Arquivo grande demais.");
    });

    it("sem sessão nem tenta", async () => {
      canal.token = null;
      await enviarArquivo(new Blob(["x"]), "a.txt");
      expect(pedidos).toHaveLength(0);
      expect(useChat.getState().pendentes[0]?.erro).toBeTruthy();
    });
  });
});
