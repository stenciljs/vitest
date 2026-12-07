/**
 * Get the Stencil runtime HostRef for a host element (or lazy instance).
 *
 * Stencil attaches a getter to each host element in test/dev builds. The property
 * name differs between major versions:
 * - Stencil 4: `__stencil__getHostRef`
 * - Stencil 5: `__s_ghr`
 *
 * Returns `undefined` when neither is present (e.g. custom-elements output without the hook).
 */
export function getHostRef(target: any): any | undefined {
  if (!target) return undefined;
  const getter = target.__stencil__getHostRef ?? target.__s_ghr;
  return typeof getter === 'function' ? getter.call(target) : undefined;
}

/**
 * Whether a Stencil runtime has already registered this element as a host.
 */
export function hasHostRef(target: any): boolean {
  return !!target && (typeof target.__stencil__getHostRef === 'function' || typeof target.__s_ghr === 'function');
}
