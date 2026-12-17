import { HomeAssistant } from 'custom-card-helpers';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MusicAssistantService } from '../../src/services/music-assistant-service';
import { toggleMassItemProperty, toMediaPlayerItem } from '../../src/sections/search/search-utils';

const QUEUE_ENTRY = 'queue-entry';
const PROVIDER = 'spotify--test-instance';
const ARTIST_URI = `${PROVIDER}://artist/123`;

describe('Music Assistant provider search actions', () => {
  const callWS = vi.fn();
  const callService = vi.fn();
  const hass: HomeAssistant = Object.create(null);
  hass.callWS = callWS;
  hass.callService = callService;
  const service = new MusicAssistantService(hass);

  beforeEach(() => {
    service.clearCollectionCache();
    vi.resetAllMocks();
  });

  it('adds a provider artist to favourites by item identity without changing its playback URI', async () => {
    callWS.mockResolvedValue({
      response: { artists: [{ name: 'Eagles', media_type: 'artist', uri: ARTIST_URI, favorite: false }] },
    });
    const [artist] = await service.search('mass-entry', 'Eagles', 'artist');

    expect(await toggleMassItemProperty(service, QUEUE_ENTRY, artist, 'favorite')).toBe(true);
    expect(callService).toHaveBeenCalledWith('mass_queue', 'send_command', {
      config_entry_id: QUEUE_ENTRY,
      command: 'music/favorites/add_item',
      data: { item: { name: 'Eagles', media_type: 'artist', provider: PROVIDER, item_id: '123' } },
    });
    expect(toMediaPlayerItem(artist).media_content_id).toBe(ARTIST_URI);
  });

  it('keeps sending a library URI when favouriting a library item', async () => {
    const uri = 'library://artist/12';
    expect(await toggleMassItemProperty(service, QUEUE_ENTRY, { uri, title: 'Eagles', mediaType: 'artist' }, 'favorite')).toBe(true);
    expect(callService).toHaveBeenCalledWith('mass_queue', 'send_command', {
      config_entry_id: QUEUE_ENTRY,
      command: 'music/favorites/add_item',
      data: { item: uri },
    });
  });

  it('can unfavourite a provider search result after resolving its library ID', async () => {
    callWS.mockResolvedValue({ response: { response: { item_id: '12' } } });

    expect(await toggleMassItemProperty(service, QUEUE_ENTRY, { uri: ARTIST_URI, title: 'Eagles', mediaType: 'artist', favorite: true }, 'favorite')).toBe(
      true,
    );
    expect(callWS).toHaveBeenCalledWith({
      type: 'call_service',
      domain: 'mass_queue',
      service: 'send_command',
      return_response: true,
      service_data: {
        config_entry_id: QUEUE_ENTRY,
        command: 'music/get_library_item',
        data: { media_type: 'artist', provider_instance_id_or_domain: PROVIDER, item_id: '123' },
      },
    });
    expect(callService).toHaveBeenCalledWith('mass_queue', 'send_command', {
      config_entry_id: QUEUE_ENTRY,
      command: 'music/favorites/remove_item',
      data: { media_type: 'artist', library_item_id: '12' },
    });
  });

  it('browses Spotify artist top tracks with the originating provider instance', async () => {
    const trackUri = `${PROVIDER}://track/456`;
    callWS.mockResolvedValue({
      response: {
        response: [
          {
            name: 'Song',
            uri: trackUri,
            artists: [{ name: 'Eagles' }],
            metadata: { images: [{ path: '/local/image', remotely_accessible: false }] },
            album: { name: 'Album', metadata: { images: [{ path: 'https://example.com/album.jpg', remotely_accessible: true }] } },
          },
        ],
      },
    });

    expect(await service.getCollectionItems(ARTIST_URI, 'artist', QUEUE_ENTRY)).toEqual({
      items: [
        expect.objectContaining({ title: 'Eagles - Song', subtitle: '(Album)', mediaType: 'track', uri: trackUri, imageUrl: 'https://example.com/album.jpg' }),
      ],
      truncated: false,
    });
    expect(callWS).toHaveBeenCalledExactlyOnceWith({
      type: 'call_service',
      domain: 'mass_queue',
      service: 'send_command',
      return_response: true,
      service_data: {
        config_entry_id: QUEUE_ENTRY,
        command: 'music/artists/top_tracks',
        data: { provider_instance_id_or_domain: PROVIDER, item_id: '123' },
      },
    });
  });

  it('falls back to the existing artist service when the server does not support top tracks', async () => {
    callWS.mockRejectedValueOnce({ message: 'Invalid command: music/artists/top_tracks' }).mockResolvedValueOnce({ response: { tracks: [] } });
    expect(await service.getCollectionItems(ARTIST_URI, 'artist', QUEUE_ENTRY)).toEqual({ items: [], truncated: false });
    expect(callWS).toHaveBeenLastCalledWith({
      type: 'call_service',
      domain: 'mass_queue',
      service: 'get_artist_tracks',
      service_data: { uri: ARTIST_URI, config_entry_id: QUEUE_ENTRY },
      return_response: true,
    });
  });

  it('preserves the existing library artist browse request', async () => {
    const uri = 'library://artist/12';
    callWS.mockResolvedValue({ response: { tracks: [] } });
    expect(await service.getCollectionItems(uri, 'artist', QUEUE_ENTRY)).toEqual({ items: [], truncated: false });
    expect(callWS).toHaveBeenCalledWith({
      type: 'call_service',
      domain: 'mass_queue',
      service: 'get_artist_tracks',
      service_data: { uri, config_entry_id: QUEUE_ENTRY },
      return_response: true,
    });
  });
});
