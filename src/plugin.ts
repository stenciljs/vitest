import { transpile } from '@stencil/core/compiler';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { Plugin } from 'vitest/config';
import { inlineImportedResolveVars } from './resolve-var.js';

// TypeScript JsxEmit enum values — stable across versions
const JSX_EMIT: Record<string, number> = {
  react: 2,
  'react-jsx': 4,
  'react-jsxdev': 5,
  preserve: 1,
  'react-native': 3,
};

// Matches `from '@stencil/core'` / `import '@stencil/core'` (not subpaths like `/internal`)
const STENCIL_CORE_IMPORT = /(?:from|import)\s*['"]@stencil\/core['"]/;

let cachedJsxOpts: { jsx?: number; jsxImportSource?: string } | undefined;

function readJsxOptsFromTsConfig(cwd: string): { jsx?: number; jsxImportSource?: string } {
  if (cachedJsxOpts !== undefined) return cachedJsxOpts;
  const tsconfigPath = join(cwd, 'tsconfig.json');
  if (!existsSync(tsconfigPath)) return (cachedJsxOpts = {});
  try {
    const raw = readFileSync(tsconfigPath, 'utf-8');
    const stripped = raw.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
    const tsconfig = JSON.parse(stripped);
    const jsxStr: string | undefined = tsconfig?.compilerOptions?.jsx?.toLowerCase();
    if (jsxStr && jsxStr in JSX_EMIT) {
      return (cachedJsxOpts = {
        jsx: JSX_EMIT[jsxStr],
        jsxImportSource: tsconfig?.compilerOptions?.jsxImportSource,
      });
    }
  } catch {
    // ignore unreadable / malformed tsconfig
  }
  return (cachedJsxOpts = {});
}

/**
 * A Vite/Vitest plugin that transforms Stencil component source files (.tsx) on-the-fly,
 * enabling module mocking and direct source imports during tests.
 *
 * The compiled output uses `componentExport: 'customelement'`, which appends a
 * `customElements.define()` call at the end of the transformed file. The component
 * registers itself the moment the module is imported - no dist loader or setup file
 * required. Works with `@stencil/core` v4 and v5.
 *
 * @example
 * ```ts
 * // vitest.config.ts
 * import { defineVitestConfig } from '@stencil/vitest/config';
 * import { stencilVitestPlugin } from '@stencil/vitest/plugin';
 *
 * export default defineVitestConfig({
 *   plugins: [stencilVitestPlugin()],
 *   test: {
 *     projects: [
 *       {
 *         test: {
 *           name: 'stencil',
 *           environment: 'stencil',
 *           include: ['**\/*.spec.tsx'],
 *           // No dist loader needed - import components from source directly
 *         },
 *       },
 *     ],
 *   },
 * });
 * ```
 * @param opts Optional configuration for the plugin
 * @returns a Vite plugin configuration object
 */
export function stencilVitestPlugin(opts: { css?: boolean } = {}): Plugin {
  return {
    name: 'stencil-vitest-transform',
    enforce: 'pre',

    resolveId(id, importer) {
      if (id.includes('.css') && id.includes('tag=')) {
        const [relPath] = id.split('?');
        const query = id.slice(id.indexOf('?'));
        const realImporter = importer?.startsWith('\0stencil-style:')
          ? importer.slice('\0stencil-style:'.length).split('?')[0] + '.css'
          : importer!;

        // Resolve bare specifiers from node_modules, otherwise resolve relative to importer
        const resolved =
          !relPath.startsWith('.') && !relPath.startsWith('/')
            ? resolve(process.cwd(), 'node_modules', relPath.replace(/^~/, ''))
            : resolve(dirname(realImporter), relPath);

        return '\0stencil-style:' + resolved.replace(/\.css$/, '') + (query || '');
      }
      return null;
    },

    load(id) {
      if (id.startsWith('\0stencil-style:')) {
        // Add .css back to get the real file path
        const realPath = id.slice('\0stencil-style:'.length).split('?')[0] + '.css';
        return readFileSync(realPath, 'utf-8');
      }
      return null;
    },

    async transform(code, id) {
      if (id.startsWith('\0stencil-style:')) {
        const pathWithoutPrefix = id.slice('\0stencil-style:'.length);
        const [basePath, query] = pathWithoutPrefix.split('?');
        const originalPath = basePath + '.css' + (query ? '?' + query : '');
        const result = await transpile(code, {
          file: originalPath,
        });
        return { code: result.code, map: null };
      }

      // Only transform .tsx files
      if (!id.endsWith('.tsx')) {
        return null;
      }

      // Quick check for Stencil decorator patterns before paying the compiler cost
      const hasStencilDecorator =
        code.includes('@Component') ||
        code.includes('@Prop') ||
        code.includes('@State') ||
        code.includes('@Event') ||
        code.includes('@Method') ||
        code.includes('@Watch') ||
        code.includes('@Listen');

      // Undecorated modules (e.g. functional components) still need the compiler when they
      // import from `@stencil/core`: it rewrites the import to `@stencil/core/internal/client`,
      // which exports runtime-only symbols like `Fragment` that the public entry does not.
      if (!hasStencilDecorator && !STENCIL_CORE_IMPORT.test(code)) {
        return null;
      }

      try {
        // `transpile()` type-checks this one file in isolation, so `resolveVar()` cannot see
        // constants imported from other modules. Inline those first so `@Event` / `@Listen`
        // decorators that read event names from a shared catalog compile the same way they
        // do under `stencil build`.
        const { code: source, dependencies } = inlineImportedResolveVars(code, id);
        for (const dependency of dependencies) {
          this.addWatchFile(dependency);
        }

        const jsxOpts = readJsxOptsFromTsConfig(process.cwd());
        const result = await transpile(source, {
          file: id,
          // 'customelement' appends a customElements.define() call so the component
          // self-registers the moment this module is imported - no loader needed.
          componentExport: 'customelement',
          componentMetadata: 'runtimestatic',
          currentDirectory: process.cwd(),
          module: 'esm',
          proxy: null,
          sourceMap: true,
          style: opts.css ? 'static' : null,
          styleImportData: opts.css ? 'queryparams' : null,
          target: 'es2017',
          // Don't rewrite import paths - let Vite handle resolution via aliases
          transformAliasedImportPaths: false,
          ...jsxOpts,
        });

        const errors = result.diagnostics?.filter((d) => d.level === 'error') ?? [];
        if (errors.length > 0) {
          const messages = errors.map((d) => d.messageText).join('\n');
          throw new Error(`[stencil-vitest-plugin] Transform error in ${id}:\n${messages}`);
        }

        return {
          code: result.code,
          map: result.map,
        };
      } catch (err) {
        console.error(`[stencil-vitest-plugin] Failed to transform ${id}:`, err);
        throw err;
      }
    },
  };
}
