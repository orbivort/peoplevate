import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

import { MockModeIndicator } from './mock-mode-indicator';
import { TooltipProvider } from '@/components/ui/tooltip';

const { mockConfig } = vi.hoisted(() => ({ mockConfig: { useMock: true } }));

vi.mock('@/lib/config', () => ({ config: mockConfig }));

function renderIndicator(collapsed = false) {
  return render(
    <TooltipProvider>
      <MockModeIndicator collapsed={collapsed} />
    </TooltipProvider>,
  );
}

describe('MockModeIndicator', () => {
  beforeEach(() => {
    mockConfig.useMock = true;
  });

  it('renders nothing when the app talks to the real backend', () => {
    mockConfig.useMock = false;
    const { container } = renderIndicator();
    expect(container).toBeEmptyDOMElement();
  });

  it('names the data source in the expanded sidebar', () => {
    renderIndicator();
    expect(screen.getByText('Mock mode')).toBeInTheDocument();
    expect(screen.getByText('Local data, no backend')).toBeInTheDocument();
  });

  it('keeps an accessible label on the icon-only collapsed rail', () => {
    renderIndicator(true);
    expect(screen.queryByText('Mock mode')).not.toBeInTheDocument();
    expect(screen.getByRole('note', { name: /mock mode/i })).toBeInTheDocument();
  });
});
