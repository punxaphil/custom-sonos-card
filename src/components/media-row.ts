import { css, html, LitElement, nothing, PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import { classMap } from 'lit/directives/class-map.js';
import { styleMap } from 'lit/directives/style-map.js';
import { mdiBookshelf, mdiHeart, mdiHeartOutline, mdiSkipNext } from '@mdi/js';
import Store from '../model/store';
import { MediaPlayerItem } from '../types';
import { mediaItemTitleStyle } from '../constants';
import { renderFavoritesItem, stopListActivation } from '../utils/media-browse-utils';
import './playing-bars';
import './icon-button';
import { customEvent } from '../utils/utils';

class MediaRow extends LitElement {
  @property({ attribute: false }) store!: Store;
  @property({ attribute: false }) item!: MediaPlayerItem;
  @property({ type: Boolean }) selected = false;
  @property({ type: Boolean }) playing = false;
  @property({ type: Boolean }) searchHighlight = false;
  @property({ type: Boolean }) showCheckbox = false;
  @property({ type: Boolean }) checked = false;
  @property({ type: Boolean }) showQueueButton = false;
  @property({ type: Boolean }) queueButtonDisabled = false;
  @property({ type: Boolean }) showFavoriteBadge = false;
  @property({ type: Boolean }) showLibraryBadge = false;
  @property({ type: Boolean }) isFavorite: boolean | null = null;
  @property({ type: Boolean }) favoriteLoading = false;
  @property({ type: Boolean }) isInLibrary: boolean | null = null;
  @property({ type: Boolean }) libraryLoading = false;

  render() {
    const { itemBackgroundColor, itemTextColor, selectedItemBackgroundColor, selectedItemTextColor } = this.store?.config?.queue ?? {};
    const bgColor = this.selected ? selectedItemBackgroundColor : itemBackgroundColor;
    const textColor = this.selected ? selectedItemTextColor : itemTextColor;
    const listItemHeight = this.store.config.listItemHeight;
    const rowStyle = styleMap({
      background: bgColor,
      '--secondary-text-color': textColor,
      '--row-height': listItemHeight ? `${listItemHeight}rem` : undefined,
    });
    const hasBadges = this.showFavoriteBadge || this.showLibraryBadge || this.isFavorite !== null || this.isInLibrary !== null;
    const showClickableHeart = this.isFavorite !== null;
    const showClickableLibrary = this.isInLibrary !== null;
    return html`
      <div class=${classMap({ 'row-frame': true, current: this.selected, 'search-highlight': this.searchHighlight })} style=${rowStyle}>
        ${
          this.showCheckbox
            ? html`<ha-checkbox
                class="icon-slot"
                aria-label=${`Select ${this.item.title}`}
                .checked=${this.checked}
                @change=${this.onCheckboxChange}
                @click=${(e: Event) => e.stopPropagation()}
                @keydown=${stopListActivation}
              ></ha-checkbox>`
            : this.showQueueButton
              ? html`<sonos-icon-button
                  class="icon-slot queue-btn"
                  title="Play next"
                  .path=${mdiSkipNext}
                  ?disabled=${this.queueButtonDisabled}
                  @click=${this.onQueueClick}
                  @keydown=${stopListActivation}
                ></sonos-icon-button>`
              : nothing
        }
        <ha-list-item-button aria-current=${this.selected}>
          <div class="row" slot="headline">${renderFavoritesItem(this.item)}</div>
        </ha-list-item-button>
        <div class="meta-content" ?hidden=${!this.playing && !hasBadges}>
          <sonos-playing-bars .show=${this.playing} ?hidden=${!this.playing}></sonos-playing-bars>
          ${
            hasBadges
              ? html`<div class="badges" @keydown=${stopListActivation}>
                  ${
                    showClickableHeart
                      ? html`<button
                          type="button"
                          class="badge-toggle"
                          aria-label="Favorite"
                          aria-pressed=${this.isFavorite}
                          ?disabled=${this.favoriteLoading}
                          @click=${this.onFavoriteClick}
                        >
                          ${
                            this.favoriteLoading
                              ? html`<ha-circular-progress indeterminate size="tiny"></ha-circular-progress>`
                              : html`<ha-svg-icon class=${this.isFavorite ? 'accent' : ''} .path=${this.isFavorite ? mdiHeart : mdiHeartOutline}></ha-svg-icon>`
                          }
                        </button>`
                      : this.showFavoriteBadge
                        ? html`<ha-svg-icon class="accent" .path=${mdiHeart}></ha-svg-icon>`
                        : nothing
                  }
                  ${
                    showClickableLibrary
                      ? html`<button
                          type="button"
                          class="badge-toggle"
                          aria-label="In library"
                          aria-pressed=${this.isInLibrary}
                          ?disabled=${this.libraryLoading}
                          @click=${this.onLibraryClick}
                        >
                          ${
                            this.libraryLoading
                              ? html`<ha-circular-progress indeterminate size="tiny"></ha-circular-progress>`
                              : html`<ha-svg-icon class=${this.isInLibrary ? 'accent' : ''} .path=${mdiBookshelf}></ha-svg-icon>`
                          }
                        </button>`
                      : this.showLibraryBadge
                        ? html`<ha-svg-icon class="accent" .path=${mdiBookshelf}></ha-svg-icon>`
                        : nothing
                  }
                </div>`
              : nothing
          }
        </div>
      </div>
    `;
  }

  private onCheckboxChange(e: Event) {
    const checkbox = e.target as HTMLInputElement;
    this.dispatchEvent(customEvent('checkbox-change', { checked: checkbox.checked }));
  }

  private onQueueClick(e: Event) {
    e.stopPropagation();
    this.dispatchEvent(customEvent('queue-item'));
  }

  private onFavoriteClick(e: Event) {
    e.stopPropagation();
    if (!this.favoriteLoading) {
      this.dispatchEvent(customEvent('favorite-toggle', { isFavorite: this.isFavorite }));
    }
  }

  private onLibraryClick(e: Event) {
    e.stopPropagation();
    if (!this.libraryLoading) {
      this.dispatchEvent(customEvent('library-toggle', { isInLibrary: this.isInLibrary }));
    }
  }

  protected async firstUpdated(_changedProperties: PropertyValues) {
    super.firstUpdated(_changedProperties);
    await this.scrollToSelected(_changedProperties);
  }

  protected async updated(_changedProperties: PropertyValues) {
    super.updated(_changedProperties);
    await this.scrollToSelected(_changedProperties);
  }

  private async scrollToSelected(changedProperties: PropertyValues) {
    await new Promise((r) => setTimeout(r, 0));
    const selectedChanged = changedProperties.has('selected') && this.selected;
    const highlightChanged = changedProperties.has('searchHighlight') && this.searchHighlight;
    if (selectedChanged || highlightChanged) {
      this.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  static get styles() {
    return [
      css`
        :host {
          display: block;
          min-width: 0;
          padding-block: 0.15rem;
        }
        .row-frame {
          display: flex;
          align-items: center;
          margin-inline: 0.3rem;
          padding-inline: 0.1rem;
          border-radius: 0.3rem;
          color: var(--secondary-text-color);
          --ha-row-item-min-height: var(--row-height, 1.8rem);
        }

        ha-list-item-button {
          flex: 1;
          min-width: 0;
          --ha-row-item-padding-inline: 0;
          --ha-row-item-padding-block: 0;
          --ha-row-item-gap: 0;
          --ha-list-item-focus-radius: 0.3rem;
          color: inherit;
        }

        ha-list-item-button::part(base) {
          height: var(--ha-row-item-min-height);
        }

        .current {
          background: color-mix(in srgb, var(--primary-color) 12%, transparent);
        }

        .search-highlight {
          outline: 2px solid var(--primary-color, #03a9f4);
          outline-offset: -2px;
        }

        .row {
          display: flex;
          flex: 1;
          align-items: center;
          min-width: 0;
        }

        .icon-slot {
          width: 36px;
          flex-shrink: 0;
          display: flex;
          align-items: center;
          justify-content: center;
        }

        ha-checkbox {
          --ha-checkbox-unchecked-color: var(--secondary-text-color);
        }

        .queue-btn {
          flex-shrink: 0;
          --icon-button-size: min(36px, var(--row-height, 1.8rem));
          --icon-size: 20px;
        }

        .thumbnail {
          width: var(--icon-width, 20px);
          height: var(--icon-width, 20px);
          background-size: contain;
          background-repeat: no-repeat;
          background-position: left;
        }

        .title {
          font-size: calc(var(--sonos-font-size, 1rem) * 1.1);
          align-self: center;
          flex: 1;
        }

        .meta-content {
          display: flex;
          align-items: center;
          gap: 4px;
          padding-inline: 4px;
        }

        [hidden] {
          display: none;
        }

        .badges {
          display: flex;
          align-items: center;
          gap: 2px;
        }

        .badges ha-svg-icon {
          width: 16px;
          height: 16px;
          opacity: 0.7;
        }

        .badges ha-svg-icon.accent {
          color: var(--primary-color, #03a9f4);
          opacity: 1;
        }

        .badge-toggle {
          border: 0;
          padding: 0;
          background: transparent;
          color: inherit;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          width: 20px;
          height: 20px;
        }

        .badge-toggle:hover ha-svg-icon {
          opacity: 1;
        }

        .badge-toggle:disabled {
          cursor: default;
        }

        .badge-toggle ha-circular-progress {
          --md-circular-progress-size: 14px;
        }
      `,
      mediaItemTitleStyle,
    ];
  }
}

customElements.define('sonos-media-row', MediaRow);
