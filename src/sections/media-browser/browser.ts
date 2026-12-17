import { html, LitElement, nothing } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { mdiArrowLeft, mdiFolderStar, mdiFolderStarOutline, mdiPlay, mdiStar } from '@mdi/js';
import Store from '../../model/store';
import '../../upstream/ha-media-player-browse';
import '../../components/icon-button';
import { HaMediaPlayerBrowse } from '../../upstream/ha-media-player-browse';
import { MEDIA_ITEM_SELECTED } from '../../constants';
import { customEvent, getSpeakerList } from '../../utils/utils';
import { MediaBrowserShortcut, MediaPlayerItem } from '../../types';
import { keyed } from 'lit/directives/keyed.js';
import { mediaBrowserStyles } from './styles';
import { renderLayoutMenu } from './layout-menu';
import { playAll, renderShortcutButton } from './utils';
import { validStartPage } from '../../utils/media-browse-utils';

interface NavigateId {
  media_content_id?: string;
  media_content_type?: string;
  title?: string;
}

// Remembered navigation per card (keyed by its config object), so cards
// with different start pages do not open each other's folders.
const rememberedPaths = new WeakMap<object, { ids: NavigateId[]; title: string; fromFavorites: boolean }>();

const ROOT_NAV: NavigateId = { media_content_id: undefined, media_content_type: undefined };
const START_PATH_KEY = 'sonos-card-media-browser-start';

export class MediaBrowserBrowser extends LitElement {
  @property({ attribute: false }) store!: Store;
  @property({ type: String }) layout = 'auto';
  @property({ attribute: false }) initialFavorite?: MediaPlayerItem;
  @state() navigateIds: NavigateId[] = [];
  @state() currentTitle = '';
  @state() private isCurrentPathStart = false;
  @state() private playAllLoading = false;
  @state() private playAllWarning = '';
  @state() private mediaLoaded = false;
  @state() private fromFavorites = false;
  @query('sonos-ha-media-player-browse') private mediaBrowser?: HaMediaPlayerBrowse;

  connectedCallback() {
    super.connectedCallback();
    if (this.initialFavorite) {
      this.navigateToFavorite(this.initialFavorite);
    } else if (rememberedPaths.has(this.store.config)) {
      const remembered = rememberedPaths.get(this.store.config)!;
      this.navigateIds = remembered.ids;
      this.currentTitle = remembered.title;
      this.fromFavorites = remembered.fromFavorites;
    } else {
      this.restoreFromStartPath();
    }
    this.updateIsCurrentPathStart();
  }

  private restoreFromStartPath() {
    // A start page set in config wins over the one saved in localStorage.
    const startPage = validStartPage(this.store.config.mediaBrowser?.startPage);
    if (startPage) {
      this.navigateToShortcut(startPage);
      return;
    }
    const startPath = localStorage.getItem(START_PATH_KEY);
    if (!startPath) {
      this.navigateIds = [ROOT_NAV];
      return;
    }
    try {
      this.navigateIds = JSON.parse(startPath);
      this.currentTitle = this.navigateIds[this.navigateIds.length - 1]?.title || '';
    } catch {
      this.navigateIds = [ROOT_NAV];
    }
  }

  navigateToFavorite(item: MediaPlayerItem) {
    this.fromFavorites = true;
    // Root the favorite path like shortcuts, so back navigation can reach
    // the main browser root instead of getting stuck inside the favorite.
    this.navigateIds = [
      ROOT_NAV,
      {
        media_content_id: item.media_content_id,
        media_content_type: item.media_content_type,
        title: item.title,
      },
    ];
    this.currentTitle = item.title || '';
    this.saveCurrentState();
    this.updateIsCurrentPathStart();
  }

  navigateToShortcut(shortcut: MediaBrowserShortcut) {
    this.navigateIds = [
      ROOT_NAV,
      {
        media_content_id: shortcut.media_content_id,
        media_content_type: shortcut.media_content_type,
        title: shortcut.name,
      },
    ];
    this.currentTitle = shortcut.name || '';
    this.saveCurrentState();
    this.updateIsCurrentPathStart();
  }

  private saveCurrentState() {
    rememberedPaths.set(this.store.config, { ids: this.navigateIds, title: this.currentTitle, fromFavorites: this.fromFavorites });
  }

  private updateIsCurrentPathStart() {
    const startPath = localStorage.getItem(START_PATH_KEY);
    this.isCurrentPathStart = startPath === JSON.stringify(this.navigateIds);
  }

  private toggleStartPath = () => {
    if (this.isCurrentPathStart) {
      localStorage.removeItem(START_PATH_KEY);
    } else {
      localStorage.setItem(START_PATH_KEY, JSON.stringify(this.navigateIds));
    }
    this.isCurrentPathStart = !this.isCurrentPathStart;
  };

  private goToFavorites = () => {
    this.dispatchEvent(new CustomEvent('go-to-favorites'));
  };

  private goBack = () => {
    if (this.navigateIds.length <= 1) {
      if (this.fromFavorites) {
        this.fromFavorites = false;
        this.saveCurrentState();
        this.goToFavorites();
      }
      return;
    }
    this.navigateIds = this.navigateIds.slice(0, -1);
    this.currentTitle = this.navigateIds[this.navigateIds.length - 1]?.title || '';
    this.saveCurrentState();
    this.updateIsCurrentPathStart();
  };

