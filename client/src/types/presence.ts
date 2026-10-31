/**
 * Own status shown in the sidebar footer and sent to the server so people in the
 * same room see the same dot.
 */
export const PRESENCE_STATUSES = [
  "disponivel",
  "ausente",
  "ocupado",
  "invisivel",
] as const;

export type PresenceStatus = (typeof PRESENCE_STATUSES)[number];

export const isPresenceStatus = (
  value: unknown,
): value is PresenceStatus =>
  PRESENCE_STATUSES.includes(value as PresenceStatus);
