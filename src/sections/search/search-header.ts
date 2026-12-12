import { css, html, LitElement, nothing } from 'lit';
import { property, state } from 'lit/decorators.js';
import {
  mdiAccount,
  mdiAlbum,
  mdiBookshelf,
  mdiCheckboxMultipleMarkedOutline,
  mdiDotsVertical,
  mdiMusic,
  mdiPlaylistMusic,
  mdiPodcast,
  mdiRadio,
  mdiViewGrid,
  mdiViewList,
} from '@mdi/js';
import { customEvent, getSpeakerList } from '../../utils/utils';
import Store from '../../model/store';
import '../../components/selection-actions';
import '../../components/icon-button';
import './search-filter-menu';
import { HeaderIcon, LibraryFilter, SearchFilterAction, SearchHeaderAction, SearchMediaType, SearchViewMode } from './search.types';
import { OperationProgress } from '../../types';
import { getAllowedMediaTypes } from './search-utils';

const ALL_HEADER_ICONS: HeaderIcon[] = [
  { type: 'track', icon: mdiMusic, title: 'Tracks' },
  { type: 'artist', icon: mdiAccount, title: 'Artists' },
  { type: 'playlist', icon: mdiPlaylistMusic, title: 'Playlists' },
  { type: 'album', icon: mdiAlbum, title: 'Albums' },
  { type: 'radio', icon: mdiRadio, title: 'Radio' },
  { type: 'podcast', icon: mdiPodcast, title: 'Podcasts' },
  { type: 'library-filter', icon: mdiBookshelf, title: 'Library filter' },
];

const ICON_BUTTON_WIDTH = 48;

const LIBRARY_LABELS: Record<LibraryFilter, string> = {
  all: 'All sources',
  library: 'Library only',
  'non-library': 'Non-library only',
};

export class SearchHeader extends LitElement {
  @property() title = 'Search';
  @property({ attribute: false }) mediaTypes!: Set<SearchMediaType>;
  @property({ attribute: false }) showOnlyMediaTypes?: SearchMediaType[];
  @property({ type: Boolean }) selectMode = false;
  @property({ type: Boolean }) hasSelection = false;
  @property({ type: Boolean }) showRadio = true;
  @property({ attribute: false }) operationProgress: OperationProgress | null = null;
  @property() libraryFilter: LibraryFilter = 'all';
  @property() viewMode: SearchViewMode = 'list';
  @property({ attribute: false }) store!: Store;
  @state() private filterMenuOpen = false;
  @state() private visibleCount = ALL_HEADER_ICONS.length;

  private get headerIcons(): HeaderIcon[] {
    // getAllowedMediaTypes falls back to all types for an empty or
    // all-invalid whitelist, matching what a search would do.
    const allowed = getAllowedMediaTypes({ showOnlyMediaTypes: this.showOnlyMediaTypes });
    // The library filter is not a media type and always stays.
    return ALL_HEADER_ICONS.filter((icon) => icon.type === 'library-filter' || allowed.includes(icon.type));
  }

  private resizeObserver?: ResizeObserver;

  updated(changed: Map<string, unknown>) {
    if (changed.has('showOnlyMediaTypes')) {
      this.calculateVisibleCount();
    }
  }

  firstUpdated() {
    this.resizeObserver = new ResizeObserver(() => this.calculateVisibleCount());
    this.resizeObserver.observe(this);
    requestAnimationFrame(() => this.calculateVisibleCount());
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.resizeObserver?.disconnect();
  }

  private calculateVisibleCount() {
    const hostWidth = this.clientWidth;
    if (!hostWidth) {
      return;
    }

    const headerPadding = 16; // 0.5rem * 2
    const titleMinWidth = 60;
    const fixedButtonsWidth = ICON_BUTTON_WIDTH * 2; // view-mode toggle + select-mode toggle
    const total = this.headerIcons.length;

    // Try fitting all icons without dots button
    const availableWithoutDots = hostWidth - headerPadding - titleMinWidth - fixedButtonsWidth;
    if (availableWithoutDots >= total * ICON_BUTTON_WIDTH) {
      if (this.visibleCount !== total) {
        this.visibleCount = total;
      }
      return;
    }

    // Need dots button — account for separator + dots
    const dotsAndSep = ICON_BUTTON_WIDTH + 9;
    const available = hostWidth - headerPadding - titleMinWidth - fixedButtonsWidth - dotsAndSep;
    const count = Math.max(0, Math.min(total, Math.floor(available / ICON_BUTTON_WIDTH)));
    if (this.visibleCount !== count) {
      this.visibleCount = count;
    }
  }

  private get visibleIcons(): HeaderIcon[] {
    return this.headerIcons.slice(0, this.visibleCount);
  }

  private get overflowIcons(): HeaderIcon[] {
    return this.headerIcons.slice(this.visibleCount);
  }

  private isIconActive(icon: HeaderIcon): boolean {
    if (icon.type === 'library-filter') {
      return this.libraryFilter !== 'all';
    }
    return this.mediaTypes.has(icon.type);
  }

  private onIconClick(icon: HeaderIcon) {
    if (icon.type === 'library-filter') {
      this.dispatch({ type: 'toggle-library-filter' });
    } else {
      this.dispatch({ type: 'toggle-media-type', mediaType: icon.type });
    }
  }