  render() {
    const config = this.store.config.mediaBrowser ?? {};
    const shortcut = config.shortcut;
    const playerName = getSpeakerList(this.store.activePlayer, this.store.predefinedGroups);
    const hideActivePlayerName = config.hideActivePlayerName ?? false;
    return html`
      ${this.playAllLoading ? html`<div class="loading-overlay"><div class="loading-spinner"></div></div>` : nothing}
      ${this.playAllWarning ? html`<div class="play-all-warning">${this.playAllWarning}</div>` : nothing}
      ${
        config.hideHeader
          ? ''
          : html`<div class="header">
              ${
                this.navigateIds.length > 1 || this.fromFavorites
                  ? html`<sonos-icon-button .path=${mdiArrowLeft} @click=${this.goBack}></sonos-icon-button>`
                  : nothing
              }
              <div class="title-section">
                <span class="title">${this.currentTitle || 'Media Browser'}</span>
                <span class="player-name" ?hidden=${hideActivePlayerName}>${playerName}</span>
              </div>
              ${this.renderPlayAllButton()} ${renderShortcutButton(shortcut, () => this.navigateToShortcut(shortcut!), this.isShortcutActive(shortcut))}
              <sonos-icon-button .path=${mdiStar} @click=${this.goToFavorites} title="Favorites"></sonos-icon-button>
              ${
                // With a start page in config there is nothing to set/unset here.
                validStartPage(config.startPage)
                  ? nothing
                  : html`<sonos-icon-button
                      class=${this.isCurrentPathStart ? 'startpath-active' : ''}
                      .path=${this.isCurrentPathStart ? mdiFolderStar : mdiFolderStarOutline}
                      @click=${this.toggleStartPath}
                      title=${this.isCurrentPathStart ? 'Unset start page' : 'Set as start page'}
                    ></sonos-icon-button>`
              }
              ${renderLayoutMenu(this.layout, this.handleLayoutChange)}
            </div>`
      }
      ${
        config.hideHeader && this.fromFavorites
          ? html`<div class="header"><sonos-icon-button .path=${mdiArrowLeft} @click=${this.goBack} title="Back to favorites"></sonos-icon-button></div>`
          : nothing
      }
      ${keyed(
        this.layout,
        html`<sonos-ha-media-player-browse
          .hass=${this.store.hass}
          .entityId=${this.store.activePlayer.id}
          .navigateIds=${this.navigateIds}
          .preferredLayout=${this.layout}
          .itemsPerRow=${config.itemsPerRow}
          .showOnlyItems=${config.showOnlyItems}
          .hideItems=${config.hideItems}
          .twoLineItems=${config.twoLineItems ?? false}
          .showProvider=${config.showProvider ?? false}
          .action=${'play'}
          @media-picked=${this.onMediaPicked}
          @media-browsed=${this.onMediaBrowsed}
        ></sonos-ha-media-player-browse>`,
      )}
    `;
  }

  private handleLayoutChange = (ev: CustomEvent<{ item: { value: string } }>) => {
    this.dispatchEvent(new CustomEvent('layout-change', { detail: ev.detail.item.value }));
  };

  private isShortcutActive(shortcut: MediaBrowserShortcut | undefined): boolean {
    return !!shortcut && this.navigateIds.some((nav) => nav.media_content_id === shortcut.media_content_id);
  }

  private renderPlayAllButton() {
    const playableCount = this.mediaBrowser?.getPlayableChildren().length ?? 0;
    if (playableCount === 0 || this.playAllLoading) {
      return nothing;
    }
    return html`<sonos-icon-button .path=${mdiPlay} @click=${this.handlePlayAll} title="Play all (${playableCount} tracks)"></sonos-icon-button>`;
  }

  private async handlePlayAll() {
    const children = this.mediaBrowser?.getPlayableChildren() || [];
    if (!children.length) {
      return;
    }
    this.playAllWarning = '';
    this.playAllLoading = true;
    try {
      const firstItem = await playAll(this.store, children);
      if (firstItem) {
        this.dispatchEvent(customEvent(MEDIA_ITEM_SELECTED, firstItem));
      }
      if (children.length > 1) {
        let lastCount = 0;
        for (let attempt = 0; attempt < 4; attempt++) {
          await new Promise((resolve) => setTimeout(resolve, 1500));
          const queue = await this.store.hassService.getQueue(this.store.activePlayer);
          if (queue.length >= children.length) {
            break;
          }
          if (queue.length <= lastCount) {
            // Queue stopped growing — queueing likely not supported
            this.playAllWarning = `Only ${queue.length} of ${children.length} items were added to the queue. Some media types do not support queueing.`;
            setTimeout(() => (this.playAllWarning = ''), 8000);
            break;
          }
          lastCount = queue.length;
        }
      }
    } catch (e) {
      console.error('Failed to play all:', e);
    } finally {
      this.playAllLoading = false;
    }
  }

  private onMediaPicked = async (event: CustomEvent) => {
    const mediaItem = event.detail.item as MediaPlayerItem;
    await this.store.mediaControlService.playMedia(this.store.activePlayer, mediaItem);
    this.dispatchEvent(customEvent(MEDIA_ITEM_SELECTED, mediaItem));
  };

  private onMediaBrowsed = (event: CustomEvent) => {
    this.navigateIds = event.detail.ids;
    const isRoot = this.navigateIds.length === 1 && !this.navigateIds[0].media_content_id;
    const lastItem = this.navigateIds[this.navigateIds.length - 1];
    this.currentTitle = isRoot ? '' : lastItem?.title || event.detail.current?.title || '';
    this.mediaLoaded = !this.mediaLoaded;
    this.saveCurrentState();
    this.updateIsCurrentPathStart();
  };

  static get styles() {
    return mediaBrowserStyles;
  }
}
