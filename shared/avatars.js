// Avatar upload/serve mappings shared by the main server and the admin bot
// routes. Keeping one copy prevents an avatar accepted by one route from being
// served with the wrong extension by the other.
export const AVATAR_EXT = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};

export const AVATAR_MIME = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
};