  private getIconTitle(icon: HeaderIcon): string {
    if (icon.type === 'library-filter') {
      return LIBRARY_LABELS[this.libraryFilter];
    }
    return `Search ${icon.title}`;
  }

  render() {
    const hasOverflow = this.overflowIcons.length > 0;
    const playerName = getSpeakerList(this.store.activePlayer, this.store.predefinedGroups);
    const hideActivePlayerName = this.store.config.search?.hideActivePlayerName ?? false;

    return html`
      <div class="header">
        <div class="title-container">
          <div class="title-text">
            <span class="title">${this.title}</span>
            <span class="player-name" ?hidden=${hideActivePlayerName}>${playerName}</span>
          </div>
        </div>
        <div class="header-icons">
          <div class="media-type-icons" ?hidden=${this.selectMode}>
            ${this.visibleIcons.map(
              (icon) => html`
                <sonos-icon-button
                  .path=${icon.icon}
                  @click=${() => this.onIconClick(icon)}
                  ?selected=${this.isIconActive(icon)}
                  title=${this.getIconTitle(icon)}
                ></sonos-icon-button>
              `,
            )}
            ${
              hasOverflow
                ? html`
                    <div class="separator" ?hidden=${this.visibleCount === 0}></div>
                    <div class="filter-menu-anchor">
                      <sonos-icon-button
                        .path=${mdiDotsVertical}
                        @click=${() => (this.filterMenuOpen = !this.filterMenuOpen)}
                        title="More filters"
                        ?selected=${this.overflowIcons.some((i) => this.isIconActive(i))}
                      ></sonos-icon-button>
                      <sonos-search-filter-menu
                        ?hidden=${!this.filterMenuOpen}
                        .overflowIcons=${this.overflowIcons}
                        .mediaTypes=${this.mediaTypes}
                        .libraryFilter=${this.libraryFilter}
                        @filter-action=${this.handleFilterAction}
                      ></sonos-search-filter-menu>
                    </div>
                  `
                : nothing
            }
          </div>
          <sonos-selection-actions
            ?hidden=${!this.selectMode}
            .hasSelection=${this.hasSelection}
            .showRadio=${this.showRadio}
            .disabled=${this.operationProgress !== null}
            .showInvert=${this.hasSelection}
            @invert-selection=${() => this.dispatch({ type: 'invert-selection' })}
            @play-selected=${(e: CustomEvent) => this.dispatch({ type: 'selection-action', action: e.detail })}
            @queue-selected=${(e: CustomEvent) => this.dispatch({ type: 'selection-action', action: e.detail })}
            @queue-selected-at-end=${(e: CustomEvent) => this.dispatch({ type: 'selection-action', action: e.detail })}
          ></sonos-selection-actions>
          <sonos-icon-button
            .path=${this.viewMode === 'list' ? mdiViewGrid : mdiViewList}
            @click=${() => this.dispatch({ type: 'toggle-view-mode' })}
            title=${this.viewMode === 'list' ? 'Grid view' : 'List view'}
          ></sonos-icon-button>
          <sonos-icon-button
            .path=${mdiCheckboxMultipleMarkedOutline}
            @click=${() => this.dispatch({ type: 'toggle-select-mode' })}
            ?selected=${this.selectMode}
            title="Select mode"
            ?disabled=${this.operationProgress !== null}
          ></sonos-icon-button>
        </div>
      </div>
    `;
  }

  private handleFilterAction(e: CustomEvent<SearchFilterAction>) {
    const action = e.detail;
    if (action.type === 'close') {
      this.filterMenuOpen = false;
      return;
    }
    this.dispatch(action);
  }

  private dispatch(action: SearchHeaderAction) {
    if (this.operationProgress !== null && (action.type === 'invert-selection' || action.type === 'selection-action' || action.type === 'toggle-select-mode')) {
      return;
    }
    this.dispatchEvent(customEvent('header-action', action));
  }

  static get styles() {
    return css`
      :host {
        display: block;
        flex-shrink: 0;
      }
      [hidden] {
        display: none !important;
      }
      .header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 0.5rem;
      }
      .title-container {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        min-width: 0;
        padding: 0.5rem;
      }
      .title-text {
        display: flex;
        flex-direction: column;
        gap: 0.25rem;
        min-width: 0;
      }
      .title {
        font-size: calc(var(--sonos-font-size, 1rem) * 1.2);
        font-weight: bold;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .player-name {
        font-size: calc(var(--sonos-font-size, 1rem) * 0.85);
        color: var(--secondary-text-color);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .header-icons {
        display: flex;
        align-items: center;
      }
      .media-type-icons {
        display: flex;
        gap: 0;
        align-items: center;
      }
      .media-type-icons sonos-icon-button[selected] {
        color: var(--primary-color);
      }
      .separator {
        width: 1px;
        height: 24px;
        background: var(--divider-color, rgba(255, 255, 255, 0.12));
        margin: 0 4px;
      }
      .filter-menu-anchor {
        position: relative;
        display: inline-flex;
      }
      .filter-menu-anchor sonos-icon-button[selected] {
        color: var(--primary-color);
      }
    `;
  }
}

customElements.define('sonos-search-header', SearchHeader);
