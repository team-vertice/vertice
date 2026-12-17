import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  HomeEditError,
  homeMediaSrc,
  homeMediaTypeForFile,
  saveHomeContent,
  uploadHomeMedia,
} from "@/lib/home/client";
import {
  useHome,
  type HomeContent,
  type HomeHero,
  type HomeMedia,
  type HomeTopic,
} from "@/stores/home";

const IMAGE_LIMIT = 30 * 1024 * 1024;
const VIDEO_LIMIT = 100 * 1024 * 1024;
const MEDIA_ACCEPT = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/avif",
  "image/gif",
  "image/bmp",
  "video/mp4",
  "video/x-m4v",
  "video/webm",
  "video/ogg",
  "video/quicktime",
  "video/x-matroska",
  "video/x-msvideo",
  "video/mpeg",
  "video/3gpp",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".avif",
  ".gif",
  ".bmp",
  ".mp4",
  ".m4v",
  ".webm",
  ".ogv",
  ".ogg",
  ".mov",
  ".mkv",
  ".avi",
  ".mpeg",
  ".mpg",
  ".3gp",
].join(",");

const emptyContent = (): HomeContent => ({
  revision: 0,
  hero: { eyebrow: "", title: "", description: "", media: null },
  topics: [],
});

function newId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `topic-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
}

function Media({
  media,
  className,
  label,
}: {
  media: HomeMedia;
  className: string;
  label?: string;
}) {
  if (media.kind === "video")
    return (
      <video
        className={className}
        src={homeMediaSrc(media)}
        controls
        playsInline
        preload="metadata"
        aria-label={label}
      />
    );
  return (
    <img
      className={className}
      src={homeMediaSrc(media)}
      alt={label ?? ""}
      loading="lazy"
    />
  );
}

function TopicCard({ topic }: { topic: HomeTopic }) {
  const { t } = useTranslation();
  const external = /^https?:\/\//i.test(topic.link?.url ?? "");
  return (
    <section className="home-topic" data-testid="home-topic">
      {topic.media && (
        <Media
          media={topic.media}
          className="home-topic__media"
          label={topic.title || undefined}
        />
      )}
      <div className="home-topic__body">
        <div className="home-topic__heading">
          {topic.icon && (
            <span className="home-topic__icon" aria-hidden="true">
              {topic.icon}
            </span>
          )}
          {topic.title && <strong>{topic.title}</strong>}
        </div>
        {topic.description && <p>{topic.description}</p>}
        {topic.link && (
          <a
            className="home-topic__link"
            href={topic.link.url}
            {...(external
              ? { target: "_blank", rel: "noopener noreferrer" }
              : {})}
          >
            {topic.link.label || t("app.homeOpenLink")}
          </a>
        )}
      </div>
    </section>
  );
}

function MediaControls({
  media,
  disabled,
  onFile,
  onRemove,
}: {
  media: HomeMedia | null;
  disabled: boolean;
  onFile: (file: File | undefined) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="home-media-editor">
      <label className={`home-media-button${disabled ? " is-disabled" : ""}`}>
        {media ? t("app.homeChangeMedia") : t("app.homeAddMedia")}
        <input
          type="file"
          accept={MEDIA_ACCEPT}
          disabled={disabled}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            onFile(file);
          }}
        />
      </label>
      {media && (
        <button
          type="button"
          className="home-media-remove"
          onClick={onRemove}
          disabled={disabled}
        >
          {t("app.homeRemoveMedia")}
        </button>
      )}
    </div>
  );
}

function InsertTopic({
  label,
  onInsert,
}: {
  label: string;
  onInsert: () => void;
}) {
  return (
    <div className="home-insert">
      <span className="home-insert__line" aria-hidden="true" />
      <button type="button" className="home-insert__button" onClick={onInsert}>
        + {label}
      </button>
      <span className="home-insert__line" aria-hidden="true" />
    </div>
  );
}

export function HomeScreen({
  content,
  canEdit = false,
  onEditingChange,
}: {
  content: HomeContent | null;
  canEdit?: boolean;
  onEditingChange?: (editing: boolean) => void;
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<HomeContent>(emptyContent);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [noticeError, setNoticeError] = useState(false);

  useEffect(() => {
    onEditingChange?.(editing);
  }, [editing, onEditingChange]);

  useEffect(
    () => () => {
      onEditingChange?.(false);
    },
    [onEditingChange],
  );

  useEffect(() => {
    if (!canEdit && editing) setEditing(false);
  }, [canEdit, editing]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const hero = content?.hero;
  const emptyHero =
    !hero ||
    (!hero.eyebrow && !hero.title && !hero.description && !hero.media);
  const title = emptyHero
    ? t("app.welcomeTitle")
    : hero?.title || t("app.welcomeTitle");
  const description = emptyHero
    ? t("app.welcomeDescription")
    : hero?.description ?? "";

  function startEditing() {
    setDraft(
      content
        ? {
            revision: content.revision,
            hero: { ...content.hero },
            topics: content.topics.map((topic) => ({ ...topic })),
          }
        : emptyContent(),
    );
    setNotice(null);
    setEditing(true);
  }

  function cancelEditing() {
    setEditing(false);
    setNotice(null);
  }

  function updateHero(patch: Partial<HomeHero>) {
    setDraft((current) => ({
      ...current,
      hero: { ...current.hero, ...patch },
    }));
  }

  function updateTopic(index: number, patch: Partial<HomeTopic>) {
    setDraft((current) => ({
      ...current,
      topics: current.topics.map((topic, position) =>
        position === index ? { ...topic, ...patch } : topic,
      ),
    }));
  }

  function addTopic(index: number) {
    setDraft((current) => {
      const topics = [...current.topics];
      topics.splice(index, 0, {
        id: newId(),
        icon: "◌",
        title: "",
        description: "",
        media: null,
        link: null,
      });
      return { ...current, topics };
    });
  }

  function moveTopic(index: number, delta: number) {
    setDraft((current) => {
      const target = index + delta;
      if (target < 0 || target >= current.topics.length) return current;
      const topics = [...current.topics];
      const from = topics[index];
      const to = topics[target];
      if (!from || !to) return current;
      topics[index] = to;
      topics[target] = from;
      return { ...current, topics };
    });
  }

  function removeTopic(index: number) {
    setDraft((current) => ({
      ...current,
      topics: current.topics.filter((_, position) => position !== index),
    }));
  }

  async function pickMedia(
    file: File | undefined,
    apply: (media: HomeMedia | null) => void,
  ) {
    if (!file) return;
    const mediaType = homeMediaTypeForFile(file);
    if (!mediaType) {
      setNoticeError(true);
      setNotice(t("app.homeMediaType"));
      return;
    }
    if (file.size > (mediaType.kind === "video" ? VIDEO_LIMIT : IMAGE_LIMIT)) {
      setNoticeError(true);
      setNotice(t("app.homeMediaLarge"));
      return;
    }
    setBusy(true);
    setNoticeError(false);
    setNotice(t("app.homeUploading"));
    try {
      const media = await uploadHomeMedia(file);
      apply(media);
      setNotice(t("app.homeMediaUploaded"));
    } catch {
      setNoticeError(true);
      setNotice(t("app.homeMediaFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    const hero = draft.hero;
    const empty =
      !hero.eyebrow &&
      !hero.title &&
      !hero.description &&
      !hero.media &&
      !draft.topics.length;
    if (empty && !window.confirm(t("app.homeEmptyConfirm"))) return;
    setBusy(true);
    setNoticeError(false);
    setNotice(t("app.homeSaving"));
    try {
      const saved = await saveHomeContent({
        revision: draft.revision,
        hero: draft.hero,
        topics: draft.topics,
      });
      useHome.getState().setContent(saved);
      setDraft(saved);
      setEditing(false);
      setNotice(t("app.homeSaved"));
    } catch (error) {
      const code = error instanceof HomeEditError ? error.code : "";
      setNoticeError(true);
      if (code === "conflict") setNotice(t("app.homeConflict"));
      else if (code === "sessao-expirada" || code === "nao-autenticado")
        setNotice(t("app.homeSessionExpired"));
      else if (code === "sem-permissao") setNotice(t("app.homeNotAllowed"));
      else if (code === "modo-local") setNotice(t("app.homeLocalMode"));
      else setNotice(t("app.homeSaveFailed"));
    } finally {
      setBusy(false);
    }
  }

  const adminBar = canEdit ? (
    <div className={`home-admin-bar${editing ? " is-editing" : ""}`}>
      {editing ? (
        <>
          <span className="home-admin-bar__label">
            {t("app.homeEditing")}
          </span>
          <div className="home-admin-bar__actions">
            <button type="button" onClick={cancelEditing} disabled={busy}>
              {t("app.homeCancel")}
            </button>
            <button
              type="button"
              className="is-primary"
              onClick={() => void save()}
              disabled={busy}
            >
              {busy ? t("app.homeSaving") : t("app.homeSave")}
            </button>
          </div>
        </>
      ) : (
        <button
          type="button"
          className="home-admin-edit"
          onClick={startEditing}
        >
          {t("app.homeEdit")}
        </button>
      )}
    </div>
  ) : null;

  const noticeLine = notice ? (
    <p
      className={`home-admin-notice${noticeError ? " is-error" : ""}`}
      role="status"
    >
      {notice}
    </p>
  ) : null;

  if (editing) {
    return (
      <>
        {adminBar}
        {noticeLine}

        <div className="welcome-block is-editing">
          <input
            className="home-edit-eyebrow"
            value={draft.hero.eyebrow}
            maxLength={48}
            placeholder={t("app.welcomeEyebrow")}
            aria-label={t("app.homeEyebrowField")}
            onChange={(event) => updateHero({ eyebrow: event.target.value })}
          />
          <input
            className="home-edit-title"
            value={draft.hero.title}
            maxLength={120}
            placeholder={t("app.welcomeTitle")}
            aria-label={t("app.homeTitleField")}
            onChange={(event) => updateHero({ title: event.target.value })}
          />
          <textarea
            className="home-edit-description"
            value={draft.hero.description}
            rows={2}
            maxLength={700}
            placeholder={t("app.welcomeDescription")}
            aria-label={t("app.homeDescriptionField")}
            onChange={(event) =>
              updateHero({ description: event.target.value })
            }
          />
          {draft.hero.media && (
            <Media
              media={draft.hero.media}
              className="home-hero__media"
            />
          )}
          <MediaControls
            media={draft.hero.media}
            disabled={busy}
            onFile={(file) =>
              void pickMedia(file, (media) => updateHero({ media }))
            }
            onRemove={() => updateHero({ media: null })}
          />
        </div>

        <InsertTopic
          label={
            draft.topics.length
              ? t("app.homeAddTopicTop")
              : t("app.homeAddFirstTopic")
          }
          onInsert={() => addTopic(0)}
        />

        {draft.topics.map((topic, index) => (
          <div key={topic.id}>
            <section className="home-topic is-editing">
              {topic.media && (
                <Media
                  media={topic.media}
                  className="home-topic__media"
                />
              )}
              <div className="home-topic__body">
                <div className="home-topic__heading">
                  <input
                    className="home-edit-icon"
                    value={topic.icon}
                    maxLength={16}
                    placeholder="◌"
                    aria-label={t("app.homeIconField")}
                    onChange={(event) =>
                      updateTopic(index, { icon: event.target.value })
                    }
                  />
                  <input
                    className="home-edit-topic-title"
                    value={topic.title}
                    maxLength={80}
                    placeholder={t("app.homeTopicTitlePlaceholder")}
                    aria-label={t("app.homeTopicTitleField")}
                    onChange={(event) =>
                      updateTopic(index, { title: event.target.value })
                    }
                  />
                </div>
                <textarea
                  className="home-edit-topic-description"
                  value={topic.description}
                  rows={2}
                  maxLength={500}
                  placeholder={t("app.homeTopicDescriptionPlaceholder")}
                  aria-label={t("app.homeTopicDescriptionField")}
                  onChange={(event) =>
                    updateTopic(index, { description: event.target.value })
                  }
                />
                <div className="home-edit-link-row">
                  <input
                    value={topic.link?.label ?? ""}
                    maxLength={48}
                    placeholder={t("app.homeLinkLabelPlaceholder")}
                    aria-label={t("app.homeLinkLabelField")}
                    onChange={(event) => {
                      const label = event.target.value;
                      const url = topic.link?.url ?? "";
                      updateTopic(index, {
                        link:
                          label || url
                            ? { label, url }
                            : null,
                      });
                    }}
                  />
                  <input
                    value={topic.link?.url ?? ""}
                    maxLength={500}
                    placeholder={t("app.homeLinkUrlPlaceholder")}
                    aria-label={t("app.homeLinkUrlField")}
                    onChange={(event) => {
                      const url = event.target.value;
                      const label = topic.link?.label ?? "";
                      updateTopic(index, {
                        link:
                          label || url
                            ? { label, url }
                            : null,
                      });
                    }}
                  />
                </div>
                <MediaControls
                  media={topic.media}
                  disabled={busy}
                  onFile={(file) =>
                    void pickMedia(file, (media) =>
                      updateTopic(index, { media }),
                    )
                  }
                  onRemove={() => updateTopic(index, { media: null })}
                />
                <div className="home-topic__edit-actions">
                  <button
                    type="button"
                    onClick={() => moveTopic(index, -1)}
                    disabled={index === 0 || busy}
                    aria-label={t("app.homeMoveUp")}
                    title={t("app.homeMoveUp")}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    onClick={() => moveTopic(index, 1)}
                    disabled={index === draft.topics.length - 1 || busy}
                    aria-label={t("app.homeMoveDown")}
                    title={t("app.homeMoveDown")}
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    className="is-danger"
                    onClick={() => removeTopic(index)}
                    disabled={busy}
                    aria-label={t("app.homeRemoveTopic")}
                    title={t("app.homeRemoveTopic")}
                  >
                    ×
                  </button>
                </div>
              </div>
            </section>
            <InsertTopic
              label={
                index === draft.topics.length - 1
                  ? t("app.homeAddTopicBottom")
                  : t("app.homeInsertTopic")
              }
              onInsert={() => addTopic(index + 1)}
            />
          </div>
        ))}
      </>
    );
  }

  return (
    <>
      {adminBar}
      {noticeLine}
      <div className="welcome-block" data-testid="welcome-block">
        <span className="eyebrow">
          {emptyHero ? t("app.welcomeEyebrow") : hero?.eyebrow}
        </span>
        <h2>{title}</h2>
        {description && <p>{description}</p>}
        {hero?.media && (
          <Media media={hero.media} className="home-hero__media" />
        )}
      </div>
      {(content?.topics ?? []).map((topic) => (
        <TopicCard key={topic.id} topic={topic} />
      ))}
    </>
  );
}
