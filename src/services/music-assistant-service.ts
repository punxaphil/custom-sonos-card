import { HomeAssistant } from 'custom-card-helpers';
import {
  ConfigEntry,
  MASS_QUEUE_NOT_INSTALLED,
  MassQueueItem,
  MassQueueResponse,
  MusicAssistantQueueItem,
  MediaPlayerItem,
  MusicAssistantQueueResponse,
  TemplateResult,
} from '../types';
import {
  MusicAssistantCollectionResult,
  MusicAssistantMediaType,
  MusicAssistantSearchResponse,
  MusicAssistantSearchResult,
  SearchMediaType,
  SearchResultItem,
} from '../sections/search/search.types';
import { MediaPlayer } from '../model/media-player';
import { getMusicAssistantCollectionItems, getSpotifyArtistTracks, SPOTIFY_ARTIST_TRACKS_COMMAND } from './music-assistant-collection-service';
import { getMusicAssistantItemIdentity, resolveMusicAssistantProvider } from '../utils/music-assistant-uri';

import { EnqueueMode, MusicAssistantFavoritesMediaType } from '../types';

const LIBRARY_URI_PREFIX = 'library://';

// Shared across service instances: Search creates a new service each time it
// is opened, and the session cache must survive leaving the section.
const sharedCollectionCache = new Map<string, MusicAssistantCollectionResult>();
const collectionCacheGenerations = new Map<string, number>();
let collectionCacheEpoch = 0;

export class MusicAssistantService {
  private readonly hass: HomeAssistant;
  private readonly collectionCache = sharedCollectionCache;
  // Music Assistant 2.11 stores favorites per user. Without a username,
  // get_library/search run as the Home Assistant integration's service
  // account, whose favorites are not the ones managed in the Music
  // Assistant UI, so the favorites view came up empty. The configured
  // username wins; otherwise the signed-in Home Assistant user's name is
  // used, since Music Assistant links users by username.
  private readonly username?: string;
  private readonly usernameConfigured: boolean;
  // Set once the resolved user proves unusable (unknown in Music
  // Assistant, or no favorites while the service account has some), so
  // later scoped refreshes keep reading the same account instead of
  // flipping back to the user's empty set and clearing filled hearts.
  private usernameDisabled = false;

  constructor(hass: HomeAssistant, configuredUsername?: string) {
    this.hass = hass;
    const configured = configuredUsername?.trim();
    this.usernameConfigured = !!configured;
    this.username = configured || hass?.user?.name?.trim() || undefined;
  }

  /**
   * Whether reads have fallen back to the service account (the resolved
   * user is unknown in Music Assistant, or has no favorites while the
   * service account does). Callers that cache favorite state across
   * service instances must cache this alongside it and restore it into
   * the next instance, or a scoped refresh in the new instance queries
   * the user's empty set again and clears the cached hearts.
   */
  get usernameFallbackActive(): boolean {
    return this.usernameDisabled;
  }

  /** The user reads run as, before any service-account fallback. */
  get resolvedUsername(): string | undefined {
    return this.username;
  }

  restoreUsernameFallback(): void {
    this.usernameDisabled = true;
  }

  /**
   * Call a music_assistant service as the resolved user. If that user
   * does not exist in Music Assistant the call fails; retry once without
   * a username so the card degrades to the service account's library
   * (the pre-2.11 behaviour) instead of showing nothing. Only a
   * confirmed username-related failure disables the username: a
   * transient WebSocket or provider error must not permanently switch
   * a valid (possibly explicitly configured) user to the service
   * account, so unrelated errors propagate with the account preserved.
   */
  private async callMusicAssistantService<T>(service: string, serviceData: Record<string, unknown>, asServiceAccount = false): Promise<T> {
    const call = (data: Record<string, unknown>) =>
      this.hass.callWS<T>({
        type: 'call_service',
        domain: 'music_assistant',
        service,
        service_data: data,
        return_response: true,
      });
    if (!this.username || this.usernameDisabled || asServiceAccount) {
      return call(serviceData);
    }
    try {
      return await call({ ...serviceData, username: this.username });
    } catch (e) {
      if (!this.isUsernameError(e)) {
        throw e;
      }
      console.warn(`Music Assistant ${service} failed for user "${this.username}", retrying without username:`, e);
      this.usernameDisabled = true;
      return call(serviceData);
    }
  }

