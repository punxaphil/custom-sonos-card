import { html, LitElement } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { mdiFolderStar, mdiFolderStarOutline, mdiPlayBoxMultiple } from '@mdi/js';
import Store from '../../model/store';
import './favorites/favorites';
import './browser';
import '../../components/icon-button';
import { MediaBrowserBrowser } from './browser';
import { MEDIA_ITEM_SELECTED } from '../../constants';
import { customEvent, getSpeakerList } from '../../utils/utils';
import { mediaBrowserStyles } from './styles';
import { renderLayoutMenu } from './layout-menu';
import { renderShortcutButton } from './utils';
import { LayoutType, ViewType } from './media-browser.types';
import { validStartPage } from '../../utils/media-browse-utils';

const START_PATH_KEY = 'sonos-card-media-browser-start';
const LAYOUT_KEY = 'sonos-card-media-browser-layout';
const FAVORITES_VIEW = 'favorites';

// Remembered view per card (keyed by its config object), so cards with
// different start pages do not affect each other.
const rememberedViews = new WeakMap<object, ViewType>();

export class MediaBrowser extends LitElement {
  @property({ attribute: false }) store!: Store;
  @state() private isCurrentPathStart = false;
  @state() private layout: LayoutType = 'auto';
  @state() private view: ViewType = 'favorites';
  @state() private pendingFavorite: unknown = undefined;
  @query('sonos-media-browser-browser') private browserComponent?: MediaBrowserBrowser;

  connectedCallback() {
    super.connectedCallback();
    this.initializeView();
    this.loadLayout();
  }

  private loadLayout() {
    const savedLayout = localStorage.getItem(LAYOUT_KEY) as LayoutType | null;
    if (savedLayout && ['auto', 'grid', 'list'].includes(savedLayout)) {
      this.layout = savedLayout;
    }
  }

  private setLayout(layout: LayoutType) {
    this.layout = layout;
    localStorage.setItem(LAYOUT_KEY, layout);
  }

  private handleMenuAction = (ev: CustomEvent<{ item: { value: string } }>) => {
    this.setLayout(ev.detail.item.value as LayoutType);
  };

  private initializeView() {
    const onlyFavorites = this.store.config.mediaBrowser?.onlyFavorites ?? false;
    if (onlyFavorites) {
      this.view = 'favorites';
      this.updateIsCurrentPathStart();
      return;
    }
    const rememberedView = rememberedViews.get(this.store.config);
    if (rememberedView) {
      this.view = rememberedView;
      this.updateIsCurrentPathStart();
      return;
    }
    // A start page set in config wins over the one saved in localStorage.
    if (validStartPage(this.store.config.mediaBrowser?.startPage)) {
      this.view = 'browser';
      this.updateIsCurrentPathStart();
      return;
    }
    const startPath = localStorage.getItem(START_PATH_KEY);
    if (startPath && startPath !== FAVORITES_VIEW) {
      this.view = 'browser';
    } else {
      this.view = 'favorites';
    }
    this.updateIsCurrentPathStart();
  }

  private updateIsCurrentPathStart() {
    const startPath = localStorage.getItem(START_PATH_KEY);
    if (this.view === 'favorites') {
      this.isCurrentPathStart = startPath === FAVORITES_VIEW || startPath === null;
    } else {
      this.isCurrentPathStart = false; // Browser component manages its own start path state
    }
  }

  private toggleStartPath = () => {
    if (this.isCurrentPathStart) {
      localStorage.removeItem(START_PATH_KEY);
    } else {
      localStorage.setItem(START_PATH_KEY, FAVORITES_VIEW);
    }
    this.isCurrentPathStart = !this.isCurrentPathStart;
  };

  private goToFavorites = () => {
    this.view = 'favorites';
    rememberedViews.set(this.store.config, 'favorites');
    this.updateIsCurrentPathStart();
  };

  private goToBrowser = () => {
    this.view = 'browser';
    rememberedViews.set(this.store.config, 'browser');
    this.updateIsCurrentPathStart();
  };

  private onShortcutClick = () => {
    const shortcut = this.store.config.mediaBrowser?.shortcut;
    if (!shortcut) {
      return;
    }
    this.view = 'browser';
    rememberedViews.set(this.store.config, 'browser');
    void this.updateComplete.then(() => this.browserComponent?.navigateToShortcut(shortcut));
  };

  private onFavoriteBrowse = (event: CustomEvent) => {
    this.pendingFavorite = event.detail;
    this.view = 'browser';
    rememberedViews.set(this.store.config, 'browser');
    // The browser component navigates to initialFavorite when it mounts.
    // Navigating again here after updateComplete made it fetch the same
    // item twice (#923). Clear once mounted, so opening the browser from
    // the header later does not force navigation back into this favorite.
    void this.updateComplete.then(() => {
      this.pendingFavorite = undefined;
    });
  };

  private onMediaItemSelected = (event: CustomEvent) => {
    this.dispatchEvent(customEvent(MEDIA_ITEM_SELECTED, event.detail));
  };

  private onBrowserLayoutChange = (event: CustomEvent) => {
    this.setLayout(event.detail as LayoutType);
  };

  render() {
    return this.view === 'favorites' ? this.renderFavorites() : this.renderBrowser();
  }

  private renderFavorites() {
    const config = this.store.config.mediaBrowser ?? {};
    const title = config.favorites?.title ?? 'Favorites';
    const playerName = getSpeakerList(this.store.activePlayer, this.store.predefinedGroups);
    const onlyFavorites = config.onlyFavorites ?? false;
    const hideActivePlayerName = config.hideActivePlayerName ?? false;

    return html`
      ${
        config.hideHeader
          ? ''
          : html`<div class="header">
              <div class="title-section">
                <span class="title">${title}</span>
                <span class="player-name" ?hidden=${hideActivePlayerName}>${playerName}</span>
              </div>
              ${onlyFavorites ? '' : renderShortcutButton(config.shortcut, this.onShortcutClick)}
              ${
                onlyFavorites
                  ? ''
                  : html`<sonos-icon-button .path=${mdiPlayBoxMultiple} @click=${this.goToBrowser} title="Browse Media"></sonos-icon-button> ${
                        // With a start page in config there is nothing to set/unset here.
                        validStartPage(config.startPage)
                          ? ''
                          : html`<sonos-icon-button
                              class=${this.isCurrentPathStart ? 'startpath-active' : ''}
                              .path=${this.isCurrentPathStart ? mdiFolderStar : mdiFolderStarOutline}
                              @click=${this.toggleStartPath}
                              title=${this.isCurrentPathStart ? 'Unset start page' : 'Set as start page'}
                            ></sonos-icon-button>`
                      }`
              }
              ${renderLayoutMenu(this.layout, this.handleMenuAction)}
            </div>`
      }
      <sonos-favorites
        .store=${this.store}
        .layout=${this.layout}
        @item-selected=${this.onMediaItemSelected}
        @favorite-browse=${this.onFavoriteBrowse}
      ></sonos-favorites>
    `;
  }

  private renderBrowser() {
    return html`
      <sonos-media-browser-browser
        .store=${this.store}
        .layout=${this.layout}
        .initialFavorite=${this.pendingFavorite}
        @item-selected=${this.onMediaItemSelected}
        @go-to-favorites=${this.goToFavorites}
        @layout-change=${this.onBrowserLayoutChange}
      ></sonos-media-browser-browser>
    `;
  }

  static get styles() {
    return mediaBrowserStyles;
  }
}
