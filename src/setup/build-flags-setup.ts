/**
 * Applies Stencil config-derived BUILD flags (e.g. `compat.lightDomPatches`) to the runtime.
 * Auto-injected by `defineVitestConfig` when the loaded Stencil config sets them, so
 * components under test run with the same BUILD conditionals as the compiled output.
 */
const APP_DATA_SPECIFIERS = ['@stencil/core/app-data', '@stencil/core/internal/app-data'];

async function loadBuild(): Promise<Record<string, unknown> | undefined> {
  for (const specifier of APP_DATA_SPECIFIERS) {
    try {
      const appData = await import(/* @vite-ignore */ specifier);
      if (appData?.BUILD) return appData.BUILD;
    } catch {
      // try the next specifier
    }
  }
  return undefined;
}

if (typeof __STENCIL_BUILD_FLAGS__ !== 'undefined' && __STENCIL_BUILD_FLAGS__) {
  const build = await loadBuild();
  if (build) Object.assign(build, __STENCIL_BUILD_FLAGS__);
}
