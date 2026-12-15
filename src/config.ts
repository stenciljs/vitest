import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getPackageInfoSync } from 'local-pkg';
import { defineConfig, type ViteUserConfig } from 'vitest/config';
import {
  loadStencilConfig,
  getStencilSrcDir,
  getStencilOutputDirs,
  getStencilResolveAliases,
  getStencilHydratedFlag,
  getStencilBuildFlags,
} from './setup/config-loader.js';
import type { Config as StencilConfig } from '@stencil/core';

// Resolve the path to the stencil environment module at config load time
// This is necessary for pnpm which doesn't hoist transitive dependencies
const stencilEnvironmentPath = fileURLToPath(import.meta.resolve('@stencil/vitest/environments/stencil'));

/**
 * Define a Vitest configuration for Stencil component testing
 *
 * Accepts standard Vitest config with optional Stencil enhancements.
 * Automatically applies Stencil-specific defaults:
 * - JSX configuration (h, Fragment)
 * - Resolve aliases from Stencil config (@, @components, @utils)
 * - Coverage configuration based on srcDir
 * - Exclude patterns for build outputs
 * - Auto-injects jsdom-setup for environment: 'jsdom'
 * - Auto-injects happy-dom-setup for environment: 'happy-dom'
 * - Custom 'stencil' environment handles its own setup
 *
 * @example
 * ```ts
 * import { defineVitestConfig } from '@stencil/vitest/config';
 *
 * export default defineVitestConfig({
 *   test: {
 *     projects: [
 *       {
 *         test: {
 *           name: 'stencil',
 *           include: ['**\/*.spec.tsx'],
 *           environment: 'stencil',
 *           setupFiles: ['./vitest-setup.ts'],
 *          // environmentOptions: {
 *          //   stencil: {
 *          //     domEnvironment: 'happy-dom' // 'jsdom' | 'mock-doc' (default), Make sure to install relevant packages
 *          //   },
 *          // },
 *         },
 *       },
 *       {
 *         test: {
 *           name: 'jsdom',
 *           include: ['**\/*.jsdom.spec.tsx'],
 *           environment: 'jsdom',
 *           setupFiles: ['./vitest-setup.ts'],
 *         },
 *       },
 *       {
 *         test: {
 *           name: 'happy-dom',
 *           include: ['**\/*.happy.spec.tsx'],
 *           environment: 'happy-dom',
 *           setupFiles: ['./vitest-setup.ts'],
 *         },
 *       },
 *       {
 *         test: {
 *           name: 'browser',
 *           include: ['**\/*.e2e.tsx'],
 *           browser: {
 *             enabled: true,
 *             provider: 'playwright',
 *             instances: [
 *               { browser: 'chromium' }
 *             ],
 *           },
 *         },
 *       },
 *     ],
 *   },
 * });
 * ```
 */
export async function defineVitestConfig(
  config: ViteUserConfig & { stencilConfig?: string | StencilConfig } = {},
): Promise<ViteUserConfig> {
  // Load Stencil config if provided (optional)
  let stencilConfig: StencilConfig | undefined;

  if (typeof config.stencilConfig === 'string') {
    try {
      stencilConfig = await loadStencilConfig(config.stencilConfig);
    } catch {
      // loading is optional
    }
  } else if (config.stencilConfig) {
    stencilConfig = config.stencilConfig;
  }

  // Remove stencilConfig from the final config (destructure to exclude it)
  const { stencilConfig: _stencilConfig, ...vitestConfig } = config;

  // Apply Stencil-specific defaults
  const enhancedConfig = applyStencilDefaults(vitestConfig, stencilConfig);

  return defineConfig(enhancedConfig);
}

/**
 * Generate coverage exclude patterns from test include patterns
 */