  private isUsernameError(error: unknown): boolean {
    const message = error instanceof Error ? error.message : String((error as { message?: unknown })?.message ?? error);
    return (
      // Music Assistant's ImpersonatedUser: unknown user, or the
      // integration account may not impersonate.
      /user with user id or name .* is not available/i.test(message) ||
      /impersonate/i.test(message) ||
      /\b(user|username)\b[^.]*\b(not found|unknown|invalid|does not exist)\b/i.test(message) ||
      /\b(unknown|invalid|no such) (user|username)\b/i.test(message) ||
      // Older Home Assistant without the username parameter rejects it
      // in service validation; that will never start working.
      /extra keys not allowed[^.]*\busername\b/i.test(message)
    );
  }

  /**
   * Discover the Music Assistant config entry ID
   * Returns the first found Music Assistant integration ID, or null if not found
   */
  async discoverConfigEntryId(): Promise<string> {
    const entries = await this.hass.callWS<ConfigEntry[]>({
      type: 'config_entries/get',
    });

    const musicAssistant = entries.find((entry) => entry.domain === 'music_assistant' && entry.state === 'loaded');

    if (!musicAssistant) {
      throw new Error('Music Assistant integration not found or not loaded');
    }
    return musicAssistant.entry_id;
  }

  /**
   * Discover the mass_queue config entry ID (needed for send_command)
   * Returns the first found mass_queue integration ID, or null if not found
   */
  async discoverMassQueueConfigEntryId(): Promise<string | null> {
    const entries = await this.hass.callWS<ConfigEntry[]>({
      type: 'config_entries/get',
    });

    const massQueue = entries.find((entry) => entry.domain === 'mass_queue' && entry.state === 'loaded');
    return massQueue?.entry_id ?? null;
  }

  /**
   * Get favorites from Music Assistant library
   */
  async getFavorites(
    configEntryId: string,
    mediaTypes: MusicAssistantFavoritesMediaType[] = ['track', 'album', 'artist', 'playlist', 'radio', 'podcast'],
  ): Promise<MediaPlayerItem[]> {
    const favorites = await this.fetchFavorites(configEntryId, mediaTypes, false);
    if (favorites.length || !this.username || this.usernameConfigured || this.usernameDisabled) {
      return favorites;
    }
    // The signed-in Home Assistant user may have no Music Assistant
    // account (or no favorites of their own) while the service account
    // does; an empty result for an auto-detected username falls back to
    // the service account instead of showing an empty favorites view.
    const serviceAccountFavorites = await this.fetchFavorites(configEntryId, mediaTypes, true);
    if (serviceAccountFavorites.length) {
      this.usernameDisabled = true;
    }
    return serviceAccountFavorites;
  }

  private async fetchFavorites(configEntryId: string, mediaTypes: MusicAssistantFavoritesMediaType[], asServiceAccount: boolean): Promise<MediaPlayerItem[]> {
    const allFavorites: MediaPlayerItem[] = [];

    for (const mediaType of mediaTypes) {
      try {
        const serviceData = {
          config_entry_id: configEntryId,
          favorite: true,
          media_type: mediaType,
          limit: 0,
        };
        const response = await this.callMusicAssistantService<{ response: { items: MusicAssistantSearchResult[] } }>(
          'get_library',
          serviceData,
          asServiceAccount,
        );

        const items = response.response?.items ?? [];
        allFavorites.push(...items.map((item) => this.transformFavoriteItem(item, mediaType)));
      } catch (e) {
        console.warn(`Failed to get ${mediaType} favorites from Music Assistant:`, e);
      }
    }

    return allFavorites;
  }

  /**
   * Uris of the favourites of the given media types. Browse items carry
   * no favourite flag, so the media browser matches their uri against
   * this set to show a filled or unfilled heart. Favourites are library
   * items, so their uri is library://<type>/<id>, which is also how
   * they appear in the media browser.
   */
  async getFavoriteUris(
    configEntryId: string,
    mediaTypes: MusicAssistantFavoritesMediaType[] = ['track', 'album', 'artist', 'playlist', 'radio', 'podcast'],
  ): Promise<Set<string>> {
    const uris = await this.fetchFavoriteUris(configEntryId, mediaTypes, false);
    if (uris.size || !this.username || this.usernameConfigured || this.usernameDisabled || mediaTypes.length < 6) {
      return uris;
    }
    // Same empty-result fallback as getFavorites, but only for a full
    // fetch: a single media type legitimately having no favorites must
    // not trigger a second round of calls on every heart refresh. Once
    // the fallback proves the service account is the one with favorites,
    // usernameDisabled keeps scoped refreshes on that account too.
    const serviceAccountUris = await this.fetchFavoriteUris(configEntryId, mediaTypes, true);
    if (serviceAccountUris.size) {
      this.usernameDisabled = true;
    }
    return serviceAccountUris;
  }

