import { HomeAssistant } from 'custom-card-helpers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MusicAssistantService } from '../../src/services/music-assistant-service';
import { MediaPlayer } from '../../src/model/media-player';
import { performMassSearch, toMediaPlayerItem } from '../../src/sections/search/search-utils';

const PODCAST_URI = 'library://podcast/12';
const EPISODE_URI = 'podcast-provider://podcast_episode/34';
const PODCAST = { name: 'Example podcast', uri: PODCAST_URI, item_id: '12', provider: 'library', favorite: true, image: { path: '/podcast.jpg' } };

describe('Music Assistant podcasts', () => {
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

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('includes podcast shows in default favorites with their type, image, and playable URI', async () => {
    callWS.mockImplementation(async (request) => ({
      response: { items: request.service_data.media_type === 'podcast' ? [PODCAST] : [] },
    }));

    expect(await service.getFavorites('mass-entry')).toEqual([
      {
        title: PODCAST.name,
        media_content_id: PODCAST_URI,
        media_content_type: 'podcast',
        thumbnail: '/podcast.jpg',
        can_play: true,
        can_expand: false,
        favoriteType: 'Podcasts',
      },
    ]);
    expect(callWS).toHaveBeenCalledWith(
      expect.objectContaining({ service: 'get_library', service_data: { config_entry_id: 'mass-entry', favorite: true, media_type: 'podcast', limit: 0 } }),
    );
  });

  it('searches podcasts and transforms the podcasts response', async () => {
    callWS.mockResolvedValue({ response: { podcasts: [PODCAST] } });

    expect(await service.search('mass-entry', 'Example', 'podcast')).toEqual([
      {
        title: PODCAST.name,
        subtitle: undefined,
        uri: PODCAST_URI,
        mediaType: 'podcast',
        imageUrl: '/podcast.jpg',
        favorite: true,
        inLibrary: true,
        itemId: '12',
        provider: 'library',
        displayProvider: undefined,
      },
    ]);
    expect(callWS).toHaveBeenCalledWith(
      expect.objectContaining({ service: 'search', service_data: { config_entry_id: 'mass-entry', name: 'Example', media_type: ['podcast'], limit: 50 } }),
    );
  });

  it('includes podcasts when searching all types', async () => {
    callWS.mockResolvedValue({ response: {} });
    await performMassSearch(service, 'mass-entry', 'Example', new Set(), 'all', 25);
    expect(callWS.mock.calls.map(([request]) => request.service_data.media_type)).toEqual([
      ['track'],
      ['artist'],
      ['album'],
      ['playlist'],
      ['radio'],
      ['podcast'],
    ]);
  });

  it('loads episodes using the mass_queue episode response and preserves episode metadata', async () => {
    callWS.mockResolvedValue({
      response: {
        episodes: [{ media_title: 'Episode 34', media_content_id: EPISODE_URI, media_image: '/episode.jpg', release_date: '2026-11-26', favorite: false }],
      },
    });

    const { items: episodes, truncated } = await service.getCollectionItems(PODCAST_URI, 'podcast', 'queue-entry');
    expect(truncated).toBe(false);
    expect(episodes).toEqual([
      {
        title: 'Episode 34',
        subtitle: '2026-11-26',
        uri: EPISODE_URI,
        mediaType: 'podcast_episode',
        imageUrl: '/episode.jpg',
        favorite: false,
        displayProvider: 'podcast-provider',
      },
    ]);
    expect(toMediaPlayerItem(episodes[0])).toEqual({
      title: 'Episode 34 2026-11-26',
      media_content_id: EPISODE_URI,
      media_content_type: 'podcast_episode',
      thumbnail: '/episode.jpg',
    });
    expect(callWS).toHaveBeenCalledWith({
      type: 'call_service',
      domain: 'mass_queue',
      service: 'get_podcast_episodes',
      service_data: { uri: PODCAST_URI, config_entry_id: 'queue-entry' },
      return_response: true,
    });
  });

  it('reports invalid episode responses rather than silently returning no episodes', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    callWS.mockResolvedValue({ response: { tracks: [] } });
    await expect(service.getCollectionItems(PODCAST_URI, 'podcast', 'queue-entry')).rejects.toThrow('Invalid podcast collection response');
    expect(console.error).toHaveBeenCalled();
  });

  it('keeps existing album collection requests and track formatting unchanged', async () => {
    callWS.mockResolvedValue({
      response: { tracks: [{ media_title: 'Song', media_artist: 'Artist', media_album_name: 'Album', media_content_id: 'library://track/1' }] },
    });
    expect(await service.getCollectionItems('library://album/1', 'album', 'queue-entry')).toEqual({
      items: [{ title: 'Artist - Song', subtitle: 'Album', uri: 'library://track/1', mediaType: 'track', imageUrl: undefined, favorite: false }],
      truncated: false,
    });
    expect(callWS).toHaveBeenCalledWith(expect.objectContaining({ service: 'get_album_tracks' }));
  });

  it('caches collection items for instant reopen and refetches on refresh', async () => {
    callWS.mockResolvedValue({
      response: { tracks: [{ media_title: 'Song', media_artist: 'Artist', media_content_id: 'library://track/1' }] },
    });
    const first = await service.getCollectionItems('library://playlist/1', 'playlist', 'queue-entry');
    expect(service.getCachedCollectionItems('library://playlist/1', 'playlist', 'queue-entry')).toEqual(first);
    expect(await service.getCollectionItems('library://playlist/1', 'playlist', 'queue-entry')).toEqual(first);
    expect(callWS).toHaveBeenCalledTimes(1);
    await service.getCollectionItems('library://playlist/1', 'playlist', 'queue-entry', true);
    expect(callWS).toHaveBeenCalledTimes(2);
  });

  it.each(['response', 'result'])('fetches playlist tracks past the 500 mass_queue cap via send_command offset pages (%s)', async (key) => {
    const firstPage = Array.from({ length: 500 }, (_, index) => ({
      media_title: `Song ${index + 1}`,
      media_artist: 'Artist',
      media_album_name: 'Album',
      media_content_id: `spotify--x://track/${index + 1}`,
      favorite: false,
    }));
    const rest = Array.from({ length: 231 }, (_, index) => ({
      name: `Song ${501 + index}`,
      uri: `spotify--x://track/${501 + index}`,
      favorite: null,
      artists: [{ name: 'Artist' }, { name: 'Guest' }],
      album: { name: 'Album', metadata: { images: [{ path: 'https://example.com/a.jpg', remotely_accessible: true }] } },
      metadata: { images: [] },
    }));
    callWS.mockImplementation(async (request) => (request.service === 'send_command' ? { response: { [key]: rest } } : { response: { tracks: firstPage } }));

    const result = await service.getCollectionItems('spotify--x://playlist/abc', 'playlist', 'queue-entry');

    expect(result.truncated).toBe(false);
    expect(result.items).toHaveLength(731);
    expect(result.items[500]).toEqual({
      title: 'Artist, Guest - Song 501',
      subtitle: 'Album',
      uri: 'spotify--x://track/501',
      mediaType: 'track',
      imageUrl: 'https://example.com/a.jpg',
      favorite: false,
      displayProvider: 'spotify--x',
    });
    expect(result.items[730].title).toBe('Artist, Guest - Song 731');
    expect(callWS).toHaveBeenLastCalledWith({
      type: 'call_service',
      domain: 'mass_queue',
      service: 'send_command',
      service_data: {
        command: 'music/playlists/playlist_tracks',
        data: { item_id: 'abc', provider_instance_id_or_domain: 'spotify--x', limit: 500, offset: 500 },
        config_entry_id: 'queue-entry',
      },
      return_response: true,
    });
  });

  it.each([
    ['playlist', null],
    ['album', { result: [] }],
    ['playlist', { response: [] }],
  ] as const)('treats an empty page past exactly 500 tracks as complete (%s, %j)', async (mediaType, page) => {
    const firstPage = Array.from({ length: 500 }, (_, index) => ({
      media_title: `Song ${index + 1}`,
      media_content_id: `spotify--x://track/${index + 1}`,
    }));
    callWS.mockImplementation(async (request) => (request.service === 'send_command' ? { response: page } : { response: { tracks: firstPage } }));

    const result = await service.getCollectionItems(`spotify--x://${mediaType}/exact`, mediaType, 'queue-entry');

    expect(result.items).toHaveLength(500);
    expect(result.truncated).toBe(false);
  });

  it('treats the NoneType response error past exactly 1000 tracks as complete', async () => {
    // mass_queue 1.0 returns None for the empty page at offset 1000 and
    // Home Assistant rejects it, so it arrives as this WebSocket error.
    const page = (start: number) =>
      Array.from({ length: 500 }, (_, index) => ({
        media_title: `Song ${start + index}`,
        media_content_id: `spotify--x://track/${start + index}`,
        name: `Song ${start + index}`,
        uri: `spotify--x://track/${start + index}`,
      }));
    callWS.mockImplementation(async (request) => {
      if (request.service !== 'send_command') {
        return { response: { tracks: page(1) } };
      }
      if (request.service_data.data.offset === 500) {
        return { response: { result: page(501) } };
      }
      throw new Error("Service response data expected a dictionary, was <class 'NoneType'>");
    });

    const result = await service.getCollectionItems('spotify--x://playlist/exact1000', 'playlist', 'queue-entry');

    expect(result.items).toHaveLength(1000);
    expect(result.items[999].uri).toBe('spotify--x://track/1000');
    expect(result.truncated).toBe(false);
  });

  it('treats the structured NoneType response error past exactly 500 tracks as complete', async () => {
    const firstPage = Array.from({ length: 500 }, (_, index) => ({
      media_title: `Song ${index + 1}`,
      media_content_id: `spotify--x://track/${index + 1}`,
    }));
    callWS.mockImplementation(async (request) => {
      if (request.service !== 'send_command') {
        return { response: { tracks: firstPage } };
      }
      throw {
        code: 'service_validation_error',
        message: "Failed to process the returned action response data, expected a dictionary, but got <class 'NoneType'>.",
        translation_key: 'service_reponse_invalid',
        translation_placeholders: { response_data_type: "<class 'NoneType'>" },
      };
    });

    const result = await service.getCollectionItems('spotify--x://playlist/exact-structured', 'playlist', 'queue-entry');

    expect(result.items).toHaveLength(500);
    expect(result.truncated).toBe(false);
  });

  it('keeps the first 500 and reports truncation when the server ignores offset', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const firstPage = Array.from({ length: 500 }, (_, index) => ({
      media_title: `Song ${index + 1}`,
      media_content_id: `library://track/${index + 1}`,
    }));
    callWS.mockImplementation(async (request) =>
      request.service === 'send_command'
        ? { response: { response: [{ name: 'Song 1', uri: 'library://track/1', artists: [] }] } }
        : { response: { tracks: firstPage } },
    );

    const result = await service.getCollectionItems('library://playlist/9', 'playlist', 'queue-entry');

    expect(result.items).toHaveLength(500);
    expect(result.truncated).toBe(true);
  });

  it('keeps the first 500 and reports truncation when fetching the rest fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const firstPage = Array.from({ length: 500 }, (_, index) => ({
      media_title: `Song ${index + 1}`,
      media_content_id: `spotify--x://track/${index + 1}`,
    }));
    callWS.mockImplementation(async (request) => {
      if (request.service === 'send_command') {
        throw new Error('Invalid command');
      }
      return { response: { tracks: firstPage } };
    });

    const result = await service.getCollectionItems('spotify--x://album/abc', 'album', 'queue-entry');

    expect(result.items).toHaveLength(500);
    expect(result.truncated).toBe(true);
    expect(callWS.mock.calls[callWS.mock.calls.length - 1][0].service_data.command).toBe('music/albums/album_tracks');
  });

  it('does not paginate when mass_queue already returns the complete collection', async () => {
    const tracks = Array.from({ length: 731 }, (_, index) => ({
      media_title: `Song ${index + 1}`,
      media_content_id: `spotify--x://track/${index + 1}`,
    }));
    callWS.mockResolvedValue({ response: { tracks } });

    const result = await service.getCollectionItems('spotify--x://playlist/full', 'playlist', 'queue-entry');

    expect(result.items).toHaveLength(731);
    expect(result.truncated).toBe(false);
    expect(callWS).toHaveBeenCalledTimes(1);
  });

  it('keeps the rest when track 501 legitimately repeats track 1', async () => {
    const firstPage = Array.from({ length: 500 }, (_, index) => ({
      media_title: `Song ${index + 1}`,
      media_content_id: `spotify--x://track/${index + 1}`,
    }));
    const rest = [
      { name: 'Song 1', uri: 'spotify--x://track/1', artists: [] },
      { name: 'Song 502', uri: 'spotify--x://track/502', artists: [] },
    ];
    callWS.mockImplementation(async (request) => (request.service === 'send_command' ? { response: { response: rest } } : { response: { tracks: firstPage } }));

    const result = await service.getCollectionItems('spotify--x://playlist/repeat', 'playlist', 'queue-entry');

    expect(result.items).toHaveLength(502);
    expect(result.truncated).toBe(false);
  });

  it('shares the collection cache across service instances and ignores stale writes', async () => {
    let resolveSlow: (value: unknown) => void = () => {};
    callWS
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSlow = resolve;
          }),
      )
      .mockResolvedValueOnce({ response: { tracks: [{ media_title: 'New', media_content_id: 'library://track/new' }] } });
    const slow = service.getCollectionItems('library://playlist/race', 'playlist', 'queue-entry');
    const fresh = await service.getCollectionItems('library://playlist/race', 'playlist', 'queue-entry', true);
    resolveSlow({ response: { tracks: [{ media_title: 'Old', media_content_id: 'library://track/old' }] } });
    await slow;

    const otherInstance = new MusicAssistantService(hass);
    expect(otherInstance.getCachedCollectionItems('library://playlist/race', 'playlist', 'queue-entry')).toEqual(fresh);
  });

  it('shows an unfilled heart for search results Music Assistant reports with favorite: null', async () => {
    callWS.mockResolvedValue({
      response: {
        playlists: [
          { name: 'Värdig Sommar', uri: 'library://playlist/42', item_id: '42', provider: 'library', favorite: null },
          { name: 'Provider playlist', uri: 'spotify--x://playlist/abc', item_id: 'abc', provider: 'spotify--x', favorite: null },
          { name: 'Favourite playlist', uri: 'library://playlist/7', item_id: '7', provider: 'library', favorite: true },
        ],
      },
    });

    const results = await service.search('mass-entry', 'Sommar', 'playlist');
    expect(results.map((item) => item.favorite)).toEqual([false, false, true]);
  });

  it('returns favourite uris per media type for the media browser hearts', async () => {
    callWS.mockImplementation(async (request) => ({
      response: {
        items:
          request.service_data.media_type === 'playlist'
            ? [{ name: 'Sommar', uri: 'library://playlist/100' }]
            : request.service_data.media_type === 'album'
              ? [{ name: 'Album', uri: 'library://album/2' }]
              : [],
      },
    }));

    expect(await service.getFavoriteUris('mass-entry', ['playlist', 'album'])).toEqual(new Set(['library://playlist/100', 'library://album/2']));
    expect(callWS).toHaveBeenCalledWith(
      expect.objectContaining({
        service: 'get_library',
        service_data: { config_entry_id: 'mass-entry', favorite: true, media_type: 'playlist', limit: 0 },
      }),
    );
  });

  it.each([PODCAST_URI, EPISODE_URI])('plays %s through the existing Music Assistant playback action', async (uri) => {
    const player = new MediaPlayer(
      {
        entity_id: 'media_player.test',
        state: 'idle',
        attributes: {},
        last_changed: '',
        last_updated: '',
        context: { id: '', parent_id: null, user_id: null },
      },
      { type: 'custom:maxi-media-player' },
    );
    await service.playMedia(player, uri, 'next');
    expect(callService).toHaveBeenCalledWith('music_assistant', 'play_media', { entity_id: player.id, media_id: [uri], enqueue: 'next' });
  });
});

