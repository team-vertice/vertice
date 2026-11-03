import "./PeopleList.css";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { EtiquetaDeCargo } from "@/features/roles/RoleBadge";
import { iniciais } from "@/lib/format";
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
    >
      <span className="people-avatar" aria-hidden="true">
        {iniciais(name)}
      </span>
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
              ? { nome: t("auth.account.owner"), cor: "#f0c674" }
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
export function ListaDePessoas({ code }: { code?: string | null }) {
  const { t } = useTranslation();
  const key = code ?? "";
  const people = usePeople((state) => state.listas[key]);
  const carregando = usePeople((state) => state.carregando[key]);
  const error = usePeople((state) => state.erro[key]);

  useEffect(() => requestPeople(code ?? null, { force: true }), [code]);

  const list = people ?? [];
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
