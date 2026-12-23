import { useEffect, useMemo, useState } from "react";
import {
  BUILTIN_THEMES,
  findBuiltinTheme,
  hasPresetWallpaper,
} from "@/lib/theme/presets";
import { themeAssetUrl } from "@/lib/theme/local-library";
import { useTheme } from "@/stores/theme";
import type { Theme } from "@/types/theme";

function useActiveTheme(): Theme {
  const activeId = useTheme((state) => state.activeId);
  const themes = useTheme((state) => state.themes);
  const serverThemes = useTheme((state) => state.serverThemes);
  return useMemo(
    () =>
      themes.find((theme) => theme.id === activeId) ??
      serverThemes.find((theme) => theme.id === activeId) ??
      findBuiltinTheme(activeId) ??
      BUILTIN_THEMES[0]!,
    [activeId, themes, serverThemes],
  );
}

function useMediaUrl(theme: Theme): string | null {
  const [url, setUrl] = useState<string | null>(
    theme.background.kind === "media" ? theme.background.url ?? null : null,
  );
  useEffect(() => {
    let alive = true;
    if (theme.background.kind !== "media") {
      setUrl(null);
      return;
    }
    if (theme.background.url) {
      setUrl(theme.background.url);
      return;
    }
    if (!theme.background.assetId) {
      setUrl(null);
      return;
    }
    void themeAssetUrl(theme.background.assetId).then((resolved) => {
      if (alive) setUrl(resolved);
    });
    return () => {
      alive = false;
    };
  }, [theme.background]);
  return url;
}

/**
 * Full-window background behind the app shell. It owns the color, gradient or
 * looping image/GIF; the app shell itself is transparent.
 */
export function AppBackground() {
  const theme = useActiveTheme();
  const mediaUrl = useMediaUrl(theme);
  const wallpaperProfile = hasPresetWallpaper(theme)
    ? theme.advanced?.profile
    : undefined;

  // The resolved URL may be a remote asset or an object URL from the device
  // library; expose it as a CSS variable for duplicated advanced CSS.
  useEffect(() => {
    const root = document.documentElement.style;
    if (!mediaUrl) {
      root.removeProperty("--theme-bg-image");
      return;
    }
    root.setProperty(
      "--theme-bg-image",
      `url("${mediaUrl.replace(/"/g, '\\"')}")`,
    );
    return () => {
      root.removeProperty("--theme-bg-image");
    };
  }, [theme.id, mediaUrl]);

  const backgroundStyle = useMemo(() => {
    if (theme.background.kind === "solid")
      return { backgroundColor: theme.background.color };
    if (theme.background.kind === "gradient")
      return {
        backgroundImage: `linear-gradient(${theme.background.angle}deg, ${theme.background.from}, ${theme.background.to})`,
      };
    return mediaUrl
      ? {
          backgroundImage: `url("${mediaUrl.replace(/"/g, '\\"')}")`,
          backgroundSize: theme.fit,
          backgroundPosition: theme.position,
          backgroundRepeat: "no-repeat",
          filter: theme.blur > 0 ? `blur(${theme.blur}px)` : undefined,
          transform: theme.blur > 0 ? "scale(1.04)" : undefined,
        }
      : {};
  }, [mediaUrl, theme]);

  return (
    <div
      className="app-background"
      aria-hidden="true"
      data-theme-id={theme.id}
      data-theme-wallpaper={wallpaperProfile}
    >
      <div className="app-background__image" style={backgroundStyle} />
      <div
        className="app-background__overlay"
        style={{ backgroundColor: `rgba(0, 0, 0, ${theme.overlay / 100})` }}
      />
    </div>
  );
}
