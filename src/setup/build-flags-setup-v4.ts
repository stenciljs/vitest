/**
 * Stencil v4 variant of `build-flags-setup`: v4 exposes `BUILD` from `@stencil/core/internal/app-data`.
 */
import { BUILD } from '@stencil/core/internal/app-data';

if (typeof __STENCIL_BUILD_FLAGS__ !== 'undefined' && __STENCIL_BUILD_FLAGS__) {
  Object.assign(BUILD, __STENCIL_BUILD_FLAGS__);
}