  private async fetchFavoriteUris(configEntryId: string, mediaTypes: MusicAssistantFavoritesMediaType[], asServiceAccount: boolean): Promise<Set<string>> {
    const perType = await Promise.all(
      mediaTypes.map(async (mediaType) => {
        try {
          const serviceData = {
            config_entry_id: configEntryId,
            favorite: true,
            media_type: mediaType,
            limit: 0,
          };
          const response = await this.callMusicAssistantService<{ response: { items: MusicAssistantSearchResult[] } }>(
            'get_library',
            serviceData,
            asServiceAccount,
          );
          return (response.response?.items ?? []).map((item) => item.uri).filter(Boolean);
        } catch (e) {
          console.warn(`Failed to get ${mediaType} favorites from Music Assistant:`, e);
          return [];
        }
      }),
    );
    return new Set(perType.flat());
  }

  private transformFavoriteItem(item: MusicAssistantSearchResult, mediaType: string): MediaPlayerItem {
    let title = item.name;

    // For tracks, include artist name
    if (mediaType === 'track' && item.artists?.length) {
      const artistNames = item.artists.map((a) => a.name).join(', ');
      title = `${artistNames} - ${item.name}`;
    }

    // Image can be a string URL or an object with path property
    const thumbnail = typeof item.image === 'string' ? item.image : item.image?.path;

    return {
      title,
      media_content_id: item.uri,
      media_content_type: mediaType,
      thumbnail,
      can_play: true,
      can_expand: ['playlist', 'album', 'artist'].includes(mediaType),
      favoriteType: this.getFavoriteTypeLabel(mediaType),
    };
  }

  private getFavoriteTypeLabel(mediaType: string): string {
    switch (mediaType) {
      case 'track':
        return 'Tracks';
      case 'album':
        return 'Albums';
      case 'artist':
        return 'Artists';
      case 'playlist':
        return 'Playlists';
      case 'radio':
        return 'Radio';
      case 'podcast':
        return 'Podcasts';
      default:
        return mediaType;
    }
  }

  /**
   * Search Music Assistant for media
   */
  async search(configEntryId: string, name: string, mediaType: SearchMediaType, limit: number = 50): Promise<SearchResultItem[]> {
    try {
      const response = await this.callMusicAssistantService<{ response: MusicAssistantSearchResponse }>('search', {
        config_entry_id: configEntryId,
        name,
        media_type: [mediaType],
        limit,
      });

      return this.transformResults(response.response, mediaType);
    } catch (e) {
      console.error('Music Assistant search failed:', e);
      throw e;
    }
  }

  /**
   * Search multiple media types with library filter
   * @param libraryFilter - 'all' (no filter), 'library' (only library), 'non-library' (exclude library)
   */
  async searchMultipleTypes(
    configEntryId: string,
    name: string,
    mediaTypes: SearchMediaType[],
    limit: number = 50,
    libraryFilter: 'all' | 'library' | 'non-library' = 'all',
  ): Promise<SearchResultItem[]> {
    // Search all types in parallel
    const searchPromises = mediaTypes.map((type) => this.search(configEntryId, name, type, limit));
    const resultsArrays = await Promise.all(searchPromises);

    // Flatten results
    let allResults = resultsArrays.flat();

    // Apply library filter
    if (libraryFilter === 'library') {
      allResults = allResults.filter((item) => item.uri.startsWith(LIBRARY_URI_PREFIX));
    } else if (libraryFilter === 'non-library') {
      allResults = this.filterLibraryItems(allResults);
    }

    return allResults;
  }

  /**
   * Filter out items with library:// URIs
   */
  filterLibraryItems(results: SearchResultItem[]): SearchResultItem[] {
    return results.filter((item) => !item.uri.startsWith(LIBRARY_URI_PREFIX));
  }

  /**
   * Transform Music Assistant response to our internal format
   */
  private transformResults(response: MusicAssistantSearchResponse, mediaType: SearchMediaType): SearchResultItem[] {
    const items: MusicAssistantSearchResult[] = this.getResultsForType(response, mediaType);

    return items.map((item) => this.transformResultItem(item, mediaType));
  }

  private getResultsForType(response: MusicAssistantSearchResponse, mediaType: SearchMediaType): MusicAssistantSearchResult[] {
    switch (mediaType) {
      case 'artist':
        return response.artists ?? [];
      case 'album':
        return response.albums ?? [];
      case 'track':
        return response.tracks ?? [];
      case 'playlist':
        return response.playlists ?? [];
      case 'radio':
        return response.radio ?? [];
      case 'podcast':
        return response.podcasts ?? [];
      default:
        return [];
    }
  }

