import { BUILTIN_APPS, type BuiltinApp } from "@shared/apps.js";

export interface AppCatalogEntry extends BuiltinApp {
  accent: string;
  titleKey: "apps.catalog.quiz.name" | "apps.catalog.tictactoe.name";
  descriptionKey:
    | "apps.catalog.quiz.description"
    | "apps.catalog.tictactoe.description";
  playersKey:
    | "apps.catalog.quiz.players"
    | "apps.catalog.tictactoe.players";
}

const VISUALS: Record<string, { accent: string }> = {
  quiz: { accent: "#c7f277" },
  tictactoe: { accent: "#f0c674" },
};

export const APP_CATALOG: AppCatalogEntry[] = BUILTIN_APPS.map((app) => ({
  ...app,
  accent: VISUALS[app.id]?.accent ?? "var(--lime)",
  titleKey: `apps.catalog.${app.id}.name` as AppCatalogEntry["titleKey"],
  descriptionKey: `apps.catalog.${app.id}.description` as AppCatalogEntry["descriptionKey"],
  playersKey: `apps.catalog.${app.id}.players` as AppCatalogEntry["playersKey"],
}));

export function appById(id: string): AppCatalogEntry | null {
  return APP_CATALOG.find((app) => app.id === id) ?? null;
}

export function appEntryUrl(app: Pick<BuiltinApp, "entry">): string {
  try {
    return new URL(app.entry, document.baseURI).href;
  } catch {
    return `./${app.entry}`;
  }
}
