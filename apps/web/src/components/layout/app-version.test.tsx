import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

import { AppVersion } from './app-version';

const { mockConfig } = vi.hoisted(() => ({ mockConfig: { appVersion: '2.0.0' } }));

vi.mock('@/lib/config', () => ({ config: mockConfig }));

describe('AppVersion', () => {
  it('reports the build version in the expanded sidebar', () => {
    render(<AppVersion collapsed={false} />);
    // Visible text stays compact; the accessible name spells out what it is.
    expect(screen.getByRole('note', { name: 'Version 2.0.0' })).toHaveTextContent('v2.0.0');
  });

  it('stays out of the icon-only rail', () => {
    const { container } = render(<AppVersion collapsed />);
    expect(container).toBeEmptyDOMElement();
  });
});