function generateCoverageExcludes(testIncludes: string[], srcDir: string): string[] {
  const excludes: string[] = [];

  for (const include of testIncludes) {
    // Convert test include patterns to coverage exclude patterns
    // Examples:
    // "src/**/*.spec.{ts,tsx}" -> "src/**/*.spec.{ts,tsx}"
    // "**/*.spec.{ts,tsx}" -> "src/**/*.spec.{ts,tsx}" (assuming srcDir is "src")
    // "components/**/*.test.tsx" -> "src/components/**/*.test.tsx"

    let excludePattern = include;

    // If pattern doesn't start with srcDir, prepend it
    if (!excludePattern.startsWith(`${srcDir}/`)) {
      // Handle patterns that start with **/ by replacing with srcDir
      if (excludePattern.startsWith('**/')) {
        excludePattern = excludePattern.replace('**/', `${srcDir}/`);
      } else {
        // For other patterns, prepend srcDir
        excludePattern = `${srcDir}/${excludePattern}`;
      }
    }

    excludes.push(excludePattern);
  }

  return excludes;
}

/**
 * Read JSX options from the nearest tsconfig.json.
 * Returns 'automatic' mode when the project uses `"jsx": "react-jsx"` so that
 * Vite's transformer honours jsxImportSource instead of forcing classic `h`.
 */
function readTsConfigJsxOptions(cwd: string): { mode: 'classic' | 'automatic'; importSource?: string } {
  const tsconfigPath = join(cwd, 'tsconfig.json');
  if (!existsSync(tsconfigPath)) return { mode: 'classic' };
  try {
    // tsconfig is JSONC — strip line and block comments before parsing
    const raw = readFileSync(tsconfigPath, 'utf-8');
    const stripped = raw.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
    const tsconfig = JSON.parse(stripped);
    const jsx: string | undefined = tsconfig?.compilerOptions?.jsx;
    if (jsx === 'react-jsx' || jsx === 'react-jsxdev') {
      return { mode: 'automatic', importSource: tsconfig?.compilerOptions?.jsxImportSource };
    }
  } catch {
    // ignore unreadable / malformed tsconfig
  }
  return { mode: 'classic' };
}

/**
 * Apply Stencil-specific defaults to Vitest config
 */