  private transformResultItem(item: MusicAssistantSearchResult, mediaType: SearchMediaType): SearchResultItem {
    let title = item.name;
    let subtitle: string | undefined;

    if (mediaType === 'track') {
      // Format: "artist - song (album)"
      const artistNames = item.artists?.map((a) => a.name).join(', ');
      if (artistNames) {
        title = `${artistNames} - ${item.name}`;
      }
      if (item.album?.name) {
        subtitle = `(${item.album.name})`;
      }
    } else if (mediaType === 'album') {
      subtitle = item.artists?.map((a) => a.name).join(', ');
    }

    // Image can be a string URL or an object with path property
    const imageUrl = typeof item.image === 'string' ? item.image : item.image?.path;

    return {
      title,
      subtitle,
      uri: item.uri,
      mediaType,
      imageUrl,
      // Music Assistant reports favorite: null for items that are not
      // favourites (provider and library items alike); only a favourite
      // reports true. Null must still show an unfilled heart that can be
      // tapped, not hide the heart entirely.
      favorite: item.favorite ?? false,
      inLibrary: item.in_library ?? item.uri.startsWith(LIBRARY_URI_PREFIX),
      itemId: item.item_id,
      provider: item.provider,
      displayProvider: resolveMusicAssistantProvider(item),
    };
  }

  // --- Player-level Music Assistant methods ---

  isMusicAssistantPlayer(mediaPlayer: MediaPlayer): boolean {
    return mediaPlayer.attributes.platform === 'music_assistant';
  }

  /**
   * The Music Assistant integration creates an autoplay switch per player on
   * the same device as the media_player entity. Find it in the entity
   * registry by device and translation key, so renamed entity ids (for
   * example an ma_ prefix) still match.
   */
  getAutoplaySwitchEntityId(mediaPlayer: MediaPlayer): string | undefined {
    if (!this.isMusicAssistantPlayer(mediaPlayer)) {
      return undefined;
    }
    const entities = this.hass.entities ?? {};
    const ownerId = this.getQueueOwnerEntityId(mediaPlayer);
    if (!ownerId) {
      return undefined;
    }
    const deviceId = entities[ownerId]?.device_id;
    if (!deviceId) {
      return undefined;
    }
    return Object.values(entities).find(
      (entry) => entry.device_id === deviceId && entry.platform === 'music_assistant' && entry.translation_key === 'queue_autoplay',
    )?.entity_id;
  }

  /**
   * The autoplay switch controls the queue owner's queue, so when the
   * selected player plays another player's queue (grouped), the owner's
   * switch is the one to toggle. The owner is the Music Assistant player
   * with the same active_queue that leads its group (or is ungrouped).
   * Returns undefined when the owner cannot be identified, so the button
   * hides instead of toggling the wrong queue. With no active queue, the
   * player's own switch applies.
   */
  private getQueueOwnerEntityId(mediaPlayer: MediaPlayer): string | undefined {
    const activeQueue = mediaPlayer.attributes.active_queue;
    if (!activeQueue) {
      return mediaPlayer.id;
    }
    const entities = this.hass.entities ?? {};
    const owners = Object.values(this.hass.states ?? {}).filter((state) => {
      const groupMembers = state.attributes.group_members as string[] | undefined;
      return (
        state.entity_id.startsWith('media_player.') &&
        entities[state.entity_id]?.platform === 'music_assistant' &&
        state.attributes.active_queue === activeQueue &&
        (!groupMembers?.length || groupMembers[0] === state.entity_id)
      );
    });
    return owners.length === 1 ? owners[0].entity_id : undefined;
  }

  async toggleAutoplay(mediaPlayer: MediaPlayer): Promise<void> {
    const switchEntityId = this.getAutoplaySwitchEntityId(mediaPlayer);
    if (switchEntityId) {
      await this.hass.callService('switch', 'toggle', { entity_id: switchEntityId });
    }
  }

  async getCurrentSongFavorite(mediaPlayer: MediaPlayer): Promise<boolean | null> {
    try {
      const ret = await this.hass.callWS<MusicAssistantQueueResponse>({
        type: 'call_service',
        domain: 'music_assistant',
        service: 'get_queue',
        target: { entity_id: mediaPlayer.id },
        return_response: true,
      });
      return ret.response[mediaPlayer.id]?.current_item?.media_item?.favorite ?? null;
    } catch (e) {
      console.warn('Error getting favorite status', e);
      return null;
    }
  }

