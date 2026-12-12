import { HomeAssistant } from 'custom-card-helpers';
import { CardConfig, MediaPlayerItem } from '../types';
import { MediaPlayer } from '../model/media-player';
import { stringContainsAnyItemInArray } from '../utils/media-browse-utils';
import { customEvent } from '../utils/utils';
import { HASS_MORE_INFO } from '../constants';
import { browseMediaPlayer } from '../upstream/data/media-player';
import { MusicAssistantService } from './music-assistant-service';

export default class MediaBrowseService {
  private hass: HomeAssistant;
  private config: CardConfig;
  private musicAssistantService: MusicAssistantService;
  private massConfigEntryId: string | null = null;
  private massConfigDiscoveryDone = false;

  constructor(hass: HomeAssistant, config: CardConfig) {
    this.hass = hass;
    this.config = config;
    this.musicAssistantService = new MusicAssistantService(hass);
  }

  private isMusicAssistant(player: MediaPlayer): boolean {
    return player.attributes.platform === 'music_assistant';
  }

  private async getMassConfigEntryId(): Promise<string | null> {
    if (!this.massConfigDiscoveryDone) {
      this.massConfigEntryId = await this.musicAssistantService.discoverConfigEntryId();
      this.massConfigDiscoveryDone = true;
    }
    return this.massConfigEntryId;
  }

  async getFavorites(player: MediaPlayer): Promise<MediaPlayerItem[]> {
    if (!player) {
      return [];
    }

    let favorites: MediaPlayerItem[];

    // For Music Assistant players, use the Music Assistant library
    if (this.isMusicAssistant(player)) {
      favorites = await this.getMusicAssistantFavorites();
    } else {
      favorites = await this.getFavoritesForPlayer(player);
      favorites = favorites.flatMap((f) => f);
      favorites = this.removeDuplicates(favorites);
      favorites = favorites.length ? favorites : this.getFavoritesFromStates(player);
    }

    const exclude = this.config.mediaBrowser?.favorites?.exclude ?? [];
    return favorites.filter((item) => {
      const titleNotIgnored = !stringContainsAnyItemInArray(exclude, item.title);
      const contentIdNotIgnored = !stringContainsAnyItemInArray(exclude, item.media_content_id ?? '');
      return titleNotIgnored && contentIdNotIgnored;
    });
  }

  private async getMusicAssistantFavorites(): Promise<MediaPlayerItem[]> {
    const configEntryId = await this.getMassConfigEntryId();
    if (!configEntryId) {
      console.warn('Music Assistant config entry not found');
      return [];
    }
    return this.musicAssistantService.getFavorites(configEntryId);
  }

  private removeDuplicates(items: MediaPlayerItem[]) {
    const seen = new Set<string>();
    return items.filter((item) => {
      const key = item.media_content_id || item.title;
      if (!key || seen.has(key)) {
        return false;
      }
      seen.add(key);
      return true;
    });
  }

  private async getFavoritesForPlayer(player: MediaPlayer) {
    const mediaRoot = await browseMediaPlayer(this.hass, player.id);
    const favoritesStr = 'favorites';
    const favoritesDir = mediaRoot.children?.find(
      (child) =>
        child.media_content_type?.toLowerCase() === favoritesStr ||
        child.media_content_id?.toLowerCase() === favoritesStr ||
        child.title.toLowerCase() === favoritesStr,
    );
    if (!favoritesDir) {
      return [];
    }
    const favorites: MediaPlayerItem[] = [];
    await this.browseDir(player, favoritesDir, favorites);
    return favorites;
  }

  private async browseDir(player: MediaPlayer, favoritesDir: MediaPlayerItem, favorites: MediaPlayerItem[]) {
    const dir = await browseMediaPlayer(this.hass, player.id, favoritesDir.media_content_id, favoritesDir.media_content_type);
    for (const child of dir.children ?? []) {
      if (child.can_play) {
        favorites.push({ ...child, favoriteType: dir.title });
      } else if (child.can_expand) {
        await this.browseDir(player, child, favorites);
      }
    }
  }

  private getFavoritesFromStates(mediaPlayer: MediaPlayer) {
    const titles = mediaPlayer.attributes.source_list ?? [];
    return titles.map((title: string) => ({ title }));
  }

  /**
   * Sonos favorites are not expandable (can_expand false, opaque FV: ids), so a
   * favorite playlist cannot be browsed directly. If it is a Spotify playlist,
   * find the same playlist in the Spotify browse tree by title, which is expandable.
   */
  async findSpotifyPlaylist(player: MediaPlayer, title: string): Promise<MediaPlayerItem | null> {
    try {
      const root = await browseMediaPlayer(this.hass, player.id);
      const spotifyApp = root.children?.find((child) => child.media_content_type === 'spotify://library');
      if (!spotifyApp) {
        return null;
      }
      const library = await browseMediaPlayer(this.hass, player.id, spotifyApp.media_content_id, spotifyApp.media_content_type);
      const playlistsDir = library.children?.find((child) => child.media_content_type?.includes('current_user_playlists'));
      if (!playlistsDir) {
        return null;
      }
      const playlists = await browseMediaPlayer(this.hass, player.id, playlistsDir.media_content_id, playlistsDir.media_content_type);
      return playlists.children?.find((child) => child.title === title && child.can_expand) ?? null;
    } catch (e) {
      console.warn('Failed to find Spotify playlist for favorite:', e);
      return null;
    }
  }

  public showBrowseMedia(activePlayer: MediaPlayer, element: HTMLElement) {
    const detail = {
      entityId: activePlayer.id,
      view: 'info',
    };
    element.dispatchEvent(customEvent(HASS_MORE_INFO, detail));
  }
}
