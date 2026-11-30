// The only executable update source the desktop app trusts.
//
// It is deliberately not derived from the connected server: a self-hosted
// Vértice instance (or a compromised one) must never be able to publish an
// executable update to its clients. Releases are published by CI from this
// repository; the YAML and the installers are release assets.
export const OFFICIAL_UPDATE_URL =
  "https://github.com/team-vertice/vertice/releases/latest/download";
// The update download is anonymous: the repository (or at least its release
// assets) must be public. Never ship a GitHub token inside the desktop app.

/** Absolute URL for one feed file or release asset. */
export function officialUpdateUrl(file) {
  return `${OFFICIAL_UPDATE_URL}/${String(file).replace(/^\/+/, "")}`;
}
