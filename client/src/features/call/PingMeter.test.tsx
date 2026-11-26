import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useCall } from "@/stores/call";
import { PingMeter } from "./PingMeter";

describe("ping meter", () => {
  beforeEach(() =>
    useCall.setState({ latency: null, connection: "conectado" }),
  );

  it("says it hasn't measured yet, instead of showing zero", () => {
    render(<PingMeter />);
    expect(screen.getByTestId("ping")).toHaveTextContent("--");
  });

  it("shows the measured time", () => {
    useCall.setState({ latency: 42 });
    render(<PingMeter />);
    expect(screen.getByTestId("ping")).toHaveTextContent("42 ms");
  });

  it("classifies quality by range", () => {
    const qualityOf = (ms: number) => {
      useCall.setState({ latency: ms });
      const { unmount } = render(<PingMeter />);
      const value = screen.getByTestId("ping").dataset.quality;
      unmount();
      return value;
    };
    expect(qualityOf(30)).toBe("good");
    expect(qualityOf(150)).toBe("medium");
    expect(qualityOf(900)).toBe("bad");
  });

  it("does not pretend to be sub-millisecond accurate", () => {
    useCall.setState({ latency: 0 });
    render(<PingMeter />);
    expect(screen.getByTestId("ping")).toHaveTextContent("<1 ms");
  });

  it("explains the number to anyone who passes the pointer", () => {
    useCall.setState({ latency: 42 });
    render(<PingMeter />);
    expect(screen.getByTestId("ping")).toHaveAttribute(
      "title",
      "conexão boa — 42 ms até o servidor",
    );
  });

  it("deletes the measurement when the connection drops, so as not to lie", () => {
    useCall.setState({ latency: 42, connection: "reconectando" });
    render(<PingMeter />);
    expect(screen.getByTestId("ping").className).toContain("is-parada");
  });
});
