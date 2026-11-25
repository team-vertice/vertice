import type {
  SoundPack,
  SoundSlot,
  SoundSource,
  Theme,
  ThemePalette,
} from "@/types/theme";

export const DEFAULT_THEME_ID = "preset-vertice";

export const DEFAULT_PALETTE: ThemePalette = {
  accent: "#c7f277",
  canvas: "#101312",
  panel: "#171a19",
  panelSoft: "#1c201e",
  ink: "#e9e9e2",
  inkLight: "#101312",
  muted: "#8e938e",
  danger: "#ef806b",
  warning: "#f0c674",
};

export const BUILTIN_THEMES: Theme[] = [
  {
    id: DEFAULT_THEME_ID,
    name: "Vértice",
    origin: "builtin",
    background: { kind: "solid", color: "#101312" },
    overlay: 0,
    blur: 0,
    fit: "cover",
    position: "center",
    palette: DEFAULT_PALETTE,
  },
  {
    id: "preset-nuuvia",
    name: "Nuuvia",
    origin: "builtin",
    background: {
      kind: "gradient",
      from: "#04140f",
      to: "#101312",
      angle: 145,
    },
    overlay: 0,
    blur: 0,
    fit: "cover",
    position: "center",
    palette: {
      accent: "#00f5a0",
      canvas: "#06100d",
      panel: "#0d1a15",
      panelSoft: "#11231c",
      ink: "#e7f6ef",
      inkLight: "#06100d",
      muted: "#8da89c",
      danger: "#ef806b",
      warning: "#f0c674",
    },
  },
  {
    id: "preset-aurora",
    name: "Aurora",
    origin: "builtin",
    background: {
      kind: "gradient",
      from: "#112b36",
      to: "#0b1018",
      angle: 135,
    },
    overlay: 10,
    blur: 0,
    fit: "cover",
    position: "center",
    palette: {
      accent: "#8b6cff",
      canvas: "#0b1018",
      panel: "#121a26",
      panelSoft: "#182334",
      ink: "#e8edf7",
      inkLight: "#0b1018",
      muted: "#93a0b5",
      danger: "#ef806b",
      warning: "#f0c674",
    },
  },
  {
    id: "preset-midnight",
    name: "Midnight",
    origin: "builtin",
    background: { kind: "solid", color: "#05070a" },
    overlay: 0,
    blur: 0,
    fit: "cover",
    position: "center",
    palette: {
      accent: "#8ab4f8",
      canvas: "#05070a",
      panel: "#0d1117",
      panelSoft: "#151c26",
      ink: "#e6edf3",
      inkLight: "#05070a",
      muted: "#8b949e",
      danger: "#ff7b72",
      warning: "#d29922",
    },
  },
  {
    id: "preset-nebula",
    name: "Nebula",
    origin: "builtin",
    background: {
      kind: "gradient",
      from: "#221430",
      to: "#0b1018",
      angle: 160,
    },
    overlay: 15,
    blur: 0,
    fit: "cover",
    position: "center",
    palette: {
      accent: "#f0a6ff",
      canvas: "#120a18",
      panel: "#1b1024",
      panelSoft: "#251633",
      ink: "#f3eaf8",
      inkLight: "#120a18",
      muted: "#b49bc2",
      danger: "#ef806b",
      warning: "#f0c674",
    },
  },
];

const BUILTIN_SOUND_FILES: Record<SoundSlot, string> = {
  join: "connect.wav",
  move: "move.mp3",
  leave: "disconnect.wav",
  micOn: "unmute.mp3",
  micOff: "mute.mp3",
  deafenOn: "daefen.mp3",
  deafenOff: "undaefen.mp3",
  screen: "share-screen.mp3",
  shake: "shaking.mp3",
  notification: "notification.mp3",
};

export const BUILTIN_SOUND_PACK: SoundPack = {
  id: "builtin-standard",
  name: "Standard",
  origin: "builtin",
  slots: Object.fromEntries(
    Object.entries(BUILTIN_SOUND_FILES).map(([slot, file]) => [
      slot,
      { kind: "builtin", file } satisfies SoundSource,
    ]),
  ) as Partial<Record<SoundSlot, SoundSource>>,
};

export function findBuiltinTheme(id: string): Theme | undefined {
  return BUILTIN_THEMES.find((theme) => theme.id === id);
}