  /**
   * The Music Assistant integration creates a "favorite current song"
   * button per player on the same device as the media_player entity.
   * Find it in the entity registry by device and translation key: the
   * entity_id is generated from the translated name, so matching
   * "favorite_current_song" in the entity_id silently fails on
   * non-English Home Assistant installs (#935). When the translation
   * key is missing, a single Music Assistant button on the device can
   * only be this one.
   */
  private getFavoriteButtonEntityId(mediaPlayer: MediaPlayer): string | undefined {
    const entities = this.hass.entities ?? {};
    const deviceId = entities[mediaPlayer.id]?.device_id;
    if (!deviceId) {
      return undefined;
    }
    const buttons = Object.values(entities).filter(
      (entry) => entry.device_id === deviceId && entry.platform === 'music_assistant' && entry.entity_id.startsWith('button.'),
    );
    return buttons.find((entry) => entry.translation_key === 'favorite_current_song')?.entity_id ?? (buttons.length === 1 ? buttons[0].entity_id : undefined);
  }

  async favoriteCurrentSong(mediaPlayer: MediaPlayer): Promise<boolean> {
    try {
      const buttonEntity = this.getFavoriteButtonEntityId(mediaPlayer) ?? (await this.findRelatedEntityId(mediaPlayer, 'button', 'favorite_current_song'));
      if (buttonEntity) {
        await this.hass.callService('button', 'press', { entity_id: buttonEntity });
        return true;
      }
      return false;
    } catch (e) {
      console.warn('Error favoriting current song', e);
      return false;
    }
  }

  async unfavoriteCurrentSong(mediaPlayer: MediaPlayer): Promise<boolean> {
    try {
      // mass_queue's unfavorite_current_item passes the provider item id
      // of streaming tracks (e.g. a Spotify id) as library_item_id, which
      // Music Assistant rejects with "invalid literal for int()" (#936).
      // Resolve the library item from the queue's current item instead,
      // the same way search hearts remove favourites, and only fall back
      // to the mass_queue service when that is not possible (no current
      // queue item, or mass_queue not configured for send_command).
      const currentItem = await this.getCurrentQueueMediaItem(mediaPlayer);
      const massQueueConfigEntryId = currentItem ? await this.discoverSingleMassQueueConfigEntryId() : null;
      if (currentItem?.uri && currentItem.media_type && massQueueConfigEntryId) {
        const removed = await this.removeFromFavorites(
          massQueueConfigEntryId,
          currentItem.uri,
          currentItem.media_type as MusicAssistantMediaType,
          currentItem.item_id,
          currentItem.provider,
        );
        if (removed) {
          return true;
        }
      }
      await this.hass.callService('mass_queue', 'unfavorite_current_item', {
        entity: mediaPlayer.id,
      });
      return true;
    } catch (e) {
      console.warn('Error unfavoriting current song', e);
      return false;
    }
  }

  /**
   * The mass_queue entry to send commands to for this player, but only
   * when association is certain: exactly one loaded Music Assistant
   * entry and exactly one loaded mass_queue entry. With several Music
   * Assistant servers, a lone mass_queue entry may belong to another
   * server than the player's, and a library id resolved there could
   * remove the wrong favourite. Discovery failure also returns null
   * so the caller falls back to the entity-targeted mass_queue
   * service, which routes to the player's own instance.
   */
  private async discoverSingleMassQueueConfigEntryId(): Promise<string | null> {
    try {
      const entries = await this.hass.callWS<ConfigEntry[]>({
        type: 'config_entries/get',
      });
      const musicAssistantEntries = entries.filter((entry) => entry.domain === 'music_assistant' && entry.state === 'loaded');
      const massQueueEntries = entries.filter((entry) => entry.domain === 'mass_queue' && entry.state === 'loaded');
      return musicAssistantEntries.length === 1 && massQueueEntries.length === 1 ? massQueueEntries[0].entry_id : null;
    } catch (e) {
      console.warn('Error discovering mass_queue config entry', e);
      return null;
    }
  }

  private async getCurrentQueueMediaItem(mediaPlayer: MediaPlayer): Promise<MusicAssistantQueueItem['media_item'] | null> {
    try {
      const ret = await this.hass.callWS<MusicAssistantQueueResponse>({
        type: 'call_service',
        domain: 'music_assistant',
        service: 'get_queue',
        target: { entity_id: mediaPlayer.id },
        return_response: true,
      });
      return ret.response[mediaPlayer.id]?.current_item?.media_item ?? null;
    } catch (e) {
      console.warn('Error getting current queue item', e);
      return null;
    }
  }

