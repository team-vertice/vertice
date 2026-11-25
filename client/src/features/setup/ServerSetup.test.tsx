import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ServerSetup } from "./ServerSetup";

const url = vi.hoisted(() => ({
  normalize: vi.fn((value: string) =>
    value.trim() ? "https://vertice.devcesar.com" : null,
  ),
  save: vi.fn(),
  verify: vi.fn(
    async (): Promise<"ok" | "invalid" | "timeout"> => "ok",
  ),
}));

vi.mock("@/lib/server-url", () => ({
  normalizeServerUrl: url.normalize,
  defaultServer: () => "https://vertice.devcesar.com",
  saveServer: url.save,
  verifyVerticeServer: url.verify,
}));

describe("ServerSetup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    url.normalize.mockImplementation((value) =>
      value.trim() ? "https://vertice.devcesar.com" : null,
    );
    url.verify.mockResolvedValue("ok");
  });

  it("validates the address, saves it and starts the app", async () => {
    const onConnect = vi.fn();
    render(<ServerSetup onConnect={onConnect} />);
    expect(screen.getByTestId<HTMLInputElement>("server-address").value).toBe(
      "https://vertice.devcesar.com",
    );

    fireEvent.change(screen.getByTestId("server-address"), {
      target: { value: "vertice.devcesar.com" },
    });
    fireEvent.click(screen.getByTestId("connect-to-server"));

    await waitFor(() => expect(url.save).toHaveBeenCalledOnce());
    expect(url.save).toHaveBeenCalledWith("https://vertice.devcesar.com");
    expect(onConnect).toHaveBeenCalledOnce();
  });

  it("shows the server refusal without saving", async () => {
    url.verify.mockResolvedValue("invalid");
    render(<ServerSetup />);
    fireEvent.click(screen.getByTestId("connect-to-server"));

    expect(await screen.findByTestId("server-error")).toHaveTextContent(
      "não respondeu como um servidor Vértice",
    );
    expect(url.save).not.toHaveBeenCalled();
  });
});
