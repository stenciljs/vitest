import { describe, expect, it } from 'vitest';
import type { Config as StencilConfig } from '@stencil/core';
import { defineVitestConfig, getBuildFlagsSetup } from '../config.js';
import { getStencilBuildFlags } from '../setup/config-loader.js';

const withCompat = (lightDomPatches: unknown) => ({ compat: { lightDomPatches } }) as unknown as StencilConfig;

const ALL_OFF = {
  lightDomPatches: false,
  slotChildNodes: false,
  slotCloneNode: false,
  slotDomMutations: false,
  slotTextContent: false,
};

describe('getStencilBuildFlags', () => {
  it('returns null when no config or compat is set', () => {
    expect(getStencilBuildFlags()).toBeNull();
    expect(getStencilBuildFlags({} as StencilConfig)).toBeNull();
    expect(getStencilBuildFlags({ compat: {} } as unknown as StencilConfig)).toBeNull();
  });

  it('clears every light DOM patch flag for lightDomPatches: false', () => {
    expect(getStencilBuildFlags(withCompat(false))).toEqual(ALL_OFF);
  });

  it('matches the compiler for lightDomPatches: true', () => {
    expect(getStencilBuildFlags(withCompat(true))).toEqual({
      lightDomPatches: true,
      slotChildNodes: true,
      slotCloneNode: false,
      slotDomMutations: true,
      slotTextContent: true,
    });
  });

  it('enables only the selected patches for an object', () => {
    expect(getStencilBuildFlags(withCompat({ childNodes: true, cloneNode: true }))).toEqual({
      ...ALL_OFF,
      slotChildNodes: true,
      slotCloneNode: true,
    });
  });
});

describe('defineVitestConfig build flags', () => {
  const SETUP = getBuildFlagsSetup();

  it('picks the setup file matching the installed Stencil major', () => {
    expect(getBuildFlagsSetup('4.45.6')).toBe('@stencil/vitest/build-flags-setup-v4');
    expect(getBuildFlagsSetup('5.0.0-rc.23')).toBe('@stencil/vitest/build-flags-setup');
  });

  it('does not inject the setup file when compat is not set', async () => {
    const config: any = await defineVitestConfig({ stencilConfig: {}, test: { setupFiles: ['./a.ts'] } });
    expect(config.test.setupFiles).toEqual(['./a.ts']);
    expect(config.define.__STENCIL_BUILD_FLAGS__).toBe('null');
  });

  it('injects the setup file and define in single-project mode', async () => {
    const config: any = await defineVitestConfig({ stencilConfig: withCompat(false), test: { setupFiles: './a.ts' } });
    expect(config.test.setupFiles).toEqual([SETUP, './a.ts']);
    expect(JSON.parse(config.define.__STENCIL_BUILD_FLAGS__)).toEqual(ALL_OFF);
  });

  it('injects the setup file and define per project', async () => {
    const config: any = await defineVitestConfig({
      stencilConfig: withCompat(false),
      test: { projects: [{ test: { name: 'p', environment: 'jsdom' } }] },
    });
    const [project] = config.test.projects;
    expect(project.test.setupFiles).toEqual([SETUP, '@stencil/vitest/jsdom-setup']);
    expect(JSON.parse(project.define.__STENCIL_BUILD_FLAGS__)).toEqual(ALL_OFF);
  });
});
