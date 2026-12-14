import { HomeAssistant } from 'custom-card-helpers';
import {
  MusicAssistantCollectionItem,
  MusicAssistantCollectionResponse,
  MusicAssistantMediaType,
  MusicAssistantSearchResult,
  SearchResultItem,
} from '../sections/search/search.types';
import { resolveMusicAssistantProvider } from '../utils/music-assistant-uri';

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
): Promise<SearchResultItem[]> {
  const service = mediaType === 'podcast' ? 'get_podcast_episodes' : `get_${mediaType}_tracks`;
  try {
    const { response } = await hass.callWS<{ response: MusicAssistantCollectionResponse }>({
      type: 'call_service',
      domain: 'mass_queue',
      service,
      service_data: { uri, config_entry_id: configEntryId },
      return_response: true,
    });
    return transformCollectionItems(response, mediaType);
  } catch (e) {
    console.error(`Failed to get collection items (${service}):`, e);
    throw e;
  }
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
    favorite: item.favorite,
    displayProvider: resolveMusicAssistantProvider({ uri: item.media_content_id }),
  };
}