function applyStencilDefaults(config: ViteUserConfig, stencilConfig?: StencilConfig): ViteUserConfig {
  // Start with the user's config
  const result = { ...config };

  // Expose STENCIL_* env vars to all test environments
  // These are set by the stencil-test CLI when spawning vitest
  const stencilEnvDefines = {
    __STENCIL_PROD__: JSON.stringify(process.env.STENCIL_PROD === 'true'),
    __STENCIL_SERVE__: JSON.stringify(process.env.STENCIL_SERVE === 'true'),
    __STENCIL_PORT__: JSON.stringify(process.env.STENCIL_PORT || ''),
    __STENCIL_HYDRATED_FLAG__: JSON.stringify(getStencilHydratedFlag(stencilConfig)),
    __STENCIL_BUILD_FLAGS__: JSON.stringify(getStencilBuildFlags(stencilConfig)),
  };

  if (!result.define) {
    result.define = stencilEnvDefines;
  } else {
    // Merge with existing defines, user's defines take precedence
    result.define = {
      ...stencilEnvDefines,
      ...result.define,
    };
  }

  // Add JSX config for the active transformer, honouring the project's tsconfig.
  // Vite 7+ uses oxc by default, older versions use esbuild.
  const jsxOpts = readTsConfigJsxOptions(process.cwd());

  // oxc is Vite 8+'s default transformer; esbuild is the fallback for older Vite.
  // Set oxc jsx unless the user explicitly disabled it (`oxc: false`), in which
  // case esbuild is still active and needs the jsx settings instead.
  const oxcDisabled = (result as any).oxc === false;
  if (!oxcDisabled) {
    if (!(result as any).oxc) {
      (result as any).oxc = {};
    }
    if (!(result as any).oxc.jsx) {
      (result as any).oxc.jsx =
        jsxOpts.mode === 'automatic'
          ? { runtime: 'automatic', importSource: jsxOpts.importSource }
          : { runtime: 'classic', pragma: 'h', pragmaFrag: 'Fragment' };
    }
  } else if (!result.esbuild) {
    result.esbuild =
      jsxOpts.mode === 'automatic'
        ? { jsx: 'automatic', jsxImportSource: jsxOpts.importSource }
        : { jsxFactory: 'h', jsxFragment: 'Fragment' };
  }

  // Add resolve aliases from Stencil config if not present
  if (!result.resolve) {
    result.resolve = {};
  }

  // Always add alias for vitest-environment-stencil to resolve from this package
  // This is necessary for pnpm which doesn't hoist transitive dependencies
  const environmentAlias = {
    'vitest-environment-stencil': stencilEnvironmentPath,
  };

  if (!result.resolve.alias) {
    result.resolve.alias = {
      ...environmentAlias,
      ...getStencilResolveAliases(stencilConfig),
    };
  } else if (typeof result.resolve.alias === 'object' && !Array.isArray(result.resolve.alias)) {
    // Merge with existing aliases, user's aliases take precedence
    result.resolve.alias = {
      ...environmentAlias,
      ...getStencilResolveAliases(stencilConfig),
      ...result.resolve.alias,
    };
  }

  // Configure Vite server to watch Stencil output directories
  // This allows Vitest to automatically re-run tests when Stencil rebuilds components
  if (!result.server) {
    result.server = {};
  }
  if (!result.server.watch) {
    result.server.watch = {};
  }

  // Ignore source map files to prevent unnecessary test re-runs
  // Stencil may touch .map files without changing content, triggering Vite's watcher
  if (!result.server.watch.ignored) {
    result.server.watch.ignored = [];
  }
  const ignoredArray = Array.isArray(result.server.watch.ignored)
    ? result.server.watch.ignored
    : [result.server.watch.ignored];
  const mapIgnorePatterns = ['**/*.map', '**/*.map.js', '**/dist/**/*.d.ts'];
  result.server.watch.ignored = [...new Set([...ignoredArray, ...mapIgnorePatterns])];

  // Ensure test config exists
  if (!result.test) {
    result.test = {};
  }

  // Inline vitest-environment-stencil so it resolves from this package's node_modules
  // This is necessary for pnpm which doesn't hoist transitive dependencies
  if (!result.test.server) {
    result.test.server = {};
  }
  if (!result.test.server.deps) {
    result.test.server.deps = {};
  }
  if (!result.test.server.deps.inline) {
    result.test.server.deps.inline = [];
  }
  if (Array.isArray(result.test.server.deps.inline)) {
    if (!result.test.server.deps.inline.includes('vitest-environment-stencil')) {
      result.test.server.deps.inline.push('vitest-environment-stencil');
    }
    if (!result.test.server.deps.inline.includes('@stencil/vitest')) {
      result.test.server.deps.inline.push('@stencil/vitest');
    }
  }

  // Enable forceRerunTriggers to watch output directories
  // This ensures Vitest re-runs tests when Stencil rebuilds components
  const outputDirs = getStencilOutputDirs(stencilConfig);
  if (!result.test.forceRerunTriggers) {
    result.test.forceRerunTriggers = [];
  }
  // Add output directories to force rerun triggers
  const existingTriggers = Array.isArray(result.test.forceRerunTriggers)
    ? result.test.forceRerunTriggers
    : [result.test.forceRerunTriggers];
  const outputDirTriggers = outputDirs.map((dir) => `**/${dir}/**/*.js`);
  result.test.forceRerunTriggers = [...new Set([...existingTriggers, ...outputDirTriggers])];

  // Add globals if not set
  if (result.test.globals === undefined) {
    result.test.globals = true;
  }

  // Add coverage config at root level if not present
  // This applies to all projects in multi-project mode
  if (!result.test.coverage) {
    const srcDir = getStencilSrcDir(stencilConfig);
    const outputDirs = getStencilOutputDirs(stencilConfig);

    // Collect all test include patterns from projects
    const testIncludes: string[] = [];
    if (result.test.projects) {
      // Multi-project mode
      for (const project of result.test.projects as any[]) {
        if (project.test?.include) {
          const includes = Array.isArray(project.test.include) ? project.test.include : [project.test.include];
          testIncludes.push(...includes);
        }
      }
    } else if (result.test.include) {
      // Single project mode
      const includes = Array.isArray(result.test.include) ? result.test.include : [result.test.include];
      testIncludes.push(...includes);
    }

    // Generate coverage excludes from test includes
    const coverageExcludes =
      testIncludes.length > 0
        ? generateCoverageExcludes(testIncludes, srcDir)
        : [`${srcDir}/**/*.spec.{ts,tsx}`, `${srcDir}/**/*.e2e.{ts,tsx}`, `${srcDir}/**/*.test.{ts,tsx}`];

    result.test.coverage = {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: [`${srcDir}/**/*.{ts,tsx}`],
      exclude: [...coverageExcludes, ...outputDirs.map((dir) => `${dir}/**`)],
    };
  }

  // If there are projects, enhance each one
  if (result.test.projects) {
    result.test.projects = (result.test.projects as any[]).map((project) => enhanceProject(project, stencilConfig));
  } else {
    // Single project mode - enhance the test config directly
    result.test = enhanceTestConfig(result.test, stencilConfig);
  }

  if (result.test.onConsoleLog === undefined) {
    result.test.onConsoleLog = (log) => {
      if (log?.includes('Running in development mode.')) return false;
      return true;
    };
  }

  return result;
}

