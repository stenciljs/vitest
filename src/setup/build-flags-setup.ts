/**
 * Applies Stencil config-derived BUILD flags (e.g. `compat.lightDomPatches`) to the runtime.
 * Auto-injected by `defineVitestConfig` when the loaded Stencil config sets them, so
 * components under test run with the same BUILD conditionals as the compiled output.
 *
 * The import is static so Vite's dependency optimizer (browser mode) resolves it to the same
 * `BUILD` object the runtime uses. Stencil v4 exposes it elsewhere: see `build-flags-setup-v4`.
 */
import { BUILD } from '@stencil/core/app-data';

if (typeof __STENCIL_BUILD_FLAGS__ !== 'undefined' && __STENCIL_BUILD_FLAGS__) {
  Object.assign(BUILD, __STENCIL_BUILD_FLAGS__);
}
