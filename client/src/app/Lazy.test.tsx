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

  it("keeps the footprint preset of the component that is loading", () => {
    const Feature = lazyWithPreload(
      () => new Promise(() => undefined) as Promise<{ default: () => null }>,
    );
    render(
      <LazyLoad variant="modal" skeleton="form">
        <Feature />
      </LazyLoad>,
    );
    const fallback = screen.getByRole("status");
    expect(fallback).toHaveClass("lazy-skeleton--modal");
    expect(fallback).toHaveClass("lazy-skeleton--form");
  });

  it("uses the tall config placeholder in the login settings tab", () => {
    const Feature = lazyWithPreload(
      () => new Promise(() => undefined) as Promise<{ default: () => null }>,
    );
    render(
      <LazyLoad variant="inline" skeleton="config">
        <Feature />
      </LazyLoad>,
    );
    expect(screen.getByRole("status")).toHaveClass("lazy-skeleton--config");
  });

  it("reserves nothing for portal-only windows", () => {
    const Feature = lazyWithPreload(
      () => new Promise(() => undefined) as Promise<{ default: () => null }>,
    );
    const { container } = render(
      <LazyLoad variant="content" skeleton="none">
        <Feature />
      </LazyLoad>,
    );
    expect(container).toBeEmptyDOMElement();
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
