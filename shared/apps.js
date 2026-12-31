// Built-in visual apps and the limits of the room app session.
// Phase 1 ships static apps served from the client build; the same manifest
// shape is what the community catalog will use later.
export const BUILTIN_APPS = [
  {
    id: "quiz",
    name: "Quiz",
    version: "1.0.0",
    entry: "apps/quiz/index.html",
    icon: "🧠",
    minPlayers: 1,
    maxPlayers: 12,
    permissions: ["room.participants", "session.sync"],
  },
  {
    id: "tictactoe",
    name: "Tic-Tac-Toe",
    version: "1.0.0",
    entry: "apps/tictactoe/index.html",
    icon: "⭕",
    minPlayers: 1,
    maxPlayers: 12,
    permissions: ["room.participants", "session.sync"],
  },
  {
    id: "ourtuber",
    name: "Ourtuber",
    version: "1.0.0",
    entry: "apps/ourtuber/index.html",
    icon: "📺",
    minPlayers: 1,
    maxPlayers: 16,
    permissions: ["room.participants", "session.sync", "media.youtube"],
  },
];

export const APP_LIMITS = {
  maxMessageBytes: 8192,
  maxSnapshotBytes: 32768,
  maxMessagesPerSecond: 30,
  maxParticipants: 16,
  maxSessionsPerRoom: 8,
};

/** Limits and manifest name for community packages (ZIP). */
export const APP_PACKAGE_LIMITS = {
  manifestName: "vertice-app.json",
  maxPackageBytes: 4 * 1024 * 1024,
  maxFileBytes: 2 * 1024 * 1024,
  maxTotalBytes: 8 * 1024 * 1024,
  maxFiles: 100,
  maxManifestBytes: 16 * 1024,
};

/** Capabilities a package may request; the sandbox bridge is the only API. */
export const APP_PACKAGE_PERMISSIONS = [
  "room.participants",
  "session.sync",
];

export function isValidAppId(value) {
  return /^[a-z0-9][a-z0-9-]{1,31}$/.test(String(value ?? ""));
}

export function findBuiltinApp(id) {
  const clean = String(id ?? "").trim();
  return BUILTIN_APPS.find((app) => app.id === clean) ?? null;
}
