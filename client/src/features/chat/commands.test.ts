// Bot commands in the composer: when `!` is valid, what matches the term and
// how the text looks after choosing. Without DOM — the component only draws.
import { describe, expect, it } from "vitest";
import type { BotWithCommands } from "@/types/signaling";
import { aplicarComando, comandoEmCurso, filtrarComandos } from "./commands";

const BOTS: BotWithCommands[] = [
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

describe("typing command", () => {
  it("only valid at the beginning of the message and with the channel prefix", () => {
    expect(comandoEmCurso("!to", 3, ["!"])).toEqual({ inicio: 0, termo: "to", prefixo: "!" });
    expect(comandoEmCurso("!", 1, ["!"])).toEqual({ inicio: 0, termo: "", prefixo: "!" });
    // After the first space there is no more command.
    expect(comandoEmCurso("!tocar agora", 12, ["!"])).toBeNull();
    // In the middle of the text, `!` is punctuation.
    expect(comandoEmCurso("oi! tudo", 8, ["!"])).toBeNull();
    expect(comandoEmCurso("to", 2, ["!"])).toBeNull();
    expect(comandoEmCurso("!to", 3, [])).toBeNull();
  });

  it("without channel prefix, nothing appears", () => {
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

describe("suggestions", () => {
  it("matches the beginning of the name, without accent and without box", () => {
    const emCurso = comandoEmCurso("!to", 3, ["!"])!;
    expect(filtrarComandos(BOTS, emCurso).map((s) => s.nome)).toEqual(["tocar"]);
  });

  it("`!` alone shows everything, in the order of the bots", () => {
    const emCurso = comandoEmCurso("!", 1, ["!"])!;
    expect(filtrarComandos(BOTS, emCurso).map((s) => `${s.bot}:${s.nome}`)).toEqual([
      "Música:tocar",
      "Música:parar",
      "sino:ping",
    ]);
  });

  it("description and bot accompany the suggestion", () => {
    const emCurso = comandoEmCurso("!pi", 3, ["!"])!;
    const [ping] = filtrarComandos(BOTS, emCurso);
    expect(ping!).toMatchObject({ nome: "ping", descricao: "responde pong", bot: "sino" });
  });
});

describe("choose the command", () => {
  it("changes the typed part and leaves the cursor for the arguments", () => {
    const emCurso = comandoEmCurso("!to", 3, ["!"])!;
    const [tocar] = filtrarComandos(BOTS, emCurso);
    expect(tocar).toBeDefined();
    expect(aplicarComando("!to", emCurso, tocar!)).toEqual({
      texto: "!tocar ",
      caret: 7,
    });
  });

  it("don't lose what was already there after the command", () => {
    const emCurso = comandoEmCurso("!to", 3, ["!"])!;
    const [tocar] = filtrarComandos(BOTS, emCurso);
    expect(aplicarComando("!to agora mesmo", emCurso, tocar!).texto).toBe(
      "!tocar agora mesmo",
    );
  });
});
