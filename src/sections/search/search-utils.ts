import { mdiAccount, mdiAlbum, mdiMusic, mdiPlaylistMusic, mdiPodcast, mdiRadio } from '@mdi/js';
import { LibraryFilter, MusicAssistantMediaType, SearchConfig, SearchMediaType, SearchResultItem, SearchState, SearchViewMode } from './search.types';
import { MediaPlayerItem } from '../../types';
import type { MusicAssistantService } from '../../services/music-assistant-service';

const LOCAL_STORAGE_KEY = 'sonos-search-state';

const MEDIA_TYPE_ICONS: Record<string, string> = {
  album: mdiAlbum,
  artist: mdiAccount,
  playlist: mdiPlaylistMusic,
  radio: mdiRadio,
  track: mdiMusic,
  podcast: mdiPodcast,
  podcast_episode: mdiPodcast,
};

export function getMediaTypeIcon(mediaType: MusicAssistantMediaType): string {
  return MEDIA_TYPE_ICONS[mediaType] ?? mdiMusic;
}

const PROVIDER_LABELS: Record<string, string> = {
  amazon_music: 'Amazon Music',
  apple_music: 'Apple Music',
  audible: 'Audible',
  audiobookshelf: 'Audiobookshelf',
  bandcamp: 'Bandcamp',
  bbc_sounds: 'BBC Sounds',
  deezer: 'Deezer',
  emby: 'Emby',
  filesystem: 'Files',
  filesystem_google_drive: 'Google Drive',
  filesystem_local: 'Files',
  filesystem_nfs: 'Files',
  filesystem_onedrive: 'OneDrive',
  filesystem_smb: 'Files',
  ibroadcast: 'iBroadcast',
  internet_archive: 'Internet Archive',
  itunes_podcasts: 'Apple Podcasts',
  jellyfin: 'Jellyfin',
  library: 'Library',
  opensubsonic: 'OpenSubsonic',
  plex: 'Plex',
  pocketcasts: 'Pocket Casts',
  podcastfeed: 'Podcast Feed',
  qobuz: 'Qobuz',
  radiobrowser: 'Radio Browser',
  radioparadise: 'Radio Paradise',
  somafm: 'SomaFM',
  soundcloud: 'SoundCloud',
  spotify: 'Spotify',
  sverigesradio: 'Sveriges Radio',
  tidal: 'Tidal',
  tunein: 'TuneIn',
  yandex_music: 'Yandex Music',
  yousee: 'YouSee Musik',
  ytmusic: 'YouTube Music',
};

// Music Assistant reports the provider as a domain, sometimes with an
// instance suffix (e.g. "spotify--a1b2"). Show a readable name.
export function providerLabel(provider?: string): string | undefined {
  if (!provider) {
    return undefined;
  }
  const domain = provider.split('--')[0];
  return PROVIDER_LABELS[domain] ?? domain.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function toMediaPlayerItem(item: SearchResultItem): MediaPlayerItem {
  return {
    title: item.subtitle ? `${item.title} ${item.subtitle}` : item.title,
    media_content_id: item.uri,
    media_content_type: item.mediaType,
    thumbnail: item.imageUrl,
  };
}

export function getSearchTypeLabels(mediaTypes: Set<SearchMediaType>): string {
  if (mediaTypes.size === 0) {
    return 'all';
  }
  const labelMap: Record<string, string> = {
    track: 'tracks',
    artist: 'artists',
    album: 'albums',
    playlist: 'playlists',
    radio: 'radio',
    podcast: 'podcasts',
  };
  return Array.from(mediaTypes)
    .map((t) => labelMap[t])
    .filter(Boolean)
    .join(', ');
}

export function saveSearchState(mediaTypes: Set<SearchMediaType>, searchText: string, libraryFilter: LibraryFilter, viewMode?: SearchViewMode): void {
  const state: SearchState = {
    mediaTypes: Array.from(mediaTypes),
    searchText,
    libraryFilter,
    viewMode,
  };
  localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state));
}

export function restoreSearchState(): { mediaTypes: Set<SearchMediaType>; searchText: string; libraryFilter: LibraryFilter; viewMode?: SearchViewMode } {
  try {
    const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (saved) {
      const state: SearchState = JSON.parse(saved);
      return {
        mediaTypes: state.mediaTypes ? new Set(state.mediaTypes) : new Set(),
        searchText: state.searchText ?? '',
        libraryFilter: state.libraryFilter ?? 'all',
        viewMode: state.viewMode,
      };
    }
  } catch {
    /* ignore parse errors */
  }
  return { mediaTypes: new Set(['track']), searchText: '', libraryFilter: 'all' };
}

export function cycleLibraryFilter(current: LibraryFilter): LibraryFilter {
  if (current === 'all') {
    return 'library';
  }
  return current === 'library' ? 'non-library' : 'all';
}

export async function toggleMassItemProperty(
  svc: MusicAssistantService,
  configEntryId: string,
  item: SearchResultItem,
  kind: 'favorite' | 'library',
): Promise<boolean> {
  const currentValue = kind === 'favorite' ? item.favorite : item.inLibrary;
  if (currentValue) {
    return kind === 'favorite'
      ? svc.removeFromFavorites(configEntryId, item.uri, item.mediaType, item.itemId, item.provider)
      : svc.removeFromLibrary(configEntryId, item.uri, item.mediaType, item.itemId, item.provider);
  }
  return kind === 'favorite' ? svc.addToFavorites(configEntryId, item) : svc.addToLibrary(configEntryId, item.uri);
}

const ALL_SEARCH_TYPES: SearchMediaType[] = ['track', 'artist', 'album', 'playlist', 'radio', 'podcast'];

// The media types the search section may show and search, from the
// showOnlyMediaTypes whitelist. Unknown values are ignored, and an
// empty or all-invalid list means no restriction.
export function getAllowedMediaTypes(config: SearchConfig): SearchMediaType[] {
  const allowed = [...new Set((config.showOnlyMediaTypes ?? []).filter((type) => ALL_SEARCH_TYPES.includes(type)))];
  return allowed.length > 0 ? allowed : ALL_SEARCH_TYPES;
}

export async function performMassSearch(
  svc: MusicAssistantService,
  configEntryId: string,
  searchText: string,
  mediaTypes: Set<SearchMediaType>,
  libraryFilter: LibraryFilter,
  searchLimit: number,
  allowedTypes: SearchMediaType[] = ALL_SEARCH_TYPES,
): Promise<SearchResultItem[]> {
  const selected = Array.from(mediaTypes).filter((type) => allowedTypes.includes(type));
  const typesToSearch = selected.length > 0 ? selected : allowedTypes;
  return svc.searchMultipleTypes(configEntryId, searchText.trim(), typesToSearch, searchLimit, libraryFilter);
}
