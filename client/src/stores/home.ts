// Home screen content published by the server. It is public: the same JSON
// feeds the welcome block before login. A malformed or unavailable response
// simply falls back to the instance's translated defaults.
import { create } from "zustand";
import { serverHttpAddress } from "@/lib/signaling/client";

export type HomeMediaKind = "image" | "video";

export interface HomeMedia {
  id: string;
  kind: HomeMediaKind;
  mime: string;
  url: string;
}

export interface HomeHero {
  eyebrow: string;
  title: string;
  description: string;
  media: HomeMedia | null;
}

export interface HomeLink {
  label: string;
  url: string;
}

export interface HomeTopic {
  id: string;
  icon: string;
  title: string;
  description: string;
  media: HomeMedia | null;
  link: HomeLink | null;
}

export interface HomeContent {
  revision: number;
  hero: HomeHero;
  topics: HomeTopic[];
}

interface HomeState {
  content: HomeContent | null;
  loaded: boolean;
  load: (force?: boolean) => Promise<void>;
  setContent: (content: HomeContent | null) => void;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function absoluteMediaUrl(url: string): string {
  if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(url) || /^(?:data|blob):/i.test(url))
    return url;
  return `${serverHttpAddress().replace(/\/$/, "")}${url.startsWith("/") ? "" : "/"}${url}`;
}

function media(value: unknown): HomeMedia | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Partial<HomeMedia>;
  if (item.kind !== "image" && item.kind !== "video") return null;
  const id = text(item.id);
  const url =
    typeof item.url === "string" && item.url
      ? item.url
      : id
        ? `/home/assets/${id}`
        : "";
  if (!url) return null;
  return {
    id,
    kind: item.kind,
    mime: text(item.mime),
    url: absoluteMediaUrl(url),
  };
}

export function normalizeHomeContent(value: unknown): HomeContent | null {
  if (!value || typeof value !== "object") return null;
  const source = value as {
    hero?: Partial<HomeHero>;
    topics?: unknown[];
  };
  const hero = source.hero ?? {};
  const topics = Array.isArray(source.topics)
    ? source.topics
        .slice(0, 20)
        .map((entry, index): HomeTopic | null => {
          if (!entry || typeof entry !== "object") return null;
          const topic = entry as Partial<HomeTopic>;
          const link =
            topic.link &&
            typeof topic.link.url === "string" &&
            topic.link.url
              ? {
                  label: text(topic.link.label),
                  url: topic.link.url,
                }
              : null;
          return {
            id: text(topic.id) || `topic-${index}`,
            icon: text(topic.icon),
            title: text(topic.title),
            description: text(topic.description),
            media: media(topic.media),
            link,
          };
        })
        .filter(
          (topic): topic is HomeTopic =>
            Boolean(
              topic &&
                (topic.title ||
                  topic.description ||
                  topic.media ||
                  topic.link),
            ),
        )
    : [];
  return {
    revision: Number((value as { revision?: unknown }).revision) || 0,
    hero: {
      eyebrow: text(hero.eyebrow),
      title: text(hero.title),
      description: text(hero.description),
      media: media(hero.media),
    },
    topics,
  };
}

let inFlight: Promise<void> | null = null;

export const useHome = create<HomeState>((set, get) => ({
  content: null,
  loaded: false,
  setContent: (content) => set({ content, loaded: true }),
  load: (force = false) => {
    if (inFlight) return inFlight;
    if (get().loaded && !force) return Promise.resolve();
    inFlight = (async () => {
      try {
        const response = await fetch(`${serverHttpAddress()}/api/home`, {
          cache: "no-store",
        });
        if (!response.ok) throw new Error(`home ${response.status}`);
        set({ content: normalizeHomeContent(await response.json()), loaded: true });
      } catch {
        set({ content: null, loaded: true });
      } finally {
        inFlight = null;
      }
    })();
    return inFlight;
  },
}));

/**
 * Loads the content once and reloads it when the admin saves a new version.
 * Returns the cleanup used by the App effect.
 */
export function connectHome(): () => void {
  const reload = () => {
    void useHome.getState().load(true);
  };
  window.addEventListener("vertice:home-changed", reload);
  void useHome.getState().load();
  return () => window.removeEventListener("vertice:home-changed", reload);
}
