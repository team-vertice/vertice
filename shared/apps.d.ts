export interface BuiltinApp {
  id: string;
  name: string;
  version: string;
  entry: string;
  icon: string;
  minPlayers: number;
  maxPlayers: number;
  permissions: string[];
}

export const BUILTIN_APPS: BuiltinApp[];
export const APP_LIMITS: {
  maxMessageBytes: number;
  maxSnapshotBytes: number;
  maxMessagesPerSecond: number;
  maxParticipants: number;
  maxSessionsPerRoom: number;
};
export const APP_PACKAGE_LIMITS: {
  manifestName: string;
  maxPackageBytes: number;
  maxFileBytes: number;
  maxTotalBytes: number;
  maxFiles: number;
  maxManifestBytes: number;
};
export const APP_PACKAGE_PERMISSIONS: string[];
export function isValidAppId(value: string): boolean;
export function findBuiltinApp(id: string): BuiltinApp | null;
