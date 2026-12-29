import { HomeAssistant } from 'custom-card-helpers';
import {
  MusicAssistantCollectionItem,
  MusicAssistantCollectionResponse,
  MusicAssistantCollectionResult,
  MusicAssistantMediaType,
  MusicAssistantSearchResult,
  SearchResultItem,
} from '../sections/search/search.types';
import { getMusicAssistantItemIdentity, resolveMusicAssistantProvider } from '../utils/music-assistant-uri';

/** mass_queue returns at most this many collection tracks per call. */
export const COLLECTION_PAGE_SIZE = 500;
const MAX_COLLECTION_PAGES = 20;

const COLLECTION_TRACKS_COMMAND: Partial<Record<MusicAssistantMediaType, string>> = {
  album: 'music/albums/album_tracks',
  playlist: 'music/playlists/playlist_tracks',
};

type RawCollectionTrack = {
  name: string;
  uri: string;
  favorite?: boolean | null;
  artists?: { name: string }[];
  album?: { name?: string } & TrackMetadata;
} & TrackMetadata;

export const SPOTIFY_ARTIST_TRACKS_COMMAND = 'music/artists/top_tracks';

type TrackMetadata = { metadata?: { images?: { path: string; remotely_accessible: boolean }[] } };
type SpotifyArtistTrack = MusicAssistantSearchResult & TrackMetadata & { album?: TrackMetadata };

export async function getSpotifyArtistTracks(
  sendCommand: (data: { provider_instance_id_or_domain: string; item_id: string }) => Promise<SpotifyArtistTrack[] | undefined>,
  { provider, item_id }: { provider: string; item_id: string },
): Promise<MusicAssistantSearchResult[] | undefined> {
  try {
    const tracks = await sendCommand({ provider_instance_id_or_domain: provider, item_id });
    if (!Array.isArray(tracks)) {
      throw new Error('Invalid Spotify artist tracks response');
    }
    return tracks.map((track) => ({
      ...track,
      image: track.image ?? remoteImage(track) ?? remoteImage(track.album),
    }));
  } catch (error) {
    if ((error as { message?: string })?.message?.includes(`Invalid command: ${SPOTIFY_ARTIST_TRACKS_COMMAND}`)) {
      return undefined;
    }
    throw error;
  }
}

function remoteImage(item?: TrackMetadata): string | undefined {
  return item?.metadata?.images?.find((image) => image.remotely_accessible)?.path;
}

export async function getMusicAssistantCollectionItems(
  hass: HomeAssistant,
  uri: string,
  mediaType: MusicAssistantMediaType,
  configEntryId: string,
): Promise<MusicAssistantCollectionResult> {
  const service = mediaType === 'podcast' ? 'get_podcast_episodes' : `get_${mediaType}_tracks`;
  let items: SearchResultItem[];
  try {
    const { response } = await hass.callWS<{ response: MusicAssistantCollectionResponse }>({
      type: 'call_service',
      domain: 'mass_queue',
      service,
      service_data: { uri, config_entry_id: configEntryId },
      return_response: true,
    });
    items = transformCollectionItems(response, mediaType);
  } catch (e) {
    console.error(`Failed to get collection items (${service}):`, e);
    throw e;
  }
  if (items.length !== COLLECTION_PAGE_SIZE) {
    // Fewer than a page is complete, and more than a page means mass_queue
    // already returned the whole collection; only exactly one page can be
    // its capped first page.
    return { items, truncated: false };
  }
  // mass_queue caps album/playlist tracks at one page with no way to ask for
  // the rest, so fetch the remaining pages straight from Music Assistant.
  const command = COLLECTION_TRACKS_COMMAND[mediaType];
  const identity = command ? getMusicAssistantItemIdentity(uri, mediaType) : undefined;
  if (!command || !identity) {
    return { items, truncated: true };
  }
  try {
    for (let page = 1; page < MAX_COLLECTION_PAGES; page++) {
      const tracks = await fetchCollectionPage(hass, command, identity, configEntryId, page * COLLECTION_PAGE_SIZE);
      if (!tracks.length) {
        return { items, truncated: false };
      }
      if (tracks.every((track, index) => track.uri === items[index]?.uri)) {
        // The whole page repeats the first page: the server ignored offset
        // (older Music Assistant) and the list is capped. A single repeated
        // track at the page boundary is legitimate and must not trigger this.
        return { items, truncated: true };
      }
      items = [...items, ...tracks];
      if (tracks.length < COLLECTION_PAGE_SIZE) {
        return { items, truncated: false };
      }
    }
    return { items, truncated: true };
  } catch (e) {
    console.warn('Failed to fetch the rest of the collection, showing the first page:', e);
    return { items, truncated: true };
  }
}

