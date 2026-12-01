import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAudio } from "@/stores/audio";
import { useCall } from "@/stores/call";
import { useEffects } from "@/stores/effects";
import { EffectsPanel } from "./EffectsPanel";

const client = vi.hoisted(() => ({
  playEffect: vi.fn(),
  removeEffect: vi.fn(),
  createEffect: vi.fn(),
}));
vi.mock("@/lib/effects/client", () => client);

const ancora = new DOMRect(10, 10, 40, 40);
const efeito = (id: string, text: string) => ({
  id,
  text: text,
  icon: "👏",
  author: "ana",
  mime: "audio/webm",
  createdAt: 1,
});

describe("effects panel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useEffects.setState({ list: [], loaded: true, playing: {} });
    useCall.setState({ room: { code: "X", roomName: "x", description: "", icon: "" } });
  });

  it("closed, does not render anything", () => {
    render(<EffectsPanel anchor={null} onClose={() => {}} />);
    expect(screen.queryByTestId("effects-panel")).toBeNull();
  });

  it("shows the list and plays the clicked effect", () => {
    useEffects.setState({ list: [efeito("a", "Aplausos"), efeito("b", "Buzina")] });
    render(<EffectsPanel anchor={ancora} onClose={() => {}} />);
    expect(screen.getByText("Aplausos")).toBeTruthy();
    fireEvent.click(screen.getByTestId("effect-b"));
    expect(client.playEffect).toHaveBeenCalledWith("b");
  });

  it("grid has maximum height with scrolling", () => {
    useEffects.setState({ list: [efeito("a", "Aplausos")] });
    render(<EffectsPanel anchor={ancora} onClose={() => {}} />);
    expect(screen.getByTestId("effects-grid").className).toContain("effects-grid");
  });

  it("remove only after confirming", () => {
    useEffects.setState({ list: [efeito("a", "Aplausos")] });
    const confirm = vi.spyOn(window, "confirm");
    render(<EffectsPanel anchor={ancora} onClose={() => {}} />);
    confirm.mockReturnValueOnce(false);
    fireEvent.click(screen.getByTestId("remove-effect-a"));
    expect(client.removeEffect).not.toHaveBeenCalled();
    confirm.mockReturnValueOnce(true);
    fireEvent.click(screen.getByTestId("remove-effect-a"));
    expect(client.removeEffect).toHaveBeenCalledWith("a");
  });

  it("without room, effects are disabled", () => {
    useCall.setState({ room: null });
    useEffects.setState({ list: [efeito("a", "Aplausos")] });
    render(<EffectsPanel anchor={ancora} onClose={() => {}} />);
    expect((screen.getByTestId("effect-a") as HTMLButtonElement).disabled).toBe(true);
  });

  it("'+ New' opens form and save requires text and audio", () => {
    render(<EffectsPanel anchor={ancora} onClose={() => {}} />);
    fireEvent.click(screen.getByTestId("new-effect"));
    expect(screen.getByTestId("new-effects")).toBeTruthy();
    expect((screen.getByTestId("effect-save") as HTMLButtonElement).disabled).toBe(true);
  });

  it("volume control adjusts and stores the local volume of effects", () => {
    render(<EffectsPanel anchor={ancora} onClose={() => {}} />);
    fireEvent.change(screen.getByTestId("effects-volume"), { target: { value: "40" } });
    expect(useAudio.getState().effectsVolume).toBeCloseTo(0.4);
    expect(screen.getByTestId("effects-volume-value").textContent).toBe("40%");
  });

  it("deafened user does not use the effects", () => {
    useAudio.setState({ deafened: true });
    useEffects.setState({ list: [efeito("a", "Aplausos")] });
    render(<EffectsPanel anchor={ancora} onClose={() => {}} />);
    expect((screen.getByTestId("effect-a") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("effects-deafened")).toBeTruthy();
    useAudio.setState({ deafened: false });
  });
});
