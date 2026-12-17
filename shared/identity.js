// Account and bot identity limits shared by the server modules. The login
// format is the same for people and bots; only the display-name length is
// re-used by the bot contract.
export const MAX_DISPLAY_NAME = 20;
export const USERNAME_PATTERN = /^[a-z0-9_.-]{3,20}$/;
