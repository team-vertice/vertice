export const MAX_IMAGE_BYTES: number;
export const MAX_GIF_BYTES: number;
export const MAX_SOUND_BYTES: number;
export const IMAGE_MIME: Set<string>;
export const AUDIO_MIME: Set<string>;

export interface AdvancedCssDiagnostic {
  line: number;
  column: number;
  message: string;
  code: string;
  severity?: "error" | "warning";
}

export interface AdvancedCssValidation {
  ok: boolean;
  css: string;
  diagnostics: AdvancedCssDiagnostic[];
}

export function validateAdvancedThemeCssDetailed(
  input: unknown,
): AdvancedCssValidation;
export function validateAdvancedThemeCss(input: unknown): string;
