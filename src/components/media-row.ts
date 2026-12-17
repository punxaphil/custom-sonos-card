import { css, html, LitElement, nothing, PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import { classMap } from 'lit/directives/class-map.js';
import { styleMap } from 'lit/directives/style-map.js';
import { mdiBookshelf, mdiDragVertical, mdiHeart, mdiHeartOutline, mdiMusicNote, mdiSkipNext, mdiTrashCanOutline } from '@mdi/js';
import Store from '../model/store';
import { MediaPlayerItem } from '../types';
import { mediaItemTitleStyle } from '../constants';
import { renderFavoritesItem, stopListActivation } from '../utils/media-browse-utils';
import { parseQueueTitle } from '../sections/queue/queue-move-utils';
import './playing-bars';
import './icon-button';
import { customEvent } from '../utils/utils';

class MediaRow extends LitElement {
  @property({ attribute: false }) store!: Store;
  @property({ attribute: false }) item!: MediaPlayerItem;
  @property({ type: Boolean }) selected = false;
  @property({ type: Boolean }) playing = false;
  @property({ type: Boolean }) played = false;
  @property({ type: Boolean }) searchHighlight = false;
  @property({ type: Boolean }) showCheckbox = false;
  @property({ type: Boolean }) checked = false;
  @property({ type: Boolean }) showQueueButton = false;
  @property({ type: Boolean }) queueButtonDisabled = false;
  @property({ type: Boolean }) twoLine = false;
  @property({ type: Boolean }) showItemControls = false;
  @property({ type: Boolean }) showDragHandle = false;
  @property({ type: Boolean }) reserveDragHandleSpace = false;
  @property({ type: Boolean }) canPlayNext = false;
  @property({ type: Boolean }) canDelete = false;
  @property({ type: Boolean }) canMoveUp = false;
  @property({ type: Boolean }) canMoveDown = false;
  @property({ type: Boolean }) controlsDisabled = false;
  @property({ type: Boolean }) suppressScrollToSelected = false;
  @property({ attribute: false }) dropPosition: 'before' | 'after' | null = null;
  @property({ type: Boolean }) dragging = false;
  @property({ attribute: false }) dragOffsetY: number | null = null;
  @property({ type: Boolean }) showFavoriteBadge = false;
  @property({ type: Boolean }) showLibraryBadge = false;
  @property({ type: Boolean }) isFavorite: boolean | null = null;
  @property({ type: Boolean }) favoriteLoading = false;
  @property({ type: Boolean }) isInLibrary: boolean | null = null;
  @property({ type: Boolean }) libraryLoading = false;
  @property({ attribute: false }) providerLabel?: string;
  @property({ attribute: false }) subtitle?: string;

  render() {
    const { itemBackgroundColor, itemTextColor, selectedItemBackgroundColor, selectedItemTextColor } = this.store?.config?.queue ?? {};
    const bgColor = this.selected ? selectedItemBackgroundColor : itemBackgroundColor;
    const textColor = this.selected ? selectedItemTextColor : itemTextColor;
    const listItemHeight = this.store.config.listItemHeight;
    const rowStyle = styleMap({
      background: bgColor,
      '--secondary-text-color': textColor,
      '--queue-item-text-color': textColor,
      '--row-height': listItemHeight ? `${listItemHeight}rem` : this.twoLine ? '3.5rem' : undefined,
      // The drag offset goes on the inner frame, not the host element:
      // in a virtualized list the virtualizer positions the host with
      // its own transform, and overriding it would make the dragged
      // row jump to the top of the list.
      transform: this.dragOffsetY !== null ? `translateY(${this.dragOffsetY}px)` : undefined,
      position: this.dragOffsetY !== null ? 'relative' : undefined,
      zIndex: this.dragOffsetY !== null ? '2' : undefined,
    });
    const parsedTitle = this.twoLine && this.subtitle === undefined ? parseQueueTitle(this.item.title) : null;
    const hasBadges = this.showFavoriteBadge || this.showLibraryBadge || this.isFavorite !== null || this.isInLibrary !== null;
    const showClickableHeart = this.isFavorite !== null;
    const showClickableLibrary = this.isInLibrary !== null;
    return html`
      <div
        class=${classMap({
          'row-frame': true,
          current: this.selected,
          played: this.played && !this.selected,
          'search-highlight': this.searchHighlight,
          dragging: this.dragging,
          'drop-before': this.dropPosition === 'before',
          'drop-after': this.dropPosition === 'after',
        })}
        style=${rowStyle}
      >
        ${
          this.showDragHandle
            ? html`<div
                class="drag-handle ${this.controlsDisabled ? 'disabled' : ''}"
                title="Drag to reorder"
                role="button"
                tabindex=${this.controlsDisabled ? -1 : 0}
                aria-label=${`Reorder ${this.item.title}. Use the up and down arrow keys to move it.`}
                aria-disabled=${this.controlsDisabled}
                @pointerdown=${this.onHandlePointerDown}
                @keydown=${this.onHandleKeyDown}
                @click=${(e: Event) => e.stopPropagation()}
              >
                <ha-svg-icon .path=${mdiDragVertical}></ha-svg-icon>
              </div>`
            : this.reserveDragHandleSpace
              ? html`<div class="drag-handle-placeholder" aria-hidden="true"></div>`
              : nothing
        }
        ${
          this.showCheckbox
            ? html`<ha-checkbox
                class="icon-slot"
                aria-label=${`Select ${this.item.title}`}
                .checked=${this.checked}
                ?disabled=${this.controlsDisabled}
                @change=${this.onCheckboxChange}
                @click=${(e: Event) => e.stopPropagation()}
                @keydown=${stopListActivation}
              ></ha-checkbox>`
            : this.showQueueButton && !this.showItemControls && !this.showDragHandle && !this.selected
              ? html`<sonos-icon-button
                  class="icon-slot queue-btn"
                  title="Play next"
                  .path=${mdiSkipNext}
                  ?disabled=${this.controlsDisabled || this.queueButtonDisabled}
                  @click=${this.onQueueClick}
                  @keydown=${stopListActivation}
                ></sonos-icon-button>`
              : nothing
        }
        <ha-list-item-button aria-current=${this.selected}>
          <div class="row" slot="headline">
            ${
              this.twoLine
                ? html`
                    ${
                      this.item.thumbnail
                        ? html`<div class="thumbnail large" style=${`background-image: url("${this.item.thumbnail}")`}></div>`
                        : html`<div class="thumbnail large placeholder"><ha-svg-icon .path=${mdiMusicNote}></ha-svg-icon></div>`
                    }
                    <div class="two-line">
                      <div class="queue-title">${this.subtitle !== undefined ? this.item.title : parsedTitle?.title}</div>
                      <div class="queue-artist" ?hidden=${!(this.subtitle || parsedTitle?.artist)}>${this.subtitle || parsedTitle?.artist}</div>
                    </div>
                  `
                : renderFavoritesItem(this.item)
            }
            ${this.providerLabel ? html`<span class="visually-hidden">, ${this.providerLabel}</span>` : nothing}
          </div>
        </ha-list-item-button>
        ${this.providerLabel ? html`<span class="provider-label">${this.providerLabel}</span>` : nothing}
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
                          ?disabled=${this.controlsDisabled || this.favoriteLoading}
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
                          ?disabled=${this.controlsDisabled || this.libraryLoading}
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
        <div class="item-controls" ?hidden=${!this.showItemControls}>
          <sonos-icon-button
            class="item-control"
            title="Play next"
            .path=${mdiSkipNext}
            ?hidden=${!this.canPlayNext}
            ?disabled=${this.controlsDisabled || this.queueButtonDisabled}
            @click=${this.onPlayNextClick}
            @keydown=${stopListActivation}
          ></sonos-icon-button>
          <sonos-icon-button
            class="item-control"
            title="Delete from queue"
            .path=${mdiTrashCanOutline}
            ?hidden=${!this.canDelete}
            ?disabled=${this.controlsDisabled}
            @click=${this.onDeleteClick}
            @keydown=${stopListActivation}
          ></sonos-icon-button>
        </div>
      </div>
    `;
  }

  private onCheckboxChange(e: Event) {
    if (this.controlsDisabled) {
      return;
    }
    const checkbox = e.target as HTMLInputElement;
    this.dispatchEvent(customEvent('checkbox-change', { checked: checkbox.checked }));
  }

  private onQueueClick(e: Event) {
    e.stopPropagation();
    if (this.controlsDisabled || this.queueButtonDisabled) {
      return;
    }
    this.dispatchEvent(customEvent('queue-item'));
  }

  private onPlayNextClick(e: Event) {
    e.stopPropagation();
    if (this.controlsDisabled || this.queueButtonDisabled) {
      return;
    }
    this.dispatchEvent(customEvent('queue-item'));
  }

  private onHandleKeyDown(e: KeyboardEvent) {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (this.controlsDisabled) {
      return;
    }
    if (e.key === 'ArrowUp' && this.canMoveUp) {
      this.dispatchEvent(customEvent('move-up'));
    } else if (e.key === 'ArrowDown' && this.canMoveDown) {
      this.dispatchEvent(customEvent('move-down'));
    }
  }

  private onHandlePointerDown(e: PointerEvent) {
    // One pointer-based drag for mouse, touch and pen alike. Native
    // HTML5 drag and drop never initiated from the handle inside Home
    // Assistant (no dragstart, the press just selected text), so the
    // desktop drag uses the same path as the phone's.
    if (this.controlsDisabled) {
      return;
    }
    e.preventDefault();
    const handle = e.currentTarget as HTMLElement;
    if (typeof handle.setPointerCapture === 'function') {
      try {
        handle.setPointerCapture(e.pointerId);
      } catch {
        // Pointer capture is best effort; the list still tracks moves.
      }
    }
    this.dispatchEvent(customEvent('pointer-drag-start', { pointerId: e.pointerId, clientY: e.clientY }));
  }

  private onDeleteClick(e: Event) {
    e.stopPropagation();
    if (this.controlsDisabled) {
      return;
    }
    this.dispatchEvent(customEvent('delete-item'));
  }

  private onFavoriteClick(e: Event) {
    e.stopPropagation();
    if (!this.controlsDisabled && !this.favoriteLoading) {
      this.dispatchEvent(customEvent('favorite-toggle', { isFavorite: this.isFavorite }));
    }
  }

  private onLibraryClick(e: Event) {
    e.stopPropagation();
    if (!this.controlsDisabled && !this.libraryLoading) {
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
    // Never scroll while a drag-and-drop move runs: the current item's
    // index shifts when the moved item is reordered around it, and the
    // row that becomes selected would otherwise yank the list.
    if (this.suppressScrollToSelected) {
      return;
    }
    const selectedChanged = changedProperties.has('selected') && this.selected;
    const highlightChanged = changedProperties.has('searchHighlight') && this.searchHighlight;
    if ((selectedChanged || highlightChanged) && typeof this.scrollIntoView === 'function') {
      // The current song goes to the top of the screen, not the middle.
      this.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
          min-width: 0;
          box-sizing: border-box;
          /* Bound the row height here as well: in Safari/iOS the list
             button's own sizing can still win over the variables below,
             making rows roughly twice as tall (issue #896). */
          height: var(--row-height, 1.8rem);
          overflow: hidden;
          margin-inline: 0.3rem;
          padding-inline: 0.1rem;
          border-radius: 0.3rem;
          color: var(--secondary-text-color);
        }

        ha-list-item-button {
          flex: 1;
          min-width: 0;
          /* Set the row sizing variables on the button itself, not on the
             parent frame: a value inherited from an ancestor loses to the
             component's own defaults (48px min-height, 12px padding) in
             some browsers/themes, which made rows roughly twice as tall
             as intended (issue #896). */
          --ha-row-item-min-height: var(--row-height, 1.8rem);
          --ha-row-item-padding-inline: 0;
          --ha-row-item-padding-block: 0;
          --ha-row-item-gap: 0;
          --ha-list-item-focus-radius: 0.3rem;
          color: inherit;
        }

        ha-list-item-button::part(base) {
          height: var(--ha-row-item-min-height);
          min-height: var(--ha-row-item-min-height);
          padding-block: 0;
        }

        /* Hover spans the whole row frame, like the current-row
           highlight. The list button's own hover ripple only covers
           the button, so it stopped before the row controls; turn
           that layer off and let the frame carry the hover. */
        .row-frame:hover {
          background: color-mix(in srgb, var(--primary-color) 8%, transparent);
        }

        ha-list-item-button {
          --ha-ripple-hover-opacity: 0;
          --md-ripple-hover-opacity: 0;
        }

        .current {
          background: color-mix(in srgb, var(--primary-color) 12%, transparent);
        }

        .row-frame.current:hover {
          background: color-mix(in srgb, var(--primary-color) 16%, transparent);
        }

        .dragging {
          opacity: 0.5;
        }

        /* Already-played queue items are greyed out compared to the
           current and upcoming ones. */
        .played {
          opacity: 0.55;
        }

        .drop-before {
          box-shadow: inset 0 2px 0 var(--primary-color, #03a9f4);
        }

        .drop-after {
          box-shadow: inset 0 -2px 0 var(--primary-color, #03a9f4);
        }

        .visually-hidden {
          position: absolute;
          width: 1px;
          height: 1px;
          overflow: hidden;
          clip-path: inset(50%);
          white-space: nowrap;
        }

        .provider-label {
          flex-shrink: 0;
          margin-inline: 0.5rem 0.25rem;
          font-size: 0.8em;
          white-space: nowrap;
          opacity: 0.75;
        }

        .drag-handle {
          width: 32px;
          flex-shrink: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: grab;
          color: var(--secondary-text-color);
          touch-action: none;
          user-select: none;
          -webkit-user-select: none;
        }

        /* Played and current rows have no drag handle; reserve its
           width so their thumbnail lines up with upcoming rows and
           the current-row highlight spans the same inset. */
        .drag-handle-placeholder {
          width: 32px;
          flex-shrink: 0;
        }

        .drag-handle ha-svg-icon {
          width: 20px;
          height: 20px;
        }

        /* The handle stays in place while an operation runs (removing it
           shifted every row and made the list jump); it is only dimmed and
           inert until the operation finishes. */
        .drag-handle.disabled {
          opacity: 0.4;
          cursor: default;
        }

        .drag-handle:active {
          cursor: grabbing;
        }

        .drag-handle:focus-visible {
          outline: 2px solid var(--primary-color, #03a9f4);
          outline-offset: -2px;
          border-radius: 0.3rem;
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

        .thumbnail.large {
          width: 3rem;
          height: 3rem;
          flex-shrink: 0;
          border-radius: 50%;
          background-size: cover;
          background-position: center;
          margin-right: 0.75rem;
        }

        .thumbnail.large.placeholder {
          display: flex;
          align-items: center;
          justify-content: center;
          background: var(--secondary-background-color);
          color: var(--secondary-text-color);
        }

        .thumbnail.large.placeholder ha-svg-icon {
          width: 1.5rem;
          height: 1.5rem;
        }

        .two-line {
          display: flex;
          flex: 1;
          flex-direction: column;
          justify-content: center;
          min-width: 0;
        }

        .queue-title {
          font-size: calc(var(--sonos-font-size, 1rem) * 1.1);
          font-weight: bold;
          color: var(--queue-item-text-color, var(--primary-text-color));
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .queue-artist {
          font-size: calc(var(--sonos-font-size, 1rem) * 0.95);
          color: var(--queue-item-text-color, var(--secondary-text-color));
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .item-controls {
          display: flex;
          align-items: center;
          gap: 0.1rem;
          flex-shrink: 0;
        }

        .item-control {
          --icon-button-size: 2rem;
          --icon-size: 1.25rem;
          background: var(--secondary-background-color);
          border-radius: 50%;
        }

        .title {
          font-size: calc(var(--sonos-font-size, 1rem) * 1.1);
          align-self: center;
          flex: 1;
          min-width: 0;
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
