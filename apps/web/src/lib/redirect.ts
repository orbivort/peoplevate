/**
 * Performs a full-page navigation to an absolute or same-origin URL. Kept in
 * its own module so components can trigger navigation without directly
 * touching `window.location` (and tests can mock it).
 */
export function redirectTo(url: string): void {
  window.location.assign(url);
}
