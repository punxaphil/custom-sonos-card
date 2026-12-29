import { css, html, LitElement, nothing } from 'lit';
import { property, state } from 'lit/decorators.js';
import Store from '../../../model/store';
import './favorites-list';
import './favorites-icons';
import { MEDIA_ITEM_SELECTED } from '../../../constants';
import { customEvent } from '../../../utils/utils';
import { FavoritesConfig, MediaPlayerItem } from '../../../types';
import { indexOfWithoutSpecialChars } from '../../../utils/media-browse-utils';
import { LayoutType } from '../media-browser.types';

export class Favorites extends LitElement {
  @property({ attribute: false }) store!: Store;
  @property({ type: String }) layout: LayoutType = 'auto';
  @state() private cachedFavorites: MediaPlayerItem[] | null = null;
  private cachedFavoritesKey: string | null = null;
  private favoritesLoadId = 0;

  connectedCallback() {
    super.connectedCallback();
    void this.loadFavorites();
  }

  willUpdate(changedProperties: Map<string, unknown>) {
    if (changedProperties.has('store') && this.favoritesKey() && this.favoritesKey() !== this.cachedFavoritesKey) {
      void this.loadFavorites();
    }
  }

  // Favorites are per Music Assistant user, so the configured username
  // is part of the cache identity: changing it while mounted must
  // reload instead of leaving the previous user's favorites visible.
  private favoritesKey(): string | null {
    const playerId = this.store?.activePlayer?.id;
    return playerId ? `${playerId}|${this.store.config.musicAssistantUsername ?? this.store.hass?.user?.name ?? ''}` : null;
  }

  private async loadFavorites() {
    const key = this.favoritesKey();
    if (!key) {
      return;
    }
    this.cachedFavoritesKey = key;
    const loadId = ++this.favoritesLoadId;
    const favorites = await this.getFavorites();
    // A newer load (player or username changed while this one was in
    // flight) wins; the older result must not overwrite it.
    if (loadId === this.favoritesLoadId) {
      this.cachedFavorites = favorites;
    }
  }

  private async getFavorites() {
    const favoritesConfig: FavoritesConfig = this.store.config.mediaBrowser?.favorites ?? {};
    const player = this.store.activePlayer;
    let favorites = await this.store.mediaBrowseService.getFavorites(player);
    const topItems = favoritesConfig.topItems ?? [];
    favorites.sort((a, b) => this.sortFavorites(a.title, b.title, topItems));
    favorites = [
      ...(favoritesConfig.customFavorites?.[player.id]?.map(Favorites.createFavorite) || []),
      ...(favoritesConfig.customFavorites?.all?.map(Favorites.createFavorite) || []),
      ...favorites,
    ];
    return favoritesConfig.numberToShow ? favorites.slice(0, favoritesConfig.numberToShow) : favorites;
  }

  private sortFavorites(a: string, b: string, topItems: string[]) {
    const aIndex = indexOfWithoutSpecialChars(topItems, a);
    const bIndex = indexOfWithoutSpecialChars(topItems, b);
    if (aIndex > -1 && bIndex > -1) {
      return aIndex - bIndex;
    }
    let result = bIndex - aIndex;
    if (result === 0) {
      result = a.localeCompare(b, 'en', { sensitivity: 'base' });
    }
    return result;
  }

  private static createFavorite(source: MediaPlayerItem) {
    return { ...source, can_play: true };
  }

  private onFavoriteSelected = async (event: CustomEvent) => {
    const mediaItem = event.detail as MediaPlayerItem;
    event.stopPropagation();
    const expandOnTap = this.store.config.mediaBrowser?.favorites?.expandOnTap ?? false;
    if (expandOnTap && mediaItem.can_expand && mediaItem.media_content_id) {
      this.dispatchEvent(customEvent('favorite-browse', mediaItem));
      return;
    }
    await this.playFavorite(mediaItem);
    this.dispatchEvent(customEvent(MEDIA_ITEM_SELECTED, mediaItem));
  };

  private async playFavorite(mediaItem: MediaPlayerItem) {
    const player = this.store.activePlayer;
    if (mediaItem.media_content_type || mediaItem.media_content_id) {
      await this.store.mediaControlService.playMedia(player, mediaItem);
    } else {
      await this.store.mediaControlService.setSource(player, mediaItem.title);
    }
  }

  render() {
    if (!this.cachedFavorites) {
      return nothing;
    }
    if (!this.cachedFavorites.length) {
      return html`<div class="no-items">No favorites found</div>`;
    }
    const useGrid = this.layout !== 'list';
    if (useGrid) {
      return html`
        <sonos-favorites-icons .items=${this.cachedFavorites} .store=${this.store} @item-selected=${this.onFavoriteSelected}></sonos-favorites-icons>
      `;
    } else {
      return html`
        <sonos-favorites-list .items=${this.cachedFavorites} .store=${this.store} @item-selected=${this.onFavoriteSelected}></sonos-favorites-list>
      `;
    }
  }

  static get styles() {
    return css`
      :host {
        display: block;
        flex: 1;
        min-height: 0;
        overflow: auto;
      }
      .no-items {
        text-align: center;
        margin-top: 50%;
      }
      sonos-favorites-icons,
      sonos-favorites-list {
        --mdc-icon-size: 24px;
        --media-browse-item-size: 100px;
      }
    `;
  }
}
