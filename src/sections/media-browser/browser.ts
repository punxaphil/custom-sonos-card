import { html, LitElement, nothing } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { mdiArrowLeft, mdiFolderStar, mdiFolderStarOutline, mdiHeart, mdiHeartOutline, mdiPlay, mdiStar } from '@mdi/js';
import Store from '../../model/store';
import '../../upstream/ha-media-player-browse';
import '../../components/icon-button';
import '../../components/play-menu';
import { HaMediaPlayerBrowse } from '../../upstream/ha-media-player-browse';
import { MEDIA_ITEM_SELECTED } from '../../constants';
import { customEvent, getSpeakerList } from '../../utils/utils';
import { MediaBrowserShortcut, MediaPlayerItem, PlayMenuAction } from '../../types';
import { keyed } from 'lit/directives/keyed.js';
import { mediaBrowserStyles } from './styles';
import { renderLayoutMenu } from './layout-menu';
import { playAll, renderShortcutButton } from './utils';
import { validStartPage } from '../../utils/media-browse-utils';
import { MusicAssistantService } from '../../services/music-assistant-service';
import { toggleMassItemProperty } from '../search/search-utils';
import { canStartMusicAssistantRadio, getMusicAssistantFavoriteMediaType, MusicAssistantFavoriteMediaType } from '../../utils/music-assistant-uri';

interface NavigateId {
  media_content_id?: string;
  media_content_type?: string;
  title?: string;
}

// Remembered navigation per card (keyed by its config object), so cards
// with different start pages do not open each other's folders.
const rememberedPaths = new WeakMap<object, { ids: NavigateId[]; title: string; fromFavorites: boolean }>();

const ROOT_NAV: NavigateId = { media_content_id: undefined, media_content_type: undefined };

// Discovery and the favourite-uri set survive the Favorites<->Browser view
// switch, which destroys and recreates this component. Without the cache
// every mount fired two config_entries/get calls plus six get_library
// calls competing with the browse the user is waiting for (#923).
// usernameFallbackActive travels with the cached uris: they may be the
// service account's hearts (auto-detected user had none), and the fresh
// service created on reopen must keep reading that account or its next
// scoped refresh queries the user's empty set and clears the hearts.
const musicAssistantCache = new WeakMap<
  object,
  {
    massConfigEntryId: string;
    massQueueConfigEntryId: string;
    favoriteUris: Set<string>;
    fetchedAt: number;
    username?: string;
    usernameFallbackActive: boolean;
  }
