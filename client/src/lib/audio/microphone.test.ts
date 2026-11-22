import { describe, expect, it, vi } from "vitest";
import { capturarDispositivo, compensatedGain } from "./microphone";

const preferencias = {
  noiseSuppression: true,
  echoCancellation: true,
  autoGainControl: false,
};
const fluxo = { id: "fluxo" } as unknown as MediaStream;

describe("ganho compensado", () => {
  it("100% novo equivale ao antigo 200% (escala 2x)", () => {
    expect(compensatedGain(1, "off")).toBe(2);
    expect(compensatedGain(1, "web")).toBe(2);
    expect(compensatedGain(1, "rnnoise")).toBeCloseTo(3.9631, 3);
  });

  it("200% novo equivale ao antigo 400% (escala 4x)", () => {
    expect(compensatedGain(2, "off")).toBe(4);
    expect(compensatedGain(2, "web")).toBe(4);
    expect(compensatedGain(2, "rnnoise")).toBeCloseTo(7.9261, 3);
    expect(compensatedGain(0, "rnnoise")).toBe(0);
  });
});

describe("capturarDispositivo", () => {
  it("força o AGC desligado durante o experimento", async () => {
    const capturar = vi.fn().mockResolvedValue(fluxo);
    await capturarDispositivo(
      capturar,
      { ...preferencias, autoGainControl: true },
      "mic-usb",
    );
    expect(capturar).toHaveBeenCalledWith(
      expect.objectContaining({ autoGainControl: false }),
    );
  });

  it("pede exatamente o microfone escolhido", async () => {
    const capturar = vi.fn().mockResolvedValue(fluxo);
    const resultado = await capturarDispositivo(capturar, preferencias, "mic-usb");
    expect(capturar).toHaveBeenCalledWith({
      ...preferencias,
      channelCount: 1,
      deviceId: { exact: "mic-usb" },
    });
    expect(resultado).toEqual({ fluxo, idUsado: "mic-usb" });
  });

  it("no choice, use the system default", async () => {
    const capturar = vi.fn().mockResolvedValue(fluxo);
    await capturarDispositivo(capturar, preferencias, "");
    expect(capturar).toHaveBeenCalledWith({ ...preferencias, channelCount: 1 });
  });

  it("drops to default when the chosen one no longer exists", async () => {
    const capturar = vi
      .fn()
      .mockRejectedValueOnce(new DOMException("sumiu", "OverconstrainedError"))
      .mockResolvedValue(fluxo);
    const resultado = await capturarDispositivo(capturar, preferencias, "mic-usb");
    expect(capturar).toHaveBeenLastCalledWith({ ...preferencias, channelCount: 1 });
    expect(resultado).toEqual({ fluxo, idUsado: "" });
  });

  it("permission denied does not turn into capture from another microphone", async () => {
    const negado = new DOMException("não", "NotAllowedError");
    const capturar = vi.fn().mockRejectedValue(negado);
    await expect(capturarDispositivo(capturar, preferencias, "mic-usb")).rejects.toBe(negado);
    expect(capturar).toHaveBeenCalledTimes(1);
  });
});
