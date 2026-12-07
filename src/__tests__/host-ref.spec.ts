import { describe, it, expect } from 'vitest';
import { getHostRef, hasHostRef } from '../testing/host-ref.js';

describe('getHostRef', () => {
  const lazyInstance = { render() {} };
  const ref = { $lazyInstance$: lazyInstance };

  it('reads the Stencil 4 hook (__stencil__getHostRef)', () => {
    const el = { __stencil__getHostRef: () => ref };
    expect(getHostRef(el)).toBe(ref);
    expect(hasHostRef(el)).toBe(true);
  });

  it('reads the Stencil 5 hook (__s_ghr)', () => {
    const el = { __s_ghr: () => ref };
    expect(getHostRef(el)).toBe(ref);
    expect(hasHostRef(el)).toBe(true);
  });

  it('calls the hook with the element as `this`', () => {
    const el: any = {
      __s_ghr() {
        return this === el ? ref : undefined;
      },
    };
    expect(getHostRef(el)).toBe(ref);
  });

  it('returns undefined when there is no hook', () => {
    expect(getHostRef({})).toBeUndefined();
    expect(getHostRef(undefined)).toBeUndefined();
    expect(hasHostRef({})).toBe(false);
  });
});
