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
];

export const APP_LIMITS = {
  maxMessageBytes: 8192,
  maxSnapshotBytes: 32768,
  maxMessagesPerSecond: 30,
  maxParticipants: 16,
  maxSessionsPerRoom: 8,
};

export function findBuiltinApp(id) {
  const clean = String(id ?? "").trim();
  return BUILTIN_APPS.find((app) => app.id === clean) ?? null;
}
