import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LazyLoad, lazyWithPreload } from "./Lazy";

describe("lazy feature boundary", () => {
  it("shows a skeleton while the chunk loads and caches the import", async () => {
    const factory = vi.fn(async () => ({
      default: () => <div>carregado</div>,
    }));
    const Feature = lazyWithPreload(factory);

    render(
      <LazyLoad variant="content">
        <Feature />
      </LazyLoad>,
    );

    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(await screen.findByText("carregado")).toBeInTheDocument();
    expect(factory).toHaveBeenCalledOnce();

    await Feature.preload();
    expect(factory).toHaveBeenCalledOnce();
  });

  it("shows an error and a retry action when the chunk fails", async () => {
    const factory = vi.fn(async () => {
      throw new Error("chunk unavailable");
    });
    const Feature = lazyWithPreload(factory);

    render(
      <LazyLoad variant="modal">
        <Feature />
      </LazyLoad>,
    );

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Tentar novamente" }),
    ).toBeInTheDocument();
  });
});
