import { beforeEach, describe, expect, it } from "vitest";
import { useStreaming } from "./streaming";

describe("stream store", () => {
  beforeEach(() => {
    localStorage.clear();
    useStreaming.setState({
      mode: "grid",
      modeChosenByUser: false,
      streams: [],
    });
  });

  it("highlights the first stream that appears on its own", () => {
    useStreaming.getState().setStreams(["peer-1"]);
    expect(useStreaming.getState().mode).toBe("spotlight");
  });

  it("does not override the mode the user chose", () => {
    useStreaming.getState().setMode("grid");
    useStreaming.getState().setStreams(["peer-1"]);
    expect(useStreaming.getState().mode).toBe("grid");
  });

  it("goes back to the grid when no one else shares", () => {
    useStreaming.getState().setStreams(["peer-1"]);
    useStreaming.getState().setStreams([]);
    expect(useStreaming.getState().mode).toBe("grid");
  });

  it("opens the selector with the default output selected", () => {
    useStreaming.getState().openSelector({
      sources: [{ id: "tela:0", name: "Tela 1", kind: "screen", thumbnail: null, icon: null }],
      outputs: [
        { id: "a", name: "Fones", isDefault: false },
        { id: "b", name: "Alto-falantes", isDefault: true },
      ],
      audioAvailable: true,
      audioExcludesSelf: true,
      audioMode: "virtual-source",
    });
    const state = useStreaming.getState();
    expect(state.selectedOutput).toBe("b");
    expect(state.withAudio).toBe(true);
    expect(state.selectedSource).toBeNull();
  });
});
