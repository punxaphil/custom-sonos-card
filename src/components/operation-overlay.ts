import { css, html, LitElement, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { HomeAssistant } from 'custom-card-helpers';
import { OperationProgress } from '../types';
import { customEvent } from '../utils/utils';

export class OperationOverlay extends LitElement {
  @property({ attribute: false }) progress?: OperationProgress;
  @property({ attribute: false }) hass?: HomeAssistant;

  render() {
    if (!this.progress) {
      return nothing;
    }

    const progressText = this.progress.total > 1 ? `${this.progress.label} ${this.progress.current} of ${this.progress.total}` : `${this.progress.label}...`;

    return html`
      <div class="operation-overlay">
        <div class="operation-overlay-content">
          <ha-spinner></ha-spinner>
          <div class="operation-progress-text">${progressText}</div>
          <ha-control-button-group>
            <ha-control-button class="accent" @click=${this.onCancel}> ${this.hass?.localize('ui.common.cancel') || 'Cancel'} </ha-control-button>
          </ha-control-button-group>
        </div>
      </div>
    `;
  }

  private onCancel() {
    this.dispatchEvent(customEvent('cancel-operation'));
  }

  static get styles() {
    return css`
      .operation-overlay {
        position: absolute;
        top: 0.5rem;
        left: 0;
        right: 0;
        display: flex;
        justify-content: center;
        z-index: 100;
        pointer-events: none;
      }
      .operation-overlay-content {
        display: flex;
        align-items: center;
        gap: 0.75rem;
        padding: 0.5rem 1rem;
        background: var(--card-background-color, var(--secondary-background-color));
        border: 1px solid var(--divider-color, rgba(0, 0, 0, 0.12));
        border-radius: 1.5rem;
        box-shadow: var(--ha-card-box-shadow, 0 2px 8px rgba(0, 0, 0, 0.2));
        pointer-events: auto;
      }
      .operation-progress-text {
        font-size: 1rem;
        color: var(--primary-text-color);
      }
      .accent {
        --control-button-background-color: var(--primary-color);
      }
    `;
  }
}

customElements.define('sonos-operation-overlay', OperationOverlay);
