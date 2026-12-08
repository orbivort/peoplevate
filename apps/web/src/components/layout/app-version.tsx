import { config } from '@/lib/config';

/**
 * Version of the running web build, pinned under the navigation as chrome.
 *
 * Support and operators need to answer "which build is this?" on an instance
 * they host themselves, and the sidebar footer answers it from any screenshot of
 * the app. The page title used to carry that number, which spent the most
 * contended characters of the tab on a build detail and displaced the product
 * descriptor; a muted footer line keeps the information without taking space
 * from the work surface or from per-page titles.
 *
 * Hidden on the icon-only rail: collapsing the sidebar is a deliberate request
 * for space, and the version is reference detail rather than a control, so one
 * click to expand is an acceptable price.
 */
export function AppVersion({ collapsed }: { collapsed: boolean }) {
  if (collapsed) return null;

  return (
    <div
      role="note"
      aria-label={`Version ${config.appVersion}`}
      className="px-3 pb-2 text-3xs text-ink-500"
    >
      v{config.appVersion}
    </div>
  );
}
