import { importModule } from 'local-pkg';
import type { EnvironmentStencil } from '../types.js';
import { hasHostRef } from '../../testing/host-ref.js';

export default <EnvironmentStencil>async function (_global, options) {
  const { Window, GlobalWindow } = (await importModule('happy-dom')) as any;

  const happyDomOptions = {
    url: 'http://localhost:3000',
    ...options.happyDom,
  };

  const window = new (GlobalWindow || Window)(happyDomOptions);

  // happy-dom does not implement the Custom Element upgrade algorithm.
  // When the lazy-loader pattern is used (elements created before customElements.define
  // is called), browsers and jsdom automatically upgrade those elements by changing their
  // prototype and firing connectedCallback. Patch define() to emulate that step.
  const origDefine = window.customElements.define.bind(window.customElements);
  window.customElements.define = function (
    name: string,
    elementClass: CustomElementConstructor,
    options?: ElementDefinitionOptions,
  ) {
    origDefine(name, elementClass, options);
    const existing = Array.from(window.document.querySelectorAll(name)) as any[];
    for (const el of existing) {
      // Already initialised by the Stencil runtime: nothing to upgrade
      if (hasHostRef(el)) continue;
      Object.setPrototypeOf(el, elementClass.prototype);
      if (typeof el.__registerHost === 'function') el.__registerHost();
      if (typeof el.__attachShadow === 'function') el.__attachShadow();
      if (el.isConnected && typeof el.connectedCallback === 'function') el.connectedCallback();
    }
  };

  return {
    window,
    teardown() {
      window.happyDOM.abort();
    },
  };
};
