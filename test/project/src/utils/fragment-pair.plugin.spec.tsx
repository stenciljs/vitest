import { describe, it, expect } from 'vitest';
import { render } from '@stencil/vitest';
import { h } from '@stencil/core';
import { FragmentPair } from './fragment-pair';

describe('stencilVitestPlugin - undecorated .tsx helper modules', () => {
  it('resolves Fragment in a module without Stencil decorators', async () => {
    const { root } = await render(
      <div>
        <FragmentPair />
      </div>,
    );
    const spans = root.querySelectorAll('span');
    expect(spans).toHaveLength(2);
    expect(spans[0].textContent).toBe('a');
    expect(spans[1].textContent).toBe('b');
  });
});
