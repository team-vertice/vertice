// Bot commands in the composer: when `!` is valid, what matches the term and
// how the text looks after choosing. Without DOM — the component only draws.
import { describe, expect, it } from "vitest";
import type { BotWithCommands } from "@/types/signaling-internal";
import { applyCommand, commandInProgress, filterCommands } from "./commands";

const BOTS: BotWithCommands[] = [
  {
    id: "b1",
    userName: "musica",
    displayName: "Música",
    prefix: "!",
    commands: [
      { commandName: "tocar", description: "toca uma faixa" },
      { commandName: "parar" },
    ],
  },
  {
    id: "b2",
    userName: "sino",
    prefix: "!",
    commands: [{ commandName: "ping", description: "responde pong" }],
  },
  // Channel without prefix: does not enter autocomplete.
  { id: "b3", userName: "mudo", prefix: null, commands: [{ commandName: "nada" }] },
];

describe("typing command", () => {
  it("only valid at the beginning of the message and with the channel prefix", () => {
    expect(commandInProgress("!to", 3, ["!"])).toEqual({ start: 0, term: "to", prefix: "!" });
    expect(commandInProgress("!", 1, ["!"])).toEqual({ start: 0, term: "", prefix: "!" });
    // After the first space there is no more command.
    expect(commandInProgress("!tocar agora", 12, ["!"])).toBeNull();
    // In the middle of the text, `!` is punctuation.
    expect(commandInProgress("oi! tudo", 8, ["!"])).toBeNull();
    expect(commandInProgress("to", 2, ["!"])).toBeNull();
    expect(commandInProgress("!to", 3, [])).toBeNull();
  });

  it("without channel prefix, nothing appears", () => {
    expect(commandInProgress("!to", 3, [])).toBeNull();
  });

  it("longest prefix wins", () => {
    expect(commandInProgress("!!to", 4, ["!", "!!"])).toEqual({
      start: 0,
      term: "to",
      prefix: "!!",
    });
  });
});

describe("suggestions", () => {
  it("matches the beginning of the name, without accent and without case", () => {
    const command = commandInProgress("!to", 3, ["!"])!;
    expect(filterCommands(BOTS, command).map((s) => s.name)).toEqual(["tocar"]);
  });

  it("`!` alone shows everything, in the order of the bots", () => {
    const command = commandInProgress("!", 1, ["!"])!;
    expect(filterCommands(BOTS, command).map((s) => `${s.bot}:${s.name}`)).toEqual([
      "Música:tocar",
      "Música:parar",
      "sino:ping",
    ]);
  });

  it("description and bot accompany the suggestion", () => {
    const command = commandInProgress("!pi", 3, ["!"])!;
    const [ping] = filterCommands(BOTS, command);
    expect(ping!).toMatchObject({ name: "ping", description: "responde pong", bot: "sino" });
  });
});

describe("choose the command", () => {
  it("changes the typed part and leaves the cursor for the arguments", () => {
    const command = commandInProgress("!to", 3, ["!"])!;
    const [play] = filterCommands(BOTS, command);
    expect(play).toBeDefined();
    expect(applyCommand("!to", command, play!)).toEqual({
      text: "!tocar ",
      caret: 7,
    });
  });

  it("don't lose what was already there after the command", () => {
    const command = commandInProgress("!to", 3, ["!"])!;
    const [play] = filterCommands(BOTS, command);
    expect(applyCommand("!to agora mesmo", command, play!).text).toBe(
      "!tocar agora mesmo",
    );
  });
});
