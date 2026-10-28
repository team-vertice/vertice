// Bot commands in the composer: when `!` is valid, what matches the term and
// how the text looks after choosing. Without DOM — the component only draws.
import { describe, expect, it } from "vitest";
import type { BotComComandos } from "@/types/signaling";
import { aplicarComando, comandoEmCurso, filtrarComandos } from "./comandos";

const BOTS: BotComComandos[] = [
  {
    id: "b1",
    usuario: "musica",
    exibicao: "Música",
    prefixo: "!",
    comandos: [
      { nome: "tocar", descricao: "toca uma faixa" },
      { nome: "parar" },
    ],
  },
  {
    id: "b2",
    usuario: "sino",
    prefixo: "!",
    comandos: [{ nome: "ping", descricao: "responde pong" }],
  },
  // Channel without prefix: does not enter autocomplete.
  { id: "b3", usuario: "mudo", prefixo: null, comandos: [{ nome: "nada" }] },
];

describe("comando em digitação", () => {
  it("só vale no começo da mensagem e com prefixo do canal", () => {
    expect(comandoEmCurso("!to", 3, ["!"])).toEqual({ inicio: 0, termo: "to", prefixo: "!" });
    expect(comandoEmCurso("!", 1, ["!"])).toEqual({ inicio: 0, termo: "", prefixo: "!" });
    // After the first space there is no more command.
    expect(comandoEmCurso("!tocar agora", 12, ["!"])).toBeNull();
    // In the middle of the text, `!` is punctuation.
    expect(comandoEmCurso("oi! tudo", 8, ["!"])).toBeNull();
    expect(comandoEmCurso("to", 2, ["!"])).toBeNull();
    expect(comandoEmCurso("!to", 3, [])).toBeNull();
  });

  it("sem prefixo no canal, nada aparece", () => {
    expect(comandoEmCurso("!to", 3, [])).toBeNull();
  });

  it("prefixo mais longo ganha", () => {
    expect(comandoEmCurso("!!to", 4, ["!", "!!"])).toEqual({
      inicio: 0,
      termo: "to",
      prefixo: "!!",
    });
  });
});

describe("sugestões", () => {
  it("casa pelo começo do nome, sem acento e sem caixa", () => {
    const emCurso = comandoEmCurso("!to", 3, ["!"])!;
    expect(filtrarComandos(BOTS, emCurso).map((s) => s.nome)).toEqual(["tocar"]);
  });

  it("o `!` sozinho mostra tudo, na ordem dos bots", () => {
    const emCurso = comandoEmCurso("!", 1, ["!"])!;
    expect(filtrarComandos(BOTS, emCurso).map((s) => `${s.bot}:${s.nome}`)).toEqual([
      "Música:tocar",
      "Música:parar",
      "sino:ping",
    ]);
  });

  it("descrição e bot acompanham a sugestão", () => {
    const emCurso = comandoEmCurso("!pi", 3, ["!"])!;
    const [ping] = filtrarComandos(BOTS, emCurso);
    expect(ping!).toMatchObject({ nome: "ping", descricao: "responde pong", bot: "sino" });
  });
});

describe("escolher o comando", () => {
  it("troca o trecho digitado e deixa o cursor para os argumentos", () => {
    const emCurso = comandoEmCurso("!to", 3, ["!"])!;
    const [tocar] = filtrarComandos(BOTS, emCurso);
    expect(tocar).toBeDefined();
    expect(aplicarComando("!to", emCurso, tocar!)).toEqual({
      texto: "!tocar ",
      caret: 7,
    });
  });

  it("não perde o que já estava depois do comando", () => {
    const emCurso = comandoEmCurso("!to", 3, ["!"])!;
    const [tocar] = filtrarComandos(BOTS, emCurso);
    expect(aplicarComando("!to agora mesmo", emCurso, tocar!).texto).toBe(
      "!tocar agora mesmo",
    );
  });
});
