import "./Lazy.css";
import {
  Component,
  Fragment,
  Suspense,
  lazy,
  type ComponentType,
  type CSSProperties,
  type ReactNode,
} from "react";
import { i18n } from "@/i18n";
import { useFloatingPanel } from "@/hooks/useFloatingPanel";

export type LazyVariant = "content" | "panel" | "modal" | "inline";

/**
 * Footprint of the component that will arrive. The skeleton uses the same
 * minimum width/height so replacing it does not jump the layout.
 */
export type LazySkeleton =
  | "auto"
  | "form"
  | "form-small"
  | "config"
  | "local-accounts"
  | "permissions"
  | "roles"
  | "share"
  | "theme"
  | "drawer"
  | "audio"
  | "effects"
  | "volume"
  | "stage"
  | "text-room"
  | "none"
  | "vpn";

/**
 * Dynamic import with a cache. Preloading the same feature twice shares the
 * request; a failed import is forgotten so the retry button can try again.
 */
export function lazyWithPreload<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
) {
  let promise: Promise<{ default: T }> | null = null;
  const load = () => {
    if (!promise) {
      promise = factory().catch((error) => {
        // React.lazy keeps a rejected import; the boundary's retry reloads the
        // app, which is the only reliable recovery after a chunk failure.
        promise = null;
        throw error;
      });
    }
    return promise;
  };
  return Object.assign(lazy(load), { preload: load });
}

class LazyErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null; attempt: number }
> {
  state = { error: null as Error | null, attempt: 0 };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="lazy-error" role="alert">
          <span>{i18n.t("lazy.error")}</span>
          <button
            type="button"
            className="lazy-retry"
            onClick={() => window.location.reload()}
          >
            {i18n.t("lazy.retry")}
          </button>
        </div>
      );
    }
    return <Fragment key={this.state.attempt}>{this.props.children}</Fragment>;
  }
}

function SkeletonBars({ count = 3 }: { count?: number }) {
  return (
    <div className="lazy-skeleton__bars" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <span
          key={index}
          style={{ width: `${Math.max(24, 90 - index * 14)}%` }}
        />
      ))}
    </div>
  );
}

function SkeletonCard({
  lines = 3,
  className = "",
}: {
  lines?: number;
  className?: string;
}) {
  return (
    <div className={`lazy-skeleton__card${className ? ` ${className}` : ""}`}>
      <span className="lazy-skeleton__eyebrow" />
      <span className="lazy-skeleton__title" />
      <SkeletonBars count={lines} />
    </div>
  );
}

const loadingLabel = () => i18n.t("lazy.loading");

function statusProps() {
  return {
    role: "status" as const,
    "aria-busy": true,
    "aria-label": loadingLabel(),
  };
}

/** Floating panel anchored to the button that opened it. */
function FloatingSkeleton({
  preset,
  anchor,
}: {
  preset: "effects" | "volume";
  anchor?: DOMRect | null;
}) {
  const { panel, style } = useFloatingPanel<HTMLDivElement>(anchor ?? null);
  return (
    <div
      ref={panel}
      className={`lazy-skeleton__floating lazy-skeleton__floating--${preset}`}
      style={style}
      {...statusProps()}
    >
      <span className="lazy-skeleton__eyebrow" />
      <span className="lazy-skeleton__title" />
      <SkeletonBars count={3} />
    </div>
  );
}

/** Bottom drawer used by the audio panel (360px wide, 86dvh tall). */
function AudioSkeleton({ anchor }: { anchor?: DOMRect | null }) {
  const center = anchor ? anchor.left + anchor.width / 2 : null;
  return (
    <div
      className="lazy-skeleton lazy-skeleton--audio"
      style={
        center === null
          ? undefined
          : ({ "--drawer-centro": `${center}px` } as CSSProperties)
      }
      {...statusProps()}
    >
      <div className="lazy-skeleton__audio-head">
        <span className="lazy-skeleton__eyebrow" />
        <span className="lazy-skeleton__title" />
      </div>
      <div className="lazy-skeleton__audio-body">
        <SkeletonBars count={4} />
        <SkeletonBars count={3} />
        <SkeletonBars count={2} />
      </div>
    </div>
  );
}

