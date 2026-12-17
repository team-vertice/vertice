const listeners = new Set<() => void>();

/** Opens the "What's new" modal from anywhere in the web/app UI. */
export function openWhatsNew(): void {
  for (const listener of listeners) listener();
}

export function subscribeWhatsNewOpen(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
