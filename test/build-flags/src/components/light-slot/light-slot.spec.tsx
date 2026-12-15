/**
 * `compat: { lightDomPatches: false }` in stencil.config.ts must reach the runtime
 * the plugin-compiled component runs against, in every environment.
 */
import { describe, it, expect } from 'vitest';
import { render } from '@stencil/vitest';
import { h } from '@stencil/core';
import { BUILD } from '@stencil/core/app-data';

import './light-slot.tsx';

describe('compat.lightDomPatches: false', () => {
  it('turns the light DOM patch BUILD flags off', () => {
    expect(BUILD).toMatchObject({
      lightDomPatches: false,
      slotChildNodes: false,
      slotCloneNode: false,
      slotDomMutations: false,
      slotTextContent: false,
    });
  });

  it('renders a non-shadow component with a slot', async () => {
    const { root } = await render(<light-slot>Hello</light-slot>);

    expect(root.querySelector('.wrapper')?.textContent).toBe('Hello');
  });

  it('does not patch childNodes to hide the rendered template', async () => {
    const { root } = await render(<light-slot>Hello</light-slot>);

    expect(Array.from(root.childNodes).some((node) => node instanceof Element && node.matches('.wrapper'))).toBe(true);
  });
});
