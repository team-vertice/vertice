import "./Lazy.css";
import {
  Component,
  Fragment,
  Suspense,
  lazy,
  type ComponentType,
  type ReactNode,
} from "react";
import { i18n } from "@/i18n";

export type LazyVariant = "content" | "panel" | "modal" | "inline";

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
        <span key={index} style={{ width: `${90 - index * 18}%` }} />
      ))}
    </div>
  );
}

export function ChunkFallback({
  variant = "content",
}: {
  variant?: LazyVariant;
}) {
  if (variant === "inline") {
    return (
      <span className="lazy-inline" role="status" aria-label={i18n.t("lazy.loading")}>
        <span className="lazy-inline__dot" />
        <span className="lazy-inline__dot" />
        <span className="lazy-inline__dot" />
      </span>
    );
  }
  return (
    <div
      className={`lazy-skeleton lazy-skeleton--${variant}`}
      role="status"
      aria-label={i18n.t("lazy.loading")}
      aria-busy="true"
    >
      <div className="lazy-skeleton__card">
        <span className="lazy-skeleton__eyebrow" />
        <span className="lazy-skeleton__title" />
        <SkeletonBars />
      </div>
    </div>
  );
}

export function LazyLoad({
  children,
  variant = "content",
}: {
  children: ReactNode;
  variant?: LazyVariant;
}) {
  return (
    <LazyErrorBoundary>
      <Suspense fallback={<ChunkFallback variant={variant} />}>
        {children}
      </Suspense>
    </LazyErrorBoundary>
  );
}