/**
 * Enhance test config with Stencil defaults
 */
function enhanceTestConfig(testConfig: any, stencilConfig?: StencilConfig): any {
  const enhanced = { ...testConfig };

  // Rewrite 'stencil' environment to use the actual path
  // This is necessary for pnpm which doesn't hoist transitive dependencies
  if (enhanced.environment?.toLowerCase() === 'stencil') {
    enhanced.environment = stencilEnvironmentPath;
  }

  // Get output directories from Stencil config
  const outputDirs = getStencilOutputDirs(stencilConfig);
  const defaultExcludes = ['**/node_modules/**', ...outputDirs.map((dir) => `**/${dir}/**`)];

  // Add default excludes if not present
  if (!enhanced.exclude) {
    enhanced.exclude = defaultExcludes;
  } else {
    // Merge with existing excludes
    const existingExcludes = Array.isArray(enhanced.exclude) ? enhanced.exclude : [enhanced.exclude];

    enhanced.exclude = [
      ...defaultExcludes,
      ...existingExcludes.filter((pattern) => !defaultExcludes.includes(pattern)),
    ];
  }

  enhanced.setupFiles = withBuildFlagsSetup(enhanced.setupFiles, stencilConfig);

  // Add coverage config based on Stencil srcDir if not present
  if (!enhanced.coverage) {
    const srcDir = getStencilSrcDir(stencilConfig);
    enhanced.coverage = {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: [`${srcDir}/**/*.{ts,tsx}`],
      exclude: [
        `${srcDir}/**/*.spec.{ts,tsx}`,
        `${srcDir}/**/*.e2e.{ts,tsx}`,
        `${srcDir}/**/*.test.{ts,tsx}`,
        ...outputDirs.map((dir) => `${dir}/**`),
      ],
    };
  }

  return enhanced;
}

/**
 * Enhance a single project with Stencil defaults
 */
