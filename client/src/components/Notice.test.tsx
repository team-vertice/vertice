import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Notice } from "./Notice";

describe("Notice", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("does not take up space when there is no message", () => {
    render(<Notice message={null} onExpire={() => {}} />);
    expect(screen.queryByTestId("notice")).not.toBeInTheDocument();
  });

  it("uses the style sheet's floating box, not loose text", () => {
    render(<Notice message="Screen shared." onExpire={() => {}} />);
    expect(screen.getByTestId("notice").className).toContain("toast");
    expect(screen.getByTestId("notice").className).toContain("visible");
  });

  it("warns that it has expired after the agreed duration", () => {
    const onExpire = vi.fn();
    render(<Notice message="Screen shared." onExpire={onExpire} duration={3000} />);
    expect(screen.getByTestId("notice")).toHaveTextContent("Screen shared.");
    vi.advanceTimersByTime(2999);
    expect(onExpire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onExpire).toHaveBeenCalledOnce();
  });
});
