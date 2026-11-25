import "./PeopleList.css";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { UserAvatar } from "@/components/UserAvatar";
import { EtiquetaDeCargo } from "@/features/roles/RoleBadge";
import { requestPeople } from "@/lib/rooms/people";
import { quantasOnline, usePeople } from "@/stores/people";
import type { ChannelPerson } from "@/types/signaling-internal";

function Person({
  code,
  pessoa: person,
}: {
  code?: string | null;
  pessoa: ChannelPerson;
}) {
  const { t } = useTranslation();
  // Invisible is connected, but appears with the offline people.
  const online = person.online && person.status !== "invisivel";
  // Invisible is shown exactly as offline in the list.
  const status =
    person.status === "invisivel"
      ? "offline"
      : (person.status ?? (person.online ? "disponivel" : "offline"));
  const state = t(`presence.${status}`);
  // The nickname is the name that appears in the chat (and what is typed after the `@`). THE
  // login is on the side, small, when it is different.
  const name = person.exibicao ?? person.usuario;
  return (
    <li
      className="people-row"
      data-online={online}
      data-status={person.status ?? undefined}
      data-testid={`pessoa-${code ?? "servidor"}-${person.usuario}`}
      data-moderacao=""
      data-alvo-conta={person.contaId ?? ""}
      data-alvo-nome={person.exibicao ?? person.usuario}
      data-alvo-tag={person.usuario}
      data-alvo-online={online ? "1" : "0"}
      data-alvo-bot={person.bot ? "1" : undefined}
      data-alvo-servidor-mudo={person.serverMuted ? "1" : "0"}
      data-alvo-servidor-surdo={person.serverDeafened ? "1" : "0"}
      data-perfil-usuario={person.usuario}
      data-perfil-nome={name}
      data-perfil-conta={person.contaId ?? ""}
      data-perfil-avatar={person.avatar ?? ""}
      data-perfil-avatar-mime={person.avatarMime ?? ""}
      data-perfil-dono={person.dono ? "1" : "0"}
      data-perfil-bot={person.bot ? "1" : undefined}
      data-perfil-cargo={JSON.stringify(person.cargo ?? null)}
      data-perfil-cargos={JSON.stringify(person.cargos ?? [])}
    >
      <UserAvatar
        name={name}
        avatar={person.avatar}
        avatarMime={person.avatarMime}
        className="people-avatar"
      />
      <span className="people-name">
        {name}
        {person.exibicao && person.exibicao !== person.usuario && (
          <small className="people-login">@{person.usuario}</small>
        )}
        {person.visitante && <small> {t("chat.people.guest")}</small>}
        {person.bot && (
          <small className="people-bot" title={t("chat.people.bot")}>
            BOT
          </small>
        )}
        <EtiquetaDeCargo
          cargo={
            person.dono
              ? { name: t("auth.account.owner"), color: "#f0c674" }
              : (person.cargo ?? null)
          }
          pequena
        />
      </span>
      <span className="people-state" data-status={status}>
        <i className="people-dot" aria-hidden="true" />
        {state}
      </span>
    </li>
  );
}

function Grupo({
  code,
  titulo,
  pessoas: people,
}: {
  code?: string | null;
  titulo: string;
  pessoas: ChannelPerson[];
}) {
  if (!people.length) return null;
  return (
    <section className="people-group" aria-label={titulo}>
      <h4 className="people-title">
        {titulo} · {people.length}
      </h4>
      <ul className="people-list">
        {people.map((person) => (
          <Person
            key={`${person.visitante ? "v" : "c"}:${person.usuario}`}
            code={code}
            pessoa={person}
          />
        ))}
      </ul>
    </section>
  );
}

/**
 * Who sees the channel: the entire list, with those online at the top. Ask for
 * list when opening; After that, the server notifies you of the changes (entered, left,
 * went offline), so the list updates itself.
 */
export function ListaDePessoas({
  code,
  filtro,
}: {
  code?: string | null;
  /** "usuarios" hides bots; "bots" shows only them; "todos"/absent shows everyone. */
  filtro?: "todos" | "usuarios" | "bots";
}) {
  const { t } = useTranslation();
  const key = code ?? "";
  const people = usePeople((state) => state.listas[key]);
  const carregando = usePeople((state) => state.carregando[key]);
  const error = usePeople((state) => state.erro[key]);

  useEffect(() => requestPeople(code ?? null, { force: true }), [code]);

  const list = (people ?? []).filter((person) =>
    filtro === "bots"
      ? Boolean(person.bot)
      : filtro === "usuarios"
        ? !person.bot
        : true,
  );
  const isOnline = (person: ChannelPerson) =>
    person.online && person.status !== "invisivel";
  const online = list.filter(isOnline);
  const offline = list.filter((person) => !isOnline(person));

  return (
    <div className="people" data-testid={`pessoas-${code}`}>
      {error && (
        <p className="chat-notice" role="status">
          {error}
        </p>
      )}
      {!list.length && (
        <p className="people-empty" role="status">
          {carregando
            ? t(code ? "chat.people.loading" : "chat.people.serverLoading")
            : filtro === "bots"
              ? t("chat.people.botsEmpty")
              : t(code ? "chat.people.empty" : "chat.people.serverEmpty")}
        </p>
      )}
      <Grupo
        code={code}
        titulo={t("chat.people.groupOnline")}
        pessoas={online}
      />
      <Grupo
        code={code}
        titulo={t("chat.people.groupOffline")}
        pessoas={offline}
      />
    </div>
  );
}

/**
 * Counting to the balloon: who is online now.
 */
export function useOnlineInChannel(code?: string | null): number {
  const people = usePeople((state) => state.listas[code ?? ""]);
  return quantasOnline(people);
}
