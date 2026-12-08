import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import favicon from '../../../public/favicon.svg?raw';
import { BrandLogo } from './brand-logo';

// The canonical asset the in-app mark has to match, imported rather than copied
// into a fixture so a favicon edit cannot silently drift from the UI.

/** Collapse the whitespace that line-wrapped `d` attributes introduce. */
const normalize = (value: string): string => value.replace(/\s+/g, ' ').trim();

/** Every path outline in a markup fragment, trimmed and sorted for comparison. */
const pathData = (markup: string): string[] =>
  [...markup.matchAll(/\sd="([^"]*)"/g)].map((match) => normalize(match[1] ?? '')).sort();

describe('BrandLogo', () => {
  it('renders a brand mark with the lifecycle svg', () => {
    const { container } = render(<BrandLogo />);
    const svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
    expect(svg).toHaveAttribute('viewBox', '0 0 24 24');
    // Decorative: the adjacent wordmark carries the name.
    expect(svg).toHaveAttribute('aria-hidden', 'true');
  });

  it('reuses the exact geometry of the canonical favicon', () => {
    const { container } = render(<BrandLogo />);
    expect(pathData(container.innerHTML)).toEqual(pathData(favicon));
  });

  it('paints the brand teal tile, cream mark and single brass node', () => {
    const { container } = render(<BrandLogo />);

    expect(container.querySelector('rect')).toHaveAttribute('fill', '#0E4A46');
    expect(container.querySelectorAll('path[fill="#F7F4EE"]')).toHaveLength(2);

    const nodes = container.querySelectorAll('circle');
    expect(nodes).toHaveLength(1);
    expect(nodes[0]).toHaveAttribute('cx', '18.36');
    expect(nodes[0]).toHaveAttribute('fill', '#B07C1F');
  });

  it('uses the dark tile when dark is set', () => {
    const { container } = render(<BrandLogo dark />);
    expect(container.querySelector('rect')).toHaveClass('fill-ink-900');
  });

  it('accepts a custom className for sizing', () => {
    const { container } = render(<BrandLogo className="size-9" />);
    expect(container.querySelector('svg')).toHaveClass('size-9');
  });

  it('defaults to a size-8 tile', () => {
    const { container } = render(<BrandLogo />);
    expect(container.querySelector('svg')).toHaveClass('size-8');
  });
});
