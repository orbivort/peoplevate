import { config } from '@/lib/config';

/**
 * Version of the running web build, printed at the end of the sidebar footer row.
 *
 * Support and operators need to answer "which build is this?" on an instance
 * they host themselves, and the sidebar footer answers it from any screenshot of
 * the app. The page title used to carry that number, which spent the most
 * contended characters of the tab on a build detail and displaced the product
 * descriptor; a muted footer line keeps the information without taking space
 * from the work surface or from per-page titles.
 *
 * It shares the row with the collapse control: the control keeps the left edge
 * and this note sits flush with the row's right padding, where the gap and the
 * note's 10px regular weight against the control's 12px medium label carry the
 * separation. The note is a sibling of the control, never its child, so it neither
 * joins the button's accessible name nor extends its click target. The row drops
 * it onto a second line when a build string is too wide, so the control's label is
 * never squeezed for it.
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
      className="text-3xs leading-none whitespace-nowrap text-ink-500 tabular-nums"
    >
      v{config.appVersion}
    </div>
  );
}
