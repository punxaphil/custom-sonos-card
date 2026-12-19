import { css, html, LitElement, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { mdiInfinity } from '@mdi/js';
import Store from '../model/store';
import './icon-button';

class Autoplay extends LitElement {
  @property({ attribute: false }) store!: Store;

  render() {
    const service = this.store.hassService.musicAssistantService;
    const switchEntityId = service.getAutoplaySwitchEntityId(this.store.activePlayer);
    const state = switchEntityId ? this.store.hass.states[switchEntityId]?.state : undefined;
    if (state !== 'on' && state !== 'off') {
      return nothing;
    }
    const on = state === 'on';
    return html`<sonos-icon-button
      class=${on ? 'on' : 'off'}
      @click=${this.toggle}
      .path=${mdiInfinity}
      title=${on ? 'Autoplay on' : 'Autoplay off'}
    ></sonos-icon-button>`;
  }

  private toggle = async () => await this.store.hassService.musicAssistantService.toggleAutoplay(this.store.activePlayer);

  static styles = css`
    .on {
      color: var(--primary-color);
    }
    .off {
      opacity: 0.45;
      position: relative;
    }
    .off::after {
      content: '';
      position: absolute;
      left: 18%;
      right: 18%;
      top: 50%;
      height: 2px;
      border-radius: 2px;
      background: currentColor;
      transform: rotate(-45deg);
      pointer-events: none;
    }
  `;
}

customElements.define('sonos-autoplay', Autoplay);
