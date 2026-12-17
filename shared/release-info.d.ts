export type ReleaseInfoLanguage = "pt" | "en" | "es";

export interface ReleaseInfo {
  version: string;
  languages: Partial<Record<ReleaseInfoLanguage, string[]>>;
}

export function parseReleaseInfo(text: string): ReleaseInfo;
export function releaseInfoItems(
  info: ReleaseInfo | null | undefined,
  language?: string | null,
): string[];
