'use client';

/**
 * Which user this page was rendered for (set on <html data-uid> by the root layout).
 * Sent with every /api/me call so the server can refuse a save from a page that belongs
 * to someone else: two sisters on one computer share the session cookie, so an old tab
 * (or a page restored with the Back button) of one would otherwise save into the other's account.
 */
export function pageUserHeaders(): Record<string, string> {
  if (typeof document === 'undefined') return {};
  const id = document.documentElement.dataset.uid;
  return id ? { 'X-Page-User': id } : {};
}
