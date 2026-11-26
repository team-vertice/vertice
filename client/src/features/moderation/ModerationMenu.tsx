import "./ModerationMenu.css";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { moderarUsuario } from "@/lib/runtime";
import { useCall } from "@/stores/call";
import type { Permission } from "@/types/roles";

type Acao = "banir" | "mutar" | "ensurdecer";

interface Alvo {
  id?: string;
  contaId?: string;
  nome: string;
  tag: string;
  online: boolean;
  mudoServidor: boolean;
  surdoServidor: boolean;
  x: number;
  y: number;
}

const atributo = (elemento: Element, nome: string) =>
  elemento.getAttribute(`data-alvo-${nome}`) ?? "";

const permitido = (
  perfil: ReturnType<typeof useCall.getState>["profile"],
  key: Permission,
): boolean =>
  Boolean(
    perfil?.owner ||
      perfil?.permissions.includes("administrador") ||
      perfil?.permissions.includes(key),
  );

/**
 * Right-click menu on a participant: ban by IP (and erase what they did), server mute
 * and server deafen. It works by delegation: any element with `data-moderacao` is a
 * target, so the sidebar, the voice stage and the channel people list share it.
 */
export function MenuDeModeracao() {
  const { t } = useTranslation();
  const [alvo, setAlvo] = useState<Alvo | null>(null);

  useEffect(() => {
    const abrir = (event: MouseEvent) => {
      const elemento = (event.target as HTMLElement | null)?.closest(
        "[data-moderacao]",
      );
      if (!elemento) return;
      if (atributo(elemento, "eu") === "1") return;
      if (atributo(elemento, "bot") === "1") return;

      const { profile: perfil, name: nome } = useCall.getState();
      const contaId = atributo(elemento, "conta") || undefined;
      const alvoNome = atributo(elemento, "nome");
      if (!alvoNome) return;
      if (contaId && contaId === perfil?.id) return;
      if (!contaId && alvoNome === nome) return;

      const podeAlguma =
        permitido(perfil, "banir_membros") ||
        permitido(perfil, "silenciar_membros") ||
        permitido(perfil, "ensurdecer_membros");
      if (!podeAlguma) return;

      event.preventDefault();
      setAlvo({
        id: atributo(elemento, "id") || undefined,
        contaId,
        nome: alvoNome,
        tag: atributo(elemento, "tag") || alvoNome,
        online: atributo(elemento, "online") !== "0",
        mudoServidor: atributo(elemento, "servidor-mudo") === "1",
        surdoServidor: atributo(elemento, "servidor-surdo") === "1",
        x: event.clientX,
        y: event.clientY,
      });
    };
    document.addEventListener("contextmenu", abrir);
    return () => document.removeEventListener("contextmenu", abrir);
  }, []);

  useEffect(() => {
    if (!alvo) return;
    const fechar = () => setAlvo(null);
    const teclar = (event: KeyboardEvent) => {
      if (event.key === "Escape") fechar();
    };
    document.addEventListener("pointerdown", fechar);
    document.addEventListener("scroll", fechar, true);
    document.addEventListener("keydown", teclar);
    return () => {
      document.removeEventListener("pointerdown", fechar);
      document.removeEventListener("scroll", fechar, true);
      document.removeEventListener("keydown", teclar);
    };
  }, [alvo]);

  const perfil = useCall((state) => state.profile);
  const itens = useMemo(() => {
    if (!alvo) return [];
    const lista: {
      acao: Acao;
      rotulo: string;
      valor?: boolean;
      alvoTipo?: "ip" | "tag";
      confirmacao?: string;
      permissao: Permission;
      perigo?: boolean;
    }[] = [];
    if (permitido(perfil, "banir_membros")) {
      lista.push({
        acao: "banir",
        alvoTipo: "ip",
        rotulo: t("moderation.banIp"),
        confirmacao: t("moderation.confirmBanIp", { nome: alvo.nome }),
        permissao: "banir_membros",
        perigo: true,
      });
      lista.push({
        acao: "banir",
        alvoTipo: "tag",
        rotulo: t("moderation.banTag", { tag: alvo.tag }),
        confirmacao: t("moderation.confirmBanTag", { tag: alvo.tag }),
        permissao: "banir_membros",
        perigo: true,
      });
    }
    if (permitido(perfil, "silenciar_membros"))
      lista.push({
        acao: "mutar",
        rotulo: alvo.mudoServidor
          ? t("moderation.unmute")
          : t("moderation.mute"),
        valor: !alvo.mudoServidor,
        permissao: "silenciar_membros",
      });
    if (permitido(perfil, "ensurdecer_membros"))
      lista.push({
        acao: "ensurdecer",
        rotulo: alvo.surdoServidor
          ? t("moderation.undeafen")
          : t("moderation.deafen"),
        valor: !alvo.surdoServidor,
        permissao: "ensurdecer_membros",
      });
    return lista;
  }, [alvo, perfil, t]);

  if (!alvo) return null;
  const largura = 230;
  const altura = 44 + itens.length * 38;
  const esquerda = Math.max(8, Math.min(alvo.x, window.innerWidth - largura - 8));
  const topo = Math.max(8, Math.min(alvo.y, window.innerHeight - altura - 8));

  const escolher = (item: (typeof itens)[number]) => {
    const banPorTag = item.acao === "banir" && item.alvoTipo === "tag";
    if (!alvo.online && !banPorTag) return;
    if (item.confirmacao && !window.confirm(item.confirmacao)) return;
    moderarUsuario(
      item.acao,
      {
        id: alvo.id,
        contaId: alvo.contaId,
        nome: alvo.nome,
        tag: alvo.tag,
      },
      item.valor,
      undefined,
      item.alvoTipo,
    );
    setAlvo(null);
  };

  return createPortal(
    <div
      className="moderation-menu"
      role="menu"
      aria-label={t("moderation.menu", { nome: alvo.nome })}
      data-testid="menu-moderacao"
      style={{ left: esquerda, top: topo, width: largura }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <header>
        <strong>{alvo.nome}</strong>
        {!alvo.online && <small>{t("moderation.offline")}</small>}
      </header>
      {itens.map((item) => (
        <button
          key={`${item.acao}:${item.alvoTipo ?? ""}`}
          type="button"
          role="menuitem"
          className={item.perigo ? "is-danger" : ""}
          disabled={
            !alvo.online &&
            !(item.acao === "banir" && item.alvoTipo === "tag")
          }
          data-testid={`moderacao-${item.acao}${item.alvoTipo ? `-${item.alvoTipo}` : ""}`}
          onClick={() => escolher(item)}
        >
          {item.rotulo}
        </button>
      ))}
    </div>,
    document.body,
  );
}
