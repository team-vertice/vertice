import { describe, expect, it, vi } from "vitest";
import { capturarDispositivo } from "./microphone";

const preferencias = {
  noiseSuppression: true,
  echoCancellation: true,
  autoGainControl: true,
};
const fluxo = { id: "fluxo" } as unknown as MediaStream;

describe("capturarDispositivo", () => {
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