  async getCurrentQueueItemId(mediaPlayer: MediaPlayer): Promise<string | null> {
    if (!this.isMusicAssistantPlayer(mediaPlayer)) {
      return null;
    }
    try {
      const ret = await this.hass.callWS<MusicAssistantQueueResponse>({
        type: 'call_service',
        domain: 'music_assistant',
        service: 'get_queue',
        target: { entity_id: mediaPlayer.id },
        return_response: true,
      });
      return ret.response[mediaPlayer.id]?.current_item?.queue_item_id ?? null;
    } catch (e) {
      console.warn('Error getting current queue item id', e);
      return null;
    }
  }

  async getQueue(mediaPlayer: MediaPlayer): Promise<MediaPlayerItem[]> {
    try {
      return await this.getQueueNative(mediaPlayer);
    } catch (firstError) {
      // A transient failure or the queue changing between pages must not
      // drop straight to the mass_queue fallback: its cache caps at 500
      // items, so the queue would briefly show 500 and then jump to the
      // full count on the next refresh. Retry the native read once and
      // only fall back when it fails again (older HA/MA, or a player not
      // playing from a Music Assistant queue); the fallback also carries
      // the install message when the integration is missing.
      console.warn('Native Music Assistant queue read failed, retrying once', firstError);
      try {
        return await this.getQueueNative(mediaPlayer);
      } catch (e) {
        console.warn('Native Music Assistant queue read failed, falling back to mass_queue', e);
        return this.getQueueMassQueue(mediaPlayer);
      }
    }
  }

  /**
   * Read the whole queue through HA's built-in music_assistant.get_queue,
   * paging with limit/offset. mass_queue caps its cache at the first 500
   * items, so queues longer than that were truncated (and queue search
   * could not reach the rest); the native action has no such cap.
   */
  private async getQueueNative(mediaPlayer: MediaPlayer): Promise<MediaPlayerItem[]> {
    // One page covers most queues in a single atomic read; longer queues
    // page, and the caller only ever sees the complete result.
    const pageSize = 1000;
    const items: MediaPlayerItem[] = [];
    let queueId: string | undefined;
    for (let offset = 0; ; offset += pageSize) {
      const ret = await this.hass.callWS<MusicAssistantQueueResponse>({
        type: 'call_service',
        domain: 'music_assistant',
        service: 'get_queue',
        service_data: { limit: pageSize, offset },
        target: { entity_id: mediaPlayer.id },
        return_response: true,
      });
      const queue = ret.response?.[mediaPlayer.id];
      if (!queue || !Array.isArray(queue.queue_items)) {
        throw new Error('No queue_items in music_assistant.get_queue response');
      }
      // Each request resolves the player's current active queue; if it
      // changed between pages, abort rather than mixing two queues.
      if (queueId === undefined) {
        queueId = queue.queue_id;
      } else if (queue.queue_id !== queueId) {
        throw new Error('Music Assistant queue changed while paging');
      }
      items.push(...queue.queue_items.map((item) => this.mapNativeQueueItem(item)));
      if (queue.queue_items.length < pageSize || items.length >= queue.items) {
        return items;
      }
    }
  }

  private mapNativeQueueItem(item: MusicAssistantQueueItem): MediaPlayerItem {
    const mediaItem = item.media_item;
    return {
      // Queue item name is already "Artist - Title" for tracks.
      title: item.name || mediaItem?.name || '',
      media_content_id: mediaItem?.uri,
      media_content_type: mediaItem?.media_type || 'track',
      thumbnail: mediaItem?.image || mediaItem?.album?.image || undefined,
      queueItemId: item.queue_item_id,
    };
  }

  private async getQueueMassQueue(mediaPlayer: MediaPlayer): Promise<MediaPlayerItem[]> {
    try {
      const ret = await this.hass.callWS<MassQueueResponse>({
        type: 'call_service',
        domain: 'mass_queue',
        service: 'get_queue_items',
        service_data: {
          entity: mediaPlayer.id,
          limit_before: 5,
        },
        return_response: true,
      });
      const queueItems = ret.response[mediaPlayer.id];
      if (!Array.isArray(queueItems)) {
        return [];
      }
      return queueItems.map((item) => this.mapQueueItem(item));
    } catch (e) {
      const error = e as Error;
      if (error.message?.includes('mass_queue') || error.message?.includes('Service not found')) {
        throw new Error(MASS_QUEUE_NOT_INSTALLED);
      }
      throw e;
    }
  }

  private mapQueueItem(item: MassQueueItem): MediaPlayerItem {
    const artist = item.media_artist || '';
    const title = item.media_title || '';
    return {
      title: artist ? `${artist} - ${title}` : title,
      media_content_id: item.media_content_id,
      media_content_type: 'track',
      thumbnail: item.media_image || undefined,
      queueItemId: item.queue_item_id,
    };
  }

