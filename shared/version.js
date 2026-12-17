// Version comparison shared by the client, the server and the desktop
// launcher. Versions are simple `major.minor.patch` strings, optionally with a
// prerelease suffix; a prerelease compares below its final release.
export const PROTOCOL = 2;
const VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;

function parse(value) {
  const match = VERSION.exec(String(value ?? "").trim());
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ? match[4].split(".") : [],
  };
}

function compareIdentifier(left, right) {
  const leftNumber = /^\d+$/.test(left);
  const rightNumber = /^\d+$/.test(right);
  if (leftNumber && rightNumber) return Number(left) - Number(right);
  if (leftNumber) return -1;
  if (rightNumber) return 1;
  return left.localeCompare(right);
}

/** Returns <0, 0 or >0, or null when either version is invalid. */
export function compareVersions(left, right) {
  const a = parse(left);
  const b = parse(right);
  if (!a || !b) return null;
  for (const key of ["major", "minor", "patch"]) {
    if (a[key] !== b[key]) return a[key] - b[key];
  }
  if (a.prerelease.length === 0 && b.prerelease.length === 0) return 0;
  if (a.prerelease.length === 0) return 1;
  if (b.prerelease.length === 0) return -1;
  const length = Math.max(a.prerelease.length, b.prerelease.length);
  for (let index = 0; index < length; index += 1) {
    const leftPart = a.prerelease[index];
    const rightPart = b.prerelease[index];
    if (leftPart === undefined) return -1;
    if (rightPart === undefined) return 1;
    const difference = compareIdentifier(leftPart, rightPart);
    if (difference !== 0) return difference;
  }
  return 0;
}

/** Invalid versions are never considered compatible. */
export function versionAtLeast(version, minimum) {
  const comparison = compareVersions(version, minimum);
  return comparison !== null && comparison >= 0;
}
