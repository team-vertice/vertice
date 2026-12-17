// Default log sink for modules that can run without the admin panel or tests
// passing a real logger. Shared so every module accepts the same no-op shape.
export const NOOP_LOG = Object.freeze({
  info() {},
  warning() {},
  error() {},
});
