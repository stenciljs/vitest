import { Fragment, h } from '@stencil/core';

/**
 * A functional component using `<Fragment>` in a module with no Stencil decorators.
 * Used to verify that stencilVitestPlugin transforms such helper modules so that
 * `Fragment` resolves at runtime (see https://github.com/stenciljs/vitest/issues/104).
 */
export const FragmentPair = () => (
  <Fragment>
    <span>a</span>
    <span>b</span>
  </Fragment>
);