  async playQueueItem(mediaPlayer: MediaPlayer, queueItemId: string): Promise<void> {
    await this.hass.callService('mass_queue', 'play_queue_item', {
      entity: mediaPlayer.id,
      queue_item_id: queueItemId,
    });
  }

  async removeQueueItem(mediaPlayer: MediaPlayer, queueItemId: string): Promise<void> {
    await this.hass.callService('mass_queue', 'remove_queue_item', {
      entity: mediaPlayer.id,
      queue_item_id: queueItemId,
    });
  }

  async moveQueueItemNext(mediaPlayer: MediaPlayer, queueItemId: string): Promise<void> {
    await this.hass.callService('mass_queue', 'move_queue_item_next', {
      entity: mediaPlayer.id,
      queue_item_id: queueItemId,
    });
  }

  async playMedia(mediaPlayer: MediaPlayer, mediaId: string, enqueue?: EnqueueMode, radioMode?: boolean): Promise<void> {
    await this.hass.callService('music_assistant', 'play_media', {
      entity_id: mediaPlayer.id,
      media_id: [mediaId],
      ...(enqueue && { enqueue }),
      ...(radioMode && { radio_mode: true }),
    });
  }

  /**
   * Get collection items based on media type
   */
  clearCollectionCache(): void {
    this.collectionCache?.clear();
    // Invalidate writes from requests still in flight.
    collectionCacheEpoch++;
    collectionCacheGenerations.clear();
  }

  getCachedCollectionItems(uri: string, mediaType: MusicAssistantMediaType, massQueueConfigEntryId: string): MusicAssistantCollectionResult | undefined {
    return this.collectionCache?.get(`${massQueueConfigEntryId}|${mediaType}|${uri}`);
  }

  async getCollectionItems(
    uri: string,
    mediaType: MusicAssistantMediaType,
    massQueueConfigEntryId: string,
    refresh = false,
  ): Promise<MusicAssistantCollectionResult> {
    const cacheKey = `${massQueueConfigEntryId}|${mediaType}|${uri}`;
    const cached = mediaType === 'podcast' ? undefined : this.collectionCache?.get(cacheKey);
    if (cached && !refresh) {
      return cached;
    }
    const generation = (collectionCacheGenerations.get(cacheKey) ?? 0) + 1;
    collectionCacheGenerations.set(cacheKey, generation);
    const epoch = collectionCacheEpoch;
    const identity = mediaType === 'artist' ? getMusicAssistantItemIdentity(uri, mediaType) : undefined;
    let result: MusicAssistantCollectionResult | undefined;
    if (identity && (identity.provider === 'spotify' || identity.provider.startsWith('spotify--'))) {
      const tracks = await getSpotifyArtistTracks((data) => this.sendMassCommand(massQueueConfigEntryId, SPOTIFY_ARTIST_TRACKS_COMMAND, data, true), identity);
      if (tracks) {
        result = { items: this.transformResults({ tracks }, 'track'), truncated: false };
      }
    }
    result ??= await getMusicAssistantCollectionItems(this.hass, uri, mediaType, massQueueConfigEntryId);
    // Only the latest request for this key may populate the cache, so a slow
    // older response cannot overwrite a newer one.
    if (mediaType !== 'podcast' && epoch === collectionCacheEpoch && collectionCacheGenerations.get(cacheKey) === generation) {
      this.collectionCache?.set(cacheKey, result);
    }
    return result;
  }

  private async findRelatedEntityId(mediaPlayer: MediaPlayer, entityType: string, namePart: string): Promise<string | undefined> {
    const template = `{{ device_entities(device_id('${mediaPlayer.id}')) }}`;
    const entities = await this.renderTemplate<string[]>(template, []);
    const matching = entities
      .filter((id: string) => id.includes(entityType))
      .map((id) => this.hass.states[id])
      .filter(Boolean);
    return matching.find((e) => e?.entity_id?.toLowerCase().includes(namePart.toLowerCase()))?.entity_id;
  }

  private renderTemplate<T>(template: string, defaultValue: T): Promise<T> {
    return new Promise<T>((resolve) => {
      try {
        this.hass.connection
          .subscribeMessage<TemplateResult<T>>(
            (response) => {
              try {
                resolve(response.result);
              } catch {
                resolve(defaultValue);
              }
            },
            { type: 'render_template', template },
          )
          .then((unsub) => unsub());
      } catch {
        resolve(defaultValue);
      }
    });
  }