async function fetchCollectionPage(
  hass: HomeAssistant,
  command: string,
  identity: { provider: string; item_id: string },
  configEntryId: string,
  offset: number,
): Promise<SearchResultItem[]> {
  let response: { response?: RawCollectionTrack[]; result?: RawCollectionTrack[] } | null;
  try {
    ({ response } = await hass.callWS<{ response: typeof response }>({
      type: 'call_service',
      domain: 'mass_queue',
      service: 'send_command',
      service_data: {
        command,
        data: {
          item_id: identity.item_id,
          provider_instance_id_or_domain: identity.provider,
          limit: COLLECTION_PAGE_SIZE,
          offset,
        },
        config_entry_id: configEntryId,
      },
      return_response: true,
    }));
  } catch (e) {
    // mass_queue 1.0 returns None for an empty page — what a collection
    // of exactly 500/1000/... tracks produces past its last track — and
    // Home Assistant rejects a non-dictionary service response, so the
    // empty page arrives as this specific error instead of a response.
    // That means the collection is complete, not truncated.
    if (isEmptyPageError(e)) {
      return [];
    }
    throw e;
  }
  // Older mass_queue versions return {response: ...}, newer {result: ...}.
  if (response == null) {
    return [];
  }
  const tracks = response.response ?? response.result;
  if (!Array.isArray(tracks)) {
    throw new Error(`Invalid ${command} response`);
  }
  return tracks.map(transformRawCollectionTrack);
}

function isEmptyPageError(e: unknown): boolean {
  const error = e as {
    message?: string;
    translation_key?: string;
    translation_placeholders?: { response_data_type?: string };
  };
  const message = error?.message ?? '';
  if (!message.includes('NoneType') && !error?.translation_placeholders?.response_data_type?.includes('NoneType')) {
    return false;
  }
  // Current Home Assistant raises the structured (misspelled)
  // service_reponse_invalid error; older versions used plain text.
  return (
    error.translation_key === 'service_reponse_invalid' ||
    message.includes("Service response data expected a dictionary, was <class 'NoneType'>") ||
    message.includes('expected a dictionary, but got')
  );
}

function transformRawCollectionTrack(track: RawCollectionTrack): SearchResultItem {
  const artist = track.artists
    ?.map((item) => item.name)
    .filter(Boolean)
    .join(', ');
  return {
    title: artist ? `${artist} - ${track.name}` : track.name,
    subtitle: track.album?.name || undefined,
    uri: track.uri,
    mediaType: 'track',
    imageUrl: remoteImage(track) ?? remoteImage(track.album),
    favorite: track.favorite ?? false,
    displayProvider: resolveMusicAssistantProvider({ uri: track.uri }),
  };
}

function transformCollectionItems(response: MusicAssistantCollectionResponse, mediaType: MusicAssistantMediaType): SearchResultItem[] {
  const items = mediaType === 'podcast' ? response.episodes : response.tracks;
  if (!Array.isArray(items)) {
    throw new Error(`Invalid ${mediaType} collection response`);
  }
  return items.map((item) => transformCollectionItem(item, mediaType === 'podcast' ? 'podcast_episode' : 'track'));
}

function transformCollectionItem(item: MusicAssistantCollectionItem, mediaType: MusicAssistantMediaType): SearchResultItem {
  return {
    title: item.media_artist ? `${item.media_artist} - ${item.media_title}` : item.media_title,
    subtitle: (mediaType === 'podcast_episode' ? item.release_date : item.media_album_name) || undefined,
    uri: item.media_content_id,
    mediaType,
    imageUrl: item.media_image || undefined,
    favorite: item.favorite ?? false,
    displayProvider: resolveMusicAssistantProvider({ uri: item.media_content_id }),
  };
}