describe('player heart button', () => {
  const callWS = vi.fn();
  const callService = vi.fn();
  const hass: HomeAssistant = Object.create(null);
  hass.callWS = callWS;
  hass.callService = callService;
  hass.states = {};
  const service = new MusicAssistantService(hass);
  const player = new MediaPlayer(
    {
      entity_id: 'media_player.studiekamer',
      state: 'playing',
      attributes: { platform: 'music_assistant' },
      last_changed: '',
      last_updated: '',
      context: { id: '', parent_id: null, user_id: null },
    },
    { type: 'custom:maxi-media-player' },
  );

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('finds the favorite button by translation key when the entity_id is translated', async () => {
    hass.entities = {
      'media_player.studiekamer': { entity_id: 'media_player.studiekamer', device_id: 'device-1', platform: 'music_assistant', labels: [] },
      'button.studiekamer_studiekamer_huidig_nummer_als_favoriet_markeren': {
        entity_id: 'button.studiekamer_studiekamer_huidig_nummer_als_favoriet_markeren',
        device_id: 'device-1',
        platform: 'music_assistant',
        translation_key: 'favorite_current_song',
        labels: [],
      },
      'button.other_player_favorite_current_song': {
        entity_id: 'button.other_player_favorite_current_song',
        device_id: 'device-2',
        platform: 'music_assistant',
        translation_key: 'favorite_current_song',
        labels: [],
      },
    };

    expect(await service.favoriteCurrentSong(player)).toBe(true);
    expect(callService).toHaveBeenCalledWith('button', 'press', {
      entity_id: 'button.studiekamer_studiekamer_huidig_nummer_als_favoriet_markeren',
    });
  });

  it('unfavorites a streaming track via its resolved library item id', async () => {
    callWS.mockImplementation(async (request) => {
      if (request.type === 'config_entries/get') {
        return [
          { entry_id: 'music-assistant-entry', domain: 'music_assistant', state: 'loaded' },
          { entry_id: 'mass-queue-entry', domain: 'mass_queue', state: 'loaded' },
        ];
      }
      if (request.service === 'get_queue') {
        return {
          response: {
            'media_player.studiekamer': {
              current_item: {
                media_item: { media_type: 'track', uri: 'spotify://track/5iX7aAVoO3dzUOZ1eAvg6f', favorite: true },
              },
            },
          },
        };
      }
      if (request.service === 'send_command' && request.service_data.command === 'music/get_library_item') {
        return { response: { result: { item_id: '47' } } };
      }
      throw new Error(`Unexpected request ${JSON.stringify(request)}`);
    });

    expect(await service.unfavoriteCurrentSong(player)).toBe(true);
    expect(callWS).toHaveBeenCalledWith(
      expect.objectContaining({
        service: 'send_command',
        service_data: {
          command: 'music/get_library_item',
          data: { media_type: 'track', item_id: '5iX7aAVoO3dzUOZ1eAvg6f', provider_instance_id_or_domain: 'spotify' },
          config_entry_id: 'mass-queue-entry',
        },
        return_response: true,
      }),
    );
    expect(callService).toHaveBeenCalledWith('mass_queue', 'send_command', {
      command: 'music/favorites/remove_item',
      data: { media_type: 'track', library_item_id: '47' },
      config_entry_id: 'mass-queue-entry',
    });
    expect(callService).not.toHaveBeenCalledWith('mass_queue', 'unfavorite_current_item', expect.anything());
  });

  it('falls back to the entity-targeted service with several Music Assistant servers', async () => {
    callWS.mockImplementation(async (request) => {
      if (request.type === 'config_entries/get') {
        return [
          { entry_id: 'music-assistant-a', domain: 'music_assistant', state: 'loaded' },
          { entry_id: 'music-assistant-b', domain: 'music_assistant', state: 'loaded' },
          { entry_id: 'mass-queue-entry', domain: 'mass_queue', state: 'loaded' },
        ];
      }
      if (request.service === 'get_queue') {
        return {
          response: {
            'media_player.studiekamer': {
              current_item: { media_item: { media_type: 'track', uri: 'library://track/47', favorite: true } },
            },
          },
        };
      }
      throw new Error(`Unexpected request ${JSON.stringify(request)}`);
    });

    expect(await service.unfavoriteCurrentSong(player)).toBe(true);
    expect(callService).toHaveBeenCalledWith('mass_queue', 'unfavorite_current_item', { entity: player.id });
    expect(callService).not.toHaveBeenCalledWith('mass_queue', 'send_command', expect.anything());
  });
});
