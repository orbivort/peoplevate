import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { redirectTo } from './redirect';

describe('redirectTo', () => {
  let assign: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    assign = vi.fn();
    vi.stubGlobal('window', { location: { assign } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('navigates to a same-origin path via location.assign', () => {
    redirectTo('/dashboard');

    expect(assign).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledWith('/dashboard');
  });

  it('navigates to an absolute URL unchanged', () => {
    const url = 'https://idp.example.com/logout?client_id=peoplevate';

    redirectTo(url);

    expect(assign).toHaveBeenCalledWith(url);
  });

  it('preserves query strings and fragments verbatim', () => {
    redirectTo('/employees?status=active&page=2#records');

    expect(assign).toHaveBeenCalledWith('/employees?status=active&page=2#records');
  });

  it('passes an empty string through without validation', () => {
    redirectTo('');

    expect(assign).toHaveBeenCalledWith('');
  });

  it('returns undefined (void) to the caller', () => {
    expect(redirectTo('/profile')).toBeUndefined();
  });

  it('uses the current window.location at call time', () => {
    const first = vi.fn();
    vi.stubGlobal('window', { location: { assign: first } });

    redirectTo('/first');
    expect(first).toHaveBeenCalledWith('/first');

    const second = vi.fn();
    vi.stubGlobal('window', { location: { assign: second } });

    redirectTo('/second');
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledWith('/second');
  });
});
