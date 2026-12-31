import "./RoomPreview.css";
import { useTranslation } from "react-i18next";
import { StatusIcons } from "@/components/Icons/status";
import { RoleBadge } from "@/features/roles/RoleBadge";
import { UserAvatar } from "@/components/UserAvatar";
import { useApps } from "@/stores/apps";
import { useCall } from "@/stores/call";
import type { RoomSummary } from "@/types/signaling";

/**
 * The voice room whose chat is open in the drawer, designed for reading only.
 *
 * It's "reading without entering" brought to the screen: it shows who is in the room (even if
 * no one), the microphone status and which call you continue from — no video,
 * volume, "drawing attention" or any other gesture that only makes sense for
 * who is inside. Enter is the button on the drawer itself.
 */
export function RoomPreview({ room }: { room: RoomSummary }) {
  const { t } = useTranslation();
  const current = useCall((state) => state.room);
  const sessions = useApps((state) => state.sessions);
  const people = room.participants ?? [];
  const inApp = (id: string) =>
    sessions.some((session) =>
      session.participants.some((person) => person.id === id),
    );

  return (
    <section
      className="voice-stage preview"
      aria-labelledby="previewTitle"
      data-testid="room-preview"
    >
      <div className="section-heading">
        <div>
          <span className="eyebrow">
            {t("call.preview.readingWithoutJoining")}
          </span>
          <h3 id="previewTitle">
            <span data-testid="preview-count">{room.count}</span>{" "}
            {room.count === 1
              ? t("call.preview.onePerson")
              : t("call.preview.manyPeople")}
          </h3>
        </div>
        <span className="live-pill">
          <i /> {t("call.preview.live")}
        </span>
      </div>

      <p className="preview-notice" data-testid="notice-preview">
        {current
          ? t("call.preview.continuesInVoice", {
              sala: current.roomName,
              salaLida: room.roomName,
            })
          : t("call.preview.reading", { sala: room.roomName })}
      </p>

      {people.length > 0 ? (
        <div className="participant-grid">
          {people.map((person, index) => (
            <article
              className="participant"
              key={person.id}
              data-testid={`preview-${person.id}`}
            >
              <UserAvatar
                name={person.displayName ?? person.userName}
                avatar={person.avatar}
                avatarMime={person.avatarMime}
                speaking={false}
                colorIndex={index}
              />
              <strong className="participant-name">{person.displayName ?? person.userName}</strong>
              {person.bot && (
                <small className="bot-tag" title={t("call.stage.bot")}>
                  BOT
                </small>
              )}
              <span className="participant-state">
                <RoleBadge role={person.role ?? null} small />
                {(person.deafened ||
                  person.muted ||
                  person.screenSharing ||
                  person.camera ||
                  inApp(person.id)) && (
                  <span
                    className={`control-icon ${
                      person.deafened || person.muted ? "is-off" : "is-on"
                    }`}
                    title={[
                      person.deafened
                        ? t("call.preview.deafened")
                        : person.muted
                          ? t("call.preview.muted")
                          : "",
                      person.screenSharing ? t("call.preview.sharing") : "",
                      person.camera ? t("call.preview.camera") : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    <StatusIcons
                      participantId={person.id}
                      muted={person.muted}
                      deafened={person.deafened}
                      sharing={person.screenSharing}
                      camera={person.camera}
                    />
                  </span>
                )}
              </span>
            </article>
          ))}
        </div>
      ) : (
        <p className="preview-empty" data-testid="empty-preview">
          {t("call.preview.empty")}
        </p>
      )}
    </section>
  );
}
