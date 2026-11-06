import "./UserCard.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { UserAvatar } from "@/components/UserAvatar";
import { EtiquetaDeCargo } from "@/features/roles/RoleBadge";
import {
  assignRole,
  listMembers,
  listRoles,
  removeRoleFrom,
} from "@/lib/roles/client";
import { useCall } from "@/stores/call";
import { useRoles } from "@/stores/roles";
import type { CargoResumido } from "@/types/roles";

interface Aberto {
  nome: string;
  usuario: string;
  contaId: string;
  avatar: string;
  avatarMime: string;
  cargos: CargoResumido[];
  cargo: CargoResumido | null;
  dono: boolean;
  bot: boolean;
  rect: DOMRect;
}

const valor = (elemento: Element, nome: string) =>
  elemento.getAttribute(`data-perfil-${nome}`) ?? "";

function lerCargos(raw: string): CargoResumido[] {
  try {
    const lido = JSON.parse(raw || "[]");
    return Array.isArray(lido)
      ? lido.filter((item) => item && typeof item.nome === "string")
      : [];
  } catch {
    return [];
  }
}

function lerCargo(raw: string): CargoResumido | null {
  try {
    const lido = JSON.parse(raw || "null");
    return lido && typeof lido.nome === "string" ? lido : null;
  } catch {
    return null;
  }
}

/**
 * Small floating profile card: big avatar, display name and roles. Opens when a
 * participant anywhere is clicked and closes when the click goes outside.
 */
