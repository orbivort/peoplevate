import { FlaskConical } from 'lucide-react';

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { config } from '@/lib/config';

const DESCRIPTION = 'Mock mode — local data, no backend';

/**
 * Compact "mock mode" note pinned to the bottom of the sidebar.
 *
 * The environment flag is shell chrome, not page content: a full-width strip
 * above the header claimed ~29px of every page for a build-time detail. As a
 * sidebar footer it stays permanently visible without pushing the workspace
 * down, and it lives in the same column as the other global controls.
 *
 * Rendered in every `SidebarPanel` (desktop rail and mobile drawer) and hidden
 * entirely in API mode.
 */
export function MockModeIndicator({ collapsed }: { collapsed: boolean }) {
  if (!config.useMock) return null;

  if (collapsed) {
    return (
      <div className="shrink-0 border-t border-border p-3">
        <Tooltip>
          <TooltipTrigger asChild>
            <div
              role="note"
              tabIndex={0}
              aria-label={DESCRIPTION}
              className="flex items-center justify-center rounded-lg border border-warning-200 bg-warning-50 py-2.5 outline-hidden focus-visible:ring-2 focus-visible:ring-warning-400"
            >
              <FlaskConical className="size-3.5 text-warning-700" aria-hidden="true" />
            </div>
          </TooltipTrigger>
          <TooltipContent side="right" sideOffset={8}>
            {DESCRIPTION}
          </TooltipContent>
        </Tooltip>
      </div>
    );
  }

  return (
    <div className="shrink-0 border-t border-border p-3">
      <div className="flex items-center gap-2.5 rounded-lg border border-warning-200 bg-warning-50 px-2.5 py-2">
        <FlaskConical className="size-3.5 shrink-0 text-warning-700" aria-hidden="true" />
        <div className="min-w-0 leading-tight">
          <div className="text-3xs font-semibold tracking-[0.14em] text-warning-800 uppercase">
            Mock mode
          </div>
          <div className="mt-0.5 truncate text-3xs text-warning-700">Local data, no backend</div>
        </div>
      </div>
    </div>
  );
}
