import { defineVitestConfig } from '@stencil/vitest/config';
import { stencilVitestPlugin } from '@stencil/vitest/plugin';
import { playwright } from '@vitest/browser-playwright';

// Components are compiled from source by the plugin, so they run against the
// unbundled runtime whose BUILD flags come from `compat` in stencil.config.ts.
export default defineVitestConfig({
  stencilConfig: './stencil.config.ts',
  test: {
    projects: [
      ...(['stencil', 'jsdom', 'happy-dom'] as const).map((environment) => ({
        plugins: [stencilVitestPlugin()],
        test: {
          name: environment,
          environment,
          include: ['src/**/*.spec.tsx'],
        },
      })),
      {
        plugins: [stencilVitestPlugin()],
        // Pre-bundle up front so a cold cache does not trigger a mid-run reload.
        optimizeDeps: { include: ['@stencil/core/runtime/client/standalone', '@stencil/core/app-data'] },
        test: {
          name: 'browser',
          include: ['src/**/*.spec.tsx'],
          browser: {
            enabled: true,
            provider: playwright(process.env.CI ? { launchOptions: { channel: 'chrome' } } : undefined),
            headless: true,
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
  },
});