/** Side drawer used by the people and chat panels (380px, full height). */
function DrawerSkeleton() {
  return (
    <aside className="lazy-skeleton lazy-skeleton--drawer" {...statusProps()}>
      <div className="lazy-skeleton__drawer-head">
        <span className="lazy-skeleton__eyebrow" />
        <span className="lazy-skeleton__title" />
      </div>
      <div className="lazy-skeleton__drawer-body">
        <SkeletonBars count={9} />
        <SkeletonBars count={3} />
      </div>
    </aside>
  );
}

/** Room stage: heading plus the same participant columns as the real grid. */
function StageSkeleton() {
  return (
    <section className="lazy-skeleton lazy-skeleton--stage" {...statusProps()}>
      <div className="lazy-skeleton__stage-head">
        <div>
          <span className="lazy-skeleton__eyebrow" />
          <span className="lazy-skeleton__title" />
        </div>
        <span className="lazy-skeleton__pill" />
      </div>
      <div className="lazy-skeleton__stage-grid">
        {[0, 1, 2].map((index) => (
          <div key={index} className="lazy-skeleton__participant">
            <span className="lazy-skeleton__avatar" />
            <SkeletonBars count={2} />
          </div>
        ))}
      </div>
    </section>
  );
}

/** Text room: same flex area, 980px column and composer strip. */
function TextRoomSkeleton() {
  return (
    <section className="lazy-skeleton lazy-skeleton--text-room" {...statusProps()}>
      <div className="lazy-skeleton__text-shell">
        <div className="lazy-skeleton__text-head">
          <span className="lazy-skeleton__eyebrow" />
          <span className="lazy-skeleton__title" />
        </div>
        <SkeletonBars count={5} />
        <SkeletonBars count={4} />
        <div className="lazy-skeleton__compose" />
      </div>
    </section>
  );
}

/** Configuration/VPN tabs: keep the height of the loaded form. */
function InlineBlockSkeleton({ preset }: { preset: "config" | "vpn" }) {
  return (
    <div
      className={`lazy-skeleton lazy-skeleton--inline-block lazy-skeleton--${preset}`}
      {...statusProps()}
    >
      <SkeletonCard lines={preset === "vpn" ? 8 : 7} />
    </div>
  );
}

export function ChunkFallback({
  variant = "content",
  skeleton = "auto",
  anchor,
}: {
  variant?: LazyVariant;
  skeleton?: LazySkeleton;
  anchor?: DOMRect | null;
}) {
  if (variant === "inline") {
    if (skeleton === "config" || skeleton === "vpn")
      return <InlineBlockSkeleton preset={skeleton} />;
    return (
      <span className="lazy-inline" {...statusProps()}>
        <span className="lazy-inline__dot" />
        <span className="lazy-inline__dot" />
        <span className="lazy-inline__dot" />
      </span>
    );
  }

  // Portal-only features (detached windows) have nothing to reserve in the
  // window that opened them.
  if (skeleton === "none") return null;
  if (skeleton === "stage") return <StageSkeleton />;
  if (skeleton === "text-room") return <TextRoomSkeleton />;
  if (skeleton === "drawer") return <DrawerSkeleton />;
  if (skeleton === "audio") return <AudioSkeleton anchor={anchor} />;
  if (skeleton === "effects" || skeleton === "volume")
    return <FloatingSkeleton preset={skeleton} anchor={anchor} />;

  return (
    <div
      className={`lazy-skeleton lazy-skeleton--${variant} lazy-skeleton--${skeleton}`}
      {...statusProps()}
    >
      <SkeletonCard lines={variant === "modal" ? 4 : 3} />
    </div>
  );
}

export function LazyLoad({
  children,
  variant = "content",
  skeleton = "auto",
  anchor,
}: {
  children: ReactNode;
  variant?: LazyVariant;
  skeleton?: LazySkeleton;
  anchor?: DOMRect | null;
}) {
  return (
    <LazyErrorBoundary>
      <Suspense
        fallback={
          <ChunkFallback
            variant={variant}
            skeleton={skeleton}
            anchor={anchor}
          />
        }
      >
        {children}
      </Suspense>
    </LazyErrorBoundary>
  );
}
