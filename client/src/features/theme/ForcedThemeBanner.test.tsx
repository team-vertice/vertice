import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useTheme } from "@/stores/theme";
import { ForcedThemeBanner } from "./ForcedThemeBanner";

describe("forced theme banner", () => {
  afterEach(() => {
    useTheme.setState({ forced: null });
  });

  it("can be closed without changing the active theme", () => {
    useTheme.setState({
      forced: {
        key: "server:event",
        themeId: "event",
        eventId: "event",
        serverUrl: "http://server.test",
        baselineId: "preset-vertice",
      },
    });
    render(<ForcedThemeBanner />);
    expect(screen.getByTestId("forced-theme")).toBeInTheDocument();
    expect(screen.getByText("Tema de evento")).toBeInTheDocument();
    expect(screen.getByText("Manter meu tema")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("forced-theme-close"));
    expect(screen.queryByTestId("forced-theme")).not.toBeInTheDocument();
    expect(useTheme.getState().forced?.themeId).toBe("event");
  });
});