>();
const FAVORITE_URIS_TTL_MS = 60_000;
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
  @state() private favoriteUris = new Set<string>();
  @state() private favoriteLoadingUris = new Set<string>();
  @state() private currentItem?: MediaPlayerItem;
  private musicAssistantService?: MusicAssistantService;
  private massConfigEntryId = '';
  private massQueueConfigEntryId = '';
  private favoritesRequestId = 0;
  private musicAssistantUsername?: string;
  private favoriteMutationSeq = 0;
  private favoriteMutations = new Map<string, { seq: number; favorite: boolean }>();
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
    if (this.isMusicAssistant) {
      void this.discoverMusicAssistant();
    }
  }

  protected willUpdate(changedProperties: Map<string, unknown>) {
    if (changedProperties.has('store') && this.musicAssistantService && this.store.config.musicAssistantUsername !== this.musicAssistantUsername) {
      // The configured Music Assistant user changed while mounted:
      // drop the old account's cached hearts and rediscover as the
      // new user instead of keeping the previous account's favorites.
      this.favoritesRequestId++;
      this.favoriteUris = new Set();
      musicAssistantCache.delete(this.store.config);
      if (this.isMusicAssistant) {
        void this.discoverMusicAssistant();
      }
    }
  }

  private get isMusicAssistant(): boolean {
    return this.store.config.entityPlatform === 'music_assistant';
  }

  private async discoverMusicAssistant() {
    this.musicAssistantUsername = this.store.config.musicAssistantUsername;
    this.musicAssistantService = new MusicAssistantService(this.store.hass, this.store.config.musicAssistantUsername);
    let cached = musicAssistantCache.get(this.store.config);
    if (cached && cached.username !== this.musicAssistantService.resolvedUsername) {
      // The cached hearts belong to another account (configured user
      // changed, or a different Home Assistant user signed in).
      musicAssistantCache.delete(this.store.config);
      cached = undefined;
    }
    if (cached) {
      if (cached.usernameFallbackActive) {
        this.musicAssistantService.restoreUsernameFallback();
      }
      this.massConfigEntryId = cached.massConfigEntryId;
      this.massQueueConfigEntryId = cached.massQueueConfigEntryId;
      this.favoriteUris = cached.favoriteUris;
      // A missing mass_queue entry is not cached forever: it may simply
      // not have been loaded on the first visit, so retry discovery
      // until it appears instead of leaving hearts unavailable.
      if (!this.massQueueConfigEntryId) {
        try {
          this.massQueueConfigEntryId = (await this.musicAssistantService.discoverMassQueueConfigEntryId()) ?? '';
          if (this.massQueueConfigEntryId) {
            musicAssistantCache.set(this.store.config, { ...cached, massQueueConfigEntryId: this.massQueueConfigEntryId });
          }
        } catch (error) {
          console.warn('Failed to discover Music Assistant configuration:', error);
        }
      }
      if (Date.now() - cached.fetchedAt < FAVORITE_URIS_TTL_MS) {
        return;
      }
      await this.refreshFavorites();
      return;
    }
    try {
      this.massConfigEntryId = this.store.config.search?.massConfigEntryId ?? (await this.musicAssistantService.discoverConfigEntryId());
      this.massQueueConfigEntryId = (await this.musicAssistantService.discoverMassQueueConfigEntryId()) ?? '';
    } catch (error) {
      console.warn('Failed to discover Music Assistant configuration:', error);
      return;
    }
    await this.refreshFavorites();
  }

  // Refresh the favourite uris for the given media types (all when
  // omitted), replacing that slice of the set so an item unfavourited
  // elsewhere (search, Music Assistant) does not stay filled here.
  private async refreshFavorites(mediaTypes?: MusicAssistantFavoriteMediaType[]) {
    if (!this.musicAssistantService || !this.massConfigEntryId) {
      return;
    }
    const types = mediaTypes?.length ? mediaTypes : undefined;
    const requestId = ++this.favoritesRequestId;
    const mutationSeqAtStart = this.favoriteMutationSeq;
    const fetched = await this.musicAssistantService.getFavoriteUris(this.massConfigEntryId, types);
    if (requestId !== this.favoritesRequestId) {
      return;
    }
    const next = types
      ? new Set([...this.favoriteUris].filter((uri) => !types.includes(getMusicAssistantFavoriteMediaType(uri) as MusicAssistantFavoriteMediaType)))
      : new Set<string>();
    fetched.forEach((uri) => next.add(uri));
    // A heart toggled while this fetch was in flight is newer than the
    // fetched snapshot; keep it instead of reverting the heart.
    for (const [uri, mutation] of this.favoriteMutations) {
      if (mutation.seq > mutationSeqAtStart) {
        if (mutation.favorite) {
          next.add(uri);
        } else {
          next.delete(uri);
        }
      }
    }
    this.favoriteUris = next;
    musicAssistantCache.set(this.store.config, {
      massConfigEntryId: this.massConfigEntryId,
      massQueueConfigEntryId: this.massQueueConfigEntryId,
      favoriteUris: next,
      fetchedAt: Date.now(),
      username: this.musicAssistantService.resolvedUsername,
      usernameFallbackActive: this.musicAssistantService.usernameFallbackActive,
    });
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
    // Guard against navigating to the favorite already shown: a second
    // navigation refetches the same item (#923).
    if (
      this.fromFavorites &&
      this.navigateIds.length === 1 &&
      this.navigateIds[0].media_content_id === item.media_content_id &&
      this.navigateIds[0].media_content_type === item.media_content_type
    ) {
      return;
    }
    this.fromFavorites = true;
    // No root parent entry: the browse component fetches the parent in
    // parallel, and the browser root is never shown on this path (back
    // is origin-aware and returns to the Favorites view). Fetching it
    // only competed with the favorite itself (#923).
    this.navigateIds = [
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
    this.fromFavorites = false;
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

  // Leaving a favorite browse for the Favorites view must not leave the
  // favorite as the remembered browser path: opening Browse Media from the
  // header afterwards should show the browser's usual path (start page or
  // root), not reopen the favorite.
  private resetFavoritePath() {
    this.fromFavorites = false;
    this.currentTitle = '';
    this.restoreFromStartPath();
    this.saveCurrentState();
    this.updateIsCurrentPathStart();
  }

  private goToFavorites = () => {
    if (this.fromFavorites) {
      this.resetFavoritePath();
    }
    this.dispatchEvent(new CustomEvent('go-to-favorites'));
  };

  private goBack = () => {
    // Origin-aware back: at the favorite opened from Favorites, back goes
    // to the Favorites view, not up into the browser tree. Deeper inside
    // the favorite, back pops one level as usual.
    if (this.fromFavorites && (this.navigateIds.length <= 1 || (this.navigateIds.length === 2 && !this.navigateIds[0].media_content_id))) {
      this.goToFavorites();
      return;
    }
    if (this.navigateIds.length <= 1) {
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
              ${this.renderHeaderFavoriteButton()} ${this.renderHeaderPlayMenu() ?? this.renderPlayAllButton()}
              ${renderShortcutButton(shortcut, () => this.navigateToShortcut(shortcut!), this.isShortcutActive(shortcut))}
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
          .showFavorites=${
            this.isMusicAssistant &&
            !!this.massQueueConfigEntryId &&
            // Hearts on browse items only inside an opened item (its
            // tracks/albums), not on the category overviews
            // (Playlists, Albums, ...), where every tile carrying a
            // heart is just clutter. The opened item itself gets its
            // heart in the header.
            !!getMusicAssistantFavoriteMediaType(this.currentItem?.media_content_id)
          }
          .favoriteUris=${this.favoriteUris}
          .favoriteLoadingUris=${this.favoriteLoadingUris}
          .action=${'play'}
          @media-picked=${this.onMediaPicked}
          @media-browsed=${this.onMediaBrowsed}
          @favorite-toggle=${this.onFavoriteToggle}
        ></sonos-ha-media-player-browse>`,
      )}
    `;
  }

  private renderHeaderFavoriteButton() {
    const item = this.currentItem;
    if (!this.isMusicAssistant || !item || !getMusicAssistantFavoriteMediaType(item.media_content_id)) {
      return nothing;
    }
    const isFavorite = this.favoriteUris.has(item.media_content_id!);
    return html`<sonos-icon-button
      class=${isFavorite ? 'favorite-active' : ''}
      .path=${isFavorite ? mdiHeart : mdiHeartOutline}
      ?disabled=${this.favoriteLoadingUris.has(item.media_content_id!) || !this.massQueueConfigEntryId}
      title=${isFavorite ? 'Remove from favorites' : 'Add to favorites'}
      @click=${() => this.toggleFavorite(item)}
    ></sonos-icon-button>`;
  }

  // Same play dropdown as the opened item in search, including Start
  // Radio (Music Assistant's endless mix). It replaces the Play all
  // button for these items: both are a play icon in the same spot, and
  // Play Now (clear queue) covers what Play all did through the queue.
  // Music Assistant only, and only for types radio can seed from;
  // podcast/radio folders and the Sonos platform keep Play all.
  private renderHeaderPlayMenu() {
    const item = this.headerPlayItem();
    if (!item) {
      return undefined;
    }
    return html`<sonos-play-menu .hasSelection=${true} .showRadio=${true} @play-menu-action=${this.handleHeaderPlayAction}></sonos-play-menu>`;
  }

  // Navigation updates the path and title before the browse result
  // arrives, so currentItem can still be the previous folder while the
  // new one loads (or if it fails). Only offer playback when the item
  // is the current navigation target, never the stale one.
  private headerPlayItem(): MediaPlayerItem | undefined {
    const item = this.currentItem;
    const target = this.navigateIds[this.navigateIds.length - 1]?.media_content_id;
    if (!this.isMusicAssistant || !item?.media_content_id || item.media_content_id !== target || !canStartMusicAssistantRadio(item.media_content_id)) {
      return undefined;
    }
    return item;
  }

  private handleHeaderPlayAction = async (event: CustomEvent<PlayMenuAction>) => {
    const item = this.headerPlayItem();
    if (!item?.media_content_id) {
      return;
    }
    this.musicAssistantService ??= new MusicAssistantService(this.store.hass, this.store.config.musicAssistantUsername);
    try {
      await this.musicAssistantService.playMedia(this.store.activePlayer, item.media_content_id, event.detail.enqueue, event.detail.radioMode);
      this.dispatchEvent(customEvent(MEDIA_ITEM_SELECTED, item));
    } catch (e) {
      console.error('Failed to play from media browser header:', e);
    }
  };

  private onFavoriteToggle = (event: CustomEvent) => {
    void this.toggleFavorite(event.detail.item as MediaPlayerItem);
  };

  private async toggleFavorite(item: MediaPlayerItem) {
    const uri = item.media_content_id;
    const mediaType = getMusicAssistantFavoriteMediaType(uri);
    if (!uri || !mediaType || !this.musicAssistantService || !this.massQueueConfigEntryId || this.favoriteLoadingUris.has(uri)) {
      return;
    }
    const isFavorite = this.favoriteUris.has(uri);
    this.favoriteLoadingUris = new Set(this.favoriteLoadingUris).add(uri);
    try {
      const success = await toggleMassItemProperty(
        this.musicAssistantService,
        this.massQueueConfigEntryId,
        { title: item.title, uri, mediaType, favorite: isFavorite },
        'favorite',
      );
      if (success) {
        this.favoriteMutations.set(uri, { seq: ++this.favoriteMutationSeq, favorite: !isFavorite });
        const next = new Set(this.favoriteUris);
        if (isFavorite) {
          next.delete(uri);
        } else {
          next.add(uri);
        }
        this.favoriteUris = next;
        // Keep the cached set in step, or reopening the browser within
        // the TTL restores the old heart state and can send the wrong
        // add/remove action. fetchedAt is preserved: the rest of the
        // set is still as old as it was.
        const cached = musicAssistantCache.get(this.store.config);
        if (cached) {
          musicAssistantCache.set(this.store.config, { ...cached, favoriteUris: next });
        }
      }
    } finally {
      const next = new Set(this.favoriteLoadingUris);
      next.delete(uri);
      this.favoriteLoadingUris = next;
    }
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
    this.currentItem = event.detail.current;
    this.saveCurrentState();
    this.updateIsCurrentPathStart();
    if (this.isMusicAssistant && this.massConfigEntryId) {
      const types = new Set<MusicAssistantFavoriteMediaType>();
      const currentType = getMusicAssistantFavoriteMediaType(event.detail.current?.media_content_id);
      if (currentType) {
        types.add(currentType);
      }
      for (const child of event.detail.current?.children ?? []) {
        const childType = getMusicAssistantFavoriteMediaType(child.media_content_id);
        if (childType) {
          types.add(childType);
        }
      }
      if (types.size) {
        void this.refreshFavorites([...types]);
      }
    }
  };

  static get styles() {
    return mediaBrowserStyles;
  }
}
