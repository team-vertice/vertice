import type { Language } from "@/i18n/languages";
import type { AdvancedTheme, Theme, ThemePalette } from "@/types/theme";
import "./theme-variants.css";

type ThemeSettings = Pick<
  Theme,
  | "background"
  | "overlay"
  | "blur"
  | "fit"
  | "position"
  | "palette"
  | "advanced"
  | "soundPackId"
  | "soundOverrides"
>;

interface ThemeVariant {
  id: string;
  label: Record<Language, string>;
  settings: (base: Theme) => Partial<ThemeSettings>;
}

type Colorway = NonNullable<AdvancedTheme["colorway"]>;
const labels = {
  pink: { pt: "Rosa", en: "Pink", es: "Rosa" },
  white: { pt: "Branco", en: "White", es: "Blanco" },
  graphite: { pt: "Grafite", en: "Graphite", es: "Grafito" },
  metal: { pt: "Metálico", en: "Metallic", es: "Metálico" },
  black: { pt: "Preto", en: "Black", es: "Negro" },
} satisfies Record<Colorway, Record<Language, string>>;

const defaultLabels: Record<string, Record<Language, string>> = {
  "preset-aero7": { pt: "Azul", en: "Blue", es: "Azul" },
  "preset-retro95": { pt: "Verde-petróleo", en: "Teal", es: "Verde azulado" },
  "preset-xp": { pt: "Azul", en: "Blue", es: "Azul" },
  "preset-aeroglass": {
    pt: "Azul-violeta",
    en: "Blue violet",
    es: "Azul violeta",
  },
};

function colorway(
  id: Colorway,
  palette: Pick<
    ThemePalette,
    "accent" | "canvas" | "panel" | "panelSoft" | "ink" | "muted"
  >,
  background: Theme["background"],
): ThemeVariant {
  return {
    id,
    label: labels[id],
    settings: (base) => ({
      background,
      palette: {
        ...base.palette,
        ...palette,
        inkLight: "#192031",
        bot: palette.ink,
        mention: palette.accent,
        link: palette.accent,
        attachment: palette.accent,
        preview: palette.accent,
        commandPrefix: palette.accent,
      },
      advanced: base.advanced && { ...base.advanced, colorway: id },
    }),
  };
}

function gradient(from: string, to: string): Theme["background"] {
  return { kind: "gradient", from, to, angle: 145 };
}

const pink = {
  accent: "#934578",
  canvas: "#864773",
  panel: "#fae3f3",
  panelSoft: "#fff5fc",
  ink: "#45263f",
  muted: "#634359",
};
const white = {
  accent: "#37516d",
  canvas: "#bacbdf",
  panel: "#f1f5f9",
  panelSoft: "#ffffff",
  ink: "#26384b",
  muted: "#475b70",
};
const graphite = {
  accent: "#bddaff",
  canvas: "#202938",
  panel: "#323d4b",
  panelSoft: "#3d4a5d",
  ink: "#f4f7ff",
  muted: "#c2ccda",
};
const variants: Readonly<Record<string, readonly ThemeVariant[]>> = {
  "preset-aero7": [
    colorway("pink", pink, gradient("#864773", "#e9a9d1")),
    colorway("white", white, gradient("#b7c7dd", "#edf6ff")),
    colorway("graphite", graphite, gradient("#1c2635", "#5a798f")),
  ],
  "preset-retro95": [
    colorway(
      "pink",
      { ...pink, panel: "#efd6e1" },
      { kind: "solid", color: "#a35e86" },
    ),
    colorway(
      "white",
      { ...white, panel: "#e9ecf0" },
      { kind: "solid", color: "#dce3eb" },
    ),
    colorway("graphite", graphite, { kind: "solid", color: "#414b5b" }),
  ],
  "preset-aeroglass": [
    colorway(
      "pink",
      {
        ...pink,
        panel: "#543254",
        panelSoft: "#684567",
        ink: "#fff2fd",
        muted: "#f2c8e5",
        accent: "#ffd1ee",
      },
      gradient("#3c244b", "#a45585"),
    ),
    colorway("white", white, gradient("#cad5e8", "#f1f3ff")),
    colorway("graphite", graphite, gradient("#151d30", "#455973")),
  ],
  "preset-xp": [
    colorway(
      "metal",
      { ...white, panel: "#e4e6f2" },
      gradient("#7d89a1", "#c7ceda"),
    ),
    colorway(
      "black",
      { ...graphite, accent: "#f4c47d" },
      gradient("#181c24", "#535867"),
    ),
  ],
};

export function themeChoices(base: Theme, language: Language = "pt") {
  const choices = variants[base.id];
  const original = {
    theme: base,
    label: defaultLabels[base.id]?.[language] ?? base.name,
  };
  if (!choices) return [original];
  return [
    original,
    ...choices.map(({ id, label, settings }) => ({
      label: label[language],
      theme: {
        ...base,
        ...settings(base),
        id: `${base.id}--${id}`,
        name: `${base.name} · ${label.pt}`,
      },
    })),
  ];
}
