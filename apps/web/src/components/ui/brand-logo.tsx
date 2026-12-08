import { cn } from '@/lib/utils';

type BrandLogoProps = {
  /** Toggle dark tile background (e.g. dark header / mobile). Defaults to brand teal tile. */
  dark?: boolean;
  /** Override size of the tile. Defaults to `size-8`. */
  className?: string;
};

/**
 * Fixed brand palette, transcribed from `public/favicon.svg`. A logo keeps its
 * own colours wherever it is placed, so these are deliberately not theme
 * tokens: retheming the app must not repaint the mark.
 */
const brand = {
  tile: '#0E4A46',
  mark: '#F7F4EE',
  node: '#B07C1F',
} as const;

/**
 * Shared brand mark for Peoplevate — a block-letter 'P' inside an open
 * lifecycle loop, with one brass node marking the current position on the
 * cycle.
 *
 * The geometry is the canonical `public/favicon.svg` transcribed by hand (an
 * SVG asset cannot be rendered as a component), and must stay identical to it.
 * `brand-logo.test.tsx` compares both to catch drift.
 */
export function BrandLogo({ dark = false, className }: BrandLogoProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      className={cn('shrink-0', className ?? 'size-8')}
    >
      {/* Brand tile. The dark variant is a token so it tracks the ink ramp. */}
      <rect
        width="24"
        height="24"
        rx="3.2"
        fill={brand.tile}
        className={dark ? 'fill-ink-900' : undefined}
      />
      {/* Open lifecycle loop, broken where the arrow resumes it. */}
      <path
        d="M12 3A9 9 0 1 1 3.31 9.67"
        fill="none"
        stroke={brand.mark}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.15"
        opacity="0.45"
      />
      <path d="M3.88 7.54 4.66 10.03 1.96 9.31Z" fill={brand.mark} opacity="0.45" />
      {/* Brass node: where the record currently sits in the cycle. */}
      <circle cx="18.36" cy="18.36" r="1.35" fill={brand.node} />
      {/* Block letter 'P' with a real counter hole (even-odd). */}
      <path
        d="M6.2 5.6H12.7A4.9 4.9 0 0 1 12.7 15.4H10.1V18.4H6.2Z
           M10.1 7.9H12.7A2.6 2.6 0 0 1 12.7 13.1H10.1Z"
        fill={brand.mark}
        fillRule="evenodd"
      />
    </svg>
  );
}