export function CartaoDeUsuario() {
  const { t } = useTranslation();
  const [aberto, setAberto] = useState<Aberto | null>(null);
  const [menuCargos, setMenuCargos] = useState(false);
  const [tela, setTela] = useState(() => ({
    largura: window.innerWidth,
    altura: window.innerHeight,
  }));
  const cartao = useRef<HTMLElement>(null);

  useEffect(() => {
    const abrir = (event: MouseEvent) => {
      const ignorarAte = Number(
        document.documentElement.dataset.ignorarPerfil ?? 0,
      );
      if (ignorarAte && Date.now() - ignorarAte < 400) {
        delete document.documentElement.dataset.ignorarPerfil;
        return;
      }
      const alvo = event.target as HTMLElement | null;
      if (alvo?.closest("button, a, input, textarea, select")) return;
      const elemento = alvo?.closest("[data-perfil-usuario]");
      if (!elemento) return;
      const rect = elemento.getBoundingClientRect();
      setAberto({
        nome: valor(elemento, "nome"),
        usuario: valor(elemento, "usuario"),
        contaId: valor(elemento, "conta"),
        avatar: valor(elemento, "avatar"),
        avatarMime: valor(elemento, "avatar-mime"),
        cargos: lerCargos(valor(elemento, "cargos")),
        cargo: lerCargo(valor(elemento, "cargo")),
        dono: valor(elemento, "dono") === "1",
        bot: valor(elemento, "bot") === "1",
        rect,
      });
      setMenuCargos(false);
    };
    document.addEventListener("click", abrir);
    return () => document.removeEventListener("click", abrir);
  }, []);

  useEffect(() => {
    if (!aberto) return;
    const fecharFora = (event: PointerEvent) => {
      if (cartao.current?.contains(event.target as Node)) return;
      setAberto(null);
    };
    const teclar = (event: KeyboardEvent) => {
      if (event.key === "Escape") setAberto(null);
    };
    const redimensionar = () =>
      setTela({ largura: window.innerWidth, altura: window.innerHeight });
    const rolar = (event: Event) => {
      if (cartao.current?.contains(event.target as Node)) return;
      setAberto(null);
    };
    document.addEventListener("pointerdown", fecharFora);
    document.addEventListener("keydown", teclar);
    document.addEventListener("scroll", rolar, true);
    window.addEventListener("resize", redimensionar);
    return () => {
      document.removeEventListener("pointerdown", fecharFora);
      document.removeEventListener("keydown", teclar);
      document.removeEventListener("scroll", rolar, true);
      window.removeEventListener("resize", redimensionar);
    };
  }, [aberto]);

  const perfil = useCall((state) => state.perfil);
  const cargosDoSistema = useRoles((state) => state.cargos);
  const membros = useRoles((state) => state.membros);
  const meuCargoMaximo = useRoles((state) => state.meuCargoMaximo);
  const salvandoCargo = useRoles((state) => state.salvando);
  const erroDeCargo = useRoles((state) => state.erro);
  const podeGerenciar = Boolean(
    perfil?.dono ||
      perfil?.permissoes.includes("administrador") ||
      perfil?.permissoes.includes("gerenciar_membros"),
  );
  const cargosAtuais = useMemo(() => {
    if (!aberto) return [];
    const atualizados = membros.find(
      (membro) => membro.contaId === aberto.contaId,
    )?.cargos;
    return atualizados ?? aberto.cargos;
  }, [aberto, membros]);
  const cargosExibidos = useMemo(() => {
    if (!aberto) return [];
    const lista = [...cargosAtuais];
    if (
      aberto.cargo?.dono &&
      !lista.some((cargo) => "dono" in cargo && cargo.dono)
    )
      lista.unshift(aberto.cargo);
    return lista;
  }, [aberto, cargosAtuais]);
  const opcoesDeCargo = useMemo(() => {
    const atuais = new Set(cargosAtuais.map((cargo) => cargo.id));
    return cargosDoSistema.filter(
      (cargo) =>
        !atuais.has(cargo.id) &&
        (perfil?.dono || meuCargoMaximo === 0 || cargo.posicao < meuCargoMaximo),
    );
  }, [cargosDoSistema, cargosAtuais, perfil?.dono, meuCargoMaximo]);

  useEffect(() => {
    if (!aberto || !podeGerenciar || aberto.bot || !aberto.contaId) return;
    // The card edits roles: keep the member list fresh for this account so the
    // badges reflect removals/additions.
    listMembers();
  }, [aberto, podeGerenciar]);

  if (!aberto) return null;

  const MARGEM = 12;
  // 1/3 narrower than the original 280px card.
  const largura = Math.min(187, tela.largura - MARGEM * 2);
  const altura = 190;
  let esquerda: number;
  if (tela.largura < 560) {
    esquerda = Math.max(MARGEM, (tela.largura - largura) / 2);
  } else if (aberto.rect.right + MARGEM + largura <= tela.largura) {
    esquerda = aberto.rect.right + MARGEM;
  } else {
    esquerda = Math.max(MARGEM, aberto.rect.left - largura - MARGEM);
  }
  const topo = Math.max(
    MARGEM,
    Math.min(aberto.rect.top, tela.altura - altura - MARGEM),
  );
  const menuAcima = topo + altura + 240 > tela.altura;

  return createPortal(
    <aside
      ref={cartao}
      className="user-card"
      role="dialog"
      aria-label={t("profile.cardAria", { nome: aberto.nome })}
      data-testid="cartao-de-usuario"
      style={{ left: esquerda, top: topo, width: largura }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <UserAvatar
        name={aberto.nome}
        avatar={aberto.avatar}
        avatarMime={aberto.avatarMime}
        loop
        className="user-card__avatar"
      />
      <strong className="user-card__name">
        {aberto.nome}
        {aberto.bot && <small className="user-card__bot">BOT</small>}
      </strong>
      <div className="user-card__roles">
        {cargosExibidos.length > 0 ? (
          cargosExibidos.map((cargo, indice) => (
            <span
              className="user-card__badge"
              key={`${cargo.id ?? cargo.nome}:${indice}`}
            >
              {podeGerenciar &&
                !aberto.bot &&
                aberto.contaId &&
                cargo.id &&
                !("dono" in cargo && cargo.dono) &&
                aberto.contaId !== perfil?.id && (
                  <button
                    type="button"
                    className="user-card__remove"
                    title={t("profile.removeRole", { nome: cargo.nome })}
                    aria-label={t("profile.removeRole", { nome: cargo.nome })}
                    data-testid={`remover-cargo-${cargo.id}`}
                    onClick={() =>
                      removeRoleFrom(aberto.contaId, cargo.id as string)
                    }
                  >
                    ×
                  </button>
                )}
              <EtiquetaDeCargo cargo={cargo} pequena />
            </span>
          ))
        ) : (
          <span className="user-card__empty">{t("roles.noRole")}</span>
        )}
        {podeGerenciar && !aberto.bot && aberto.contaId && (
          <span className="user-card__add">
            <button
              type="button"
              className="user-card__add-button"
              title={t("profile.addRole")}
              aria-label={t("profile.addRole")}
              aria-expanded={menuCargos}
              data-testid="adicionar-cargo"
              onClick={() => {
                if (!menuCargos) {
                  useRoles.getState().definirErro(null);
                  if (!cargosDoSistema.length) listRoles();
                  listMembers();
                }
                setMenuCargos((abertoMenu) => !abertoMenu);
              }}
            >
              +
            </button>
            {menuCargos && (
              <div
                className={`user-card__role-menu${menuAcima ? " is-above" : ""}`}
                role="menu"
                aria-label={t("profile.chooseRole")}
              >
                {opcoesDeCargo.length > 0 ? (
                  opcoesDeCargo.map((cargo) => (
                    <button
                      key={cargo.id}
                      type="button"
                      role="menuitem"
                      disabled={salvandoCargo}
                      onClick={() => assignRole(aberto.contaId, cargo.id)}
                    >
                      <EtiquetaDeCargo cargo={cargo} pequena />
                    </button>
                  ))
                ) : (
                  <span className="user-card__empty">
                    {cargosDoSistema.length
                      ? t("profile.noRolesToAdd")
                      : t("profile.loadingRoles")}
                  </span>
                )}
                {erroDeCargo && (
                  <span className="user-card__error">{erroDeCargo}</span>
                )}
              </div>
            )}
          </span>
        )}
      </div>
      {erroDeCargo && !menuCargos && (
        <span className="user-card__error">{erroDeCargo}</span>
      )}
    </aside>,
    document.body,
  );
}
