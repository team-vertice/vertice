import { useEffect, useMemo, useState } from "react";
import { themeAssetUrl } from "@/lib/theme/local-library";
import { absoluteThemeUrl } from "@/lib/theme/url";
import { resolvePalette } from "@/stores/theme";
import type { ResolvedThemePalette, Theme } from "@/types/theme";

function luminance(color: string): number {
  const match = /^#([0-9a-f]{6})$/i.exec(color || "");
  if (!match) return 0.2;
  const value = parseInt(match[1]!, 16);
  const channels = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map(
    (channel) => {
      const c = channel / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    },
  );
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

function inkFor(surface: string, palette: ResolvedThemePalette): string {
  const light = palette.inkLight ?? "#101312";
  return luminance(surface) > 0.48 ? light : palette.ink;
}

/** Same rule as the CSS `--on-accent`/`--avatar-*-ink` tokens. */
function accentInk(color: string): string {
  return luminance(color) > 0.48 ? "#0b0d0c" : "#ffffff";
}

function useBackgroundUrl(theme: Theme): string | null {
  const [url, setUrl] = useState<string | null>(
    theme.background.kind === "media" && theme.background.url
      ? absoluteThemeUrl(theme.background.url)
      : null,
  );
  useEffect(() => {
    let alive = true;
    if (theme.background.kind !== "media") {
      setUrl(null);
      return;
    }
    if (theme.background.assetId) {
      void themeAssetUrl(theme.background.assetId).then((resolved) => {
        if (!alive) return;
        if (resolved) setUrl(resolved);
        else if (theme.background.kind === "media" && theme.background.url)
          setUrl(absoluteThemeUrl(theme.background.url));
        else setUrl(null);
      });
      return;
    }
    if (theme.background.url) {
      setUrl(absoluteThemeUrl(theme.background.url));
      return;
    }
    setUrl(null);
    return () => {
      alive = false;
    };
  }, [theme.background]);
  return url;
}

export function ThemePreview({
  theme,
  className = "",
  mock = false,
}: {
  theme: Theme;
  className?: string;
  mock?: boolean;
}) {
  const url = useBackgroundUrl(theme);
  const palette = resolvePalette(theme.palette);
  const style = useMemo(() => {
    if (theme.background.kind === "solid")
      return { backgroundColor: theme.background.color };
    if (theme.background.kind === "gradient")
      return {
        backgroundImage: `linear-gradient(${theme.background.angle}deg, ${theme.background.from}, ${theme.background.to})`,
      };
    return url
      ? {
          backgroundImage: `url("${url.replace(/"/g, '\\"')}")`,
          backgroundSize: theme.fit,
          backgroundPosition: theme.position,
          backgroundRepeat: "no-repeat",
        }
      : {};
  }, [theme, url]);

  return (
    <div className={`theme-preview ${className}`.trim()} aria-hidden="true">
      <div
        className="theme-preview__image"
        style={{
          ...style,
          filter: theme.blur > 0 ? `blur(${theme.blur}px)` : undefined,
          transform: theme.blur > 0 ? "scale(1.05)" : undefined,
        }}
      />
      <div
        className="theme-preview__overlay"
        style={{ backgroundColor: `rgba(0, 0, 0, ${theme.overlay / 100})` }}
      />
      {mock && (
        <div
          className="theme-preview__mock"
          style={{
            background: palette.panel,
            color: inkFor(palette.panel, palette),
          }}
        >
          <div className="theme-preview__mock-brand">
            <span style={{ background: palette.accent }} />
            Vértice
          </div>
          <span className="theme-preview__mock-text">Sample text</span>
          <span
            className="theme-preview__mock-light"
            style={{
              background: "#f3f4f2",
              color: palette.inkLight ?? "#101312",
            }}
          >
            Text on light background
          </span>
          <div className="theme-preview__mock-row">
            {(["online", "away", "busy", "offline"] as const).map((key) => (
              <span
                key={key}
                className="theme-preview__mock-dot"
                style={{
                  background: key === "offline" ? "transparent" : palette[key],
                  borderColor: palette[key],
                }}
              />
            ))}
            <span
              className="theme-preview__mock-ping"
              style={{ color: palette.online }}
            >
              <i style={{ background: palette.online }} /> 12 ms
            </span>
          </div>
          <div className="theme-preview__mock-row">
            {(["avatarA", "avatarB", "avatarC", "avatarD"] as const).map(
              (key, index) => (
                <span
                  key={key}
                  className="theme-preview__mock-avatar"
                  style={{
                    background: palette[key],
                    color: accentInk(palette[key]),
                  }}
                >
                  {["A", "B", "C", "D"][index]}
                </span>
              ),
            )}
            <span
              className="theme-preview__mock-bot"
              style={{
                background: `color-mix(in srgb, ${palette.bot} 16%, transparent)`,
                color: palette.bot,
              }}
            >
              BOT
            </span>
          </div>
          <div className="theme-preview__mock-row">
            {["✋", "🎧", "✳️"].map((icon) => (
              <span
                key={icon}
                className="theme-preview__mock-effect"
                style={{
                  background: `color-mix(in srgb, ${inkFor(palette.panel, palette)} 6%, transparent)`,
                }}
              >
                {icon}
              </span>
            ))}
          </div>
          <div className="theme-preview__mock-row">
            <span
              className="theme-preview__mock-mention"
              style={{
                color: palette.mention,
                background: `color-mix(in srgb, ${palette.mention} 14%, transparent)`,
              }}
            >
              @name
            </span>
            <span className="theme-preview__mock-command">
              <b style={{ color: palette.commandPrefix }}>!</b>
              <b style={{ color: palette.commandName }}>play</b>
            </span>
          </div>
          <div className="theme-preview__mock-row">
            <span
              className="theme-preview__mock-link"
              style={{ color: palette.link }}
            >
              https://…
            </span>
            <span
              className="theme-preview__mock-file"
              style={{
                color: palette.attachment,
                borderColor: `color-mix(in srgb, ${palette.attachment} 40%, transparent)`,
                background: `color-mix(in srgb, ${palette.attachment} 8%, transparent)`,
              }}
            >
              📎 1.1 KB
            </span>
          </div>
          <div
            className="theme-preview__mock-preview"
            style={{
              borderLeftColor: palette.preview,
              background: `color-mix(in srgb, ${palette.preview} 6%, transparent)`,
            }}
          >
            <b style={{ color: palette.preview }}>Link title</b>
          </div>
          <span
            className="theme-preview__mock-button"
            style={{
              background: palette.accent,
              color: accentInk(palette.accent),
            }}
          >
            Action
          </span>
        </div>
      )}
    </div>
  );
}
