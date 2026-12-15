import { Component, h } from '@stencil/core';

@Component({
  tag: 'light-slot',
  encapsulation: { type: 'scoped' },
})
export class LightSlot {
  render() {
    return (
      <div class="wrapper">
        <slot />
      </div>
    );
  }
}