function enhanceProject(project: any, stencilConfig?: StencilConfig): any {
  const enhanced = { ...project };

  // Expose STENCIL_* env vars at the project level for browser tests
  // This ensures the defines are available in all project types
  const stencilEnvDefines = {
    __STENCIL_PROD__: JSON.stringify(process.env.STENCIL_PROD === 'true'),
    __STENCIL_SERVE__: JSON.stringify(process.env.STENCIL_SERVE === 'true'),
    __STENCIL_PORT__: JSON.stringify(process.env.STENCIL_PORT || ''),
    __STENCIL_HYDRATED_FLAG__: JSON.stringify(getStencilHydratedFlag(stencilConfig)),
    __STENCIL_BUILD_FLAGS__: JSON.stringify(getStencilBuildFlags(stencilConfig)),
  };

  if (!enhanced.define) {
    enhanced.define = stencilEnvDefines;
  } else {
    enhanced.define = {
      ...stencilEnvDefines,
      ...enhanced.define,
    };
  }

  // Get output directories from Stencil config
  const outputDirs = getStencilOutputDirs(stencilConfig);
  const defaultExcludes = ['**/node_modules/**', ...outputDirs.map((dir) => `**/${dir}/**`)];

  // Merge default excludes with user-provided excludes
  if (enhanced.test) {
    if (!enhanced.test.exclude) {
      enhanced.test.exclude = defaultExcludes;
    } else {
      // Merge defaults with existing excludes, avoiding duplicates
      const existingExcludes = Array.isArray(enhanced.test.exclude) ? enhanced.test.exclude : [enhanced.test.exclude];

      enhanced.test.exclude = [
        ...defaultExcludes,
        ...existingExcludes.filter((pattern) => !defaultExcludes.includes(pattern)),
      ];
    }

    // Rewrite 'stencil' environment to use the actual path
    // This is necessary for pnpm which doesn't hoist transitive dependencies
    const environment = enhanced.test.environment?.toLowerCase();
    if (environment === 'stencil') {
      enhanced.test.environment = stencilEnvironmentPath;
    }

    // Auto-inject setup files based on environment
    const setupFiles = enhanced.test.setupFiles || [];
    const setupFilesArray = Array.isArray(setupFiles) ? setupFiles : [setupFiles];

    // Auto-inject setup files based on environment type
    // This provides automatic polyfills based on the environment being used

    // Auto-inject jsdom-setup for jsdom environment
    if (environment === 'jsdom') {
      if (!setupFilesArray.includes('@stencil/vitest/jsdom-setup')) {
        enhanced.test.setupFiles = ['@stencil/vitest/jsdom-setup', ...setupFilesArray];
      }
    }

    // Auto-inject happy-dom-setup for happy-dom environment
    if (environment === 'happy-dom') {
      if (!setupFilesArray.includes('@stencil/vitest/happy-dom-setup')) {
        enhanced.test.setupFiles = ['@stencil/vitest/happy-dom-setup', ...setupFilesArray];
      }
    }

    enhanced.test.setupFiles = withBuildFlagsSetup(enhanced.test.setupFiles, stencilConfig);

    // Note: The 'stencil' custom environment handles its own setup internally
    // and doesn't need auto-injection

    // Note: coverage config is applied at the root test level, not per-project
  }

  return enhanced;
}

/**
 * The setup file importing `BUILD` from the installed Stencil major's entry point. The import is
 * static so Vite's dependency optimizer (browser mode) sees it, so the version is picked here.
 */
export function getBuildFlagsSetup(stencilVersion = getStencilCoreVersion()): string {
  const major = Number.parseInt(stencilVersion ?? '', 10);
  return major < 5 ? '@stencil/vitest/build-flags-setup-v4' : '@stencil/vitest/build-flags-setup';
}

function getStencilCoreVersion(): string | undefined {
  return getPackageInfoSync('@stencil/core', { paths: [process.cwd()] })?.version;
}

/**
 * Prepend the setup file that applies Stencil config-derived BUILD flags (e.g.
 * `compat.lightDomPatches`), but only when the Stencil config sets any.
 */
function withBuildFlagsSetup(setupFiles: unknown, stencilConfig?: StencilConfig): unknown {
  if (!getStencilBuildFlags(stencilConfig)) return setupFiles;
  const files = setupFiles === undefined ? [] : Array.isArray(setupFiles) ? setupFiles : [setupFiles];
  const setup = getBuildFlagsSetup();
  if (files.includes(setup)) return files;
  return [setup, ...files];
}
