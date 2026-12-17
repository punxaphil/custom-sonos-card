import { HomeAssistant } from 'custom-card-helpers';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MusicAssistantService } from '../../src/services/music-assistant-service';
import { MediaPlayer } from '../../src/model/media-player';
import { MASS_QUEUE_NOT_INSTALLED } from '../../src/types';

const player = new MediaPlayer(
  {
    entity_id: 'media_player.ma_kok',
    state: 'playing',
    attributes: {},
    last_changed: '',
    last_updated: '',
    context: { id: '', parent_id: null, user_id: null },
  },
  { type: 'custom:maxi-media-player' },
);

function nativeItem(index: number) {
  return {
    queue_item_id: `qid-${index}`,
    name: `Artist ${index} - Song ${index}`,
    duration: 180,
    media_item: {
      media_type: 'track',
      uri: `spotify://track/${index}`,
      name: `Song ${index}`,
      version: '',
      image: `https://img/${index}.jpg`,
      favorite: false,
      explicit: false,
      artists: [{ name: `Artist ${index}` }],
      album: { name: 'Album', image: null },
    },
  };
}

describe('Music Assistant queue read', () => {
  const callWS = vi.fn();
  const hass: HomeAssistant = Object.create(null);
  hass.callWS = callWS;
  const service = new MusicAssistantService(hass);

  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  it('pages through the native get_queue until the whole queue is read', async () => {
    const total = 731;
    callWS.mockImplementation(async (request) => {
      const { limit, offset } = request.service_data;
      const count = Math.max(0, Math.min(limit, total - offset));
      return {
        response: {
          [player.id]: {
            queue_id: 'queue-1',
            items: total,
            current_index: 3,
            queue_items: Array.from({ length: count }, (_, i) => nativeItem(offset + i)),
          },
        },
      };
    });

    const queue = await service.getQueue(player);

    expect(queue).toHaveLength(total);
    expect(queue[0]).toEqual({
      title: 'Artist 0 - Song 0',
      media_content_id: 'spotify://track/0',
      media_content_type: 'track',
      thumbnail: 'https://img/0.jpg',
      queueItemId: 'qid-0',
    });
    expect(queue[730].queueItemId).toBe('qid-730');
    expect(callWS.mock.calls.map(([request]) => [request.domain, request.service, request.service_data.offset])).toEqual([
      ['music_assistant', 'get_queue', 0],
      ['music_assistant', 'get_queue', 500],
    ]);
  });

  it('stops after one page when the queue is shorter than the page size', async () => {
    callWS.mockResolvedValue({
      response: { [player.id]: { queue_id: 'queue-1', items: 2, current_index: 0, queue_items: [nativeItem(0), nativeItem(1)] } },
    });

    expect(await service.getQueue(player)).toHaveLength(2);
    expect(callWS).toHaveBeenCalledTimes(1);
  });

  it('falls back to mass_queue when the native read fails', async () => {
    callWS.mockImplementation(async (request) => {
      if (request.domain === 'music_assistant') {
        throw new Error('The player is not playing from a Music Assistant queue');
      }
      return {
        response: {
          [player.id]: [
            {
              queue_item_id: 'mq-1',
              media_title: 'Song',
              media_album_name: 'Album',
              media_artist: 'Artist',
              media_content_id: 'spotify://track/1',
              media_image: 'https://img/1.jpg',
              favorite: false,
            },
          ],
        },
      };
    });

    expect(await service.getQueue(player)).toEqual([
      {
        title: 'Artist - Song',
        media_content_id: 'spotify://track/1',
        media_content_type: 'track',
        thumbnail: 'https://img/1.jpg',
        queueItemId: 'mq-1',
      },
    ]);
  });

  it('falls back to mass_queue when the queue changes between pages', async () => {
    callWS.mockImplementation(async (request) => {
      if (request.domain === 'mass_queue') {
        return {
          response: {
            [player.id]: [
              {
                queue_item_id: 'mq-1',
                media_title: 'Song',
                media_album_name: 'Album',
                media_artist: 'Artist',
                media_content_id: 'spotify://track/1',
                media_image: null,
                favorite: false,
              },
            ],
          },
        };
      }
      const { limit, offset } = request.service_data;
      const count = Math.min(limit, 731 - offset);
      return {
        response: {
          [player.id]: {
            queue_id: offset === 0 ? 'queue-1' : 'queue-2',
            items: 731,
            current_index: 0,
            queue_items: Array.from({ length: count }, (_, i) => nativeItem(offset + i)),
          },
        },
      };
    });

    const queue = await service.getQueue(player);

    expect(queue).toHaveLength(1);
    expect(queue[0].queueItemId).toBe('mq-1');
  });

  it('keeps the mass_queue install message when both reads fail', async () => {
    callWS.mockImplementation(async (request) => {
      if (request.domain === 'music_assistant') {
        throw new Error('Service not found');
      }
      throw new Error('Service mass_queue.get_queue_items not found');
    });

    await expect(service.getQueue(player)).rejects.toThrow(MASS_QUEUE_NOT_INSTALLED);
  });
});
