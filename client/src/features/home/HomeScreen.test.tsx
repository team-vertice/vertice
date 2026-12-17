import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { HomeContent } from "@/stores/home";
import { HomeScreen } from "./HomeScreen";

const content: HomeContent = {
  revision: 1,
  hero: {
    eyebrow: "boas-vindas",
    title: "Título do admin",
    description: "Descrição do admin",
    media: {
      id: "hero",
      kind: "image",
      mime: "image/png",
      url: "/home/assets/hero",
    },
  },
  topics: [
    {
      id: "topic-1",
      icon: "◌",
      title: "Primeiro tópico",
      description: "Texto do tópico",
      media: {
        id: "gif",
        kind: "image",
        mime: "image/gif",
        url: "/home/assets/gif",
      },
      link: { label: "Abrir", url: "https://example.com" },
    },
    {
      id: "topic-2",
      icon: "▶",
      title: "Com vídeo",
      description: "",
      media: {
        id: "mp4",
        kind: "video",
        mime: "video/mp4",
        url: "/home/assets/mp4",
      },
      link: null,
    },
  ],
};

describe("home screen", () => {
  it("falls back to the translated hero when nothing was published", () => {
    render(<HomeScreen content={null} />);
    expect(
      screen.queryByText("Editar tela inicial"),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Encontre seu ritmo.")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Entre por código. Áudio e tela ficam sob seu controle.",
      ),
    ).toBeInTheDocument();
  });

  it("renders the admin hero and topics with media and links", () => {
    render(<HomeScreen content={content} />);
    expect(screen.getByText("Título do admin")).toBeInTheDocument();
    expect(screen.getByText("Descrição do admin")).toBeInTheDocument();
    expect(screen.getByAltText("")).toHaveAttribute(
      "src",
      "/home/assets/hero",
    );
    expect(screen.getAllByTestId("home-topic")).toHaveLength(2);
    expect(screen.getByAltText("Primeiro tópico")).toHaveAttribute(
      "src",
      "/home/assets/gif",
    );
    expect(screen.getByText("Abrir")).toHaveAttribute(
      "href",
      "https://example.com",
    );
    expect(screen.getByText("Abrir")).toHaveAttribute("target", "_blank");
    expect(
      document.querySelector('video[src="/home/assets/mp4"]'),
    ).toBeInTheDocument();
  });

  it("edits in place and inserts topics at the top and between cards", async () => {
    const onEditingChange = vi.fn();
    const { container } = render(
      <HomeScreen
        content={content}
        canEdit
        onEditingChange={onEditingChange}
      />,
    );

    fireEvent.click(screen.getByText("Editar tela inicial"));
    await waitFor(() => expect(onEditingChange).toHaveBeenCalledWith(true));
    expect(screen.getByLabelText("Título")).toHaveValue("Título do admin");
    expect(container.querySelectorAll(".home-topic.is-editing")).toHaveLength(
      2,
    );

    fireEvent.click(
      screen.getByRole("button", { name: /Adicionar tópico no topo/ }),
    );
    expect(container.querySelectorAll(".home-topic.is-editing")).toHaveLength(
      3,
    );

    fireEvent.click(
      screen.getAllByRole("button", { name: /Inserir tópico aqui/ })[0]!,
    );
    expect(container.querySelectorAll(".home-topic.is-editing")).toHaveLength(
      4,
    );

    fireEvent.click(screen.getByText("Cancelar"));
    await waitFor(() => expect(onEditingChange).toHaveBeenCalledWith(false));
    expect(screen.getByText("Título do admin")).toBeInTheDocument();
  });
});
