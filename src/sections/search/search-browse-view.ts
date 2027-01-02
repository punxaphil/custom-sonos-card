import { css, html, LitElement, PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import '../../upstream/resources/virtualizer';
import Store from '../../model/store';
import { MEDIA_ITEM_SELECTED } from '../../constants';
import { customEvent } from '../../utils/utils';
import { toMediaPlayerItem, getMediaTypeIcon, providerLabel, toggleMassItemProperty } from './search-utils';
import { scrollContainerToChild } from '../../utils/scroll-utils';
import '../../components/media-row';
import '../../components/icon-button';
import '../../components/play-menu';
import { mdiAccessPoint, mdiArrowLeft, mdiHeart, mdiHeartOutline, mdiPlay, mdiPlayBoxMultiple, mdiPlaylistPlus, mdiSkipNext, mdiSkipNextCircle } from '@mdi/js';
import { SearchResultItem } from './search.types';
import type { EnqueueMode, PlayMenuAction } from '../../types';
import type { MusicAssistantService } from '../../services/music-assistant-service';

interface VirtualizerElement extends HTMLElement {
  element(index: number): { scrollIntoView(options?: ScrollIntoViewOptions): void } | undefined;
  layoutComplete?: Promise<void>;
}

export class SearchBrowseView extends LitElement {
  @property({ attribute: false }) store!: Store;
  @property({ attribute: false }) item: SearchResultItem | null = null;
  @property({ attribute: false }) musicAssistantService!: MusicAssistantService;
  @property() massQueueConfigEntryId = '';
  @state() private browseResults: SearchResultItem[] = [];
  @state() private browseLoading = false;
  @state() private browseError: string | null = null;
  @state() private browseTruncated = false;
  @state() private favoriteLoadingIndices = new Set<number>();
  @state() private headerFavorite: boolean | null = null;
  @state() private headerFavoriteLoading = false;
  @state() private playMenuItem: SearchResultItem | null = null;
  private browseRequestId = 0;

  protected willUpdate(changedProperties: PropertyValues): void {
    if (changedProperties.has('item')) {
      this.playMenuItem = null;
    }
    if (changedProperties.has('item') && this.item) {
      this.headerFavorite = null;
      this.loadCollection();
    } else if (changedProperties.has('item')) {
      this.browseRequestId++;
    }
  }

  render() {
    if (!this.item) {
      return html``;
    }
    const typeIcon = getMediaTypeIcon(this.item.mediaType);

    return html`
      <div class="header browse-header">
        <sonos-icon-button .path=${mdiArrowLeft} @click=${this.goBack} title="Back to results"></sonos-icon-button>
        <ha-dropdown @wa-select=${this.handlePlayMenuAction}>
          <sonos-icon-button slot="trigger" .path=${mdiPlay} title="Play options"></sonos-icon-button>
          <ha-dropdown-item value="0">
            <ha-svg-icon slot="icon" .path=${mdiPlayBoxMultiple}></ha-svg-icon>
            Play Now (clear queue)
          </ha-dropdown-item>
          <ha-dropdown-item value="1" ?hidden=${this.item.mediaType === 'podcast'}>
            <ha-svg-icon slot="icon" .path=${mdiAccessPoint}></ha-svg-icon>
            Start Radio
          </ha-dropdown-item>
          <ha-dropdown-item value="2">
            <ha-svg-icon slot="icon" .path=${mdiPlay}></ha-svg-icon>
            Play Now
          </ha-dropdown-item>
          <ha-dropdown-item value="3">
            <ha-svg-icon slot="icon" .path=${mdiSkipNext}></ha-svg-icon>
            Play Next
          </ha-dropdown-item>
          <ha-dropdown-item value="4">
            <ha-svg-icon slot="icon" .path=${mdiPlaylistPlus}></ha-svg-icon>
            Add to Queue
          </ha-dropdown-item>
          <ha-dropdown-item value="5">
            <ha-svg-icon slot="icon" .path=${mdiSkipNextCircle}></ha-svg-icon>
            Play Next (clear queue)
          </ha-dropdown-item>
        </ha-dropdown>
        <span class="browse-title" title=${this.item.title}>${this.item.title}</span>
        <sonos-icon-button
          class="header-favorite ${this.isHeaderFavorite ? 'is-favorite' : ''}"
          .path=${this.isHeaderFavorite ? mdiHeart : mdiHeartOutline}
          ?disabled=${this.headerFavoriteLoading || !this.massQueueConfigEntryId}
          title=${this.isHeaderFavorite ? 'Remove from favorites' : 'Add to favorites'}
          @click=${this.toggleHeaderFavorite}
        ></sonos-icon-button>
        <sonos-icon-button .path=${typeIcon} disabled class="type-indicator"></sonos-icon-button>
      </div>
      <div class="loading skeleton" ?hidden=${!this.browseLoading || this.browseResults.length > 0} aria-hidden="true">
        ${Array.from(
          { length: 8 },
          () =>
            html`<div class="skeleton-row">
              <div class="skeleton-thumb"></div>
              <div class="skeleton-line"></div>
            </div>`,
        )}
      </div>
      <div class="no-results" ?hidden=${!this.browseError}>${this.browseError}</div>
      <div class="no-results" ?hidden=${this.browseLoading || !!this.browseError || this.browseResults.length > 0}>No items found</div>
      <ha-list-base class="list" ?hidden=${this.browseResults.length === 0} @keydown=${this.handleListKeydown}>
        ${
          this.browseResults.length > 100
            ? html`<sonos-lit-virtualizer scroller .items=${this.browseResults} .renderItem=${this.renderBrowseItem}></sonos-lit-virtualizer>`
            : repeat(this.browseResults, (browseItem) => browseItem.uri, this.renderBrowseItem)
        }
      </ha-list-base>
      <div class="truncated" ?hidden=${!this.browseTruncated}>Showing the first ${this.browseResults.length} tracks</div>
      <div
        class="play-menu-overlay"
        ?hidden=${!this.playMenuItem}
        @click=${this.closePlayMenu}
        @wheel=${(e: Event) => e.preventDefault()}
        @touchmove=${(e: Event) => e.preventDefault()}
      >
        <sonos-play-menu
          .hasSelection=${true}
          .inline=${true}
          @play-menu-action=${this.handleItemPlayAction}
          @play-menu-close=${this.closePlayMenu}
        ></sonos-play-menu>
      </div>
    `;
  }

  private renderBrowseItem = (browseItem: SearchResultItem, index: number) => {
    const mediaPlayerItem = toMediaPlayerItem(browseItem);
    const twoLine = this.store.config.search?.twoLineItems ?? false;
    return html`
      <sonos-media-row
        tabindex="-1"
        data-index=${index}
        @click=${() => this.onBrowseItemClick(index)}
        .item=${twoLine ? { ...mediaPlayerItem, title: browseItem.title } : mediaPlayerItem}
        .twoLine=${twoLine}
        .subtitle=${browseItem.subtitle ?? ''}
        .providerLabel=${this.store.config.search?.showProvider ? providerLabel(browseItem.displayProvider ?? browseItem.provider) : undefined}
        .isFavorite=${browseItem.mediaType === 'podcast_episode' ? null : (browseItem.favorite ?? false)}
        .favoriteLoading=${this.favoriteLoadingIndices.has(index)}
        @favorite-toggle=${() => this.toggleBrowseItemFavorite(index)}
        .store=${this.store}
      ></sonos-media-row>
    `;
  };

  // ha-list-base Home/End only sees mounted rows; in the virtualized list
  // that stops at the overscan window. Navigate by logical index instead.
  // Handling it here for the plain list too keeps the jump inside the
  // browse container: ha-list-base focuses the row, and a focus without
  // preventScroll scrolls every scrollable ancestor, dashboard included.
  // Capture phase plus stopImmediatePropagation, because ha-list-base
  // binds its own Home/End keydown listener on the same host element:
  // a plain stopPropagation would leave that listener running.
  private handleListKeydown = {
    capture: true,
    handleEvent: (e: KeyboardEvent) => {
      if ((e.key !== 'Home' && e.key !== 'End') || this.browseResults.length === 0) {
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      const index = e.key === 'Home' ? 0 : this.browseResults.length - 1;
      void this.scrollToBrowseIndex(index);
    },
  };

  // Scrolls only the browse container, never the dashboard around the
  // card (same pattern as the queue list, maxi-media-player #211): a
  // rendered row moves its container directly, because the
  // virtualizer's element() proxy delegates to the row's native
  // scrollIntoView() for rendered rows, which scrolls every ancestor.
  // The proxy is only used when the target row is outside the
  // rendered range, where it scrolls the virtualizer container alone.
  private async scrollToBrowseIndex(index: number): Promise<void> {
    const findRow = () => this.shadowRoot?.querySelector<HTMLElement>(`sonos-media-row[data-index="${index}"]`) ?? null;
    const virtualizer = this.shadowRoot?.querySelector<VirtualizerElement>('sonos-lit-virtualizer');
    let row = findRow();
    if (virtualizer) {
      if (row) {
        scrollContainerToChild(virtualizer, row, 'nearest', 'auto');
      } else {
        virtualizer.element(index)?.scrollIntoView({ block: 'nearest' });
        await virtualizer.layoutComplete;
        await new Promise((resolve) => requestAnimationFrame(resolve));
        row = findRow();
      }
    } else if (row) {
      const list = this.shadowRoot?.querySelector<HTMLElement>('.list');
      // The ha-list-base host is not the scroller: its shadow-root
      // base part is full height with overflow-x hidden, which makes
      // vertical overflow compute to auto, so the base element owns
      // scrolling. Fall back to the host if there is no shadow root.
      const scroller = list?.shadowRoot?.querySelector<HTMLElement>('.base') ?? list;
      if (scroller) {
        scrollContainerToChild(scroller, row, 'nearest', 'auto');
      }
    }
    // Focus the inner list item, not the media-row wrapper: the
    // wrapper does not delegate focus, and ha-list-base activation
    // (Enter/Space) and active-row tracking key off the inner item.
    // preventScroll: focusing must not scroll the dashboard either;
    // the container scroll above already put the row in view.
    const focusTarget = row?.shadowRoot?.querySelector<HTMLElement>('ha-list-item-button') ?? row;
    focusTarget?.focus({ preventScroll: true });
  }

  private get isHeaderFavorite(): boolean {
    return this.headerFavorite ?? this.item?.favorite ?? false;
  }

  private toggleHeaderFavorite = async () => {
    if (!this.item || this.headerFavoriteLoading || !this.massQueueConfigEntryId) {
      return;
    }
    const item = { ...this.item, favorite: this.isHeaderFavorite };
    this.headerFavoriteLoading = true;
    try {
      if (await toggleMassItemProperty(this.musicAssistantService, this.massQueueConfigEntryId, item, 'favorite')) {
        const favorite = !item.favorite;
        // The user may have opened another collection meanwhile; only
        // the still-current header gets the local override.
        if (this.item?.uri === item.uri) {
          this.headerFavorite = favorite;
        }
        this.dispatchEvent(customEvent('favorite-updated', { uri: item.uri, favorite }));
      }
    } finally {
      this.headerFavoriteLoading = false;
    }
  };

  private async toggleBrowseItemFavorite(index: number) {
    const browseItem = this.browseResults[index];
    if (!browseItem || this.favoriteLoadingIndices.has(index) || !this.massQueueConfigEntryId) {
      return;
    }
    this.favoriteLoadingIndices = new Set(this.favoriteLoadingIndices).add(index);
    try {
      if (await toggleMassItemProperty(this.musicAssistantService, this.massQueueConfigEntryId, browseItem, 'favorite')) {
        // Apply by uri to the current rows: the user may have opened
        // another collection while the request was in flight, and the
        // saved index would then point at an unrelated row.
        const favorite = !(browseItem.favorite ?? false);
        this.browseResults = this.browseResults.map((row) => (row.uri === browseItem.uri ? { ...row, favorite } : row));
      }
    } finally {
      const next = new Set(this.favoriteLoadingIndices);
      next.delete(index);
      this.favoriteLoadingIndices = next;
    }
  }

  private async loadCollection() {
    const requestId = ++this.browseRequestId;
    const item = this.item!;
    const cached = this.musicAssistantService.getCachedCollectionItems?.(item.uri, item.mediaType, this.massQueueConfigEntryId);
    this.browseLoading = !cached;
    this.browseResults = cached?.items ?? [];
    this.browseTruncated = cached?.truncated ?? false;
    this.browseError = null;
    try {
      const results = await (cached
        ? this.musicAssistantService.getCollectionItems(item.uri, item.mediaType, this.massQueueConfigEntryId, true)
        : this.musicAssistantService.getCollectionItems(item.uri, item.mediaType, this.massQueueConfigEntryId));
      if (requestId === this.browseRequestId) {
        this.browseResults = results.items;
        this.browseTruncated = results.truncated;
      }
    } catch (e) {
      console.error('Failed to browse collection:', e);
      if (requestId === this.browseRequestId && this.browseResults.length === 0) {
        this.browseError = e instanceof Error ? e.message : 'Failed to browse collection';
      }
    } finally {
      if (requestId === this.browseRequestId) {
        this.browseLoading = false;
      }
    }
  }

  private goBack() {
    this.browseRequestId++;
    this.browseResults = [];
    this.browseLoading = false;
    this.browseError = null;
    this.dispatchEvent(customEvent('go-back'));
  }

  private async onBrowseItemClick(index: number) {
    const browseItem = this.browseResults[index];
    if (!browseItem) {
      return;
    }
    // Tracks offer the same play menu as search results; episodes play directly.
    if (browseItem.mediaType === 'track') {
      this.playMenuItem = browseItem;
      return;
    }
    await this.store.mediaControlService.playMedia(this.store.activePlayer, toMediaPlayerItem(browseItem), 'play');
    this.dispatchEvent(customEvent(MEDIA_ITEM_SELECTED));
  }

  private closePlayMenu = () => {
    this.playMenuItem = null;
  };

  private async handleItemPlayAction(e: CustomEvent<PlayMenuAction>) {
    const item = this.playMenuItem;
    if (!item) {
      return;
    }
    this.playMenuItem = null;
    await this.musicAssistantService.playMedia(this.store.activePlayer, item.uri, e.detail.enqueue as EnqueueMode, e.detail.radioMode);
    this.dispatchEvent(customEvent(MEDIA_ITEM_SELECTED));
  }

  private handlePlayMenuAction(e: CustomEvent<{ item: { value: string } }>) {
    const actions: { enqueue: EnqueueMode; radioMode?: boolean }[] = [
      { enqueue: 'replace' },
      { enqueue: 'play', radioMode: true },
      { enqueue: 'play' },
      { enqueue: 'next' },
      { enqueue: 'add' },
      { enqueue: 'replace_next' },
    ];
    const action = actions[parseInt(e.detail.item.value)];
    if (action && this.item) {
      this.musicAssistantService.playMedia(this.store.activePlayer, this.item.uri, action.enqueue, action.radioMode);
      this.dispatchEvent(customEvent(MEDIA_ITEM_SELECTED));
    }
  }

  static get styles() {
    return [
      css`
        :host {
          display: flex;
          flex-direction: column;
          flex: 1;
          min-height: 0;
          overflow: hidden;
          position: relative;
        }
        [hidden] {
          display: none !important;
        }
        .play-menu-overlay {
          position: absolute;
          inset: 0;
          z-index: 10;
          display: flex;
          align-items: center;
          justify-content: center;
          background: rgba(0, 0, 0, 0.3);
        }
        .browse-header {
          display: flex;
          align-items: center;
          gap: 0;
          padding: 0 0.25rem;
        }
        .browse-title {
          flex: 1;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          font-size: 1rem;
          font-weight: 500;
        }
        .header-favorite {
          --icon-button-size: 2.5rem;
          --icon-size: 1.5rem;
          flex-shrink: 0;
        }
        .header-favorite.is-favorite {
          color: var(--primary-color, #03a9f4);
        }
        .type-indicator {
          opacity: 0.4;
          pointer-events: none;
        }
        .skeleton {
          flex: 1;
          min-height: 0;
          overflow: hidden;
          padding: 0.25rem;
        }
        .skeleton-row {
          display: flex;
          align-items: center;
          gap: 0.75rem;
          height: 3.5rem;
        }
        .skeleton-thumb {
          width: 2.5rem;
          height: 2.5rem;
          border-radius: 0.25rem;
          background: var(--secondary-background-color);
          flex: none;
        }
        .skeleton-line {
          height: 0.9rem;
          width: 55%;
          border-radius: 0.25rem;
          background: var(--secondary-background-color);
        }
        .truncated {
          text-align: center;
          padding: 0.5rem;
          color: var(--secondary-text-color);
          font-size: 0.85rem;
        }
        sonos-lit-virtualizer {
          display: block;
          width: 100%;
          height: 100%;
          overflow-y: auto;
          overflow-x: hidden;
        }
        /* Virtualized rows are positioned absolutely without a
           width; keep them full width so titles truncate instead
           of pushing content out of the card. */
        sonos-media-row {
          width: 100%;
          box-sizing: border-box;
        }
        .no-results {
          text-align: center;
          padding: 2rem;
          color: var(--secondary-text-color);
        }
        .list {
          overflow-y: auto;
          overflow-x: hidden;
          flex: 1;
          min-height: 0;
        }
        /* ha-list-base wraps the slot in an auto-height base part; give it a
           definite height so the virtualizer fills the browse pane. */
        .list::part(base) {
          height: 100%;
        }
      `,
    ];
  }
}

customElements.define('sonos-search-browse-view', SearchBrowseView);
