// The repo develops against Stencil v4, which does not have the v5 `@stencil/core/app-data` entry.
declare module '@stencil/core/app-data' {
  export const BUILD: Record<string, unknown>;
}