  /**
   * Send a command to Music Assistant via mass_queue.send_command
   */
  private async sendMassCommand<T = unknown>(
    massQueueConfigEntryId: string,
    command: string,
    data: Record<string, unknown> = {},
    returnResponse = false,
  ): Promise<T | undefined> {
    if (returnResponse) {
      const ret = await this.hass.callWS<{ response: { response?: T; result?: T } }>({
        type: 'call_service',
        domain: 'mass_queue',
        service: 'send_command',
        service_data: {
          command,
          data,
          config_entry_id: massQueueConfigEntryId,
        },
        return_response: true,
      });
      // mass_queue versions differ: older return {response: ...},
      // newer {result: ...}. Accept both.
      return ret.response.response ?? ret.response.result;
    }
    await this.hass.callService('mass_queue', 'send_command', {
      command,
      data,
      config_entry_id: massQueueConfigEntryId,
    });
    return undefined;
  }

  async addToFavorites(massQueueConfigEntryId: string, item: SearchResultItem): Promise<boolean> {
    const identity = getMusicAssistantItemIdentity(item.uri, item.mediaType);
    const favoriteItem = identity && identity.provider !== 'library' ? { ...identity, name: item.title, media_type: item.mediaType } : item.uri;
    try {
      await this.sendMassCommand(massQueueConfigEntryId, 'music/favorites/add_item', { item: favoriteItem });
      return true;
    } catch (e) {
      console.error('Failed to add to favorites:', e);
      return false;
    }
  }

  /**
   * Remove an item from favorites via Music Assistant API
   * Uses music/favorites/remove_item which requires media_type and library_item_id
   */
  async removeFromFavorites(
    massQueueConfigEntryId: string,
    uri: string,
    mediaType: MusicAssistantMediaType,
    itemId?: string,
    provider?: string,
  ): Promise<boolean> {
    try {
      const libraryItemId = await this.resolveLibraryItemId(massQueueConfigEntryId, uri, mediaType, itemId, provider);

      if (!libraryItemId) {
        console.error('Could not determine library item ID for unfavoriting');
        return false;
      }

      await this.sendMassCommand(massQueueConfigEntryId, 'music/favorites/remove_item', {
        media_type: mediaType,
        library_item_id: libraryItemId,
      });
      return true;
    } catch (e) {
      console.error('Failed to remove from favorites:', e);
      return false;
    }
  }

  /**
   * Add an item to the library via Music Assistant API
   */
  async addToLibrary(massQueueConfigEntryId: string, uri: string): Promise<boolean> {
    try {
      await this.sendMassCommand(massQueueConfigEntryId, 'music/library/add_item', { item: uri });
      return true;
    } catch (e) {
      console.error('Failed to add to library:', e);
      return false;
    }
  }

  /**
   * Remove an item from the library via Music Assistant API
   */
  async removeFromLibrary(
    massQueueConfigEntryId: string,
    uri: string,
    mediaType: MusicAssistantMediaType,
    itemId?: string,
    provider?: string,
  ): Promise<boolean> {
    try {
      const libraryItemId = await this.resolveLibraryItemId(massQueueConfigEntryId, uri, mediaType, itemId, provider);

      if (!libraryItemId) {
        console.error('Could not determine library item ID for removal');
        return false;
      }

      await this.sendMassCommand(massQueueConfigEntryId, 'music/library/remove_item', {
        media_type: mediaType,
        library_item_id: libraryItemId,
      });
      return true;
    } catch (e) {
      console.error('Failed to remove from library:', e);
      return false;
    }
  }

  /**
   * Resolve the library item ID from various sources
   */
  private async resolveLibraryItemId(
    massQueueConfigEntryId: string,
    uri: string,
    mediaType: MusicAssistantMediaType,
    itemId?: string,
    provider?: string,
  ): Promise<string | undefined> {
    if (provider === 'library' && itemId) {
      // Item is already a library item, use its item_id directly
      return itemId;
    }

    if (uri.startsWith(LIBRARY_URI_PREFIX)) {
      // Parse library item_id from URI like library://track/47
      return uri.split('/').pop();
    }

    const identity = itemId && provider ? { item_id: itemId, provider } : getMusicAssistantItemIdentity(uri, mediaType);
    if (identity) {
      // Look up the library version of this provider item
      const libraryItem = await this.sendMassCommand<{ item_id: string }>(
        massQueueConfigEntryId,
        'music/get_library_item',
        {
          media_type: mediaType,
          item_id: identity.item_id,
          provider_instance_id_or_domain: identity.provider,
        },
        true,
      );
      return libraryItem?.item_id ? String(libraryItem.item_id) : undefined;
    }

    return undefined;
  }
}
