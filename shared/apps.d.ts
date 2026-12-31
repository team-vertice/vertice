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
export function findBuiltinApp(id: string): BuiltinApp | null;
