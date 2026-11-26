import "./PeopleList.css";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { UserAvatar } from "@/components/UserAvatar";
import { RoleBadge } from "@/features/roles/RoleBadge";
import { requestPeople } from "@/lib/rooms/people";
import { countOnline, usePeople } from "@/stores/people";
import type { ChannelPerson } from "@/types/signaling-internal";

function PersonRow({
  code,
  person,
}: {
  code?: string | null;
  person: ChannelPerson;
}) {
  const { t } = useTranslation();
  // Invisible is connected, but appears with the offline people.
  const online = person.online && person.status !== "invisible";
  // Invisible is shown exactly as offline in the list.
  const status =
    person.status === "invisible"
      ? "offline"
      : (person.status ?? (person.online ? "online" : "offline"));
  const state = t(`presence.${status}`);
  // The nickname is the name that appears in the chat (and what is typed after the `@`). The
  // login is on the side, small, when it is different.
  const name = person.displayName ?? person.userName;
  return (
    <li
      className="people-row"
      data-online={online}
      data-status={person.status ?? undefined}
      data-testid={`person-${code ?? "server"}-${person.userName}`}
      data-moderation=""
      data-target-account-id={person.accountId ?? ""}
      data-target-name={person.displayName ?? person.userName}
      data-target-tag={person.userName}
      data-target-online={online ? "1" : "0"}
      data-target-bot={person.bot ? "1" : undefined}
      data-target-server-muted={person.serverMuted ? "1" : "0"}
      data-target-server-deafened={person.serverDeafened ? "1" : "0"}
      data-profile-user-name={person.userName}
      data-profile-name={name}
      data-profile-account-id={person.accountId ?? ""}
      data-profile-avatar={person.avatar ?? ""}
      data-profile-avatar-mime={person.avatarMime ?? ""}
      data-profile-owner={person.owner ? "1" : "0"}
      data-profile-bot={person.bot ? "1" : undefined}
      data-profile-role={JSON.stringify(person.role ?? null)}
      data-profile-roles={JSON.stringify(person.roles ?? [])}
    >
      <UserAvatar
        name={name}
        avatar={person.avatar}
        avatarMime={person.avatarMime}
        className="people-avatar"
      />
      <span className="people-name">
        {name}
        {person.displayName && person.displayName !== person.userName && (
          <small className="people-login">@{person.userName}</small>
        )}
        {person.guest && <small> {t("chat.people.guest")}</small>}
        {person.bot && (
          <small className="people-bot" title={t("chat.people.bot")}>
            BOT
          </small>
        )}
        <RoleBadge
          role={
            person.owner
              ? { name: t("auth.account.owner"), color: "#f0c674" }
              : (person.role ?? null)
          }
          small
        />
      </span>
      <span className="people-state" data-status={status}>
        <i className="people-dot" aria-hidden="true" />
        {state}
      </span>
    </li>
  );
}

function PeopleGroup({
  code,
  title,
  people,
}: {
  code?: string | null;
  title: string;
  people: ChannelPerson[];
}) {
  if (!people.length) return null;
  return (
    <section className="people-group" aria-label={title}>
      <h4 className="people-title">
        {title} · {people.length}
      </h4>
      <ul className="people-list">
        {people.map((person) => (
          <PersonRow
            key={`${person.guest ? "v" : "c"}:${person.userName}`}
            code={code}
            person={person}
          />
        ))}
      </ul>
    </section>
  );
}

/**
 * Who sees the channel: the entire list, with those online at the top. Ask for the
 * list when opening; after that, the server notifies you of the changes (entered, left,
 * went offline), so the list updates itself.
 */
export function PeopleList({
  code,
  filter,
}: {
  code?: string | null;
  /** "users" hides bots; "bots" shows only them; "all"/absent shows everyone. */
  filter?: "all" | "users" | "bots";
}) {
  const { t } = useTranslation();
  const key = code ?? "";
  const people = usePeople((state) => state.lists[key]);
  const loading = usePeople((state) => state.loading[key]);
  const error = usePeople((state) => state.error[key]);

  useEffect(() => requestPeople(code ?? null, { force: true }), [code]);

  const list = (people ?? []).filter((person) =>
    filter === "bots"
      ? Boolean(person.bot)
      : filter === "users"
        ? !person.bot
        : true,
  );
  const isOnline = (person: ChannelPerson) =>
    person.online && person.status !== "invisible";
  const online = list.filter(isOnline);
  const offline = list.filter((person) => !isOnline(person));

  return (
    <div className="people" data-testid={`people-${code}`}>
      {error && (
        <p className="chat-notice" role="status">
          {error}
        </p>
      )}
      {!list.length && (
        <p className="people-empty" role="status">
          {loading
            ? t(code ? "chat.people.loading" : "chat.people.serverLoading")
            : filter === "bots"
              ? t("chat.people.botsEmpty")
              : t(code ? "chat.people.empty" : "chat.people.serverEmpty")}
        </p>
      )}
      <PeopleGroup
        code={code}
        title={t("chat.people.groupOnline")}
        people={online}
      />
      <PeopleGroup
        code={code}
        title={t("chat.people.groupOffline")}
        people={offline}
      />
    </div>
  );
}

/**
 * Counting to the balloon: who is online now.
 */
export function useOnlineInChannel(code?: string | null): number {
  const people = usePeople((state) => state.lists[code ?? ""]);
  return countOnline(people);
}
